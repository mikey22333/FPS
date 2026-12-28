# Builds assets/swat_body.glb: the first-person SWAT body on the game's 3-node leg rig, from the
# Mixamo 'SWAT GUY' import in scene SwatSrc (one skinned mesh, 65-bone armature).  The legs are
# split off the source by bone-weight dominance (LeftUpLeg / LeftLeg / LeftFoot+Toe per side), the
# thigh tops are cut at the hip line (the natural leg<->pelvis crease tops out at the hip pivot),
# the pelvis keeps its belt and pouches and the torso keeps the whole vest, shoulders and collar.
# The game puts the camera at the model's eyes (8.5 cm in front of the body axis, src/character.js),
# so looking down shows the player's own shoulders, collar, camo chest and plate carrier from above
# (the camera sits inside the neck: head and arms are not part of the body).  The open arm holes
# and neck collar of the armless torso are filled with dark cloth; the waist seam is hidden inside
# the pelvis.  When crouching/sliding the game slides the torso down with the eye so the collar
# stays the same distance below the camera.  Hip and knee balls close the leg joints, and the
# parts hang on P_Hips > (Pelvis, Torso, P_Thigh > P_Shin > P_Foot) exactly like arin_body.glb.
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
DARK = (.635, .790, .800, .838) # dark cloth patch of swat_d1 (UV), for the filled arm holes and collar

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

def fill_torso(bm):
    """Cap every open loop of the armless torso shell.  The arm holes (shoulders, |x| > 9 cm) and
    the neck opening (top of the collar, z > 1.50) become dark cloth fills so the player looking
    down from the eyes sees dark sleeve openings and a dark undershirt inside the collar instead
    of holes or stretched fabric; the other shell seams close with their neighbouring material."""
    edges = [e for e in bm.edges if e.is_boundary]
    adj = {}
    for e in edges:
        for v in e.verts: adj.setdefault(v, []).append(e)
    uvl = bm.loops.layers.uv.get('map1') or bm.loops.layers.uv.verify()
    d0, e0, d1, e1 = DARK
    seen = set(); new = set(); dark = set()
    for e in edges:                           # one loop at a time: triangle_fill gives up when handed several
        if e in seen: continue
        loop = []; st = [e]
        while st:
            x = st.pop()
            if x in seen: continue
            seen.add(x); loop.append(x)
            for v in x.verts:
                for e2 in adj.get(v, []):
                    if e2 not in seen: st.append(e2)
        vs = {v for x in loop for v in x.verts}
        cx = sum(v.co.x for v in vs) / len(vs); top = max(v.co.z for v in vs)
        hole = top > 1.45 and (abs(cx) > .09 or top > 1.50)
        if hole:
            before = set(bm.faces)
            bmesh.ops.triangle_fill(bm, edges=loop, use_beauty=True)
            for f in set(bm.faces) - before:
                f.smooth = True; f.material_index = 0
                for l in f.loops:
                    l[uvl].uv = (d0 + (l.vert.co.x + .20) / .40 * (d1 - d0), e0 + (l.vert.co.z - 1.20) / .36 * (e1 - e0))
            dark |= set(bm.faces) - before
        else:
            res = bmesh.ops.holes_fill(bm, edges=loop, sides=0)
            for f in res['faces']:
                f.smooth = True
                for x in f.edges:
                    for g in x.link_faces:
                        if g is not f and g not in res['faces']:
                            f.material_index = g.material_index; break
                    else: continue
                    break
            new |= set(res['faces'])
    return new | dark, dark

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
    if cut is not None:                       # drop the pouch top / anything above the hip line
        geom = bm.verts[:] + bm.edges[:] + bm.faces[:]
        bmesh.ops.bisect_plane(bm, geom=geom, dist=1e-5, plane_co=(0, 0, cut),
                               plane_no=(0, 0, 1), clear_outer=True, clear_inner=False)
    if name == 'P_Torso':
        new, dark = fill_torso(bm)
        print(name, 'filled', len(new), 'faces,', len(dark), 'dark cloth')
    else:
        new = fill_edges(bm, [e for e in bm.edges if e.is_boundary])
    if name == 'P_Pelvis':                    # waist cap: clean planar camo when seen from the side
        top = [f for f in new if f.is_valid and f.normal.z > .9]
        cap_camo(bm, top)
    for f in bm.faces: f.smooth = True
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    n = len(new)
    bm.to_mesh(me); bm.free()
    me.validate()          # drops degenerate source faces (the boots carry a few; glTF warns on them)
    for m in src.data.materials: me.materials.append(m)
    o = bpy.data.objects.new(name, me); sc.collection.objects.link(o)
    print(name, len(me.polygons), 'faces,', n, 'new faces')
    return o

pieces = {k: make_piece('P_' + k, keep[k], HIPZ if k.startswith('Thigh') else None)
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

# The real pelvis (pants seat, belt and pouches, all weighted to Hips) and the torso
# (jacket, plate carrier, shoulders) hang on the pivot: the thighs turn under them, and looking
# down from the eyes reads as one continuous body instead of a cut-off waist.
fpv['Pelvis'] = fpv['Hips']
place(pieces['Pelvis'], 'Pelvis', pivot, 'Hips')
fpv['Torso'] = fpv['Hips']
place(pieces['Torso'], 'Torso', pivot, 'Hips')

bpy.context.view_layer.update()
for k, o in sorted(pieces.items()): print(k, 'world', tuple(round(v, 4) for v in o.matrix_world.translation))

# ---------------------------------------------------------------- export
# The first-person body: both legs (fatigues, boots, pouches), the pelvis (pants seat, belt) and
# the whole torso (jacket, plate carrier front and back, MOLLE panels, shoulders and collar), all
# under the P_Hips pivot.  Head and arms stay out: the camera sits at the model's eyes (8.5 cm in
# front of the body axis, src/character.js) and the view model supplies the arms, so looking down
# shows the player's own shoulders, camo chest and plate carrier; the torso slides down with the
# eye in crouch and slide so the collar keeps its standing distance under the camera and never
# enters the forward view.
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
