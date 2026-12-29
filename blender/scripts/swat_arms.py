# Builds assets/swat_arms.glb: first-person SWAT arms for the game's viewmodel
# (nodes ArmR, ArmL_fore, ArmL_pump, ArmL_cup).  The Mixamo 'SWAT GUY' rig has no usable animation,
# so each pose is set by hand: the wrist lands on the game's hand anchor (hand-local = weapon space),
# the elbow bends slightly outward, the fingers curl around the grip / handguard.  The skinned mesh
# is then baked in world space, the arm faces are split off by bone-weight dominance, the shoulder
# ring is capped, and the geometry is exported in hand-local space (Blender coords == hand-local:
# export_yup + loader fit.rotation.x=+90 round-trips exactly, same convention as arin_arms.py).
import bpy, bmesh, math, os
from mathutils import Vector, Matrix, Quaternion

SRC = bpy.data.scenes['SwatSrc']; bpy.context.window.scene = SRC
src = next(o for o in SRC.objects if o.type == 'MESH')
arm = next(o for o in SRC.objects if o.type == 'ARMATURE')
PB = 'mixamorig:'
FING = ('Index', 'Middle', 'Ring', 'Pinky')
PALM = .046          # wrist -> palm centre along the fingers (m)
BEND = math.radians(14)

# ---------------------------------------------------------------- targets (hand-local = weapon space)
def dirn(a, b):      # Rx(a) Ry(b) (0,0,1): the sleeve axis GN.hand uses for `arm(p, r)`
    return Vector((math.sin(b), -math.sin(a) * math.cos(b), math.cos(a) * math.cos(b)))

# palm = palm centre target (the centre of the GN.hand palm box), f = finger direction, n = palm normal
POSES = {
    'ArmR':      dict(side='R', palm=(.014, -.036, .030), rx=.50, ry=.20,
                      f=(-.25, -.15, -.95), n=(-.95, .10, -.25),
                      curl=(.85, 1.05, .80, .50), thumb=(.15, .30, .40, .40), bend=(-.6, .8, 0)),
    'ArmL_fore': dict(side='L', palm=(-.012, .002, .006), rx=.44, ry=-.50,
                      f=(.98, .05, -.15), n=(-.10, .98, .15),
                      curl=(.70, 1.00, .85, .55), thumb=(.15, .25, .35, .35), bend=(.6, .8, 0)),
    'ArmL_pump': dict(side='L', palm=(-.006, -.012, .004), rx=.42, ry=-.42,
                      f=(.98, .05, -.15), n=(-.10, .98, .15),
                      curl=(.65, .95, .85, .55), thumb=(.15, .25, .35, .35), bend=(.6, .8, 0)),
    'ArmR_pistol': dict(side='R', palm=(.022, -.082, .076), rx=.50, ry=.20,
                      f=(-.10, -.12, -.99), n=(-.96, .10, -.20),
                      curl=(1.00, 1.15, .95, .75), thumb=(1.00, 1.10, .95, .80), bend=(-.6, .8, 0)),
    'ArmL_cup':  dict(side='L', palm=(-.020, -.082, .072), rx=.50, ry=-.50,
                      f=(.50, -.08, -.86), n=(.92, .10, -.38),
                      curl=(.75, 1.10, 1.10, .95), thumb=(-.30, -.30, -.30, -.30), bend=(.6, .8, 0)),
}

# ---------------------------------------------------------------- rig accessors
# arm.matrix_world = Rx(+90) * 0.01: armature space is Y-up cm, world is Z-up m.  Everything below
# (directions, rotations, targets) is in WORLD space; set_bone converts back to armature space.
A = arm.matrix_world.to_3x3().normalized()          # Rx(+90)
Ainv = A.inverted()
SCALE = arm.matrix_world.to_scale().x               # .01
def bdir(name):
    b = arm.data.bones[PB + name]
    return (A @ (b.tail_local - b.head_local)).normalized()
def blen(name):
    b = arm.data.bones[PB + name]
    return (b.tail_local - b.head_local).length * SCALE
def rest_rot(name):
    return A @ arm.data.bones[PB + name].matrix_local.to_3x3()   # columns = bone axes in world

def basis(a, b):
    a = a.normalized(); b = (b - a * b.dot(a)).normalized(); c = a.cross(b)
    return Matrix((a, b, c)).transposed()

def rot2(a0, b0, a1, b1):
    return basis(a1, b1) @ basis(a0, b0).transposed()

def set_bone(name, head, Q):
    rot_w = Q @ rest_rot(name)                      # target bone axes in world
    M = (Ainv @ rot_w).to_4x4()                     # -> armature space
    M.translation = arm.matrix_world.inverted() @ head
    arm.pose.bones[PB + name].matrix = M
    bpy.context.view_layer.update()

