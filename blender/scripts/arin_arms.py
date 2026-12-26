# First-person Arin arms for the viewmodel. Authored in game space directly:
#   Blender (X, Y, Z) == game (x right, y up, z toward the camera); forward is -Y in Blender.
# glTF export (Y-up) + loader fit.rotation.x = +90deg restores exactly these coordinates.
# Each hand is authored in anchor-local space (origin = the weapon's R / L anchor, like GN.hand).
import bpy, sys, math
exec(open(r'C:\Users\riyas\AppData\Local\Temp\opencode\arin\arin_lib.py', encoding='utf-8').read())

new_scene('ArinArms')
try:
    bpy.data.orphans_purge(do_recursive=True)
except Exception as e:
    print('purge', e)
for o in list(bpy.data.objects):
    if o.name.startswith('Arm') and o.users_scene == ():
        bpy.data.objects.remove(o, do_unlink=True)

SLEEVE  = M('ArinSleeve',  '#1b1c21', .90)
SLEEVE2 = M('ArinSleeveDk','#101116', .92)
RED     = M('ArinRed',     '#b01a25', .70)
RED2    = M('ArinAccent',  '#cf2430', .50)
GLOVE   = M('ArinGlove',   '#131419', .72)
GLOVEP  = M('ArinGlovePn', '#2b2e36', .50)
SKIN    = M('ArinSkin',    '#efbf9c', .62)
WHITE   = M('ArinWhite',   '#eef0f2', .50)
METAL   = M('ArinMetal',   '#b9c0ca', .32, .9)

def V(x, y, z): return Vector((x, y, z))

def limb(name, pts, radii, mat, n=10, subsurf=1, cap=0.55, up_hint=None):
    P = [Vector(p) for p in pts]; k = len(P)
    R = [(r, r) if isinstance(r, (int, float)) else (r[0], r[1]) for r in radii]
    d0 = (P[1] - P[0]).normalized(); d1 = (P[-1] - P[-2]).normalized()
    pts2 = [P[0] - d0 * max(R[0]) * cap] + P + [P[-1] + d1 * max(R[-1]) * cap]
    R2 = [(R[0][0] * (1 - cap * .7), R[0][1] * (1 - cap * .7))] + R + [(R[-1][0] * (1 - cap * .7), R[-1][1] * (1 - cap * .7))]
    return tube(name, pts2, R2, mat, n=n, cap=True, subsurf=subsurf, up_hint=up_hint)

def ring(name, W, d, c0, c1, r, mat, n=12):
    """proud band around the arm axis d between offsets c0..c1 from W"""
    return tube(name, [W + d * c0, W + d * (c0 + .0025), W + d * (c1 - .0025), W + d * c1], [r - .0032, r, r, r - .0032], mat, n=n, cap=False)

def finger(prefix, pts, radii, glove_len=0.24, n=8, subsurf=1, pad=None, pad_r=(.0085, .0095, .0105)):
    P = [Vector(p) for p in pts]; objs = []
    objs.append(limb(prefix + '_skin', P, radii, SKIN, n=n, subsurf=subsurf, cap=0.5))
    if glove_len > 0:
        L = sum((P[i + 1] - P[i]).length for i in range(len(P) - 1)); target = L * glove_len
        gp = [P[0]]; acc = 0.0
        for i in range(len(P) - 1):
            seg = P[i + 1] - P[i]; sl = seg.length
            if acc + sl >= target:
                gp.append(P[i] + seg * ((target - acc) / sl)); break
            gp.append(P[i + 1]); acc += sl
        rr = [radii[0] + .0024] * len(gp)
        rr[-1] = radii[0] + .0010
        objs.append(limb(prefix + '_glv', gp, rr, GLOVE, n=n, subsurf=subsurf, cap=0.3))
    if pad is not None:
        objs.append(ellipsoid(prefix + '_pad', pad, pad_r, RED2, seg=10, rings=6))
    return objs

