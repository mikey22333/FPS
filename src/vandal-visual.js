import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetURL } from './textures.js';

// Visual replacement for the first person model.
//
// assets/vandal.glb is authored directly in viewmodel space (metres,
// -z forward, y up, origin at the receiver above the grip) with named
// empties at the game's own anchor points: grip (right hand), hand_l
// (left hand), sight (ADS line) and muzzle. The glTF exporter maps the
// Blender scene into y-up, so the root is rotated +90deg about X to
// restore every anchor to its exact game coordinate; the grip anchor is
// then snapped onto the weapon's right-hand anchor for a perfect match.
const ANCH = ['grip', 'hand_l', 'sight', 'muzzle'];

export function loadVandalVisual(slot) {
  const original = slot.o.children[0];
  const moving = Object.values(slot.mv);
  new GLTFLoader().load(assetURL('vandal.glb'), gltf => {
    const model = gltf.scene;
    const an = {};
    model.traverse(o => { if (ANCH.includes(o.name)) an[o.name] = o; });
    if (!an.grip) { console.warn('vandal.glb is missing anchor empties'); return; }
    const fit = new THREE.Group();
    fit.rotation.x = Math.PI / 2;          // undo the exporter's y-up axis swap
    fit.add(model);
    fit.updateMatrixWorld(true);
    const gp = new THREE.Vector3();
    an.grip.getWorldPosition(gp);
    fit.position.copy(slot.R).sub(gp);      // grip anchor -> right hand anchor
    fit.updateMatrixWorld(true);
    const lp = new THREE.Vector3();
    an.hand_l.getWorldPosition(lp);
    if (lp.distanceTo(slot.L) > 0.02) {
      console.warn('vandal hand_l anchor off by', lp.distanceTo(slot.L).toFixed(4));
    }
    slot.o.add(fit);
    original.visible = false;
    moving.forEach(m => { m.visible = false; });
  }, undefined, error => console.warn('Could not load imported model', error));
}
