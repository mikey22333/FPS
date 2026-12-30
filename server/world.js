// Server-side world collision for Stage 4 hit detection. The game's own collision pipeline
// (src/world.js collisionSoup + src/solid.js Solid, a three-mesh-bvh raycaster) is pure
// geometry once the terrain heights and campus kit are built, so the server runs the exact
// same code the client does: identical wall occlusion, no second collision representation
// to drift out of sync. Built lazily on first use (~1 s); callers await loadWorld().
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collisionSoup } from '../src/world.js';
import { setHeights } from '../src/terrain.js';
import { buildCampus } from '../src/campus.js';
import { Solid } from '../src/solid.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
let pending = null;

export function loadWorld() {
  if (pending) return pending;
  pending = (async () => {
    const th = fs.readFileSync(path.join(ROOT, 'assets', 'terrain.bin'));
    setHeights(new Int16Array(th.buffer, th.byteOffset, th.byteLength / 2));
    const trees = JSON.parse(fs.readFileSync(path.join(ROOT, 'assets', 'trees.json'), 'utf8'));
    const K = buildCampus(trees);
    const soup = collisionSoup(K, K.inst);
    return new Solid(soup);
  })().catch(e => { pending = null; throw e; });
  return pending;
}
