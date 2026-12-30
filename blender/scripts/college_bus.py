"""Builds the low-poly Saintgits college bus in Blender.

Run headless from the repo root:
    python blender/scripts/college_bus_tex.py
    blender -b --factory-startup -P blender/scripts/college_bus.py

Outputs:
    blender/college_bus.blend          editable model + preview stage
    assets/college_bus.glb             in-game asset (embedded decal textures)
    blender/renders/college_bus_*.png  preview renders

Blender axes used while modelling: +X forward, +Y left, +Z up, origin on the ground
under the centre of the bus.  glTF export turns that into +X forward, +Y up, -Z left,
which is the convention buildModels()/collisionSoup() already use for the campus fleet.
"""
import math
import os
import sys
from pathlib import Path

import bmesh
import bpy
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[2]
TEX = ROOT / "blender" / "tmp_tex"
BLEND = ROOT / "blender" / "college_bus.blend"
GLB = ROOT / "assets" / "college_bus.glb"
RENDERS = ROOT / "blender" / "renders"
RENDERS.mkdir(parents=True, exist_ok=True)

# ------------------------------------------------------------------ scene reset (factory startup)
for ob in list(bpy.data.objects):
    bpy.data.objects.remove(ob, do_unlink=True)
for col in list(bpy.data.collections):
    bpy.data.collections.remove(col)
for me in list(bpy.data.meshes):
    bpy.data.meshes.remove(me)
for ma in list(bpy.data.materials):
    bpy.data.materials.remove(ma)

scene = bpy.context.scene
scene.name = "CollegeBus"
col = bpy.data.collections.new("CollegeBus")
scene.collection.children.link(col)
bpy.context.view_layer.active_layer_collection = bpy.context.view_layer.layer_collection.children[col.name]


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
        node.interpolation = "Linear"
        node.location = (-420, 240)
        m.node_tree.links.new(node.outputs["Color"], bsdf.inputs["Base Color"])
    m.diffuse_color = (*c, 1.0)
    return m


BODY = mat("BusBody", "#e39a22", 0.40)
BODY_LIGHT = mat("BusBodyLight", "#eaa632", 0.42)
ROOF_RAIL = mat("BusRoofRail", "#bd7c1c", 0.42)
MAROON = mat("BusMaroon", "#7a211c", 0.44)
BLACK = mat("BusBlack", "#17181a", 0.58)
RUBBER = mat("BusRubber", "#131415", 0.82)
DARK = mat("BusDark", "#2a2c2e", 0.55)
CHROME = mat("BusChrome", "#cfd3d6", 0.16, 0.92)
STEEL = mat("BusSteel", "#9ca2a8", 0.30, 0.85)
GLASS = mat("BusGlass", "#22343c", 0.10, 0.35)
GLASS_BLUE = mat("BusGlassBlue", "#2a3f49", 0.08, 0.40)
MIRROR = mat("BusMirror", "#b8ccd4", 0.06, 0.95)
HEAD = mat("BusHeadlight", "#f6e8c2", 0.14, 0.10, "#f6e8c2", 0.35)
AMBER = mat("BusAmber", "#e07a16", 0.22, 0.10, "#e07a16", 0.18)
RED = mat("BusRedLight", "#a51f18", 0.24, 0.10, "#a51f18", 0.15)
DECAL_FRONT = mat("DecalFrontStripe", "#ffffff", 0.44, 0.0, tex="bus_front_stripe.png")
DECAL_SIDE = mat("DecalSideText", "#ffffff", 0.40, 0.0, tex="bus_side_text.png")
DECAL_PLATE = mat("DecalPlate", "#ffffff", 0.45, 0.0, tex="bus_plate.png")
WINDSHIELD = mat("BusWindshield", "#ffffff", 0.08, 0.30, tex="bus_windshield.png")


# ------------------------------------------------------------------ geometry helpers
BUS = []