def reset_pose():
    for pb in arm.pose.bones:
        pb.matrix_basis = Matrix.Identity(4)
    bpy.context.view_layer.update()

# ---------------------------------------------------------------- skin weights -> dominant bone per face
vgname = {g.index: g.name.replace('mixamorig:', '') for g in src.vertex_groups}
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
DOM = [fdom(f) for f in src.data.polygons]
KEEP = {k: {i for i, d in enumerate(DOM) if d in side_groups(cfg['side'])} for k, cfg in POSES.items()}
for k in POSES: print('piece', k, len(KEEP[k]), 'faces')

# ---------------------------------------------------------------- rigidify the arm skinning
# The arm is swung ~1 m from the T-pose to the viewmodel position.  A vertex on the shoulder ring
# that still carries torso weight (Spine2 / RightShoulder) would only travel part of the way and
# smear the arm into a spike toward the old shoulder.  Drop every non-arm influence from the
# vertices the arm pieces use and renormalise the arm-bone weights (the elbow / wrist blend stays).
ARMN = side_groups('R') | side_groups('L')
usev = set()
for k in POSES: 
    for fi in KEEP[k]: usev.update(src.data.polygons[fi].vertices)
fallback = {}
for k in POSES:
    for fi in KEEP[k]:
        for vi in src.data.polygons[fi].vertices: fallback.setdefault(vi, DOM[fi])
saved_w = {vi: [(g.group, g.weight) for g in src.data.vertices[vi].groups] for vi in usev}
def set_weights(vi, items):
    vgs = src.vertex_groups
    for g in list(src.data.vertices[vi].groups): vgs[g.group].remove([vi])
    for gi, w in items: vgs[gi].add([vi], w, 'REPLACE')
gname_to_idx = {g.name.replace('mixamorig:', ''): g.index for g in src.vertex_groups}
for vi in usev:
    keepw = [(g.group, g.weight) for g in src.data.vertices[vi].groups if vgname.get(g.group) in ARMN]
    tot = sum(w for _, w in keepw)
    if tot <= 1e-6:
        keepw = [(gname_to_idx[fallback[vi]], 1.0)]; tot = 1.0
    set_weights(vi, [(gi, w / tot) for gi, w in keepw])
print('rigidified', len(usev), 'verts')

# ---------------------------------------------------------------- export scene
sc = bpy.data.scenes.get('SwatArms')
if sc:
    for o in list(sc.objects): bpy.data.objects.remove(o, do_unlink=True)
else:
    sc = bpy.data.scenes.new('SwatArms')
bpy.context.window.scene = sc
# object names are blend-wide unique: free ArmR/ArmL_* (Arin arms + the ArmsRef import) or the
# exporter suffixes ours (ArmR.001) and the game's node-name match rejects the model.
for o in list(bpy.data.objects):
    base = o.name.split('.')[0]
    if base in POSES and not o.name.startswith('arin_'):
        o.name = 'arin_' + o.name

# ---------------------------------------------------------------- mesh builders
# UVs: the source mesh's UV layer must survive into the piece, or the exported arm has no
# TEXCOORD_0 and the textured Ch15 materials sample texel (0,0) at runtime — the hand then
# renders a flat wrong colour (swat_body/swat_full carry UVs; this file was the missing one).
UVL = src.data.uv_layers[0] if len(src.data.uv_layers) else None
print('uv layer', UVL.name if UVL else None)

def fill_all(bm, uvl):
    edges = [e for e in bm.edges if e.is_boundary]
    if not edges: return 0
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
    if uvl:                                  # caps take the boundary loop's own UVs (never (0,0))
        for f in new:
            for l in f.loops:
                for gf in l.vert.link_faces:
                    if gf in new: continue
                    for gl in gf.loops:
                        if gl.vert is l.vert:
                            l[uvl].uv = gl[uvl].uv; break
                    break
    return len(new)

def make_piece(name, verts, polys, mats, keepidx):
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
        if uvl:                              # per-corner UVs from the source polygon (pose keeps loop order)
            ls = src.data.polygons[fi].loop_start
            for j, lo in enumerate(f.loops): lo[uvl].uv = UVL.data[ls + j].uv
    loose = [v for v in bm.verts if not v.link_faces]
    if loose: bmesh.ops.delete(bm, geom=loose, context='VERTS')
    n = fill_all(bm, uvl)
    for f in bm.faces: f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me); bm.free()
    me.validate()
    for m in src.data.materials: me.materials.append(m)
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    print(name, len(me.polygons), 'faces,', n, 'caps')
    return o

def bake_pose():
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

