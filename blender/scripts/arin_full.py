import bpy, sys, math
exec(open(r'C:\Users\riyas\AppData\Local\Temp\opencode\arin\arin_lib.py', encoding='utf-8').read())
from mathutils import geometry as mgeo

new_scene('ArinFull')

# ---------------------------------------------------------------- palette (anime: saturated, clean)
SKIN   = M('Skin',    '#efbf9c', .62)
SKIN_D = M('SkinShade', '#d69f80', .65)
HAIR   = M('Hair',    '#17181e', .34)
HAIR_H = M('HairHi',  '#282b36', .30)
JACKET = M('Jacket',  '#17181d', .80)
JACKD  = M('JacketDk','#0c0d11', .84)
RED    = M('Red',     '#b81c26', .72)
RED_D  = M('RedDk',   '#86131b', .76)
TEE    = M('Tee',     '#0e0f13', .9)
PANTS  = M('Pants',   '#191a20', .86)
PANTSD = M('PantsDk', '#0e0f13', .88)
BELT   = M('Belt',    '#0b0c10', .55)
GLOVE  = M('Glove',   '#131419', .66)
WHITE  = M('White',   '#eef0f2', .55)
METAL  = M('Metal',   '#b9c0ca', .28, .9)
EYEW   = M('EyeWhite','#f7f4ee', .35)
IRIS   = M('Iris',    '#c0842c', .3)
IRISD  = M('IrisDk',  '#3a2716', .3)
IRISL  = M('IrisHi',  '#f0bf58', .3)
EYEL   = M('EyeLine', '#2a1a10', .5)
PUPIL  = M('Pupil',   '#0a0807', .3)
LASH   = M('Lash',    '#08080b', .5)
BROW   = M('Brow',    '#121319', .6)
SHOEB  = M('ShoeBlk', '#16171c', .52)
SHOER  = M('ShoeRed', '#c9202b', .5)
SOLE   = M('Sole',    '#e9e7e0', .6)
OUTS   = M('Outsole', '#22232a', .8)

C = Vector((0, 1.648, 0))   # head centre
PARTS = {}

def reg(k, o):
    PARTS.setdefault(k, []).append(o); return o

def lin(a, b, n):
    return [a + (b - a) * i / (n - 1) for i in range(n)]

# ================================================================= HEAD
def build_head():
    rings_def = [
        (0.122, 0.010, 0.012, 0.012),
        (0.114, 0.040, 0.048, 0.010),
        (0.096, 0.064, 0.076, 0.008),
        (0.066, 0.078, 0.090, 0.004),
        (0.030, 0.083, 0.095, 0.001),
        (-0.008, 0.081, 0.096, 0.0),
        (-0.040, 0.074, 0.092, -0.002),
        (-0.070, 0.060, 0.082, -0.006),
        (-0.092, 0.042, 0.065, -0.012),
        (-0.107, 0.023, 0.040, -0.017),
        (-0.116, 0.008, 0.017, -0.020),
    ]
    rings = [ring_pts(C + Vector((0, dy, dz)), rx, rz, 26) for (dy, rx, rz, dz) in rings_def]
    reg('head', loft('Head', rings, SKIN, closed=True, subsurf=2))
    # ears
    for sx in (-1, 1):
        reg('head', ellipsoid('Ear', C + Vector((sx * 0.079, -0.010, 0.008)), (0.010, 0.028, 0.016), SKIN, seg=14, rings=8,
                              rot=Euler((0.12, 0, sx * 0.18))))
    # neck
    reg('head', tube('Neck', [(0, 1.485, 0.014), (0, 1.53, 0.008), (0, 1.58, 0.004)], [(0.050, 0.052), (0.045, 0.047), (0.043, 0.045)], SKIN, n=16, subsurf=1))

HEAD_OBJ = None

def face_z(x, y):
    hit, loc, nrm, idx = HEAD_OBJ.ray_cast(Vector((x, y, -1.0)), Vector((0, 0, 1)))
    if hit: return loc.z
    return -0.085

def surf_decal(name, pts2d, sx, ax, ay, mat, lift=0.004, thick=0.0012):
    """Closed thin plate conforming to the front of the head. pts2d in (u,v): u>0 = toward temple, v = up."""
    pts = [(float(a), float(b)) for (a, b) in pts2d]
    area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
    if area < 0: pts = pts[::-1]
    n = len(pts)
    poly = [Vector((p[0], p[1], 0.0)) for p in pts]
    tris = mgeo.tessellate_polygon([poly])
    key = {(round(p[0], 6), round(p[1], 6)): i for i, p in enumerate(pts)}
    def wz(u, v, liftv):
        x = sx * (ax + u); y = ay + v
        return Vector((x, y, face_z(x, y) - liftv))
    verts = [wz(u, v, lift) for (u, v) in pts] + [wz(u, v, lift + thick) for (u, v) in pts]
    faces = []
    for t in tris:
        ids = []
        for p in t:
            if isinstance(p, int): ids.append(p)
            else: ids.append(key[(round(float(p[0]), 6), round(float(p[1]), 6))])
        a, b, c = ids
        faces.append((a, b, c)); faces.append((n + c, n + b, n + a))
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    return mesh_obj(name, verts, faces, mat, smooth=False, recalc=True)

def circ(cx, cy, rx, ry, n=22):
    return [(cx + rx * math.cos(TAU * i / n), cy + ry * math.sin(TAU * i / n)) for i in range(n)]

