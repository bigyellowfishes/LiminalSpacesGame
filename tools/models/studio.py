# A tiled corner to stand models in and photograph them beside a 1.9 m figure. Works in a scene of its own
# ("LSG_Studio"), so whatever else is open in Blender is left alone.
import bpy, math
from mathutils import Vector
from . import kitlib, materials

SCENE = 'LSG_Studio'


def _tiles(name, a, b, mortar, size, rough):
    m = bpy.data.materials.get(name)
    if m:
        bpy.data.materials.remove(m)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    br = nt.nodes.new('ShaderNodeTexBrick')
    br.offset = 0.0
    br.inputs['Color1'].default_value = (*a, 1)
    br.inputs['Color2'].default_value = (*b, 1)
    br.inputs['Mortar'].default_value = (*mortar, 1)
    br.inputs['Scale'].default_value = 1.0
    br.inputs['Mortar Size'].default_value = 0.004
    br.inputs['Brick Width'].default_value = size
    br.inputs['Row Height'].default_value = size
    nt.links.new(tc.outputs['Object'], br.inputs['Vector'])
    nt.links.new(br.outputs['Color'], bsdf.inputs['Base Color'])
    bsdf.inputs['Roughness'].default_value = rough
    return m


def _plane(name, pts, mat, col):
    me = bpy.data.meshes.new(name)
    me.from_pydata([Vector(p) for p in pts], [], [(0, 1, 2, 3)])
    me.materials.append(mat)
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return ob


def scene():
    sc = bpy.data.scenes.get(SCENE) or bpy.data.scenes.new(SCENE)
    for ob in list(sc.collection.all_objects):
        bpy.data.objects.remove(ob, do_unlink=True)
    for me in list(bpy.data.meshes):
        if me.users == 0:
            bpy.data.meshes.remove(me)
    return sc


def dress(sc):
    col = sc.collection
    _plane('studio_floor', [(-5, -6, 0), (5, -6, 0), (5, 0, 0), (-5, 0, 0)], _tiles('LSG_floor_tile', (0.30, 0.29, 0.26), (0.27, 0.26, 0.24), (0.10, 0.10, 0.09), 0.30, 0.4), col)
    wall = _plane('studio_wall', [(-5, 0, 0), (5, 0, 0), (5, 0, 3), (-5, 0, 3)], _tiles('LSG_wall_tile', (0.50, 0.53, 0.47), (0.47, 0.50, 0.44), (0.20, 0.20, 0.17), 0.15, 0.3), col)
    wall.rotation_euler = (0, 0, 0)
    # the wall's tiles are laid in its own x and z: turn the texture by using a second plane's coordinates
    nt = wall.data.materials[0].node_tree
    br = next(n for n in nt.nodes if n.type == 'TEX_BRICK')
    mp = nt.nodes.new('ShaderNodeMapping')
    mp.inputs['Rotation'].default_value = (math.radians(90), 0, 0)
    tc = next(n for n in nt.nodes if n.type == 'TEX_COORD')
    nt.links.new(tc.outputs['Object'], mp.inputs['Vector'])
    nt.links.new(mp.outputs['Vector'], br.inputs['Vector'])
    for n, x in enumerate((-2.2, 0.0, 2.2)):
        ld = bpy.data.lights.new(f'studio_tube_{n}', 'AREA')
        ld.shape = 'RECTANGLE'
        ld.size, ld.size_y = 1.2, 0.25
        ld.energy = 75
        ld.color = (1.0, 0.97, 0.88)
        lo = bpy.data.objects.new(f'studio_tube_{n}', ld)
        lo.location = (x, -1.6, 2.7)
        col.objects.link(lo)
    w = bpy.data.worlds.get('LSG_world') or bpy.data.worlds.new('LSG_world')
    w.use_nodes = True
    bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
    bg.inputs['Color'].default_value = (0.5, 0.52, 0.55, 1)
    bg.inputs['Strength'].default_value = 0.12
    sc.world = w
    # a 1.9 m figure for scale
    fig = bpy.data.materials.get('LSG_figure')
    if fig is None:
        fig = bpy.data.materials.new('LSG_figure')
        fig.use_nodes = True
        b = next(n for n in fig.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
        b.inputs['Base Color'].default_value = (0.20, 0.22, 0.26, 1)
        b.inputs['Roughness'].default_value = 0.8
    m = kitlib.Model('studio_figure')
    m.lathe(Vector((0, 0, 0)), Vector((0, 0, 1)), [(0.10, 0.0), (0.11, 0.1), (0.13, 0.5), (0.17, 0.95), (0.20, 1.1), (0.21, 1.45), (0.16, 1.58), (0.07, 1.63), (0.065, 1.67), (0.10, 1.72), (0.105, 1.82), (0.08, 1.89), (0.01, 1.9)], 'black', seg=24)
    ob = m.finish(col)
    ob.data.materials.clear()
    ob.data.materials.append(fig)
    return ob


def camera(sc, eye, target, lens=35):
    cam = bpy.data.objects.get('studio_camera')
    if cam is None or cam.name not in sc.collection.all_objects:
        cd = bpy.data.cameras.new('studio_camera')
        cam = bpy.data.objects.new('studio_camera', cd)
        sc.collection.objects.link(cam)
    cam.data.lens = lens
    cam.location = eye
    d = Vector(target) - Vector(eye)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    sc.camera = cam
    return cam


def render(sc, path, eye, target, lens=35, size=(1400, 900), samples=48, culling=False):
    camera(sc, eye, target, lens)
    sc.render.engine = 'CYCLES'
    sc.cycles.samples = samples
    sc.cycles.use_denoising = True
    try:
        sc.cycles.device = 'GPU'
    except Exception:
        pass
    sc.render.resolution_x, sc.render.resolution_y = size
    sc.render.resolution_percentage = 100
    sc.render.image_settings.file_format = 'JPEG'
    sc.render.image_settings.quality = 88
    sc.render.filepath = path
    bpy.ops.render.render(write_still=True, scene=sc.name)
    return path
