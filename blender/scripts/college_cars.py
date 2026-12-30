"""Builds the low-poly campus car fleet in Blender.

Run headless from the repo root:
    python blender/scripts/college_cars_tex.py
    blender -b --factory-startup -P blender/scripts/college_cars.py

Outputs:
    blender/college_cars.blend            editable showroom with all seven cars
    assets/car_<kind>.glb                 in-game assets (hatch, sedan, coupe, suv, mpv, jeep, van)
    blender/renders/car_<kind>.png        per-car preview renders
    blender/renders/car_lineup.png        showroom row

Modelling axes: +X forward, +Y left, +Z up, origin on the ground under the centre.
glTF export (Y up) gives +X forward, +Y up, -Z left, matching placeCars() in src/models.js.
Body paint is exported white; the game tints each instance via CARCOL through InstancedMesh colour.
"""
import math
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
TEX = ROOT / "blender" / "tmp_tex"
BLEND = ROOT / "blender" / "college_cars.blend"
ASSETS = ROOT / "assets"
RENDERS = ROOT / "blender" / "renders"
RENDERS.mkdir(parents=True, exist_ok=True)

# ------------------------------------------------------------------ scene reset (factory startup)
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for c in list(bpy.data.collections):
    bpy.data.collections.remove(c)
for me in list(bpy.data.meshes):
    bpy.data.meshes.remove(me)
for ma in list(bpy.data.materials):
    bpy.data.materials.remove(ma)

scene = bpy.context.scene
scene.name = "CollegeCars"
col = bpy.data.collections.new("CollegeCars")
scene.collection.children.link(col)
bpy.context.view_layer.layer_collection.children[col.name]


def set_active_collection(c):
    bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[c.name]


# ------------------------------------------------------------------ materials
def s2l(c):
    c = c / 255.0
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgb(hexstr):
    h = hexstr.lstrip("#")
    return tuple(s2l(int(h[i:i + 2], 16)) for i in (0, 2, 4))


def mat(name, color, rough=0.5, metal=0.0, emit=None, emit_strength=0.0, tex=None):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    m.use_backface_culling = False
    bsdf = m.node_tree.nodes.get("Principled BSDF")
    c = rgb(color)
    bsdf.inputs["Base Color"].default_value = (*c, 1.0)
    bsdf.inputs["Roughness"].default_value = rough
    bsdf.inputs["Metallic"].default_value = metal
    if emit:
        e = bsdf.inputs.get("Emission Color") or bsdf.inputs.get("Emission")
        if e:
            e.default_value = (*rgb(emit), 1.0)
        s = bsdf.inputs.get("Emission Strength")
        if s:
            s.default_value = emit_strength
    if tex:
        img = bpy.data.images.load(str(TEX / tex))
        img.colorspace_settings.name = "sRGB"
        node = m.node_tree.nodes.new("ShaderNodeTexImage")
        node.image = img
        node.location = (-420, 240)
        m.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    m.diffuse_color = (*c, 1.0)
    return m


# CarPaint is exported pure white so per-instance colours multiply cleanly in three.js.
PAINT = mat("CarPaint", "#ffffff", 0.30, 0.22)
GLASS = mat("CarGlass", "#0c1419", 0.06, 0.42)
TRIM = mat("CarTrim", "#17181a", 0.74, 0.04)
CHROME = mat("CarChrome", "#cfd3d6", 0.18, 0.95)
HEAD = mat("CarHeadlight", "#f4eed8", 0.12, 0.15, "#fff3d2", 0.30)
TAIL = mat("CarTail", "#a51c17", 0.20, 0.10, "#a51c17", 0.16)
AMBER = mat("CarAmber", "#e07a16", 0.22, 0.10, "#e07a16", 0.18)
PLATE = mat("CarPlate", "#ffffff", 0.50, 0.0, tex="car_plate.png")
PAINT_WHITE = PAINT.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value[:]


def set_paint(hexstr):
    PAINT.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (*rgb(hexstr), 1.0)


# ------------------------------------------------------------------ geometry helpers
PARTS = []


def register(ob, material):
    ob.data.materials.clear()
    ob.data.materials.append(material)
    for p in ob.data.polygons:
        p.use_smooth = False
    PARTS.append(ob)
    return ob


def apply_scale(ob):
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    ob.select_set(False)


def bevel(ob, width, segments=1):
    if width <= 0:
        return
    md = ob.modifiers.new("bevel", "BEVEL")
    md.width = width
    md.segments = segments
    md.limit_method = "ANGLE"
    md.angle_limit = math.radians(32)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier=md.name)
    ob.select_set(False)


def box(name, center, size, material, bev=0.0, rot=(0.0, 0.0, 0.0), segs=1):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center, rotation=rot)
    ob = bpy.context.object
    ob.name = name
    ob.scale = size
    apply_scale(ob)
    bevel(ob, bev, segs)
    return register(ob, material)


def cyl(name, radius, depth, center, axis, material, verts=16):
    rot = {"X": (0.0, math.pi / 2, 0.0), "Y": (math.pi / 2, 0.0, 0.0), "Z": (0.0, 0.0, 0.0)}[axis]
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, end_fill_type="NGON",
                                        location=center, rotation=rot)
    ob = bpy.context.object
    ob.name = name
    return register(ob, material)


def mesh_from(name, verts, faces, material, hint=None, single_orient=False):
    if hint is not None and single_orient:
        h = Vector(hint)
        V = [Vector(v) for v in verts]
        out = []
        for f in faces:
            n = (V[f[1]] - V[f[0]]).cross(V[f[2]] - V[f[0]])
            out.append(tuple(reversed(f)) if n.dot(h) < 0 else tuple(f))
        faces = out
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], faces)
    me.update()
    if not (hint is not None and single_orient):
        bm = bmesh.new()
        bm.from_mesh(me)
        bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
        bm.to_mesh(me)
        bm.free()
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return register(ob, material)


