# Wall texture test (Matt, 7 Dec 2026): prepares the pieces of the building so the dev panel can swap the wall finish.
#
# 1. textures(): writes the chosen KitBash wall textures into assets/mall as wall_NN_color.jpg and
#    wall_NN_normal.jpg (1024 px), recoloured where the list says so, and prints the table for src/mall/walls.ts.
# 2. split(): rewrites each wall-coloured model so that its plaster is a node of its own called "Wall_Plaster",
#    with texture coordinates in metres. The scene overrides that node's material while the game runs
#    (GltfNodeModifiers). Colour, trim and glass are untouched, so with the test off the models look as before.
#
# Plain Python 3 with Pillow. Usage:
#   python tools/walls/make_walls.py textures <kitbash kits folder> <scene folder>
#   python tools/walls/make_walls.py split <scene folder>
#   python tools/walls/make_walls.py variants <scene folder>
import json, os, struct, sys

# name shown in the dev panel, kit folder, material, width and height of one repeat in metres, roughness, and how
# the colour is changed from KitBash's original (None, or a step for _recolour below).
# Repeat sizes divide a 4 m module and a 5 m storey exactly, so the finish runs on across joints.
#
# Matt's review of the first fifteen, 7 Dec 2026: seven were dropped (painted yellow metal, chipped ochre, grey
# concrete, cast panels, shuttered concrete, white paint with rust, woven covering). The eight left, with his changes:
SIS = 'kb3d_storeinteriorsretailshops/7.0.3/Textures/jpg1k'
SIR = 'kb3d_storeinteriorsrestaurants/7.0.3/Textures/jpg1k'
WALLS = [
    ('Light painted wall', SIR, 'KB3D_SIR_PaintedWall', 4.0, 5.0, 0.8, ('lighten', 0.45)),
    ('Cream plaster', SIS, 'KB3D_SIS_ConcreteWhiteInterior', 2.0, 2.5, 0.85, ('tint', (236, 226, 198))),
    ('Off-white plaster', SIS, 'KB3D_SIS_ConcreteWhite', 2.0, 2.5, 0.85, None),
    ('White blockwork', SIS, 'KB3D_SIS_BetonBlocks', 1.0, 1.25, 0.8, None),
    ('White square tiles', 'kb3d_storeinteriorsneighborhoodshops/7.0.3/Textures/jpg1k', 'KB3D_SIN_CeramicWall', 2.0, 2.5, 0.3, None),
    ('Pale green with a red band', SIR, 'KB3D_SIR_MetalPaintedYellow', 4.0, 5.0, 0.6, ('band', 0.5)),
    # The yellow is sampled from the reference Matt sent (the yellow corridor): red 1, green 0.855, blue 0.57.
    ('Yellow', 'kb3d_americana/7.0.2/Textures/jpg1k', 'KB3D_AMC_GlassBrick', 2.0, 2.5, 0.7, ('tint', (192, 164, 109))),
    ('Pale yellow', SIS, 'KB3D_SIS_WoodWhite', 2.0, 2.5, 0.7, ('tint', (234, 221, 160))),
]
PLASTER = 'M_Plaster_Cream'
NODE = 'Wall_Plaster'
PIECES = ['balcony_fascia.glb', 'balcony_fascia_corner.glb', 'column.glb', 'storefront_door.glb', 'storefront_framed.glb', 'storefront_glass.glb', 'storefront_open.glb', 'storefront_shutter.gltf', 'storefront_shutter_open.gltf', 'vault_12m.glb', 'vault_end.glb', 'wall_clerestory_arch.gltf', 'wall_doorway.glb', 'wall_solid.glb', 'wall_solid_3m.glb']


def _recolour(im, step):
    """lighten: mixes towards white. tint: keeps the surface's light and dark but in a new colour.
    band: lightens everything except the red band (where red is well above green)."""
    import numpy as np
    from PIL import Image
    a = np.asarray(im).astype(np.float32)
    kind, v = step
    if kind == 'lighten':
        a = a + (255 - a) * v
    elif kind == 'tint':
        grey = a @ np.array([0.299, 0.587, 0.114], dtype=np.float32)
        detail = grey / grey.mean()
        a = detail[:, :, None] * np.array(v, dtype=np.float32)[None, None, :]
    elif kind == 'band':
        red = np.clip((a[:, :, 0] - a[:, :, 1] - 4) / 14, 0, 1)[:, :, None]
        a = red * a + (1 - red) * (a + (255 - a) * v)
    return Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))