# ------------------------------------------------------------------ forearm (shared)
def build_forearm(prefix, W, d, emissive=False, emblem=False):
    W = Vector(W); d = Vector(d).normalized(); objs = []
    # fingerless glove gauntlet over the wrist/heel of the hand, one red strap
    objs.append(limb(prefix + '_Gauntlet', [W - d * .020, W - d * .006, W + d * .012, W + d * .030, W + d * .046],
                     [.0300, .0340, .0362, .0362, .0340], GLOVE, n=12, subsurf=1, cap=0.45))
    # bare wrist strip
    objs.append(limb(prefix + '_Wrist', [W + d * .042, W + d * .054, W + d * .068], [.0296, .0302, .0304], SKIN, n=12, subsurf=1, cap=0.25))
    # black wrist wrap with a thin red edge
    objs.append(tube(prefix + '_Wrap', [W + d * .060, W + d * .064, W + d * .086, W + d * .090], [.0325, .0362, .0362, .0335], GLOVE, n=12, cap=False))
    objs.append(ring(prefix + '_WR', W, d, .062, .070, .0384, RED2))
    # jacket sleeve mouth with red lining lip
    objs.append(tube(prefix + '_Lip', [W + d * .086, W + d * .089, W + d * .096, W + d * .100], [.0378, .0440, .0452, .0424], RED, n=14, cap=False))
    # sleeve cloth: slightly baggy, soft fold bumps
    ss_ = [.094, .108, .126, .148, .170, .194, .220, .248, .278, .310, .344, .380, .418, .456]
    rr_ = [.0448, .0470, .0482, .0508, .0486, .0520, .0540, .0516, .0552, .0570, .0584, .0596, .0606, .0610]
    side = Vector((d.z, 0, -d.x)); side = side.normalized() if side.length > 1e-4 else Vector((1, 0, 0))
    ux = [Vector((0, 0, 0)) if i % 2 == 0 else side * .0022 for i in range(len(ss_))]
    pts = [W + d * s + u for s, u in zip(ss_, ux)]
    objs.append(tube(prefix + '_Sleeve', pts, rr_, SLEEVE, n=14, cap=True, subsurf=1))
    # white angular emblem on the outer/upper side of the left sleeve
    if emblem:
        hint = Vector((.35, .80, .10)); u = (hint - d * hint.dot(d)).normalized(); v = d.cross(u).normalized()
        def r_at(s):
            for i in range(len(ss_) - 1):
                if ss_[i] <= s <= ss_[i + 1]:
                    t = (s - ss_[i]) / (ss_[i + 1] - ss_[i]); return rr_[i] + (rr_[i + 1] - rr_[i]) * t
            return rr_[-1]
        def pt(a, b, off):
            s = a; ang = b / r_at(a); r = r_at(s) + off
            return W + d * s + (u * math.cos(ang) + v * math.sin(ang)) * r
        S0 = .146
        strokes = [ [(-.034, -.026), (.004, .000), (-.034, .026), (-.021, .026), (-.008, .000), (-.021, -.026)],
                    [(.014, -.022), (.029, -.022), (.029, .022), (.014, .022)] ]
        for k, poly in enumerate(strokes):
            m = len(poly); verts = [pt(S0 + a, b, .0036) for a, b in poly] + [pt(S0 + a, b, -.0030) for a, b in poly]
            faces = [tuple(range(m)), tuple(reversed(range(m, 2 * m)))]
            for i in range(m):
                j = (i + 1) % m; faces.append((i, j, m + j, m + i))
            objs.append(mesh_obj(prefix + '_Emblem%d' % k, verts, faces, WHITE, smooth=False, recalc=True))
    return objs

