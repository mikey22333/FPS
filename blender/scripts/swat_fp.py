# Builds assets/swat_fp.glb: the local first-person SWAT body.  Same complete rig as
# swat_full.glb (P_Hips > P_Torso > P_Head / P_ArmL_<gun>/P_ArmR_<gun>, P_Pelvis, legs): the
# torso keeps a natural upright rifle stance (slight lean and blade, shoulders under the eyes,
# not pushed forward in front of the camera) and every weapon gets its own pair of arm pieces
# posed by two-bone IK around that weapon's grip / forend anchors.  The head is part of the
# body (the local camera sits inside it at the model's eyes, so the game hides P_Head only for
# the local first-person draw; remote players use swat_full.glb with the head shown).
#
# Blender (Z up, character faces -Y, left = +X) -> glTF (Y up, faces -Z): 180 deg Z flip.
import bpy, bmesh, math, os, json
from mathutils import Vector, Matrix, Quaternion

SRC = bpy.data.scenes['SwatSrc']; bpy.context.window.scene = SRC
for o in list(SRC.objects):
    if o.name.startswith(('fprif', 'fpcam', 'fpsun', 'probe_')): bpy.data.objects.remove(o, do_unlink=True)
src = next(o for o in SRC.objects if o.type == 'MESH' and not o.name.startswith('probe_'))
arm = next(o for o in SRC.objects if o.type == 'ARMATURE')
PB = 'mixamorig:'
FING = ('Index', 'Middle', 'Ring', 'Pinky')
PALM = .046

arm.data.pose_position = 'POSE'
for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()

A = arm.matrix_world.to_3x3().normalized(); Ainv = A.inverted(); SCALE = arm.matrix_world.to_scale().x
def bdir(name):
    b = arm.data.bones[PB + name]; return (A @ (b.tail_local - b.head_local)).normalized()
def blen(name):
    b = arm.data.bones[PB + name]; return (b.tail_local - b.head_local).length * SCALE
def rest_rot(name): return A @ arm.data.bones[PB + name].matrix_local.to_3x3()
def basis(a, b):
    a = a.normalized(); b = (b - a * b.dot(a)).normalized(); c = a.cross(b)
    return Matrix((a, b, c)).transposed()
def rot2(a0, b0, a1, b1): return basis(a1, b1) @ basis(a0, b0).transposed()
def set_bone(name, head, Q):
    rot_w = Q @ rest_rot(name)
    M = (Ainv @ rot_w).to_4x4(); M.translation = arm.matrix_world.inverted() @ head
    arm.pose.bones[PB + name].matrix = M
    bpy.context.view_layer.update()
def wpos(n): return arm.matrix_world @ arm.pose.bones[PB + n].head
def wtail(n): return arm.matrix_world @ arm.pose.bones[PB + n].tail
def reset_pose():
    for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()

def jnt(name, tail=False):
    b = arm.data.bones[PB + name]
    return arm.matrix_world @ Vector(b.tail_local if tail else b.head_local)

# ---------------------------------------------------------------- rig facts (rest pose)
PIV = {'Hips': Vector((0, .005, .95)), 'Neck': jnt('Neck')}
for s, up, leg in (('L', 'LeftUpLeg', 'LeftLeg'), ('R', 'RightUpLeg', 'RightLeg')):
    PIV['Thigh' + s] = jnt(up); PIV['Shin' + s] = jnt(up, True); PIV['Foot' + s] = jnt(leg, True)
for k in sorted(PIV): print('PIV', k, tuple(round(v, 4) for v in PIV[k]))

# ---------------------------------------------------------------- face -> piece by dominant bone
vgname = {g.index: g.name.replace(PB, '') for g in src.vertex_groups}
def fdom(f):
    w = {}
    for vi in f.vertices:
        for g in src.data.vertices[vi].groups:
            n = vgname.get(g.group); w[n] = w.get(n, 0.0) + g.weight
    return max(w, key=w.get) if w else None
def side_groups(s):
    pre = 'Right' if s == 'R' else 'Left'
    g = {pre + 'Arm', pre + 'ForeArm', pre + 'Hand'}
    for fn in FING: g |= {pre + 'Hand' + fn + str(i) for i in range(1, 5)}
    g |= {pre + 'HandThumb' + str(i) for i in range(1, 5)}
    return g