def register(ob, material):
    ob.data.materials.clear()
    ob.data.materials.append(material)
    for p in ob.data.polygons:
        p.use_smooth = False
    BUS.append(ob)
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
    md.angle_limit = math.radians(35)
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.modifier_apply(modifier=md.name)
    ob.select_set(False)


def box(name, center, size, material, bev=0.0, rot=(0, 0, 0), segs=1):
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=center, rotation=rot)
    ob = bpy.context.object
    ob.name = name
    ob.scale = size
    apply_scale(ob)
    bevel(ob, bev, segs)
    return register(ob, material)


def cyl(name, radius, depth, center, axis, material, verts=16, rot_extra=0.0):
    rot = {"X": (0.0, math.pi / 2, 0.0), "Y": (math.pi / 2, 0.0, 0.0), "Z": (0.0, 0.0, 0.0)}[axis]
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=radius, depth=depth, end_fill_type="NGON",
                                        location=center, rotation=rot)
    ob = bpy.context.object
    ob.name = name
    if rot_extra:
        ob.rotation_euler.rotate_axis("Z", rot_extra)
    return register(ob, material)


def beam(name, p1, p2, w, d, material, bev=0.0):
    a, b = Vector(p1), Vector(p2)
    v = b - a
    length = v.length
    bpy.ops.mesh.primitive_cube_add(size=1.0, location=(a + b) * 0.5)
    ob = bpy.context.object
    ob.name = name
    ob.rotation_mode = "QUATERNION"
    ob.rotation_quaternion = v.to_track_quat("Z", "Y")
    ob.scale = (w, d, length)
    apply_scale(ob)
    bevel(ob, bev, 1)
    return register(ob, material)


def profile_mesh(name, profile, x0, x1, material, bev=0.0):
    bm = bmesh.new()
    r0 = [bm.verts.new((x0, y, z)) for y, z in profile]
    r1 = [bm.verts.new((x1, y, z)) for y, z in profile]
    n = len(profile)
    for i in range(n):
        j = (i + 1) % n
        bm.faces.new((r0[i], r0[j], r1[j], r1[i]))
    bm.faces.new(list(reversed(r0)))
    bm.faces.new(r1)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    me = bpy.data.meshes.new(name)
    bm.to_mesh(me)
    bm.free()
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    register(ob, material)
    bevel(ob, bev, 1)
    return ob


def plane_x(name, x, y0, y1, z0, z1, material, facing=1):
    """Vertical plane facing +X (facing=1) or -X (facing=-1), UVs upright and readable."""
    if facing > 0:
        v = [(x, y0, z0), (x, y1, z0), (x, y1, z1), (x, y0, z1)]
        uv = [(0, 0), (1, 0), (1, 1), (0, 1)]
    else:
        v = [(x, y1, z0), (x, y0, z0), (x, y0, z1), (x, y1, z1)]
        uv = [(0, 0), (1, 0), (1, 1), (0, 1)]
    return quad(name, v, uv, material)


def plane_y(name, y, x0, x1, z0, z1, material, facing=1):
    """Vertical plane on the side of the bus facing +Y (left, facing=1) or -Y (right, facing=-1)."""
    if facing > 0:
        v = [(x1, y, z0), (x0, y, z0), (x0, y, z1), (x1, y, z1)]
        uv = [(0, 0), (1, 0), (1, 1), (0, 1)]
    else:
        v = [(x0, y, z0), (x1, y, z0), (x1, y, z1), (x0, y, z1)]
        uv = [(0, 0), (1, 0), (1, 1), (0, 1)]
    return quad(name, v, uv, material)


def quad(name, verts, uvs, material):
    me = bpy.data.meshes.new(name)
    me.from_pydata(verts, [], [(0, 1, 2, 3)])
    me.update()
    layer = me.uv_layers.new(name="UVMap")
    for i, loop in enumerate(me.loops):
        layer.data[i].uv = uvs[loop.vertex_index]
    ob = bpy.data.objects.new(name, me)
    col.objects.link(ob)
    return register(ob, material)


