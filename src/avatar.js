// Third-person player avatars: what every other player sees — the complete SWAT body
// (swat_full.glb: helmet, plate carrier, rifle-ready arms, legs) driven by the same
// gait code as the local first-person body, so walk, sprint, crouch, slide and jump
// stay identical between the two. A multiplayer connection will feed each remote
// player's state into update(); with ?remote a test player orbits the spawn so the
// avatar can be verified in game without a server.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetURL } from './textures.js';
import { charById, driveGait, GUNS } from './character.js';
import { loadGunVisual, loadPistolVisual } from './vandal-visual.js';
import { ORDER, ARMS } from './weapons.js';
import { K } from './scale.js';

const PARTS = /^P_(Hips|Torso|Head|Arm[LR]|Thigh[LR]|Shin[LR]|Foot[LR])$/;
// The joint transforms are independent, but peers wearing the same rigid body can
// share its immutable geometry, materials and textures.
const bodies = new Map();
// The rifle-ready pose was built around the carbine's weapon frame: the receiver sits at
// (0.08, 1.37, -0.17) in body space with both hands on the guns.js R / L anchors. WPOS is
// that origin relative to P_Torso (whose node origin sits at the hips, 0.95 up), and the
// frame's axes reproduce the view model's (-z forward, y up), so loadGunVisual drops the
// imported model straight onto the posed hands.
const WPOS = [.08, .42, -.175], FW = [.22, -.92, -.32];
const RGL = [0, -.030, .062], LGL = [0, -.052, -.262];   // guns.js carbine R / L anchors
const clamp = THREE.MathUtils.clamp;
const pulse = (t, a, b, c) => THREE.MathUtils.smoothstep(t, a, b) * (1 - THREE.MathUtils.smoothstep(t, b, c));
const correction = new THREE.Quaternion().setFromRotationMatrix(weaponFrame()).invert();
const pose = new THREE.Quaternion(), angles = new THREE.Euler();

function weaponFrame() {
  const f = new THREE.Vector3(-FW[0], FW[2], FW[1]).normalize();  // blender -> body: (x,y,z) -> (-x,z,y)
  const up = new THREE.Vector3(0, 1, 0).sub(f.clone().multiplyScalar(f.y)).normalize();
  return new THREE.Matrix4().makeBasis(f.clone().cross(up), up, f.clone().negate()).setPosition(...WPOS);
}

