import * as THREE from 'three';

// Three culls an InstancedMesh as a single object. For groups scattered around
// campus, test each placement and compact all its material parts together.
export class InstanceBatch {
  constructor(meshes, matrices, colors) {
    this.meshes = meshes;
    this.sources = meshes.map(mesh => ({
      matrix: matrices ?? mesh.instanceMatrix.array.slice(),
      color: mesh.instanceColor && (colors ?? mesh.instanceColor.array.slice()),
    }));
    const count = this.sources[0].matrix.length / 16;
    this.ids = new Int32Array(count);
    this.candidates = Array.from({ length: count }, (_, i) => i);
    this.count = -1;
    // Include the full movement envelope of the wind shader at storm strength:
    // max gust 3.4, x displacement .165, z displacement .117 per unit of sway.
    const bounds = new THREE.Box3(), matrix = new THREE.Matrix4();
    this.boxes = this.candidates.map(() => new THREE.Box3());
    for (const [j, mesh] of meshes.entries()) {
      const geo = mesh.geometry;
      if (!geo.boundingBox) geo.computeBoundingBox();
      const local = geo.boundingBox.clone().expandByScalar(.002);
      if (geo.attributes.sway) {
        let max = 0;
        for (const x of geo.attributes.sway.array) max = Math.max(max, Math.abs(x));
        local.expandByVector(new THREE.Vector3(.57 * max, 0, .40 * max));
      }
      for (let i = 0; i < count; i++) {
        matrix.fromArray(this.sources[j].matrix, i * 16);
        this.boxes[i].union(bounds.copy(local).applyMatrix4(matrix));
      }
    }
  }

  // A null frustum restores all candidates for the sun's independent shadow pass.
  update(frustum) {
    let count = 0, dirty = this.count < 0;
    for (const i of this.candidates) {
      if (frustum && !frustum.intersectsBox(this.boxes[i])) continue;
      if (this.ids[count] !== i) dirty = true;
      this.ids[count++] = i;
    }
    if (!dirty && count === this.count) return;
    this.count = count;
    for (let j = 0; j < this.meshes.length; j++) {
      const mesh = this.meshes[j], src = this.sources[j];
      mesh.count = count;
      mesh.visible = count > 0;
      if (!count) continue;
      this.write(mesh.instanceMatrix, src.matrix);
      if (src.color) this.write(mesh.instanceColor, src.color);
    }
  }

  write(attribute, src) {
    const dst = attribute.array, n = attribute.itemSize;
    for (let i = 0; i < this.count; i++) {
      const offset = this.ids[i] * n;
      for (let k = 0; k < n; k++) dst[i * n + k] = src[offset + k];
    }
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, this.count * n);
    attribute.needsUpdate = true;
  }
}
