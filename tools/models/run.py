# Entry points called from Blender. `folder` is the scene folder on this machine.
import bpy, os, time
from . import kitlib, materials, studio, bathroom


def build_bathroom():
    """Builds the bathroom fittings into the studio scene and returns them with their sizes."""
    materials.reset()
    sc = studio.scene()
    fig = studio.dress(sc)
    fig.location = (-2.75, -0.55, 0)
    out = {}
    spots = {'Toilets_Toilet_Pan': (-1.75, -0.33, 0), 'Toilets_Urinal': (-0.65, 0.19, 0), 'Toilets_Basin_Run_2m': (1.55, 0.19, 0)}
    for make in bathroom.ALL:
        ob = make(sc.collection)
        ob.location = spots[ob.name]
        out[ob.name] = {'tris': kitlib.triangles(ob), 'box': kitlib.bounds(ob), 'inside_out_parts': kitlib.inside_out(ob), 'materials': [m.name for m in ob.data.materials]}
    return out


SHOTS = {
    'all': ((0.2, -5.2, 1.55), (0.0, 0.0, 0.95), 32),
    'pan': ((-0.75, -1.75, 1.15), (-1.75, -0.25, 0.42), 35),
    'pan_top': ((-1.55, -1.0, 1.45), (-1.75, -0.25, 0.40), 35),
    'urinal': ((0.35, -1.55, 1.25), (-0.6, 0.0, 0.85), 35),
    'basin': ((0.45, -1.6, 1.45), (1.35, 0.0, 0.9), 30),
    'basin_under': ((0.9, -1.3, 0.55), (1.55, 0.0, 0.72), 30),
}


def shoot(folder, names, samples=48, size=(1400, 900)):
    sc = bpy.data.scenes[studio.SCENE]
    made = {}
    for n in names:
        eye, target, lens = SHOTS[n]
        t = time.time()
        path = os.path.join(folder, 'tools', 'models', 'renders', f'bathroom_{n}.jpg')
        os.makedirs(os.path.dirname(path), exist_ok=True)
        studio.render(sc, path, eye, target, lens, size, samples)
        made[n] = round(time.time() - t, 1)
    return made


def export_bathroom(folder, size=2048, samples=48):
    """Bakes and writes the bathroom fittings into the scene's assets. Build them first."""
    from . import export
    sc = bpy.data.scenes[studio.SCENE]
    obs = [bpy.data.objects[n] for n in ('Toilets_Toilet_Pan', 'Toilets_Urinal', 'Toilets_Basin_Run_2m')]
    return export.export_set(sc, obs, folder, 'Bathroom', size, samples)
