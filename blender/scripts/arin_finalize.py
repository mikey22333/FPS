# Finalize the ArinFull scene: collections, studio lights, cameras, save .blend and review renders
import bpy, os, math
from mathutils import Vector

sc = bpy.context.scene
assert sc.name == 'ArinFull', sc.name

OUT = r'E:\FPS\saintgits-fps\blender'
os.makedirs(os.path.join(OUT, 'renders'), exist_ok=True)

# ---- organize into collections
groups = {'head': 'Body', 'torso': 'Body', 'legs': 'Body', 'face': 'Face', 'hair': 'Hair', 'jacket': 'Jacket', 'arms': 'Arms', 'gear': 'Gear', 'shoes': 'Shoes'}
cols = {}
for g in ('Body', 'Face', 'Hair', 'Jacket', 'Arms', 'Gear', 'Shoes', 'Studio'):
    c = bpy.data.collections.get(g)
    if not c:
        c = bpy.data.collections.new(g); sc.collection.children.link(c)
    cols[g] = c
for k, objs in PARTS.items():
    c = cols[groups.get(k, 'Body')]
    for o in objs:
        if o.name in c.objects: continue
        if o.name in sc.collection.objects: sc.collection.objects.unlink(o)
        c.objects.link(o)
# anything left loose in the master collection goes to Body
for o in list(sc.collection.objects):
    if o.type == 'MESH':
        sc.collection.objects.unlink(o); cols['Body'].objects.link(o)

# ---- world
w = bpy.data.worlds.get('ArinWorld') or bpy.data.worlds.new('ArinWorld')
w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND')
bg.inputs['Color'].default_value = (0.030, 0.034, 0.044, 1.0)
bg.inputs['Strength'].default_value = 1.0
sc.world = w

def area(name, loc, target, energy, size, color=(1, 1, 1)):
    old = bpy.data.objects.get(name)
    if old: bpy.data.objects.remove(old, do_unlink=True)
    ld = bpy.data.lights.new(name, 'AREA'); ld.energy = energy; ld.size = size; ld.color = color
    o = bpy.data.objects.new(name, ld); cols['Studio'].objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o

area('KeyLight',  (2.4, -3.2, 3.0), (0, 0, 1.15), 700, 2.6, (1.0, 0.97, 0.93))
area('FillLight', (-3.0, -2.4, 1.5), (0, 0, 1.0), 220, 3.2, (0.82, 0.88, 1.0))
area('RimLight',  (-1.4, 3.0, 2.6), (0, 0, 1.2), 520, 2.2, (1.0, 0.92, 0.86))

# floor for renders (kept out of the model collections)
old = bpy.data.objects.get('StudioFloor')
if old: bpy.data.objects.remove(old, do_unlink=True)
fm = bpy.data.meshes.new('StudioFloor'); fm.from_pydata([(-6, -6, 0), (6, -6, 0), (6, 6, 0), (-6, 6, 0)], [], [(0, 1, 2, 3)]); fm.update()
fo = bpy.data.objects.new('StudioFloor', fm); cols['Studio'].objects.link(fo)
mat = bpy.data.materials.get('Arin_Floor') or bpy.data.materials.new('Arin_Floor')
mat.use_nodes = True
fb = next(n for n in mat.node_tree.nodes if n.type == 'BSDF_PRINCIPLED')
fb.inputs['Base Color'].default_value = (0.022, 0.024, 0.030, 1.0); fb.inputs['Roughness'].default_value = 0.75
fm.materials.append(mat)

def camera(name, loc, target, lens=70):
    old = bpy.data.objects.get(name)
    if old: bpy.data.objects.remove(old, do_unlink=True)
    cd = bpy.data.cameras.new(name); cd.lens = lens; cd.sensor_width = 36
    o = bpy.data.objects.new(name, cd); cols['Studio'].objects.link(o)
    o.location = loc
    o.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    return o

cams = {
    'front':    camera('CamFront',    (0.0, -5.2, 1.05), (0, 0, 0.92), 85),
    'threeq':   camera('CamThreeQ',   (2.7, -4.3, 1.30), (0, 0, 0.92), 85),
    'back':     camera('CamBack',     (-1.3, 5.0, 1.20), (0, 0, 0.92), 85),
    'side':     camera('CamSide',     (-5.2, -0.4, 1.05), (0, 0, 0.92), 85),
    'portrait': camera('CamPortrait', (0.42, -1.22, 1.70), (0.0, 0.0, 1.655), 85),
}
sc.camera = cams['threeq']

# ---- render settings
try:
    sc.render.engine = 'BLENDER_EEVEE'
except Exception as e:
    print('engine', e)
sc.render.resolution_x = 900; sc.render.resolution_y = 1200; sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = 'PNG'
sc.render.film_transparent = False
try:
    sc.eevee.taa_render_samples = 32
except Exception as e:
    print('eevee', e)
try:
    sc.view_settings.view_transform = 'AgX'
    sc.view_settings.look = 'AgX - Medium High Contrast'
except Exception as e:
    print('view', e)

# ---- save .blend
blend = os.path.join(OUT, 'arin.blend')
bpy.ops.wm.save_as_mainfile(filepath=blend)
print('saved', blend, os.path.getsize(blend))

# ---- renders
for name, cam in cams.items():
    sc.camera = cam
    sc.render.resolution_x = 900; sc.render.resolution_y = 900 if name == 'portrait' else 1200
    sc.render.filepath = os.path.join(OUT, 'renders', 'arin_%s.png' % name)
    bpy.ops.render.render(write_still=True)
    print('rendered', name, os.path.getsize(sc.render.filepath))
sc.camera = cams['threeq']
sc.render.resolution_x = 900; sc.render.resolution_y = 1200
bpy.ops.wm.save_as_mainfile(filepath=blend)
print('done')
