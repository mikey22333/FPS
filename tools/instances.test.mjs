import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import { turnBlur } from '../src/arcane.js';
import { FLORA, uv } from '../src/flora.js';
import { InstanceBatch } from '../src/instances.js';
import { HT, RAD, STEP } from '../src/player.js';
import { MOODS, Sky } from '../src/sky.js';
import { Solid } from '../src/solid.js';
import { wind } from '../src/wind.js';
import { collisionSoup } from '../src/world.js';

const view = new THREE.Frustum().setFromProjectionMatrix(new THREE.Matrix4()); // [-1,1] on each axis

test('turn blur ramps with angular speed and clears immediately on slow or suspended frames', () => {
  const out = new THREE.Vector3(), dt = 1 / 60;
  const look = degrees => new THREE.Vector2(THREE.MathUtils.degToRad(degrees) * dt, 0);
  for (const [turn, time] of [[look(0), dt], [look(90), dt], [look(360), 0], [null, dt]]) {
    turnBlur(out, look(180), dt, 1920, 1080);
    assert.ok(out.z > 0 && out.z < .68);
    turnBlur(out, turn, time, 1920, 1080);
    assert.deepEqual(out.toArray(), [0, 0, 0]);
  }
});

test('turn blur follows diagonal input in pixels, independent of frame rate, with a capped radius', () => {
  const out = new THREE.Vector3(), direction = new THREE.Vector2(-.8, .6);
  for (const fps of [30, 60, 120]) {
    turnBlur(out, direction.clone().multiplyScalar(Math.PI / fps), 1 / fps, 1920, 1080);
    assert.ok(Math.abs(out.x * 1920 + 2) < 1e-6);
    assert.ok(Math.abs(out.y * 1080 - 1.5) < 1e-6);
    assert.ok(Math.abs(out.z - .34) < 1e-6);
  }
  turnBlur(out, direction, 1 / 60, 3840, 2160);
  assert.ok(Math.hypot(out.x * 3840, out.y * 2160) <= 4);
  assert.equal(out.z, .68);
});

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

test('the breeze follows the sky clock, pauses and gives way to the Monsoon storm', () => {
  const sky = new Sky(null, new THREE.Scene());
  let t = 0;
  for (const mood of ['morning', 'monsoon', 'evening']) {
    sky.m = MOODS[mood];
    let low = Infinity, high = 0;
    for (let i = 0; i < 600; i++) {
      const before = wind.drift.value;
      t += .04;
      sky.tick(t);
      const force = wind.strength.value;
      assert.equal(wind.time.value, t);
      assert.equal(wind.storm.value, mood === 'monsoon');
      if (mood === 'monsoon') {
        assert.equal(force, 2.4);
        assert.equal(wind.drift.value, 0);
      } else {
        assert.ok(force >= .43 && force <= 1.2);
        assert.ok(Math.abs(wind.drift.value - before - force * .04) < 1e-9);
        low = Math.min(low, force); high = Math.max(high, force);
      }
    }
    if (mood !== 'monsoon') assert.ok(high > 1 && high - low > .3);
    const paused = wind.drift.value;
    sky.tick(t);
    assert.equal(wind.drift.value, paused);
  }
});

test('only tree trunks block player movement and rays through vegetation', () => {
  const trees = new Set(['broad', 'tall', 'young', 'coco', 'royal']);
  const row = Object.keys(FLORA).map((k, i) => ({ k, x: 0, y: i * 5, z: 0, r: 0, s: 1.25 }));
  const solid = new Solid(collisionSoup({ cp: [], ci: [], ct: [] }, row));
  const feet = new THREE.Vector3(), push = new THREE.Vector3(), east = new THREE.Vector3(1, 0, 0);
  for (const { k, y } of row) {
    feet.set(-2, STEP, -y);
    for (let i = 0; i < 80; i++) {
      feet.x += .05;
      solid.capsule(feet, RAD, HT - STEP, push);
    }
    assert.ok(trees.has(k) ? feet.x < 0 : feet.x > 1.99, `${k}: stopped at x=${feet.x}`);
    assert.equal(solid.bvhHit(new THREE.Vector3(-2, .8, -y), east, 4), trees.has(k), k);
  }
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

// Measure the actual triangle planes: smooth vertex normals can disguise a flat card.
function foldedVertices(geometry) {
  const { position, uv } = geometry.attributes, ids = geometry.index.array;
  const incident = new Map(), folded = new Set(), tri = new THREE.Triangle();
  for (let i = 0; i < ids.length; i += 3) {
    const a = ids[i], b = ids[i + 1], c = ids[i + 2];
    if (uv.getY(a) === uv.getY(b) && uv.getY(b) === uv.getY(c)) continue; // stems and ribs
    tri.setFromAttributeAndIndices(position, a, b, c);
    const normal = tri.getNormal(new THREE.Vector3());
    for (const id of [a, b, c]) {
      const previous = incident.get(id);
      if (!previous) incident.set(id, normal);
      else if (Math.abs(normal.dot(previous)) < .995) folded.add(id);
    }
  }
  return folded.size;
}

test('trees and plants keep folded leaf geometry and anchored wind through the middle LOD', () => {
  const [u0, v0, u1, v1] = uv('vein');
  for (const [kind, species] of Object.entries(FLORA)) {
    if (kind === 'tuft') continue;
    const near = species.near(3).leaf, mid = species.mid(3).leaf, far = species.far(3).leaf;
    assert.ok(mid.index.count < near.index.count / 2 && far.index.count < mid.index.count, kind);
    for (const geo of [near, mid, far]) {
      const { position, normal, uv, sway, ao } = geo.attributes;
      for (const attr of Object.values(geo.attributes)) {
        assert.equal(attr.count, position.count, kind);
        assert.ok(attr.array.every(Number.isFinite), kind);
      }
      assert.ok(geo.index.array.every(i => i < position.count), kind);
      assert.ok(ao.array.every(v => v > 0 && v <= 1), kind);
      assert.ok(foldedVertices(geo) > 0, kind);
      if (geo === far) continue;
      assert.ok(sway.array.includes(0) && sway.array.some(v => v > 0), kind);
      const n = new THREE.Vector3();
      for (let i = 0; i < position.count; i++) {
        assert.ok(Math.abs(n.fromBufferAttribute(normal, i).length() - 1) < 1e-5, kind);
        // Close and middle silhouettes must come from the mesh, using only the opaque tile.
        assert.ok(uv.getX(i) > u0 && uv.getX(i) < u1 && uv.getY(i) > v0 && uv.getY(i) < v1, kind);
      }
    }
  }
});
