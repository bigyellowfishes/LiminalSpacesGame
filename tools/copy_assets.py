# Copies the models and textures this scene needs out of the old Liminal Space Test scene.
#
# The list is tools/assets.json (written from the piece table: see tools/audit.mjs --used and tools/prune_pieces.py).
# For every .gltf it also copies the .bin and the texture files that model names. Nothing in the old scene is changed.
# Files already here and unchanged are skipped, so it is safe to run again.
#
# Run it from Blender's Python (the Blender connector) or any Python 3:
#   python tools/copy_assets.py "<old scene folder>" "<this scene folder>"
import json, os, shutil, sys

def copy_assets(old, new):
    wanted = json.load(open(os.path.join(new, 'tools', 'assets.json')))
    todo = set(wanted['models']) | set(wanted['files'])
    missing = []
    for rel in sorted(wanted['models']):
        src = os.path.join(old, *rel.split('/'))
        if rel.endswith('.gltf') and os.path.isfile(src):
            g = json.load(open(src, encoding='utf-8'))
            for part in g.get('buffers', []) + g.get('images', []):
                uri = part.get('uri')
                if uri and not uri.startswith('data:'):
                    todo.add('/'.join(rel.split('/')[:-1] + [uri]))
    copied = skipped = size = 0
    for rel in sorted(todo):
        src = os.path.join(old, *rel.split('/'))
        dst = os.path.join(new, *rel.split('/'))
        if not os.path.isfile(src):
            missing.append(rel)
            continue
        size += os.path.getsize(src)
        if os.path.isfile(dst) and os.path.getsize(dst) == os.path.getsize(src) and os.path.getmtime(dst) >= os.path.getmtime(src):
            skipped += 1
            continue
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copy2(src, dst)
        copied += 1
    return {'wanted': len(todo), 'copied': copied, 'already_there': skipped, 'missing': missing, 'megabytes': round(size / 1e6, 1)}

if __name__ == '__main__':
    print(copy_assets(sys.argv[1], sys.argv[2]))
