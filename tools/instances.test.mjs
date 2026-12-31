import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { FLORA } from '../src/flora.js';
import { InstanceBatch } from '../src/instances.js';

const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4()); // [-1,1] on each axis

function part(xs) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial(), xs.length);
  xs.forEach((x, i) => mesh.setMatrixAt(i, new THREE.Matrix4().makeTranslation(x, 0, 0)));
  return mesh;
}

test('visible instances retain their paint and all attached parts; shadows recover the originals', () => {
  const body = part([-5, 0, 2]), trim = part([-6, -1, 1]);
  for (let i = 0; i < 3; i++) body.setColorAt(i, new THREE.Color(i, 0, 0));
  const original = body.instanceMatrix.array.slice();
  const batch = new InstanceBatch([body, trim]);
  batch.update(view);
  assert.equal(body.count, 2); // trim at x=1 keeps the second vehicle body at x=2
  assert.equal(trim.count, 2);
  assert.equal(body.instanceMatrix.array[12], 0);
  assert.equal(trim.instanceMatrix.array[12], -1);
  assert.equal(body.instanceColor.array[0], 1);
  assert.equal(body.instanceColor.array[3], 2);
  const version = body.instanceMatrix.version;
  batch.update(view);
  assert.equal(body.instanceMatrix.version, version);
  batch.update(null);
  assert.equal(body.count, 3);
  assert.deepEqual(body.instanceMatrix.array, original);
  assert.equal(body.instanceColor.array[0], 0);
});

test('wind-blown foliage stays visible; changing LOD candidates replaces even equal-size sets', () => {
  const leaves = part([1.9, -1.9, 3]);
  leaves.geometry.setAttribute('sway', new THREE.Float32BufferAttribute([1], 1));
  const batch = new InstanceBatch([leaves]);
  batch.candidates = [0, 2];
  batch.update(view);
  assert.equal(leaves.count, 1);
  batch.candidates = [1];
  batch.update(view);
  assert.ok(leaves.instanceMatrix.array[12] < 0);
  batch.candidates = [];
  batch.update(view);
  assert.equal(leaves.visible, false);
  batch.candidates = [0];
  batch.update(view);
  assert.equal(leaves.visible, true);
  assert.ok(leaves.instanceMatrix.array[12] > 0);
});

test('grass stays rooted and walkable at both detail levels', () => {
  const grass = FLORA.tuft;
  assert.equal(grass.r, 0);
  for (const seed of [3, 10, 17]) {
    const near = grass.near(seed).leaf, far = grass.far(seed).leaf;
    assert.ok(far.index.count < near.index.count);
    for (const geo of [near, far]) {
      const { position, normal, sway, ao } = geo.attributes;
      geo.computeBoundingBox();
      const root = geo.boundingBox.min.y;
      assert.ok(root <= 0 && geo.boundingBox.max.y > 0);
      for (let i = 0; i < position.count; i++) {
        const n = new THREE.Vector3().fromBufferAttribute(normal, i);
        assert.ok(n.y > 0 && Math.abs(n.length() - 1) < 1e-5);
        if (position.getY(i) === root) {
          assert.equal(sway.getX(i), 0);
          assert.ok(ao.getX(i) < 1);
        } else assert.ok(sway.getX(i) > 0);
      }
    }
  }
});
