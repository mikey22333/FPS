// Weapon balance shared by the browser client and the Node server. Everything here is a
// pure number: the view models, sounds and recoil curves stay in src/weapons.js, which
// spreads this balance into the full ARMS table it already exports. The server imports
// this module directly so damage, fire rate, spread, falloff and reload timing can never
// drift between the two sides.
//
// dmg  damage per hit            rpm  rounds per minute (server fire-rate cooldown)
// mag  magazine size             res  reserve ammo        max  reserve cap
// hip/ads  spread half-angle in degrees (before movement / airborne modifiers)
// rl   reload seconds            fall [start m, end m, factor] damage falloff
// pel  pellets per shotgun shell pen  body penetrations (sniper)
// scope  long-range spread term  shell  tube magazine, one shell at a time
// auto  held-fire weapon
export const ORDER = Object.freeze(['carbine', 'shotgun', 'sniper', 'pistol']);

export const ARMS = Object.freeze({
  carbine: Object.freeze({ n: 'Vandal', by: 'Electronics & Comm.', dmg: 25, rpm: 690, mag: 30, res: 150, max: 240, auto: 1, hip: 1.7, ads: .16, bloom: .20, rl: 2.0, fall: [38, 100, .62] }),
  shotgun: Object.freeze({ n: 'ME-12 Pump', by: 'Mechanical', dmg: 15, rpm: 72, mag: 7, res: 28, max: 49, auto: 0, hip: 3.4, ads: 2.5, bloom: 0, rl: .50, shell: 1, fall: [11, 34, .22], pel: 9 }),
  sniper: Object.freeze({ n: 'CE-7 Longshot', by: 'Civil', dmg: 165, rpm: 46, mag: 5, res: 20, max: 35, auto: 0, hip: 4.2, ads: 0, bloom: 0, rl: 2.6, fall: [300, 600, 1], scope: 1, pen: 2 }),
  pistol: Object.freeze({ n: 'CS-9 Sidearm', by: 'Computer Science', dmg: 33, rpm: 400, mag: 15, res: 75, max: 120, auto: 0, hip: 1.1, ads: .22, bloom: .30, rl: 1.45, fall: [28, 70, .55] }),
});
