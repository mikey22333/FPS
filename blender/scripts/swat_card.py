# Renders the roster card assets/char_swat.jpg (360x540) from the SwatSrc import: arms lowered to a
# relaxed stance (Mixamo T-pose is not a portrait), key + fill light, dark studio backdrop.
import bpy, math, os
from mathutils import Vector, Matrix, Quaternion

SRC = bpy.data.scenes['SwatSrc']; bpy.context.window.scene = SRC
arm = next(o for o in SRC.objects if o.type == 'ARMATURE')
PB = 'mixamorig:'
A = arm.matrix_world.to_3x3().normalized(); Ainv = A.inverted()
def rest_rot(name): return A @ arm.data.bones[PB + name].matrix_local.to_3x3()
def head_w(name): return arm.matrix_world @ arm.data.bones[PB + name].head_local
def tail_w(name): return arm.matrix_world @ arm.data.bones[PB + name].tail_local
def set_world(name, head, Q):
    M = (Ainv @ (Q @ rest_rot(name))).to_4x4()
    M.translation = arm.matrix_world.inverted() @ head
    arm.pose.bones[PB + name].matrix = M
    bpy.context.view_layer.update()

if arm.animation_data: arm.animation_data_clear()   # the imported T-pose action would override the pose on render
for pb in arm.pose.bones: pb.matrix_basis = Matrix.Identity(4)
bpy.context.view_layer.update()

for pre, sgn in (('Right', -1), ('Left', 1)):
    Q_arm = Matrix.Rotation(math.radians(sgn * 74), 3, 'Y')
    Q_bend = Matrix.Rotation(math.radians(-16), 3, 'X')
    Q_fore = Q_bend @ Q_arm
    S = head_w(pre + 'Arm'); E0 = head_w(pre + 'ForeArm'); W0 = head_w(pre + 'Hand')
    E = S + Q_arm @ (E0 - S)
    W = E + Q_fore @ (W0 - E0)
    set_world(pre + 'Arm', S, Q_arm)
    set_world(pre + 'ForeArm', E, Q_fore)
    set_world(pre + 'Hand', W, Q_fore)
    # relaxed fingers: slight curl about the rest curl axis (f0 x n0)
    f0 = (tail_w(pre + 'Hand') - W0).normalized()
    curl_axis = f0.cross(Vector((0, 0, -1))).normalized()
    for fn in ('Index', 'Middle', 'Ring', 'Pinky'):
        for i, ang in enumerate((.35, .45, .35, .25), 1):
            nm = pre + 'Hand' + fn + str(i)
            pb = arm.pose.bones[PB + nm]; pb.rotation_mode = 'QUATERNION'
            pb.rotation_quaternion = Quaternion(rest_rot(nm).transposed() @ curl_axis, ang)
    for i, ang in enumerate((.05, .15, .2, .2), 1):
        nm = pre + 'HandThumb' + str(i)
        pb = arm.pose.bones[PB + nm]; pb.rotation_mode = 'QUATERNION'
        pb.rotation_quaternion = Quaternion(rest_rot(nm).transposed() @ curl_axis, ang)

# ---------------------------------------------------------------- studio
for nm in ('card_cam', 'card_key', 'card_fill', 'card_floor'):
    o = bpy.data.objects.get(nm)
    if o: bpy.data.objects.remove(o, do_unlink=True)
cd = bpy.data.cameras.new('card_cam'); cam = bpy.data.objects.new('card_cam', cd); SRC.collection.objects.link(cam)
cam.location = (0.85, -3.55, 1.05)
tgt = Vector((0, 0, .92))
cam.rotation_euler = (tgt - cam.location).to_track_quat('-Z', 'Y').to_euler()
cd.lens = 43; cd.sensor_fit = 'VERTICAL'; cd.sensor_height = 24
SRC.camera = cam

kd = bpy.data.lights.new('card_key', 'SUN'); kd.energy = 3.2; kd.angle = math.radians(12)
key = bpy.data.objects.new('card_key', kd); SRC.collection.objects.link(key)
key.rotation_euler = (math.radians(58), 0, math.radians(-38))
fd = bpy.data.lights.new('card_fill', 'SUN'); fd.energy = 1.0
fill = bpy.data.objects.new('card_fill', fd); SRC.collection.objects.link(fill)
fill.rotation_euler = (math.radians(70), 0, math.radians(120))

me = bpy.data.meshes.new('card_floor'); bm_verts = [(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)]
me.from_pydata(bm_verts, [], [(0, 1, 2, 3)])
floor = bpy.data.objects.new('card_floor', me); SRC.collection.objects.link(floor)
fm = bpy.data.materials.new('card_floor_mat'); fm.use_nodes = True
fb = next(n for n in fm.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
fb.inputs['Base Color'].default_value = (.10, .115, .14, 1); fb.inputs['Roughness'].default_value = .75
me.materials.append(fm)

w = bpy.data.worlds.get('card_w') or bpy.data.worlds.new('card_w'); SRC.world = w
w.use_nodes = True
w.node_tree.nodes['Background'].inputs[0].default_value = (.018, .022, .032, 1)
w.node_tree.nodes['Background'].inputs[1].default_value = 1.0

sc = SRC.render
sc.engine = 'BLENDER_EEVEE_NEXT' if 'BLENDER_EEVEE_NEXT' in [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else sc.engine
sc.resolution_x = 540; sc.resolution_y = 810; sc.resolution_percentage = 100
sc.image_settings.file_format = 'PNG'
sc.film_transparent = False
out = r'C:\Users\riyas\AppData\Local\Temp\opencode\char_swat.png'
sc.filepath = out
bpy.ops.render.render(write_still=True)
print('rendered', out, 'engine', sc.engine)
