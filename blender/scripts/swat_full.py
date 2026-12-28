# Builds assets/swat_full.glb: the complete SWAT avatar multiplayer needs.  Every remote
# player is drawn as this full body (head, arms holding a rifle-ready pose, plate carrier,
# legs) while the local player keeps the first-person subset (swat_body.glb) plus the
# viewmodel arms (swat_arms.glb).  src/character.js drives both from the same gait code.
#
# The skinned Mixamo 'SWAT GUY' mesh is posed into the rifle-ready stance tuned by hand
# (IK arms to the carbine's weapon-space anchors, curled fingers; saved once to
# rifle_pose.json and replayed here), baked to world space, then split into rigid pieces by
# bone-weight dominance.  The pieces hang on the same 3-node leg rig as swat_body.glb
# (P_Hips > Pelvis / Torso / Thigh > Shin > Foot) plus P_Head on the neck pivot and
# P_ArmL / P_ArmR on the shoulder pivots under P_Torso, so a remote player's gait, crouch,
# slide, strafe steer, roll and head pitch reuse src/character.js unchanged.
#
# Seams: every shared boundary loop is capped on the STATIC side only (the torso caps its
# arm holes, neck and waist; the head and arms stay open), so no two caps ever sit on top
# of each other and the moving pieces never expose a hole.  Hip and knee balls close the
# leg joints exactly like swat_body.glb.  The UVs are copied per corner (swat_arms.py
# forgot them, which is why swat_arms.glb ships untextured).
#
# Blender (Z up, character faces -Y, left = +X) -> glTF (Y up, faces -Z): 180 deg Z flip,
# same as swat_body.py.
import bpy, bmesh, math, os, json
from mathutils import Vector, Matrix, Quaternion

SRC = bpy.data.scenes['SwatSrc']; bpy.context.window.scene = SRC
for o in list(SRC.objects):                                     # drop leftovers of earlier look probes
    if o.name.startswith(('probe_', 'pcam', 'psun')): bpy.data.objects.remove(o, do_unlink=True)
for o in SRC.objects:
    if o.type in ('MESH', 'ARMATURE'): o.hide_render = False
src = next(o for o in SRC.objects if o.type == 'MESH' and not o.name.startswith('probe_'))  # Ch15
arm = next(o for o in SRC.objects if o.type == 'ARMATURE')
PB = 'mixamorig:'
FING = ('Index', 'Middle', 'Ring', 'Pinky')

# ---------------------------------------------------------------- rifle pose (hand tuned, replayed from json)
arm.data.pose_position = 'POSE'               # REST would make the armature modifier ignore every pose
for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
with open(r'E:\FPS\saintgits-fps\blender\rifle_pose.json') as fh: POSE = json.load(fh)
for name, v in POSE.items():
    pb = arm.pose.bones[PB + name]
    pb.rotation_mode = 'QUATERNION'
    # rifle_pose.json stores (x, y, z, w); mathutils.Quaternion wants (w, x, y, z)
    pb.matrix_basis = Matrix.Translation(Vector(v[:3])) @ Quaternion((v[6], v[3], v[4], v[5])).to_matrix().to_4x4()
bpy.context.view_layer.update()
print('pose applied:', len(POSE), 'bones')

# ---------------------------------------------------------------- pivots from the armature rest pose (world, metres)
def jnt(name, tail=False):
    b = arm.data.bones[PB + name]
    return arm.matrix_world @ Vector(b.tail_local if tail else b.head_local)
PIV = {'Hips': Vector((0, .005, .95)),       # the game overwrites this node's position; children derive from it
       'Neck': jnt('Neck'),                  # head pitch pivot, hidden inside the collar
       'ArmL': jnt('LeftArm'), 'ArmR': jnt('RightArm')}   # shoulder pivots (future arm animation)
for s, up, leg in (('L', 'LeftUpLeg', 'LeftLeg'), ('R', 'RightUpLeg', 'RightLeg')):
    PIV['Thigh' + s] = jnt(up)               # hip joint
    PIV['Shin' + s] = jnt(up, True)          # knee
    PIV['Foot' + s] = jnt(leg, True)         # ankle
HIPZ = (PIV['ThighL'].z + PIV['ThighR'].z) * .5 + .002   # thigh cut plane, a hair above the hip pivots
for k in sorted(PIV): print('PIV', k, tuple(round(v, 4) for v in PIV[k]))

