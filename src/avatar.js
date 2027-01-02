// Multiplayer bodies retain the original weighted skin. Both wrists follow weapon
// anchors through two-bone IK, keeping shoulders attached during every pose.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetURL } from './textures.js';
import { charById, driveGait, GAIT_PHASE, GUNS } from './character.js';
import { AvatarRig } from './avatar-rig.js';
import { loadGunVisual, loadPistolVisual } from './vandal-visual.js';
import { ORDER, ARMS } from './weapons.js';
import { K } from './scale.js';

const bodies = new Map();
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp;
const pulse = (t, a, b, c) => THREE.MathUtils.smoothstep(t, a, b) * (1 - THREE.MathUtils.smoothstep(t, b, c));
// Trigger position is beside the shoulder. A support grip near the rear of the
// carbine handguard gives the left elbow room to bend across the plate carrier.
const HOLD = {
  carbine: { origin: [.20, 1.48, -.30], support: [0, -.052, -.12], blade: [.55, .65] },
  shotgun: { origin: [.18, 1.50, -.27], support: [-.006, -.028, -.214], blade: [.85, .98] },
  sniper: { origin: [.18, 1.47, -.30], support: [-.006, -.040, -.11], blade: [.60, .70] },
  pistol: { origin: [.12, 1.46, -.40], support: [-.012, -.052, .050], blade: [.25, .35] },
};
const refGrip = { R: V(0, -.030, .062), L: V(0, -.052, -.262) };
const v = V(), wrist = V(), offset = V(), pole = V(), hand = new THREE.Quaternion(), euler = new THREE.Euler();

