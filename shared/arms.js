// Weapon balance shared by the browser and Node. Distances here are in player metres;
// collision and hitscan use world units. Recoil and presentation live in src/weapons.js.
import { K } from '../src/scale.js';
//
// dmg  damage per hit            rpm  rounds per minute (server fire-rate cooldown)
// mag  magazine size             res  reserve ammo        max  reserve cap
// hip/ads  spread half-angle in degrees (before movement / airborne modifiers)
// rl   reload seconds            range  maximum travel
// full  last full-damage metre   fade  distance where damage reaches minDmg
// pel  pellets per shotgun shell pen  maximum bodies hit by one round
// scope  long-range spread term  shell  tube magazine, one shell at a time
// auto  held-fire weapon
export const ORDER = Object.freeze(['carbine', 'shotgun', 'sniper', 'pistol']);

export const ARMS = Object.freeze({
  carbine: Object.freeze({ n: 'Vandal', by: 'Electronics & Comm.', dmg: 28, full: 40, fade: 120, minDmg: 16, range: 200, rpm: 690, mag: 30, res: 150, max: 240, auto: 1, hip: 1.7, ads: .16, bloom: .20, rl: 2.0 }),
  shotgun: Object.freeze({ n: 'ME-12 Pump', by: 'Mechanical', dmg: 16, full: 9, fade: 32, minDmg: 3, range: 45, rpm: 72, mag: 7, res: 28, max: 49, auto: 0, hip: 3.4, ads: 2.5, bloom: 0, rl: .50, shell: 1, pel: 9 }),
  sniper: Object.freeze({ n: 'CE-7 Longshot', by: 'Civil', dmg: 150, full: 180, fade: 400, minDmg: 90, range: 420, rpm: 46, mag: 5, res: 20, max: 35, auto: 0, hip: 4.2, ads: 0, bloom: 0, rl: 2.6, scope: 1, pen: 2 }),
  pistol: Object.freeze({ n: 'CS-9 Sidearm', by: 'Computer Science', dmg: 36, full: 20, fade: 65, minDmg: 14, range: 90, rpm: 400, mag: 15, res: 75, max: 120, auto: 0, hip: 1.1, ads: .22, bloom: .30, rl: 1.45 }),
});

export const shotRange = w => w.range * K;

// Per bullet/pellet, before hit-zone multipliers. Keep fractions until pellets are summed.
export function damageAt(w, distance) {
  if (distance >= shotRange(w)) return 0;
  if (distance <= w.full * K) return w.dmg;
  if (distance >= w.fade * K) return w.minDmg;
  const fraction = (distance - w.full * K) / ((w.fade - w.full) * K);
  return w.dmg + (w.minDmg - w.dmg) * fraction;
}