# ---------------------------------------------------------------- face -> piece by dominant bone
vgname = {g.index: g.name.replace(PB, '') for g in src.vertex_groups}
def fdom(f):
    w = {}
    for vi in f.vertices:
        for g in src.data.vertices[vi].groups:
            n = vgname.get(g.group)
            w[n] = w.get(n, 0.0) + g.weight
    return max(w, key=w.get) if w else None
def side_groups(s):
    pre = 'Right' if s == 'R' else 'Left'
    g = {pre + 'Arm', pre + 'ForeArm', pre + 'Hand'}
    for fn in FING:
        g |= {pre + 'Hand' + fn + str(i) for i in range(1, 5)}
    g |= {pre + 'HandThumb' + str(i) for i in range(1, 5)}
    return g
GROUPS = {'Head': {'Neck', 'Head'},          # the neck opens at the collar line
          'Torso': {'Spine', 'Spine1', 'Spine2', 'LeftShoulder', 'RightShoulder'},
          'Pelvis': {'Hips'},
          'ThighL': {'LeftUpLeg'}, 'ShinL': {'LeftLeg'}, 'FootL': {'LeftFoot', 'LeftToeBase'},
          'ThighR': {'RightUpLeg'}, 'ShinR': {'RightLeg'}, 'FootR': {'RightFoot', 'RightToeBase'},
          'ArmL': side_groups('L'), 'ArmR': side_groups('R')}
OWN = {b: k for k, v in GROUPS.items() for b in v}   # bone name -> owning piece key
par = {b.name.replace(PB, ''): (b.parent.name.replace(PB, '') if b.parent else None) for b in arm.data.bones}
def owner(n):
    while n and n not in OWN: n = par.get(n)   # End bones (HandEnd, ToeEnd...) ride with their parent
    return OWN.get(n)
DOM = []
for f in src.data.polygons:
    d = owner(fdom(f))
    DOM.append(d if d else 'Torso')
keep = {k: set() for k in GROUPS}
for i, d in enumerate(DOM): keep[d].add(i)
for k in GROUPS: print('piece', k, len(keep[k]), 'faces')
assert sum(len(v) for v in keep.values()) == len(src.data.polygons), 'some faces are unowned'

# ---------------------------------------------------------------- bake the posed skin to world space
def bake_pose():
    bpy.context.window.scene = SRC           # the armature lives in SwatSrc: evaluate it there
    bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get()
    ev = src.evaluated_get(deps)
    me = ev.to_mesh()
    mw = src.matrix_world
    verts = [mw @ v.co for v in me.vertices]
    polys = [tuple(p.vertices) for p in me.polygons]
    mats = [p.material_index for p in me.polygons]
    ev.to_mesh_clear()
    return verts, polys, mats
