# Turns finished studio models into game files: one shared texture atlas for a set (colour with the dirt and contact
# shadow baked in, and an occlusion/roughness/metal map), then one .gltf per model with its collision boxes.
#
# Materials named in PLAIN are left as flat colours with no texture (mirror glass, water, black plastic, bare alloy).
import bpy, bmesh, json, math, os
import numpy as np
from mathutils import Vector
from . import kitlib, materials

PLAIN = ('LSG_mirror', 'LSG_alu', 'LSG_water', 'LSG_black')


def _ctx(sc):
    win = bpy.context.window_manager.windows[0]
    win.scene = sc
    area = next((a for a in win.screen.areas if a.type == 'VIEW_3D'), win.screen.areas[0])
    region = next((r for r in area.regions if r.type == 'WINDOW'), area.regions[0])
    return dict(window=win, screen=win.screen, area=area, region=region, scene=sc, view_layer=sc.view_layers[0])


def _only(sc, obs, active):
    vl = sc.view_layers[0]
    vl.update()
    for o in vl.objects:
        o.select_set(False, view_layer=vl)
    for o in obs:
        o.select_set(True, view_layer=vl)
    vl.objects.active = active


def _joined(sc, obs):
    """One mesh holding the textured faces of every model, each where it stands in the studio.
    Returns it with, per model, the indices of the faces that went in."""
    bm = bmesh.new()
    mats = []
    took = []
    for ob in obs:
        tmp = bmesh.new()
        tmp.from_mesh(ob.data)
        tmp.faces.ensure_lookup_table()
        names = [m.name for m in ob.data.materials]
        keep = [f.index for f in tmp.faces if names[f.material_index] not in PLAIN]
        bmesh.ops.delete(tmp, geom=[f for f in tmp.faces if names[f.material_index] in PLAIN], context='FACES')
        for f in tmp.faces:
            m = ob.data.materials[f.material_index]
            if m not in mats:
                mats.append(m)
            f.material_index = mats.index(m)
        bmesh.ops.translate(tmp, verts=tmp.verts[:], vec=ob.location)
        me = bpy.data.meshes.new('_j')
        tmp.to_mesh(me)
        tmp.free()
        bm.from_mesh(me)
        bpy.data.meshes.remove(me)
        took.append(keep)
    me = bpy.data.meshes.new('LSG_bake')
    bm.to_mesh(me)
    bm.free()
    for m in mats:
        me.materials.append(m)
    j = bpy.data.objects.new('LSG_bake', me)
    sc.collection.objects.link(j)
    return j, took


def _unwrap(sc, j):
    _only(sc, [j], j)
    with bpy.context.temp_override(**_ctx(sc), active_object=j, object=j, selected_objects=[j], selected_editable_objects=[j]):
        bpy.ops.object.mode_set(mode='EDIT')
        bpy.ops.mesh.select_all(action='SELECT')
        bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=0.004, area_weight=0.0)
        bpy.ops.object.mode_set(mode='OBJECT')