# ---------------------------------------------------------------- build the four arms
pieces = {}
bpy.context.window.scene = SRC     # the armature lives in SwatSrc: it must be the active scene to evaluate
for name, cfg in POSES.items():
    reset_pose()
    pre = 'Right' if cfg['side'] == 'R' else 'Left'
    f0 = bdir(pre + 'Hand'); n0 = Vector((0, 0, -1))
    f = Vector(cfg['f']).normalized(); n = Vector(cfg['n'])
    d = dirn(cfg['rx'], cfg['ry']).normalized()
    palm = Vector(cfg['palm'])
    W = palm - PALM * f
    l1 = blen(pre + 'Arm'); l2 = blen(pre + 'ForeArm')
    E = W + l2 * d
    bend = Vector(cfg['bend']); bend = (bend - d * bend.dot(d)).normalized()
    axis = d.cross(bend).normalized()
    u1 = d.copy(); u1.rotate(Quaternion(axis, BEND))
    Spos = E + l1 * u1
    print(name, 'W', tuple(round(v, 3) for v in W), 'E', tuple(round(v, 3) for v in E),
          'S', tuple(round(v, 3) for v in Spos))
    set_bone(pre + 'Arm', Spos, rot2(bdir(pre + 'Arm'), n0, u1, n))
    set_bone(pre + 'ForeArm', E, rot2(bdir(pre + 'ForeArm'), n0, -d, n))
    set_bone(pre + 'Hand', W, rot2(f0, n0, f, n))
    curl_axis = f0.cross(n0).normalized()
    for fn in FING:
        for i in range(1, 5):
            nm = pre + 'Hand' + fn + str(i)
            pb = arm.pose.bones[PB + nm]
            pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = Quaternion(rest_rot(nm).transposed() @ curl_axis, cfg['curl'][i - 1])
    for i in range(1, 5):
        nm = pre + 'HandThumb' + str(i)
        pb = arm.pose.bones[PB + nm]
        pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion(rest_rot(nm).transposed() @ curl_axis, cfg['thumb'][i - 1])
    bpy.context.view_layer.update()
    verts, polys, mats = bake_pose()
    pieces[name] = make_piece(name, verts, polys, mats, KEEP[name])

reset_pose()
for vi, items in saved_w.items(): set_weights(vi, items)     # leave the source mesh as imported
bpy.context.window.scene = sc

# ---------------------------------------------------------------- preview renders
OUTDIR = r'C:\Users\riyas\AppData\Local\Temp\opencode'
CAMS = {'ArmR': (-.088, .152, .238), 'ArmL_fore': (-.088, .174, .562),
        'ArmL_pump': (-.090, .146, .630), 'ArmL_cup': (-.043, .142, .350)}
cam_d = bpy.data.cameras.new('vmcam'); cam = bpy.data.objects.new('vmcam', cam_d)
sc.collection.objects.link(cam)
cam_d.sensor_fit = 'VERTICAL'; cam_d.angle = math.radians(54)
cam_d.clip_start = 0.008; cam_d.clip_end = 6
sc.camera = cam
sun_d = bpy.data.lights.new('s', 'SUN'); sun_d.energy = 3
sun = bpy.data.objects.new('s', sun_d); sc.collection.objects.link(sun)
sun.rotation_euler = (math.radians(55), 0, math.radians(35))
w = bpy.data.worlds.get('wr') or bpy.data.worlds.new('wr'); sc.world = w
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (0.55, 0.6, 0.65, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 1.0
sc.render.resolution_x = 960; sc.render.resolution_y = 540
sc.render.image_settings.file_format = 'PNG'
if os.environ.get('SWAT_PREVIEW', '1') == '1':
    for name, loc in CAMS.items():
        cam.location = loc
        for k, o in pieces.items(): o.hide_render = (k != name)
        sc.render.filepath = os.path.join(OUTDIR, 'swat_' + name + '.png')
        bpy.ops.render.render(write_still=True)
        print('shot', name)
    for o in pieces.values(): o.hide_render = False

# ---------------------------------------------------------------- export
OUT = r'E:\FPS\saintgits-fps\assets\swat_arms.glb'
for q in bpy.context.view_layer.objects: q.select_set(False)
for o in pieces.values(): o.select_set(True)
bpy.context.view_layer.objects.active = pieces['ArmR']
kw = dict(filepath=OUT, export_format='GLB', use_selection=True, use_active_scene=True, export_yup=True,
          export_apply=False, export_materials='EXPORT', export_cameras=False, export_lights=False,
          export_animations=False, export_extras=False)
bpy.ops.export_scene.gltf(**kw)
print('exported', OUT, os.path.getsize(OUT), 'bytes')
bpy.ops.wm.save_mainfile()
print('blend saved')
