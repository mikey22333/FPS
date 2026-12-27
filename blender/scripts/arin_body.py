# Builds the rigged/parted full-body Arin GLB (scene ArinBody) from the ArinFull scene, then exports
# the first-person subset the game uses as assets/arin_body.glb: both legs and a rounded hip bridge
# under a bare hip pivot.  The scene itself keeps torso/head/arms attached so it reads as a complete
# character in Blender; only the leg subset is exported for the first-person camera.
# Blender (Z up, character faces -Y, left = +X)  ->  glTF (Y up, faces -Z, left = -X)
# Parts become a node hierarchy: Root > Hips > (HipBridge, Torso > Head, ArmL, ArmR, ThighL > ShinL > FootL, ThighR > ShinR > FootR)
import bpy, bmesh, math, os
from mathutils import Vector, Matrix

SRC = bpy.data.scenes['ArinFull']
bpy.context.window.scene = SRC

# ---------------------------------------------------------------- copy source meshes into a fresh export scene
sc = bpy.data.scenes.get('ArinBody')
if sc:
    for o in list(sc.objects): bpy.data.objects.remove(o, do_unlink=True)
else:
    sc = bpy.data.scenes.new('ArinBody')
bpy.context.window.scene = sc

cop = {}
colof = {}
for o in SRC.objects:
    if o.type != 'MESH': continue
    if any(c.name == 'Studio' for c in o.users_collection): continue
    c = o.copy(); c.data = o.data.copy(); sc.collection.objects.link(c); cop[o.name] = c
    colof[o.name] = o.users_collection[0].name

def sel(objs):
    for q in bpy.context.view_layer.objects: q.select_set(False)
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

def joinp(objs, name):
    objs = [o for o in objs if o is not None]
    sel(objs); bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name
    return o

def bbox_x(o):
    xs = [v.co.x for v in o.data.vertices]; return (min(xs) + max(xs)) * .5

# ---------------------------------------------------------------- leg split at the knee
CUT = 0.505
def split_leg(src):
    out = []
    for upper in (True, False):
        o = src.copy(); o.data = src.data.copy(); sc.collection.objects.link(o)
        bm = bmesh.new(); bm.from_mesh(o.data)
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=(0, 0, CUT), plane_no=(0, 0, 1), clear_outer=not upper, clear_inner=upper)
        edges = [e for e in bm.edges if e.is_boundary]
        if edges: bmesh.ops.holes_fill(bm, edges=edges, sides=0)
        for f in bm.faces: f.smooth = True
        bm.normal_update(); bm.to_mesh(o.data); bm.free(); o.data.update()
        out.append(o)
    return out  # (upper, lower)

PANTS = bpy.data.materials['Arin_Pants']
def knee_joint(name, x):
    # slightly smaller than the leg at the knee, fills the gap when the shin bends
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=16, v_segments=10, radius=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * .070 + x, v.co.y * .084 - .004, v.co.z * .070 + CUT))
    for f in bm.faces: f.smooth = True
    bm.to_mesh(me); bm.free(); me.materials.append(PANTS)
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o

# ---------------------------------------------------------------- assign every mesh to a part
parts = {k: [] for k in ['Hips', 'Torso', 'Head', 'ArmL', 'ArmR', 'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR']}
unassigned = []
legL_u, legL_l = split_leg(cop['Leg-1'])   # +X = character's left
legR_u, legR_l = split_leg(cop['Leg1'])    # -X = character's right
# the unsplit source legs are superseded by the split rig; drop them so they do not linger in the scene
bpy.data.objects.remove(cop['Leg-1'], do_unlink=True)
bpy.data.objects.remove(cop['Leg1'], do_unlink=True)
parts['ThighL'].append(legL_u); parts['ShinL'].append(legL_l); parts['ShinL'].append(knee_joint('KneeJointL', 0.108))
parts['ThighR'].append(legR_u); parts['ShinR'].append(legR_l); parts['ShinR'].append(knee_joint('KneeJointR', -0.108))

HEAD_EXTRA = {'Head', 'Ear', 'Ear.001'}
HIPS = {'Pelvis', 'Belt', 'Buckle', 'BuckleIn', 'BeltPouchBack', 'BeltPouchL', 'BeltPouchR', 'HangStrapR', 'HangStrapR2', 'HangTabL'}
TORSO = {'Tee', 'Neck', 'ChestMark', 'JacketShell', 'RedFrontL', 'RedFrontR', 'RedYoke', 'Zipper', 'ZipPull', 'BackMark0', 'BackMark1', 'BackMark2',
         'Hood', 'HoodBack', 'HoodBackRed', 'HoodDrape', 'HoodDrapeRed', 'HoodLining', 'Collar'}
THIGH_L = {'CargoFlapL', 'CargoPocketL', 'CargoSnapL', 'Knee-1', 'AnkleCuff-1'}
THIGH_R = {'ThighPouchR', 'ThighFlapR', 'ThighLabelR', 'ThighClipR', 'ThighStrapR', 'ThighStrapUpR', 'Knee1', 'AnkleCuff1'}

