# Bathroom fittings, mid poly, real sizes. First set made to the new standard (Matt, 7 Dec 2026).
# Each function returns a finished object. Sizes are from typical UK sanitaryware: a close-coupled WC about 360 wide
# by 670 deep with its rim at 410 and its cistern top at 790; a bowl urinal 370 wide with its lip at 610; a 500 by 400
# wall-hung basin with its rim at 830.
import math
from mathutils import Vector
from .kitlib import Model, catmull, sgnpow, WALL_FACE


def _dring(P, h, c, a, bf, bb, n, N):
    """A rounded plan outline at height h: half width a, reaching bf in front of f = c and bb behind it."""
    out = []
    for j in range(N):
        t = 2 * math.pi * j / N
        ct, st = math.cos(t), math.sin(t)
        f = c + (bf if ct >= 0 else bb) * sgnpow(ct, 2 / n)
        out.append(P(a * sgnpow(st, 2 / n), f, h))
    return out


def toilet_pan(col):
    """Close-coupled WC. Origin on the floor, 0.33 m in front of the wall face behind it; front towards -y."""
    m = Model('Toilets_Toilet_Pan')
    P = lambda x, f, u: Vector((x, 0.33 - f, u))
    N = 32
    # h, centre, half width, front reach, back reach, squareness
    body = catmull([
        (0.000, 0.300, 0.112, 0.200, 0.215, 4.0),
        (0.014, 0.300, 0.118, 0.206, 0.221, 4.0),
        (0.100, 0.305, 0.108, 0.198, 0.222, 3.6),
        (0.200, 0.325, 0.116, 0.215, 0.240, 3.2),
        (0.280, 0.365, 0.150, 0.250, 0.290, 2.8),
        (0.345, 0.400, 0.178, 0.262, 0.345, 2.6),
        (0.385, 0.412, 0.186, 0.262, 0.372, 2.5),
    ], 3)
    rim = [
        (0.400, 0.412, 0.187, 0.263, 0.374, 2.5),
        (0.407, 0.412, 0.184, 0.260, 0.371, 2.5),
        (0.410, 0.412, 0.178, 0.254, 0.365, 2.5),
        (0.410, 0.445, 0.152, 0.207, 0.192, 2.3),
        (0.406, 0.445, 0.146, 0.201, 0.186, 2.3),
        (0.395, 0.445, 0.142, 0.197, 0.182, 2.3),
    ]
    bowl = catmull([
        (0.360, 0.445, 0.134, 0.189, 0.174, 2.3),
        (0.300, 0.440, 0.122, 0.168, 0.150, 2.2),
        (0.240, 0.430, 0.095, 0.120, 0.110, 2.1),
        (0.200, 0.420, 0.065, 0.075, 0.070, 2.0),
        (0.178, 0.415, 0.040, 0.045, 0.045, 2.0),
    ], 2)
    m.shell([_dring(P, *k, N) for k in body + rim + bowl], 'ceramic', sharp=50)
    m.sheet(_dring(P, 0.226, 0.426, 0.086, 0.106, 0.097, 2.1, 20), 'water', (0, 0, 1))
    # floor fixing caps either side of the foot
    for sx in (-1, 1):
        m.lathe(P(sx * 0.118, 0.36, 0.045), Vector((sx, 0, 0)), [(0.011, -0.004), (0.011, 0.004), (0.007, 0.008)], 'plastic', seg=10)
    # cistern, its lid and the flush button
    cis = [(0.405, 0.176, 0.076, 0.014), (0.50, 0.181, 0.080, 0.016), (0.70, 0.188, 0.086, 0.018), (0.757, 0.190, 0.088, 0.018)]

    def box_ring(u, hw, hd, r, cf=0.098, n=6):
        pts = []
        for cx, cf_, a0 in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)):
            for k in range(n + 1):
                a = math.radians(a0 + 90 * k / n)
                pts.append(P(cx * (hw - r) + r * math.cos(a), cf + cf_ * (hd - r) + r * math.sin(a), u))
        return pts
    rings = [box_ring(cis[0][0], cis[0][1] - 0.006, cis[0][2] - 0.006, cis[0][3])]
    rings += [box_ring(u, hw, hd, r) for u, hw, hd, r in cis]
    m.shell(rings, 'ceramic', sharp=50)
    lid = [(0.757, 0.190, 0.088, 0.018), (0.760, 0.196, 0.094, 0.022), (0.782, 0.196, 0.094, 0.022), (0.790, 0.190, 0.088, 0.018)]
    m.shell([box_ring(u, hw, hd, r) for u, hw, hd, r in lid], 'ceramic', sharp=50)
    m.lathe(P(0, 0.098, 0.789), Vector((0, 0, 1)), [(0.036, 0.0), (0.036, 0.004), (0.033, 0.007), (0.0305, 0.007), (0.030, 0.0045), (0.012, 0.006)], 'chrome', seg=24)
    # seat: a ring that follows the rim, with a rounded section
    so = (0.430, 0.184, 0.248, 0.214, 2.5)
    si = (0.445, 0.132, 0.190, 0.176, 2.3)
    z0, z1, r = 0.413, 0.433, 0.006

    def grow(k, d):
        return (k[0], k[1] + d, k[2] + d, k[3] + d, k[4])
    loops = [(grow(so, -r), z0), (so, z0 + r), (so, z1 - r), (grow(so, -r), z1), (grow(si, r), z1), (si, z1 - r), (si, z0 + r), (grow(si, r), z0)]
    m.shell([_dring(P, z, *k, N) for k, z in loops], 'plastic', wrap=True, sharp=60)
    # hinges
    for sx in (-1, 1):
        m.rbox(P(sx * 0.078, 0.222, 0.424), (0.034, 0.030, 0.026), 0.006, 'plastic')
        m.lathe(P(sx * 0.078, 0.222, 0.437), Vector((0, 0, 1)), [(0.009, 0.0), (0.009, 0.003), (0.005, 0.005)], 'chrome', seg=10)
    m.collider(P(-0.19, 0.675, 0.0), P(0.19, 0.03, 0.44))
    m.collider(P(-0.2, 0.2, 0.40), P(0.2, 0.0, 0.795))
    return m.finish(col)


