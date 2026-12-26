# Helper library for building the Arin character in Blender (exec'd via Blender MCP)
import bpy, bmesh, math
from mathutils import Vector, Matrix, Euler, Quaternion

TAU = math.tau
OBJS = []

# ---------------------------------------------------------------- materials
_M = {}
def srgb(hexs):
    h = hexs.lstrip('#'); c = [int(h[i:i + 2], 16) / 255.0 for i in (0, 2, 4)]
    return tuple((v / 12.92 if v <= 0.04045 else ((v + 0.055) / 1.055) ** 2.4) for v in c)

def M(name, hexcol, rough=.85, metal=0.0, emit=0.0):
    if name in _M: return _M[name]
    m = bpy.data.materials.get('Arin_' + name)
    if not m:
        m = bpy.data.materials.new('Arin_' + name); m.use_nodes = True
    b = next(n for n in m.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
    c = srgb(hexcol)
    b.inputs['Base Color'].default_value = (*c, 1.0)
    b.inputs['Roughness'].default_value = rough
    b.inputs['Metallic'].default_value = metal
    if emit:
        b.inputs['Emission Color'].default_value = (*c, 1.0)
        b.inputs['Emission Strength'].default_value = emit
    m.diffuse_color = (*c, 1.0); m.roughness = rough; m.metallic = metal
    _M[name] = m; return m

# ---------------------------------------------------------------- scene helpers
def new_scene(name):
    global OBJS
    sc = bpy.data.scenes.get(name)
    if sc:
        for o in list(sc.objects): bpy.data.objects.remove(o, do_unlink=True)
    else:
        sc = bpy.data.scenes.new(name)
    bpy.context.window.scene = sc
    OBJS = []
    return sc

def use_scene(name):
    global OBJS
    bpy.context.window.scene = bpy.data.scenes[name]
    OBJS = [o for o in bpy.context.scene.objects if o.type == 'MESH']

def _link(o):
    bpy.context.scene.collection.objects.link(o); OBJS.append(o)

def _orient_outward(o, center=None):
    me = o.data
    if not len(me.polygons): return
    if center is None:
        cs = [v.co for v in me.vertices]; center = sum(cs, Vector()) / len(cs)
    s = 0.0
    for p in me.polygons:
        s += p.normal.dot(p.center - center) * p.area
    if s < 0:
        bm = bmesh.new(); bm.from_mesh(me)
        bmesh.ops.reverse_faces(bm, faces=bm.faces)
        bm.to_mesh(me); bm.free(); me.update()

def _apply(o, mod):
    bpy.context.view_layer.objects.active = o
    for q in bpy.context.selected_objects: q.select_set(False)
    o.select_set(True)
    bpy.ops.object.modifier_apply(modifier=mod.name)
    o.select_set(False)

def _finish(o, subsurf=0, solidify=0.0, bevel=0.0, bevel_seg=2, smooth=True, recalc=True, mat_offset=1, center=None, order='sub_first'):
    me = o.data
    if smooth:
        for p in me.polygons: p.use_smooth = True
    if recalc:
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    else:
        _orient_outward(o, center)
    def add_ss(extra=0):
        md = o.modifiers.new('ss', 'SUBSURF'); md.levels = subsurf + extra; md.render_levels = subsurf + extra; return md
    def add_so():
        md = o.modifiers.new('so', 'SOLIDIFY'); md.thickness = solidify; md.offset = -1.0
        md.material_offset = mat_offset; md.material_offset_rim = mat_offset; return md
    if order == 'sub_first':
        if subsurf: _apply(o, add_ss())
        if solidify:
            # solidify thickness in world units after subsurf: fine
            _apply(o, add_so())
    else:
        if solidify: _apply(o, add_so())
        if subsurf: _apply(o, add_ss())
    if bevel:
        md = o.modifiers.new('bv', 'BEVEL'); md.width = bevel; md.segments = bevel_seg; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(40)
        _apply(o, md)
    me.update()
    return o

# ---------------------------------------------------------------- primitives
def mesh_obj(name, verts, faces, mats, smooth=True, mat_idx=None, recalc=True):
    me = bpy.data.meshes.new(name); me.from_pydata([tuple(v) for v in verts], [], faces); me.update()
    if not isinstance(mats, (list, tuple)): mats = [mats]
    for m in mats: me.materials.append(m)
    if mat_idx:
        for p, i in zip(me.polygons, mat_idx): p.material_index = i
    if smooth:
        for p in me.polygons: p.use_smooth = True
    if recalc:
        bm = bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm, faces=bm.faces); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); _link(o); return o