def apply_all():
    for ob in BUS:
        bpy.ops.object.select_all(action="DESELECT")
        ob.select_set(True)
        bpy.context.view_layer.objects.active = ob
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        ob.select_set(False)


# ================================================================== BODY SHELL
# 10.8 m long, 2.44 m wide, 3.03 m roof: the same envelope as MODELS.bus (10.9 x 2.5 x 3.1)
# so the baked collision boxes and bus placement stay valid.
SHELL = [(-0.95, 0.42), (-1.22, 0.64), (-1.22, 2.74), (-1.12, 2.90), (-0.78, 3.00),
         (0.0, 3.035), (0.78, 3.00), (1.12, 2.90), (1.22, 2.74), (1.22, 0.64), (0.95, 0.42)]
NOSE = [(-0.95, 0.42), (-1.22, 0.64), (-1.22, 1.80), (1.22, 1.80), (1.22, 0.64), (0.95, 0.42)]
profile_mesh("BodyShell", SHELL, -5.40, 5.12, BODY, bev=0.035)
profile_mesh("NoseBlock", NOSE, 5.12, 5.38, BODY, bev=0.045)
# little roof brow over the windshield top
box("RoofBrow", (5.15, 0.0, 2.895), (0.26, 2.16, 0.07), BODY, bev=0.025)

# ================================================================== WINDSHIELD + WIPERS
WS_Z0, WS_Z1 = 1.805, 2.860
WS_X0, WS_X1 = 5.397, 5.137
WS_W0, WS_W1 = 1.080, 1.045


def ws_point(u, v, off=0.0):
    w = WS_W0 * (1.0 - v) + WS_W1 * v
    x = WS_X0 + v * (WS_X1 - WS_X0) + 0.045 * (1.0 - u * u) + off
    return (x, u * w, WS_Z0 + v * (WS_Z1 - WS_Z0))


# outline with rounded upper corners
outline = [(-1.0, 0.0), (1.0, 0.0), (1.0, 0.82)]
for a in (18, 36, 54, 72, 90):
    r = math.radians(a)
    outline.append((0.82 + 0.18 * math.cos(r), 0.82 + 0.18 * math.sin(r)))
outline.append((-0.82, 1.0))
for a in (90, 108, 126, 144, 162, 180):
    r = math.radians(a)
    outline.append((-0.82 + 0.18 * math.cos(r), 0.82 + 0.18 * math.sin(r)))
outline.append((-1.0, 0.82))

wv = [ws_point(u, v) for u, v in outline]
wme = bpy.data.meshes.new("Windshield")
wme.from_pydata(wv, [], [list(range(len(wv)))])
wme.update()
wuv = wme.uv_layers.new(name="UVMap")
for i, loop in enumerate(wme.loops):
    u, v = outline[loop.vertex_index]
    wuv.data[i].uv = ((u + 1.0) * 0.5, v)
wob = bpy.data.objects.new("Windshield", wme)
col.objects.link(wob)
register(wob, WINDSHIELD)
bpy.context.view_layer.objects.active = wob
wob.select_set(True)
tri = wob.modifiers.new("tri", "TRIANGULATE")
bpy.ops.object.modifier_apply(modifier=tri.name)
wob.select_set(False)

# two resting wipers on the glass
for i, (p0, p1) in enumerate([((-0.12, 0.07), (-0.60, 0.43)), ((0.26, 0.06), (-0.17, 0.46))]):
    a, b = Vector(ws_point(*p0, off=0.026)), Vector(ws_point(*p1, off=0.026))
    beam(f"WiperArm{i}", a, b, 0.022, 0.014, BLACK)
    c = a.lerp(b, 0.62)
    beam(f"WiperBlade{i}", c, b, 0.038, 0.012, RUBBER)