GROUPS = {'Head': {'Neck', 'Head'},
          'Torso': {'Spine', 'Spine1', 'Spine2', 'LeftShoulder', 'RightShoulder'},
          'Pelvis': {'Hips'},
          'ThighL': {'LeftUpLeg'}, 'ShinL': {'LeftLeg'}, 'FootL': {'LeftFoot', 'LeftToeBase'},
          'ThighR': {'RightUpLeg'}, 'ShinR': {'RightLeg'}, 'FootR': {'RightFoot', 'RightToeBase'},
          'ArmL': side_groups('L'), 'ArmR': side_groups('R')}
OWN = {b: k for k, v in GROUPS.items() for b in v}
par = {b.name.replace(PB, ''): (b.parent.name.replace(PB, '') if b.parent else None) for b in arm.data.bones}
def owner(n):
    while n and n not in OWN: n = par.get(n)
    return OWN.get(n)
DOM = []
for f in src.data.polygons:
    d = owner(fdom(f)); DOM.append(d if d else 'Torso')
keep = {k: set() for k in GROUPS}
for i, d in enumerate(DOM): keep[d].add(i)
for k in GROUPS: print('piece', k, len(keep[k]), 'faces')
assert sum(len(v) for v in keep.values()) == len(src.data.polygons), 'some faces are unowned'

UVL = src.data.uv_layers[0] if len(src.data.uv_layers) else None
print('uv layer', UVL.name if UVL else None)
CAMO = (.30, .765, .48, .885)

# ---------------------------------------------------------------- export scene
sc = bpy.data.scenes.get('SwatFP')
if sc:
    for o in list(sc.objects): bpy.data.objects.remove(o, do_unlink=True)
else:
    sc = bpy.data.scenes.new('SwatFP')
bpy.context.window.scene = sc
for o in list(bpy.data.objects):
    if o.name.startswith('arin_P_'):
        bpy.data.objects.remove(o, do_unlink=True)
    elif o.name.split('.')[0].startswith('P_'):
        o.name = 'arin_' + o.name
        if getattr(o.data, 'name', '').split('.')[0].startswith('P_'): o.data.name = 'arin_' + o.data.name
for m in list(bpy.data.meshes):
    if m.users == 0 and m.name.split('.')[0].startswith('P_'): bpy.data.meshes.remove(m)

# ---------------------------------------------------------------- mesh helpers
def fill_all(bm):
    edges = [e for e in bm.edges if e.is_boundary]
    if not edges: return set()
    res = bmesh.ops.holes_fill(bm, edges=edges, sides=0); new = set(res['faces'])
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
    u0, v0, u1, v1 = CAMO; su = (u1 - u0) / .36; sv = (v1 - v0) / .34
    for f in faces:
        f.smooth = False
        for l in f.loops: l[uvl].uv = (u0 + (l.vert.co.x + .18) * su, v0 + (l.vert.co.y + .20) * sv)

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
        p = polys[fi]; vs = []
        for vi in p:
            v = vmap.get(vi)
            if v is None:
                v = bm.verts.new(verts[vi]); vmap[vi] = v
            vs.append(v)
        try: f = bm.faces.new(vs)
        except ValueError: continue
        f.material_index = mats[fi]; f.smooth = True
        if uvl:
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
    bm.to_mesh(me); bm.free(); me.validate()
    for m in src.data.materials: me.materials.append(m)
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    print(name, len(me.polygons), 'faces,', n, 'caps')
    return o

def bake_pose():
    bpy.context.window.scene = SRC; bpy.context.view_layer.update()
    deps = bpy.context.evaluated_depsgraph_get(); ev = src.evaluated_get(deps); me = ev.to_mesh(); mw = src.matrix_world
    vs = [mw @ v.co for v in me.vertices]; ps = [tuple(p.vertices) for p in me.polygons]; ms = [p.material_index for p in me.polygons]
    ev.to_mesh_clear()
    return vs, ps, ms

# ---------------------------------------------------------------- aim pose
LEAN = math.radians(float(os.environ.get('FP_LEAN', '8')))        # slight forward torso lean, spread over 3 spine joints
TWIST = math.radians(float(os.environ.get('FP_TWIST', '24')))     # slight blade: left shoulder forward, right shoulder back
# Each gun frame: origin in body space (x right, y up, z back-to-front = -forward), and hand
# palm targets relative to the gun origin in weapon-local space (x right, y up, z back).
# f = finger direction, n = palm normal, pole = elbow direction hint, all in weapon-local space.
def hands(R, L, right=None, left=None):
    r = dict(palm=(R[0] + .014, R[1] - .036, R[2] + .030), f=(-.25, -.15, -.95), n=(-.95, .10, -.25),
             curl=(.85, 1.05, .80, .50), thumb=(.15, .30, .40, .40), pole=(-.75, .35, -1.0))
    l = dict(palm=(L[0] - .012, L[1] + .002, L[2] + .006), f=(.98, .05, -.15), n=(-.10, .98, .15),
             curl=(.70, 1.00, .85, .55), thumb=(.15, .25, .35, .35), pole=(.80, .35, -1.0))
    if right: r.update(right)
    if left: l.update(left)
    return {'R': r, 'L': l}

