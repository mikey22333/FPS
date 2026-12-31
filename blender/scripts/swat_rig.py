"""Export the original weighted SWAT body for procedural multiplayer animation.

Run from any directory with Blender 5.2 or newer::

    blender --background blender/arin.blend --python blender/scripts/swat_rig.py

The source scene and .blend file are left untouched. The generated GLB contains the
complete Mixamo skeleton, UVs, original materials, and embedded textures. The four
strongest weights are normalized for Three.js skinning. Bone names omit the source
``mixamorig:`` prefix.
"""
from pathlib import Path
import json
import math
import struct
import tempfile

import bpy
from mathutils import Matrix, Vector, Quaternion


ROOT = Path(__file__).resolve().parents[2]
SOURCE = ROOT / 'blender' / 'arin.blend'
OUTPUT = ROOT / 'assets' / 'swat_rig.glb'
PREFIX = 'mixamorig:'

if 'SwatSrc' not in bpy.data.scenes:
    bpy.ops.wm.open_mainfile(filepath=str(SOURCE), load_ui=False)
source_scene = bpy.data.scenes['SwatSrc']
bpy.context.window.scene = source_scene
bpy.context.view_layer.update()
source_mesh = next(o for o in source_scene.objects
                   if o.type == 'MESH' and o.name == 'Ch15')
source_armature = next(o for o in source_scene.objects if o.type == 'ARMATURE')
mesh_world = source_mesh.matrix_world.copy()
armature_world = source_armature.matrix_world.copy()
sole = min((mesh_world @ v.co).z for v in source_mesh.data.vertices)

# Retain the authored glove orientation and finger curl as rig metadata. The
# runtime can then solve each wrist position without guessing how the glove
# should rotate on the trigger grip or under the forend.
saved_pose = {p.name: p.matrix_basis.copy() for p in source_armature.pose.bones}
saved_pose_position = source_armature.data.pose_position
source_armature.data.pose_position = 'POSE'
for pose_bone in source_armature.pose.bones:
    pose_bone.matrix_basis = Matrix.Identity(4)
grip_source = json.loads((ROOT / 'blender' / 'rifle_pose.json').read_text())
for name, values in grip_source.items():
    source_armature.pose.bones[PREFIX + name].matrix_basis = (
        Matrix.Translation(Vector(values[:3])) @
        Quaternion((values[6], *values[3:6])).to_matrix().to_4x4())
bpy.context.view_layer.update()
runtime_axes = Matrix(((-1, 0, 0), (0, 0, 1), (0, 1, 0)))
forward = Vector((-.22, -.32, -.92)).normalized()
up = (Vector((0, 1, 0)) - forward * forward.y).normalized()
weapon_rotation = Matrix((forward.cross(up), up, -forward)).transposed()
weapon_origin = Vector((.08, 1.37, -.17))
grip_pose = {}
for side in ('Left', 'Right'):
    pb = source_armature.pose.bones[PREFIX + side + 'Hand']
    hand_rotation = runtime_axes @ armature_world.to_3x3().normalized() @ pb.matrix.to_3x3().normalized()
    q = (weapon_rotation.transposed() @ hand_rotation).to_quaternion()
    wrist = weapon_rotation.transposed() @ (runtime_axes @ (armature_world @ pb.head) - weapon_origin)
    grip_pose[side + 'Hand'] = {
        'gripQuaternion': [q.x, q.y, q.z, q.w],
        'wristWeaponPosition': list(wrist),
    }
for name, values in grip_source.items():
    if 'Hand' in name and name not in ('LeftHand', 'RightHand'):
        grip_pose[name] = {'gripQuaternionLocal': values[3:7]}
for pb in source_armature.pose.bones:
    pb.matrix_basis = saved_pose[pb.name]
source_armature.data.pose_position = saved_pose_position
bpy.context.view_layer.update()

# Work on fresh data so neither reset poses nor transforms alter the authoring scene.
scene = bpy.data.scenes.new('SwatRigExport')
bpy.context.window.scene = scene
rig = source_armature.copy()
rig.data = source_armature.data.copy()
rig.animation_data_clear()
rig.parent = None
rig.name = 'SwatRig'
scene.collection.objects.link(rig)
body = source_mesh.copy()
body.data = source_mesh.data.copy()
body.animation_data_clear()
body.parent = None
body.name = 'SwatBody'
scene.collection.objects.link(body)
for modifier in body.modifiers:
    if modifier.type == 'ARMATURE':
        modifier.object = rig
for pose_bone in rig.pose.bones:
    pose_bone.matrix_basis = Matrix.Identity(4)
    for constraint in list(pose_bone.constraints):
        pose_bone.constraints.remove(constraint)