def loft(name, rings, material, bev=0.0, cap_start=True, cap_end=True):
    n = len(rings[0])
    verts = [p for ring in rings for p in ring]
    faces = []
    for a in range(len(rings) - 1):
        for b in range(n):
            c = (b + 1) % n
            faces.append((a * n + b, a * n + c, (a + 1) * n + c, (a + 1) * n + b))
    if cap_start:
        faces.append(tuple(reversed(range(n))))
    if cap_end:
        faces.append(tuple(range((len(rings) - 1) * n, len(rings) * n)))
    ob = mesh_from(name, verts, faces, material)
    bevel(ob, bev, 1)
    return ob


def body_ring(x, w, zb, zt, wt, crown=0.03):
    h = max(zt - zb, 0.08)
    pts = [
        (x, 0.0, zb),
        (x, w - 0.17, zb),
        (x, w - 0.035, zb + 0.05 * h),
        (x, w, zb + 0.22 * h),
        (x, w, zb + 0.78 * h),
        (x, w - 0.03, zb + 0.95 * h),
        (x, wt + 0.03, zt - min(0.015, 0.05 * h)),
        (x, wt, zt),
        (x, 0.0, zt + crown),
    ]
    return pts + [(px, -py, pz) for (px, py, pz) in reversed(pts[1:-1])]


def gh_ring(x, zb, zt, yb, yt, crown=0.035):
    h = max(zt - zb, 0.04)
    ym = yb + (yt - yb) * 0.58
    pts = [
        (x, 0.0, zb - 0.02),
        (x, yb * 0.55, zb - 0.012),
        (x, yb, zb + 0.015),
        (x, ym, zb + h * 0.56),
        (x, yt + 0.008, zb + min(h * 0.93, h - 0.01)),
        (x, yt * 0.88, zt - 0.004),
        (x, yt * 0.46, zt + crown * 0.72),
        (x, 0.0, zt + crown),
    ]
    return pts + [(px, -py, pz) for (px, py, pz) in reversed(pts[1:-1])]


# glass patch helpers -------------------------------------------------------------
ARC = [4, 5, 6, 7, 8, 9, 10]  # top arc of a greenhouse ring, left corner -> roof centre -> right corner


def arc_point(ring, idx, s, lerp_to=None, v=0.0):
    m = len(idx) - 1
    t = min(max(s, 0.0), float(m))
    i = min(int(t), m - 1)
    f = t - i
    a = Vector(ring[idx[i]]).lerp(Vector(ring[idx[i + 1]]), f)
    if lerp_to is None:
        return a
    b = Vector(lerp_to[idx[i]]).lerp(Vector(lerp_to[idx[i + 1]]), f)
    return a.lerp(b, v)


def glass_point(A, B, idx, s, v, hint, off):
    e = 0.025
    p = arc_point(A, idx, s, B, v)
    ps = arc_point(A, idx, min(len(idx) - 1.0, s + e), B, v) - arc_point(A, idx, max(0.0, s - e), B, v)
    pv = arc_point(A, idx, s, B, min(1.0, v + e)) - arc_point(A, idx, s, B, max(0.0, v - e))
    n = ps.cross(pv)
    if n.length < 1e-9:
        return p
    n.normalize()
    if n.dot(hint) < 0:
        n = -n
    return p + n * off


def patch(name, A, B, s0, s1, v0, v1, hint, material, off, nu=6, nv=2, idx=ARC):
    h = Vector(hint)
    verts, faces = [], []
    for j in range(nv + 1):
        v = v0 + (v1 - v0) * j / nv
        for i in range(nu + 1):
            s = s0 + (s1 - s0) * i / nu
            verts.append(tuple(glass_point(A, B, idx, s, v, h, off)))
    for j in range(nv):
        for i in range(nu):
            a = j * (nu + 1) + i
            faces.append((a, a + 1, a + nu + 2, a + nu + 1))
    return mesh_from(name, verts, faces, material, hint=hint, single_orient=True)


def vplane(name, x, facing, y0, y1, z0, z1, material):
    if facing > 0:
        v = [(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)]
    else:
        v = [(x, y1, z0), (x, y0, z0), (x, y0, z1), (x, y1, z1)]
    me = bpy.data.meshes.new(name)
    me.from_pydata(v, [], [(0, 1, 2, 3)])
    me.update()
    layer = me.uv_layers.new(name="UVMap")
    for i, loop in enumerate(me.loops):
        layer.data[i].uv = [(0, 0), (1, 0), (1, 1), (0, 1)][loop.vertex_index]
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return register(ob, material)


def arch_fan(name, x, sgn, r, R, y, zbot, material, n=12):
    zc = r
    lo = max(-1.0, min(1.0, (zbot - zc) / R))
    a0 = math.asin(lo)
    a1 = math.pi - a0
    verts = [(x, y, zc)]
    for i in range(n + 1):
        a = a0 + (a1 - a0) * i / n
        verts.append((x + R * math.cos(a), y, zc + R * math.sin(a)))
    faces = [(0, 1 + i, 2 + i) for i in range(n)]
    return mesh_from(name, verts, faces, material, hint=(0, sgn, 0), single_orient=True)


def wheel_set(x, sgn, r, tw, body_w, hw, cladding=False, zbot=0.20):
    yc = sgn * (hw - 0.085)
    yo = hw - 0.085 + tw * 0.5
    cyl("Tyre", r, tw, (x, yc, r), "Y", TRIM, 22)
    cyl("Sidewall", r * 0.90, tw + 0.012, (x, yc, r), "Y", TRIM, 20)
    cyl("Rim", r * 0.63, 0.024, (x, sgn * (yo + 0.004), r), "Y", CHROME, 20)
    cyl("RimInset", r * 0.48, 0.016, (x, sgn * (yo + 0.018), r), "Y", TRIM, 18)
    for k in range(5):
        a = k * math.tau / 5 + 0.31
        box("Spoke", (x + math.cos(a) * r * 0.29, sgn * (yo + 0.026), r + math.sin(a) * r * 0.29),
            (r * 0.46, 0.014, r * 0.115), CHROME, rot=(0.0, -a, 0.0))
    cyl("HubCap", r * 0.15, 0.02, (x, sgn * (yo + 0.028), r), "Y", CHROME, 14)
    R = r * (1.34 if cladding else 1.19)
    arch_fan("Arch", x, sgn, r, R, sgn * (body_w + (0.012 if cladding else 0.007)), zbot, TRIM)


