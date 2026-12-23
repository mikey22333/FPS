// Named places, relay sites, supply crates and camera shots. Map metres: x east, y north, z up.
export { ZONES } from './layout.js';
export const START = { relay: [106, 16, -5, 77], hold: [44, 2, 0, 77], walk: [109, 18, -5, 77] }; // x, y, z, heading (degrees counter-clockwise from north)
export const RELAYS = [
  { n: 'Front Lawn', at: [38, 12, 0], t: 24 },
  { n: 'Amphitheatre', at: [-10, -10, 0], t: 28 },
  { n: 'CLC Terrace', at: [-44, -8, 17.7], t: 30 },
  { n: 'Workshops', at: [24, -158, -13], t: 32 },
  { n: 'Applied Sciences', at: [130.6, -107.6, -11.6], t: 34 },
  { n: 'College Ground', at: [178, -36, -12], t: 36, boss: true },
];
export const CRATES = [[88, 24, -5], [17, 9, 0], [-8, 12, 0], [-38, -30, 5], [-43, 3, 17.7], [10, -150, -13], [52, -146, -13], [105.4, -109, -11.6], [133, 8, -8], [139, 62, -11.6], [170, -20, -12], [60, 52, -2], [-24, 112, 1], [14, -106, -8]];
// menu flyover: [from, to, look from, look to, seconds, name]
export const SHOTS = [
  [[126, 22, 3.5], [108, 18, 1.2], [40, 4, 8], [20, 0, 9], 10, 'Main Gate'],
  [[62, -96, 58], [104, -40, 52], [0, -6, 4], [2, -4, 4], 13, 'Saintgits, Pathamuttom'],
  [[48, -14, 4], [40, 22, 5.5], [4, -6, 11], [2, -6, 12], 11, 'Admin Block'],
  [[-4, 14, 7], [-16, -26, 8], [-50, -6, 11], [-46, -26, 12], 11, 'Amphitheatre and CLC'],
  [[196, -70, 4], [180, 12, 9], [150, 0, -8], [120, 10, -4], 11, 'College Ground'],
  [[4, -190, 8], [60, -196, 12], [10, -150, -8], [40, -130, -8], 11, 'Workshops'],
];