for name, o in cop.items():
    if name in ('Leg-1', 'Leg1'): continue
    col = colof[name]
    if col in ('Face', 'Hair') or name in HEAD_EXTRA: parts['Head'].append(o)
    elif col == 'Arms': parts['ArmL' if bbox_x(o) > 0 else 'ArmR'].append(o)
    elif col == 'Shoes': parts['FootL' if bbox_x(o) > 0 else 'FootR'].append(o)
    elif name in HIPS: parts['Hips'].append(o)
    elif name in TORSO: parts['Torso'].append(o)
    elif name in THIGH_L or name == 'Knee-1' or name == 'AnkleCuff-1':
        (parts['ShinL'] if name == 'AnkleCuff-1' else parts['ThighL']).append(o)
    elif name in THIGH_R or name == 'Knee1' or name == 'AnkleCuff1':
        (parts['ShinR'] if name == 'AnkleCuff1' else parts['ThighR']).append(o)
    else: unassigned.append((name, col))
if unassigned:
    print('UNASSIGNED:', unassigned); raise SystemExit('unassigned meshes')

joined = {k: joinp(v, 'P_' + k) for k, v in parts.items()}

# ---------------------------------------------------------------- first-person trims (world Z up)
# The full body keeps its waistband and hip pouches; the first-person legs drop the pelvis entirely
# (from eye height the rounded hips hide the legs when looking down) and cap the thigh tops and the
# right thigh rig strap at hip level so the leg tubes are closed where they leave the view.  The capped
# tops are then swallowed by the hip balls (hip_joint below) and the gap between the legs is closed by
# the P_HipBridge ellipsoid (see below), so the whole hip region stays static through the gait.
def trim(o, zcut, drop_mats=(), cap_top=False):
    bm = bmesh.new(); bm.from_mesh(o.data)
    mats = [s.material.name if s.material else None for s in o.material_slots]
    if drop_mats:
        idx = {i for i, m in enumerate(mats) if m in drop_mats}
        bmesh.ops.delete(bm, geom=[f for f in bm.faces if f.material_index in idx], context='FACES')
    geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
    bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=(0, 0, zcut), plane_no=(0, 0, 1), clear_outer=True, clear_inner=False)
    def fill(edges, mat=None):
        edges = [e for e in edges if e.is_boundary]
        if not edges: return
        res = bmesh.ops.holes_fill(bm, edges=edges, sides=0)
        for f in res['faces']:
            f.smooth = True
            if mat is not None: f.material_index = mat; continue
            for e in f.edges:
                for g in e.link_faces:
                    if g is not f and g not in res['faces']: f.material_index = g.material_index; break
                else: continue
                break
    fill(bm.edges)
    if cap_top:
        fill([e for e in bm.edges if e.is_boundary and all(v.co.z > .90 for v in e.verts)], mats.index('Arin_Pants'))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.normal_update(); bm.to_mesh(o.data); bm.free(); o.data.update()

trim(joined['ThighL'], 0.945, cap_top=True)
trim(joined['ThighR'], 0.945, cap_top=True)

# Hip balls: a sphere centred exactly on each thigh's swing pivot, joined into the thigh so it swings
# with it.  A sphere on the rotation axis is invariant under the swing, so it never moves: every thigh
# vertex above z 0.90 (the capped top, max dist 0.091 from the pivot) sits inside radius 0.105 and can
# never tilt out of the hip mass mid-stride -- before, the flat top at z 0.941 poked 1 cm above the
# bridge at the pivot columns and swung ~5 cm out of it at full stride, which read as a detached leg.
def hip_joint(name, x):
    me = bpy.data.meshes.new(name); bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=24, v_segments=16, radius=1.0)
    for v in bm.verts: v.co = Vector((v.co.x * .105 + x, v.co.y * .105 + .004, v.co.z * .105 + .90))
    for f in bm.faces: f.smooth = True
    bm.to_mesh(me); bm.free(); me.materials.append(PANTS)
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o); return o

# joined AFTER trim(): the trim plane (z 0.945) would otherwise slice the balls flat.
joined['ThighL'] = joinp([joined['ThighL'], hip_joint('HipJointL', 0.093)], 'P_ThighL')
joined['ThighR'] = joinp([joined['ThighR'], hip_joint('HipJointR', -0.093)], 'P_ThighR')

