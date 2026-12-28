# Builds assets/swat_body.glb: the first-person SWAT body on the game's 3-node leg rig, from the
# Mixamo 'SWAT GUY' import in scene SwatSrc (one skinned mesh, 65-bone armature).  The legs are
# split off the source by bone-weight dominance (LeftUpLeg / LeftLeg / LeftFoot+Toe per side), the
# thigh tops are cut at the hip line (the natural leg<->pelvis crease tops out at the hip pivot),
# the pelvis keeps its belt and pouches and the torso keeps the lower chest/vest, domed shut just
# above the cut so looking down shows one continuous body (chest -> belt -> hips -> legs) instead
# of a flat cut lid at the waist; hip and knee balls close the leg joints, and the parts hang on
# P_Hips > (Pelvis, Torso, P_Thigh > P_Shin > P_Foot) exactly like arin_body.glb.
# Blender (Z up, character faces -Y, left = +X)  ->  glTF (Y up, faces -Z, left = -X): 180 deg Z flip.
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

SRC = bpy.data.scenes['SwatSrc']
bpy.context.window.scene = SRC
src = next(o for o in SRC.objects if o.type == 'MESH')            # Ch15
arm = next(o for o in SRC.objects if o.type == 'ARMATURE')

# ---------------------------------------------------------------- pivots from the armature rest pose (world, metres)
def jnt(name, tail=False):
    b = arm.data.bones['mixamorig:' + name]
    return arm.matrix_world @ Vector(b.tail_local if tail else b.head_local)
PIV = {'Hips': Vector((0, .005, .95))}        # the game overwrites this node's position; children offsets derive from it
for s, up, leg in (('L', 'LeftUpLeg', 'LeftLeg'), ('R', 'RightUpLeg', 'RightLeg')):
    PIV['Thigh' + s] = jnt(up)                # hip joint
    PIV['Shin' + s] = jnt(up, tail=True)      # knee
    PIV['Foot' + s] = jnt(leg, tail=True)     # ankle
HIPZ = (PIV['ThighL'].z + PIV['ThighR'].z) * .5 + .002   # thigh cut plane, a hair above the hip pivots
for k in sorted(PIV): print('PIV', k, tuple(round(v, 4) for v in PIV[k]))

# ---------------------------------------------------------------- face -> piece by dominant bone
vgname = {g.index: g.name.replace('mixamorig:', '') for g in src.vertex_groups}
def fdom(f):
    w = {}
    for vi in f.vertices:
        for g in src.data.vertices[vi].groups:
            n = vgname.get(g.group)
            w[n] = w.get(n, 0.0) + g.weight
    return max(w, key=w.get) if w else None
GROUPS = {'ThighL': {'LeftUpLeg'}, 'ShinL': {'LeftLeg'}, 'FootL': {'LeftFoot', 'LeftToeBase'},
          'ThighR': {'RightUpLeg'}, 'ShinR': {'RightLeg'}, 'FootR': {'RightFoot', 'RightToeBase'},
          'Pelvis': {'Hips'}, 'Torso': {'Spine', 'Spine1', 'Spine2'}}
keep = {k: {i for i, f in enumerate(src.data.polygons) if fdom(f) in bs} for k, bs in GROUPS.items()}
for k in GROUPS: print('piece', k, len(keep[k]), 'of', len(src.data.polygons), 'faces')

# ---------------------------------------------------------------- export scene + piece builder
sc = bpy.data.scenes.get('SwatBody')
if sc:
    for o in list(sc.objects): bpy.data.objects.remove(o, do_unlink=True)
else:
    sc = bpy.data.scenes.new('SwatBody')
bpy.context.window.scene = sc
# object names are unique blend-wide: free the P_* names the Arin scenes still hold, or the
# exporter suffixes ours (P_ThighL.001) and the game's node-name regex rejects the model.
for o in list(bpy.data.objects):
    if o.name.split('.')[0].startswith('P_'):
        o.name = 'arin_' + o.name