def _bake(sc, j, size, samples):
    """Returns colour, occlusion and (1, roughness, metal) as arrays, bottom row first."""
    imgs = {
        'colour': bpy.data.images.new('LSG_bake_colour', size, size, alpha=False),
        'ao': bpy.data.images.new('LSG_bake_ao', size, size, alpha=False, is_data=True),
        'orm': bpy.data.images.new('LSG_bake_orm', size, size, alpha=False, is_data=True),
    }
    imgs['colour'].colorspace_settings.name = 'sRGB'
    work = []
    for m in j.data.materials:
        nt = m.node_tree
        out = next(n for n in nt.nodes if n.type == 'OUTPUT_MATERIAL')
        bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
        tex = nt.nodes.new('ShaderNodeTexImage')
        em = nt.nodes.new('ShaderNodeEmission')
        comb = nt.nodes.new('ShaderNodeCombineColor')
        comb.inputs[0].default_value = 1.0
        for sock, name in ((comb.inputs[1], 'Roughness'), (comb.inputs[2], 'Metallic')):
            src = bsdf.inputs[name]
            if src.is_linked:
                nt.links.new(src.links[0].from_socket, sock)
            else:
                sock.default_value = src.default_value
        nt.nodes.active = tex
        work.append((m, nt, out, bsdf, tex, em, comb))

    def emit(kind):
        for m, nt, out, bsdf, tex, em, comb in work:
            for l in list(em.inputs['Color'].links):
                nt.links.remove(l)
            if kind == 'colour':
                src = bsdf.inputs['Base Color']
                if src.is_linked:
                    nt.links.new(src.links[0].from_socket, em.inputs['Color'])
                else:
                    em.inputs['Color'].default_value = src.default_value
            else:
                nt.links.new(comb.outputs[0], em.inputs['Color'])
            nt.links.new(em.outputs[0], out.inputs['Surface'])

    def target(img):
        for m, nt, out, bsdf, tex, em, comb in work:
            tex.image = img
            for n in nt.nodes:
                n.select = False
            tex.select = True
            nt.nodes.active = tex

    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.render.bake.margin = 8
    _only(sc, [j], j)
    ov = dict(**_ctx(sc), active_object=j, object=j, selected_objects=[j], selected_editable_objects=[j])
    try:
        with bpy.context.temp_override(**ov):
            emit('colour')
            target(imgs['colour'])
            bpy.ops.object.bake(type='EMIT', margin=8, use_clear=True)
            emit('orm')
            target(imgs['orm'])
            bpy.ops.object.bake(type='EMIT', margin=8, use_clear=True)
            for m, nt, out, bsdf, tex, em, comb in work:
                nt.links.new(bsdf.outputs[0], out.inputs['Surface'])
            target(imgs['ao'])
            # Contact shadow only: what is within a hand's length. The default reach of metres leaves a whole room dark.
            if sc.world:
                sc.world.light_settings.distance = 0.25
            sc.cycles.samples = max(samples * 3, 96)
            bpy.ops.object.bake(type='AO', margin=8, use_clear=True)
            sc.cycles.samples = samples
    finally:
        for m, nt, out, bsdf, tex, em, comb in work:
            nt.links.new(bsdf.outputs[0], out.inputs['Surface'])
            for n in (tex, em, comb):
                nt.nodes.remove(n)
    arr = {}
    for k, img in imgs.items():
        a = np.empty(size * size * 4, dtype=np.float32)
        img.pixels.foreach_get(a)
        arr[k] = a.reshape(size, size, 4)[:, :, :3].copy()
        bpy.data.images.remove(img)
    return arr


def _save(name, rgb, path, data):
    h, w, _ = rgb.shape
    img = bpy.data.images.get(name)
    if img:
        bpy.data.images.remove(img)
    img = bpy.data.images.new(name, w, h, alpha=False, is_data=data)
    px = np.ones((h, w, 4), dtype=np.float32)
    px[:, :, :3] = np.clip(rgb, 0, 1)
    img.pixels.foreach_set(px.ravel())
    img.filepath_raw = path
    img.file_format = 'JPEG'
    try:
        img.save(filepath=path, quality=90)
    except TypeError:
        img.save()
    bpy.data.images.remove(img)


def _soften(a):
    """A 3 by 3 blur, to take the grain out of a bake."""
    out = np.zeros_like(a)
    for dy in (-1, 0, 1):
        for dx in (-1, 0, 1):
            out += np.roll(np.roll(a, dy, axis=0), dx, axis=1)
    return out / 9.0