# ================================================================== FRONT FACE
FX = 5.38
# maroon band with tone-on-tone college lettering
plane_x("FrontStripe", FX + 0.008, -1.12, 1.12, 1.60, 1.775, DECAL_FRONT, 1)

# upper centre grille
box("UpperGrille", (FX + 0.014, 0.0, 1.385), (0.028, 0.58, 0.22), BLACK, bev=0.035)
for z in (1.335, 1.435):
    box("UpperGrilleBar", (FX + 0.030, 0.0, z), (0.022, 0.47, 0.026), CHROME, bev=0.008)
# badge: chrome ring, dark inset, chrome hub
cyl("BadgeRing", 0.086, 0.030, (FX + 0.034, 0.0, 1.385), "X", CHROME, 20)
cyl("BadgeInset", 0.062, 0.018, (FX + 0.048, 0.0, 1.385), "X", DARK, 20)
cyl("BadgeHub", 0.030, 0.018, (FX + 0.058, 0.0, 1.385), "X", CHROME, 16)

# side vents either side of the badge
for s in (-1, 1):
    box("FrontVent", (FX + 0.014, s * 0.72, 1.38), (0.028, 0.27, 0.13), BLACK, bev=0.018)
    for z in (1.345, 1.385, 1.425):
        box("FrontVentSlat", (FX + 0.030, s * 0.72, z), (0.020, 0.22, 0.018), BODY)
    # headlight pod + two round lamps + amber indicator
    box("HeadlightPod", (FX + 0.020, s * 0.855, 1.055), (0.040, 0.55, 0.27), BODY, bev=0.055)
    for y in (0.70, 0.90):
        cyl("HeadlightBezel", 0.098, 0.050, (FX + 0.048, s * y, 1.05), "X", CHROME, 20)
        cyl("HeadlightLens", 0.080, 0.034, (FX + 0.074, s * y, 1.05), "X", HEAD, 20)
    cyl("IndicatorBezel", 0.055, 0.044, (FX + 0.050, s * 1.04, 1.095), "X", CHROME, 16)
    cyl("IndicatorLens", 0.042, 0.030, (FX + 0.074, s * 1.04, 1.095), "X", AMBER, 16)

# lower slatted grille
box("LowerGrille", (FX + 0.014, 0.0, 1.085), (0.028, 1.06, 0.30), BLACK, bev=0.035)
for z in (1.005, 1.085, 1.165):
    box("LowerGrilleBar", (FX + 0.030, 0.0, z), (0.024, 0.98, 0.034), CHROME, bev=0.010)

# front number plate on the panel above the bumper
plane_x("PlateFront", FX + 0.010, -0.27, 0.27, 0.71, 0.845, DECAL_PLATE, 1)

# bumper
box("FrontBumper", (5.445, 0.0, 0.55), (0.15, 2.48, 0.24), BODY, bev=0.060)
box("FrontBumperLip", (5.448, 0.0, 0.445), (0.16, 2.38, 0.035), RUBBER, bev=0.010)
for s in (-1, 1):
    box("BumperInsert", (5.522, s * 0.72, 0.585), (0.014, 0.52, 0.055), STEEL, bev=0.012)
    # fog lamps
    cyl("FogBezel", 0.058, 0.034, (5.518, s * 0.99, 0.565), "X", CHROME, 16)
    cyl("FogLens", 0.044, 0.028, (5.538, s * 0.99, 0.565), "X", HEAD, 16)
    # small amber side marker on the front fender
    box("SideMarkerFront", (4.99, s * 1.232, 0.86), (0.13, 0.022, 0.045), AMBER, bev=0.008)

