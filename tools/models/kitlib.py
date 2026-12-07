# Model builder for Liminal Spaces Game. Runs inside Blender (5.x). No operators are used to make geometry, only bmesh,
# so it behaves the same whatever the Blender window is doing.
#
# Blender space here: x to the right, the piece's FRONT towards -y, up is z. glTF export turns that into the kit's
# convention (+z is the front). A wall piece has its origin on the wall line; the face of the wall (or its liner) is
# 0.19 m in front of that.
#
# Every solid part is built closed, then turned so its faces look outwards (the Explorer does not draw backs of faces).
import bpy, bmesh, math
from mathutils import Vector

WALL_FACE = 0.19


def sgnpow(v, e):
    return math.copysign(abs(v) ** e, v)


def catmull(keys, per):
    """Smooth rows between rows of numbers: per steps from each key to the next, passing through every key."""
    out = []
    n = len(keys)
    for i in range(n - 1):
        p0, p1, p2, p3 = keys[max(i - 1, 0)], keys[i], keys[i + 1], keys[min(i + 2, n - 1)]
        for s in range(per):
            t = s / per
            row = []
            for a, b, c, d in zip(p0, p1, p2, p3):
                v = 0.5 * ((2 * b) + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t)
                # never overshoot the two keys it lies between
                row.append(min(max(v, min(b, c)), max(b, c)))
            out.append(tuple(row))
    out.append(tuple(keys[-1]))
    return out


class Model:
    def __init__(self, name):
        self.name = name
        self.bm = bmesh.new()
        self.mats = []
        self.colliders = []

    def _mat(self, mat):
        if mat not in self.mats:
            self.mats.append(mat)
        return self.mats.index(mat)

    def _merge(self, part, mat, sharp=35.0, up=None):
        bmesh.ops.recalc_face_normals(part, faces=part.faces[:])
        if up is None:
            if part.calc_volume(signed=True) < 0:
                bmesh.ops.reverse_faces(part, faces=part.faces[:])
        else:
            n = Vector()
            for f in part.faces:
                n += f.normal * f.calc_area()
            if n.dot(up) < 0:
                bmesh.ops.reverse_faces(part, faces=part.faces[:])
        idx = self._mat(mat)
        lim = math.radians(sharp)
        for f in part.faces:
            f.material_index = idx
            f.smooth = True
        for e in part.edges:
            e.smooth = len(e.link_faces) == 2 and e.calc_face_angle(0.0) < lim
        me = bpy.data.meshes.new('_part')
        part.to_mesh(me)
        part.free()
        self.bm.from_mesh(me)
        bpy.data.meshes.remove(me)

    # ---- shapes
    def shell(self, rings, mat, cap0=True, cap1=True, wrap=False, sharp=35.0):
        """A skin over rings of points (every ring the same count). wrap joins the last ring to the first (a torus)."""
        bm = bmesh.new()
        vr = [[bm.verts.new(p) for p in r] for r in rings]
        n = len(rings[0])
        R = len(rings)
        for i in range(R if wrap else R - 1):
            a, b = vr[i], vr[(i + 1) % R]
            for j in range(n):
                bm.faces.new((a[j], a[(j + 1) % n], b[(j + 1) % n], b[j]))
        if not wrap:
            for ring, do in ((vr[0], cap0), (vr[-1], cap1)):
                if not do:
                    continue
                c = Vector()
                for v in ring:
                    c += v.co
                cv = bm.verts.new(c / n)
                for j in range(n):
                    bm.faces.new((ring[j], ring[(j + 1) % n], cv))
        self._merge(bm, mat, sharp)

    def rbox(self, c, size, r, mat, seg=2, sharp=35.0):
        """A box with rounded edges, centred on c."""
        bm = bmesh.new()
        bmesh.ops.create_cube(bm, size=1.0)
        for v in bm.verts:
            v.co = Vector((v.co.x * size[0] + c[0], v.co.y * size[1] + c[1], v.co.z * size[2] + c[2]))
        if r > 0:
            bmesh.ops.bevel(bm, geom=bm.edges[:], offset=r, segments=seg, profile=0.5, affect='EDGES')
        self._merge(bm, mat, sharp)

    def lathe(self, base, axis, prof, mat, seg=20, sharp=35.0):
        """Turned shape: prof is (radius, distance along the axis) pairs."""
        axis = axis.normalized()
        u = axis.orthogonal().normalized()
        v = axis.cross(u)
        rings = [[base + axis * d + (u * math.cos(2 * math.pi * j / seg) + v * math.sin(2 * math.pi * j / seg)) * r for j in range(seg)] for r, d in prof]
        self.shell(rings, mat, sharp=sharp)

    def tube(self, pts, r, mat, seg=12, fillet=0.0, fseg=5, sharp=35.0):
        """A round pipe through points, with rounded bends of radius fillet."""
        pts = [Vector(p) for p in pts]
        path = [pts[0]]
        for i in range(1, len(pts) - 1):
            A, B, C = pts[i - 1], pts[i], pts[i + 1]
            d1, d2 = (A - B).normalized(), (C - B).normalized()
            ang = d1.angle(d2)
            if fillet <= 0 or ang > math.pi - 0.02:
                path.append(B)
                continue
            t = min(fillet / math.tan(ang / 2), (A - B).length * 0.49, (C - B).length * 0.49)
            rad = t * math.tan(ang / 2)
            centre = B + (d1 + d2).normalized() * (rad / math.sin(ang / 2))
            a0, a1 = (B + d1 * t - centre).normalized(), (B + d2 * t - centre).normalized()
            for k in range(fseg + 1):
                path.append(centre + a0.slerp(a1, k / fseg).normalized() * rad)
        path.append(pts[-1])
        rings = []
        u = None
        for i, p in enumerate(path):
            T = (path[min(i + 1, len(path) - 1)] - path[max(i - 1, 0)]).normalized()
            u = T.orthogonal().normalized() if u is None else (u - T * u.dot(T)).normalized()
            v = T.cross(u)
            rings.append([p + (u * math.cos(2 * math.pi * j / seg) + v * math.sin(2 * math.pi * j / seg)) * r for j in range(seg)])
        self.shell(rings, mat, sharp=sharp)

    def sheet(self, pts, mat, up):
        """One flat face seen from one side only (water in a bowl, the glass of a mirror). up is the side it is seen from."""
        bm = bmesh.new()
        bm.faces.new([bm.verts.new(p) for p in pts])
        self._merge(bm, mat, 35.0, up=Vector(up))

    def collider(self, lo, hi):
        self.colliders.append((Vector(lo), Vector(hi)))

    # ---- result
    def finish(self, collection):
        me = bpy.data.meshes.new(self.name)
        self.bm.to_mesh(me)
        self.bm.free()
        from . import materials
        for m in self.mats:
            me.materials.append(materials.get(m))
        ob = bpy.data.objects.new(self.name, me)
        collection.objects.link(ob)
        mod = ob.modifiers.new('normals', 'WEIGHTED_NORMAL')
        mod.keep_sharp = True
        for n, (lo, hi) in enumerate(self.colliders):
            bm = bmesh.new()
            bmesh.ops.create_cube(bm, size=1.0)
            c = (lo + hi) / 2
            s = hi - lo
            for v in bm.verts:
                v.co = Vector((v.co.x * s.x + c.x, v.co.y * s.y + c.y, v.co.z * s.z + c.z))
            cm = bpy.data.meshes.new(f'{self.name}_{n}_collider')
            bm.to_mesh(cm)
            bm.free()
            co = bpy.data.objects.new(f'{self.name}_{n}_collider', cm)
            co.parent = ob
            co.display_type = 'WIRE'
            co.hide_render = True
            collection.objects.link(co)
        return ob


