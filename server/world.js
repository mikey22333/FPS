// Server-side world collision for Stage 4 hit detection and movement validation. The game's own
// collision pipeline (src/world.js collisionSoup + src/solid.js Solid, a three-mesh-bvh raycaster)
// is pure geometry once the terrain heights and campus kit are built, so the server runs the
// exact same code the client does: identical wall occlusion, no second collision representation
// to drift out of sync. Built lazily on first use; callers await loadWorld().
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { collisionSoup } from '../src/world.js';
import { setHeights } from '../src/terrain.js';
import { buildCampus } from '../src/campus.js';
import { Solid } from '../src/solid.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const cache = new Map();

// `root` is the project root holding assets/terrain.bin and assets/trees.json. It is
// injectable so tests can exercise the fail-closed path when the collision assets are missing.
export function loadWorld(root = ROOT) {
  const key = path.resolve(root || ROOT);
  if (cache.has(key)) return cache.get(key);
  const pending = (async () => {
    const th = fs.readFileSync(path.join(key, 'assets', 'terrain.bin'));
    setHeights(new Int16Array(th.buffer, th.byteOffset, th.byteLength / 2));
    const trees = JSON.parse(fs.readFileSync(path.join(key, 'assets', 'trees.json'), 'utf8'));
    const K = buildCampus(trees);
    const soup = collisionSoup(K, K.inst);
    return new Solid(soup);
  })().catch(e => { cache.delete(key); throw e; });
  cache.set(key, pending);
  return pending;
}
