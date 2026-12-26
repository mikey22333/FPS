import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { assetURL } from './textures.js';

// Visual replacement for the first person model. Keep the original visible
// until the imported scene has loaded and has usable bounds.
export function loadVandalVisual(slot) {
  const original = slot.o.children[0];
  const moving = Object.values(slot.mv);
  new GLTFLoader().load(assetURL('vandal.glb'), gltf => {
    const model = gltf.scene;
    const bounds = new THREE.Box3().setFromObject(model);
    const size = bounds.getSize(new THREE.Vector3());
    if (bounds.isEmpty() || !Number.isFinite(size.length()) || size.length() === 0) return;
    const fit = new THREE.Group();
    fit.add(model);
    if (size.x > size.y && size.x > size.z) fit.rotation.y = Math.PI / 2;
    else if (size.y > size.z) fit.rotation.x = Math.PI / 2;
    const rotated = new THREE.Box3().setFromObject(fit);
    original.geometry.computeBoundingBox();
    const target = original.geometry.boundingBox;
    const targetSize = target.getSize(new THREE.Vector3());
    const rotatedSize = rotated.getSize(new THREE.Vector3());
    const scale = Math.max(targetSize.x, targetSize.y, targetSize.z) /
      Math.max(rotatedSize.x, rotatedSize.y, rotatedSize.z);
    // Leave more room in the first person view for the model and hands.
    fit.scale.setScalar(scale * 0.85);
    const center = new THREE.Box3().setFromObject(fit).getCenter(new THREE.Vector3());
    fit.position.copy(target.getCenter(new THREE.Vector3()).sub(center));
    fit.position.add(new THREE.Vector3(0.018, -0.012, -0.045));
    slot.o.add(fit);
    original.visible = false;
    moving.forEach(mesh => { mesh.visible = false; });
  }, undefined, error => console.warn('Could not load imported model', error));
}
