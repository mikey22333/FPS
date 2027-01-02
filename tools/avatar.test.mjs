import assert from 'node:assert/strict';
import test from 'node:test';
import fs from 'node:fs';
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { AvatarRig } from '../src/avatar-rig.js';
import { PlayerAvatar } from '../src/avatar.js';
import { K } from '../src/scale.js';

// Exercise the shipped skin and production pose code without a browser or GPU.
// Only image decoding is omitted. Geometry, bone extras and bind matrices remain intact.
globalThis.ProgressEvent ??= class ProgressEvent {
  constructor(type, values) { this.type = type; Object.assign(this, values); }
};

function asset(name) {
  const bytes = fs.readFileSync(new URL('../assets/' + name, import.meta.url));
  const jsonLength = bytes.readUInt32LE(12);
  const document = JSON.parse(bytes.subarray(20, 20 + jsonLength));
  document.buffers[0].uri = 'data:application/octet-stream;base64,' + bytes.subarray(28 + jsonLength).toString('base64');
  delete document.images; delete document.textures; delete document.samplers;
  document.materials = document.materials.map(m => ({
    name: m.name, doubleSided: m.doubleSided,
    pbrMetallicRoughness: { metallicFactor: 0, roughnessFactor: .85 },
  }));
  return JSON.stringify(document);
}

const source = asset('swat_rig.glb');
const template = (await new GLTFLoader().parseAsync(source, '')).scene;
const vector = () => new THREE.Vector3();
const meshes = root => { const result = []; root.traverse(o => { if (o.isSkinnedMesh) result.push(o); }); return result; };
const near = (a, b, tolerance, message) => assert.ok(Math.abs(a - b) <= tolerance, `${message}: ${a} vs ${b}`);

const animatedFiles = ['swat_rig.glb', 'vandal.glb', 'shotgun.glb', 'sniper.glb', 'pistol.glb'];
const animatedAssets = Object.fromEntries(animatedFiles.map(file =>
  [file, 'data:model/gltf+json;base64,' + Buffer.from(file === 'swat_rig.glb' ? source : asset(file)).toString('base64')]));
async function loadAvatar(t) {
  const previous = globalThis.__ASSETS;
  globalThis.__ASSETS = { ...animatedAssets };
  t.after(() => { globalThis.__ASSETS = previous; });
  const logger = { warnings: [] }, warn = console.warn;
  console.warn = (...args) => logger.warnings.push(args.join(' '));
  t.after(() => { console.warn = warn; });
  const G = { S: new THREE.Scene(), opt: { char: 'swat' }, time: 2 };
  const avatar = new PlayerAvatar(G);
  await new Promise((resolve, reject) => {
    const start = Date.now();
    const poll = () => {
      if (avatar.ready) resolve();
      else if (Date.now() - start > 3000) reject(new Error('Avatar load timed out: ' + logger.warnings.join('; ')));
      else setTimeout(poll, 5);
    }; poll();
  });
  return avatar;
}
const walker = (extra = {}) => ({
  p: { x: 5, y: -2, z: 8 }, yaw: 0, pitch: 0, roll: 0, on: true, sp: 0, v: { x: 0, y: 0, z: 0 },
  ph: 0, slide: 0, dead: false, eye: 1.64 * K, weapon: 0, ...extra,
});

test('shipped SWAT skin retains its UVs, normalized weights and exact bind pose', () => {
  const rig = new AvatarRig(template);
  assert.equal(Object.keys(rig.bones).length, 65);
  assert.equal(meshes(rig.model).length, 2);
  let lowest = Infinity;
  for (const mesh of meshes(template)) {
    const geometry = mesh.geometry, weights = geometry.attributes.skinWeight;
    assert.equal(geometry.attributes.uv.count, geometry.attributes.position.count);
    for (let i = 0; i < weights.count; i++) {
      const sum = weights.getX(i) + weights.getY(i) + weights.getZ(i) + weights.getW(i);
      near(sum, 1, 2e-6, 'vertex weights sum to one');
      lowest = Math.min(lowest, geometry.attributes.position.getY(i));
    }
    for (let i = 0; i < mesh.skeleton.bones.length; i++) {
      const transform = mesh.skeleton.bones[i].matrixWorld.clone().multiply(mesh.skeleton.boneInverses[i]);
      const bone = mesh.skeleton.bones[i];
      for (let j = 0; j < 16; j++) near(transform.elements[j], j % 5 === 0 ? 1 : 0, 2e-5, bone.name + ' bind transform');
    }
  }
  near(lowest, 0, 1e-5, 'boots meet the ground in the rest asset');
  for (const side of ['L', 'R']) {
    const arm = rig.arms[side];
    assert.ok(arm.upper > .24 && arm.upper < .26);
    assert.ok(arm.lower > .24 && arm.lower < .26);
    near(arm.grip.length(), 1, 1e-6, 'authored grip quaternion');
  }
});

