# Materials for the builder. All are procedural and worked out in object space, so they can be baked to a texture.
# The look is "abandoned twenty years ago": dirt in the creases, limescale, yellowed plastic, dulled chrome.
import bpy


def _new(name):
    old = bpy.data.materials.get(name)
    if old:
        bpy.data.materials.remove(old)
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    nt = m.node_tree
    for n in list(nt.nodes):
        nt.nodes.remove(n)
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    bsdf = nt.nodes.new('ShaderNodeBsdfPrincipled')
    nt.links.new(bsdf.outputs['BSDF'], out.inputs['Surface'])
    return m, nt, bsdf


def _aged(name, base, rough, metal=0.0, dirt=(0.30, 0.25, 0.17), stain=(0.62, 0.54, 0.36), amount=1.0, streaks=True, dust=1.0):
    """A surface with grime gathered in creases, blotchy staining and faint runs down it."""
    m, nt, bsdf = _new(name)
    N, L = nt.nodes, nt.links
    tc = N.new('ShaderNodeTexCoord')

    def noise(scale, detail, vec=None, rough_=0.6):
        n = N.new('ShaderNodeTexNoise')
        n.inputs['Scale'].default_value = scale
        n.inputs['Detail'].default_value = detail
        n.inputs['Roughness'].default_value = rough_
        L.new(vec or tc.outputs['Object'], n.inputs['Vector'])
        return n

    def ramp(src, lo, hi):
        r = N.new('ShaderNodeMapRange')
        r.inputs['From Min'].default_value = lo
        r.inputs['From Max'].default_value = hi
        r.clamp = True
        L.new(src, r.inputs['Value'])
        return r.outputs['Result']

    def mix(fac, a, b):
        x = N.new('ShaderNodeMix')
        x.data_type = 'RGBA'
        if isinstance(fac, float):
            x.inputs['Factor'].default_value = fac
        else:
            L.new(fac, x.inputs['Factor'])
        for sock, v in ((x.inputs['A'], a), (x.inputs['B'], b)):
            if isinstance(v, tuple):
                sock.default_value = (*v, 1)
            else:
                L.new(v, sock)
        return x.outputs['Result']

    def mul(a, b):
        x = N.new('ShaderNodeMath')
        x.operation = 'MULTIPLY'
        for sock, v in ((x.inputs[0], a), (x.inputs[1], b)):
            if isinstance(v, float):
                sock.default_value = v
            else:
                L.new(v, sock)
        return x.outputs['Value']

    # blotchy staining
    blotch = ramp(noise(5.0, 6.0).outputs['Fac'], 0.52, 0.78)
    col = mix(mul(blotch, 0.5 * amount), base, stain)
    # runs: noise stretched tall
    if streaks:
        mp = N.new('ShaderNodeMapping')
        mp.inputs['Scale'].default_value = (38, 38, 1.6)
        L.new(tc.outputs['Object'], mp.inputs['Vector'])
        run = ramp(noise(1.0, 3.0, mp.outputs['Vector']).outputs['Fac'], 0.58, 0.75)
        col = mix(mul(run, 0.35 * amount), col, stain)
    # dirt in creases and where surfaces meet
    ao = N.new('ShaderNodeAmbientOcclusion')
    ao.samples = 16
    ao.inputs['Distance'].default_value = 0.09
    crease = ramp(ao.outputs['AO'], 0.97, 0.55)
    speck = ramp(noise(90.0, 2.0).outputs['Fac'], 0.25, 0.6)
    grime = mul(mul(crease, speck), 0.85 * amount)
    col = mix(grime, col, dirt)
    # twenty years of dust on whatever faces up
    geo = N.new('ShaderNodeNewGeometry')
    sep = N.new('ShaderNodeSeparateXYZ')
    L.new(geo.outputs['Normal'], sep.inputs['Vector'])
    settle = mul(mul(ramp(sep.outputs['Z'], 0.55, 1.0), ramp(noise(14.0, 4.0).outputs['Fac'], 0.3, 0.7)), 0.55 * dust)
    col = mix(settle, col, (0.50, 0.46, 0.38))
    L.new(col, bsdf.inputs['Base Color'])
    # rougher where dirty
    r = N.new('ShaderNodeMapRange')
    r.inputs['To Min'].default_value = rough
    r.inputs['To Max'].default_value = min(1.0, rough + 0.5)
    add = N.new('ShaderNodeMath')
    add.operation = 'MAXIMUM'
    L.new(grime, add.inputs[0])
    L.new(mul(blotch, 0.5 * amount), add.inputs[1])
    add2 = N.new('ShaderNodeMath')
    add2.operation = 'MAXIMUM'
    L.new(add.outputs['Value'], add2.inputs[0])
    L.new(settle, add2.inputs[1])
    L.new(add2.outputs['Value'], r.inputs['Value'])
    L.new(r.outputs['Result'], bsdf.inputs['Roughness'])
    bsdf.inputs['Metallic'].default_value = metal
    m['lsg_metal'] = metal
    return m


def _plain(name, base, rough, metal=0.0):
    m, nt, bsdf = _new(name)
    bsdf.inputs['Base Color'].default_value = (*base, 1)
    bsdf.inputs['Roughness'].default_value = rough
    bsdf.inputs['Metallic'].default_value = metal
    m['lsg_metal'] = metal
    m['lsg_plain'] = [*base, rough]
    return m


MAKERS = {
    'ceramic': lambda n: _aged(n, (0.90, 0.89, 0.84), 0.12),
    'chrome': lambda n: _aged(n, (0.80, 0.80, 0.78), 0.14, metal=1.0, stain=(0.48, 0.40, 0.26), dirt=(0.20, 0.17, 0.12), amount=0.9, streaks=False),
    'plastic': lambda n: _aged(n, (0.86, 0.82, 0.70), 0.42),
    'laminate': lambda n: _aged(n, (0.66, 0.69, 0.70), 0.5),
    'alu': lambda n: _plain(n, (0.70, 0.71, 0.71), 0.42, metal=1.0),
    'black': lambda n: _plain(n, (0.03, 0.03, 0.03), 0.6),
    'water': lambda n: _plain(n, (0.07, 0.06, 0.035), 0.04),
    'mirror': lambda n: _plain(n, (0.80, 0.82, 0.82), 0.06, metal=1.0),
}

def reset():
    """Throws the materials away so the next get() rebuilds them."""
    for m in list(bpy.data.materials):
        if m.name.startswith('LSG_'):
            bpy.data.materials.remove(m)


def get(kind):
    name = 'LSG_' + kind
    m = bpy.data.materials.get(name)
    if m is None:
        m = MAKERS[kind](name)
    return m