def build_face():
    global HEAD_OBJ
    HEAD_OBJ = PARTS['head'][0]
    bpy.context.view_layer.update()
    EX, EY = 0.0335, 1.6315
    for sx in (-1, 1):
        scl = [(-0.0195,-0.0018),(-0.0150,0.0036),(-0.0075,0.0086),(0.0020,0.0110),(0.0125,0.0104),(0.0215,0.0072),(0.0290,0.0048),
               (0.0238,-0.0022),(0.0150,-0.0072),(0.0040,-0.0092),(-0.0066,-0.0080),(-0.0152,-0.0050)]
        reg('face', surf_decal('Sclera%d' % sx, scl, sx, EX, EY, EYEW, lift=0.0030, thick=0.0012))
        reg('face', surf_decal('IrisOut%d' % sx, circ(0.0016, 0.0006, 0.0092, 0.0098, 26), sx, EX, EY, IRISD, lift=0.0037, thick=0.0010))
        reg('face', surf_decal('IrisMid%d' % sx, circ(0.0016, 0.0000, 0.0076, 0.0082, 24), sx, EX, EY, IRIS, lift=0.0043, thick=0.0010))
        reg('face', surf_decal('IrisLow%d' % sx, circ(0.0016, -0.0040, 0.0054, 0.0034, 20), sx, EX, EY, IRISL, lift=0.0049, thick=0.0010))
        reg('face', surf_decal('Pupil%d' % sx, circ(0.0016, 0.0006, 0.0034, 0.0050, 20), sx, EX, EY, PUPIL, lift=0.0054, thick=0.0010))
        reg('face', surf_decal('Glint1%d' % sx, circ(-0.0024, 0.0044, 0.0024, 0.0028, 14), sx, EX, EY, EYEW, lift=0.0060, thick=0.0008))
        reg('face', surf_decal('Glint2%d' % sx, circ(0.0056, -0.0036, 0.0012, 0.0013, 10), sx, EX, EY, EYEW, lift=0.0060, thick=0.0008))
        up = [(-0.0212,-0.0026),(-0.0178,0.0040),(-0.0104,0.0096),(0.0006,0.0132),(0.0112,0.0128),(0.0218,0.0100),(0.0318,0.0064),(0.0382,0.0050),
              (0.0328,0.0014),(0.0268,0.0044),(0.0202,0.0076),(0.0114,0.0102),(0.0020,0.0108),(-0.0074,0.0080),(-0.0144,0.0032),(-0.0182,-0.0018)]
        reg('face', surf_decal('LashUp%d' % sx, up, sx, EX, EY, LASH, lift=0.0062, thick=0.0014))
        lo = [(0.0090,-0.0098),(0.0166,-0.0082),(0.0244,-0.0040),(0.0300,0.0040),(0.0286,0.0042),(0.0232,-0.0032),(0.0158,-0.0072),(0.0090,-0.0088)]
        reg('face', surf_decal('LashLo%d' % sx, lo, sx, EX, EY, EYEL, lift=0.0058, thick=0.0012))
        br = [(-0.0226,0.0184),(-0.0100,0.0226),(0.0060,0.0258),(0.0225,0.0274),(0.0350,0.0266),(0.0398,0.0232),(0.0240,0.0234),(0.0080,0.0218),(-0.0080,0.0194),(-0.0206,0.0152)]
        reg('face', surf_decal('Brow%d' % sx, br, sx, EX, EY, BROW, lift=0.0066, thick=0.0016))
    # nose: small wedge on the face centre
    zf = face_z(0.0, 1.605)
    v = [Vector((-0.008, 1.609, zf + 0.002)), Vector((0.008, 1.609, zf + 0.002)), Vector((0.000, 1.596, zf + 0.002)), Vector((0.0015, 1.601, zf - 0.012))]
    f = [(0, 1, 3), (1, 2, 3), (2, 0, 3), (0, 2, 1)]
    reg('face', mesh_obj('Nose', v, f, SKIN, smooth=True))
    zm = face_z(0.006, 1.598)
    reg('face', tube('NoseShade', [(0.0005, 1.599, zm - 0.0022), (0.005, 1.5975, zm - 0.0016), (0.010, 1.5995, zm + 0.0006)], [(0.0008, 0.0012)] * 3, SKIN_D, n=6))
    # mouth: subtle confident smirk
    z0 = face_z(0.0, 1.580); z1 = face_z(0.02, 1.583)
    mp = [Vector((-0.016, 1.5802, z0 - 0.0016)), Vector((-0.007, 1.5784, z0 - 0.0026)), Vector((0.003, 1.5786, z0 - 0.0028)), Vector((0.013, 1.5806, z1 - 0.0026)), Vector((0.021, 1.5842, z1 - 0.0012))]
    reg('face', tube('Mouth', mp, [(0.0006, 0.0014), (0.0015, 0.0019), (0.0017, 0.0021), (0.0015, 0.0019), (0.0006, 0.0012)], M('MouthLine', '#5a3230', .6), n=8))
    reg('face', tube('Lip', [Vector((-0.004, 1.5732, z0 - 0.0010)), Vector((0.004, 1.5730, z0 - 0.0010)), Vector((0.011, 1.5742, z0 - 0.0004))], [(0.0007, 0.0007), (0.0011, 0.0011), (0.0005, 0.0005)], SKIN_D, n=6))

# ================================================================= HAIR
def hl(name, p0, p1, p2, w0, hint, thick=0.50, w1=0.0, mat=None, steps=8, subsurf=1):
    return lock(name, Vector(p0), Vector(p1), Vector(p2), w0, w1, mat or HAIR, thick=thick, up=Vector(hint), steps=steps, subsurf=subsurf)