test('each cloned avatar owns its skeleton while sharing immutable mesh geometry', () => {
  const first = new AvatarRig(template), second = new AvatarRig(template);
  for (const name of Object.keys(first.bones)) assert.notEqual(first.bones[name], second.bones[name], name);
  const a = meshes(first.model)[0], b = meshes(second.model)[0];
  assert.equal(a.geometry, b.geometry);
  assert.notEqual(a.skeleton, b.skeleton);
  assert.ok(a.skeleton.bones.every(bone => first.bones[bone.name] === bone));
  assert.ok(b.skeleton.bones.every(bone => second.bones[bone.name] === bone));
  const original = second.bones.RightHand.quaternion.clone();
  first.bones.RightHand.rotation.x += .8;
  assert.ok(second.bones.RightHand.quaternion.equals(original));
});

test('two-bone arm IK reaches both grips under parent yaw, position and player scale', () => {
  const rig = new AvatarRig(template);
  const parent = new THREE.Group(); parent.position.set(12, -4, 8);
  parent.rotation.y = 1.1; parent.scale.setScalar(K); parent.add(rig.model);
  rig.body();
  for (const [side, x] of [['L', -.10], ['R', .22]]) {
    const wrist = new THREE.Vector3(x, 1.40, -.26);
    const grip = rig.arms[side].grip;
    rig.arm(side, wrist, grip, new THREE.Vector3(side === 'R' ? 1 : -1, -.85, -.32));
    const name = rig.arms[side].name;
    const actual = rig.bones[name + 'Hand'].getWorldPosition(vector()).applyMatrix4(rig.inverse);
    assert.ok(actual.distanceTo(wrist) < .002, side + ' wrist reaches grip');
    assert.ok(rig.arms[side].error < .002);
    const orientation = rig.bones[name + 'Hand'].getWorldQuaternion(new THREE.Quaternion());
    const expected = rig.frame.clone().multiply(grip);
    assert.ok(orientation.angleTo(expected) < 1e-5, side + ' glove keeps authored grip orientation');
  }
});

test('unreachable arm targets stay finite and retain original bone lengths', () => {
  const rig = new AvatarRig(template); rig.body();
  for (const side of ['L', 'R']) {
    const arm = rig.arms[side], name = arm.name;
    rig.arm(side, new THREE.Vector3(0, 1.5, -10), arm.grip, new THREE.Vector3(1, -.85, -.32));
    assert.ok(Number.isFinite(arm.error) && arm.error > 9);
    const shoulder = rig.bones[name + 'Arm'].getWorldPosition(vector());
    const elbow = rig.bones[name + 'ForeArm'].getWorldPosition(vector());
    const wrist = rig.bones[name + 'Hand'].getWorldPosition(vector());
    near(shoulder.distanceTo(elbow), arm.upper, 1e-5, 'upper arm retains length');
    near(elbow.distanceTo(wrist), arm.lower, 1e-5, 'forearm retains length');
    for (const bone of Object.values(rig.bones)) assert.ok(bone.matrixWorld.elements.every(Number.isFinite));
  }
});

test('arm IK handles a coincident wrist target and a pole parallel to the aim', () => {
  for (const side of ['L', 'R']) for (const kind of ['coincident', 'parallel', 'antiparallel']) {
    const rig = new AvatarRig(template); rig.body();
    const arm = rig.arms[side], name = arm.name;
    const shoulder = rig.bones[name + 'Arm'].getWorldPosition(vector()).applyMatrix4(rig.inverse);
    const pole = new THREE.Vector3(0, -1, 0);
    const target = shoulder.clone();
    if (kind !== 'coincident') target.addScaledVector(pole, kind === 'parallel' ? .3 : -.3);
    rig.arm(side, target, arm.grip, pole);
    const elbow = rig.bones[name + 'ForeArm'].getWorldPosition(vector());
    const actual = rig.bones[name + 'Hand'].getWorldPosition(vector());
    near(shoulder.distanceTo(elbow), arm.upper, 1e-5, kind + ' upper arm retains length');
    near(elbow.distanceTo(actual), arm.lower, 1e-5, kind + ' forearm retains length');
    assert.ok(actual.distanceTo(arm.actual) < .002, kind + ' reported solution matches hand');
    assert.ok(Number.isFinite(arm.error));
    assert.ok(arm.elbow.toArray().every(Number.isFinite));
    for (const bone of Object.values(rig.bones)) assert.ok(bone.matrixWorld.elements.every(Number.isFinite));
  }
});