CAMO = (.30, .765, .48, .885)   # clean digital-camo patch of swat_d1 (UV), for generated joint balls
VEST = (.581, .609, .859, .707) # ribbed front panel of the plate carrier in swat_d1, for the torso dome
TORSO_Z = 1.24                  # torso cut height: mid-chest, below the bottom edge of the forward view
TORSO_H = .06                   # dome rise above the cut, so the top of the body reads as a rounded chest

def fill_edges(bm, edges):
    """Cap every given boundary loop; each cap takes the material of a face already beside it."""
    if not edges: return set()
    res = bmesh.ops.holes_fill(bm, edges=edges, sides=0)
    new = set(res['faces'])
    for f in new:
        f.smooth = True
        for e in f.edges:
            for g in e.link_faces:
                if g is not f and g not in new:
                    f.material_index = g.material_index; break
            else: continue
            break
    return new

def hull2d(pts):
    """Convex hull (CCW, seen from +Z) of 2D points, monotone chain."""
    pts = sorted(set(pts))
    cross = lambda o, a, b: (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo, up = [], []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]

def resample(poly, n):
    """Even arc-length resample of a closed polygon."""
    m = len(poly); segs = [math.dist(poly[i], poly[(i + 1) % m]) for i in range(m)]
    total = sum(segs); out = []
    for k in range(n):
        d = total * k / n
        for i, s in enumerate(segs):
            if d <= s or i == m - 1:
                t = d / s if s > 0 else 0.0
                a, b = poly[i], poly[(i + 1) % m]
                out.append((a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)); break
            d -= s
    return out

def dome(bm, cut_verts, z0, height, mat, uv_rect, n=48, steps=4, skirt=.004, flare=1.012):
    """Close the cut cross-section with one rounded cap: the convex hull of every cut vertex
    (the vest and jacket shells make several overlapping loops), skirted a few mm down over the
    outside so there is no seam, then lofted up in a cos/sin profile to a smooth crown."""
    pts = [(v.co.x, v.co.y) for v in cut_verts]
    ring0 = resample(hull2d(pts), n)
    cx = sum(p[0] for p in ring0) / n; cy = sum(p[1] for p in ring0) / n
    xs = [p[0] for p in pts]; ys = [p[1] for p in pts]
    x0, x1 = min(xs), max(xs); y0, y1 = min(ys), max(ys)
    u0, v0, u1, v1 = uv_rect
    uvl = bm.loops.layers.uv.get('map1') or bm.loops.layers.uv.verify()
    made = []
    def face(vs):
        f = bm.faces.new(vs); f.smooth = True; f.material_index = mat
        for l in f.loops:
            l[uvl].uv = (u0 + (l.vert.co.x - x0) / (x1 - x0) * (u1 - u0),
                         v0 + (l.vert.co.y - y0) / (y1 - y0) * (v1 - v0))
        made.append(f); return f
    def mkring(s, z):
        return [bm.verts.new((cx + (p[0] - cx) * s, cy + (p[1] - cy) * s, z)) for p in ring0]
    prev = mkring(flare, z0 - skirt)
    for i in range(1, steps):
        t = i / steps
        ring = mkring(flare * math.cos(t * math.pi / 2), z0 + height * math.sin(t * math.pi / 2))
        for j in range(n): face((prev[j], prev[(j + 1) % n], ring[(j + 1) % n], ring[j]))
        prev = ring
    apex = bm.verts.new((cx, cy, z0 + height))
    for j in range(n): face((prev[j], prev[(j + 1) % n], apex))
    bm.normal_update()
    if sum(f.normal.z for f in made) < 0:
        bmesh.ops.reverse_faces(bm, faces=made)
    return n

