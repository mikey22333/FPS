// Legal flight route for raw-WebSocket test bots: step clear of any overhead geometry at the
// spawn, climb straight up above every building, cross the campus, then descend onto the
// destination. Each point is moved in small steps (<= 1.85 m per 50 ms packet) so server-side
// distance and collision validation accept it.
import { FFA } from '../shared/config.js';

export const SKY_Y = 36;

// Spawns 1 (West lawn) and 5 (Applied Sciences) sit under a canopy/overhang that blocks a pure
// vertical climb. These small horizontal offsets clear it; every other spawn lifts straight up.
const ESCAPES = { 1: { x: 0, z: 2 }, 5: { x: .833355, z: 1.247204 } };

export function spawnIndexAt(pos) {
  for (let i = 0; i < FFA.spawns.length; i++) {
    const sp = FFA.spawns[i];
    if (Math.hypot(pos.x - sp.x, pos.y - sp.y, pos.z - sp.z) < .05) return i;
  }
  return -1;
}

export function spawnEscape(index) {
  const sp = FFA.spawns[index], off = ESCAPES[index];
  return off && sp ? { x: sp.x + off.x, y: sp.y, z: sp.z + off.z } : null;
}

export function flightPath(from, to, sky = SKY_Y) {
  const path = [];
  let base = from;
  const esc = spawnEscape(spawnIndexAt(from));
  if (esc && Math.hypot(from.x - esc.x, from.z - esc.z) > .05) {
    path.push(esc); base = esc;
  }
  if (base.y < sky - 1e-6) path.push({ x: base.x, y: sky, z: base.z });
  if (Math.hypot(base.x - to.x, base.z - to.z) > 1e-6) path.push({ x: to.x, y: sky, z: to.z });
  if (Math.abs(to.y - sky) > 1e-6) path.push({ x: to.x, y: to.y, z: to.z });
  return path;
}

// Advance `pos` along `path` by at most `step` metres. Returns true when the path is finished.
export function advancePath(pos, path, step) {
  let left = step;
  while (path.length && left > 1e-9) {
    const t = path[0];
    const dx = t.x - pos.x, dy = t.y - pos.y, dz = t.z - pos.z, d = Math.hypot(dx, dy, dz);
    if (d <= left + 1e-9) {
      pos.x = t.x; pos.y = t.y; pos.z = t.z; left -= d; path.shift();
    } else {
      const s = left / d; pos.x += dx * s; pos.y += dy * s; pos.z += dz * s; left = 0;
    }
  }
  return path.length === 0;
}