test('remote pose updates keep wrists attached through weapon, stance and yaw changes', async t => {
  const previousAssets = globalThis.__ASSETS;
  globalThis.__ASSETS = {};
  for (const file of ['swat_rig.glb', 'vandal.glb', 'shotgun.glb', 'sniper.glb', 'pistol.glb']) {
    globalThis.__ASSETS[file] = 'data:model/gltf+json;base64,' + Buffer.from(file === 'swat_rig.glb' ? source : asset(file)).toString('base64');
  }
  t.after(() => { globalThis.__ASSETS = previousAssets; });
  const G = { S: new THREE.Scene(), opt: { char: 'swat' }, time: 2 };
  const avatar = new PlayerAvatar(G);
  await new Promise((resolve, reject) => {
    const start = Date.now();
    const poll = () => {
      if (avatar.ready) resolve();
      else if (Date.now() - start > 3000) reject(new Error('Avatar load timed out'));
      else setTimeout(poll, 5);
    }; poll();
  });
  const cases = [
    ['idle', {}], ['aim', { ads: true }],
    ['crouch', { crouch: true, eye: .98 * K, ads: true }],
    ['sprint', { sprint: true, sp: 7.1 * K, v: { x: 0, z: -7.1 * K }, ph: .15 }],
    ['strafe', { sp: 3 * K, v: { x: 3 * K, z: 0 }, ads: true, ph: .2 }],
    ['reload', { reload: true }], ['fire', { ads: true, fire: true }],
    ['jump', { on: false, sp: 3, eye: 1.64 * K }],
    ['slide', { slide: .7, eye: .98 * K }],
    ['look up', { pitch: 1.20, ads: true }], ['look down', { pitch: -1.20, ads: true }],
  ];
  let maxError = 0, worst = ''; const corrections = new Map();
  for (let weapon = 0; weapon < 4; weapon++) for (const yaw of [0, 1.2, -2.4]) for (const [label, extra] of cases) {
    const state = { p: { x: 5, y: -2, z: 8 }, yaw, pitch: 0, roll: 0, on: true, sp: 0, v: { x: 0, z: 0 }, ph: 0, slide: 0, dead: false, eye: 1.64 * K, weapon, ...extra };
    avatar.resetPose();
    for (let frame = 0; frame < 50; frame++) {
      if (state.sp) state.ph += state.sp / K / (state.sprint ? 2.35 : state.crouch ? 1.25 : 1.72) / 60;
      if (extra.fire && frame === 30) avatar.fire(['carbine', 'shotgun', 'sniper', 'pistol'][weapon],
        new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw)));
      avatar.update(1 / 60, state);
      if (extra.fire && frame === 30) assert.ok(avatar.aim.position.z - avatar.shoulders.z > .02, 'confirmed gunfire applies visible recoil');
      for (const arm of Object.values(avatar.rig.arms)) {
        if (arm.error > maxError) { maxError = arm.error; worst = `${label} weapon=${weapon} yaw=${yaw}`; }
        const key = `${label} weapon=${weapon} ${arm.name}`;
        corrections.set(key, Math.max(corrections.get(key) || 0, arm.error));
        const actual = avatar.rig.bones[arm.name + 'Hand'].getWorldPosition(vector()).applyMatrix4(avatar.rig.inverse);
        assert.ok(actual.distanceTo(arm.actual) < .002, 'solved wrist matches skinned skeleton');
      }
      for (const bone of Object.values(avatar.rig.bones)) assert.ok(bone.matrixWorld.elements.every(Number.isFinite), label + ' has finite bone matrices');
    }
    const muzzle = avatar.muzzle(vector());
    assert.ok(muzzle.toArray().every(Number.isFinite), 'weapon muzzle remains a valid effect origin');
    for (const mesh of meshes(avatar.rig.model)) {
      mesh.skeleton.update();
      for (let i = 0; i < mesh.geometry.attributes.position.count; i += 1024) {
        assert.ok(mesh.getVertexPosition(i, vector()).toArray().every(Number.isFinite), 'deformed skin remains finite');
      }
    }
  }
  t.diagnostic(`largest wrist reach correction ${maxError.toFixed(4)}m in ${worst}`);
  for (let weapon = 0; weapon < 4; weapon++) {
    const values = [...corrections].filter(([key]) => key.includes(`weapon=${weapon}`)).sort((a, b) => b[1] - a[1]);
    t.diagnostic(`weapon ${weapon}: ${values[0][0]}, ${values[0][1].toFixed(4)}m`);
  }
  for (const [key, value] of [...corrections].sort((a, b) => b[1] - a[1]).slice(0, 8)) t.diagnostic(`${key} correction ${value.toFixed(4)}m`);
  assert.ok(maxError < .02, `hands stay on weapon within 2cm, worst ${maxError.toFixed(3)}m in ${worst}`);
});