# ------------------------------------------------------------------ right hand: wraps a pistol grip (origin = R)
def build_grip_hand():
    P = 'R'; objs = []
    def reg(*os):
        for o in os: objs.append(o)
    # back of hand / palm heel: wrist -> knuckle row
    reg(limb(P + '_Palm', [V(.039, -.006, .115), V(.035, -.032, .105), V(.029, -.060, .093), V(.025, -.078, .087)],
             [(.0155, .0280), (.0195, .0350), (.0200, .0390), (.0170, .0360)], GLOVE, n=16, subsurf=1, cap=0.45, up_hint=(1, -.15, .25)))
    # charcoal panel on the back of the glove
    reg(limb(P + '_Panel', [V(.046, -.022, .108), V(.041, -.050, .096), V(.036, -.070, .089)],
             [(.0060, .0200), (.0070, .0270), (.0060, .0250)], GLOVEP, n=12, subsurf=1, cap=0.45, up_hint=(1, -.15, .25)))
    # thumb: gloved root + bare tip wrapping the left side of the grip
    reg(limb(P + '_ThumbGlv', [V(.032, -.008, .110), V(.020, -.014, .107), V(.006, -.020, .103), V(-.006, -.024, .098)], [.0150, .0148, .0138, .0122], GLOVE, n=10, subsurf=1, cap=0.4))
    reg(limb(P + '_ThumbSkin', [V(-.002, -.023, .100), V(-.014, -.026, .093), V(-.023, -.029, .083), V(-.027, -.030, .074)], [.0112, .0106, .0092, .0064], SKIN, n=10, subsurf=1, cap=0.5))
    # four fingers wrapping from the right across the front of the grip
    for i in range(4):
        y = -.044 - .0205 * i
        zc = .074 + (-.035 - y) * .272
        k = [1.0, 1.035, 1.0, .90][i]
        pts = [V(.025, y, zc - .003), V(.023, y - .002, zc - .026 * k), V(.007, y - .004, zc - .039 * k), V(-.011, y - .005, zc - .038 * k), V(-.022, y - .004, zc - .027 * k)]
        reg(*finger('%s_F%d' % (P, i), pts, [.0096, .0096, .0090, .0080, .0060], glove_len=0.27, pad=V(.0335, y - .001, zc + .004), pad_r=(.0080, .0092, .0102)))
    return objs

# ------------------------------------------------------------------ left support hand under a fore-end / pump / foregrip (origin = L)
def build_support_hand(kind):
    P = 'L_' + kind; objs = []
    hw = .026 if kind == 'fore' else .030     # half width of the held furniture
    reg = lambda *os: [objs.append(o) for o in os]
    # palm running from the wrist up under the fore-end
    reg(limb(P + '_Palm', [V(-.036, -.020, .050), V(-.024, -.022, .026), V(-.013, -.018, -.002), V(-.010, -.014, -.018)],
             [(.0165, .0270), (.0200, .0350), (.0210, .0390), (.0180, .0350)], GLOVE, n=16, subsurf=1, cap=0.45, up_hint=(0, -1, .15)))
    reg(limb(P + '_Panel', [V(-.040, -.026, .036), V(-.026, -.030, .012), V(-.015, -.026, -.010)],
             [(.0055, .0180), (.0065, .0250), (.0055, .0220)], GLOVEP, n=12, subsurf=1, cap=0.45, up_hint=(0, -1, .15)))
    # thumb along the left side, pointing forward
    reg(limb(P + '_ThumbGlv', [V(-.030, -.014, .040), V(-.037, -.006, .020), V(-.039, .003, .002)], [.0150, .0142, .0132], GLOVE, n=10, subsurf=1, cap=0.4))
    reg(limb(P + '_ThumbSkin', [V(-.038, .001, .006), V(-.036, .009, -.010), V(-.031, .014, -.024), V(-.025, .016, -.034)], [.0120, .0110, .0092, .0064], SKIN, n=10, subsurf=1, cap=0.5))
    # four fingers wrapping from under the palm up the right side
    for i in range(4):
        z = -.030 + .0195 * i
        k = [1.0, 1.03, 1.0, .90][i]
        pts = [V(-.012, -.022, z), V(.006, -.027, z), V(hw + .002, -.021, z), V(hw + .009, -.006, z), V(hw + .004 * k, .010, z - .001), V(hw - .004, .019, z - .002)]
        reg(*finger('%s_F%d' % (P, i), pts, [.0096, .0098, .0092, .0084, .0074, .0056], glove_len=0.22, pad=V(-.010, -.014, z), pad_r=(.0092, .0080, .0098)))
    return objs