# ------------------------------------------------------------------ details shared by all cars
def add_details(kind, S, hw, body_at, gh_at, grings):
    L, W, H = S["L"], S["W"], S["H"]
    fx = L / 2

    def bx(name, cx, cy, cz, sx, sy, sz, material, bev=0.0, rot=(0.0, 0.0, 0.0)):
        return box(name, (cx, cy, cz), (sx, sy, sz), material, bev=bev, rot=rot)

    def pair(name, cx, cy, cz, sx, sy, sz, material, bev=0.0, rz=0.0):
        for s in (-1, 1):
            bx(name, cx, s * cy, cz, sx, sy, sz, material, bev=bev, rot=(0.0, 0.0, s * rz))

    def handle(x, z, y_off=0.012, w=0.125, material=CHROME, h=0.028):
        for s in (-1, 1):
            bx("Handle", x, s * (body_at(x)[0] + y_off), z, w, 0.022, h, material, bev=0.006)

    def mirror(mx, mz, my=None, size=(0.065, 0.155, 0.10), material=PAINT):
        if my is None:
            zb, zt, ybf, ytf, cr = gh_at(mx)
            my = ybf * hw + 0.150
        for s in (-1, 1):
            bx("MirrorCap", mx, s * my, mz, size[0], size[1], size[2], material, bev=0.022)
            bx("MirrorArm", mx - 0.02, s * (my - size[1] * 0.5), mz - 0.02, 0.05, 0.09, 0.028, TRIM, bev=0.008)
            bx("MirrorGlass", mx - size[0] * 0.5 - 0.003, s * my, mz, 0.008, size[1] * 0.80, size[2] * 0.78, GLASS)

    def plates(zf, zr, xf_off=0.03, xr_off=0.03, hw_plate=0.185, h_plate=0.048):
        vplane("PlateF", fx + xf_off, 1, -hw_plate, hw_plate, zf - h_plate, zf + h_plate, PLATE)
        vplane("PlateR", -fx - xr_off, -1, -hw_plate, hw_plate, zr - h_plate, zr + h_plate, PLATE)

    def rails(x0, x1, y, z, sz=0.042, sy=0.05):
        for s in (-1, 1):
            bx("RoofRail", (x0 + x1) * 0.5, s * y, z, abs(x1 - x0), sy, sz, TRIM, bev=0.012)
            for xe in (x0 + 0.10, x1 - 0.10):
                bx("RoofRailFoot", xe, s * y, z - sz * 0.62, 0.09, sy * 0.8, sz * 0.8, TRIM, bev=0.006)

    if kind == "hatch":
        bx("Grille", fx + 0.012, 0, 0.535, 0.05, 0.60, 0.07, TRIM, bev=0.012)
        bx("GrilleBar", fx + 0.040, 0, 0.565, 0.012, 0.50, 0.018, CHROME, bev=0.004)
        pair("Headlight", fx - 0.004, 0.455, 0.595, 0.11, 0.27, 0.085, HEAD, bev=0.02, rz=0.36)
        pair("Indicator", fx - 0.030, 0.565, 0.545, 0.05, 0.07, 0.045, AMBER, bev=0.012, rz=0.40)
        bx("Intake", fx + 0.010, 0, 0.375, 0.05, 0.86, 0.10, TRIM, bev=0.014)
        pair("Fog", fx + 0.020, 0.545, 0.40, 0.03, 0.085, 0.05, HEAD, bev=0.010, rz=0.10)
        plates(0.475, 0.665, 0.030, 0.014)
        pair("Tail", -fx + 0.002, 0.515, 0.815, 0.035, 0.22, 0.12, TAIL, bev=0.018, rz=0.14)
        pair("TailAmber", -fx + 0.012, 0.53, 0.725, 0.03, 0.16, 0.035, AMBER, bev=0.008, rz=0.14)
        mirror(0.585, 1.025)
        handle(-0.27, 0.895)
        handle(-0.93, 0.905)

    elif kind == "sedan":
        bx("Grille", fx + 0.016, 0, 0.665, 0.04, 0.62, 0.125, TRIM, bev=0.018)
        bx("GrilleTop", fx + 0.034, 0, 0.735, 0.018, 0.64, 0.022, CHROME, bev=0.004)
        bx("GrilleBot", fx + 0.034, 0, 0.598, 0.018, 0.64, 0.022, CHROME, bev=0.004)
        for yy in (-0.22, -0.11, 0.0, 0.11, 0.22):
            bx("GrilleSlat", fx + 0.034, yy, 0.665, 0.018, 0.022, 0.115, CHROME, bev=0.003)
        pair("Headlight", fx - 0.006, 0.505, 0.672, 0.11, 0.27, 0.062, HEAD, bev=0.018, rz=0.32)
        bx("Intake", fx + 0.010, 0, 0.385, 0.045, 0.96, 0.095, TRIM, bev=0.014)
        pair("Fog", fx + 0.022, 0.58, 0.41, 0.03, 0.09, 0.045, HEAD, bev=0.010, rz=0.12)
        plates(0.475, 0.705, 0.028, 0.016)
        pair("Tail", -fx + 0.004, 0.565, 0.855, 0.035, 0.26, 0.10, TAIL, bev=0.018, rz=0.14)
        mirror(0.70, 1.055)
        handle(-0.24, 0.925)
        handle(-0.95, 0.935)

    elif kind == "coupe":
        bx("Grille", fx + 0.012, 0, 0.495, 0.05, 0.74, 0.075, TRIM, bev=0.014)
        bx("GrilleBar", fx + 0.038, 0, 0.525, 0.012, 0.66, 0.016, CHROME, bev=0.004)
        pair("Headlight", fx - 0.008, 0.505, 0.555, 0.11, 0.29, 0.052, HEAD, bev=0.016, rz=0.34)
        bx("Intake", fx + 0.008, 0, 0.335, 0.045, 0.94, 0.085, TRIM, bev=0.014)
        plates(0.41, 0.63, 0.026, 0.016)
        pair("Tail", -fx + 0.004, 0.56, 0.775, 0.035, 0.25, 0.08, TAIL, bev=0.016, rz=0.14)
        mirror(0.52, 0.935)
        handle(-0.12, 0.815)
        handle(-0.84, 0.825)

    elif kind == "suv":
        bx("Grille", fx + 0.016, 0, 0.80, 0.05, 0.76, 0.15, TRIM, bev=0.02)
        bx("GrilleBar1", fx + 0.044, 0, 0.765, 0.014, 0.68, 0.026, CHROME, bev=0.004)
        bx("GrilleBar2", fx + 0.044, 0, 0.835, 0.014, 0.68, 0.026, CHROME, bev=0.004)
        pair("Headlight", fx - 0.008, 0.575, 0.835, 0.11, 0.28, 0.082, HEAD, bev=0.018, rz=0.36)
        bx("BumperF", fx + 0.004, 0, 0.435, 0.10, 1.46, 0.17, TRIM, bev=0.03)
        bx("SkidF", fx + 0.058, 0, 0.372, 0.022, 0.56, 0.07, CHROME, bev=0.008)
        pair("Fog", fx + 0.058, 0.58, 0.45, 0.02, 0.10, 0.055, HEAD, bev=0.01)
        plates(0.475, 0.66, 0.066, 0.03)
        pair("Tail", -fx + 0.002, 0.62, 0.955, 0.035, 0.21, 0.155, TAIL, bev=0.02, rz=0.16)
        bx("BumperR", -fx - 0.004, 0, 0.44, 0.10, 1.46, 0.17, TRIM, bev=0.03)
        bx("SkidR", -fx - 0.058, 0, 0.378, 0.022, 0.52, 0.065, CHROME, bev=0.008)
        for s in (-1, 1):
            bx("Sill", 0.0, s * (hw + 0.004), 0.325, 2.0, 0.028, 0.15, TRIM, bev=0.008)
            bx("DoorClad", -0.35, s * (hw + 0.010), 0.52, 1.7, 0.022, 0.06, TRIM, bev=0.006)
        rails(-1.55, 0.38, 0.55, 1.705)
        mirror(0.60, 1.215)
        handle(-0.14, 1.01)
        handle(-0.86, 1.02)

    elif kind == "mpv":
        bx("Grille", fx + 0.016, 0, 0.675, 0.05, 0.78, 0.125, TRIM, bev=0.02)
        bx("GrilleBar1", fx + 0.044, 0, 0.645, 0.014, 0.70, 0.024, CHROME, bev=0.004)
        bx("GrilleBar2", fx + 0.044, 0, 0.705, 0.014, 0.70, 0.024, CHROME, bev=0.004)
        pair("Headlight", fx - 0.006, 0.545, 0.69, 0.11, 0.28, 0.088, HEAD, bev=0.018, rz=0.34)
        bx("Intake", fx + 0.010, 0, 0.415, 0.05, 1.06, 0.10, TRIM, bev=0.018)
        plates(0.555, 0.685, 0.030, 0.024)
        pair("Tail", -fx + 0.002, 0.635, 0.93, 0.035, 0.16, 0.30, TAIL, bev=0.02, rz=0.10)
        pair("TailAmber", -fx + 0.012, 0.64, 0.80, 0.03, 0.14, 0.045, AMBER, bev=0.01, rz=0.10)
        rails(-1.60, 0.48, 0.60, 1.835, sz=0.04)
        rc = grings[-2][7]
        bx("Spoiler", rc[0] - 0.05, 0, rc[2] + 0.005, 0.22, 1.18, 0.045, PAINT, bev=0.016, rot=(0.0, 0.16, 0.0))
        mirror(0.78, 1.115)
        handle(-0.02, 0.975)
        handle(-0.74, 0.985)

    elif kind == "jeep":
        bx("Grille", fx + 0.016, 0, 0.865, 0.04, 0.72, 0.18, TRIM, bev=0.02)
        for yy in (-0.25, -0.15, -0.05, 0.05, 0.15, 0.25):
            bx("GrilleSlat", fx + 0.036, yy, 0.865, 0.02, 0.058, 0.155, PAINT, bev=0.008)
        for s in (-1, 1):
            cyl("HeadBezel", 0.078, 0.05, (fx + 0.030, s * 0.445, 0.875), "X", CHROME, 18)
            cyl("HeadLens", 0.060, 0.03, (fx + 0.056, s * 0.445, 0.875), "X", HEAD, 18)
        pair("Indicator", fx + 0.020, 0.625, 0.80, 0.045, 0.10, 0.05, AMBER, bev=0.012, rz=0.25)
        bx("BumperF", fx + 0.070, 0, 0.585, 0.14, 1.66, 0.16, TRIM, bev=0.035)
        bx("SkidF", fx + 0.132, 0, 0.528, 0.03, 0.62, 0.06, CHROME, bev=0.01)
        vplane("PlateF", fx + 0.142, 1, -0.185, 0.185, 0.555, 0.651, PLATE)
        pair("Tail", -fx + 0.004, 0.735, 0.86, 0.035, 0.10, 0.20, TAIL, bev=0.018, rz=0.08)
        bx("BumperR", -fx - 0.055, 0, 0.60, 0.14, 1.66, 0.15, TRIM, bev=0.035)
        vplane("PlateR", -fx - 0.127, -1, -0.185, 0.185, 0.57, 0.666, PLATE)
        sx = -fx - 0.085
        cyl("SpareTyre", 0.335, 0.21, (sx, 0, 1.22), "X", TRIM, 22)
        cyl("SpareRim", 0.20, 0.03, (sx - 0.090, 0, 1.22), "X", CHROME, 18)
        cyl("SpareInset", 0.145, 0.02, (sx - 0.104, 0, 1.22), "X", TRIM, 16)
        cyl("SpareHub", 0.055, 0.025, (sx - 0.112, 0, 1.22), "X", CHROME, 12)
        for s in (-1, 1):
            bx("SideStep", -0.05, s * (hw + 0.035), 0.375, 1.36, 0.12, 0.05, TRIM, bev=0.014)
            bx("Sill", 0.0, s * (hw + 0.004), 0.44, 2.2, 0.026, 0.12, TRIM, bev=0.008)
        mirror(0.62, 1.235, my=hw + 0.075, size=(0.075, 0.17, 0.13))
        handle(0.06, 1.045, material=TRIM, h=0.034)
        handle(-0.58, 1.05, material=TRIM, h=0.034)
        handle(-1.30, 1.05, material=TRIM, h=0.034)

    elif kind == "van":
        bx("Grille", fx + 0.016, 0, 0.775, 0.05, 0.72, 0.105, TRIM, bev=0.016)
        bx("GrilleBar1", fx + 0.044, 0, 0.752, 0.014, 0.64, 0.022, CHROME, bev=0.004)
        bx("GrilleBar2", fx + 0.044, 0, 0.798, 0.014, 0.64, 0.022, CHROME, bev=0.004)
        pair("Headlight", fx - 0.006, 0.50, 0.80, 0.11, 0.30, 0.095, HEAD, bev=0.02, rz=0.28)
        pair("Indicator", fx - 0.012, 0.665, 0.775, 0.05, 0.07, 0.05, AMBER, bev=0.012, rz=0.5)
        bx("Intake", fx + 0.010, 0, 0.515, 0.05, 0.96, 0.08, TRIM, bev=0.016)
        bx("BumperF", fx + 0.045, 0, 0.42, 0.12, 1.62, 0.14, TRIM, bev=0.032)
        vplane("PlateF", fx + 0.110, 1, -0.185, 0.185, 0.435, 0.531, PLATE)
        pair("Tail", -fx + 0.002, 0.675, 0.93, 0.035, 0.14, 0.30, TAIL, bev=0.02, rz=0.05)
        pair("TailAmber", -fx + 0.016, 0.68, 0.745, 0.03, 0.11, 0.05, AMBER, bev=0.01)
        bx("BumperR", -fx - 0.045, 0, 0.46, 0.12, 1.64, 0.15, TRIM, bev=0.032)
        vplane("PlateR", -fx - 0.032, -1, -0.185, 0.185, 0.76, 0.856, PLATE)
        rc = grings[-2][7]
        bx("Spoiler", rc[0] - 0.02, 0, rc[2] + 0.01, 0.20, 1.12, 0.04, PAINT, bev=0.014, rot=(0.0, 0.16, 0.0))
        for s in (-1, 1):
            bx("Sill", 0.0, s * (hw + 0.004), 0.31, 3.2, 0.026, 0.13, TRIM, bev=0.008)
            bx("SlideRail", -1.34, s * (hw + 0.006), 0.985, 0.95, 0.018, 0.032, TRIM, bev=0.004)
        mirror(0.90, 1.15, my=hw + 0.085, size=(0.07, 0.16, 0.12), material=PAINT)
        handle(0.10, 1.00, material=TRIM, h=0.034)
        handle(-0.62, 1.01, material=TRIM, h=0.034)