# ================================================================== SIDE BAND, DECALS, SKIRT
for s in (-1, 1):
    yy = s * 1.231
    box("SideStripe", (-0.09, yy, 1.94), (10.56, 0.024, 0.16), MAROON, bev=0.006)
    box("SideSkirt", (-0.06, s * 1.228, 0.47), (10.62, 0.020, 0.10), BLACK, bev=0.006)
    box("RoofDripRail", (-0.14, s * 1.228, 2.762), (10.50, 0.030, 0.040), ROOF_RAIL, bev=0.008)
    # long college lettering on the lower body
    if s > 0:
        plane_y("SideText", 1.2245, -3.70, 0.10, 1.42, 1.72, DECAL_SIDE, 1)
    else:
        plane_y("SideText", -1.2245, -3.70, 0.10, 1.42, 1.72, DECAL_SIDE, -1)
    box("SideMarkerRear", (-5.15, s * 1.232, 0.88), (0.13, 0.022, 0.045), RED, bev=0.008)

# ================================================================== SIDE WINDOWS / LOUVRES
BAY_W, BAY_GAP, BAYS = 0.82, 0.05, 10
BAY_X1 = 3.58
WZ0, WZ1 = 2.06, 2.73
for i in range(BAYS):
    x1 = BAY_X1 - i * (BAY_W + BAY_GAP)
    x0 = x1 - BAY_W
    xc = (x0 + x1) * 0.5
    for s in (-1, 1):
        yb = s * 1.226          # backing
        yf = s * 1.236          # rubber frame
        # dark backing / glass
        if i == 0:
            box("WindowGlass", (xc, yb, (WZ0 + WZ1) * 0.5), (BAY_W - 0.02, 0.008, WZ1 - WZ0 - 0.03), GLASS_BLUE)
            box("WindowSticker", (x1 - 0.16, s * 1.236, 2.56), (0.11, 0.010, 0.17), RED, bev=0.012)
        else:
            box("LouvreBacking", (xc, yb, (WZ0 + WZ1) * 0.5), (BAY_W - 0.02, 0.008, WZ1 - WZ0 - 0.03), BLACK)
        # rubber frame
        box("WinFrameTop", (xc, yf, WZ1 + 0.002), (BAY_W + 0.03, 0.020, 0.032), RUBBER)
        box("WinFrameBottom", (xc, yf, WZ0 - 0.002), (BAY_W + 0.03, 0.020, 0.032), RUBBER)
        box("WinFrameFront", (x1 + 0.002, yf, (WZ0 + WZ1) * 0.5), (0.032, 0.020, WZ1 - WZ0 + 0.03), RUBBER)
        box("WinFrameRear", (x0 - 0.002, yf, (WZ0 + WZ1) * 0.5), (0.032, 0.020, WZ1 - WZ0 + 0.03), RUBBER)
        # horizontal louvre slats in body colour over the dark recess
        if i > 0:
            for k in range(5):
                z = 2.14 + k * 0.118
                box("LouvreSlat", (xc, s * 1.254, z), (BAY_W - 0.04, 0.045, 0.050), BODY,
                    bev=0.010, rot=(s * 0.34, 0.0, 0.0))

# ================================================================== DOOR (left side, +Y)
DX0, DX1 = 3.84, 4.94
DZ0, DZ1 = 0.58, 2.74
# dark doorway recess
box("DoorRecess", ((DX0 + DX1) * 0.5, 1.2235, (DZ0 + DZ1) * 0.5), (DX1 - DX0 + 0.04, 0.012, DZ1 - DZ0 + 0.02), BLACK)
# two glazed leaves
for li, (xa, xb) in enumerate([(DX0 + 0.02, DX0 + 0.53), (DX0 + 0.57, DX1 - 0.02)]):
    xc = (xa + xb) * 0.5
    yfr = 1.251
    # stiles / rails
    box("DoorStileL", (xa + 0.026, yfr, 1.66), (0.052, 0.044, 2.12), BODY, bev=0.010)
    box("DoorStileR", (xb - 0.026, yfr, 1.66), (0.052, 0.044, 2.12), BODY, bev=0.010)
    box("DoorRailTop", (xc, yfr, 2.695), (xb - xa - 0.06, 0.044, 0.050), BODY, bev=0.010)
    box("DoorRailBottom", (xc, yfr, 0.625), (xb - xa - 0.06, 0.044, 0.055), BODY, bev=0.010)
    box("DoorRailMid", (xc, yfr, 1.025), (xb - xa - 0.06, 0.044, 0.065), BODY, bev=0.010)
    # glass panes
    box("DoorGlassUpper", (xc, 1.250, 1.855), (xb - xa - 0.10, 0.010, 1.22), GLASS_BLUE)
    box("DoorGlassLower", (xc, 1.250, 0.825), (xb - xa - 0.10, 0.010, 0.30), GLASS_BLUE)
    # handle near the centre split
    hx = xb - 0.045 if li == 0 else xa + 0.045
    box("DoorHandle", (hx, 1.282, 1.48), (0.032, 0.030, 0.17), BLACK, bev=0.010)
