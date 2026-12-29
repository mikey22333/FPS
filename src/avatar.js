// Third-person player avatars: what every other player sees — the complete SWAT body
// (swat_full.glb: helmet, plate carrier, rifle-ready arms, legs) driven by the same
// gait code as the local first-person body, so walk, sprint, crouch, slide and jump
// stay identical between the two. A multiplayer connection will feed each remote
// player's state into update(); with ?remote a test player orbits the spawn so the
// avatar can be verified in game without a server.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetURL } from './textures.js';
import { charById, driveGait } from './character.js';
import { loadGunVisual } from './vandal-visual.js';
import { K } from './scale.js';

const PARTS = /^P_(Hips|Torso|Head|Arm[LR]|Thigh[LR]|Shin[LR]|Foot[LR])$/;
// The rifle-ready pose was built around the carbine's weapon frame: the receiver sits at
// (0.08, 1.37, -0.17) in body space with both hands on the guns.js R / L anchors. WPOS is
// that origin relative to P_Torso (whose node origin sits at the hips, 0.95 up), and the
// frame's axes reproduce the view model's (-z forward, y up), so loadGunVisual drops the
// imported model straight onto the posed hands.
const WPOS = [.08, .42, -.175], FW = [.22, -.92, -.32];
const RGL = [0, -.030, .062], LGL = [0, -.052, -.262];   // guns.js carbine R / L anchors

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
    this.st = { air: 0, slide: 0, steer: 0, L: { thigh: 0, shin: 0 }, R: { thigh: 0, shin: 0 }, fl: { z: 0, lift: 0, swing: 0 }, fr: { z: 0, lift: 0, swing: 0 } };
    this.load(charById(G.opt?.char).id);
  }
  load(id) {
    const c = charById(id); if (this.id === c.id) return; this.id = c.id; this.ready = false;
    const full = c.body.replace(/_body\.glb$/, '_full.glb');
    new GLTFLoader().load(assetURL(full), gltf => {
      if (this.id !== c.id) return;
      const root = gltf.scene, parts = {};
      root.traverse(o => {
        if (!PARTS.test(o.name)) return;
        parts[o.name.slice(2)] = o;
        if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; }
      });
      for (const k of ['Hips', 'Torso', 'Head', 'ArmL', 'ArmR', 'ThighL', 'ShinL', 'FootL', 'ThighR', 'ShinR', 'FootR']) if (!parts[k]) { console.warn(full, 'is missing', k); return; }
      parts.Torso.userData.y0 = parts.Torso.position.y;
      // the rifle rides the torso in the frame the hands were posed around; the empty child
      // is what loadGunVisual hides in favour of the imported model
      const wrap = new THREE.Group(); wrap.name = 'Weapon'; wrap.matrixAutoUpdate = false;
      wrap.matrix.copy(weaponFrame()); wrap.add(new THREE.Object3D());
      parts.Torso.add(wrap);
      loadGunVisual({ o: wrap, mv: {}, R: new THREE.Vector3(...RGL), L: new THREE.Vector3(...LGL) }, 'vandal.glb');
      root.scale.setScalar(K);   // rig is authored in metres; K keeps the avatar the same size relative to the enlarged world
      this.root.clear(); this.root.add(root); this.parts = parts; this.ready = true;
      this.G.R?.compileAsync?.(this.G.S, this.G.C)?.catch?.(() => { });
    }, undefined, e => console.warn('Could not load avatar', e));
  }
  // s: a Player-shaped remote state — p, yaw, pitch, roll, v, sp, ph, on, slide, dead, eye
  update(dt, s) {
    if (!this.ready) return;
    this.root.visible = true;
    this.root.position.set(s.p.x, s.p.y, s.p.z);
    this.root.rotation.set(0, s.yaw, 0);
    driveGait(dt, s, this.st, this.parts, true);
  }
  hide() { this.root.visible = false; }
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
