import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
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
// separate moving parts a model may ship, and the procedural mover each replaces
const MOVERS = [['Bolt', 'bolt'], ['Pump', 'pump'], ['Shell', 'shell']];

// A fitted gun reparents its moving nodes. Give each rig independent transforms
// while sharing the parsed model, static geometry, textures and materials.
const guns = new Map();
function gunModel(file) {
  if (!guns.has(file)) {
    const model = new GLTFLoader().loadAsync(assetURL(file)).catch(error => {
      guns.delete(file);
      throw error;
    });
    guns.set(file, model);
  }
  return guns.get(file).then(gltf => gltf.scene.clone(true));
}

// A glTF node with several primitives imports as a Group of meshes, so bake
// every mesh under it into slot.o space (fit is still unparented while this
// runs, hence matrixWorld == the future slot.o-local matrix).
function bakeNode(node) {
  const src = [];
  if (node.isMesh) src.push(node);
  else node.traverse(o => { if (o.isMesh) src.push(o); });
  if (!src.length) return null;
  if (src.length === 1) {
    const geo = src[0].geometry.clone();
    geo.applyMatrix4(src[0].matrixWorld);
    return new THREE.Mesh(geo, src[0].material);
  }
  const grp = new THREE.Group();
  for (const m of src) {
    const geo = m.geometry.clone();
    geo.applyMatrix4(m.matrixWorld);
    grp.add(new THREE.Mesh(geo, m.material));
  }
  return grp;
}

export function loadGunVisual(slot, file) {
  const original = slot.o.children[0];
  const moving = Object.values(slot.mv);
  return gunModel(file).then(model => {
    const an = {};
    model.traverse(o => { if (ANCH.includes(o.name) || MOVERS.some(m => m[0] === o.name)) an[o.name] = o; });
    if (!an.grip) { console.warn(file, 'is missing anchor empties'); return; }
    const fit = new THREE.Group();
    fit.rotation.x = Math.PI / 2;          // undo the exporter's y-up axis swap
    fit.add(model);
    fit.updateMatrixWorld(true);
    const gp = new THREE.Vector3();
    an.grip.getWorldPosition(gp);
    fit.position.copy(slot.R).sub(gp);      // grip anchor -> right hand anchor
    fit.updateMatrixWorld(true);            // fit still unparented: child matrices
    if (slot.tip && an.muzzle) an.muzzle.getWorldPosition(slot.tip);
    const lp = new THREE.Vector3();         // are exactly their future slot.o-local ones
    an.hand_l.getWorldPosition(lp);
    if (lp.distanceTo(slot.L) > 0.02) {
      console.warn(file, 'hand_l anchor off by', lp.distanceTo(slot.L).toFixed(4));
    }
    // moving parts: bake game-space geometry and replace the procedural movers
    for (const [node, key] of MOVERS) {
      if (!an[node] || !slot.mv[key]) continue;
      const nb = bakeNode(an[node]);
      if (nb) {
        nb.userData.p = new THREE.Vector3();
        slot.o.add(nb);
        slot.mv[key] = nb;
        an[node].removeFromParent();
      } else console.warn(file, node, 'node has no mesh');
    }
    slot.o.add(fit);
    original.visible = false;
    moving.forEach(m => { m.visible = false; });
  }).catch(error => console.warn('Could not load imported model', error));
}

// The pistol ships three separate nodes (static frame, recoiling slide,
// dropping magazine) so each one is baked into slot.o space individually:
// the slide/mag become the weapon's movers (rest transform at the origin,
// which is what cycle()/doReload() assume), the frame replaces the
// procedural body.
export function loadPistolVisual(slot) {
  const original = slot.o.children[0];
  const moving = Object.values(slot.mv);
  return gunModel('pistol.glb').then(model => {
    const an = {}, part = {};
    model.traverse(o => {
      if (ANCH.includes(o.name)) an[o.name] = o;
      if (o.name === 'Pistol' || o.name === 'Slide' || o.name === 'Mag') part[o.name] = o;
    });
    if (!an.grip) { console.warn('pistol.glb is missing anchor empties'); return; }
    const fit = new THREE.Group();
    fit.rotation.x = Math.PI / 2;          // undo the exporter's y-up axis swap
    fit.add(model);
    fit.updateMatrixWorld(true);
    const gp = new THREE.Vector3();
    an.grip.getWorldPosition(gp);
    fit.position.copy(slot.R).sub(gp);      // grip anchor -> right hand anchor
    fit.updateMatrixWorld(true);
    if (slot.tip && an.muzzle) an.muzzle.getWorldPosition(slot.tip);
    const lp = new THREE.Vector3();
    an.hand_l.getWorldPosition(lp);
    if (lp.distanceTo(slot.L) > 0.02) {
      console.warn('pistol.glb hand_l anchor off by', lp.distanceTo(slot.L).toFixed(4));
    }
    const bake = bakeNode;                  // -> slot.o local space (fit unparented)
    if (part.Pistol) slot.o.add(bake(part.Pistol));
    for (const [node, key] of [['Slide', 'slide'], ['Mag', 'mag']]) {
      if (!part[node] || !slot.mv[key]) continue;
      const m = bake(part[node]);
      if (!m) { console.warn('pistol.glb', node, 'node has no mesh'); continue; }
      m.userData.p = new THREE.Vector3();   // rest() copies this; anim writes absolute
      slot.o.add(m);
      slot.mv[key] = m;
    }
    original.visible = false;
    moving.forEach(m => { m.visible = false; });
  }).catch(error => console.warn('Could not load imported model', error));
}