# ------------------------------------------------------------------ build one car
def build_car(kind, S):
    global PARTS
    PARTS = []
    L, W, H = S["L"], S["W"], S["H"]
    hw = W / 2
    body, gh = S["body"], S["gh"]

    def body_at(x):
        xs = [b[0] for b in body]
        if x >= xs[0]:
            b = body[0]
            return (b[1] * hw, b[2], b[3])
        if x <= xs[-1]:
            b = body[-1]
            return (b[1] * hw, b[2], b[3])
        for a, b in zip(body[:-1], body[1:]):
            if b[0] <= x <= a[0]:
                t = (a[0] - x) / (a[0] - b[0])
                return tuple((a[k] + (b[k] - a[k]) * t) * (hw if k == 1 else 1.0) for k in (1, 2, 3))
        b = body[-1]
        return (b[1] * hw, b[2], b[3])

    def gh_at(x):
        xs = [g[0] for g in gh]
        if x >= xs[0]:
            return gh[0][1:]
        if x <= xs[-1]:
            return gh[-1][1:]
        for a, b in zip(gh[:-1], gh[1:]):
            if b[0] <= x <= a[0]:
                t = (a[0] - x) / (a[0] - b[0])
                return tuple(a[k] + (b[k] - a[k]) * t for k in range(1, 6))
        return gh[-1][1:]

    # lower body shell
    bring = [body_ring(x, wf * hw, zb, zt, wtf * hw, S.get("crown", 0.03)) for (x, wf, zb, zt, wtf) in body]
    loft("Body", bring, PAINT, bev=S.get("bev", 0.024))
    # greenhouse
    grings = [gh_ring(x, zb, zt, ybf * hw, ytf * hw, cr) for (x, zb, zt, ybf, ytf, cr) in gh]
    loft("Greenhouse", grings, PAINT, bev=S.get("gbev", 0.016))
    # windshield + rear window
    patch("WSFrame", grings[0], grings[1], 0.20, 5.80, 0.035, 0.95, (1, 0, 0.3), TRIM, 0.006)
    patch("WSGlass", grings[0], grings[1], 0.42, 5.58, 0.10, 0.90, (1, 0, 0.3), GLASS, 0.014)
    patch("RWFrame", grings[-1], grings[-2], 0.20, 5.80, 0.035, 0.95, (-1, 0, 0.3), TRIM, 0.006)
    patch("RWGlass", grings[-1], grings[-2], 0.42, 5.58, 0.12, 0.90, (-1, 0, 0.3), GLASS, 0.014)

    # side windows: black surround + tinted pane on the greenhouse flank
    def side_pt(x, f, sgn, off):
        zb, zt, ybf, ytf, cr = gh_at(x)
        yb, yt = ybf * hw, ytf * hw
        return (x, yb + (yt - yb) * f + sgn * off, zb + f * (zt - zb))

    def side_quad(name, xa, xb, sgn, f0, f1, material, off):
        verts = [side_pt(xa, f0, sgn, off), side_pt(xb, f0, sgn, off), side_pt(xb, f1, sgn, off), side_pt(xa, f1, sgn, off)]
        mesh_from(name, verts, [(0, 1, 2, 3)], material, hint=(0, sgn, 0), single_orient=True)

    for (xa, xb) in S["windows"]:
        for sgn in (-1, 1):
            side_quad("WinFrame", xa - 0.035, xb + 0.035, sgn, 0.055, 0.835, TRIM, 0.008)
            side_quad("WinGlass", xa, xb, sgn, 0.085, 0.800, GLASS, 0.016)

    # wheels
    for ax in (S["axf"], S["axr"]):
        for sgn in (-1, 1):
            b_at = body_at(ax)
            wheel_set(ax, sgn, S["r"], S["tw"], b_at[0], hw, S.get("clad", False), b_at[1])

    add_details(kind, S, hw, body_at, gh_at, grings)

    # apply transforms, then join per material
    for ob in PARTS:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        ob.select_set(False)
    groups = {}
    for ob in PARTS:
        groups.setdefault(ob.data.materials[0].name, []).append(ob)
    joined = []
    for key, obs in groups.items():
        bpy.ops.object.select_all(action="DESELECT")
        for ob in obs:
            ob.select_set(True)
        bpy.context.view_layer.objects.active = obs[0]
        if len(obs) > 1:
            bpy.ops.object.join()
        ob = bpy.context.view_layer.objects.active
        ob.name = key
        ob.data.name = key
        for p in ob.data.polygons:
            p.use_smooth = False
        joined.append(ob)
    bpy.ops.object.select_all(action="DESELECT")
    tris = 0
    for ob in joined:
        ob.data.calc_loop_triangles()
        tris += len(ob.data.loop_triangles)
    print(f"CAR {kind}: parts={len(joined)} tris={tris}")
    return joined