def textures(kits, scene):
    """Writes wall_NN_color.jpg and wall_NN_normal.jpg into assets/mall, beside the wall models."""
    from PIL import Image
    out = os.path.join(scene, 'assets', 'mall')
    os.makedirs(out, exist_ok=True)
    rows = []
    for n, (name, folder, mat, w, h, rough, step) in enumerate(WALLS, 1):
        for kind, tag in (('basecolor', 'color'), ('normal', 'normal')):
            im = Image.open(os.path.join(kits, *folder.split('/'), f'{mat}_{kind}.jpg')).convert('RGB')
            if im.size != (1024, 1024):
                im = im.resize((1024, 1024), Image.LANCZOS)
            if step and tag == 'color':
                im = _recolour(im, step)
            im.save(os.path.join(out, f'wall_{n:02d}_{tag}.jpg'), quality=84)
        rows.append(f"  {{ name: '{name}', file: 'wall_{n:02d}', wide: {round(w, 4)}, high: {round(h, 4)}, rough: {rough}, from: '{mat}' }}")
    print(',\n'.join(rows))


def _read(path):
    data = open(path, 'rb').read()
    if path.endswith('.gltf'):
        g = json.loads(data)
        return g, bytearray(open(os.path.join(os.path.dirname(path), g['buffers'][0]['uri']), 'rb').read())
    n = struct.unpack('<I', data[12:16])[0]
    g = json.loads(data[20:20 + n])
    m = struct.unpack('<I', data[20 + n:24 + n])[0]
    return g, bytearray(data[28 + n:28 + n + m])


def _write(path, g, buf):
    while len(buf) % 4:
        buf.append(0)
    g['buffers'][0]['byteLength'] = len(buf)
    if path.endswith('.gltf'):
        open(os.path.join(os.path.dirname(path), g['buffers'][0]['uri']), 'wb').write(buf)
        json.dump(g, open(path, 'w'), separators=(',', ':'))
        return
    js = json.dumps(g, separators=(',', ':')).encode()
    js += b' ' * (-len(js) % 4)
    total = 12 + 8 + len(js) + 8 + len(buf)
    open(path, 'wb').write(b'glTF' + struct.pack('<II', 2, total) + struct.pack('<I', len(js)) + b'JSON' + js + struct.pack('<I', len(buf)) + b'BIN\x00' + bytes(buf))


def _vec3(g, buf, index):
    a = g['accessors'][index]
    v = g['bufferViews'][a['bufferView']]
    start = v.get('byteOffset', 0) + a.get('byteOffset', 0)
    stride = v.get('byteStride', 12)
    return [struct.unpack_from('<3f', buf, start + i * stride) for i in range(a['count'])]


def split_one(path):
    g, buf = _read(path)
    if any(n.get('name') == NODE for n in g['nodes']):
        return 'already done'
    plaster = [i for i, m in enumerate(g['materials']) if m['name'] == PLASTER]
    if not plaster:
        return 'no plaster'
    moved = 0
    scene = g['scenes'][g.get('scene', 0)]
    for ni, node in enumerate(list(g['nodes'])):
        if 'mesh' not in node:
            continue
        mesh = g['meshes'][node['mesh']]
        mine = [p for p in mesh['primitives'] if p.get('material') in plaster]
        rest = [p for p in mesh['primitives'] if p.get('material') not in plaster]
        if not mine:
            continue
        for p in mine:
            pos = _vec3(g, buf, p['attributes']['POSITION'])
            nor = _vec3(g, buf, p['attributes']['NORMAL'])
            uv = bytearray()
            for (x, y, z), (nx, ny, nz) in zip(pos, nor):
                ax, ay, az = abs(nx), abs(ny), abs(nz)
                if ay >= ax and ay >= az:
                    u, v = x, z                      # tops and undersides
                elif az >= ax:
                    u, v = (x if nz >= 0 else -x), -y   # faces looking along z
                else:
                    u, v = (-z if nx >= 0 else z), -y   # faces looking along x
                uv += struct.pack('<2f', u, v)
            while len(buf) % 4:
                buf.append(0)
            g['bufferViews'].append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(uv), 'target': 34962})
            buf += uv
            g['accessors'].append({'bufferView': len(g['bufferViews']) - 1, 'componentType': 5126, 'count': len(pos), 'type': 'VEC2'})
            p['attributes']['TEXCOORD_0'] = len(g['accessors']) - 1
            moved += 1
        g['meshes'].append({'name': NODE, 'primitives': mine})
        new = {'name': NODE, 'mesh': len(g['meshes']) - 1}
        for k in ('translation', 'rotation', 'scale', 'matrix'):
            if k in node:
                new[k] = node[k]
        g['nodes'].append(new)
        if ni in scene['nodes']:
            scene['nodes'].append(len(g['nodes']) - 1)
        else:
            parent = next(n for n in g['nodes'] if ni in n.get('children', []))
            parent['children'].append(len(g['nodes']) - 1)
            return 'plaster is not on a top-level node: left alone'
        if rest:
            mesh['primitives'] = rest
        else:
            del node['mesh']
    _write(path, g, buf)
    return f'{moved} plaster part(s) moved'