def _write_gltf(path, name, mesh, colliders, mats):
    """Writes a .gltf and .bin by hand: one node for the model, one child per collision box, nothing else.
    mesh is the finished mesh (normals as they should be drawn, one UV map). mats is a list of glTF material dicts
    in the order of the mesh's material slots, plus the list of image file names they index.
    Blender's x, y, z become glTF's x, z, -y."""
    materials, images = mats
    mesh.calc_loop_triangles()
    nl = len(mesh.loops)
    co = np.empty(len(mesh.vertices) * 3, dtype=np.float32)
    mesh.vertices.foreach_get('co', co)
    co = co.reshape(-1, 3)
    lv = np.empty(nl, dtype=np.int32)
    mesh.loops.foreach_get('vertex_index', lv)
    nor = np.empty(nl * 3, dtype=np.float32)
    mesh.corner_normals.foreach_get('vector', nor)
    nor = nor.reshape(-1, 3)
    uv = np.zeros(nl * 2, dtype=np.float32)
    if mesh.uv_layers:
        mesh.uv_layers[0].data.foreach_get('uv', uv)
    uv = uv.reshape(-1, 2)
    nt = len(mesh.loop_triangles)
    tl = np.empty(nt * 3, dtype=np.int32)
    mesh.loop_triangles.foreach_get('loops', tl)
    tm = np.empty(nt, dtype=np.int32)
    mesh.loop_triangles.foreach_get('material_index', tm)
    tl = tl.reshape(-1, 3)
    buf = bytearray()
    views, accs, prims = [], [], []

    def add(data, target, kind, ctype, minmax=False):
        while len(buf) % 4:
            buf.append(0)
        raw = data.tobytes()
        views.append({'buffer': 0, 'byteOffset': len(buf), 'byteLength': len(raw), 'target': target})
        buf.extend(raw)
        acc = {'bufferView': len(views) - 1, 'componentType': ctype, 'count': int(len(data)), 'type': kind}
        if minmax:
            acc['min'] = [float(v) for v in data.min(axis=0)]
            acc['max'] = [float(v) for v in data.max(axis=0)]
        accs.append(acc)
        return len(accs) - 1

    def yup(a):
        return np.stack([a[:, 0], a[:, 2], -a[:, 1]], axis=1).astype(np.float32)

    for mi in range(len(materials)):
        loops = tl[tm == mi].ravel()
        if len(loops) == 0:
            continue
        rows = np.concatenate([co[lv[loops]], np.round(nor[loops], 4), np.round(uv[loops], 5)], axis=1)
        uniq, inverse = np.unique(rows, axis=0, return_inverse=True)
        pos = yup(uniq[:, 0:3])
        nrm = yup(uniq[:, 3:6])
        tex = np.stack([uniq[:, 6], 1.0 - uniq[:, 7]], axis=1).astype(np.float32)
        idx = inverse.ravel().astype(np.uint32 if len(uniq) > 65535 else np.uint16)
        prims.append({'attributes': {'POSITION': add(pos, 34962, 'VEC3', 5126, True), 'NORMAL': add(nrm, 34962, 'VEC3', 5126), 'TEXCOORD_0': add(tex, 34962, 'VEC2', 5126)}, 'indices': add(idx, 34963, 'SCALAR', 5125 if idx.dtype == np.uint32 else 5123), 'material': mi})
    meshes = []
    nodes = []
    for n, (lo, hi) in enumerate(colliders):
        x0, y0, z0 = lo
        x1, y1, z1 = hi
        c = np.array([[x, y, z] for x in (x0, x1) for y in (y0, y1) for z in (z0, z1)], dtype=np.float32)
        tri = np.array([0, 1, 3, 0, 3, 2, 4, 6, 7, 4, 7, 5, 0, 4, 5, 0, 5, 1, 2, 3, 7, 2, 7, 6, 0, 2, 6, 0, 6, 4, 1, 5, 7, 1, 7, 3], dtype=np.uint16)
        cname = f'{name}_{n}_collider'
        meshes.append({'name': cname, 'primitives': [{'attributes': {'POSITION': add(yup(c), 34962, 'VEC3', 5126, True)}, 'indices': add(tri, 34963, 'SCALAR', 5123)}]})
        nodes.append({'name': cname, 'mesh': len(meshes) - 1})
    meshes.append({'name': name, 'primitives': prims})
    top = {'name': name, 'mesh': len(meshes) - 1}
    if nodes:
        top['children'] = list(range(len(nodes)))
    nodes.append(top)
    binname = os.path.basename(path)[:-5] + '.bin'
    g = {
        'asset': {'version': '2.0', 'generator': 'Liminal Spaces Game kit builder'},
        'scene': 0,
        'scenes': [{'name': 'Scene', 'nodes': [len(nodes) - 1]}],
        'nodes': nodes,
        'meshes': meshes,
        'materials': materials,
        'accessors': accs,
        'bufferViews': views,
        'buffers': [{'uri': binname, 'byteLength': len(buf)}],
    }
    if images:
        g['images'] = [{'uri': u} for u in images]
        g['samplers'] = [{'magFilter': 9729, 'minFilter': 9987, 'wrapS': 33071, 'wrapT': 33071}]
        g['textures'] = [{'sampler': 0, 'source': i} for i in range(len(images))]
    open(os.path.join(os.path.dirname(path), binname), 'wb').write(buf)
    json.dump(g, open(path, 'w', encoding='utf-8'), separators=(',', ':'))
    return sum(len(p_) for p_ in [tl[tm == mi] for mi in range(len(materials))])


