# Builds assets/swat_body.glb: the first-person SWAT body on the game's 3-node leg rig, from the
# Mixamo 'SWAT GUY' import in scene SwatSrc (one skinned mesh, 65-bone armature).  The legs are
# split off the source by bone-weight dominance (LeftUpLeg / LeftLeg / LeftFoot+Toe per side), the
# thigh tops are cut at the hip line (the natural leg<->pelvis crease tops out at the hip pivot),
# the pelvis keeps its belt and pouches and the torso keeps the vest up to the look-down cut plane
# z = TORSO_A + TORSO_S*y (15 mm under the plane through the standing eye along the bottom edge of
# the forward view); a camo hull lid closes the cut and two camo shoulder blobs plug the arm holes,
# so looking down shows the MOLLE back, radio and camo shoulders flowing into belt, pouches and
# hips, while looking forward nothing of the torso enters the view.  When crouching the game
# slides the torso down with the eye (src/character.js), keeping the cut under the same plane
# through the moving eye.  Hip and knee balls close the leg joints, and the parts hang on
# P_Hips > (Pelvis, Torso, P_Thigh > P_Shin > P_Foot) exactly like arin_body.glb.
# Blender (Z up, character faces -Y, left = +X)  ->  glTF (Y up, faces -Z, left = -X): 180 deg Z flip.
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

SRC = bpy.data.scenes['SwatSrc']
bpy.context.window.scene = SRC
for o in list(SRC.objects):                                       # drop leftovers of earlier look probes
    if o.name.startswith(('probe_', 'pcam', 'psun')): bpy.data.objects.remove(o, do_unlink=True)
for o in SRC.objects:
    if o.type in ('MESH', 'ARMATURE'): o.hide_render = False
src = next(o for o in SRC.objects if o.type == 'MESH' and not o.name.startswith('probe_'))  # Ch15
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
DARK = (.635, .790, .800, .838) # dark cloth patch of swat_d1 (UV), for the filled arm holes
# Torso cut.  The standing eye sits at (y 0.40, z 1.64) and the bottom edge of the forward view
# is the plane z = 1.415 + 0.5625*y; the torso is cut on the parallel plane z = TORSO_A + TORSO_S*y
# 15 mm under it (TORSO_S = dz/dy of that ray = tan 29.35 deg).  The cut is closed by a camo
# convex-hull lid lying in the plane (edge-on from the look-down eye, so it never reads as a roof)
# and by two camo shoulder blobs clamped under the plane that plug the arm holes.  When the eye
# drops below TORSO_SHIFT - drop (crouch, slide, landing dip) the game slides the torso down by
# the difference so the cut stays under the same plane through the moving eye;
# TORSO_SHIFT = TORSO_A + TORSO_S * 0.40 (the eye sits 0.40 m behind the body axis).
TORSO_S = .5625                 # dz/dy of the forward-view bottom ray (tan 29.35 deg)
TORSO_A = 1.400                 # cut plane offset: 15 mm margin under the 1.415 standing bound
TORSO_SHIFT = TORSO_A + TORSO_S * .40   # 1.625: cut plane height at the eye when standing
TORSO_LID = .0010               # lid lift along the plane normal (clear of the cut caps)
TORSO_ARM = (.155, .012, 1.335) # shoulder blob centre (x, y, z) in the rest-pose body frame
TORSO_ARM_R = (.075, .105, .110) # shoulder blob radii