# chrome grab rails either side of the doorway
for xr in (DX0 - 0.055, DX1 + 0.055):
    cyl("DoorGrabRail", 0.019, 1.34, (xr, 1.305, 1.64), "Z", CHROME, 12)
    for z in (1.10, 2.20):
        beam("DoorGrabBracket", (xr, 1.22, z), (xr, 1.305, z), 0.030, 0.030, CHROME)
# entry step under the door
box("DoorStep", ((DX0 + DX1) * 0.5, 1.31, 0.395), (DX1 - DX0 + 0.06, 0.27, 0.10), BODY, bev=0.020)
box("DoorStepTread", ((DX0 + DX1) * 0.5, 1.32, 0.448), (DX1 - DX0 - 0.04, 0.21, 0.018), DARK, bev=0.005)
box("DoorStepLip", ((DX0 + DX1) * 0.5, 1.445, 0.395), (DX1 - DX0 + 0.02, 0.030, 0.075), RUBBER, bev=0.010)

# ================================================================== MIRRORS
for s in (-1, 1):
    # mirror head and glass
    box("MirrorHead", (5.315, s * 1.455, 2.42), (0.070, 0.19, 0.36), BLACK, bev=0.025)
    plane_x("MirrorGlass", 5.277, s * 1.455 - 0.078, s * 1.455 + 0.078, 2.275, 2.565, MIRROR, -1)
    # two arms back to the A pillar
    beam("MirrorArmTop", (5.04, s * 1.20, 2.55), (5.315, s * 1.43, 2.55), 0.030, 0.030, BLACK)
    beam("MirrorArmBottom", (5.04, s * 1.20, 2.24), (5.315, s * 1.43, 2.29), 0.030, 0.030, BLACK)

# ================================================================== WHEELS
WHEEL_R = 0.52
AXLES = (3.05, -2.75)


def wheel(x, s):
    yc = s * 1.10
    # black wheel well behind the tyre
    cyl("WheelWell", 0.665, 0.014, (x, s * 1.218, WHEEL_R), "Y", RUBBER, 28)
    # tyre
    cyl("Tyre", WHEEL_R, 0.26, (x, yc, WHEEL_R), "Y", RUBBER, 24)
    # sidewall shoulder ring (slightly lighter, gives the tyre some depth)
    cyl("Sidewall", 0.455, 0.272, (x, yc, WHEEL_R), "Y", DARK, 24)
    # steel hubcap + dark centre + lug bolts
    yh = s * (1.10 + 0.13 + 0.008)
    cyl("Hubcap", 0.305, 0.030, (x, yh, WHEEL_R), "Y", STEEL, 20)
    cyl("HubCentre", 0.115, 0.020, (x, s * (1.10 + 0.13 + 0.026), WHEEL_R), "Y", DARK, 16)
    for k in range(6):
        a = k * math.tau / 6 + 0.3
        cyl("HubBolt", 0.026, 0.026, (x + math.cos(a) * 0.195, s * (1.10 + 0.13 + 0.025), WHEEL_R + math.sin(a) * 0.195),
            "Y", CHROME, 8)
    # black arch trim hugging the tyre
    for k in range(7):
        a = math.pi * (k + 0.5) / 7
        px, pz = x + math.cos(a) * 0.625, WHEEL_R + math.sin(a) * 0.625
        box("ArchTrim", (px, s * 1.231, pz), (0.20, 0.020, 0.050), RUBBER, bev=0.010, rot=(0.0, -a + math.pi / 2, 0.0))