def loft(name, rings, mats, closed=True, cap_start=True, cap_end=True, smooth=True, subsurf=0, solidify=0.0, bevel=0.0, mat_offset=1, order='sub_first', recalc=True, center=None):
    """rings: list of rings (each list of Vector, same count). closed = ring is a loop."""
    n = len(rings[0]); verts = []; faces = []
    for r in rings: verts.extend([Vector(p) for p in r])
    for i in range(len(rings) - 1):
        a = i * n; b = (i + 1) * n
        m = n if closed else n - 1
        for j in range(m):
            k = (j + 1) % n
            faces.append((a + j, a + k, b + k, b + j))
    if cap_start and closed and n > 2: faces.append(tuple(reversed(range(n))))
    if cap_end and closed and n > 2: faces.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    o = mesh_obj(name, verts, faces, mats, smooth=smooth, recalc=recalc)
    if subsurf or solidify or bevel: _finish(o, subsurf=subsurf, solidify=solidify, bevel=bevel, smooth=smooth, recalc=False, mat_offset=mat_offset, order=order, center=center)
    return o

def ring_pts(center, rx, rz, n=16, a0=0.0, a1=None, rot_y=0.0):
    """Horizontal ellipse ring around +Y axis. angle 0 = +Z (back), pi = -Z (front), +X at pi/2.
    a0..a1 arc (open if a1 given) with n points inclusive for open arcs."""
    c = Vector(center); pts = []
    if a1 is None:
        for j in range(n):
            a = TAU * j / n
            p = Vector((rx * math.sin(a), 0, rz * math.cos(a)))
            if rot_y: p = Matrix.Rotation(rot_y, 3, 'Y') @ p
            pts.append(c + p)
    else:
        for j in range(n):
            a = a0 + (a1 - a0) * j / (n - 1)
            p = Vector((rx * math.sin(a), 0, rz * math.cos(a)))
            if rot_y: p = Matrix.Rotation(rot_y, 3, 'Y') @ p
            pts.append(c + p)
    return pts

def tube(name, pts, radii, mats, n=12, cap=True, subsurf=0, smooth=True, up_hint=None, solidify=0.0, bevel=0.0, recalc=True, mat_offset=1, order='sub_first'):
    """Parallel-transport tube along pts. radii: list (same length) of float or (rx, ry)."""
    P = [Vector(p) for p in pts]; k = len(P)
    if not isinstance(radii, (list, tuple)) or isinstance(radii, (int, float)): radii = [radii] * k
    if len(radii) != k: raise ValueError('%s: radii len %d != pts %d' % (name, len(radii), k))
    R = [(r, r) if isinstance(r, (int, float)) else r for r in radii]
    # tangents
    T = []
    for i in range(k):
        a = P[max(i - 1, 0)]; b = P[min(i + 1, k - 1)]
        t = (b - a)
        if t.length < 1e-9: t = Vector((0, 1, 0))
        T.append(t.normalized())
    # initial frame
    u = None
    if up_hint is not None:
        h = Vector(up_hint); u = h - T[0] * h.dot(T[0])
    if u is None or u.length < 1e-5:
        ref = Vector((1, 0, 0))
        if abs(T[0].dot(ref)) > 0.9: ref = Vector((0, 0, 1))
        u = ref - T[0] * ref.dot(T[0])
    u.normalize()
    rings = []
    for i in range(k):
        if i > 0:
            q = T[i - 1].rotation_difference(T[i]); u = (q @ u)
            u = (u - T[i] * u.dot(T[i])).normalized()
        v = T[i].cross(u).normalized()
        rx, ry = R[i]
        ring = [P[i] + u * (rx * math.cos(TAU * j / n)) + v * (ry * math.sin(TAU * j / n)) for j in range(n)]
        rings.append(ring)
    o = loft(name, rings, mats, closed=True, cap_start=cap, cap_end=cap, smooth=smooth, recalc=recalc)
    if subsurf or solidify or bevel: _finish(o, subsurf=subsurf, solidify=solidify, bevel=bevel, smooth=smooth, recalc=False, mat_offset=mat_offset, order=order)
    return o

def ellipsoid(name, c, r, mats, seg=20, rings=12, rot=None, subsurf=0):
    c = Vector(c)
    if isinstance(r, (int, float)): r = (r, r, r)
    rx, ry, rz = r
    Rm = rot if rot is not None else Matrix.Identity(3)
    if isinstance(Rm, (Euler, Quaternion)): Rm = Rm.to_matrix()
    verts = [c + Rm @ Vector((0, ry, 0))]; faces = []
    for i in range(1, rings):
        phi = math.pi * i / rings
        pr = math.sin(phi); py = math.cos(phi)
        for j in range(seg):
            th = TAU * j / seg
            verts.append(c + Rm @ Vector((rx * pr * math.cos(th), ry * py, rz * pr * math.sin(th))))
    verts.append(c + Rm @ Vector((0, -ry, 0)))
    top = 0; bot = len(verts) - 1
    def idx(i, j): return 1 + (i - 1) * seg + (j % seg)
    for j in range(seg):
        faces.append((top, idx(1, j), idx(1, j + 1)))
        faces.append((bot, idx(rings - 1, j + 1), idx(rings - 1, j)))
    for i in range(1, rings - 1):
        for j in range(seg):
            faces.append((idx(i, j), idx(i + 1, j), idx(i + 1, j + 1), idx(i, j + 1)))
    o = mesh_obj(name, verts, faces, mats)
    if subsurf: _finish(o, subsurf=subsurf)
    return o