def split(scene):
    for name in PIECES:
        print(name, '-', split_one(os.path.join(scene, 'assets', 'mall', name)))


def variants(scene):
    """One model per wall piece per finish: assets/mall/<piece>_tNN.gltf, with the finish as an ordinary glTF material.
    The dev panel loads these. (The first version re-skinned the plain models while the game ran, with
    GltfNodeModifiers. The Explorer did not show it, so the finishes are real files instead.)
    Run split() first. Each piece gets one .bin per repeat size, shared by the finishes of that size."""
    import re, shutil
    mall = os.path.join(scene, 'assets', 'mall')
    # Clear out what an earlier run left: models and repeat sizes for finishes that are gone, textures past the end of
    # the list, and the folder the textures first lived in.
    for f in os.listdir(mall):
        m = re.search(r'^wall_(\d\d)_(color|normal)\.jpg$', f)
        if re.search(r'_t\d\d\.gltf$|_uv\d\.bin$', f) or (m and int(m.group(1)) > len(WALLS)):
            os.remove(os.path.join(mall, f))
    shutil.rmtree(os.path.join(mall, 'walls'), ignore_errors=True)
    sizes = sorted(set((round(w, 4), round(h, 4)) for _, _, _, w, h, _, _ in WALLS))
    made = 0
    for name in PIECES:
        g0, buf0 = _read(os.path.join(mall, name))
        stem = name.rsplit('.', 1)[0]
        node = next(n for n in g0['nodes'] if n.get('name') == NODE)
        prims = g0['meshes'][node['mesh']]['primitives']
        bins = {}
        for k, (w, h) in enumerate(sizes):
            buf = bytearray(buf0)
            for p in prims:
                a = g0['accessors'][p['attributes']['TEXCOORD_0']]
                v = g0['bufferViews'][a['bufferView']]
                at = v.get('byteOffset', 0) + a.get('byteOffset', 0)
                for i in range(a['count']):
                    u, t = struct.unpack_from('<2f', buf, at + i * 8)
                    struct.pack_into('<2f', buf, at + i * 8, u / w, t / h)
            bins[(w, h)] = f'{stem}_uv{k}.bin'
            open(os.path.join(mall, bins[(w, h)]), 'wb').write(buf)
        for n, (_, _, _, w, h, rough, _) in enumerate(WALLS, 1):
            g = json.loads(json.dumps(g0))
            g['buffers'] = [{'uri': bins[(round(w, 4), round(h, 4))], 'byteLength': len(buf0)}]
            images = g.setdefault('images', [])
            samplers = g.setdefault('samplers', [])
            textures = g.setdefault('textures', [])
            samplers.append({'magFilter': 9729, 'minFilter': 9987, 'wrapS': 10497, 'wrapT': 10497})
            for tag in ('color', 'normal'):
                images.append({'uri': f'wall_{n:02d}_{tag}.jpg'})
                textures.append({'sampler': len(samplers) - 1, 'source': len(images) - 1})
            g['materials'].append({'name': f'M_Wall_{n:02d}', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 0, 'roughnessFactor': rough, 'baseColorTexture': {'index': len(textures) - 2}}, 'normalTexture': {'index': len(textures) - 1}})
            for p in g['meshes'][node['mesh']]['primitives']:
                p['material'] = len(g['materials']) - 1
            json.dump(g, open(os.path.join(mall, f'{stem}_t{n:02d}.gltf'), 'w'), separators=(',', ':'))
            made += 1
    return made


if __name__ == '__main__':
    if sys.argv[1] == 'textures':
        textures(sys.argv[2], sys.argv[3])
    elif sys.argv[1] == 'variants':
        print(variants(sys.argv[2]), 'wall models written')
    else:
        split(sys.argv[2])