GUNS = {
    'carbine': dict(origin=(.14, 1.49, -.28), fwd=(0, 0, -1), up=(0, 1, 0),
                    R=(0, -.030, .062), L=(0, -.052, -.14), hands=hands((0, -.030, .062), (0, -.052, -.14))),
    'shotgun': dict(origin=(.08, 1.48, -.19), fwd=(0, 0, -1), up=(0, 1, 0),
                    R=(0, -.030, .150), L=(0, -.028, -.300),
                    hands=hands((0, -.030, .150), (0, -.028, -.300),
                                left=dict(palm=(-.006, -.058, -.252), curl=(.60, .80, .85, .60)))),
    'sniper': dict(origin=(.08, 1.46, -.20), fwd=(0, 0, -1), up=(0, 1, 0),
                   R=(0, -.046, .108), L=(0, -.040, -.245), hands=hands((0, -.046, .108), (0, -.040, -.245))),
    'pistol': dict(origin=(.08, 1.50, -.40), fwd=(0, 0, -1), up=(0, 1, 0),
                   R=(0, -.036, .056), L=(-.012, -.052, .050),
                   hands=hands((0, -.036, .056), (-.012, -.052, .050),
                               right=dict(pole=(-.55, .25, -1.0)),
                               left=dict(palm=(-.024, -.070, .082), f=(.72, -.08, -.69), n=(.92, .30, .10),
                                         curl=(.85, 1.05, .95, .65), pole=(.65, .30, -1.0)))),
}
def apply_spine(lean, twist=TWIST):
    reset_pose()
    for i, n in enumerate(('Spine', 'Spine1', 'Spine2'), 1):
        head = wpos(n)
        set_bone(n, head, Matrix.Rotation(-twist * i / 3, 3, 'Z') @ Matrix.Rotation(lean * i / 3, 3, 'X'))

def solve_arm(side, S, palm_w, f_w, n_w, curl, thumb, pole_w, label=''):
    pre = 'Right' if side == 'R' else 'Left'
    n_w = (n_w - f_w * n_w.dot(f_w)).normalized()
    W = palm_w - PALM * f_w
    l1 = blen(pre + 'Arm'); l2 = blen(pre + 'ForeArm')
    d = W - S; D = d.length; u = d / D
    if D > l1 + l2 - .004:
        print('  REACH CLAMP', side, label, round(D, 3), '>', round(l1 + l2, 3))
        D = l1 + l2 - .004; W = S + u * D
    a = (l1 * l1 - l2 * l2 + D * D) / (2 * D); h = math.sqrt(max(0, l1 * l1 - a * a))
    v = (pole_w - u * pole_w.dot(u)).normalized()
    E = S + u * a + v * h
    u1 = (E - S).normalized(); u2 = (W - E).normalized()
    f0 = bdir(pre + 'Hand'); n0 = Vector((0, 0, -1))
    set_bone(pre + 'Arm', S, rot2(bdir(pre + 'Arm'), n0, u1, n_w))
    set_bone(pre + 'ForeArm', E, rot2(bdir(pre + 'ForeArm'), n0, u2, n_w))
    set_bone(pre + 'Hand', W, rot2(f0, n0, f_w, n_w))
    curl_axis = f0.cross(n0).normalized()
    for fn in FING:
        for i in range(1, 5):
            nm = pre + 'Hand' + fn + str(i); pb = arm.pose.bones[PB + nm]; pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = Quaternion(rest_rot(nm).transposed() @ curl_axis, curl[i - 1])
    for i in range(1, 5):
        nm = pre + 'HandThumb' + str(i); pb = arm.pose.bones[PB + nm]; pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion(rest_rot(nm).transposed() @ curl_axis, thumb[i - 1])
    bpy.context.view_layer.update()
    return dict(S=list(S), E=list(E), W=list(W), dist=round(D, 4), max=round(l1 + l2, 4))