// Character first-person arms: swat_arms.glb ships one node per hand pose, each authored
// in hand-local space (origin = the weapon's R / L anchor, sleeve reaching back toward
// the camera) with the same layout as the procedural GN.hand(). Every node is baked into
// a single multi-material mesh and dropped onto the rig's existing right / left hand
// slots, so all hand animation (reload, pump, bolt, grenade throw) keeps working as is.
export function loadArinArms(ar, src = 'swat_arms.glb') {
  if (ar.armSrc === src) return; ar.armSrc = src;
  if (ar.arms?.[src]) { useArms(ar, ar.arms[src]); return; }
  new GLTFLoader().load(assetURL(src), gltf => {
    const model = gltf.scene;
    const fit = new THREE.Group();
    fit.rotation.x = Math.PI / 2;          // undo the exporter's y-up axis swap
    fit.add(model);
    fit.updateMatrixWorld(true);
    const arms = {};
    model.traverse(o => {
      if (!o.name || !o.name.startsWith('Arm')) return;
      const geos = [], mats = [];
      o.traverse(m => {
        if (!m.isMesh) return;
        const geo = m.geometry.clone();
        geo.applyMatrix4(m.matrixWorld);
        geos.push(geo); mats.push(m.material);
      });
      if (!geos.length) return;
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, true);
      if (!merged) { console.warn(src, o.name, 'primitives could not be merged'); return; }
      arms[o.name] = { geo: merged, mat: geos.length === 1 ? mats[0] : mats };
    });
    if (!arms.ArmR || !arms.ArmL_fore || !arms.ArmL_cup) { console.warn(src, 'is missing arm nodes'); return; }
    (ar.arms ||= {})[src] = arms;
    if (ar.armSrc === src) useArms(ar, arms);
  }, undefined, error => console.warn('Could not load character arms', error));
}
function useArms(ar, arms) {
  const set = (mesh, a) => { if (!mesh || !a) return; mesh.geometry = a.geo; mesh.material = a.mat; };
  for (const k in ar.m) {
    const m = ar.m[k];
    set(m.r, (k === 'pistol' && arms.ArmR_pistol) || arms.ArmR);
    set(m.l, arms['ArmL_' + m.g.Lk] || arms.ArmL_fore);
  }
  set(ar.gl, arms.ArmL_cup);
}

// Complete assembled gun for a dropped world pickup, in gun-local space (metres, -z forward,
// y up) and centred on its bounding box so it can spin in place. The whole GLB scene is kept
// intact (frame, slide, magazine, pump, bolt, shell sit in their authored rest poses), unlike
// the view-model loaders which lift moving nodes out onto separate rigs. Every call returns a
// clone sharing the parsed geometry, textures and materials.
const propGuns = new Map();
export function loadGunProp(file) {
  if (!propGuns.has(file)) {
    propGuns.set(file, gunModel(file).then(model => {
      model.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = false; } });
      const fit = new THREE.Group();
      fit.name = 'GunProp_' + file.replace('.glb', '');
      fit.rotation.x = Math.PI / 2;          // undo the exporter's y-up axis swap
      fit.add(model);
      fit.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(fit), c = box.getCenter(new THREE.Vector3());
      fit.position.copy(c).negate();         // local origin -> middle of the gun
      fit.updateMatrixWorld(true);
      return fit;
    }).catch(error => { propGuns.delete(file); throw error; }));
  }
  return propGuns.get(file).then(fit => fit.clone(true));
}

export function loadVandalVisual(slot) { loadGunVisual(slot, 'vandal.glb'); }
export function loadSniperVisual(slot) { loadGunVisual(slot, 'sniper.glb'); }
export function loadShotgunVisual(slot) { loadGunVisual(slot, 'shotgun.glb'); }