def build_hair():
    # base volume (hidden inside the head where it would cover the face)
    reg('hair', ellipsoid('HairCap', C + Vector((0, 0.040, 0.014)), (0.099, 0.102, 0.106), HAIR, seg=24, rings=14))
    reg('hair', ellipsoid('HairBack', C + Vector((0, 0.012, 0.040)), (0.094, 0.098, 0.096), HAIR, seg=22, rings=12))
    # ---- crown / silhouette tufts (world coords: Y up from 1.648 head centre, Z back positive, face at -Z)
    spikes = [
        # base, ctrl, tip, width, hint
        ((-0.042, 1.735, -0.034), (-0.086, 1.786, -0.028), (-0.124, 1.778, 0.010), 0.031, (-0.5, 0.4, -0.6)),
        ((0.030, 1.742, -0.032), (0.060, 1.796, -0.014), (0.098, 1.790, 0.028), 0.031, (0.5, 0.4, -0.5)),
        ((0.002, 1.752, 0.000), (0.016, 1.812, 0.030), (0.036, 1.810, 0.086), 0.033, (0.1, 0.6, 0.7)),
        ((-0.050, 1.730, 0.040), (-0.090, 1.788, 0.080), (-0.110, 1.768, 0.126), 0.032, (-0.4, 0.3, 0.8)),
        ((0.050, 1.728, 0.040), (0.095, 1.784, 0.076), (0.122, 1.758, 0.118), 0.032, (0.5, 0.3, 0.8)),
        ((-0.082, 1.700, -0.010), (-0.128, 1.704, -0.006), (-0.152, 1.668, 0.024), 0.028, (-0.8, 0.3, 0.0)),
        ((0.082, 1.700, -0.010), (0.128, 1.704, -0.006), (0.150, 1.665, 0.024), 0.028, (0.8, 0.3, 0.0)),
        ((-0.090, 1.660, 0.015), (-0.136, 1.640, 0.026), (-0.136, 1.602, 0.042), 0.026, (-0.9, 0.1, 0.3)),
        ((0.090, 1.660, 0.015), (0.136, 1.640, 0.026), (0.134, 1.600, 0.042), 0.026, (0.9, 0.1, 0.3)),
        ((0.000, 1.726, 0.080), (0.004, 1.788, 0.112), (0.014, 1.766, 0.154), 0.034, (0.0, 0.3, 0.9)),
        ((-0.022, 1.745, -0.046), (-0.048, 1.796, -0.038), (-0.074, 1.800, 0.010), 0.026, (-0.3, 0.7, -0.3)),
        ((0.022, 1.745, -0.046), (0.050, 1.798, -0.038), (0.066, 1.806, 0.020), 0.026, (0.3, 0.7, -0.3)),
        ((-0.070, 1.716, 0.022), (-0.110, 1.736, 0.046), (-0.132, 1.720, 0.086), 0.028, (-0.5, 0.4, 0.7)),
        ((0.070, 1.716, 0.022), (0.110, 1.736, 0.046), (0.132, 1.718, 0.086), 0.028, (0.5, 0.4, 0.7)),
        ((-0.016, 1.752, 0.030), (-0.030, 1.806, 0.070), (-0.052, 1.796, 0.110), 0.028, (-0.3, 0.5, 0.8)),
        ((0.022, 1.752, 0.036), (0.044, 1.802, 0.072), (0.066, 1.790, 0.112), 0.028, (0.3, 0.5, 0.8)),
        ((-0.068, 1.722, -0.024), (-0.108, 1.746, -0.020), (-0.136, 1.728, 0.012), 0.025, (-0.6, 0.5, -0.2)),
        ((0.068, 1.722, -0.024), (0.106, 1.748, -0.020), (0.134, 1.732, 0.014), 0.025, (0.6, 0.5, -0.2)),
    ]
    for i, (b, c1, t, w, h) in enumerate(spikes):
        reg('hair', hl('Crown%d' % i, b, c1, t, w, h, thick=0.56, steps=7))
    # ---- nape tufts at the back of the neck
    for i, x in enumerate((-0.072, -0.040, -0.008, 0.026, 0.056, 0.078)):
        reg('hair', hl('Nape%d' % i, (x, 1.668, 0.072), (x * 1.26, 1.630, 0.100 - abs(x) * 0.10), (x * 1.10, 1.578, 0.070), 0.029, (x * 2.0, -0.2, 0.9), thick=0.56, steps=7))
    # ---- bangs: layered fringe hugging the forehead, tips end around brow / eye-top level
    bangs = [
        # base, ctrl, tip, width
        ((-0.004, 1.744, -0.070), (-0.012, 1.706, -0.108), (-0.008, 1.646, -0.112), 0.020),
        ((-0.022, 1.744, -0.066), (-0.038, 1.702, -0.102), (-0.052, 1.651, -0.100), 0.021),
        ((0.020, 1.744, -0.066), (0.026, 1.702, -0.103), (0.019, 1.646, -0.108), 0.020),
        ((-0.048, 1.736, -0.055), (-0.070, 1.696, -0.092), (-0.080, 1.650, -0.086), 0.021),
        ((0.048, 1.736, -0.055), (0.068, 1.696, -0.092), (0.078, 1.654, -0.086), 0.021),
        ((-0.070, 1.720, -0.040), (-0.092, 1.682, -0.074), (-0.094, 1.626, -0.066), 0.019),
        ((0.070, 1.720, -0.040), (0.092, 1.682, -0.074), (0.092, 1.630, -0.066), 0.019),
        # second, shorter layer on top for depth
        ((-0.030, 1.750, -0.072), (-0.050, 1.728, -0.106), (-0.063, 1.686, -0.108), 0.020),
        ((0.010, 1.752, -0.074), (0.018, 1.730, -0.108), (0.006, 1.684, -0.112), 0.019),
        ((0.040, 1.746, -0.068), (0.056, 1.722, -0.104), (0.054, 1.678, -0.106), 0.019),
        ((-0.058, 1.738, -0.058), (-0.080, 1.714, -0.092), (-0.092, 1.680, -0.086), 0.018),
        ((0.062, 1.734, -0.054), (0.084, 1.706, -0.088), (0.088, 1.672, -0.086), 0.018),
        ((0.030, 1.750, -0.066), (0.058, 1.724, -0.100), (0.038, 1.698, -0.110), 0.019),
        ((-0.062, 1.742, -0.052), (-0.082, 1.714, -0.086), (-0.072, 1.688, -0.097), 0.018),
        ((0.000, 1.750, -0.070), (-0.022, 1.728, -0.104), (-0.036, 1.700, -0.108), 0.017),
        ((0.038, 1.748, -0.062), (0.048, 1.726, -0.098), (0.066, 1.696, -0.094), 0.017),
    ]
    for i, (b, c1, t, w) in enumerate(bangs):
        reg('hair', hl('Bang%d' % i, b, c1, t, w, (0, 0, -1), thick=0.40, steps=8))
    # ---- layered locks over the back and crown so the cap reads as hair, not a helmet
    for i, x in enumerate((-0.062, -0.032, 0.000, 0.030, 0.060)):
        reg('hair', hl('BackLock%d' % i, (x * 0.55, 1.748, 0.056), (x * 1.08, 1.702, 0.112), (x * 1.16, 1.632, 0.100), 0.030, (x * 1.5, 0.25, 0.95), thick=0.36, steps=8))
        reg('hair', hl('TopLock%d' % i, (x * 0.80, 1.756, 0.012), (x * 1.15, 1.748, 0.072), (x * 1.28, 1.688, 0.104), 0.029, (x * 0.6, 0.75, 0.65), thick=0.38, steps=8))
    for sx in (-1, 1):
        reg('hair', hl('BackSide%d' % sx, (sx * 0.070, 1.735, 0.036), (sx * 0.103, 1.692, 0.070), (sx * 0.094, 1.634, 0.072), 0.028, (sx * 0.7, 0.3, 0.65), thick=0.40, steps=8))
    # ---- side locks framing the face, in front of the ears
    for sx in (-1, 1):
        reg('hair', hl('SideA%d' % sx, (sx * 0.076, 1.714, -0.030), (sx * 0.100, 1.670, -0.050), (sx * 0.088, 1.604, -0.046), 0.019, (sx * 0.9, 0, -0.3), thick=0.50, steps=8))
        reg('hair', hl('SideB%d' % sx, (sx * 0.082, 1.700, -0.006), (sx * 0.104, 1.650, -0.018), (sx * 0.094, 1.594, -0.010), 0.017, (sx * 0.9, 0, -0.2), thick=0.52, steps=8))
        reg('hair', hl('SideC%d' % sx, (sx * 0.086, 1.690, 0.020), (sx * 0.108, 1.648, 0.020), (sx * 0.100, 1.598, 0.034), 0.018, (sx * 0.9, 0, 0.2), thick=0.55, steps=8))
        reg('hair', hl('Temple%d' % sx, (sx * 0.062, 1.724, -0.048), (sx * 0.086, 1.692, -0.070), (sx * 0.090, 1.652, -0.070), 0.018, (sx * 0.7, 0, -0.6), thick=0.46, steps=8))

