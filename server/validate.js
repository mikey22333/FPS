// Server-side sanity checks on client movement packets. Stage 2 relays client-simulated Player
// states; the server rejects impossible values, out-of-order packets and teleports, and keeps the
// last valid state until the next acceptable packet arrives.
import { LIMITS, WORLD } from '../shared/config.js';
const FIN = ['x', 'y', 'z', 'yaw', 'pitch', 'roll', 'vx', 'vy', 'vz', 'ph', 'eye', 'lift', 'dip', 'slide'];

export function validateState(s, prev, prevAt, now, limits = LIMITS, world = WORLD) {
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
  }
  return { ok: true };
}