def export_set(sc, obs, folder, atlas, size=2048, samples=48):
    """Bakes one atlas for these models and writes each as assets/mall/kit/<name>.gltf. Returns facts for pieces.ts."""
    kit = os.path.join(folder, 'assets', 'mall', 'kit')
    for o in list(sc.collection.all_objects):
        if o.name.startswith('LSG_bake') or o.name.startswith('Mall_'):
            bpy.data.objects.remove(o, do_unlink=True)
    j, took = _joined(sc, obs)
    _unwrap(sc, j)
    # The copy being baked stands exactly where the models stand. Left visible, they would shadow every texel of it.
    for ob in obs:
        for o in [ob, *ob.children]:
            o.hide_render = True
    try:
        arr = _bake(sc, j, size, samples)
    finally:
        for ob in obs:
            ob.hide_render = False
    shade = _soften(np.clip(arr['ao'][:, :, :1] * 1.1, 0, 1))
    colour = _soften(arr['colour']) * (0.62 + 0.38 * shade)
    orm = _soften(arr['orm'])
    orm[:, :, 0] = shade[:, :, 0]
    names = (f'T_{atlas}_BaseColor.jpg', f'T_{atlas}_ORM.jpg')
    _save(names[0][:-4], colour, os.path.join(kit, names[0]), False)
    _save(names[1][:-4], orm, os.path.join(kit, names[1]), True)
    game = {'name': f'M_{atlas}', 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, 1], 'metallicFactor': 1, 'roughnessFactor': 1, 'baseColorTexture': {'index': 0}, 'metallicRoughnessTexture': {'index': 1}}, 'occlusionTexture': {'index': 1}}
    juv = j.data.uv_layers.active.data
    jpolys = j.data.polygons
    vl = sc.view_layers[0]
    facts = {}
    at = 0
    for ob, keep in zip(obs, took):
        me = ob.data.copy()
        uv = me.uv_layers.new(name='UVMap') if not me.uv_layers else me.uv_layers[0]
        for fi in keep:
            p, q = me.polygons[fi], jpolys[at]
            for a, b in zip(p.loop_indices, q.loop_indices):
                uv.data[a].uv = juv[b].uv
            at += 1
        mats = [game]
        index = []
        for m in me.materials:
            if m.name in PLAIN:
                v = m['lsg_plain']
                flat = {'name': 'M_' + m.name[4:].capitalize(), 'pbrMetallicRoughness': {'baseColorFactor': [v[0], v[1], v[2], 1], 'metallicFactor': float(m['lsg_metal']), 'roughnessFactor': v[3]}}
                if flat not in mats:
                    mats.append(flat)
                index.append(mats.index(flat))
            else:
                index.append(0)
        for p in me.polygons:
            p.material_index = index[p.material_index]
        name = 'Mall_' + ob.name
        tmp = bpy.data.objects.new('LSG_bake_' + ob.name, me)
        sc.collection.objects.link(tmp)
        mod = tmp.modifiers.new('normals', 'WEIGHTED_NORMAL')
        mod.keep_sharp = True
        vl.update()
        ev = tmp.evaluated_get(vl.depsgraph)
        final = ev.to_mesh()
        boxes = []
        for c in ob.children:
            if c.name.endswith('_collider'):
                xs = [v.co for v in c.data.vertices]
                boxes.append(((min(v.x for v in xs), min(v.y for v in xs), min(v.z for v in xs)), (max(v.x for v in xs), max(v.y for v in xs), max(v.z for v in xs))))
        path = os.path.join(kit, ob.name.lower() + '.gltf')
        tris = _write_gltf(path, name, final, boxes, (mats, list(names)))
        ev.to_mesh_clear()
        bpy.data.objects.remove(tmp, do_unlink=True)
        bpy.data.meshes.remove(me)
        facts[ob.name] = {'src': 'assets/mall/kit/' + ob.name.lower() + '.gltf', 'tris': int(tris), 'box': kitlib.bounds(ob), 'materials': [m['name'] for m in mats], 'colliders': len(boxes)}
    jd = j.data
    bpy.data.objects.remove(j, do_unlink=True)
    bpy.data.meshes.remove(jd)
    return facts