# ================================================================= TORSO / TEE / JACKET
JP = [   # (y, rx, rz, cz, opening half angle)
    (0.950, .198, .138, 0.004, 0.60),
    (1.000, .190, .131, 0.003, 0.57),
    (1.080, .177, .123, 0.002, 0.53),
    (1.180, .186, .124, 0.000, 0.48),
    (1.280, .208, .132, 0.000, 0.46),
    (1.370, .224, .138, 0.002, 0.46),
    (1.440, .226, .130, 0.006, 0.50),
    (1.485, .196, .112, 0.010, 0.58),
    (1.512, .112, .092, 0.010, 0.70),
]
def jprof(y):
    y = max(JP[0][0], min(JP[-1][0], y))
    for i in range(len(JP) - 1):
        a, b = JP[i], JP[i + 1]
        if a[0] <= y <= b[0]:
            t = (y - a[0]) / (b[0] - a[0])
            return tuple(a[k] + (b[k] - a[k]) * t for k in range(1, 5))
    return JP[-1][1:]

def jacket_pt(y, a, ex=0.0):
    rx, rz, cz, op = jprof(y)
    return Vector(((rx + ex) * math.sin(a), y, cz + (rz + ex) * math.cos(a)))

def jacket_arc(y, ex=0.0, n=28, m=0.0, a0=None, a1=None):
    rx, rz, cz, op = jprof(y)
    if a0 is None: a0 = math.pi + op - m
    return [jacket_pt(y, a, ex) for a in lin(a0, a1 if a1 is not None else (math.pi - op + TAU + m), n)]

def build_torso():
    # inner tee
    tee_def = [
        (0.990, .148, .098, 0.004), (1.060, .139, .092, 0.002), (1.160, .150, .098, 0.0),
        (1.270, .170, .106, 0.0), (1.360, .182, .108, 0.002), (1.430, .178, .100, 0.004),
        (1.475, .140, .084, 0.006), (1.506, .068, .064, 0.006),
    ]
    reg('torso', loft('Tee', [ring_pts((0, y, cz), rx, rz, 22) for (y, rx, rz, cz) in tee_def], TEE, closed=True, subsurf=2))
    # white chest emblem on the tee (his left of chest = -X)
    emblem = [(-0.019, 0.014), (-0.003, 0.006), (0.006, 0.008), (0.014, 0.004), (0.020, 0.014), (0.008, 0.000), (0.002, -0.016), (-0.002, 0.000), (-0.010, 0.006)]
    sf = lambda x, y: -0.104 * math.sqrt(max(0.05, 1 - (x / 0.190) ** 2)) + 0.001
    reg('torso', conform_prism('ChestMark', [(-0.060 + x, 1.378 + y) for (x, y) in emblem], sf, 0.004, WHITE))

    # jacket shell: open front, red inner lining + red rim (material offset)
    ys = [0.950, 1.000, 1.080, 1.180, 1.280, 1.370, 1.440, 1.485, 1.512]
    arc_rings = [jacket_arc(y, 0.0, 30) for y in ys]
    reg('jacket', loft('JacketShell', arc_rings, [JACKET, RED], closed=False, cap_start=False, cap_end=False, subsurf=2, solidify=0.008, mat_offset=1, order='sub_first', center=Vector((0, 1.22, 0.0))))

    # red shoulder/chest panels
    def panel(name, ys_p, a0f, a1f, mat, n=8, m=10, ex=0.005, solid=0.006, sub=1):
        rings = []
        for y in lin(ys_p[0], ys_p[1], n):
            rx, rz, cz, op = jprof(y)
            a0 = a0f(op); a1 = a1f(op)
            rings.append([jacket_pt(y, a, ex) for a in lin(a0, a1, m)])
        return reg('jacket', loft(name, rings, mat, closed=False, cap_start=False, cap_end=False, subsurf=sub, solidify=solid, mat_offset=0, order='sub_first', center=Vector((0, 1.25, 0.0))))
    # his left front panel (larger, runs from collar to mid chest)
    panel('RedFrontL', (1.315, 1.500), lambda op: math.pi + op - 0.02, lambda op: math.pi + op + 0.60, RED)
    # his right front panel (narrower)
    panel('RedFrontR', (1.340, 1.500), lambda op: math.pi - op + TAU - 0.42, lambda op: math.pi - op + TAU + 0.02, RED)
    # red yoke over the top of the shoulders / upper back
    yy = [1.425, 1.465, 1.498, 1.520]
    rings = []
    for y in yy:
        rx, rz, cz, op = jprof(min(y, 1.512))
        rings.append([jacket_pt(min(y, 1.512) if y > 1.512 else y, a, 0.006) + Vector((0, max(0, y - 1.512), 0)) for a in lin(-1.15, 1.15, 16)])
    reg('jacket', loft('RedYoke', rings, RED, closed=False, cap_start=False, cap_end=False, subsurf=1, solidify=0.006, mat_offset=0, order='sub_first', center=Vector((0, 1.40, 0.0))))

    # back emblem (red winged mark)
    def bsurf(x, y):
        rx, rz, cz, op = jprof(y)
        return cz + (rz + 0.006) * math.sqrt(max(0.02, 1 - (x / rx) ** 2))
    wings = [
        [(-0.080, 1.432), (-0.056, 1.448), (-0.010, 1.384), (0.000, 1.372), (0.010, 1.384), (0.056, 1.448), (0.080, 1.432), (0.026, 1.344), (0.000, 1.314), (-0.026, 1.344)],
        [(-0.054, 1.434), (-0.098, 1.450), (-0.142, 1.438), (-0.102, 1.421), (-0.064, 1.407)],
        [(0.054, 1.434), (0.098, 1.450), (0.142, 1.438), (0.102, 1.421), (0.064, 1.407)],
    ]
    for i, w in enumerate(wings):
        reg('jacket', conform_prism('BackMark%d' % i, w, bsurf, 0.005, RED, back=True))

    # collar: tall stand collar, black outside, red inside
    coll = []
    for (y, rx, rz, cz, op) in [(1.490, .094, .100, 0.012, 0.82), (1.520, .086, .098, 0.012, 0.76), (1.552, .084, .100, 0.010, 0.72), (1.585, .089, .108, 0.008, 0.68), (1.598, .092, .112, 0.008, 0.66)]:
        coll.append([Vector((rx * math.sin(a), y, cz + rz * math.cos(a))) for a in lin(math.pi + op, math.pi - op + TAU, 26)])
    reg('jacket', loft('Collar', coll, [JACKET, RED], closed=False, cap_start=False, cap_end=False, subsurf=1, solidify=0.008, mat_offset=1, order='sub_first', center=Vector((0, 1.545, 0.012))))

    # hood: thick roll behind the neck, black outside with a red inner layer peeking out
    hp = [(-0.160, 1.448, 0.078), (-0.122, 1.488, 0.112), (-0.062, 1.512, 0.136), (0, 1.520, 0.144), (0.062, 1.512, 0.136), (0.122, 1.488, 0.112), (0.160, 1.448, 0.078)]
    hr = [(.030, .034), (.043, .046), (.052, .054), (.056, .056), (.052, .054), (.043, .046), (.030, .034)]
    reg('jacket', tube('Hood', hp, hr, JACKET, n=14, up_hint=(0, 1, 0), subsurf=2))
    hp2 = [(x, y - 0.014, z - 0.030) for (x, y, z) in hp]
    hr2 = [(a * 0.74, b * 0.68) for (a, b) in hr]
    reg('jacket', tube('HoodLining', hp2, hr2, RED, n=12, up_hint=(0, 1, 0), subsurf=2))
    reg('jacket', ellipsoid('HoodBack', (0, 1.462, 0.158), (0.098, 0.070, 0.034), JACKET, seg=18, rings=10))
    reg('jacket', ellipsoid('HoodBackRed', (0, 1.446, 0.150), (0.078, 0.034, 0.028), RED, seg=16, rings=8))

    # hood draped down the upper back: black outer blade with a red lining peeking below
    reg('jacket', lock('HoodDrapeRed', Vector((0, 1.492, 0.118)), Vector((0, 1.452, 0.168)), Vector((0, 1.362, 0.146)), 0.098, 0.0, RED, thick=0.24, up=(0, 0.25, 1), steps=8, n=12, subsurf=2))
    reg('jacket', lock('HoodDrape', Vector((0, 1.500, 0.112)), Vector((0, 1.462, 0.172)), Vector((0, 1.374, 0.154)), 0.108, 0.0, JACKET, thick=0.26, up=(0, 0.25, 1), steps=8, n=12, subsurf=2))
    # zipper along the left front edge
    zp = []
    for y in lin(0.965, 1.50, 14):
        rx, rz, cz, op = jprof(y)
        zp.append(jacket_pt(y, math.pi + op + 0.06, 0.007))
    reg('jacket', tube('Zipper', zp, [(0.0035, 0.003)] * len(zp), METAL, n=6))
    reg('jacket', box('ZipPull', zp[-1] + Vector((0.004, -0.012, -0.006)), (0.010, 0.026, 0.006), METAL, bevel=0.001))

