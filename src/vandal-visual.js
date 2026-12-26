import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetURL } from './textures.js';

// Visual replacement for the first person model.
//
// assets/<gun>.glb is authored directly in viewmodel space (metres,
// -z forward, y up, origin at the receiver above the grip) with named
// empties at the game's own anchor points: grip (right hand), hand_l
// (left hand), sight (ADS line) and muzzle. The glTF exporter maps the
// Blender scene into y-up, so the root is rotated +90deg about X to
// restore every anchor to its exact game coordinate; the grip anchor is
// then snapped onto the weapon's right-hand anchor for a perfect match.
//
// If the file ships a separate 'Bolt' node it is lifted out of the fitted
// model and handed to the weapon rig instead: its transform is baked into
// the geometry (game space, origin at the receiver) so cycle()/doReload()
// animate it exactly like the procedural original.
const ANCH = ['grip', 'hand_l', 'sight', 'muzzle'];

export function loadGunVisual(slot, file) {
  const original = slot.o.children[0];
  const moving = Object.values(slot.mv);
  new GLTFLoader().load(assetURL(file), gltf => {
    const model = gltf.scene;
    const an = {};
    model.traverse(o => { if (ANCH.includes(o.name) || o.name === 'Bolt') an[o.name] = o; });
    if (!an.grip) { console.warn(file, 'is missing anchor empties'); return; }
    const fit = new THREE.Group();
    fit.rotation.x = Math.PI / 2;          // undo the exporter's y-up axis swap
    fit.add(model);
    fit.updateMatrixWorld(true);
    const gp = new THREE.Vector3();
    an.grip.getWorldPosition(gp);
    fit.position.copy(slot.R).sub(gp);      // grip anchor -> right hand anchor
    fit.updateMatrixWorld(true);            // fit still unparented: child matrices
    const lp = new THREE.Vector3();         // are exactly their future slot.o-local ones
    an.hand_l.getWorldPosition(lp);
    if (lp.distanceTo(slot.L) > 0.02) {
      console.warn(file, 'hand_l anchor off by', lp.distanceTo(slot.L).toFixed(4));
    }
    // bolt: bake game-space geometry and replace the procedural mover
    if (an.Bolt && slot.mv.bolt) {
      let bm = an.Bolt;
      if (!bm.isMesh) bm = bm.getObjectByProperty('isMesh', true);
      if (bm && bm.isMesh) {
        const geo = bm.geometry.clone();
        geo.applyMatrix4(bm.matrixWorld);   // -> slot.o local space
        const nb = new THREE.Mesh(geo, bm.material);
        nb.userData.p = new THREE.Vector3();
        slot.o.add(nb);
        slot.mv.bolt = nb;
        an.Bolt.removeFromParent();
      } else console.warn(file, 'Bolt node has no mesh');
    }
    slot.o.add(fit);
    original.visible = false;
    moving.forEach(m => { m.visible = false; });
  }, undefined, error => console.warn('Could not load imported model', error));
}

export function loadVandalVisual(slot) { loadGunVisual(slot, 'vandal.glb'); }
export function loadSniperVisual(slot) { loadGunVisual(slot, 'sniper.glb'); }