for ax in AXLES:
    for s in (-1, 1):
        wheel(ax, s)
    cyl("Axle", 0.075, 2.12, (ax, 0.0, WHEEL_R), "Y", BLACK, 12)

# ================================================================== ROOF DETAILS
for x in (-1.45, 1.65):
    box("RoofHatch", (x, 0.0, 3.055), (0.66, 0.66, 0.040), BODY_LIGHT, bev=0.020)
    box("RoofHatchTrim", (x, 0.0, 3.045), (0.74, 0.74, 0.022), ROOF_RAIL, bev=0.010)
# low roof rack rails and cross bars
for s in (-1, 1):
    box("RoofRail", (-0.30, s * 0.78, 3.052), (8.20, 0.045, 0.055), ROOF_RAIL, bev=0.012)
for x in (-3.85, -1.25, 1.35, 3.45):
    box("RoofCrossBar", (x, 0.0, 3.060), (0.045, 1.60, 0.042), ROOF_RAIL, bev=0.010)

# ================================================================== REAR FACE
RX = -5.40
# rear window
box("RearWindowFrame", (RX - 0.007, 0.0, 2.40), (0.014, 1.94, 0.70), RUBBER, bev=0.020)
box("RearWindowGlass", (RX - 0.014, 0.0, 2.40), (0.010, 1.80, 0.58), GLASS)
# maroon band wrapping the back
box("RearStripe", (RX - 0.009, 0.0, 1.94), (0.020, 2.38, 0.16), MAROON, bev=0.008)
# tail light clusters
for s in (-1, 1):
    box("TailCluster", (RX - 0.010, s * 1.02, 1.28), (0.022, 0.26, 0.48), BLACK, bev=0.030)
    box("TailRed", (RX - 0.024, s * 1.02, 1.36), (0.022, 0.19, 0.20), RED, bev=0.025)
    box("TailAmber", (RX - 0.024, s * 1.02, 1.19), (0.022, 0.19, 0.10), AMBER, bev=0.018)
    box("TailReverse", (RX - 0.024, s * 1.02, 1.09), (0.022, 0.19, 0.08), CHROME, bev=0.015)
# rear bumper, rubber lip and plate
box("RearBumper", (-5.455, 0.0, 0.55), (0.15, 2.46, 0.23), BODY, bev=0.055)
box("RearBumperLip", (-5.458, 0.0, 0.447), (0.16, 2.36, 0.035), RUBBER, bev=0.010)
plane_x("PlateRear", RX - 0.011, -0.25, 0.25, 0.74, 0.865, DECAL_PLATE, -1)
plane_x("RearText", RX - 0.008, -1.00, 1.00, 1.44, 1.596, DECAL_SIDE, -1)

# ------------------------------------------------------------------ join by material for clean instancing
apply_all()
groups = {}
for ob in BUS:
    key = ob.data.materials[0].name
    groups.setdefault(key, []).append(ob)

joined = []
for key, obs in groups.items():
    bpy.ops.object.select_all(action="DESELECT")
    for ob in obs:
        ob.select_set(True)
    bpy.context.view_layer.objects.active = obs[0]
    if len(obs) > 1:
        bpy.ops.object.join()
    ob = bpy.context.view_layer.objects.active
    ob.name = "Bus_" + key.replace("Bus", "").replace("Decal", "Decal_") or "Bus_Part"
    ob.data.name = ob.name
    for p in ob.data.polygons:
        p.use_smooth = False
    joined.append(ob)
bpy.ops.object.select_all(action="DESELECT")