# ---------------------------------------------------------------- bake the static body pieces (torso + head + legs)
bpy.context.window.scene = SRC
apply_spine(LEAN)
NECK_W = wpos('Neck')
print('posed neck', tuple(round(v, 4) for v in NECK_W))
verts, polys, mats = bake_pose()
assert len(polys) == len(src.data.polygons), 'evaluated face count changed'
print('baked body', len(verts), 'verts', len(polys), 'faces')
bpy.context.window.scene = sc
pieces = {}
for k in ('Pelvis', 'Torso', 'Head', 'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR'):
    pieces[k] = make_piece('P_' + k, keep[k], cap=k not in ('Head', 'ArmL', 'ArmR'), camo_cap=(k == 'Pelvis'))

# joint balls (same as swat_full)
def ellipsoid(name, c, radii, seg=24, rings=16, mat=1, uv_rect=None):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=1.0)
    rx, ry, rz = radii
    for v in bm.verts: v.co = Vector((v.co.x * rx + c.x, v.co.y * ry + c.y, v.co.z * rz + c.z))
    for f in bm.faces: f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if uv_rect:
        uvl = bm.loops.layers.uv.new('map1'); u0, v0, u1, v1 = uv_rect
        for f in bm.faces:
            for l in f.loops:
                p = l.vert.co - c; th = math.atan2(p.y / ry, p.x / rx); ph = math.acos(max(-1.0, min(1.0, p.z / rz)))
                l[uvl].uv = (u0 + (th + math.pi) / (2 * math.pi) * (u1 - u0), v0 + ph / math.pi * (v1 - v0))
    bm.to_mesh(me); bm.free()
    for m in src.data.materials: me.materials.append(m)
    for p in me.polygons: p.material_index = mat
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o
def joinp(objs, name):
    for q in bpy.context.view_layer.objects: q.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]; bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name; return o
for side in 'LR':
    piv = PIV['Thigh' + side]
    pieces['Thigh' + side] = joinp([pieces['Thigh' + side], ellipsoid('HipBall' + side, piv, (.105, .105, .105), mat=0, uv_rect=CAMO)], 'P_Thigh' + side)
    k = PIV['Shin' + side]
    pieces['Shin' + side] = joinp([pieces['Shin' + side], ellipsoid('KneeBall' + side, k, (.070, .086, .074))], 'P_Shin' + side)

# ---------------------------------------------------------------- bake every gun's aim arms
GUNINFO = {}
for gname, g in GUNS.items():
    O_w = Vector(g['origin']); fw = Vector(g['fwd']).normalized(); upv = Vector(g['up']).normalized()
    upv = (upv - fw * upv.dot(fw)).normalized(); X = fw.cross(upv)
    # body (x right, y up, z forward=-) -> Blender world: (-x, z, y)
    O_b = Vector((-O_w.x, O_w.z, O_w.y))
    FW_b = Vector((-fw.x, fw.z, fw.y)); UP_b = Vector((-upv.x, upv.z, upv.y)); XR_b = FW_b.cross(UP_b)
    def gl(l): return O_b + XR_b * l[0] + UP_b * l[1] + (-FW_b) * l[2]
    def gd(v):
        v = Vector(v).normalized(); return (XR_b * v.x + UP_b * v.y + (-FW_b) * v.z).normalized()
    print('GUN', gname, 'O_b', tuple(round(x, 3) for x in O_b), 'XR', tuple(round(x, 3) for x in XR_b), 'UP', tuple(round(x, 3) for x in UP_b), 'FW', tuple(round(x, 3) for x in FW_b))
    bpy.context.window.scene = SRC
    apply_spine(LEAN)
    info = dict(origin=g['origin'], fwd=g['fwd'], up=g['up'], hands={})
    Ss = {}
    for side in ('L', 'R'):
        pre = 'Right' if side == 'R' else 'Left'
        S = wpos(pre + 'Arm'); Ss[side] = S.copy()
        cfg = g['hands'][side]
        info['hands'][side] = solve_arm(side, S, gl(cfg['palm']), gd(cfg['f']), gd(cfg['n']), cfg['curl'], cfg['thumb'], Vector(cfg['pole']), label=gname)
    print('  shoulders', {k: tuple(round(x, 4) for x in v) for k, v in Ss.items()})
    print('  hands', json.dumps(info['hands']))
    verts, polys, mats = bake_pose()
    bpy.context.window.scene = sc
    for side in ('L', 'R'):
        pieces['Arm%s_%s' % (side, gname)] = make_piece('P_Arm%s_%s' % (side, gname), keep['Arm' + side], cap=True)
    info['shoulders'] = {k: list(v) for k, v in Ss.items()}
    GUNINFO[gname] = info