def make_piece(name, keepidx, bisect_z=None, dome_h=0.0, dome_mat=0, dome_uv=None):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new(); bm.from_mesh(src.data); bm.faces.ensure_lookup_table()
    probe = range(0, len(bm.faces), 401)
    assert all(bm.faces[i].index == i for i in probe), 'bmesh face order does not match polygon order'
    kill = [f for f in bm.faces if f.index not in keepidx]
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose: bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.transform(src.matrix_world)            # local (cm, Y-up) -> world (m, Z-up), same frame as the pivots
    cut_verts = set()
    if bisect_z is not None:                  # drop the arm holes / pouch top / anything above the line
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=(0, 0, bisect_z),
                               plane_no=(0, 0, 1), clear_outer=True, clear_inner=False)
        if dome_h:
            for e in bm.edges:
                if e.is_boundary and all(abs(v.co.z - bisect_z) < 1e-4 for v in e.verts):
                    cut_verts.update(e.verts)
    new = fill_edges(bm, [e for e in bm.edges if e.is_boundary])
    for f in bm.faces: f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    ndome = dome(bm, cut_verts, bisect_z, dome_h, dome_mat, dome_uv) if cut_verts else 0
    n = len(new)
    bm.to_mesh(me); bm.free()
    me.validate()          # drops degenerate source faces (the boots carry a few; glTF warns on them)
    for m in src.data.materials: me.materials.append(m)
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    print(name, len(me.polygons), 'faces,', n, 'caps,', ndome, 'dome verts')
    return o

pieces = {k: make_piece('P_' + k, keep[k], HIPZ if k.startswith('Thigh') else (TORSO_Z if k == 'Torso' else None),
                        TORSO_H if k == 'Torso' else 0.0, 0, VEST) for k in GROUPS}

# ---------------------------------------------------------------- balls
def ellipsoid(name, c, radii, seg=24, rings=16, mat=1, uv_rect=None):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    rx, ry, rz = radii
    for v in bm.verts: v.co = Vector((v.co.x * rx + c.x, v.co.y * ry + c.y, v.co.z * rz + c.z))
    for f in bm.faces: f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if uv_rect:                                # wrap the ball in the clean camo patch so it reads as pants fabric
        uvl = bm.loops.layers.uv.new('map1')
        u0, v0, u1, v1 = uv_rect
        for f in bm.faces:
            for l in f.loops:
                p = l.vert.co - c
                th = math.atan2(p.y / ry, p.x / rx); ph = math.acos(max(-1.0, min(1.0, p.z / rz)))
                l[uvl].uv = (u0 + (th + math.pi) / (2 * math.pi) * (u1 - u0), v0 + ph / math.pi * (v1 - v0))
    bm.to_mesh(me); bm.free()
    for m in src.data.materials: me.materials.append(m)
    for p in me.polygons: p.material_index = mat
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o

def joinp(objs, name):
    for q in bpy.context.view_layer.objects: q.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name
    return o

# hip ball: a camo sphere centred on the thigh swing pivot, inside the pants silhouette at rest; when
# the leg swings it fills the hip crease between the rotating thigh top and the pelvis.
def hip_ball(side):
    piv = PIV['Thigh' + side]
    return ellipsoid('HipBall' + side, piv, (.105, .105, .105), mat=0, uv_rect=CAMO)

for side in 'LR':
    pieces['Thigh' + side] = joinp([pieces['Thigh' + side], hip_ball(side)], 'P_Thigh' + side)
    # knee ball: slightly smaller than the leg at the knee, fills the gap when the shin bends
    k = PIV['Shin' + side]
    knee = ellipsoid('KneeBall' + side, k, (.070, .086, .074))
    pieces['Shin' + side] = joinp([pieces['Shin' + side], knee], 'P_Shin' + side)

# ---------------------------------------------------------------- slim the materials: base color only, 1024
for mname in ('Ch15_body', 'Ch15_body1'):
    m = bpy.data.materials[mname]; nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    for inp in bsdf.inputs:
        if inp.name == 'Base Color': continue
        for l in list(inp.links): nt.links.remove(l)
    bsdf.inputs['Roughness'].default_value = .85
    bsdf.inputs['Metallic'].default_value = 0.0
    if bsdf.inputs.get('Emission Strength'): bsdf.inputs['Emission Strength'].default_value = 0.0
for n in ('file2', 'file3', 'file4', 'file6', 'file7', 'file8', 'file9'):
    img = bpy.data.images.get(n)
    if img: bpy.data.images.remove(img)