# ================================================================= ARMS + GLOVED HANDS
def sleeve_mark(slv, sx, S, E):
    """White angular emblem conforming to the outer-front of the left upper sleeve."""
    d = (E - S).normalized()
    o = Vector((sx, 0, 0)); o = (o - d * o.dot(d)).normalized()
    f = Vector((0, 0, -1)); f = (f - d * f.dot(d)).normalized()
    c0 = S.lerp(E, 0.47); R = 0.0605; phi0 = 0.58
    def make(name, pts2d):
        pts = [(float(a), float(b)) for (a, b) in pts2d]
        area = sum(pts[i][0] * pts[(i + 1) % len(pts)][1] - pts[(i + 1) % len(pts)][0] * pts[i][1] for i in range(len(pts)))
        if area < 0: pts = pts[::-1]
        n = len(pts)
        tris = mgeo.tessellate_polygon([[Vector((p[0], p[1], 0.0)) for p in pts]])
        key = {(round(p[0], 6), round(p[1], 6)): i for i, p in enumerate(pts)}
        F = []; B = []
        for (b, a) in pts:
            phi = phi0 + b / R
            nv = (o * math.cos(phi) + f * math.sin(phi)).normalized()
            P0 = c0 - d * a
            hit, loc, nrm, idx = slv.ray_cast(P0 + nv * 0.3, -nv)
            base = loc if hit else P0 + nv * R
            F.append(base + nv * 0.0030); B.append(base - nv * 0.0040)
        verts = F + B; faces = []
        for t in tris:
            ids = []
            for p in t:
                if isinstance(p, int): ids.append(p)
                else: ids.append(key[(round(float(p[0]), 6), round(float(p[1]), 6))])
            i, j, k = ids
            faces.append((i, j, k)); faces.append((n + k, n + j, n + i))
        for i in range(n):
            j = (i + 1) % n
            faces.append((i, j, n + j, n + i))
        return mesh_obj(name, verts, faces, WHITE, smooth=False, recalc=True)
    s = 0.16
    legL = [(-0.028,-0.030), (-0.014,-0.030), (0.004,0.024), (0.009,0.033), (-0.003,0.033)]
    legR = [(0.028,-0.030), (0.014,-0.030), (-0.004,0.024), (-0.009,0.033), (0.003,0.033)]
    bar = [(-0.014,-0.006), (0.014,-0.006), (0.016,0.002), (-0.016,0.002)]
    for i, poly in enumerate((legL, legR, bar)):
        reg('arms', make('SleeveMark%d' % i, [(b + s * a, a) for (b, a) in poly]))