# ------------------------------------------------------------------ left cup hand (pistol support / grenade throw)
def build_cup_hand():
    P = 'L_cup'; objs = []
    reg = lambda *os: [objs.append(o) for o in os]
    reg(limb(P + '_Palm', [V(-.040, -.028, .050), V(-.028, -.030, .026), V(-.012, -.028, .006), V(.000, -.026, -.012)],
             [(.0155, .0230), (.0175, .0310), (.0180, .0350), (.0160, .0310)], GLOVE, n=16, subsurf=1, cap=0.45, up_hint=(0, -1, .05)))
    reg(limb(P + '_Panel', [V(-.044, -.036, .040), V(-.030, -.040, .018), V(-.014, -.038, -.002)],
             [(.0055, .0160), (.0065, .0220), (.0055, .0200)], GLOVEP, n=12, subsurf=1, cap=0.45, up_hint=(0, -1, .05)))
    reg(limb(P + '_ThumbGlv', [V(-.028, -.026, .032), V(-.036, -.018, .012), V(-.036, -.010, -.006)], [.0148, .0140, .0130], GLOVE, n=10, subsurf=1, cap=0.4))
    reg(limb(P + '_ThumbSkin', [V(-.035, -.013, -.003), V(-.032, -.006, -.014), V(-.027, .000, -.023), V(-.021, .003, -.029)], [.0114, .0106, .0092, .0066], SKIN, n=10, subsurf=1, cap=0.5))
    for i in range(4):
        z = -.036 + .0165 * i
        k = [1.0, 1.03, 1.0, .90][i]
        pts = [V(.006, -.028, z), V(.024, -.030, z), V(.038, -.020, z), V(.041, -.004, z), V(.036, .008, z - .002), V(.026, .014 * k + .002, z - .003)]
        reg(*finger('%s_F%d' % (P, i), pts, [.0094, .0094, .0088, .0082, .0072, .0056], glove_len=0.24, pad=V(.008, -.020, z), pad_r=(.0090, .0080, .0098)))
    return objs

# ================================================================= BUILD + EXPORT
def finish(objs, name):
    for o in objs: apply_mods(o)
    o = join(objs, name)
    o.data.name = name
    return o

arms = {}
arms['ArmR'] = finish(build_grip_hand() + build_forearm('R', V(.039, -.006, .114), V(.28, -.45, .85)), 'ArmR')
arms['ArmL_fore'] = finish(build_support_hand('fore') + build_forearm('L_fore', V(-.032, -.020, .048), V(-.47, -.36, .81), emblem=True), 'ArmL_fore')
arms['ArmL_pump'] = finish(build_support_hand('pump') + build_forearm('L_pump', V(-.032, -.020, .048), V(-.42, -.42, .80), emblem=True), 'ArmL_pump')
arms['ArmL_cup'] = finish(build_cup_hand() + build_forearm('L_cup', V(-.038, -.028, .046), V(-.40, -.42, .81), emblem=True), 'ArmL_cup')

for k, o in arms.items():
    print(k, 'polys', len(o.data.polygons), 'verts', len(o.data.vertices), 'size', tuple(round(v, 3) for v in o.dimensions))

OUT = r'E:\FPS\saintgits-fps\assets\arin_arms.glb'
export_glb(list(arms.values()), OUT, apply=False)
print('glb bytes', __import__('os').path.getsize(OUT))