export class PlayerAvatar {
  constructor(G) {
    this.G = G; this.root = new THREE.Group(); this.root.name = 'RemotePlayer';
    this.root.visible = false; G.S.add(this.root);
    this.ready = false; this.id = null; this.parts = {};
    this.guns = {}; this.wkey = null;   // weapon mounts, currently visible weapon key
    this.resetPose();
    this.st = { air: 0, slide: 0, steer: 0, L: { thigh: 0, shin: 0 }, R: { thigh: 0, shin: 0 }, fl: { z: 0, lift: 0, swing: 0 }, fr: { z: 0, lift: 0, swing: 0 } };
    this.load(charById(G.opt?.char).id);
  }
  load(id) {
    const c = charById(id); if (this.id === c.id) return; this.id = c.id; this.ready = false;
    const full = c.body.replace(/_body\.glb$/, '_full.glb');
    if (!bodies.has(full)) bodies.set(full, new GLTFLoader().loadAsync(assetURL(full)));
    bodies.get(full).then(gltf => {
      if (this.id !== c.id) return;
      const root = gltf.scene.clone(true), parts = {};
      root.traverse(o => {
        if (!PARTS.test(o.name)) return;
        parts[o.name.slice(2)] = o;
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
      });
      for (const k of ['Hips', 'Torso', 'Head', 'ArmL', 'ArmR', 'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR']) if (!parts[k]) { console.warn(full, 'is missing', k); return; }
      parts.Torso.userData.y0 = parts.Torso.position.y;
      // Rotate arms and weapon together around the shoulders so the hands stay
      // on the grips while aiming, reloading, recoiling and running.
      const aim = this.aim = new THREE.Group();
      aim.position.copy(parts.ArmL.position).add(parts.ArmR.position).multiplyScalar(.5);
      this.shoulders = aim.position.clone();
      parts.Torso.add(aim);
      for (const arm of [parts.ArmL, parts.ArmR]) { arm.position.sub(aim.position); aim.add(arm); }
      this.guns = {}; this.wkey = null;
      for (const k of ORDER) {
        const def = GUNS[k], wrap = new THREE.Group();
        wrap.name = 'Weapon_' + k; wrap.matrixAutoUpdate = false;
        wrap.matrix.copy(weaponFrame()).setPosition(new THREE.Vector3(...WPOS).sub(aim.position));
        wrap.add(new THREE.Object3D());                    // placeholder child (children[0])
        const mv = {};
        for (const n of def.movers || []) { const ph = new THREE.Object3D(); ph.visible = false; wrap.add(ph); mv[n] = ph; }
        wrap.visible = false;
        aim.add(wrap);
        const tip = new THREE.Vector3(...def.muzzle).sub(new THREE.Vector3(...def.R)).add(new THREE.Vector3(...RGL));
        this.guns[k] = { wrap, mv, tip, loaded: false };
      }
      this.setWeapon(ORDER[0]);
      root.scale.setScalar(K);   // rig is authored in metres; K keeps the avatar the same size relative to the enlarged world
      this.root.clear(); this.root.add(root); this.parts = parts; this.ready = true;
      // Warm only the added rig, using the world's lights and environment.
      this.G.R?.compileAsync?.(root, this.G.C, this.G.S)?.catch?.(() => { });
    }).catch(e => { bodies.delete(full); this.id = null; console.warn('Could not load avatar', e); });
  }
  // Show the mount for weapon key k (one of ORDER). The pose's hands were built around the
  // carbine, so every gun seats on the same right-hand anchor.
  setWeapon(k) {
    if (!this.guns[k]) k = ORDER[0];
    this.wkey = k;
    const gun = this.guns[k];
    if (!gun.loaded) {
      gun.loaded = true;
      const slot = { o: gun.wrap, mv: gun.mv, tip: gun.tip, R: new THREE.Vector3(...RGL), L: new THREE.Vector3(...LGL) };
      if (GUNS[k].pistol) loadPistolVisual(slot); else loadGunVisual(slot, GUNS[k].file);
    }
    for (const key in this.guns) this.guns[key].wrap.visible = key === k;
  }
  resetPose() {
    this.fall = this.run = this.ads = this.reload = this.reloadTime = this.swap = 0;
    this.fired = Infinity; this.shotDir = null;
    if (this.st) this.st.air = this.st.slide = this.st.steer = this.st.move = 0;
  }
  fire(k, dir) {
    this.fired = 0; this.shotDir = dir; this.shotKey = k;
    if (this.ready && this.wkey !== k) this.setWeapon(k);
  }
  muzzle(out) {
    const gun = this.guns[this.wkey];
    return gun.wrap.localToWorld(out.copy(gun.tip));
  }
  upperBody(dt, s) {
    const { Torso, Hips, Head, ArmL } = this.parts, w = ARMS[this.wkey];
    const t = this.fired, firing = t < .12 && !s.dead;
    const ease = (v, target, speed) => v + (target - v) * (1 - Math.exp(-speed * dt));
    this.run = ease(this.run, s.sprint && s.on && !s.slide && !s.dead ? Math.min(1, s.sp / (6 * K)) : 0, 12);
    this.ads = ease(this.ads, s.ads && !s.dead ? 1 : 0, 17);
    this.reload = ease(this.reload, s.reload && !s.dead && !firing ? 1 : 0, 14);
    this.reloadTime = s.reload ? this.reloadTime + dt : 0;
    this.swap = Math.max(0, this.swap - dt * 5);
    const step = Math.PI * s.ph * 1.5, stride = Math.min(1, this.st.move), steady = 1 - this.ads * .85;
    const bob = Math.sin(2 * step) * stride, sway = Math.cos(step) * stride;
    const kick = s.dead ? 0 : Math.exp(-t * 19) * w.flash;
    const crouch = clamp((1.64 - s.eye / K) / .66, 0, 1);
    const lean = -.13 * this.run - .08 * crouch + .22 * this.st.slide + .025 * bob;
    Torso.rotation.order = 'YXZ'; Torso.rotation.x = lean + .035 * kick;
    Torso.rotation.z = -.05 * this.st.steer + .025 * sway;
    // A shot may arrive before the snapshot of a quick turn. Follow its direction
    // immediately, then blend back to the latest look pose along the shortest arc.
    const d = this.shotDir, weight = firing ? 1 - THREE.MathUtils.smoothstep(t, .045, .12) : 0;
    const delta = weight ? Math.atan2(-d.x, -d.z) - s.yaw : 0;
    const yaw = Math.atan2(Math.sin(delta), Math.cos(delta)) * weight;
    const pitch = weight ? s.pitch + (Math.asin(clamp(d.y, -1, 1)) - s.pitch) * weight : s.pitch;
    Head.rotation.x = clamp(pitch - lean, -.95, .95); Head.rotation.y = clamp(yaw, -.65, .65);
    const lower = (this.run * .29 + this.swap * .43 + this.reload * .24 + this.st.air * .10) * (1 - weight);
    const breath = Math.sin(this.G.time * 2.5 + this.root.position.x) * .008;
    pose.setFromEuler(angles.set(clamp(pitch, -1.25, 1.24) - lower + .095 * kick + steady * (.025 * bob + breath),
      clamp(yaw, -.85, .85) + steady * sway * .035, -.42 * this.reload + .10 * this.run + .02 * kick, 'YXZ'));
    // Remove the authored low-ready angle and cancel torso lean at the sights.
    this.aim.quaternion.copy(Hips.quaternion).multiply(Torso.quaternion).invert().multiply(pose).multiply(correction);
    this.aim.position.z = this.shoulders.z + .034 * kick;
    this.aim.position.y = this.shoulders.y + .045 * this.ads + .008 * bob;
    const mv = this.guns[this.wkey].mv;
    if (mv.slide) mv.slide.position.z = .03 * pulse(t, 0, .025, .085);
    if (mv.pump) mv.pump.position.z = .095 * pulse(t, .2, .34, .56);
    if (mv.bolt) {
      mv.bolt.position.z = w.scope ? .085 * pulse(t, .4, .56, .86) : .045 * pulse(t, 0, .025, .08);
      mv.bolt.rotation.z = w.scope ? .9 * pulse(t, .24, .36, 1.05) : 0;
    }
    const load = this.reload * pulse(this.reloadTime / w.rl % 1, .06, .37, .82);
    if (mv.mag) mv.mag.position.y = -.18 * load;
    ArmL.rotation.x = (this.wkey === 'pistol' ? -.75 : 0) - .4 * load - (mv.pump?.position.z || 0) * 1.5;
    this.fired += dt;
  }
  // s: a Player-shaped remote state — p, yaw, pitch, roll, v, sp, ph, on, slide, dead, eye, weapon
  update(dt, s) {
    if (!this.ready) return;
    if (this.fall && !s.dead) this.resetPose();
    this.root.visible = true;
    // dead players fall backwards onto the ground and stand back up on respawn
    this.fall = (this.fall || 0) + ((s.dead ? 1 : 0) - (this.fall || 0)) * (1 - Math.exp(-dt * 9));
    this.root.position.set(s.p.x, s.p.y, s.p.z);
    this.root.rotation.set(-this.fall * 1.45, s.yaw, 0, 'YXZ');
    const wk = this.fired < .12 ? this.shotKey : ORDER[s.weapon | 0] || ORDER[0];
    if (wk !== this.wkey) { this.setWeapon(wk); this.fired = Infinity; this.swap = 1; }
    driveGait(dt, s, this.st, this.parts, true);
    this.upperBody(dt, s);
  }
  hide() { this.root.visible = false; this.resetPose(); }
}