test('procedural gait plants the support boot across walk, strafe, backpedal, crouch and sprint', async t => {
  const avatar = await loadAvatar(t);
  const dt = 1 / 60, foot = side => avatar.rig.bones[side + 'Foot'].getWorldPosition(vector());
  function measure(label, { speed, stride, vx = 0, vz = 0, sprint = false, crouch = false }) {
    avatar.resetPose();
    const state = walker({
      sp: speed, sprint, crouch, eye: crouch ? .98 * K : 1.64 * K, v: { x: vx, y: 0, z: vz },
    });
    const start = { x: state.p.x, z: state.p.z };
    let previous = null, previousLift = [0, 0], slip = 0, contact = 0, samples = 0;
    for (let frame = 0; frame < 200; frame++) {
      state.p.x += vx * dt; state.p.z += vz * dt;
      state.ph += (speed / K) / stride * dt;
      avatar.update(dt, state);
      const current = [foot('Left'), foot('Right')];
      const lift = [avatar.st.fl.lift, avatar.st.fr.lift];
      if (frame >= 80 && previous) for (let side = 0; side < 2; side++) {
        if (lift[side] === 0 && previousLift[side] === 0) {
          slip += Math.hypot(current[side].x - previous[side].x, current[side].z - previous[side].z);
          contact += dt; samples++;
        }
      }
      previous = current.map(point => point.clone()); previousLift = lift;
    }
    const travelled = Math.hypot(state.p.x - start.x, state.p.z - start.z);
    const slipSpeed = slip / contact;
    t.diagnostic(`${label}: support slip ${slipSpeed.toFixed(2)} m/s over ${samples} frames, travelled ${travelled.toFixed(1)}m`);
    assert.ok(travelled > 2, `${label} actually moved`);
    assert.ok(samples > 80, `${label} sampled planted boots (${samples} frames)`);
    assert.ok(slipSpeed < .35, `${label} support boot stays planted (${slipSpeed.toFixed(2)} m/s slip)`);
  }
  measure('walk', { speed: 4.7 * K, stride: 1.72, vz: -4.7 * K });
  measure('backpedal', { speed: 4.7 * K, stride: 1.72, vz: 4.7 * K });
  measure('strafe right', { speed: 4.7 * K, stride: 1.72, vx: 4.7 * K });
  measure('strafe left', { speed: 4.7 * K, stride: 1.72, vx: -4.7 * K });
  measure('diagonal', { speed: Math.hypot(3, 3) * K, stride: 1.72, vx: 3 * K, vz: -3 * K });
  measure('crouch walk', { speed: 2.3 * K, stride: 1.25, vz: -2.3 * K, crouch: true });
  measure('sprint', { speed: 7.1 * K, stride: 2.35, vz: -7.1 * K, sprint: true });
});