export class PlayerAvatar {
  constructor(G) {
    this.G = G; this.root = new THREE.Group(); this.root.name = 'RemotePlayer';
    this.root.visible = false; G.S.add(this.root);
    this.ready = false; this.id = null; this.parts = {};
    this.guns = {}; this.wkey = null;
    this.st = { air: 0, slide: 0, steer: 0, L: { thigh: 0, shin: 0 }, R: { thigh: 0, shin: 0 }, fl: {}, fr: {} };
    this.resetPose(); this.load(charById(G.opt?.char).id);
  }
  load(id) {
    const c = charById(id); if (this.id === c.id) return;
    this.id = c.id; this.ready = false;
    const file = c.remote;
    if (!bodies.has(file)) bodies.set(file, new GLTFLoader().loadAsync(assetURL(file)));
    bodies.get(file).then(gltf => {
      if (this.id !== c.id) return;
      this.rig = new AvatarRig(gltf.scene); this.parts = this.rig.parts;
      const body = this.body = new THREE.Group(); body.scale.setScalar(K);
      body.add(this.rig.model);
      this.aim = new THREE.Group(); this.aim.name = 'WeaponPose';
      body.add(this.aim); this.shoulders = V(0, 0, 0);
      this.root.clear(); this.root.add(body);
      this.guns = {}; this.wkey = null;
      for (const k of ORDER) {
        const def = GUNS[k], wrap = new THREE.Group();
        wrap.name = 'Weapon_' + k;
        wrap.add(new THREE.Object3D());
        const mv = {};
        for (const n of def.movers || []) { const ph = new THREE.Object3D(); ph.visible = false; wrap.add(ph); mv[n] = ph; }
        wrap.visible = false; this.aim.add(wrap);
        this.guns[k] = { wrap, mv, tip: V(...def.muzzle), loaded: false };
      }
      this.setWeapon(ORDER[0]); this.resetPose(); this.ready = true;
      this.G.R?.compileAsync?.(body, this.G.C, this.G.S)?.catch?.(() => {});
    }).catch(error => { bodies.delete(file); this.id = null; console.warn('Could not load avatar', error); });
  }
  setWeapon(k) {
    if (!this.guns[k]) k = ORDER[0];
    this.wkey = k;
    const gun = this.guns[k];
    if (!gun.loaded) {
      gun.loaded = true;
      const def = GUNS[k];
      const slot = { o: gun.wrap, mv: gun.mv, tip: gun.tip, R: V(...def.R), L: V(...(k === 'carbine' ? [0, -.052, -.262] : def.L)) };
      gun.loading = def.pistol ? loadPistolVisual(slot) : loadGunVisual(slot, def.file);
    }
    for (const key in this.guns) this.guns[key].wrap.visible = key === k;
  }
  resetPose() {
    this.fall = this.run = this.ads = this.reload = this.reloadTime = this.swap = 0;
    this.fired = Infinity; this.shotDir = null;
    if (this.st) {
      this.st.air = this.st.slide = this.st.steer = this.st.move = 0;
      this.st.turnRate = this.st.pivot = this.st.tph = 0; this.st.yaw = undefined;
      this.st.vy = this.st.land = this.st.idle = this.st.stride = 0; this.st.wasAir = false; this.st.legYaw = undefined;
    }
  }
  fire(k, dir) {
    this.fired = 0; this.shotDir = dir; this.shotKey = k;
    if (this.ready && this.wkey !== k) this.setWeapon(k);
  }
  muzzle(out) { const gun = this.guns[this.wkey]; return gun.wrap.localToWorld(out.copy(gun.tip)); }
  upperBody(dt, s) {
    const { Torso, Head } = this.parts, w = ARMS[this.wkey], hold = HOLD[this.wkey];
    const t = this.fired, firing = t < .12 && !s.dead;
    const ease = (value, target, speed) => value + (target - value) * (1 - Math.exp(-speed * dt));
    this.run = ease(this.run, s.sprint && s.on && !s.slide && !s.dead ? Math.min(1, s.sp / (6 * K)) : 0, 12);
    this.ads = ease(this.ads, s.ads && !s.dead ? 1 : 0, 17);
    this.reload = ease(this.reload, s.reload && !s.dead && !firing ? 1 : 0, 14);
    this.reloadTime = s.reload ? this.reloadTime + dt : 0;
    this.swap = Math.max(0, this.swap - dt * 5);
    const step = Math.PI * s.ph * GAIT_PHASE, stride = Math.min(1, this.st.move), steady = 1 - this.ads * .85;
    const bob = Math.sin(2 * step) * stride, sway = Math.cos(step) * stride;
    const kick = s.dead ? 0 : Math.exp(-t * 19) * w.flash;
    const crouch = clamp((1.64 - s.eye / K) / .66, 0, 1);
    const st = this.st, idle = st.idle || 0, clock = st.clock || 0, land = st.land || 0, air = st.air || 0;
    // lean into the run, crouch, slide, jump and landing compression; a little idle breath sways the vest
    const lean = -.18 * this.run - .67 * crouch + .22 * st.slide + .02 * bob - .13 * land - .05 * air
      + .010 * idle * Math.sin(clock * 1.0);
    Torso.rotation.order = 'YXZ'; Torso.rotation.x = lean + .025 * kick;
    const blade = lerp(...hold.blade, this.ads);
    Torso.rotation.y -= blade;
    // roll into a strafe, follow the stride and shift weight gently while breathing
    Torso.rotation.z = .075 * st.steer + .018 * sway + .010 * idle * Math.sin(clock * .8);
    const d = this.shotDir, weight = firing ? 1 - THREE.MathUtils.smoothstep(t, .045, .12) : 0;
    const delta = weight ? Math.atan2(-d.x, -d.z) - s.yaw : 0;
    const yaw = Math.atan2(Math.sin(delta), Math.cos(delta)) * weight;
    const pitch = weight ? lerp(s.pitch, Math.asin(clamp(d.y, -1, 1)), weight) : s.pitch;
    // the neck keeps the head level against torso roll so the gaze stays on target
    Head.rotation.set(clamp(pitch - lean, -1.0, 1.15), blade + clamp(yaw, -.65, .65), -Torso.rotation.z * .55, 'YXZ');
    const ready = Math.max(this.ads, weight), lower = (.48 * (1 - ready) + this.run * .14 + this.swap * .35 + this.reload * .32) * (1 - weight);
    this.aim.quaternion.setFromEuler(euler.set(clamp(pitch, -1.20, 1.20) - lower + .065 * kick + steady * .018 * bob - .05 * land,
      clamp(yaw, -.65, .65) + steady * sway * .016, -.32 * this.reload + .06 * this.run, 'YXZ'));
    const drop = .95 - this.parts.Hips.position.y - Torso.position.y;
    const origin = v.fromArray(hold.origin);
    origin.y += .055 * ready - drop - .12 * crouch - .08 * (1 - ready) - .04 * this.run;
    origin.z += .034 * kick; origin.y += .008 * bob;
    // procedural weapon life: breathing floats the rifle with the chest, a landing compresses the hold
    origin.x += .0035 * idle * Math.sin(clock * .9);
    origin.y += .0025 * idle * Math.sin(clock * 1.7) - .028 * land;
    this.shoulders.copy(origin); this.shoulders.z -= .034 * kick;
    this.aim.position.copy(origin);
    const mv = this.guns[this.wkey].mv;
    if (mv.slide) mv.slide.position.z = .03 * pulse(t, 0, .025, .085);
    if (mv.pump) mv.pump.position.z = .095 * pulse(t, .2, .34, .56);
    if (mv.bolt) {
      mv.bolt.position.z = w.scope ? .085 * pulse(t, .4, .56, .86) : .045 * pulse(t, 0, .025, .08);
      mv.bolt.rotation.z = w.scope ? .9 * pulse(t, .24, .36, 1.05) : 0;
    }
    const load = this.reload * pulse(this.reloadTime / w.rl % 1, .06, .37, .82);
    if (mv.mag) mv.mag.position.y = -.18 * load;
    this.rig.body();
    const gunQ = this.aim.quaternion;
    for (const side of ['R', 'L']) {
      const arm = this.rig.arms[side];
      const anchor = side === 'R' ? GUNS[this.wkey].R : hold.support;
      offset.copy(arm.wrist).sub(refGrip[side]);
      wrist.fromArray(anchor).add(offset);
      if (side === 'L') {
        wrist.z += mv.pump?.position.z || 0;
        if (this.wkey === 'pistol') wrist.x -= .01;
        const reach = this.reload * pulse(this.reloadTime / w.rl % 1, .06, .30, .78);
        wrist.lerp(offset.set(-.11, -.39, .13), reach);
      }
      wrist.applyQuaternion(gunQ).add(this.aim.position);
      hand.copy(gunQ).multiply(arm.grip);
      pole.set(side === 'R' ? 1 : -1, -.85, -.32);
      this.rig.arm(side, wrist, hand, pole);
    }
    this.fired += dt;
  }
  update(dt, s) {
    if (!this.ready) return;
    if (this.fall && !s.dead) this.resetPose();
    this.root.visible = true;
    this.fall += ((s.dead ? 1 : 0) - this.fall) * (1 - Math.exp(-dt * 9));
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
  t.slide = p.slide || 0; t.lift = p.lift || 0; t.by = p.by || 0; t.dip = p.dip || 0; t.v.y = p.v.y || 0;
  // clone the vector fields so the orbit/planar updates above never write back into the hook
  if (G.avfix) Object.assign(t, G.avfix, G.avfix.v ? { v: { ...G.avfix.v } } : null, G.avfix.p ? { p: { ...G.avfix.p } } : null);
  av.update(dt, t);
}