// ?remote: a test player orbiting the spawn at walking pace, standing in for a future
// multiplayer peer. The orbit centre is the player's position when play starts.
let test = null;
export function devRemote(G, dt) {
  const av = G.avatar, p = G.pl; if (!av || !p) return;
  if (!test) test = { p: { x: p.p.x, y: p.p.y, z: p.p.z }, cx: p.p.x, cz: p.p.z, a: Math.atan2(-Math.cos(p.yaw), -Math.sin(p.yaw)), sp: 4.7 * K, ph: 0, yaw: 0, pitch: 0, roll: 0, v: { x: 0, z: 0 }, on: true, slide: 0, dead: false, eye: 1.64 * K, lift: 0, by: 0, dip: 0 };
  const t = test, R = 5 * K;
  t.a += t.sp / R * dt;                                   // tangent speed = sp
  t.p.x = t.cx + Math.cos(t.a) * R; t.p.z = t.cz + Math.sin(t.a) * R;
  t.p.y = G.solid.floor(t.p.x, t.p.y + 1.2 * K, t.p.z, 6 * K).y;
  t.v.x = -Math.sin(t.a) * t.sp; t.v.z = Math.cos(t.a) * t.sp;
  t.yaw = Math.atan2(-t.v.x, -t.v.z);                     // forward is (-sin yaw, -cos yaw)
  t.ph += t.sp * dt / (1.72 * K);                         // same stride as Player.update
  // mirror the local body state so crouch, slide, jump and landing dips can be verified
  t.eye = p.eye; t.roll = p.roll || 0; t.pitch = p.pitch || 0; t.on = p.on; t.dead = !!p.dead;
  t.slide = p.slide || 0; t.lift = p.lift || 0; t.by = p.by || 0; t.dip = p.dip || 0;
  if (G.avfix) Object.assign(t, G.avfix);   // dev hook: force states the keyboard can't
  av.update(dt, t);
}