def build_arm(sx):
    S = Vector((sx * 0.195, 1.440, 0.008))
    E = Vector((sx * 0.262 if sx > 0 else sx * 0.268, 1.165, 0.014))
    Wp = Vector((sx * 0.280 if sx > 0 else sx * 0.276, 0.985, -0.036 if sx > 0 else -0.046))
    path = [S, S.lerp(E, .24) + Vector((sx * 0.006, 0, 0.002)), S.lerp(E, .52) + Vector((sx * 0.004, 0, 0.002)), S.lerp(E, .78), E,
            E.lerp(Wp, .26) + Vector((sx * 0.002, 0, 0.006)), E.lerp(Wp, .56), E.lerp(Wp, .84), Wp]
    rad = [(.068, .072), (.064, .067), (.060, .062), (.055, .057), (.053, .055), (.052, .054), (.050, .052), (.046, .048), (.040, .042)]
    slv = reg('arms', tube('Sleeve%d' % sx, path, rad, JACKET, n=16, up_hint=(1, 0, 0), subsurf=2))
    if sx < 0:
        bpy.context.view_layer.update()
        sleeve_mark(slv, sx, S, E)
    # red shoulder cap (raglan panel)
    reg('arms', tube('ShoulderRed%d' % sx, [S + Vector((0, 0.006, 0.0)), S.lerp(path[1], .7), path[1] + (path[1] - S) * 0.35],
                     [(.0705, .0745), (.066, .069), (.062, .0645)], RED, n=16, up_hint=(1, 0, 0), subsurf=2))
    # cuff: ribbed dark band, red inner ring, bare wrist
    d = (Wp - E).normalized()
    c0 = Wp + d * 0.020; c1 = Wp + d * 0.062
    reg('arms', tube('Cuff%d' % sx, [c0, c0.lerp(c1, .5), c1], [(.041, .043), (.039, .041), (.036, .038)], JACKD, n=16, up_hint=(1, 0, 0), subsurf=1))
    for f in (.22, .5, .78):
        p = c0.lerp(c1, f)
        reg('arms', tube('CuffRib%d' % sx, [p - d * 0.004, p + d * 0.004], [(.0405, .0425), (.0405, .0425)], JACKET, n=16, up_hint=(1, 0, 0), cap=False))
    wr0 = Wp + d * 0.070; wr1 = Wp + d * 0.115
    reg('arms', tube('Wrist%d' % sx, [wr0, wr0.lerp(wr1, .5), wr1], [(.031, .026), (.029, .024), (.029, .024)], SKIN, n=14, up_hint=(1, 0, 0), subsurf=1))
    # red lining ring peeking from the cuff end (sits inside the dark cuff, slightly longer)
    reg('arms', tube('CuffRed%d' % sx, [c1 - d * 0.010, c1 + d * 0.004], [(.0345, .0365), (.033, .035)], RED, n=14, up_hint=(1, 0, 0)))

    # ---- fingerless glove hand (relaxed, slightly curled, palm facing the thigh)
    inward = Vector((-sx, 0, 0))
    fwd = Vector((0, 0, -1))
    hd = d  # hand continues the forearm direction (down)
    P = Wp + d * 0.115
    # glove cuff band
    reg('arms', tube('GloveCuff%d' % sx, [P - hd * 0.030, P - hd * 0.012, P + hd * 0.012], [(.036, .031), (.037, .032), (.036, .031)], GLOVE, n=14, up_hint=(1, 0, 0), subsurf=1))
    reg('arms', tube('GloveCuffRed%d' % sx, [P - hd * 0.024, P - hd * 0.010], [(.0372, .0322), (.0372, .0322)], RED, n=14, up_hint=(1, 0, 0), cap=False))
    # palm
    reg('arms', ellipsoid('Palm%d' % sx, P + hd * 0.046 + inward * 0.004, (0.0225, 0.050, 0.040), GLOVE, seg=16, rings=10,
                          rot=Euler((0, 0, 0))))
    # red knuckle panel on the back of the hand (outer side)
    reg('arms', box('Knuckle%d' % sx, P + hd * 0.040 - inward * 0.021 + fwd * 0.002, (0.010, 0.040, 0.060), RED, bevel=0.004))
    reg('arms', box('KnuckleEdge%d' % sx, P + hd * 0.062 - inward * 0.019, (0.008, 0.014, 0.064), GLOVE, bevel=0.003))
    # glove finger bases
    kn = P + hd * 0.090
    reg('arms', ellipsoid('FingerBase%d' % sx, kn - hd * 0.010, (0.019, 0.026, 0.038), GLOVE, seg=14, rings=8))
    # bare fingers: index (front, z=-), middle, ring, pinky (back, z=+)
    for i, (zf, ln) in enumerate([(-0.0285, 0.070), (-0.0095, 0.077), (0.0095, 0.072), (0.0275, 0.056)]):
        b = kn + Vector((0, 0, zf)) + inward * 0.002
        p1 = b + hd * (ln * 0.42) + inward * 0.007 + Vector((0, 0, 0)) 
        p2 = b + hd * (ln * 0.78) + inward * 0.024
        p3 = b + hd * (ln * 0.96) + inward * 0.040 + fwd * 0.004
        reg('arms', tube('Finger%d_%d' % (sx, i), [b - hd * 0.008, b + hd * 0.006, p1, p1.lerp(p2, .5), p2, p2.lerp(p3, .5), p3],
                         [(0.0088, .0092), (.0090, .0094), (.0086, .0090), (.0082, .0086), (.0078, .0082), (.0072, .0076), (.0058, .0062)], SKIN, n=10, subsurf=1))
    # thumb (inner/front side)
    tb = P + hd * 0.045 + inward * 0.018 + fwd * 0.020
    t1 = tb + hd * 0.034 + inward * 0.014 + fwd * 0.016
    t2 = t1 + hd * 0.030 + inward * 0.012 + fwd * 0.004
    reg('arms', tube('Thumb%d' % sx, [tb - hd * 0.01, tb, tb.lerp(t1, .5), t1, t1.lerp(t2, .5), t2],
                     [(.0120, .0118), (.0118, .0114), (.0106, .0104), (.0098, .0098), (.0088, .0090), (.0070, .0074)], SKIN, n=10, subsurf=1))
    # glove thumb base wrap
    reg('arms', ellipsoid('ThumbBase%d' % sx, tb + hd * 0.002, (0.016, 0.020, 0.017), GLOVE, seg=12, rings=8))