# the diffuse maps go out as 1024 JPEGs: opaque, visually identical at this size, ~5x smaller
# than the packed PNGs, and the single-file build inlines every asset as base64.
TEXDIR = r'E:\FPS\saintgits-fps\blender\tmp_tex'
os.makedirs(TEXDIR, exist_ok=True)
bpy.context.scene.render.image_settings.file_format = 'JPEG'
bpy.context.scene.render.image_settings.quality = 88
for old, out in (('file1', 'swat_d1.jpg'), ('file5', 'swat_d2.jpg')):
    img = bpy.data.images.get(old)
    if not img: continue
    if tuple(img.size) != (1024, 1024): img.scale(1024, 1024)
    path = os.path.join(TEXDIR, out)
    img.filepath_raw = path; img.file_format = 'JPEG'
    img.save()
    new = bpy.data.images.load(path)
    for m in bpy.data.materials:
        if not m.use_nodes: continue
        for nd in m.node_tree.nodes:
            if getattr(nd, 'image', None) is img: nd.image = new
    bpy.data.images.remove(img)
    print('tex', old, '->', out, os.path.getsize(path), 'bytes')

# ---------------------------------------------------------------- hierarchy (before the 180 deg flip)
FLIP = Matrix.Rotation(math.pi, 4, 'Z')
fpv = {k: Vector((-p.x, -p.y, p.z)) for k, p in PIV.items()}
root = bpy.data.objects.new('P_Root', None); sc.collection.objects.link(root)
pivot = bpy.data.objects.new('P_Hips', None); sc.collection.objects.link(pivot)
pivot.parent = root; pivot.location = fpv['Hips']

def place(o, key, parent, parent_key):
    o.data.transform(FLIP)
    o.data.transform(Matrix.Translation(-fpv[key]))
    o.parent = parent
    o.location = fpv[key] - fpv[parent_key]

for s in 'LR':
    place(pieces['Thigh' + s], 'Thigh' + s, pivot, 'Hips')
    place(pieces['Shin' + s], 'Shin' + s, pieces['Thigh' + s], 'Thigh' + s)
    place(pieces['Foot' + s], 'Foot' + s, pieces['Shin' + s], 'Shin' + s)

# The real pelvis (pants seat, belt and pouches, all weighted to Hips) and the lower torso
# (jacket, plate carrier) hang on the pivot: the thighs turn under them, and looking down reads
# as one continuous body instead of a cut-off waist.
fpv['Pelvis'] = fpv['Hips']
place(pieces['Pelvis'], 'Pelvis', pivot, 'Hips')
fpv['Torso'] = fpv['Hips']
place(pieces['Torso'], 'Torso', pivot, 'Hips')

bpy.context.view_layer.update()
for k, o in sorted(pieces.items()): print(k, 'world', tuple(round(v, 4) for v in o.matrix_world.translation))

# ---------------------------------------------------------------- export
# The first-person body: both legs (fatigues, boots, pouches), the pelvis (pants seat, belt) and
# the lower torso (jacket, plate carrier, domed shut above the cut), all under the P_Hips pivot.
# Head, arms and upper chest stay out: the camera sits at the eyes and the view model supplies
# the arms; the torso stops below the bottom edge of the forward view.
OUT = r'E:\FPS\saintgits-fps\assets\swat_body.glb'
for q in bpy.context.view_layer.objects: q.select_set(False)
sel = [root, pivot] + [pieces[k] for k in ('Pelvis', 'Torso', 'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR')]
for o in sel: o.select_set(True)
bpy.context.view_layer.objects.active = pivot
kw = dict(filepath=OUT, export_format='GLB', use_selection=True, use_active_scene=True, export_yup=True,
          export_apply=False, export_materials='EXPORT', export_cameras=False, export_lights=False,
          export_animations=False, export_extras=False)
bpy.ops.export_scene.gltf(**kw)
print('exported', OUT, os.path.getsize(OUT), 'bytes')
bpy.ops.wm.save_mainfile()
print('blend saved')