# ------------------------------------------------------------------ car definitions
CARS = {
    "hatch": dict(
        L=3.86, W=1.68, H=1.50, r=0.285, tw=0.21, axf=1.21, axr=-1.20, paint="#c22a24",
        cam=(4.9, 4.3, 2.05, 0.05, 0.0, 0.68, 58),
        body=[(1.93, 0.70, 0.34, 0.62, 0.62), (1.88, 0.86, 0.24, 0.72, 0.70), (1.60, 0.94, 0.20, 0.82, 0.76),
              (1.05, 0.99, 0.20, 0.905, 0.80), (0.62, 1.00, 0.20, 0.955, 0.82), (0.10, 1.00, 0.20, 0.965, 0.84),
              (-0.55, 0.99, 0.20, 0.98, 0.84), (-1.20, 0.98, 0.21, 0.985, 0.83), (-1.70, 0.96, 0.24, 0.955, 0.82),
              (-1.86, 0.90, 0.28, 0.935, 0.76), (-1.93, 0.78, 0.38, 0.88, 0.66)],
        gh=[(0.65, 0.945, 0.975, 0.82, 0.79, 0.008), (0.12, 0.96, 1.42, 0.84, 0.67, 0.035),
            (-0.50, 0.975, 1.46, 0.84, 0.69, 0.040), (-1.18, 0.98, 1.43, 0.83, 0.67, 0.035),
            (-1.82, 0.925, 0.955, 0.80, 0.78, 0.008)],
        windows=[(-0.42, 0.05), (-1.06, -0.49)],
    ),
    "sedan": dict(
        L=4.36, W=1.70, H=1.47, r=0.30, tw=0.215, axf=1.32, axr=-1.30, paint="#22262c",
        cam=(5.4, 4.7, 2.1, 0.05, 0.0, 0.70, 58),
        body=[(2.18, 0.68, 0.34, 0.66, 0.60), (2.12, 0.86, 0.23, 0.76, 0.70), (1.80, 0.95, 0.19, 0.855, 0.76),
              (1.15, 0.99, 0.19, 0.94, 0.80), (0.68, 1.00, 0.19, 0.975, 0.82), (0.10, 1.00, 0.19, 0.985, 0.84),
              (-0.60, 0.99, 0.19, 0.995, 0.84), (-1.25, 0.98, 0.20, 1.00, 0.83), (-1.62, 0.96, 0.21, 1.01, 0.82),
              (-1.98, 0.92, 0.24, 0.985, 0.78), (-2.14, 0.86, 0.29, 0.94, 0.72), (-2.18, 0.74, 0.36, 0.86, 0.62)],
        gh=[(0.68, 0.965, 0.985, 0.82, 0.80, 0.008), (0.02, 0.98, 1.40, 0.84, 0.66, 0.035),
            (-0.60, 0.995, 1.43, 0.84, 0.68, 0.040), (-1.16, 1.00, 1.40, 0.83, 0.66, 0.035),
            (-1.64, 0.975, 0.995, 0.80, 0.78, 0.008)],
        windows=[(-0.42, -0.03), (-1.10, -0.49)],
    ),
    "coupe": dict(
        L=4.25, W=1.78, H=1.34, r=0.31, tw=0.235, axf=1.30, axr=-1.28, paint="#a3adb6",
        cam=(5.3, 4.7, 2.05, 0.05, 0.0, 0.66, 58),
        body=[(2.125, 0.68, 0.32, 0.60, 0.60), (2.06, 0.86, 0.20, 0.68, 0.70), (1.75, 0.95, 0.17, 0.77, 0.76),
              (1.10, 0.99, 0.17, 0.83, 0.80), (0.55, 1.00, 0.17, 0.86, 0.82), (0.00, 1.00, 0.17, 0.875, 0.84),
              (-0.70, 0.99, 0.17, 0.89, 0.84), (-1.35, 0.97, 0.18, 0.905, 0.82), (-1.85, 0.93, 0.21, 0.895, 0.78),
              (-2.08, 0.86, 0.26, 0.86, 0.72), (-2.125, 0.74, 0.33, 0.78, 0.62)],
        gh=[(0.58, 0.85, 0.868, 0.82, 0.80, 0.008), (-0.05, 0.875, 1.27, 0.84, 0.65, 0.035),
            (-0.60, 0.888, 1.30, 0.84, 0.66, 0.035), (-1.20, 0.898, 1.27, 0.82, 0.64, 0.030),
            (-1.95, 0.83, 0.875, 0.76, 0.74, 0.008)],
        windows=[(-0.45, -0.09), (-1.02, -0.52)],
    ),
    "suv": dict(
        L=4.42, W=1.80, H=1.72, r=0.345, tw=0.24, axf=1.34, axr=-1.32, paint="#6d655d", clad=True,
        cam=(5.5, 4.8, 2.3, 0.05, 0.0, 0.82, 58),
        body=[(2.21, 0.70, 0.40, 0.78, 0.62), (2.15, 0.88, 0.28, 0.90, 0.72), (1.82, 0.96, 0.24, 1.00, 0.78),
              (1.22, 1.00, 0.24, 1.075, 0.82), (0.72, 1.00, 0.24, 1.09, 0.84), (0.10, 1.00, 0.24, 1.10, 0.86),
              (-0.60, 1.00, 0.24, 1.11, 0.86), (-1.25, 0.99, 0.25, 1.125, 0.85), (-1.75, 0.97, 0.27, 1.135, 0.83),
              (-2.08, 0.93, 0.31, 1.10, 0.78), (-2.18, 0.88, 0.35, 1.04, 0.72), (-2.21, 0.76, 0.42, 0.92, 0.62)],
        gh=[(0.74, 1.075, 1.10, 0.82, 0.80, 0.008), (0.16, 1.095, 1.60, 0.86, 0.70, 0.040),
            (-0.55, 1.105, 1.65, 0.86, 0.72, 0.045), (-1.32, 1.12, 1.625, 0.85, 0.70, 0.040),
            (-2.06, 1.075, 1.125, 0.82, 0.79, 0.008)],
        windows=[(-0.42, 0.10), (-1.24, -0.50)],
    ),
    "mpv": dict(
        L=4.70, W=1.80, H=1.85, r=0.315, tw=0.22, axf=1.40, axr=-1.42, paint="#e9e2cf",
        cam=(5.9, 5.1, 2.5, 0.05, 0.0, 0.88, 58),
        body=[(2.35, 0.70, 0.34, 0.74, 0.62), (2.28, 0.88, 0.24, 0.86, 0.72), (1.95, 0.95, 0.21, 0.95, 0.77),
              (1.30, 0.99, 0.21, 1.02, 0.81), (0.86, 1.00, 0.21, 1.04, 0.83), (0.20, 1.00, 0.21, 1.045, 0.85),
              (-0.60, 1.00, 0.21, 1.05, 0.85), (-1.35, 1.00, 0.22, 1.06, 0.85), (-1.95, 0.98, 0.24, 1.075, 0.84),
              (-2.24, 0.94, 0.27, 1.05, 0.79), (-2.33, 0.86, 0.32, 0.97, 0.72), (-2.35, 0.74, 0.38, 0.86, 0.62)],
        gh=[(0.90, 1.03, 1.05, 0.82, 0.80, 0.008), (0.28, 1.04, 1.72, 0.86, 0.72, 0.045),
            (-0.60, 1.05, 1.79, 0.86, 0.74, 0.050), (-1.72, 1.06, 1.76, 0.86, 0.73, 0.045),
            (-2.26, 1.045, 1.08, 0.84, 0.81, 0.008)],
        windows=[(-0.30, 0.24), (-1.08, -0.37), (-1.64, -1.15)],
    ),
    "jeep": dict(
        L=4.25, W=1.86, H=1.95, r=0.38, tw=0.25, axf=1.32, axr=-1.28, paint="#2b3138", clad=True,
        cam=(5.8, 5.0, 2.7, 0.0, 0.0, 0.95, 56),
        body=[(2.125, 0.74, 0.46, 0.92, 0.70), (2.10, 0.90, 0.36, 0.98, 0.78), (1.90, 0.97, 0.32, 1.03, 0.84),
              (1.05, 0.99, 0.30, 1.08, 0.88), (0.72, 1.00, 0.30, 1.115, 0.90), (0.10, 1.00, 0.30, 1.12, 0.92),
              (-0.70, 1.00, 0.30, 1.13, 0.92), (-1.50, 1.00, 0.31, 1.14, 0.92), (-2.00, 0.97, 0.34, 1.13, 0.88),
              (-2.11, 0.90, 0.38, 1.08, 0.80), (-2.125, 0.80, 0.44, 0.98, 0.68)],
        gh=[(0.76, 1.10, 1.125, 0.86, 0.84, 0.008), (0.56, 1.115, 1.87, 0.88, 0.78, 0.040),
            (-0.70, 1.125, 1.90, 0.90, 0.82, 0.045), (-2.02, 1.13, 1.90, 0.90, 0.82, 0.040),
            (-2.10, 1.05, 1.10, 0.88, 0.86, 0.008)],
        windows=[(-0.16, 0.48), (-0.92, -0.26), (-1.86, -1.02)],
    ),
    "van": dict(
        L=4.98, W=1.84, H=1.82, r=0.33, tw=0.225, axf=1.56, axr=-1.46, paint="#e9e2cf",
        cam=(6.2, 5.3, 2.3, 0.0, 0.0, 0.86, 56),
        body=[(2.49, 0.72, 0.40, 0.86, 0.64), (2.42, 0.88, 0.28, 0.97, 0.76), (2.08, 0.96, 0.23, 1.05, 0.83),
              (1.62, 1.00, 0.22, 1.10, 0.87), (1.28, 1.00, 0.22, 1.125, 0.89), (0.60, 1.00, 0.22, 1.14, 0.90),
              (-0.40, 1.00, 0.22, 1.15, 0.90), (-1.40, 1.00, 0.23, 1.16, 0.90), (-2.10, 0.99, 0.25, 1.165, 0.89),
              (-2.40, 0.95, 0.29, 1.13, 0.85), (-2.46, 0.86, 0.34, 1.05, 0.76), (-2.49, 0.74, 0.42, 0.95, 0.64)],
        gh=[(1.30, 1.12, 1.135, 0.86, 0.84, 0.008), (0.62, 1.14, 1.70, 0.90, 0.76, 0.045),
            (-0.50, 1.15, 1.765, 0.91, 0.79, 0.050), (-1.75, 1.16, 1.75, 0.91, 0.78, 0.048),
            (-2.37, 1.132, 1.17, 0.90, 0.87, 0.008)],
        windows=[(0.34, -0.18), (-0.32, -0.98), (-1.10, -1.72)],
    ),
}
ORDER = ["hatch", "sedan", "coupe", "suv", "mpv", "jeep", "van"]