# ================================================================= PANTS / LEGS / BELT
def build_legs():
    pel = [(0.850, .158, .108, 0.004), (0.920, .172, .118, 0.002), (1.000, .160, .108, 0.002), (1.055, .148, .098, 0.002), (1.088, .144, .095, 0.002)]
    reg('legs', loft('Pelvis', [ring_pts((0, y, cz), rx, rz, 22) for (y, rx, rz, cz) in pel], PANTS, closed=True, subsurf=2))
    for sx in (-1, 1):
        path = [Vector((sx * 0.085, 0.945, 0.004)), Vector((sx * 0.098, 0.820, 0.008)), Vector((sx * 0.105, 0.665, 0.006)), Vector((sx * 0.108, 0.500, -0.006)),
                Vector((sx * 0.110, 0.365, 0.006)), Vector((sx * 0.112, 0.225, 0.006)), Vector((sx * 0.112, 0.165, 0.004)), Vector((sx * 0.112, 0.128, 0.002))]
        rad = [(.089, .100), (.088, .099), (.086, .096), (.074, .086), (.074, .084), (.062, .070), (.048, .054), (.041, .046)]
        reg('legs', tube('Leg%d' % sx, path, rad, PANTS, n=18, up_hint=(1, 0, 0), subsurf=2))
        # elastic ankle cuff
        reg('legs', tube('AnkleCuff%d' % sx, [Vector((sx * 0.112, 0.185, 0.004)), Vector((sx * 0.112, 0.160, 0.003)), Vector((sx * 0.112, 0.138, 0.002))],
                         [(.046, .051), (.044, .049), (.042, .047)], PANTSD, n=16, up_hint=(1, 0, 0), subsurf=1))
        # knee fold / seam accent
        reg('legs', tube('Knee%d' % sx, [Vector((sx * 0.108, 0.512, -0.008)), Vector((sx * 0.109, 0.498, -0.009))], [(.076, .088), (.076, .088)], PANTSD, n=16, up_hint=(1, 0, 0), cap=False))
    # belt
    bp = ring_pts((0, 1.082, 0.002), 0.153, 0.102, 26); bp.append(bp[0])
    reg('legs', tube('Belt', bp, [(0.008, 0.015)] * len(bp), BELT, n=8, up_hint=(0, 1, 0)))
    reg('legs', box('Buckle', (0, 1.082, -0.106), (0.052, 0.038, 0.014), METAL, bevel=0.004))
    reg('legs', box('BuckleIn', (0, 1.082, -0.112), (0.030, 0.022, 0.008), BELT, bevel=0.002))
    # belt pouches / loops
    reg('legs', box('BeltPouchR', (0.110, 1.070, -0.078), (0.052, 0.056, 0.030), PANTSD, rot=(0, 0.55, 0), bevel=0.006))
    reg('legs', box('BeltPouchL', (-0.112, 1.070, -0.076), (0.046, 0.052, 0.028), PANTSD, rot=(0, -0.55, 0), bevel=0.006))
    reg('legs', box('BeltPouchBack', (0.085, 1.068, 0.094), (0.062, 0.060, 0.034), PANTSD, rot=(0, -0.55, 0), bevel=0.008))

def build_leg_gear():
    # right thigh rig (+X): red strap + pouch + vertical strap up to the belt
    ring = [Vector((0.106 + 0.092 * math.sin(a), 0.680, 0.006 + 0.101 * math.cos(a))) for a in lin(0, TAU, 25)]
    reg('gear', loft('ThighStrapR', [[p + Vector((0, -0.017, 0)) for p in ring], [p + Vector((0, 0.017, 0)) for p in ring]], RED, closed=True, cap_start=False, cap_end=False, solidify=0.006, mat_offset=0, subsurf=1, center=Vector((0.106, 0.68, 0.006))))
    reg('gear', box('ThighPouchR', (0.208, 0.672, 0.004), (0.042, 0.108, 0.080), PANTSD, rot=(0, 0.06, 0), bevel=0.010))
    reg('gear', box('ThighFlapR', (0.213, 0.720, 0.004), (0.046, 0.030, 0.084), RED, rot=(0, 0.06, 0), bevel=0.008))
    reg('gear', box('ThighClipR', (0.236, 0.700, 0.004), (0.010, 0.022, 0.050), METAL, bevel=0.003))
    reg('gear', lock('ThighStrapUpR', Vector((0.158, 1.050, -0.030)), Vector((0.196, 0.900, -0.010)), Vector((0.205, 0.728, 0.000)), 0.026, 0.026, RED, thick=0.28, up=(1, 0, 0), steps=8, subsurf=1))
    reg('gear', box('ThighLabelR', (0.230, 0.668, 0.004), (0.004, 0.030, 0.046), WHITE, rot=(0, 0.06, 0), bevel=0.001))
    # left thigh cargo pocket (-X)
    reg('gear', box('CargoPocketL', (-0.196, 0.660, -0.010), (0.050, 0.138, 0.100), PANTSD, rot=(0, -0.06, 0), bevel=0.012))
    reg('gear', box('CargoFlapL', (-0.201, 0.718, -0.010), (0.054, 0.038, 0.104), RED, rot=(0, -0.06, 0), bevel=0.008))
    reg('gear', ellipsoid('CargoSnapL', (-0.2295, 0.704, -0.010), (0.006, 0.009, 0.009), METAL, seg=10, rings=6))
    # hanging red strap from the right hip
    reg('gear', lock('HangStrapR', Vector((0.150, 1.062, -0.078)), Vector((0.205, 0.940, -0.070)), Vector((0.208, 0.760, -0.052)), 0.036, 0.022, RED, thick=0.20, up=(1, 0, 0), steps=10, subsurf=1))
    reg('gear', lock('HangStrapR2', Vector((0.138, 1.058, 0.060)), Vector((0.184, 0.985, 0.070)), Vector((0.196, 0.895, 0.078)), 0.028, 0.020, RED_D, thick=0.22, up=(1, 0, 0), steps=8, subsurf=1))
    # small red tab on the left hip
    reg('gear', lock('HangTabL', Vector((-0.150, 1.055, -0.066)), Vector((-0.176, 1.010, -0.062)), Vector((-0.188, 0.945, -0.050)), 0.028, 0.016, RED, thick=0.22, up=(-1, 0, 0), steps=6, subsurf=1))

# ================================================================= SHOES
def slab(name, pts_xz, y0, y1, mat, x0=0.0):
    n = len(pts_xz); verts = [Vector((x0 + x, y0, z)) for (x, z) in pts_xz] + [Vector((x0 + x, y1, z)) for (x, z) in pts_xz]
    faces = [tuple(range(n)), tuple(reversed(range(n, 2 * n)))]
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, n + i, n + j, j))
    return mesh_obj(name, verts, faces, mat, smooth=False)