def urinal(col):
    """Wall-hung bowl urinal with its flush pipe, trap and a screen on one side. Origin on the wall line at floor level."""
    m = Model('Toilets_Urinal')
    P = lambda x, f, u: Vector((x, -WALL_FACE - f, u))
    N = 32
    top = (1.16, 0.075)     # u, f of the top of the rim
    lip = (0.60, 0.335)     # and of the front lip
    Cu, Cf = (top[0] + lip[0]) / 2, (top[1] + lip[1]) / 2
    Lh = math.hypot(lip[0] - top[0], lip[1] - top[1]) / 2
    du, df = (lip[0] - top[0]) / (2 * Lh), (lip[1] - top[1]) / (2 * Lh)
    nu, nf = -df, du         # into the bowl: towards the wall and down
    A = 0.185

    def plane(t, k):
        ce, se = sgnpow(math.cos(t), 2 / 2.6), sgnpow(math.sin(t), 2 / 2.6)
        return A * k * se, Cu + Lh * k * ce * du, Cf + Lh * k * ce * df, max(0.0, math.cos(t)), max(0.0, -math.cos(t))

    def outer(s, k=1.0):
        ring = []
        for j in range(N):
            x, u, f, lo, hi = plane(2 * math.pi * j / N, k)
            x *= 1 + 0.10 * math.sin(math.pi * min(s, 1.0))
            ring.append(P(x, f * (1 - s ** 2.2), u - 0.105 * s ** 1.2 * lo ** 1.3 + 0.02 * s * hi))
        return ring

    def inner(s):
        k = 0.885 - 0.30 * s
        frac = 1 - (1 - s) ** 2
        ring = []
        for j in range(N):
            x, u, f, lo, hi = plane(2 * math.pi * j / N, k)
            depth = frac * max(0.0, (f - 0.035) / 0.907)
            ring.append(P(x, f + nf * depth, u + nu * depth - 0.07 * s ** 0.7 * lo ** 1.2))
        return ring
    rings = [outer(s) for s in (1.0, 0.92, 0.8, 0.65, 0.48, 0.3, 0.14, 0.04)]
    rings += [outer(0.0, 1.0), outer(0.0, 0.955), inner(0.0)]
    rings += [inner(s) for s in (0.06, 0.2, 0.4, 0.6, 0.8, 0.94, 1.0)]
    m.shell(rings, 'ceramic', sharp=55)
    # waste in the floor of the bowl
    m.lathe(P(0, 0.075, 0.548), Vector((0, -0.25, 1)), [(0.030, -0.01), (0.030, 0.004), (0.022, 0.012), (0.008, 0.015)], 'chrome', seg=16)
    # flush pipe from the wall above, down into the top of the bowl
    m.lathe(P(0, 0.040, 1.165), Vector((0, 0, 1)), [(0.019, 0.0), (0.019, 0.030), (0.013, 0.036)], 'chrome', seg=14)
    m.tube([P(0, 0.040, 1.19), P(0, 0.040, 1.62), P(0, -0.01, 1.62)], 0.0085, 'chrome', seg=10, fillet=0.03)
    m.lathe(P(0, 0.0, 1.62), Vector((0, -1, 0)), [(0.022, 0.0), (0.022, 0.004), (0.012, 0.008)], 'chrome', seg=14)
    # bottle trap underneath
    m.lathe(P(0, 0.085, 0.53), Vector((0, 0, -1)), [(0.019, 0.0), (0.019, 0.10), (0.024, 0.10), (0.024, 0.115), (0.034, 0.118), (0.034, 0.19), (0.028, 0.20)], 'chrome', seg=16)
    m.tube([P(0, 0.085, 0.385), P(0, -0.01, 0.385)], 0.016, 'chrome', seg=12)
    m.lathe(P(0, 0.0, 0.385), Vector((0, -1, 0)), [(0.034, 0.0), (0.034, 0.004), (0.02, 0.009)], 'chrome', seg=16)
    # screen between this urinal and the next
    m.rbox(P(0.42, 0.21, 0.88), (0.022, 0.42, 0.86), 0.007, 'laminate')
    for u in (0.62, 1.14):
        m.rbox(P(0.42, 0.02, u), (0.05, 0.04, 0.06), 0.004, 'chrome')
    m.collider(P(-0.2, 0.34, 0.5), P(0.2, 0.0, 1.18))
    m.collider(P(0.4, 0.42, 0.45), P(0.44, 0.0, 1.31))
    return m.finish(col)