test('idle breathing and strafe lean animate the torso while both boots stay planted', async t => {
  const avatar = await loadAvatar(t);
  const dt = 1 / 60, state = walker();
  const foot = side => avatar.rig.bones[side + 'Foot'].getWorldPosition(vector());
  for (let frame = 0; frame < 60; frame++) avatar.update(dt, state);
  const baseFoot = [foot('Left').y, foot('Right').y];
  let pitchMin = Infinity, pitchMax = -Infinity, rollMin = Infinity, rollMax = -Infinity;
  let hipMin = Infinity, hipMax = -Infinity, footDeviation = 0;
  for (let frame = 0; frame < 240; frame++) {
    avatar.update(dt, state);
    const torso = avatar.parts.Torso.rotation;
    pitchMin = Math.min(pitchMin, torso.x); pitchMax = Math.max(pitchMax, torso.x);
    rollMin = Math.min(rollMin, torso.z); rollMax = Math.max(rollMax, torso.z);
    hipMin = Math.min(hipMin, avatar.parts.Hips.position.y); hipMax = Math.max(hipMax, avatar.parts.Hips.position.y);
    footDeviation = Math.max(footDeviation, Math.abs(foot('Left').y - baseFoot[0]), Math.abs(foot('Right').y - baseFoot[1]));
  }
  t.diagnostic(`idle torso pitch ${(pitchMax - pitchMin).toFixed(3)} rad, roll ${(rollMax - rollMin).toFixed(3)} rad, hip ${((hipMax - hipMin) * K).toFixed(3)}m, boots ${footDeviation.toFixed(4)}m`);
  assert.ok(avatar.st.idle > .95, 'idle weight settles in');
  assert.ok(pitchMax - pitchMin > .01 && rollMax - rollMin > .008, 'idle breathing is visible in the torso');
  assert.ok(hipMax - hipMin > .003 && hipMax - hipMin < .012, 'breathing gently lowers and lifts the pelvis');
  assert.ok(footDeviation < .002, `idle boots remain planted (${footDeviation.toFixed(4)}m)`);

  // steady strafe right: torso rolls into the movement while the neck keeps the head level
  avatar.resetPose();
  const strafe = walker({ sp: 4.7 * K, v: { x: 4.7 * K, y: 0, z: 0 } });
  for (let frame = 0; frame < 90; frame++) {
    strafe.p.x += 4.7 * K * dt; strafe.ph += 4.7 / 1.72 * dt;
    avatar.update(dt, strafe);
  }
  const torsoRoll = avatar.parts.Torso.rotation.z, headRoll = avatar.parts.Head.rotation.z;
  t.diagnostic(`strafe right: steer ${avatar.st.steer.toFixed(2)}, torso roll ${torsoRoll.toFixed(3)}, head counter-roll ${headRoll.toFixed(3)}`);
  assert.ok(avatar.st.steer < -.6, 'hips lead into the strafe');
  assert.ok(torsoRoll < -.02, 'torso leans into the strafe');
  assert.ok(Math.abs(headRoll + torsoRoll * .55) < 1e-6, 'head counters most of the torso roll');
});

test('jump tucks on the rise, reaches on the fall and landing compresses then recovers', async t => {
  const avatar = await loadAvatar(t);
  const dt = 1 / 60, ground = -2, state = walker();
  const foot = side => avatar.rig.bones[side + 'Foot'].getWorldPosition(vector());
  for (let frame = 0; frame < 60; frame++) avatar.update(dt, state);
  const standingHip = avatar.parts.Hips.position.y;
  const footHeight = () => ((foot('Left').y + foot('Right').y) * .5 - state.p.y) / K;
  const standingFoot = footHeight();
  state.on = false; state.v.y = 6 * K;
  let riseFoot = -Infinity, fallFoot = Infinity, peak = 0, landed = -1;
  let landingHipDrop = 0, landingTorso = 0, recoveredDrop = 1, minAir = 1;
  for (let frame = 0; frame < 150; frame++) {
    if (!state.on) {
      state.v.y -= 17.5 * K * dt; state.p.y += state.v.y * dt;
      if (state.v.y <= 0 && state.p.y <= ground) { state.p.y = ground; state.v.y = 0; state.on = true; landed = frame; }
    }
    avatar.update(dt, state);
    for (const bone of Object.values(avatar.rig.bones)) assert.ok(bone.matrixWorld.elements.every(Number.isFinite), 'finite jump pose');
    if (!state.on) {
      peak = Math.max(peak, state.p.y - ground);
      minAir = Math.min(minAir, avatar.st.air);
      if (state.v.y > 1 * K) riseFoot = Math.max(riseFoot, footHeight());
      if (state.v.y < -1 * K) fallFoot = Math.min(fallFoot, footHeight());
    } else if (landed >= 0) {
      const since = frame - landed;
      if (since === 0) {
        landingHipDrop = (standingHip - avatar.parts.Hips.position.y) * K;
        landingTorso = avatar.parts.Torso.rotation.x;
      }
      if (since === 90) recoveredDrop = (standingHip - avatar.parts.Hips.position.y) * K;
    }
  }
  t.diagnostic(`jump peak ${peak.toFixed(2)}m, boots rise ${(riseFoot - standingFoot).toFixed(3)}m then reach ${(fallFoot - standingFoot).toFixed(3)}m, landing dip ${landingHipDrop.toFixed(3)}m, lean ${landingTorso.toFixed(2)}, recovered ${recoveredDrop.toFixed(4)}m`);
  assert.ok(peak > .4, 'jump leaves the ground');
  assert.ok(riseFoot - fallFoot > .03, 'rising legs tuck above the falling reach');
  assert.ok(minAir < .2, 'air blend reaches the jump pose');
  assert.ok(landingHipDrop > .03, 'landing compresses the knees');
  assert.ok(landingTorso < -.05, 'landing folds the torso forward');
  assert.ok(Math.abs(recoveredDrop) < .01, 'body recovers after the landing');
});