# ================================================================= PREVIEW (in-Blender viewmodel camera check)
sc = bpy.context.scene
sc.render.engine = 'BLENDER_EEVEE'
w = bpy.data.worlds.get('ArmsWorld') or bpy.data.worlds.new('ArmsWorld'); w.use_nodes = True
bg = next(n for n in w.node_tree.nodes if n.type == 'BACKGROUND'); bg.inputs['Color'].default_value = (.09, .10, .12, 1); bg.inputs['Strength'].default_value = .9
sc.world = w
ld = bpy.data.lights.new('PreviewSun', 'SUN'); ld.energy = 3.0
sun = bpy.data.objects.new('PreviewSun', ld); sc.collection.objects.link(sun); sun.rotation_euler = (.75, .2, .5)
cam_d = bpy.data.cameras.new('VMCam'); cam_d.sensor_fit = 'VERTICAL'; cam_d.sensor_height = 24; cam_d.lens = 12 / math.tan(math.radians(27)); cam_d.clip_start = .008
cam = bpy.data.objects.new('VMCam', cam_d); sc.collection.objects.link(cam); cam.location = (0, 0, 0); cam.rotation_euler = (0, 0, 0); sc.camera = cam
sc.render.resolution_x = 1842; sc.render.resolution_y = 900; sc.render.resolution_percentage = 100
sc.render.image_settings.file_format = 'PNG'
try:
    sc.view_settings.view_transform = 'AgX'
except Exception as e:
    print('vt', e)

PREV = r'C:\Users\riyas\AppData\Local\Temp\opencode\arin'
poses = {
    'carbine': ((.088, -.122, -.30), (.0, -.030, .062), (.0, -.052, -.262), 'ArmL_fore'),
    'shotgun': ((.090, -.118, -.33), (.0, -.030, .150), (.0, -.028, -.300), 'ArmL_pump'),
    'sniper':  ((.092, -.152, -.33), (.0, -.046, .108), (.0, -.040, -.245), 'ArmL_fore'),
    'pistol':  ((.055, -.090, -.40), (.0, -.036, .056), (-.012, -.052, .050), 'ArmL_cup'),
    'throw':   ((-.34, -.36, -.25), None, None, None),
}
# simple gun proxies so the wrap can be judged (removed before saving/exporting nothing: export already done)
proxies = []
def proxy(name, c, size, mat):
    o = box(name, c, size, mat); proxies.append(o); return o
pm = M('ArinProxy', '#23262b', .45, .3)
for key, (root, R, L, lname) in poses.items():
    if key == 'throw':
        continue
    if key == 'carbine':
        proxy('px', V(root[0], root[1] + .045, root[2] - .16), (.07, .075, .42), pm)
        proxy('px2', V(root[0], root[1] + .010, root[2] - .262), (.024, .070, .030), pm)
    if key == 'shotgun':
        proxy('px', V(root[0], root[1] + .030, root[2] - .22), (.07, .085, .50), pm)
    if key == 'sniper':
        proxy('px', V(root[0], root[1] + .010, root[2] - .12), (.075, .11, .46), pm)
    if key == 'pistol':
        proxy('px', V(root[0], root[1] + .005, root[2] + .02), (.038, .075, .16), pm)
    arms['ArmR'].location = V(*root) + V(*R)
    for k, o in arms.items():
        if k.startswith('ArmL'): o.location = (0, 0, 5)
    arms[lname].location = V(*root) + V(*L)
    sc.render.filepath = PREV + r'\arms_prev_%s.png' % key
    bpy.ops.render.render(write_still=True)
    print('rendered', key)
for o in proxies: bpy.data.objects.remove(o, do_unlink=True)
arms['ArmR'].location = (0, 0, 0)
for k, o in arms.items():
    if k.startswith('ArmL'): o.location = (0, 0, 0)
print('preview done')