def _basin(m, P, x0):
    N = 32
    Q = lambda x, f, u: P(x + x0, f, u)
    body = catmull([
        (0.640, 0.140, 0.060, 0.070, 0.100, 2.4),
        (0.660, 0.150, 0.110, 0.110, 0.130, 2.6),
        (0.720, 0.190, 0.200, 0.170, 0.185, 3.0),
        (0.790, 0.200, 0.243, 0.195, 0.199, 3.4),
        (0.820, 0.200, 0.250, 0.200, 0.200, 3.6),
    ], 3)
    rim = [
        (0.827, 0.200, 0.249, 0.199, 0.200, 3.6),
        (0.830, 0.200, 0.244, 0.194, 0.198, 3.6),
        (0.830, 0.215, 0.216, 0.161, 0.126, 3.0),
        (0.827, 0.215, 0.211, 0.156, 0.121, 3.0),
    ]
    bowl = catmull([
        (0.815, 0.215, 0.205, 0.150, 0.115, 3.0),
        (0.780, 0.215, 0.190, 0.138, 0.105, 2.8),
        (0.730, 0.205, 0.140, 0.100, 0.080, 2.5),
        (0.700, 0.195, 0.070, 0.055, 0.050, 2.2),
        (0.692, 0.190, 0.030, 0.030, 0.030, 2.0),
    ], 2)
    m.shell([_dring(Q, *k, N) for k in body + rim + bowl], 'ceramic', sharp=50)
    # waste
    m.lathe(Q(0, 0.19, 0.691), Vector((0, 0, 1)), [(0.031, 0.0), (0.031, 0.004), (0.024, 0.006), (0.006, 0.004)], 'chrome', seg=16)
    # push tap on the ledge
    m.lathe(Q(0, 0.045, 0.829), Vector((0, 0, 1)), [(0.029, 0.0), (0.029, 0.006), (0.021, 0.010), (0.020, 0.062), (0.025, 0.066), (0.025, 0.088), (0.021, 0.094), (0.008, 0.096)], 'chrome', seg=18)
    m.tube([Q(0, 0.055, 0.874), Q(0, 0.135, 0.868), Q(0, 0.150, 0.850)], 0.0115, 'chrome', seg=10, fillet=0.012, fseg=3)
    # bottle trap and its pipe back to the wall
    m.lathe(Q(0, 0.14, 0.645), Vector((0, 0, -1)), [(0.017, 0.0), (0.017, 0.07), (0.021, 0.07), (0.021, 0.082), (0.031, 0.085), (0.031, 0.155), (0.025, 0.165)], 'chrome', seg=16)
    m.tube([Q(0, 0.14, 0.53), Q(0, -0.01, 0.53)], 0.016, 'chrome', seg=12)
    m.lathe(Q(0, 0.0, 0.53), Vector((0, -1, 0)), [(0.033, 0.0), (0.033, 0.004), (0.02, 0.009)], 'chrome', seg=16)


def basin_run(col):
    """Three wall-hung basins under one long mirror, with soap dispensers. 1.9 m wide. Origin on the wall line at floor level."""
    m = Model('Toilets_Basin_Run_2m')
    P = lambda x, f, u: Vector((x, -WALL_FACE - f, u))
    for x0 in (-0.66, 0.0, 0.66):
        _basin(m, P, x0)
    # mirror in a thin frame
    m.rbox(P(0, 0.011, 1.53), (1.90, 0.022, 0.86), 0.004, 'alu')
    m.sheet([P(-0.93, 0.024, 1.12), P(0.93, 0.024, 1.12), P(0.93, 0.024, 1.94), P(-0.93, 0.024, 1.94)], 'mirror', (0, -1, 0))
    # soap dispensers between the basins
    for x in (-0.33, 0.33):
        m.rbox(P(x, 0.045, 0.99), (0.095, 0.09, 0.15), 0.014, 'plastic', seg=3)
        m.rbox(P(x, 0.091, 1.005), (0.04, 0.004, 0.06), 0.001, 'black')
        m.lathe(P(x, 0.055, 0.915), Vector((0, 0, -1)), [(0.012, 0.0), (0.010, 0.012), (0.005, 0.016)], 'plastic', seg=10)
    for x0 in (-0.66, 0.0, 0.66):
        m.collider(P(x0 - 0.25, 0.4, 0.64), P(x0 + 0.25, 0.0, 0.93))
    return m.finish(col)


ALL = [toilet_pan, urinal, basin_run]