def build_shoe(sx):
    x0 = sx * 0.112
    outline = [(0.000, 0.094), (0.030, 0.084), (0.045, 0.052), (0.047, 0.000), (0.052, -0.060), (0.056, -0.120), (0.050, -0.175), (0.032, -0.206), (0.000, -0.214),
               (-0.032, -0.206), (-0.050, -0.175), (-0.056, -0.120), (-0.052, -0.060), (-0.047, 0.000), (-0.045, 0.052), (-0.030, 0.084)]
    reg('shoes', slab('Outsole%d' % sx, outline, 0.0, 0.014, OUTS, x0))
    reg('shoes', slab('Midsole%d' % sx, [(x * 1.05, z + (0.004 if z > 0 else -0.004)) for (x, z) in outline], 0.014, 0.044, SOLE, x0))
    # upper: loft across z
    prof = [  # (z, rx, top)
        (0.086, .030, .108), (0.070, .037, .132), (0.048, .042, .158), (0.022, .045, .162), (-0.012, .047, .148),
        (-0.052, .049, .120), (-0.096, .051, .098), (-0.140, .052, .084), (-0.176, .047, .074), (-0.202, .033, .062), (-0.214, .015, .050),
    ]
    rings = []
    for (z, rx, top) in prof:
        bot = 0.040; yc = (top + bot) / 2; ry = (top - bot) / 2
        rings.append([Vector((x0 + rx * math.cos(a), yc + ry * math.sin(a), z)) for a in lin(0, TAU, 16)][:-1])
    reg('shoes', loft('Upper%d' % sx, rings, SHOEB, closed=True, subsurf=1))
    # red toe cap and heel counter
    rings = []
    for (z, rx, top) in prof[-5:]:
        bot = 0.040; yc = (top + bot) / 2 - 0.001; ry = (top - bot) / 2 + 0.0015; rx += 0.0018
        rings.append([Vector((x0 + rx * math.cos(a), yc + ry * math.sin(a), z)) for a in lin(0, TAU, 16)][:-1])
    reg('shoes', loft('ToeCap%d' % sx, rings, SHOER, closed=True, subsurf=1))
    rings = []
    for (z, rx, top) in prof[1:4]:
        bot = 0.040; yc = (top + bot) / 2; ry = (top - bot) / 2 + 0.002; rx += 0.002
        rings.append([Vector((x0 + rx * math.cos(a), yc + ry * math.sin(a), z + 0.004)) for a in lin(0, TAU, 16)][:-1])
    reg('shoes', loft('HeelCap%d' % sx, rings, SHOER, closed=True, subsurf=1))
    # red collar lining ring
    cp = [Vector((x0 + 0.036 * math.sin(a), 0.154, 0.036 + 0.046 * math.cos(a))) for a in lin(0, TAU, 20)]; cp.append(cp[0])
    reg('shoes', tube('ShoeCollar%d' % sx, cp, [(0.008, 0.008)] * len(cp), SHOER, n=8, up_hint=(0, 1, 0)))
    # tongue and red laces
    reg('shoes', box('Tongue%d' % sx, (x0, 0.142, -0.036), (0.050, 0.030, 0.058), SHOEB, rot=(-0.62, 0, 0), bevel=0.006))
    for i, (z, y, w) in enumerate([(-0.036, 0.140, .034), (-0.060, 0.121, .036), (-0.084, 0.106, .038), (-0.108, 0.094, .038), (-0.130, 0.084, .036)]):
        for d in (-1, 1):
            p0 = Vector((x0 - d * w, y + 0.004, z + 0.006)); p1 = Vector((x0 + d * w, y - 0.004, z - 0.008))
            reg('shoes', tube('Lace%d_%d' % (sx, i * 2 + (d > 0)), [p0, p0.lerp(p1, .5) + Vector((0, 0.006, -0.004)), p1], [(0.0042, 0.0042)] * 3, SHOER, n=6, subsurf=0))
    # white side stripe on the outer face
    reg('shoes', box('Stripe%d' % sx, (x0 + sx * 0.050, 0.072, -0.022), (0.007, 0.022, 0.092), WHITE, rot=(0.12, 0, 0), bevel=0.003))
    reg('shoes', box('StripeHeel%d' % sx, (x0 + sx * 0.036, 0.058, 0.070), (0.014, 0.012, 0.030), WHITE, bevel=0.002))

def conform_prism(name, pts2d, surf_fn, thick, mat, back=False):
    """Extrude a 2D (x,y) polygon so it sits on a curved surface z=surf_fn(x,y). back=True -> surface is +Z facing back."""
    poly = [Vector((x, y)) for (x, y) in pts2d]
    tris = mgeo.tessellate_polygon([poly])
    key = {}
    for i, (x, y) in enumerate(pts2d): key[(round(x, 6), round(y, 6))] = i
    n = len(pts2d); sgn = 1.0 if back else -1.0
    verts = []
    for i, (x, y) in enumerate(pts2d):
        z = surf_fn(x, y); verts.append(Vector((x, y, z + sgn * 0.0012)))
    for i, (x, y) in enumerate(pts2d):
        z = surf_fn(x, y); verts.append(Vector((x, y, z - sgn * thick)))
    faces = []
    for t in tris:
        ia, ib, ic = [key[(round(float(p[0]) if not isinstance(p, int) else poly[p][0], 6), round(float(p[1]) if not isinstance(p, int) else poly[p][1], 6))] for p in t]
        faces.append((ia, ib, ic)); faces.append((n + ic, n + ib, n + ia))
    for i in range(n):
        j = (i + 1) % n
        faces.append((i, j, n + j, n + i))
    o = mesh_obj(name, verts, faces, mat, smooth=False, recalc=True)
    return o

# ================================================================= BUILD
build_head()
build_face()
build_hair()
build_torso()
build_arm(1); build_arm(-1)
build_legs()
build_leg_gear()
build_shoe(1); build_shoe(-1)

# orient for Blender: Z up, face toward -Y  (raw model: Y up, -Z forward)
for o in OBJS:
    for v in o.data.vertices:
        x, y, z = v.co
        v.co = (-x, z, y)
    o.data.update()

print('built objects', len(OBJS), 'tris', sum(len(o.data.polygons) for o in OBJS if o.type == 'MESH'))
for k in ('face', 'hair', 'jacket', 'arms', 'gear', 'shoes'):
    print(' ', k, len(PARTS.get(k, [])))