def triangles(ob):
    return sum(len(p.vertices) - 2 for p in ob.data.polygons)


def bounds(ob):
    """Bounds in the kit's convention [x0, y0, z0, x1, y1, z1] with y up and +z the front."""
    xs = [v.co.x for v in ob.data.vertices]
    ys = [-v.co.y for v in ob.data.vertices]
    zs = [v.co.z for v in ob.data.vertices]
    return [round(v, 3) for v in (min(xs), min(zs), min(ys), max(xs), max(zs), max(ys))]


def inside_out(ob):
    """How many separate closed parts of a mesh look inwards. Should be 0."""
    bm = bmesh.new()
    bm.from_mesh(ob.data)
    bad = 0
    seen = set()
    for f0 in bm.faces:
        if f0.index in seen:
            continue
        island = []
        stack = [f0]
        seen.add(f0.index)
        while stack:
            f = stack.pop()
            island.append(f)
            for e in f.edges:
                for g in e.link_faces:
                    if g.index not in seen:
                        seen.add(g.index)
                        stack.append(g)
        if any(len(e.link_faces) != 2 for f in island for e in f.edges):
            continue
        vol = sum(f.verts[0].co.dot(f.verts[1].co.cross(f.verts[2].co)) for f in island if len(f.verts) == 3) if all(len(f.verts) == 3 for f in island) else None
        if vol is None:
            tmp = bmesh.new()
            vm = {}
            for f in island:
                tmp.faces.new([vm.setdefault(v.index, tmp.verts.new(v.co)) for v in f.verts])
            vol = tmp.calc_volume(signed=True)
            tmp.free()
        if vol < 0:
            bad += 1
    bm.free()
    return bad
