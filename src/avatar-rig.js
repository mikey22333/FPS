// Keep the original weighted skin intact while the shared gait drives simple controls.
// The arm solver works in body metres, so avatar scale and network coordinates never
// change the length of an upper arm or forearm.
import * as THREE from 'three';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const identity = new THREE.Quaternion();
const a = V(), b = V(), c = V(), d = V(), q = new THREE.Quaternion(), parent = new THREE.Quaternion();

export function gaitControls() {
  const root = new THREE.Group(), parts = {};
  const add = (name, parent, x = 0, y = 0, z = 0) => {
    const node = parts[name] = new THREE.Group();
    node.name = 'Control_' + name; node.position.set(x, y, z); parent.add(node);
    return node;
  };
  const hips = add('Hips', root, 0, .95, .005), torso = add('Torso', hips);
  torso.userData.y0 = 0;
  add('Head', torso, 0, .533, .037);
  for (const [side, sign] of [['L', -1], ['R', 1]]) {
    const thigh = add('Thigh' + side, hips, sign * .134, -.071, -.004);
    const shin = add('Shin' + side, thigh, 0, -.411, .005);
    add('Foot' + side, shin, sign * .015, -.365, .028);
  }
  return { root, parts };
}

export class AvatarRig {
  constructor(template) {
    this.model = clone(template);
    this.bones = {}; this.rest = {};
    this.model.updateMatrixWorld(true);
    this.model.traverse(o => {
      if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; }
      if (!o.isBone) return;
      this.bones[o.name] = o;
      this.rest[o.name] = {
        position: o.position.clone(), quaternion: o.quaternion.clone(),
        worldPosition: o.getWorldPosition(V()), worldQuaternion: o.getWorldQuaternion(new THREE.Quaternion()),
      };
    });
    for (const [name, bone] of Object.entries(this.bones)) {
      const curl = bone.userData.gripQuaternionLocal;
      if (curl) bone.quaternion.copy(this.rest[name].quaternion).multiply(new THREE.Quaternion().fromArray(curl));
    }
    const controls = gaitControls();
    this.controls = controls.root; this.parts = controls.parts;
    this.arms = {};
    for (const [side, name] of [['L', 'Left'], ['R', 'Right']]) {
      const shoulder = this.rest[name + 'Arm'].worldPosition, elbow = this.rest[name + 'ForeArm'].worldPosition;
      const wrist = this.rest[name + 'Hand'].worldPosition;
      this.arms[side] = {
        name, upper: shoulder.distanceTo(elbow), lower: elbow.distanceTo(wrist),
        upperAxis: elbow.clone().sub(shoulder).normalize(), lowerAxis: wrist.clone().sub(elbow).normalize(),
        grip: new THREE.Quaternion().fromArray(this.bones[name + 'Hand'].userData.gripQuaternion),
        wrist: V().fromArray(this.bones[name + 'Hand'].userData.wristWeaponPosition),
        error: 0, target: V(), actual: V(), elbow: V(),
      };
    }
    this.frame = new THREE.Quaternion(); this.inverse = new THREE.Matrix4();
  }
  // Apply a body-space orientation, cancelling all skeleton parent rotations.
  orient(name, rotation) {
    const bone = this.bones[name];
    q.copy(this.frame).multiply(rotation).multiply(this.rest[name].worldQuaternion);
    bone.parent.getWorldQuaternion(parent).invert();
    bone.quaternion.copy(parent).multiply(q); bone.updateMatrixWorld(true);
  }
  setWorldQuaternion(name, rotation) {
    const bone = this.bones[name];
    bone.parent.getWorldQuaternion(parent).invert();
    bone.quaternion.copy(parent).multiply(this.frame).multiply(rotation);
    bone.updateMatrixWorld(true);
  }
  body() {
    const { Hips, Torso, Head } = this.parts;
    this.model.getWorldQuaternion(this.frame);
    this.model.updateWorldMatrix(true, true);
    this.inverse.copy(this.model.matrixWorld).invert();
    const hip = this.bones.Hips;
    hip.position.copy(this.rest.Hips.position).add(a.copy(Hips.position).sub(b.set(0, .95, .005)));
    this.orient('Hips', Hips.quaternion);
    for (const [name, t] of [['Spine', 1 / 3], ['Spine1', 2 / 3], ['Spine2', 1]]) {
      const rotation = identity.clone().slerp(Torso.quaternion, t).premultiply(Hips.quaternion);
      this.orient(name, rotation);
    }
    this.bones.Spine.position.copy(this.rest.Spine.position);
    // A small settling motion at the waist accompanies the lowered pelvis.
    a.set(0, Torso.position.y, 0).applyQuaternion(this.frame).applyQuaternion(this.bones.Hips.getWorldQuaternion(q).invert());
    this.bones.Spine.position.add(a);
    this.bones.Spine.updateMatrixWorld(true);
    this.orient('Head', q.copy(Hips.quaternion).multiply(Torso.quaternion).multiply(Head.quaternion).clone());
    for (const [side, name] of [['L', 'Left'], ['R', 'Right']]) {
      const thigh = Hips.quaternion.clone().multiply(this.parts['Thigh' + side].quaternion);
      this.orient(name + 'UpLeg', thigh);
      const shin = thigh.clone().multiply(this.parts['Shin' + side].quaternion);
      this.orient(name + 'Leg', shin);
      this.orient(name + 'Foot', shin.multiply(this.parts['Foot' + side].quaternion));
    }
    this.model.updateMatrixWorld(true);
  }
  // Solve S-E-W analytically, with an outward and downward elbow pole.
  arm(side, wrist, handQuaternion, pole) {
    const rig = this.arms[side], { name, upper, lower } = rig;
    const S = this.bones[name + 'Arm'].getWorldPosition(a).applyMatrix4(this.inverse).clone();
    const dir = b.subVectors(wrist, S), distance = dir.length();
    dir.normalize();
    const reach = THREE.MathUtils.clamp(distance, Math.abs(upper - lower) + .002, upper + lower - .002);
    const along = (upper * upper - lower * lower + reach * reach) / (2 * reach);
    const height = Math.sqrt(Math.max(0, upper * upper - along * along));
    const bend = c.copy(pole).addScaledVector(dir, -pole.dot(dir));
    if (bend.lengthSq() < 1e-8) {
      const axis = Math.abs(dir.x) < Math.abs(dir.y)
        ? (Math.abs(dir.x) < Math.abs(dir.z) ? a.set(1, 0, 0) : a.set(0, 0, 1))
        : (Math.abs(dir.y) < Math.abs(dir.z) ? a.set(0, 1, 0) : a.set(0, 0, 1));
      bend.crossVectors(dir, axis);
    }
    bend.normalize();
    const E = rig.elbow.copy(S).addScaledVector(dir, along).addScaledVector(bend, height);
    const W = rig.actual.copy(S).addScaledVector(dir, reach);
    rig.target.copy(wrist); rig.error = W.distanceTo(wrist);
    this.orient(name + 'Arm', q.setFromUnitVectors(rig.upperAxis, d.subVectors(E, S).normalize()).clone());
    this.orient(name + 'ForeArm', q.setFromUnitVectors(rig.lowerAxis, d.subVectors(W, E).normalize()).clone());
    this.setWorldQuaternion(name + 'Hand', handQuaternion);
  }
}
