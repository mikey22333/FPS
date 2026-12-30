import { RAD, HT, HC, STEP } from '../src/player.js';
import { F } from './protocol.js';

// Sweep the moving player against one upright peer. Keep tangential movement at
// contact, and never push a player through nearby world geometry to separate them.
export function contact(prev, pos, crouch, other, solid) {
  const h = crouch ? HC : HT, oh = other.flags & F.CROUCH ? HC : HT;
  if (pos.y >= other.y + oh || pos.y + h <= other.y) return false;
  const x = prev.x - other.x, z = prev.z - other.z;
  const vx = pos.x - prev.x, vz = pos.z - prev.z;
  const r = 2 * RAD, speed2 = vx * vx + vz * vz, dot = x * vx + z * vz;
  const gap = x * x + z * z - r * r;
  const disc = dot * dot - speed2 * gap;
  if (gap >= 0 && (dot >= 0 || disc <= 0 || -dot - Math.sqrt(disc) >= speed2)) return false;
  if (gap < 0 && dot >= 0 && gap + 2 * dot + speed2 >= 0) return false;
  const t = gap < 0 ? 0 : (-dot - Math.sqrt(disc)) / speed2;
  let nx = x + t * vx, nz = z + t * vz;
  const length = Math.hypot(nx, nz);
  if (length < 1e-6) { nx = 1; nz = 0; } else { nx /= length; nz /= length; }
  const push = r + .001 - (x + vx) * nx - (z + vz) * nz;
  const px = pos.x + push * nx, pz = pos.z + push * nz;
  if (solid?.hits(px, pos.y + STEP, pz, RAD, Math.max(RAD * 2, h - STEP))) {
    pos.x = prev.x; pos.z = prev.z;
  } else { pos.x = px; pos.z = pz; }
  return true;
}