# Source world space is Blender Z up, facing -Y. Rotate 180 degrees around Z
# before glTF's Y-up conversion. Runtime coordinates become (-x, z, y).
# Put the original boot sole on y=0 after conversion, with the same shift on
# the skeleton and the mesh so the skin bind pose stays exact.
conversion = Matrix.Translation((0, 0, -sole)) @ Matrix.Rotation(math.pi, 4, 'Z')
rig.data.transform(conversion @ armature_world)
body.data.transform(conversion @ mesh_world)
rig.matrix_world = Matrix.Identity(4)
rig['floorLift'] = -sole
rig['gripReferenceOrigin'] = [.08, 1.37 - sole, -.17]
reference_quaternion = weapon_rotation.to_quaternion()
rig['gripReferenceQuaternion'] = [reference_quaternion.x, reference_quaternion.y,
                                  reference_quaternion.z, reference_quaternion.w]
body.parent = rig
body.matrix_parent_inverse = Matrix.Identity(4)
body.matrix_world = Matrix.Identity(4)
rig.data.pose_position = 'POSE'
for pose_bone in rig.pose.bones:
    pose_bone.matrix_basis = Matrix.Identity(4)

for bone in rig.data.bones:
    if bone.name.startswith(PREFIX):
        bone.name = bone.name[len(PREFIX):]
    for key, value in grip_pose.get(bone.name, {}).items():
        bone[key] = value
for group in body.vertex_groups:
    if group.name.startswith(PREFIX):
        group.name = group.name[len(PREFIX):]

# The repository ships the diffuse maps beside its authoring scripts. Resolve
# by filename so an old absolute image path does not make this build machine-specific.
def embedded_texture(name):
    """A clean checkout can recover source maps from the existing rigid avatar."""
    asset = (ROOT / 'assets' / 'swat_full.glb').read_bytes()
    length = struct.unpack_from('<I', asset, 12)[0]
    document = json.loads(asset[20:20 + length])
    for image in document.get('images', []):
        if image.get('name') == name:
            view = document['bufferViews'][image['bufferView']]
            start = 28 + length + view.get('byteOffset', 0)
            return asset[start:start + view['byteLength']]
    raise FileNotFoundError(f'Cannot recover source texture {name}')


recovered_textures = None
for material in body.data.materials:
    if not material or material.node_tree is None:
        continue
    for node in material.node_tree.nodes:
        if node.type != 'TEX_IMAGE' or node.image is None:
            continue
        image = node.image
        if image.packed_file:
            continue
        candidate = ROOT / 'blender' / 'tmp_tex' / Path(image.filepath.replace(chr(92), '/')).name
        if candidate.is_file():
            image.filepath = str(candidate)
            image.reload()
        elif not Path(bpy.path.abspath(image.filepath)).is_file():
            texture = embedded_texture(candidate.stem)
            if recovered_textures is None:
                recovered_textures = tempfile.TemporaryDirectory(prefix='swat-rig-textures-')
            recovered = Path(recovered_textures.name) / candidate.name
            recovered.write_bytes(texture)
            image.filepath = str(recovered)
            image.reload()

body.hide_render = False
rig.hide_render = False
body.hide_viewport = False
rig.hide_viewport = False
for obj in scene.objects:
    obj.select_set(True)
bpy.context.view_layer.objects.active = rig
bpy.context.view_layer.update()
OUTPUT.parent.mkdir(parents=True, exist_ok=True)
bpy.ops.export_scene.gltf(
    filepath=str(OUTPUT), export_format='GLB', use_selection=True,
    use_active_scene=True, export_yup=True, export_apply=False,
    export_materials='EXPORT', export_cameras=False, export_lights=False,
    export_animations=False, export_skins=True, export_rest_position_armature=True,
    export_all_influences=False, export_influence_nb=4,
    export_def_bones=False, export_extras=True,
)
if recovered_textures is not None:
    recovered_textures.cleanup()

payload = OUTPUT.read_bytes()
json_length = struct.unpack_from('<I', payload, 12)[0]
document = json.loads(payload[20:20 + json_length])
assert len(document.get('skins', [])) == 1, 'Expected one complete skin'
assert len(document['skins'][0]['joints']) == len(rig.data.bones), 'Skeleton joint loss'
assert len(document.get('images', [])) == 2, 'Expected both embedded diffuse maps'
assert not document.get('animations'), 'The runtime owns every animation'
for primitive in document['meshes'][0]['primitives']:
    assert 'JOINTS_0' in primitive['attributes'] and 'WEIGHTS_0' in primitive['attributes']
    assert 'TEXCOORD_0' in primitive['attributes']

print('Exported', OUTPUT, len(payload), 'bytes')
print('Source vertices', len(body.data.vertices), 'faces', len(body.data.polygons),
      'bones', len(rig.data.bones), 'maximum influences',
      max(len(v.groups) for v in body.data.vertices), 'sole lift', -sole)
for name in ('Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head',
             'LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand',
             'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'):
    p = rig.data.bones[name].head_local
    print('REST', name, tuple(round(v, 7) for v in (p.x, p.z, -p.y)))
