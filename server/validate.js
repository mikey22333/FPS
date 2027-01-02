// Server-side sanity checks on client movement packets. Stage 2 relays client-simulated Player
// states; the server rejects impossible values, out-of-order packets, teleports and any move
// that enters or sweeps through the campus collision geometry, and keeps the last valid state
// until the next acceptable packet arrives.
import { LIMITS, WORLD } from '../shared/config.js';
import { F } from '../shared/protocol.js';
import { RAD, HT, HC, STEP } from '../src/player.js';
import { ground } from '../src/solid.js';
import { T as TERRAIN } from '../src/terrain.js';
const FIN = ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'vx', 'vy', 'vz', 'ph', 'eye', 'lift', 'dip', 'slide'];

// Collision tolerance. The client resolves its own capsule against the same BVH, but grazing
// geometry can legitimately leave the standing capsule overlapping by up to ~0.10 m (low
// ledges, wall corners). Shrinking the tested radius by COLLISION_MARGIN keeps normal play
// accepted; the swept samples (SWEEP_STEP apart, so the nearest sample to any crossing is at
// most SWEEP_STEP / 2 from it) still stop a wall crossing because the shrunk radius is larger
// than that half-step.
export const COLLISION_MARGIN = .15, SWEEP_STEP = .08, GROUND_SLACK = .12;
const capHeight = crouch => Math.max(RAD * 2, (crouch ? HC : HT) - STEP);
const blocked = (solid, x, y, z, r, h) => solid.hits(x, y + STEP, z, r, h);

// Is the capsule at this state overlapping solid geometry (or below the terrain)?
export function positionBlocked(solid, s, r = RAD - COLLISION_MARGIN) {
  const crouch = !!(s.flags & F.CROUCH);
  if (blocked(solid, s.x, s.y, s.z, r, capHeight(crouch))) return true;
  if (TERRAIN.z && s.y < ground(s.x, s.z) - GROUND_SLACK) return true;
  return false;
}

// Movement from the previously accepted state to the new one: endpoint occupancy plus a swept
// capsule along the chord. If the previous state is already overlapping (for example a player
// shoved by the tornado or separated from a peer), collision is not enforced for this packet so
// the client can step back out instead of being pinned in place.
export function movementBlocked(solid, prev, s, r = RAD - COLLISION_MARGIN) {
  if (!solid || !prev) return false;
  if (positionBlocked(solid, prev, r)) return false;
  if (positionBlocked(solid, s, r)) return true;
  const crouch = !!(s.flags & F.CROUCH), prevCrouch = !!(prev.flags & F.CROUCH);
  const h = capHeight(crouch && prevCrouch);
  const dx = s.x - prev.x, dy = s.y - prev.y, dz = s.z - prev.z;
  const dist = Math.hypot(dx, dy, dz);
  if (dist <= SWEEP_STEP) return false;
  const n = Math.ceil(dist / SWEEP_STEP);
  for (let i = 1; i < n; i++) {
    const t = i / n;
    if (blocked(solid, prev.x + dx * t, prev.y + dy * t, prev.z + dz * t, r, h)) return true;
  }
  return false;
}

export function validateState(s, prev, prevAt, now, limits = LIMITS, world = WORLD, solid = null) {
  if (!s || typeof s !== 'object') return { ok: false, reason: 'empty' };
  for (const k of FIN) if (typeof s[k] !== 'number' || !Number.isFinite(s[k])) return { ok: false, reason: 'number:' + k };
  if (typeof s.seq !== 'number' || !Number.isFinite(s.seq)) return { ok: false, reason: 'seq' };
  if (s.x < world.x0 || s.x > world.x1 || s.z < world.z0 || s.z > world.z1 || s.y < world.yMin || s.y > world.yMax) return { ok: false, reason: 'bounds' };
  if (Math.abs(s.pitch) > 1.58 || Math.abs(s.roll) > 1.5 || Math.abs(s.yaw) > 1e4) return { ok: false, reason: 'angles' };
  if (s.weapon !== undefined && (!Number.isInteger(s.weapon) || s.weapon < 0 || s.weapon > 3)) return { ok: false, reason: 'weapon' };
  if (Math.hypot(s.vx, s.vz) > limits.MAX_H_SPEED || Math.abs(s.vy) > limits.MAX_VY) return { ok: false, reason: 'velocity' };
  if (s.eye < .2 || s.eye > 2.4 || s.slide < 0 || s.slide > 2 || Math.abs(s.lift) > 2.5 || Math.abs(s.dip) > 2.5) return { ok: false, reason: 'range' };
  if (Math.abs(s.ph) > 1e7) return { ok: false, reason: 'phase' };
  if (prev) {
    if (s.seq <= (prev.seq || 0)) return { ok: false, reason: 'stale' };
    const dt = Math.max(limits.STATE_MIN_MS, Math.min(limits.MAX_DT_MS, now - (prevAt || now)));
    const allow = Math.max(limits.MIN_STEP, limits.MAX_H_SPEED * dt / 1000 + limits.STEP_SLACK);
    const d = Math.hypot(s.x - prev.x, s.y - prev.y, s.z - prev.z);
    if (d > allow) return { ok: false, reason: 'distance', d, allow };
    if (movementBlocked(solid, prev, s)) return { ok: false, reason: 'collision' };
  }
  return { ok: true };
}