def hull2d(pts):
    """Convex hull of (x, y) points, counter-clockwise."""
    pts = sorted(set((round(x, 6), round(y, 6)) for x, y in pts))
    if len(pts) <= 2: return pts
    def cross(o, a, b): return (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
    lo = []
    for p in pts:
        while len(lo) >= 2 and cross(lo[-2], lo[-1], p) <= 0: lo.pop()
        lo.append(p)
    up = []
    for p in reversed(pts):
        while len(up) >= 2 and cross(up[-2], up[-1], p) <= 0: up.pop()
        up.append(p)
    return lo[:-1] + up[:-1]

def torso_lid(bm, pts):
    """Camo lid on the cut plane: convex hull of the cut vertices, fan-triangulated from its centroid."""
    hull = hull2d(pts)
    uvl = bm.loops.layers.uv.get('map1') or bm.loops.layers.uv.verify()
    u0, v0, u1, v1 = CAMO
    su = (u1 - u0) / .36; sv = (v1 - v0) / .34     # same camo scale as the pelvis and shoulder blobs
    off = Vector((0, -TORSO_S, 1)).normalized() * TORSO_LID
    vs = [bm.verts.new(Vector((x, y, TORSO_A + TORSO_S * y)) + off) for x, y in hull]
    cx = sum(p[0] for p in hull) / len(hull); cy = sum(p[1] for p in hull) / len(hull)
    cv = bm.verts.new(Vector((cx, cy, TORSO_A + TORSO_S * cy)) + off)
    made = []
    for i in range(len(vs)):
        j = (i + 1) % len(vs)
        try:
            f = bm.faces.new((vs[i], vs[j], cv))
        except ValueError:
            continue
        f.smooth = False; f.material_index = 0
        for l in f.loops:
            l[uvl].uv = (u0 + (l.vert.co.x + .18) * su, v0 + (l.vert.co.y + .20) * sv)
        made.append(f)
    bmesh.ops.recalc_face_normals(bm, faces=made)
    n = Vector((0, -TORSO_S, 1))
    for f in made:
        if f.normal.dot(n) < 0: f.normal_flip()
    return made

def shoulder_blobs(bm):
    """Camo shoulders: a sphere over each arm hole, clamped 2 mm under the cut plane and wrapped
    in the camo patch, so the open arm holes of the armless torso read as shoulder sleeves."""
    uvl = bm.loops.layers.uv.get('map1') or bm.loops.layers.uv.verify()
    u0, v0, u1, v1 = CAMO
    cx, cy, cz = TORSO_ARM; rx, ry, rz = TORSO_ARM_R
    made = []
    for sx in (1, -1):
        tmp = bmesh.new()
        bmesh.ops.create_uvsphere(tmp, u_segments=24, v_segments=16, radius=1.0)
        vmap = {}
        for v in tmp.verts:
            x = sx * (v.co.x * rx + cx); y = v.co.y * ry + cy; z = v.co.z * rz + cz
            lim = TORSO_A + TORSO_S * y - .002
            if z > lim: z = lim
            vmap[v] = bm.verts.new((x, y, z))
        for f in tmp.faces:
            nf = bm.faces.new([vmap[v] for v in f.verts])
            nf.smooth = True; nf.material_index = 0
            for l, ov in zip(nf.loops, f.verts):
                p = ov.co
                th = math.atan2(p.y, p.x); ph = math.acos(max(-1.0, min(1.0, p.z)))
                l[uvl].uv = (u0 + (th + math.pi) / (2 * math.pi) * (u1 - u0), v0 + ph / math.pi * (v1 - v0))
            made.append(nf)
        tmp.free()
    bmesh.ops.recalc_face_normals(bm, faces=made)
    return made

def cap_camo(bm, faces):
    """Re-project filled cap faces planar onto the camo patch (x, y in the body frame) so the
    holes_fill n-gon does not show the radial streaks of its boundary UVs (pelvis waist cap)."""
    uvl = bm.loops.layers.uv.get('map1') or bm.loops.layers.uv.verify()
    u0, v0, u1, v1 = CAMO
    su = (u1 - u0) / .36; sv = (v1 - v0) / .34
    for f in faces:
        f.smooth = False
        for l in f.loops:
            l[uvl].uv = (u0 + (l.vert.co.x + .18) * su, v0 + (l.vert.co.y + .20) * sv)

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

def make_piece(name, keepidx, cut=None):
    me = bpy.data.meshes.new(name)
    bm = bmesh.new(); bm.from_mesh(src.data); bm.faces.ensure_lookup_table()
    probe = range(0, len(bm.faces), 401)
    assert all(bm.faces[i].index == i for i in probe), 'bmesh face order does not match polygon order'
    kill = [f for f in bm.faces if f.index not in keepidx]
    bmesh.ops.delete(bm, geom=kill, context='FACES')
    loose = [v for v in bm.verts if not v.link_faces]
    if loose: bmesh.ops.delete(bm, geom=loose, context='VERTS')
    bm.transform(src.matrix_world)            # local (cm, Y-up) -> world (m, Z-up), same frame as the pivots
    new = set(); flat = set(); lid = set()
    if cut == 'slide':
        res = bmesh.ops.bisect_plane(bm, geom=bm.verts[:] + bm.edges[:] + bm.faces[:], dist=1e-5,
                                     plane_co=(0, 0, TORSO_A), plane_no=Vector((0, -TORSO_S, 1)).normalized(),
                                     clear_outer=True, clear_inner=False)
        pts = [(v.co.x, v.co.y) for v in res['geom_cut']
               if isinstance(v, bmesh.types.BMVert) and abs(v.co.z - TORSO_A - TORSO_S * v.co.y) < 1e-4]
    elif cut is not None:                     # drop the arm holes / pouch top / anything above the hip line
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=(0, 0, cut),
                               plane_no=(0, 0, 1), clear_outer=True, clear_inner=False)
    caps = fill_edges(bm, [e for e in bm.edges if e.is_boundary])
    new |= caps
    if name == 'P_Pelvis':                    # waist cap: clean planar camo when seen from the side
        top = [f for f in caps if f.is_valid and f.normal.z > .9]
        cap_camo(bm, top); flat |= set(top)
    rem = [e for e in bm.edges if e.is_boundary]
    if rem and name == 'P_Torso':             # arm hole rings / collar trim: flat dark cloth, no holes
        adj = {}
        for e in rem:
            for v in e.verts: adj.setdefault(v, []).append(e)
        uvl2 = bm.loops.layers.uv.get('map1') or bm.loops.layers.uv.verify()
        d0, e0, d1, e1 = DARK
        seen = set()
        for e in rem:                         # one loop at a time: triangle_fill gives up when handed several
            if e in seen: continue
            loop = []; st = [e]
            while st:
                x = st.pop()
                if x in seen: continue
                seen.add(x); loop.append(x)
                for v in x.verts:
                    for e2 in adj.get(v, []):
                        if e2 not in seen: st.append(e2)
            before = set(bm.faces)
            bmesh.ops.triangle_fill(bm, edges=loop, use_beauty=True)
            for f in set(bm.faces) - before:
                f.smooth = True; f.material_index = 0
                for l in f.loops:
                    l[uvl2].uv = (d0 + (l.vert.co.x + .12) / .24 * (d1 - d0), e0 + (l.vert.co.z - 1.24) / .26 * (e1 - e0))
            new |= set(bm.faces) - before
            print(name, 'filled loop', len(loop), 'edges ->', len(set(bm.faces) - before), 'faces')
    if cut == 'slide':                        # after the fills, so the lid's own rim never counts as an open loop
        lid = set(torso_lid(bm, pts)); flat |= lid
        new |= lid | set(shoulder_blobs(bm))
        print(name, 'cut verts', len(pts), 'lid faces', len(lid))
    for f in bm.faces: f.smooth = True
    for f in flat: f.smooth = False
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    n = Vector((0, -TORSO_S, 1))
    for f in lid:                             # the flat lid must face up out of the cut
        if f.is_valid and f.normal.dot(n) < 0: f.normal_flip()
    n = len(new)
    bm.to_mesh(me); bm.free()
    me.validate()          # drops degenerate source faces (the boots carry a few; glTF warns on them)
    for m in src.data.materials: me.materials.append(m)
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    print(name, len(me.polygons), 'faces,', n, 'new faces')
    return o

pieces = {k: make_piece('P_' + k, keep[k], HIPZ if k.startswith('Thigh') else ('slide' if k == 'Torso' else None))
          for k in GROUPS}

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
# the lower torso (vest back/front, MOLLE panel and the camo shoulders over the cut plane), all
# under the P_Hips pivot.  Head and arms stay out: the camera sits at the eyes and the view model
# supplies the arms; the torso is cut 15 mm below the forward-view bottom ray and slides down
# with the eye in crouch (src/character.js), so it never enters the forward view.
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