verts, polys, mats = bake_pose()
assert len(polys) == len(src.data.polygons), 'evaluated face count changed'
for i in (0, len(polys) // 3, len(polys) * 2 // 3, len(polys) - 1):   # the split indexes both arrays
    assert polys[i] == tuple(src.data.polygons[i].vertices), 'face order mismatch at %d' % i
print('baked', len(verts), 'verts', len(polys), 'faces')

# ---------------------------------------------------------------- export scene
sc = bpy.data.scenes.get('SwatFull')
if sc:
    for o in list(sc.objects): bpy.data.objects.remove(o, do_unlink=True)
else:
    sc = bpy.data.scenes.new('SwatFull')
bpy.context.window.scene = sc
# object names are unique blend-wide: free the P_* names earlier runs still hold, or the
# exporter suffixes ours (P_Head.001) and the game's node-name regex rejects the model.
for o in list(bpy.data.objects):
    if o.name.startswith('arin_P_'):                    # clutter of an earlier failed run
        bpy.data.objects.remove(o, do_unlink=True)
    elif o.name.split('.')[0].startswith('P_'):
        o.name = 'arin_' + o.name
        if getattr(o.data, 'name', '').split('.')[0].startswith('P_'):
            o.data.name = 'arin_' + o.data.name
for m in list(bpy.data.meshes):                        # orphan mesh datablocks keep taken names
    if m.users == 0 and m.name.split('.')[0].startswith('P_'):
        bpy.data.meshes.remove(m)

UVL = src.data.uv_layers[0] if len(src.data.uv_layers) else None
print('uv layer', UVL.name if UVL else None)
CAMO = (.30, .765, .48, .885)   # clean digital-camo patch of the diffuse map, for the pelvis waist cap

# ---------------------------------------------------------------- piece builder (posed arrays -> one rigid object)
def fill_all(bm):
    """Cap every boundary loop; each cap takes the material of a face already beside it."""
    edges = [e for e in bm.edges if e.is_boundary]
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

def cap_camo(bm, faces, uvl):
    """Re-project the pelvis waist cap planar onto the camo patch (body x/y) so the
    holes_fill n-gon does not show the radial streaks of its boundary UVs."""
    u0, v0, u1, v1 = CAMO
    su = (u1 - u0) / .36; sv = (v1 - v0) / .34
    for f in faces:
        f.smooth = False
        for l in f.loops:
            l[uvl].uv = (u0 + (l.vert.co.x + .18) * su, v0 + (l.vert.co.y + .20) * sv)

def loops_of(bm):
    es = [e for e in bm.edges if e.is_boundary]; n = 0; seen = set()
    for e in es:
        if e in seen: continue
        n += 1; st = [e]
        while st:
            x = st.pop()
            if x in seen: continue
            seen.add(x)
            for v in x.verts:
                for e2 in v.link_edges:
                    if e2.is_boundary and e2 not in seen: st.append(e2)
    return n

def make_piece(name, keepidx, cap=True, camo_cap=False):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    uvl = bm.loops.layers.uv.new(UVL.name) if UVL else None
    vmap = {}
    for fi in keepidx:
        p = polys[fi]
        vs = []
        for vi in p:
            v = vmap.get(vi)
            if v is None:
                v = bm.verts.new(verts[vi]); vmap[vi] = v
            vs.append(v)
        try:
            f = bm.faces.new(vs)
        except ValueError:
            continue
        f.material_index = mats[fi]; f.smooth = True
        if uvl:                                  # per-corner UVs from the source polygon (pose keeps loop order)
            ls = src.data.polygons[fi].loop_start
            for j, lo in enumerate(f.loops): lo[uvl].uv = UVL.data[ls + j].uv
    loose = [v for v in bm.verts if not v.link_faces]
    if loose: bmesh.ops.delete(bm, geom=loose, context='VERTS')
    print(name, 'boundary loops', loops_of(bm))
    new = fill_all(bm) if cap else set()
    if camo_cap: cap_camo(bm, [f for f in new if f.is_valid and f.normal.z > .9], uvl)
    for f in bm.faces: f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    n = len(new)
    bm.to_mesh(me); bm.free()
    me.validate()             # drops degenerate source faces (the boots carry a few; glTF warns on them)
    for m in src.data.materials: me.materials.append(m)
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    print(name, len(me.polygons), 'faces,', n, 'caps')
    return o

# The head and the arms stay open at their seams: the torso caps those loops from the
# static side, so a cap never travels with a moving piece and no two caps coincide.
pieces = {}
for k in GROUPS:
    pieces[k] = make_piece('P_' + k, keep[k],
                           cap=k not in ('Head', 'ArmL', 'ArmR'),
                           camo_cap=(k == 'Pelvis'))

# ---------------------------------------------------------------- balls (same joints as swat_body.glb)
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

for side in 'LR':
    piv = PIV['Thigh' + side]
    pieces['Thigh' + side] = joinp([pieces['Thigh' + side],
                                    ellipsoid('HipBall' + side, piv, (.105, .105, .105), mat=0, uv_rect=CAMO)],
                                   'P_Thigh' + side)
    k = PIV['Shin' + side]
    pieces['Shin' + side] = joinp([pieces['Shin' + side],
                                   ellipsoid('KneeBall' + side, k, (.070, .086, .074))], 'P_Shin' + side)

# ---------------------------------------------------------------- preview renders (build frame, before the flip)
# A crude rifle proxy sits on the weapon transform the pose was built for (origin O_w,
# forward f) so the renders prove the hands wrap the grip; it is never exported.
O_w = Vector((-.08, -.17, 1.37))
fw = Vector((.22, -.92, -.32)).normalized()
up = (Vector((0, 0, 1)) - fw * fw.z).normalized()
X = fw.cross(up)                                # weapon basis: x right, y up, -z forward
def rifle_proxy():
    me = bpy.data.meshes.new('rif'); bm = bmesh.new()
    def box(cx, cy, cz, sx, sy, sz):
        r = bmesh.ops.create_cube(bm, size=1.0)
        bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=r['verts'])
        bmesh.ops.translate(bm, vec=(cx, cy, cz), verts=r['verts'])
    def tube(cy, cz, d, rad):
        r = bmesh.ops.create_cone(bm, cap_ends=True, segments=12, radius1=rad, radius2=rad, depth=d)
        bmesh.ops.translate(bm, vec=(0, cy, cz), verts=r['verts'])
    box(0, 0, -.07, .045, .075, .36)           # receiver
    tube(.012, -.44, .40, .013)                # barrel
    box(0, .012, -.35, .050, .060, .22)        # handguard (left hand lands here)
    box(0, -.075, .062, .032, .11, .045)       # pistol grip (right hand lands here)
    box(0, -.085, -.07, .030, .13, .055)       # magazine
    box(0, -.012, .245, .040, .085, .20)       # stock
    box(0, .052, -.05, .012, .030, .035)       # rear sight
    for f in bm.faces: f.smooth = False
    bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('rif', me); sc.collection.objects.link(o)
    M = Matrix((X, up, -fw)).transposed().to_4x4(); M.translation = O_w
    o.matrix_world = M
    return o