def box(name, center, size, mats, rot=None, bevel=0.0, bevel_seg=2, subsurf=0, smooth=True):
    c = Vector(center); sx, sy, sz = [v * .5 for v in size]
    loc = [(-sx, -sy, -sz), (sx, -sy, -sz), (sx, sy, -sz), (-sx, sy, -sz), (-sx, -sy, sz), (sx, -sy, sz), (sx, sy, sz), (-sx, sy, sz)]
    Rm = Matrix.Identity(3)
    if rot is not None:
        if isinstance(rot, (Euler, Quaternion)): Rm = rot.to_matrix()
        else: Rm = Euler(rot, 'XYZ').to_matrix()
    verts = [c + Rm @ Vector(p) for p in loc]
    faces = [(0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]
    o = mesh_obj(name, verts, faces, mats, smooth=smooth, recalc=True)
    if bevel or subsurf: _finish(o, bevel=bevel, bevel_seg=bevel_seg, subsurf=subsurf, smooth=smooth, recalc=False)
    return o

def prism(name, pts2d, thick, mats, origin=(0, 0, 0), u=(1, 0, 0), v=(0, 1, 0), w=None, bevel=0.0):
    """Extrude a 2D polygon (local u,v; CCW) by thick along w (default u x v). centred on origin along w."""
    o0 = Vector(origin); U = Vector(u).normalized(); V = Vector(v).normalized()
    W = Vector(w).normalized() if w is not None else U.cross(V).normalized()
    n = len(pts2d); verts = []
    for s in (-.5, .5):
        for (x, y) in pts2d:
            verts.append(o0 + U * x + V * y + W * (s * thick))
    faces = [tuple(reversed(range(n))), tuple(range(n, 2 * n))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    o = mesh_obj(name, verts, faces, mats, smooth=False)
    if bevel: _finish(o, bevel=bevel, bevel_seg=1, smooth=False, recalc=False)
    return o

def bez(p0, p1, p2, t):
    p0 = Vector(p0); p1 = Vector(p1); p2 = Vector(p2); u = 1 - t
    return p0 * (u * u) + p1 * (2 * u * t) + p2 * (t * t)

def lock(name, p0, p1, p2, w0, w1, mats, thick=0.6, up=None, steps=7, n=10, subsurf=1, bulge=0.0, smooth=True):
    """Curved flattened hair lock / ribbon along a quadratic bezier. Width axis = tangent x up_hint."""
    p0 = Vector(p0); p1 = Vector(p1); p2 = Vector(p2)
    pts = [bez(p0, p1, p2, i / (steps - 1)) for i in range(steps)]
    k = len(pts)
    T = []
    for i in range(k):
        a = pts[max(i - 1, 0)]; b = pts[min(i + 1, k - 1)]
        T.append((b - a).normalized())
    rings = []
    hint0 = Vector(up) if up is not None else Vector((0, 0, 1))
    for i in range(k):
        t = i / (k - 1)
        wid = w0 + (w1 - w0) * t
        # taper to a point near the tip
        taper = (1 - t ** 1.6)
        wid = max(wid * (0.25 + 0.75 * taper), 0.0006) if w1 <= 1e-6 else wid
        th = wid * thick * (1.0 if w1 > 1e-6 else (0.55 + 0.45 * taper))
        th = max(th, 0.0008)
        h = hint0 - T[i] * hint0.dot(T[i])
        if h.length < 1e-5: h = Vector((0, 1, 0)) - T[i] * T[i].y
        h.normalize()
        s = T[i].cross(h).normalized()
        ring = []
        for j in range(n):
            a = TAU * j / n
            ring.append(pts[i] + s * (wid * math.cos(a)) + h * (th * math.sin(a)))
        rings.append(ring)
    return loft(name, rings, mats, closed=True, cap_start=True, cap_end=True, smooth=smooth, subsurf=subsurf)

def sel_only(objs):
    for q in bpy.context.selected_objects: q.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

def join(objs, name):
    objs = [o for o in objs if o is not None]
    sel_only(objs); bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name
    return o

def apply_mods(o):
    sel_only([o])
    for m in list(o.modifiers):
        try: bpy.ops.object.modifier_apply(modifier=m.name)
        except Exception as e: print('mod apply fail', o.name, m.name, e)

def export_glb(objs, path, apply=False):
    sel_only(objs)
    kw = dict(filepath=path, export_format='GLB', use_selection=True, export_yup=True, export_apply=apply, export_materials='EXPORT', export_cameras=False, export_lights=False, export_animations=False)
    try:
        bpy.ops.export_scene.gltf(**kw)
    except TypeError as e:
        print('export kwargs issue', e)
        kw.pop('export_animations', None); kw.pop('export_cameras', None); kw.pop('export_lights', None)
        bpy.ops.export_scene.gltf(**kw)
    print('exported', path)