# ---------------------------------------------------------------- pivots (Blender world, before the 180 deg flip)
PIV = {
    'Hips': (0.0, 0.005, 0.95), 'Torso': (0.0, 0.005, 0.99), 'Head': (0.0, 0.005, 1.52),
    'ArmL': (0.208, 0.0, 1.41), 'ArmR': (-0.208, 0.0, 1.41),
    'ThighL': (0.093, 0.004, 0.90), 'ThighR': (-0.093, 0.004, 0.90),
    'ShinL': (0.108, -0.004, CUT), 'ShinR': (-0.108, -0.004, CUT),
    'FootL': (0.112, 0.010, 0.150), 'FootR': (-0.112, 0.010, 0.150),
}
PARENT = {'Hips': None, 'Torso': 'Hips', 'Head': 'Torso', 'ArmL': 'Torso', 'ArmR': 'Torso',
          'ThighL': 'Hips', 'ThighR': 'Hips', 'ShinL': 'ThighL', 'ShinR': 'ThighR', 'FootL': 'ShinL', 'FootR': 'ShinR'}

FLIP = Matrix.Rotation(math.pi, 4, 'Z')   # face +Y in Blender  ->  face -Z in glTF
root = bpy.data.objects.new('P_Root', None); sc.collection.objects.link(root)
for k, o in joined.items():
    pv = Vector(PIV[k])
    o.data.transform(FLIP)
    fpv = Vector((-pv.x, -pv.y, pv.z))     # pivot after the flip
    o.data.transform(Matrix.Translation(-fpv))
    o.location = (0, 0, 0)
    o.parent = root if PARENT[k] is None else joined[PARENT[k]]
    ppv = Vector((0, 0, 0)) if PARENT[k] is None else Vector((-PIV[PARENT[k]][0], -PIV[PARENT[k]][1], PIV[PARENT[k]][2]))
    o.location = fpv - ppv

# The hip pivot stays as a bare node so the game can swing both legs from the hips.  The torso hangs
# off it too, so it must be re-parented BEFORE the hips mesh is dropped (deleting the mesh would
# otherwise orphan the torso and drop the whole upper body to the floor).  The hips mesh itself is
# discarded; a rounded P_HipBridge ellipsoid in pants fabric joins the two capped thigh tops instead,
# so looking down the legs read as one connected body without a pelvis filling the view.
hips = joined['Hips']
hips.name = 'HipsMesh'                       # free the P_Hips name for the pivot node
pivot = bpy.data.objects.new('P_Hips', None); sc.collection.objects.link(pivot)
pivot.parent = root; pivot.location = hips.location.copy()
for k in ('ThighL', 'ThighR', 'Torso'):
    c = joined[k]; loc = c.location.copy(); c.parent = pivot; c.matrix_parent_inverse = Matrix.Identity(4); c.location = loc

bme = bmesh.new()
bmesh.ops.create_uvsphere(bme, u_segments=28, v_segments=18, radius=1.0)
for v in bme.verts: v.co = Vector((v.co.x * .170, v.co.y * .135, v.co.z * .145))
for f in bme.faces: f.smooth = True
bme_bridge = bpy.data.meshes.new('P_HipBridge'); bme.to_mesh(bme_bridge); bme.free()
bme_bridge.materials.append(PANTS)
bridge = bpy.data.objects.new('P_HipBridge', bme_bridge); sc.collection.objects.link(bridge)
bridge.parent = pivot; bridge.matrix_parent_inverse = Matrix.Identity(4)
bridge.location = (0, -0.001, -0.06)       # world centre (0, 0.004, 0.890): x +-0.17, y -0.131..0.139, z 0.745..1.035.
                                           # The dome must contain the hip balls (top z 1.005 at x +-0.093): at the pivot columns it
                                           # reaches z 0.769..1.011 and y -0.109..0.117, so the balls' 0.795..1.005 / -0.101..0.109 are
                                           # swallowed and the joint silhouette is static through the whole gait.  Only the outer flank
                                           # past x +-0.17 escapes the dome, and that sits where the thigh is anyway.  It also spans the
                                           # V-valley between the capped thigh tops (which reach y -0.104..0.097) so the legs read as
                                           # one mass instead of two blobs with a see-through slit at x 0.
joined['HipBridge'] = bridge
bpy.data.objects.remove(hips, do_unlink=True)

bpy.context.view_layer.update()
for k, o in joined.items():
    if k != 'Hips': print(k, 'polys', len(o.data.polygons), 'world', tuple(round(v, 3) for v in o.matrix_world.translation))

# ---------------------------------------------------------------- export
# The game's first-person body: both legs (pants, thigh rig, shoes) plus the hip bridge, all under
# the P_Hips pivot.  Head, arms, torso and pelvis are left out: the camera sits at the eyes, the view
# model supplies Arin's animated arms, and a full pelvis would fill the view from above and hide the
# legs.  (Torso/head/arms stay in the scene for editing, just not in the export.)
OUT = r'E:\FPS\saintgits-fps\assets\arin_body.glb'
FP = ['ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR']
sel([root, pivot, bridge] + [joined[k] for k in FP])
kw = dict(filepath=OUT, export_format='GLB', use_selection=True, use_active_scene=True, export_yup=True, export_apply=False, export_materials='EXPORT', export_cameras=False, export_lights=False, export_animations=False, export_extras=False)
bpy.ops.export_scene.gltf(**kw)
print('exported', OUT, os.path.getsize(OUT), 'bytes')