# ------------------------------------------------------------------ showroom stage
set_active_collection(col)
bpy.ops.mesh.primitive_plane_add(size=90.0, location=(0.0, 0.0, -0.012))
floor = bpy.context.object
floor.name = "ShowroomFloor"
floor_mat = mat("ShowroomFloorMat", "#8f8c84", 0.88)
floor.data.materials.append(floor_mat)

world = bpy.data.worlds.new("CollegeCarsWorld")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
bg.inputs["Color"].default_value = (*rgb("#b9c8d4"), 1.0)
bg.inputs["Strength"].default_value = 0.55


def look_at(ob, target):
    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def area(name, loc, energy, size, color, target=(0, 0, 1.0)):
    ld = bpy.data.lights.new(name, "AREA")
    ld.energy = energy
    ld.shape = "DISK"
    ld.size = size
    ld.color = color
    ob = bpy.data.objects.new(name, ld)
    col.objects.link(ob)
    ob.location = loc
    look_at(ob, target)
    return ob


sun_d = bpy.data.lights.new("Sun", "SUN")
sun_d.energy = 3.6
sun_d.angle = math.radians(2.5)
sun_d.color = (1.0, 0.94, 0.84)
sun = bpy.data.objects.new("Sun", sun_d)
col.objects.link(sun)
sun.rotation_euler = (math.radians(48), math.radians(8), math.radians(-38))
area("KeyFill", (9.0, 9.0, 8.0), 1600.0, 9.0, (1.0, 0.92, 0.80))
area("Rim", (-9.0, -8.0, 7.0), 1100.0, 8.0, (0.72, 0.84, 1.0))

