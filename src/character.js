// Playable characters, and the first-person body the player sees when looking down.
// A character is a roster entry: menu card image, first-person body model (legs hanging
// off a hip pivot) and the arms model the weapon view model swaps in for its hands.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetURL } from './textures.js';

export const CHARS = [
  { id: 'swat', name: 'SWAT', tag: 'Tactical · Digital camo', card: 'char_swat.jpg', body: 'swat_body.glb', arms: 'swat_arms.glb' },
];
export const charById = id => CHARS.find(c => c.id === id) || CHARS[0];
export const cardURL = c => assetURL(c.card);

// Rig measurements of swat_body.glb (metres, feet on y = 0, facing -z):
// P_Hips at y 0.95 carries the pelvis mesh and the hip joints 0.071 below it, knee 0.411
// further down, ankle 0.365 below the knee. ANKLE_Y lifts the ankle so the boot soles
// (1.1 cm below the model origin) rest on the ground.
const L1 = .411, L2 = .365, LMAX = L1 + L2 - .002, HIP_Y = .879, ANKLE_Y = .114, ANKLE_Z = .0305, HIPS_Y = .95, REST_EYE = 1.64;
// The camera is the character's eyes: the model's eye sits EYE_OFF (8.5 cm) in front of the body
// axis, so the body root goes 8.5 cm behind the camera (fwd = -EYE_OFF along the view).  The head
// and arms are not part of the first-person body (the view model supplies the arms); the torso
// runs up to the collar, 10 cm under the standing eye, so looking down shows the player's own
// shoulders, collar, camo chest and plate carrier while looking forward shows none of it.
const EYE_OFF = .085, FWD = -EYE_OFF, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t;
// When the eye drops relative to the hips (crouch, slide, landing dip, bob) the torso slides down
// the rest of the way so the collar keeps its standing clearance under the camera: it never
// enters the forward view and never clips the near plane when looking straight down.
const TORSO_SLIDE = .52;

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
// Highest hip the leg can have with its foot at (z, lift) while the knee stays bent.
const reach = (z, lift) => ANKLE_Y + lift + Math.sqrt(Math.max(.0001, LMAX * LMAX - z * z));

export class CharacterBody {
  constructor(G) {
    this.G = G; this.root = new THREE.Group(); this.root.name = 'PlayerBody'; this.root.visible = false; G.S.add(this.root);
    this.ready = false; this.id = null; this.parts = {}; this.air = 0; this.slide = 0; this.steer = 0; this.fwd = FWD;
    this.L = { thigh: 0, shin: 0 }, this.R = { thigh: 0, shin: 0 };
    this.fl = { z: 0, lift: 0, swing: 0 }, this.fr = { z: 0, lift: 0, swing: 0 };
    this.load(charById(G.opt?.char).id);
  }
  reset() { this.air = this.slide = this.steer = 0; }
  load(id) {
    const c = charById(id); if (this.id === c.id) return; this.id = c.id; this.ready = false;
    new GLTFLoader().load(assetURL(c.body), gltf => {
      if (this.id !== c.id) return;
      const root = gltf.scene, parts = {};
      root.traverse(o => {
        if (!/^P_(Hips|Torso|Thigh[LR]|Shin[LR]|Foot[LR])$/.test(o.name)) return;
        parts[o.name.slice(2)] = o;
        if (o.isMesh) { o.castShadow = false; o.receiveShadow = false; o.frustumCulled = false; }
      });
      for (const k of ['Hips', 'Torso', 'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR']) if (!parts[k]) { console.warn(c.body, 'is missing', k); return; }
      parts.Torso.userData.y0 = parts.Torso.position.y;
      this.root.clear(); this.root.add(root); this.parts = parts; this.ready = true; this.id = c.id;
      this.G.R?.compileAsync?.(this.G.S, this.G.C)?.catch?.(() => { });
    }, undefined, e => console.warn('Could not load character body', e));
  }
  // p: the Player. Reads where the body is, how fast it moves and where the camera eye sits.
  update(dt, p) {
    const G = this.G, on = !!G.mode && G.state !== 'menu' && G.state !== 'load', eyeY = p.eye + (p.lift || 0) + (p.by || 0) + (p.dip || 0);
    // the camera drops inside the hips as the player goes down, so the body steps out of view there
    this.root.visible = on && this.ready && !(p.dead && eyeY < .62); if (!this.root.visible) return;
    const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), bx = p.bx || 0;
    // the camera is the eyes, so the body axis sits 8.5 cm behind it and sways with the view bob
    this.root.position.set(p.p.x - sy * this.fwd + cy * bx, p.p.y, p.p.z - cy * this.fwd - sy * bx);
    this.root.rotation.set(0, p.yaw, 0);
    driveGait(dt, p, this, this.parts, false);
  }
}