reset_pose()

# ---------------------------------------------------------------- mounts (weapon frame empties under P_Torso)
# P_Torso's pivot is the Hips pivot, so the mount sits at gun origin relative to that.
for gname, g in GUNS.items():
    o = bpy.data.objects.new('P_Mount_' + gname, None); sc.collection.objects.link(o)

# ---------------------------------------------------------------- preview renders (before the flip)
if os.environ.get('SWAT_PREVIEW', '1') == '1':
    bpy.context.window.scene = sc
    gname = os.environ.get('FP_GUN', 'carbine'); g = GUNS[gname]; gi = GUNINFO[gname]
    GUNFILE = {'carbine': 'vandal.glb', 'shotgun': 'shotgun.glb', 'sniper': 'sniper.glb', 'pistol': 'pistol.glb'}[gname]
    O_w = Vector(g['origin']); fw = Vector(g['fwd']).normalized(); upv = Vector(g['up']).normalized(); upv = (upv - fw * upv.dot(fw)).normalized(); X = fw.cross(upv)
    O_b = Vector((-O_w.x, O_w.z, O_w.y)); FW_b = Vector((-fw.x, fw.z, fw.y)); UP_b = Vector((-upv.x, upv.z, upv.y)); XR_b = FW_b.cross(UP_b)
    # real carbine model on the weapon frame (imported vandal.glb is already in gun-local
    # axes: x right, y up, z back; the scene maps body x -> -X, up -> +Z, back -> +Y)
    before = set(sc.objects)
    bpy.ops.import_scene.gltf(filepath='E:\\FPS\\saintgits-fps\\assets\\' + GUNFILE)
    imported = [o for o in sc.objects if o not in before]
    proxy = bpy.data.objects.new('fpgun', None); sc.collection.objects.link(proxy)
    M = Matrix(((-1, 0, 0, 0), (0, 0, 1, 0), (0, 1, 0, 0), (0, 0, 0, 1))); M.translation = O_b; proxy.matrix_world = M
    bpy.context.view_layer.update()
    for o in imported:
        if o.parent is None:
            o.parent = proxy; o.matrix_parent_inverse = Matrix.Identity(4)
    bpy.context.view_layer.update()
    for o in pieces.values():
        o.hide_render = o.name not in ('P_Torso', 'P_Pelvis', 'P_ThighL', 'P_ShinL', 'P_FootL', 'P_ThighR', 'P_ShinR', 'P_FootR', 'P_ArmL_' + gname, 'P_ArmR_' + gname)
    cam_d = bpy.data.cameras.new('fpcam'); cam = bpy.data.objects.new('fpcam', cam_d); sc.collection.objects.link(cam); sc.camera = cam
    cam_d.sensor_fit = 'VERTICAL'; cam_d.angle = math.radians(float(os.environ.get('FP_FOV', '58.7'))); cam_d.clip_start = .08; cam_d.clip_end = 30
    sun_d = bpy.data.lights.new('fpsun', 'SUN'); sun_d.energy = 3.5; sun = bpy.data.objects.new('fpsun', sun_d); sc.collection.objects.link(sun)
    sun.rotation_euler = (math.radians(55), 0, math.radians(35))
    w = bpy.data.worlds.get('wr') or bpy.data.worlds.new('wr'); sc.world = w; w.use_nodes = True
    w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.6, 0.65, 1); w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
    sc.render.engine = 'BLENDER_EEVEE'; sc.render.resolution_x = 1280; sc.render.resolution_y = 720; sc.render.image_settings.file_format = 'PNG'
    OUTDIR = r'C:\Users\riyas\AppData\Local\Temp\opencode'
    EYE = Vector((0, -.085, 1.64))
    def look(loc, target):
        cam.location = loc; d = Vector(target) - Vector(loc); cam.rotation_euler = d.to_track_quat('-Z', 'Y').to_euler()
    TAG = os.environ.get('FP_TAG', 'fp')
    FAST = os.environ.get('FP_FAST', '0') == '1'
    for nm, pitch in (('fwd', 0.0), ('mid', -0.5), ('down', -0.9)):
        if FAST and nm != 'fwd': continue
        look(EYE, EYE + Vector((0, -math.cos(pitch), math.sin(pitch))) * 3)
        sc.render.filepath = os.path.join(OUTDIR, '%s_%s.png' % (TAG, nm)); bpy.ops.render.render(write_still=True); print('shot', nm)
    pieces['Head'].hide_render = False   # full character (head included) for the outside views
    for nm, loc, tgt in (('side', (2.6, -0.3, 1.45), (0, -0.15, 1.35)), ('front', (0.0, -2.8, 1.5), (0, 0, 1.35))):
        if FAST: continue
        look(loc, tgt); sc.render.filepath = os.path.join(OUTDIR, '%s_%s.png' % (TAG, nm)); bpy.ops.render.render(write_still=True); print('shot', nm)
    for o in pieces.values(): o.hide_render = False
    for o in imported: bpy.data.objects.remove(o, do_unlink=True)
    bpy.data.objects.remove(proxy, do_unlink=True)