proxy = rifle_proxy()

cam_d = bpy.data.cameras.new('pcam'); cam = bpy.data.objects.new('pcam', cam_d)
sc.collection.objects.link(cam); sc.camera = cam; cam_d.lens = 60
sun_d = bpy.data.lights.new('psun', 'SUN'); sun_d.energy = 3
sun = bpy.data.objects.new('psun', sun_d); sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(55), 0, math.radians(35))
w = bpy.data.worlds.get('wr') or bpy.data.worlds.new('wr'); sc.world = w
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.6, 0.65, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
sc.render.engine = 'BLENDER_EEVEE'
sc.render.resolution_x = 720; sc.render.resolution_y = 960
sc.render.image_settings.file_format = 'PNG'
OUTDIR = r'C:\Users\riyas\AppData\Local\Temp\opencode'
def look(loc, target):
    cam.location = loc
    d = Vector(target) - Vector(loc)
    cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
SHOTS = [('av5_front', (0, -3.4, 1.15), (0, 0, 1.02)),
         ('av5_q34', (-2.4, -2.6, 1.7), (0, 0, 1.0)),
         ('av5_back', (0, 3.4, 1.3), (0, 0, 1.0)),
         ('av5_shoulder', (.85, -.95, 1.75), (.16, .04, 1.38)),
         ('av5_neck', (.5, -.8, 1.95), (0, .04, 1.50))]
if os.environ.get('SWAT_PREVIEW', '1') == '1':
    for name, loc, tgt in SHOTS:
        look(loc, tgt)
        sc.render.filepath = os.path.join(OUTDIR, name + '.png')
        bpy.ops.render.render(write_still=True)
        print('shot', name)
pm = proxy.data
bpy.data.objects.remove(proxy, do_unlink=True)
bpy.data.meshes.remove(pm)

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

# The pelvis (pants seat, belt, pouches) and the torso (jacket, plate carrier, shoulders)
# hang on the hip pivot like swat_body.glb; the head pitches on the neck pivot inside the
# collar and the arms hang off the shoulders, ready for weapon animations later.
fpv['Pelvis'] = fpv['Hips']
place(pieces['Pelvis'], 'Pelvis', pivot, 'Hips')
fpv['Torso'] = fpv['Hips']
place(pieces['Torso'], 'Torso', pivot, 'Hips')
place(pieces['Head'], 'Neck', pieces['Torso'], 'Torso')   # head pivots on the neck joint
place(pieces['ArmL'], 'ArmL', pieces['Torso'], 'Torso')
place(pieces['ArmR'], 'ArmR', pieces['Torso'], 'Torso')

bpy.context.view_layer.update()
for k, o in sorted(pieces.items()): print(k, 'world', tuple(round(v, 4) for v in o.matrix_world.translation))

# ---------------------------------------------------------------- export
OUT = r'E:\FPS\saintgits-fps\assets\swat_full.glb'
for q in bpy.context.view_layer.objects: q.select_set(False)
sel = [root, pivot] + [pieces[k] for k in ('Pelvis', 'Torso', 'Head', 'ArmL', 'ArmR',
                                           'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR')]
for o in sel: o.select_set(True)
bpy.context.view_layer.objects.active = pivot
kw = dict(filepath=OUT, export_format='GLB', use_selection=True, use_active_scene=True, export_yup=True,
          export_apply=False, export_materials='EXPORT', export_cameras=False, export_lights=False,
          export_animations=False, export_extras=False)
bpy.ops.export_scene.gltf(**kw)
print('exported', OUT, os.path.getsize(OUT), 'bytes')
bpy.ops.wm.save_mainfile()
print('blend saved')