// The shared gait: hips, torso, head and both legs of a P_* rig, driven by a Player-shaped
// state (p, yaw, pitch, roll, v, sp, ph, on, slide, dead, eye...). st carries the smoothed
// animation state and leg angles, d the rig parts. av is true for a third-person avatar:
// its torso stays glued to the hips (the first-person collar slide exists only to keep the
// model out of the local camera) and the head pitches with the view.
export function driveGait(dt, p, st, d, av) {
  const eyeY = p.eye + (p.lift || 0) + (p.by || 0) + (p.dip || 0);
  const cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), k = r => 1 - Math.exp(-dt * r);
  st.air += ((p.on ? 0 : 1) - st.air) * k(10);
  st.slide += ((p.slide > 0 ? clamp(p.slide / .55, 0, 1) : 0) - st.slide) * k(16);
  // the eye drops with crouch, slide, landing dip and camera bob; the hips follow most of it
  const dropG = clamp((REST_EYE - eyeY) * .72, 0, .52);
  // walk cycle: one stride per 2 steps of the player's gait phase
  const gait = clamp(p.sp / 4.7, 0, 1.5) * (p.on && p.slide <= 0 && !p.dead ? 1 : 0), gk = clamp(gait, 0, 1);
  // strafing turns the hips toward the way the player is moving; backpedalling runs the cycle in reverse
  const vf = -p.v.x * sy - p.v.z * cy, vr = p.v.x * cy - p.v.z * sy, back = vf < -Math.max(.3, Math.abs(vr));
  st.steer += ((back ? 0 : clamp(Math.atan2(vr, Math.max(vf, .25)), -.8, .8) * gk) - st.steer) * k(12);
  const S = .25 * gait, h = (.07 + .07 * clamp(p.sp / 7.1, 0, 1)) * gk, u = ((p.ph / 2) % 1 + 1) % 1, ul = back ? 1 - u : u, ur = (ul + .5) % 1, fl = footPath(ul, S, h, st.fl), fr = footPath(ur, S, h, st.fr);
  // blend overrides: sliding throws both feet forward, jumping tucks them
  const sl = st.slide, ai = st.air;
  let zl = lerp(fl.z, -.34, sl), zr = lerp(fr.z, -.15, sl), ll = lerp(fl.lift, 0, sl), lr = lerp(fr.lift, 0, sl), swl = fl.swing * (1 - sl), swr = fr.swing * (1 - sl);
  zl = lerp(zl, -.12, ai); zr = lerp(zr, .05, ai); ll = lerp(ll, .07, ai); lr = lerp(lr, .11, ai);
  // the hips sit as low as the lower foot needs, so both shoes stay on the ground
  const hipY = lerp(Math.min(HIP_Y - dropG, reach(zl, ll), reach(zr, lr)), HIP_Y - .05, ai), drop = HIP_Y - hipY;
  const cg = Math.cos(p.ph * Math.PI) * gk;
  // the hips roll with the camera around the hip pivot (rolling the root at the feet would swing
  // the body sideways relative to the eye during slides and strafes)
  d.Hips.position.set(0, HIPS_Y - drop, .005); d.Hips.rotation.set(0, st.steer - cg * .07, (p.roll || 0) - cg * .028);
  // slide the torso down with the eye so the collar keeps its standing clearance under the camera;
  // counter the hip steer so the vest stays square to the view while strafing
  d.Torso.position.y = d.Torso.userData.y0 - (av ? 0 : clamp(REST_EYE - eyeY - drop, 0, TORSO_SLIDE));
  d.Torso.rotation.y = -(st.steer - cg * .07);
  if (d.Head) d.Head.rotation.x = p.pitch || 0;
  solveLeg(hipY, ANKLE_Y + ll, ANKLE_Z + zl, st.L); solveLeg(hipY, ANKLE_Y + lr, ANKLE_Z + zr, st.R);
  const leg = (side, o, swing) => {
    d['Thigh' + side].rotation.x = o.thigh; d['Shin' + side].rotation.x = o.shin;
    d['Foot' + side].rotation.x = -(o.thigh + o.shin) - .32 * swing;
  };
  leg('L', st.L, swl); leg('R', st.R, swr);
}
