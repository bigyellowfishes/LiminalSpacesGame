# Rebuilds src/mall/pieces.ts from a full piece table, keeping only the pieces the game can place (from
# `node tools/audit.mjs 120 --used used.json`) or names in its code. Usage: python3 tools/prune_pieces.py full_pieces.ts used.json keep.json
import re, json, glob, sys
full, used_path, keep_path = sys.argv[1:4]
used = set(json.load(open(used_path)))
src = open(full).read().split('\n')
keys = {}
for n, l in enumerate(src):
    m = re.match(r"\s{2}([A-Za-z0-9_]+): \{ src: '([^']+)'", l)
    if m: keys[m.group(1)] = (n, m.group(2), l)
lit = set()
for f in glob.glob('src/**/*.ts*', recursive=True):
    if f.endswith('pieces.ts'): continue
    for m in re.finditer(r"'([A-Za-z0-9_]+)'", open(f).read()):
        if m.group(1) in keys: lit.add(m.group(1))
for n in range(1, 10): lit.add(f'Signage_Number_{n}')
keep = used | lit
drop = set(n for k, (n, _, _) in keys.items() if k not in keep)
txt = '\n'.join(l for n, l in enumerate(src) if n not in drop)
txt = txt.replace("// Generated from the modular kit's pieces.json by gen_pieces.py. Do not edit by hand.", "// The pieces of the kit this game uses. Cut down on 7 Dec 2026 from the 566 of Liminal Space Test, whose generator\n// (gen_pieces.py) is lost: add or change entries here by hand, or with the model builder once it is rewritten.")
open('src/mall/pieces.ts', 'w').write(txt)
json.dump({k: {'src': keys[k][1], 'tinted': 'tinted: true' in keys[k][2]} for k in sorted(keep)}, open(keep_path, 'w'), indent=1)
print(len(keep), 'kept; named in code but not placed:', sorted(lit - used))