# ---------------------------------------------------------------- hierarchy (before the 180 deg flip)
FLIP = Matrix.Rotation(math.pi, 4, 'Z')
# shoulder pivots are the posed shoulder joints (identical across guns because only the spine is posed)
SH = GUNINFO['carbine']['shoulders']
for k in ('ArmL', 'ArmR'): PIV[k] = Vector(SH[k[-1]])
fpv = {k: Vector((-p.x, -p.y, p.z)) for k, p in PIV.items()}
root = bpy.data.objects.new('P_Root', None); sc.collection.objects.link(root)
pivot = bpy.data.objects.new('P_Hips', None); sc.collection.objects.link(pivot)
pivot.parent = root; pivot.location = fpv['Hips']
def place(o, key, parent, parent_key):
    o.data.transform(FLIP); o.data.transform(Matrix.Translation(-fpv[key])); o.parent = parent; o.location = fpv[key] - fpv[parent_key]
for s in 'LR':
    place(pieces['Thigh' + s], 'Thigh' + s, pivot, 'Hips')
    place(pieces['Shin' + s], 'Shin' + s, pieces['Thigh' + s], 'Thigh' + s)
    place(pieces['Foot' + s], 'Foot' + s, pieces['Shin' + s], 'Shin' + s)
fpv['Pelvis'] = fpv['Hips']; place(pieces['Pelvis'], 'Pelvis', pivot, 'Hips')
fpv['Torso'] = fpv['Hips']; place(pieces['Torso'], 'Torso', pivot, 'Hips')
fpv['Neck'] = Vector((-NECK_W.x, -NECK_W.y, NECK_W.z))   # posed neck joint (the spine was leaned)
place(pieces['Head'], 'Neck', pieces['Torso'], 'Torso')
for gname in GUNS:
    for side in ('L', 'R'):
        k = 'Arm%s_%s' % (side, gname)
        place(pieces[k], 'Arm' + side, pieces['Torso'], 'Torso')
# mounts: identity orientation in body space (x right, y up, z back), at the gun origin relative
# to the Torso pivot (0, 0.95, 0.005).  Blender child-local = (dx, -dz, dy) of the glTF local.
for gname, g in GUNS.items():
    o = bpy.data.objects['P_Mount_' + gname]
    gx, gy, gz = g['origin']
    o.parent = pieces['Torso']; o.matrix_parent_inverse = Matrix.Identity(4)
    o.location = (gx, -(gz - .005), gy - .95)
bpy.context.view_layer.update()
for k, o in sorted(pieces.items()): print(k, 'world', tuple(round(v, 4) for v in o.matrix_world.translation))

# ---------------------------------------------------------------- export
OUT = r'E:\FPS\saintgits-fps\assets\swat_fp.glb'
for q in bpy.context.view_layer.objects: q.select_set(False)
sel = [root, pivot] + [pieces[k] for k in ('Pelvis', 'Torso', 'Head', 'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR')]
sel += [pieces[k] for k in pieces if k.startswith('Arm')]
sel += [bpy.data.objects['P_Mount_' + g] for g in GUNS]
for o in sel: o.select_set(True)
bpy.context.view_layer.objects.active = pivot
kw = dict(filepath=OUT, export_format='GLB', use_selection=True, use_active_scene=True, export_yup=True,
          export_apply=False, export_materials='EXPORT', export_cameras=False, export_lights=False,
          export_animations=False, export_extras=False)
bpy.ops.export_scene.gltf(**kw)
print('exported', OUT, os.path.getsize(OUT), 'bytes')
with open(r'E:\FPS\saintgits-fps\blender\fp_aim.json', 'w') as fh: json.dump(GUNINFO, fh, indent=1)
print('done')