cam_d = bpy.data.cameras.new("PreviewCamera")
cam = bpy.data.objects.new("PreviewCamera", cam_d)
col.objects.link(cam)
scene.camera = cam
scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 960
scene.render.resolution_y = 640
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.film_transparent = False
try:
    scene.eevee.taa_render_samples = 48
except Exception:
    pass
try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except Exception:
    pass

set_active_collection(col)
built = {}
slot_y = 0.0
prev_w = 0.0
for kind in ORDER:
    S = CARS[kind]
    joined = build_car(kind, S)
    # export at the origin with white body paint
    bpy.ops.object.select_all(action="DESELECT")
    for ob in joined:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = joined[0]
    glb = ASSETS / f"car_{kind}.glb"
    bpy.ops.export_scene.gltf(
        filepath=str(glb), export_format="GLB", use_selection=True, export_apply=True,
        export_yup=True, export_texcoords=True, export_normals=True, export_tangents=False,
        export_materials="EXPORT", export_image_format="AUTO", export_vertex_color="NONE",
        export_cameras=False, export_lights=False, export_animations=False, export_extras=False,
        export_skins=False, export_morph=False,
    )
    print("exported", glb, glb.stat().st_size, "bytes")
    bpy.ops.object.select_all(action="DESELECT")
    # preview render in its showroom colour
    set_paint(S["paint"])
    cx, cy, cz, tx, ty, tz, lens = S["cam"]
    cam.location = (cx, cy, cz)
    cam_d.lens = lens
    look_at(cam, (tx, ty, tz))
    scene.render.filepath = str(RENDERS / f"car_{kind}.png")
    try:
        bpy.ops.render.render(write_still=True)
        print("rendered", scene.render.filepath)
    except Exception as e:
        print("RENDER FAILED", kind, repr(e))
    set_paint("#ffffff")
    PAINT.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = PAINT_WHITE
    # park in the showroom row
    slot_y += (prev_w + S["W"]) * 0.5 + 0.85
    prev_w = S["W"]
    for ob in joined:
        ob.location = (0.0, -slot_y, 0.0)
    built[kind] = joined

# per-car paint materials for the saved showroom blend
for kind, objs in built.items():
    pm = PAINT.copy()
    pm.name = f"CarPaint_{kind}"
    pm.node_tree.nodes.get("Principled BSDF").inputs["Base Color"].default_value = (*rgb(CARS[kind]["paint"]), 1.0)
    for ob in objs:
        if ob.data.materials and ob.data.materials[0] is PAINT:
            ob.data.materials.clear()
            ob.data.materials.append(pm)

# lineup render
cam.location = (23.0, -slot_y * 0.5, 8.4)
cam_d.lens = 40
look_at(cam, (0.0, -slot_y * 0.5, 0.75))
scene.render.resolution_x = 1400
scene.render.resolution_y = 760
scene.render.filepath = str(RENDERS / "car_lineup.png")
try:
    bpy.ops.render.render(write_still=True)
    print("rendered", scene.render.filepath)
except Exception as e:
    print("RENDER FAILED lineup", repr(e))

try:
    bpy.ops.file.pack_all()
except Exception as e:
    print("pack failed", repr(e))
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND), check_existing=False)
print("saved", BLEND)
