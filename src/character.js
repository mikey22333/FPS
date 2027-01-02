// Playable characters. First person renders only the arms and the weapon (Arsenal viewmodel
// with swat_arms.glb hands, drawn in its own scene); the local player's own torso, head and legs
// are never drawn in first person. Every other player is rendered as the complete third-person
// body (PlayerAvatar, swat_full.glb: helmet, plate carrier, arms, legs) driven by the same gait
// code. The legacy fpBody aim rig (swat_fp.glb) stays available when G.fpBody is enabled.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetURL } from './textures.js';
import { loadGunVisual, loadPistolVisual } from './vandal-visual.js';
import { ARMS } from './weapons.js';
import { partMaterial } from './geo.js';
import { K } from './scale.js';

export const CHARS = [
  { id: 'swat', name: 'SWAT', tag: 'Tactical · Digital camo', card: 'char_swat.jpg', body: 'swat_body.glb', remote: 'swat_rig.glb', fp: 'swat_fp.glb', arms: 'swat_arms.glb' },
];
export const charById = id => CHARS.find(c => c.id === id) || CHARS[0];
export const cardURL = c => assetURL(c.card);

// Rig measurements of the P_* rigs (metres, feet on y = 0, facing -z):
// P_Hips at y 0.95 carries the hip joints 0.071 below it, knee 0.411 further down, ankle
// 0.365 below the knee. ANKLE_Y lifts the ankle so the boot soles (1.1 cm below the model
// origin) rest on the ground.
const L1 = .411, L2 = .365, LMAX = L1 + L2 - .002, HIP_Y = .879, ANKLE_Y = .114, ANKLE_Z = .0305, HIPS_Y = .95, REST_EYE = 1.64;
// The camera is the character's eyes: the model's eye sits EYE_OFF (8.5 cm) in front of the body
// axis, so the body root goes 8.5 cm behind the camera (fwd = -EYE_OFF along the view).
const EYE_OFF = .085, FWD = -EYE_OFF, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
const ss = (a, b, t) => { t = clamp((t - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const bump = (a, b, c, t) => ss(a, b, t) * (1 - ss(b, c, t));
// When the eye drops relative to the hips (crouch, slide, landing dip, bob) the torso slides down
// the rest of the way so the collar keeps its standing clearance under the camera.
const TORSO_SLIDE = .52;
// Turning on the spot: one pivot step per this much view rotation, and the smoothed
// turn rate (rad/s) at which the steps reach full weight.
const TURN_STEP = .62;
// Third-person footfalls per unit of the player's gait phase. The phase already advances with
// distance travelled (one unit per stride), so a fixed multiplier gives the avatar a cadence
// and leg excursion that plant the support boot on the ground instead of gliding over it.
export const GAIT_PHASE = 2.2;

// Two-bone IK in the sagittal plane: positive rotation.x swings a leg forward (-z).
function solveLeg(hipY, ankleY, ankleZ, o) {
  const dy = ankleY - hipY, dz = ankleZ - ANKLE_Z, phi = Math.atan2(-dz, -dy);
  const d = clamp(Math.hypot(dy, dz), .2, LMAX);
  const beta = Math.acos(clamp((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d), -1, 1));
  const gamma = Math.acos(clamp((L1 * L1 + L2 * L2 - d * d) / (2 * L1 * L2), -1, 1));
  o.thigh = phi + beta; o.shin = gamma - Math.PI; return o;
}
// One foot through the walk cycle: u 0..0.5 on the ground sliding back, u 0.5..1 swinging forward.
function footPath(u, S, h, o) {
  if (u < .5) { const v = u * 2; o.z = -S + 2 * S * v; o.lift = 0; o.swing = 0; }
  else { const v = (u - .5) * 2, s = Math.sin(Math.PI * v); o.z = S - 2 * S * v; o.lift = h * s; o.swing = s; }
  return o;
}
// One pivot step: the supporting boot stays planted while the free boot lifts, swings
// forward and comes back down on its line, then the two swap.
function turnStep(u, S, h, o) {
  if (u < .5) { o.z = 0; o.lift = 0; o.swing = 0; }
  else { const v = (u - .5) * 2, s = Math.sin(Math.PI * v); o.z = -S * s; o.lift = h * s; o.swing = s; }
  return o;
}
// Highest hip the leg can have with its foot at (z, lift) while the knee stays bent.
const reach = (z, lift) => ANKLE_Y + lift + Math.sqrt(Math.max(.0001, LMAX * LMAX - z * z));

// First-person weapon frames: identical to guns.js ARMS anchors (grip R, forend L, sight line,
// muzzle) plus the moving parts swat_fp.glb's mount can hand to loadGunVisual. ads: how far
// ahead of the eye the sight sits when aiming down sights.
// Exported so PlayerAvatar can mount the same per-weapon visuals on a remote player's body.
export const GUNS = {
  carbine: { file: 'vandal.glb', R: [0, -.030, .062], L: [0, -.052, -.14], sight: [0, .0945, -.03], muzzle: [0, .024, -.565], movers: ['bolt', 'mag'], ads: .26 },
  shotgun: { file: 'shotgun.glb', R: [0, -.030, .150], L: [0, -.028, -.300], sight: [0, .0715, .028], muzzle: [0, .030, -.640], movers: ['pump', 'shell'], ads: .40 },
  sniper: { file: 'sniper.glb', R: [0, -.046, .108], L: [0, -.040, -.245], sight: [0, .090, 0], muzzle: [0, .022, -.84], movers: ['bolt'], ads: .20 },
  pistol: { file: 'pistol.glb', R: [0, -.036, .056], L: [-.012, -.052, .050], sight: [0, .0382, 0], muzzle: [0, .013, -.128], movers: ['slide', 'mag'], ads: .60, pistol: true },
};
// Shoulder-line midpoint between the two posed shoulder joints, Torso-local metres: the aim
// assembly (both arm pieces + every weapon mount) hangs off this pivot so it can pitch about
// the shoulders while the shoulder ends stay seated on the torso. Filled in from the loaded
// rig (the arm nodes sit on the shoulder pivots) so it always matches the exported stance.
const PIVOT = new THREE.Vector3();
const _e = new THREE.Euler(), _q = new THREE.Quaternion(), _qh = new THREE.Quaternion(), _qa = new THREE.Quaternion(), _qt = new THREE.Quaternion();
const _v = new THREE.Vector3(), _v2 = new THREE.Vector3(), _f = new THREE.Vector3(), _u = new THREE.Vector3(), _r = new THREE.Vector3(), _eye = new THREE.Vector3();
const _ph = new THREE.Vector3(), _pa = new THREE.Vector3(), _m = new THREE.Matrix4(), _m2 = new THREE.Matrix4(), _zero = new THREE.Vector3();
const _tfl = { z: 0, lift: 0, swing: 0 }, _tfr = { z: 0, lift: 0, swing: 0 };

function flashTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.translate(64, 64);
  const q = x.createRadialGradient(0, 0, 0, 0, 0, 60); q.addColorStop(0, 'rgba(255,250,225,1)'); q.addColorStop(.22, 'rgba(255,214,130,.95)'); q.addColorStop(.6, 'rgba(255,130,40,.28)'); q.addColorStop(1, 'rgba(255,90,20,0)');
  x.fillStyle = q; x.beginPath(); for (let i = 0; i < 18; i++) { const r = i % 2 ? 16 : 40 + Math.random() * 22, a = i / 18 * 6.283; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.fill(); x.beginPath(); x.arc(0, 0, 26, 0, 7); x.fill();
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class CharacterBody {
  constructor(G) {
    this.G = G; this.root = new THREE.Group(); this.root.name = 'PlayerBody'; this.root.visible = false; G.S.add(this.root);
    this.ready = false; this.id = null; this.parts = {}; this.air = 0; this.slide = 0; this.steer = 0; this.fwd = FWD * K;
    this.L = { thigh: 0, shin: 0 }, this.R = { thigh: 0, shin: 0 };
    this.fl = { z: 0, lift: 0, swing: 0 }, this.fr = { z: 0, lift: 0, swing: 0 };
    this.aim = null; this.mounts = {}; this.slots = {}; this.armNodes = {};
    this.M = partMaterial({ rim: .22 });
    this.load(charById(G.opt?.char).id);
  }
  reset() { this.air = this.slide = this.steer = 0; }
  load(id) {
    const c = charById(id); if (this.id === c.id) return; this.id = c.id; this.ready = false;
    // Local first person shows only the arms and the gun (Arsenal viewmodel); the player's own
    // body is not drawn locally, so looking down shows the weapon and hands with no chest, legs
    // or head. Other players get the whole body from PlayerAvatar (swat_full.glb).
    if (!this.G.fpBody) {
      this.root.clear(); this.root.visible = false;
      this.parts = {}; this.aim = null; this.mounts = {}; this.slots = {}; this.armNodes = {};
      return;
    }
    const fp = true, file = c.fp || 'swat_fp.glb';
    new GLTFLoader().load(assetURL(file), gltf => {
      if (this.id !== c.id) return;
      const root = gltf.scene, parts = {}, arms = {}, mounts = {};
      root.traverse(o => {
        let m;
        if ((m = /^P_(Hips|Torso|Head|Pelvis|Thigh[LR]|Shin[LR]|Foot[LR])$/.exec(o.name))) parts[m[1]] = o;
        else if (fp && (m = /^P_Arm([LR])_(\w+)$/.exec(o.name))) (arms[m[2]] ||= {})[m[1]] = o;
        else if (fp && (m = /^P_Mount_(\w+)$/.exec(o.name))) mounts[m[1]] = o;
        if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; }
      });
      const need = ['Hips', 'Torso', 'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR'];
      for (const k of need) if (!parts[k]) { console.warn(file, 'is missing', k); return; }
      parts.Torso.userData.y0 = parts.Torso.position.y;
      if (!parts.Pelvis) { console.warn(file, 'is missing Pelvis'); return; }
      // First person shows only the arms and the weapon: hide the local body's torso meshes (keep
      // the Torso node itself, the arm pieces and the weapon mounts are its children), head,
      // pelvis and legs. The full character with its head stays in the asset for third-person /
      // remote use.
      for (const ch of parts.Torso.children) if (ch.isMesh) ch.visible = false;
      if (parts.Head) parts.Head.visible = false;
      for (const k of ['Pelvis', 'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR']) parts[k].visible = false;
      // aim assembly: hangs off the torso at the shoulder-line midpoint (the arm nodes sit on the
      // posed shoulder pivots); the arm pieces and the per-weapon mounts were exported as Torso
      // children, so only their origins shift.
      const rig = Object.values(arms).find(a => a.L && a.R);
      if (rig) PIVOT.copy(rig.L.position).add(rig.R.position).multiplyScalar(.5);
      const aim = new THREE.Group(); aim.name = 'Aim'; aim.position.copy(PIVOT); parts.Torso.add(aim);
      this.mounts = {}; this.slots = {}; this.armNodes = {};
      for (const g in GUNS) {
        const def = GUNS[g];
        if (!arms[g] || !arms[g].L || !arms[g].R || !mounts[g]) { console.warn(file, 'is missing rig nodes for', g); continue; }
        for (const s of 'LR') { const n = arms[g][s]; aim.add(n); n.position.sub(PIVOT); n.visible = false; }
        this.armNodes[g] = arms[g];
        const mount = mounts[g]; aim.add(mount); mount.position.sub(PIVOT); mount.visible = false;
        const slot = { o: mount, mv: {}, R: new THREE.Vector3(...def.R), L: new THREE.Vector3(...def.L) };
        // procedural stand-in (and the magazine / shell movers the imported models do not ship),
        // replaced or hidden by loadGunVisual / loadPistolVisual exactly like the old view model
        const pg = ARMS[g].make();
        mount.add(new THREE.Mesh(pg.body, this.M));
        for (const n in pg.move) {
          const [geo, p] = pg.move[n], m = new THREE.Mesh(geo, this.M);
          m.position.set(...p); m.userData.p = new THREE.Vector3(...p); mount.add(m); slot.mv[n] = m;
        }
        if (def.pistol) loadPistolVisual(slot); else loadGunVisual(slot, def.file);
        this.mounts[g] = mount; this.slots[g] = slot;
      }
      this.parts = parts; this.aim = aim;
      // muzzle flash + light ride the aim assembly (the old view-model pass no longer draws)
      this.mf = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: flashTexture(), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
      this.mf.visible = false; aim.add(this.mf);
      this.flash = new THREE.PointLight('#ffb560', 0, 3, 1.6); aim.add(this.flash);
      this.root.clear(); root.scale.setScalar(K); this.root.add(root); this.ready = true; this.id = c.id;
      this.G.R?.compileAsync?.(this.G.S, this.G.C)?.catch?.(() => { });
    }, undefined, e => console.warn('Could not load character body', e));
  }
  // p: the Player. Reads where the body is, how fast it moves and where the camera eye sits.
  update(dt, p) {
    const G = this.G, on = !!G.mode && G.state !== 'menu' && G.state !== 'load', eyeY = p.eye + (p.lift || 0) + (p.by || 0) + (p.dip || 0);
    // local first person draws no body of its own — only the Arsenal arms and weapon
    if (!G.fpBody) { this.root.visible = false; return; }
    // the camera drops inside the hips as the player goes down, so the body steps out of view there
    this.root.visible = on && this.ready && !(p.dead && eyeY < .62 * K); if (!this.root.visible) return;
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), bx = p.bx || 0;
    // the camera is the eyes, so the body axis sits 8.5 cm behind it and sways with the view bob
    this.root.position.set(p.p.x - sy * this.fwd + cy * bx, p.p.y, p.p.z - cy * this.fwd - sy * bx);
    this.root.rotation.set(0, p.yaw, 0);
    driveGait(dt, p, this, this.parts, false, !!G.fpBody);
    if (G.fpBody) this.aimPose(dt, p, G.arms, eyeY);
  }
  // Pose the aim assembly (arms + weapon) from the Player and the Arsenal's weapon state.
  aimPose(dt, p, A, eyeY) {
    if (!this.aim || !A || !A.cur || !this.mounts[A.cur]) return;
    const G = this.G, cur = A.cur, gun = GUNS[cur], mount = this.mounts[cur], slot = this.slots[cur], w = A.w;
    const a = A.a || 0, Aa = a * a * (3 - 2 * a), st = A.st, t = A.t;
    this.aim.visible = !!A.root.visible;
    for (const g in this.mounts) {
      const on = g === cur; this.mounts[g].visible = on;
      if (this.armNodes[g]) this.armNodes[g].L.visible = this.armNodes[g].R.visible = on;
    }
    // eye and view axes in Torso-local space (undo the torso's steer counter-rotation and roll)
    _m.compose(this.parts.Hips.position, this.parts.Hips.quaternion, this.parts.Hips.scale)
      .multiply(_m2.compose(this.parts.Torso.position, this.parts.Torso.quaternion, this.parts.Torso.scale)).invert();
    _eye.set(0, eyeY / K, -EYE_OFF).applyMatrix4(_m);
    const cp = clamp(G.C.rotation.x, -1.54, 1.54);
    _qt.setFromRotationMatrix(_m);
    _f.set(0, Math.sin(cp), -Math.cos(cp)).applyQuaternion(_qt);
    _u.set(0, Math.cos(cp), Math.sin(cp)).applyQuaternion(_qt);
    _r.set(1, 0, 0).applyQuaternion(_qt);
    // ---- aiming down sights: put the gun's sight line exactly on the camera axis at gun.ads
    const s = gun.sight, sight0 = _v.copy(mount.position).add(PIVOT).add(_v2.set(s[0], s[1], s[2]));
    _m2.makeBasis(_r, _u, _v2.copy(_f).negate()); _qa.setFromRotationMatrix(_m2);
    _pa.copy(sight0).sub(PIVOT).applyQuaternion(_qa).negate().addScaledVector(_f, gun.ads).add(_eye);
    // ---- hip pose: the whole aim assembly follows the view pitch rigidly about the eye, so
    // looking down or up keeps the same clean low-right framing instead of swinging the support
    // arm into the middle of the screen; plus the weapon feel deltas the old view model applied
    // to its own root
    const phi = cp;
    const sw = A.sw, sk = A.spk || 0, b = Math.min(1, p.sp / (4.7 * K)) * (p.on ? 1 : .15), ang = p.ph * Math.PI, bk = lerp(1, .10, Aa), dl = p.dip / K;
    let x = sw.x * lerp(1, .35, Aa) + Math.cos(ang) * .0085 * b * bk + Math.sin(G.time * 1.1) * .0011 * bk;
    let y = sw.y * lerp(1, .35, Aa) - Math.abs(Math.sin(ang)) * .010 * b * bk + Math.sin(G.time * 1.7) * .0014 * bk - clamp(p.v.y / K, -6, 6) * .0022 * (p.on ? 0 : 1) * bk + dl * .10;
    let z = A.kz * lerp(1, .55, Aa);
    let rx = phi + A.kr * lerp(1, .3, Aa) - dl * .25 + sw.y * 1.3 * bk;
    let ry = sw.x * 1.6 * bk;
    let rz = sw.x * 1.8 * bk + Math.cos(ang) * .010 * b * bk + (p.slide > 0 ? .20 * (1 - Aa) : 0);
    x += sk * -.035 + sk * Math.cos(ang) * .020; y += sk * -.030 - sk * Math.abs(Math.sin(ang)) * .014; z += sk * .035;
    rx += sk * -.10 + sk * Math.sin(ang * 2) * .025; ry += sk * .72; rz += sk * .16;
    if (st === 'raise') { const q = 1 - ss(0, .32, t); y -= q * .20; rx -= q * .75; rz += q * .25; }
    if (st === 'lower') { const q = ss(0, .20, t); y -= q * .20; rx -= q * .7; }
    if (st === 'reload' && A.rp) { const q = A.rp; x += q[0]; y += q[1]; z += q[2]; rx += q[3]; ry += q[4]; rz += q[5]; }
    // grenade throw and melee swing: the old view model rotated the gun about its own origin; the
    // body's aim assembly pivots at the shoulders, so big yaw/roll would swing a cut arm end into view
    if (A.tN > 0) { const dn = bump(0, .16, .72, A.tN); y -= dn * .06; rx -= dn * .18; rz -= dn * .16; x += dn * .035; }
    if (A.tM > 0) { const k = bump(0, .13, .42, A.tM); x -= k * .10; y += k * .04; z -= k * .12; ry += k * .48; rz += k * .35; rx += k * .12; }
    _qh.setFromEuler(_e.set(rx, ry, rz, 'YXZ'));
    _ph.copy(PIVOT).sub(_eye).applyQuaternion(_qh).add(_eye);
    _ph.x += x; _ph.y += y; _ph.z += z;
    this.aim.quaternion.copy(_qh).slerp(_qa, Aa);
    this.aim.position.copy(_ph).lerp(_pa, Aa);
    // ---- moving parts (bolt, pump, slide, magazine, shell) follow the Arsenal's own animation
    const am = A.m[cur];
    for (const k in slot.mv) {
      const o = slot.mv[k], q = am && am.mv[k]; if (!o || o.parent !== mount || !q) continue;
      if (k === 'shell') o.position.copy(q.position); else o.position.copy(q.position).sub(q.userData.p || _zero);
      o.rotation.copy(q.rotation); o.visible = q.visible;
    }
    // ---- muzzle flash + light in the main scene
    const F = gun.muzzle;
    this.mf.visible = A.mf.visible; this.mf.position.set(mount.position.x + F[0], mount.position.y + F[1], mount.position.z + F[2] - .035);
    this.mf.rotation.z = A.mf.rotation.z; this.mf.scale.copy(A.mf.scale);
    this.flash.position.set(mount.position.x + F[0], mount.position.y + F[1] + .03, mount.position.z + F[2]);
    this.flash.intensity = A.fl.intensity || 0;
  }
}

// The shared gait: hips, torso, head and both legs of a P_* rig, driven by a Player-shaped
// state (p, yaw, pitch, roll, v, sp, ph, on, slide, dead, eye...). st carries the smoothed
// animation state and leg angles, d the rig parts. av is true for a third-person avatar:
// the legs step sideways and the torso follows the crouched eye height. fp is true for the local
// first-person aim body: there the whole upper body must keep its standing offset under the
// camera, so the hips drop by the full eye drop and only the legs fold.
export function driveGait(dt, p, st, d, av, fp) {
  // The rig stays in authored local metres (its root is scaled by K for third-person avatars),
  // so world-space eye height, speeds and velocity are divided by K before driving the pose.
  const eyeY = (p.eye + (p.lift || 0) + (p.by || 0) + (p.dip || 0)) / K, sp = p.sp / K;
  const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), k = r => 1 - Math.exp(-dt * r);
  if (av) st.clock = (st.clock || 0) + (dt > 0 && dt < .25 ? dt : 0);
  // Rotating the view without translating: a third-person avatar has to step its feet
  // around under the new facing. Track the view's turn rate and advance an alternating
  // pivot-step phase by the angle actually turned, so quick turns take several steps and
  // a small correction is one short shuffle. Respawns and snapshot jumps are ignored.
  let turn = 0, tw = 0, dyaw = 0;
  if (av) {
    if (st.yaw === undefined) st.yaw = p.yaw;
    dyaw = p.yaw - st.yaw; dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw));
    st.yaw = p.yaw;
    if (!(dt > 1e-4) || Math.abs(dyaw) > 1) dyaw = 0;
    const rate = clamp(dyaw / dt, -6, 6);
    st.turnRate = (st.turnRate || 0) + (rate - (st.turnRate || 0)) * k(18);
    turn = st.turnRate;
    const slow = 1 - clamp((sp - .8) / 2.2, 0, 1);
    const want = clamp((Math.abs(turn) - .22) / 1.1, 0, 1) * slow * (p.on ? 1 : 0) * (p.slide > 0 ? 0 : 1) * (p.dead ? 0 : 1);
    st.pivot = (st.pivot || 0) + (want - (st.pivot || 0)) * k(15);
    tw = st.pivot;
    if (tw > .002) {
      // steps advance with the angle turned; once the turn stops, the step already in
      // the air finishes at the same cadence instead of freezing mid-lift
      const adv = Math.min(Math.abs(dyaw), 3.2 * dt) + (tw > .02 && dt > 0 ? Math.max(0, 1 - Math.abs(dyaw) / (1.2 * dt)) * 1.6 * dt : 0);
      st.tph = ((st.tph || 0) + adv / TURN_STEP) % 2;
    }
  }
  st.air += ((p.on ? 0 : 1) - st.air) * k(10);
  st.slide += ((p.slide > 0 ? clamp(p.slide / .55, 0, 1) : 0) - st.slide) * k(16);
  // Vertical travel drives the jump pose and the landing absorb. The smoothed vertical speed
  // tells a rising jump (tucked legs) from a fall (legs reaching for the ground); touching down
  // stores the impact as a decaying compression so the knees fold under the body and recover.
  let rise = 0, fall = 0, land = 0;
  if (av) {
    const vy = Number.isFinite(p.v?.y) ? clamp(p.v.y / K, -9, 9) : 0;
    if (st.wasAir && p.on) st.land = Math.max(st.land || 0, clamp(-(st.vy || 0) / 5, 0, 1));
    st.wasAir = !p.on;
    st.vy = (st.vy || 0) + (vy - (st.vy || 0)) * k(12);
    st.land = (st.land || 0) * Math.exp(-dt * 7);
    if (st.land < .002) st.land = 0;
    rise = clamp(st.vy / 5, 0, 1);
    fall = clamp(-st.vy / 6, 0, 1) * (p.on ? 0 : 1);
    land = st.land;
  }
  // the eye drops with crouch, slide, landing dip and camera bob; the hips follow most of it
  const dropG = av ? clamp((REST_EYE - eyeY) * (fp ? 1 : .62), 0, fp ? .70 : .43) : clamp((REST_EYE - eyeY) * .72, 0, .52);
  // The camera has a longer bob cycle than the avatar's footfalls. Derive both
  // legs from the same transmitted phase so they stay in time across clients.
  const phase = av ? p.ph * GAIT_PHASE : p.ph;
  const moving = clamp(sp / 4.7, 0, 1.5) * (p.on && p.slide <= 0 && !p.dead ? 1 : 0);
  if (av) st.move = lerp(st.move || 0, moving, k(23));
  const gait = av ? st.move : moving, gk = clamp(gait, 0, 1);
  // Keep the full walk stride down to a brisk pace (crouching and ADS walking move slower
  // than 4.7 m/s but still take full steps at a lower cadence); fade only as the feet stop.
  const amp = av ? clamp(gait * 4, 0, 1) : gk;
  // standing still: a slow breathing cycle (no leg swing) keeps the body from freezing
  let idle = 0;
  if (av) {
    const wantIdle = (1 - clamp(gait * 2.4, 0, 1)) * (1 - clamp(st.slide, 0, 1)) * (1 - clamp(st.air, 0, 1)) * (p.on && !p.dead ? 1 : 0);
    st.idle = (st.idle || 0) + (wantIdle - (st.idle || 0)) * k(8);
    idle = st.idle;
  }
  // strafing turns the hips toward the way the player is moving; backpedalling runs the cycle in reverse
  const vf = (-p.v.x * sy - p.v.z * cy) / K, vr = (p.v.x * cy - p.v.z * sy) / K, back = vf < -Math.max(.3, Math.abs(vr));
  // Positive yaw points left. Let the hips lead the step while the shoulders
  // stay on target. Backpedalling reverses the direction of foot travel.
  const heading = av ? Math.atan2(back ? vr : -vr, Math.max(.25, Math.abs(vf))) : back ? 0 : Math.atan2(vr, Math.max(vf, .25));
  st.steer += (clamp(heading, -.8, .8) * gk - st.steer) * k(12);
  // Stride length per mode from the sender's gait calibration (walk 1.72 m, sprint 2.35 m,
  // crouch 1.25 m). Half of the per-step distance is the boot's fore-aft travel (S), so the
  // stance foot moves backward exactly as far as the body advances and stays planted.
  const stride = p.crouch ? 1.25 : p.sprint ? 2.35 : 1.72;
  if (av) st.stride = st.stride > 0 ? lerp(st.stride, stride, k(10)) : stride;
  const S = av ? st.stride / (2 * GAIT_PHASE) * amp : .25 * gait;
  const h = (.07 + .07 * clamp(sp / 7.1, 0, 1)) * (av ? amp : gk), u = ((phase / 2) % 1 + 1) % 1;
  const ul = back && !av ? 1 - u : u, ur = (ul + .5) % 1;
  const fl = footPath(ul, S, h, st.fl), fr = footPath(ur, S, h, st.fr);
  // blend overrides: sliding throws both feet forward, jumping tucks them
  const sl = st.slide, ai = st.air;
  if (av) {
    // Turn each leg's sagittal plane toward the direction of travel. The yaw is measured in
    // the pelvis frame (which already carries the steering yaw), so a forward run stays at
    // zero, a strafe swivels the hips, and a backpedal steps behind without dragging the boot.
    const speed = Math.hypot(vr, vf);
    let legYaw = 0;
    if (speed > .05) {
      const cs = Math.cos(st.steer), sn = Math.sin(st.steer);
      legYaw = Math.atan2(-(vr * cs + vf * sn), vf * cs - vr * sn); // opposite the body's travel
    }
    st.legYaw = st.legYaw === undefined ? legYaw : st.legYaw + Math.atan2(Math.sin(legYaw - st.legYaw), Math.cos(legYaw - st.legYaw)) * k(22);
    d.ThighL.rotation.z = d.ThighR.rotation.z = 0;
    d.FootL.rotation.z = d.FootR.rotation.z = 0;
    fl.swing *= amp; fr.swing *= amp;
  }
  let zl = lerp(fl.z, -.34, sl), zr = lerp(fr.z, -.15, sl), ll = lerp(fl.lift, 0, sl), lr = lerp(fr.lift, 0, sl), swl = fl.swing * (1 - sl), swr = fr.swing * (1 - sl);
  if (av && !fp) {
    // A settled crouch plants one boot ahead of the hips and the other behind,
    // lowering the rear knee. Walking blends back to alternating steps.
    const settled = (1 - clamp(gait * 2.7, 0, 1)) * (1 - sl) * (1 - ai) * (p.dead ? 0 : 1);
    const crouch = clamp((REST_EYE - p.eye / K) / .66, 0, 1);
    zl = lerp(zl, lerp(-.055, -.32, crouch), settled);
    zr = lerp(zr, lerp(.045, .30, crouch), settled);
  }
  if (av && tw > .002) {
    // alternate the boots: each half cycle one lifts and shuffles forward while the
    // other carries the pivot, then they swap. Bigger/faster turns step wider and higher.
    const tu = ((st.tph || 0) / 2) % 1, power = clamp(Math.abs(turn) / 3, 0, 1);
    turnStep(tu, .095 + .035 * power, .07 + .02 * power, _tfl);
    turnStep((tu + .5) % 1, .095 + .035 * power, .07 + .02 * power, _tfr);
    zl += _tfl.z * tw; zr += _tfr.z * tw;
    ll += _tfl.lift * tw; lr += _tfr.lift * tw;
    swl += _tfl.swing * tw; swr += _tfr.swing * tw;
  }
  if (land > 0) { zl -= .05 * land; zr += .035 * land; }
  if (av) {
    // rising tucks the lead knee and lifts the trailing heel; falling lets both legs reach down
    zl = lerp(zl, -.10 - .06 * rise + .07 * fall, ai);
    zr = lerp(zr, .08 - .04 * fall, ai);
    ll = lerp(ll, .07 + .06 * rise - .06 * fall, ai);
    lr = lerp(lr, .10 + .07 * rise - .07 * fall, ai);
  } else {
    zl = lerp(zl, -.12, ai); zr = lerp(zr, .05, ai); ll = lerp(ll, .07, ai); lr = lerp(lr, .11, ai);
  }
  // the hips sit as low as the lower foot needs, so both shoes stay on the ground; landing
  // compresses the knees and idle breathing sinks the pelvis a few millimetres under fixed boots
  const breath = av ? (1 - Math.cos((st.clock || 0) * 1.7)) * .0035 * idle : 0;
  let hipY = lerp(Math.min(HIP_Y - dropG, reach(zl, ll), reach(zr, lr)), HIP_Y - .05, ai);
  hipY -= .075 * land + breath;
  const drop = HIP_Y - hipY;
  const cg = Math.cos(phase * Math.PI) * gk;
  // the pelvis trails the view slightly during a pivot while the shoulders stay on target
  const plead = av ? -clamp(turn * .07, -.30, .30) * tw : 0, hipYaw = st.steer + plead - cg * .07;
  // the hips roll with the camera around the hip pivot (rolling the root at the feet would swing
  // the body sideways relative to the eye during slides and strafes)
  d.Hips.position.set(0, HIPS_Y - drop, .005); d.Hips.rotation.set(0, hipYaw, (p.roll || 0) - cg * .028);
  // slide the torso down with the eye so the collar keeps its standing clearance under the camera;
  // counter the hip steer so the vest stays square to the view while strafing
  d.Torso.position.y = d.Torso.userData.y0 - clamp(REST_EYE - eyeY - drop, 0, av ? (fp ? .18 : .08) : TORSO_SLIDE);
  d.Torso.rotation.y = -hipYaw;
  if (d.Head) d.Head.rotation.x = p.pitch || 0;
  solveLeg(hipY, ANKLE_Y + ll, ANKLE_Z + zl, st.L); solveLeg(hipY, ANKLE_Y + lr, ANKLE_Z + zr, st.R);
  const toe = av ? -.30 * fall * ai : 0;
  const leg = (side, o, swing) => {
    const thigh = d['Thigh' + side], shin = d['Shin' + side], foot = d['Foot' + side];
    // Swinging the pelvis around the travel line must not drag planted boots with it:
    // cancel the pelvis twist and pivot trail at each hip in third person, keeping the
    // leg-plane yaw that aims the stride along the direction of travel.
    if (av) { thigh.rotation.order = 'YXZ'; thigh.rotation.y = (st.legYaw || 0) - plead + cg * .07; } else thigh.rotation.y = 0;
    thigh.rotation.x = o.thigh; shin.rotation.x = o.shin;
    foot.rotation.x = -(o.thigh + o.shin) - .32 * swing + toe;
  };
  leg('L', st.L, swl); leg('R', st.R, swr);
}