tris = 0
verts = 0
for ob in joined:
    ob.data.calc_loop_triangles()
    tris += len(ob.data.loop_triangles)
    verts += len(ob.data.vertices)
print(f"BUS parts={len(joined)} verts={verts} tris={tris}")

# ------------------------------------------------------------------ preview stage (not exported)
ground_mat = mat("PreviewGroundMat", "#8f8c84", 0.88)
bpy.ops.mesh.primitive_plane_add(size=80.0, location=(0.0, 0.0, -0.012))
ground = bpy.context.object
ground.name = "PreviewGround"
ground.data.materials.append(ground_mat)

world = bpy.data.worlds.new("CollegeBusWorld")
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get("Background")
bg.inputs["Color"].default_value = (*rgb("#b9c8d4"), 1.0)
bg.inputs["Strength"].default_value = 0.55


def look_at(ob, target):
    d = Vector(target) - ob.location
    ob.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def area(name, loc, energy, size, color, target=(0, 0, 1.5)):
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

area("KeyFill", (10.0, 9.0, 8.0), 1400.0, 9.0, (1.0, 0.92, 0.80))
area("Rim", (-9.0, -7.0, 7.0), 1000.0, 8.0, (0.72, 0.84, 1.0))

cam_d = bpy.data.cameras.new("PreviewCamera")
cam_d.lens = 52
cam = bpy.data.objects.new("PreviewCamera", cam_d)
col.objects.link(cam)
scene.camera = cam
cam.location = (13.6, 10.6, 4.3)
look_at(cam, (0.15, 0.0, 1.42))

scene.render.engine = "BLENDER_EEVEE"
scene.render.resolution_x = 1100
scene.render.resolution_y = 760
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = "PNG"
scene.render.film_transparent = False
try:
    scene.eevee.taa_render_samples = 64
except Exception:
    pass
try:
    scene.eevee.use_raytracing = True
except Exception:
    pass
try:
    scene.view_settings.view_transform = "AgX"
    scene.view_settings.look = "AgX - Medium High Contrast"
except Exception:
    pass

# ------------------------------------------------------------------ export GLB (bus only)
bpy.ops.object.select_all(action="DESELECT")
for ob in joined:
    ob.select_set(True)
bpy.context.view_layer.objects.active = joined[0]
GLB.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(GLB), export_format="GLB", use_selection=True, export_apply=True,
    export_yup=True, export_texcoords=True, export_normals=True, export_tangents=False,
    export_materials="EXPORT", export_image_format="AUTO", export_vertex_color="NONE",
    export_cameras=False, export_lights=False, export_animations=False, export_extras=False,
    export_skins=False, export_morph=False,
)
print("exported", GLB, GLB.stat().st_size, "bytes")
bpy.ops.object.select_all(action="DESELECT")

# ------------------------------------------------------------------ save the editable blend (textures packed in)
try:
    bpy.ops.file.pack_all()
except Exception as e:
    print("pack failed", repr(e))
bpy.ops.wm.save_as_mainfile(filepath=str(BLEND), check_existing=False)
print("saved", BLEND)

# ------------------------------------------------------------------ preview renders
views = [
    ("hero", (13.6, 10.6, 4.3), (0.15, 0.0, 1.42), 52),
    ("side", (0.4, 16.2, 3.1), (0.0, 0.0, 1.48), 58),
    ("rear", (-13.8, -9.4, 4.4), (-0.2, 0.0, 1.45), 52),
    ("front", (16.5, 0.0, 2.6), (0.0, 0.0, 1.50), 62),
]
for name, loc, target, lens in views:
    cam.location = loc
    cam_d.lens = lens
    look_at(cam, target)
    scene.render.filepath = str(RENDERS / f"college_bus_{name}.png")
    try:
        bpy.ops.render.render(write_still=True)
        print("rendered", scene.render.filepath)
    except Exception as e:
        print("RENDER FAILED", name, repr(e))