test('a stationary avatar lifts and alternates both legs while turning its view', async t => {
  const previousAssets = globalThis.__ASSETS;
  globalThis.__ASSETS = {};
  for (const file of ['swat_rig.glb', 'vandal.glb', 'shotgun.glb', 'sniper.glb', 'pistol.glb']) {
    globalThis.__ASSETS[file] = 'data:model/gltf+json;base64,' + Buffer.from(file === 'swat_rig.glb' ? source : asset(file)).toString('base64');
  }
  t.after(() => { globalThis.__ASSETS = previousAssets; });
  const G = { S: new THREE.Scene(), opt: { char: 'swat' }, time: 2 };
  const avatar = new PlayerAvatar(G);
  await new Promise((resolve, reject) => {
    const start = Date.now();
    const poll = () => {
      if (avatar.ready) resolve();
      else if (Date.now() - start > 3000) reject(new Error('Avatar load timed out'));
      else setTimeout(poll, 5);
    }; poll();
  });
  const state = {
    p: { x: 5, y: -2, z: 8 }, yaw: 0, pitch: 0, roll: 0, on: true, sp: 0, v: { x: 0, z: 0 },
    ph: 0, slide: 0, dead: false, eye: 1.64 * K, weapon: 0,
  };
  const footY = side => avatar.rig.bones[side + 'Foot'].getWorldPosition(vector()).y;
  for (let i = 0; i < 40; i++) avatar.update(1 / 60, state);
  const baseL = footY('Left'), baseR = footY('Right'), baseThighL = avatar.parts.ThighL.rotation.x, baseThighR = avatar.parts.ThighR.rotation.x;
  const thighL = () => Math.abs(avatar.parts.ThighL.rotation.x - baseThighL), thighR = () => Math.abs(avatar.parts.ThighR.rotation.x - baseThighR);
  // standing still with a fixed view plants both boots
  let idleDeviation = 0;
  for (let i = 0; i < 30; i++) {
    avatar.update(1 / 60, state);
    idleDeviation = Math.max(idleDeviation, Math.abs(footY('Left') - baseL), Math.abs(footY('Right') - baseR));
  }
  // turn 90 degrees in half a second (3.14 rad/s) without moving
  let liftL = 0, liftR = 0, peakL = -1, peakR = -1, legTravel = 0;
  for (let i = 0; i < 30; i++) {
    state.yaw = (Math.PI / 2) * (i + 1) / 30;
    avatar.update(1 / 60, state);
    const dl = footY('Left') - baseL, dr = footY('Right') - baseR;
    if (dl > liftL) { liftL = dl; peakL = i; }
    if (dr > liftR) { liftR = dr; peakR = i; }
    legTravel = Math.max(legTravel, thighL(), thighR());
  }
  // hold the new facing: the step finishes and both boots settle back on the ground
  let settle = 0;
  for (let i = 0; i < 90; i++) avatar.update(1 / 60, state);
  settle = Math.max(Math.abs(footY('Left') - baseL), Math.abs(footY('Right') - baseR));
  const liftWorldL = liftL / K, liftWorldR = liftR / K;
  t.diagnostic(`turn step lifts left ${liftWorldL.toFixed(3)}m right ${liftWorldR.toFixed(3)}m, peaks ${peakL}/${peakR}`);
  assert.ok(idleDeviation < .002, `no legs moving while standing still (${idleDeviation.toFixed(4)}m)`);
  assert.ok(liftWorldL > .02 && liftWorldR > .02, `both boots lift while turning (${liftWorldL.toFixed(3)}m, ${liftWorldR.toFixed(3)}m)`);
  assert.ok(Math.abs(peakL - peakR) >= 3, `left and right steps alternate (peaks at frame ${peakL} and ${peakR})`);
  assert.ok(legTravel > .08, `thighs swing while turning (${legTravel.toFixed(3)} rad)`);
  assert.ok(settle < .004, `boots return to the ground after the turn (${settle.toFixed(4)}m)`);
});
