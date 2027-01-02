// Stage 4 tests: server-authoritative FFA combat. Covers weapon damage and balance, hit
// detection (capsule/head zones, wall occlusion, falloff, pellets, penetration), validation
// (weapon/aim/origin/fire-rate/mag/reload/seq/rate limits), lag-compensation bounds, damage
// and kill rules (dead players, self, spawn protection), respawn timing, scoring, match end
// and room isolation — plus live WebSocket combat sessions against the real server (two rooms
// fighting simultaneously, and a ten-player room firing at once).
// Run: node --test tools/ctest.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { WebSocket } from 'ws';
import { FFA } from '../shared/config.js';
import { MSG, encodeFire, decodeFire, decodeShot, encodeShot, decodeSnapshot } from '../shared/protocol.js';
import { ARMS, ORDER } from '../shared/arms.js';
import { RoomManager } from '../server/rooms.js';
import { createMpServer } from '../server/app.js';
import { loadWorld } from '../server/world.js';

const solid = await loadWorld();               // shared by every test in this file (~1 s once)
const ORIGIN = { x: 121.7, y: -7.33, z: -18.1 };  // front lawn spawn
const EYE = 1.0933;                           // standing eye height (1.64 * K)

// Two directions from the front lawn: one where a real body-height shot flies at least 90 m
// (clean hits at any test range) and one that slams into a wall after a few metres (the
// occlusion test). Discovered from the live collision BVH so the tests do not hardcode campus
// geometry — the "open" direction is checked with the same tilted ray the tests will fire.
let DIRS = null;
function dirs() {
  if (DIRS) return DIRS;
  const o = new THREE.Vector3(ORIGIN.x, ORIGIN.y + EYE, ORIGIN.z);
  let far = null, wall = null;
  for (let i = 0; i < 256 && (!far || !wall); i++) {
    const a = i / 256 * Math.PI * 2, d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const h = solid.ray(o, d, 90);
    if (!h && !far) {
      // also clear for a shot aimed at chest height 60 m downrange (terrain can rise)
      const target = new THREE.Vector3(ORIGIN.x + d.x * 60, ORIGIN.y + .6, ORIGIN.z + d.z * 60);
      const ray = target.clone().sub(o).normalize();
      if (!solid.ray(o, ray, 90)) far = d.clone();
    } else if (h && h.t > 4 && h.t < 14 && !wall) wall = { d: d.clone(), t: h.t };
  }
  if (!far || !wall) throw new Error('campus layout changed: need an open and a blocked direction');
  return DIRS = { far, wall };
}

function fakeConn() {
  const c = { player: null, room: null, sent: [], send(raw) { c.sent.push(typeof raw === 'string' ? JSON.parse(raw) : Buffer.from(raw)); } };
  c.json = t => c.sent.filter(m => typeof m === 'object' && (!t || m.t === t));
  c.bin = () => c.sent.filter(m => Buffer.isBuffer(m));
  c.last = t => [...c.json()].reverse().find(m => m.t === t);
  return c;
}

const headOf = p => ({ x: p.state.x, y: p.state.y + p.state.eye + (p.state.lift || 0) + (p.state.dip || 0), z: p.state.z });
function dirTo(h, x, y, z) { const dx = x - h.x, dy = y - h.y, dz = z - h.z, l = Math.hypot(dx, dy, dz) || 1; return { dx: dx / l, dy: dy / l, dz: dz / l }; }
const bodyAim = (sh, vt) => dirTo(headOf(sh), vt.state.x, vt.state.y + .6, vt.state.z);
const headAim = (sh, vt) => dirTo(headOf(sh), vt.state.x, vt.state.y + vt.state.eye, vt.state.z);

function place(p, dist) {
  const { far } = dirs();
  p.state.x = ORIGIN.x + far.x * dist; p.state.y = ORIGIN.y; p.state.z = ORIGIN.z + far.z * dist;
  p.state.eye = EYE; p.state.flags = 1 /* F.ON */;
  p.state.vx = p.state.vy = p.state.vz = 0; p.state.lift = p.state.dip = p.state.slide = 0;
  p.protectUntil = 0;
}

async function match(n = 2) {
  const clock = { t: 8_000_000 };
  const mgr = new RoomManager({ now: () => clock.t });
  const conns = [];
  for (let i = 0; i < n; i++) {
    const c = fakeConn();
    if (!i) mgr.create(c, { name: `P${i}` }); else mgr.join(c, conns[0].room.code, { name: `P${i}` });
    conns.push(c);
  }
  for (const c of conns.slice(1)) mgr.setReady(c, true);
  mgr.start(conns[0]);
  const room = conns[0].room;
  room.combat.solid = await mgr.world;
  place(conns[0].player, 0);
  for (let i = 1; i < n; i++) place(conns[i].player, 5);
  return { clock, mgr, room, conns };
}

let SEQ = 0;
function frame(mgr, conn, over = {}) {
  const h = headOf(conn.player);
  return { tick: mgr.tick || 0, x: h.x, y: h.y, z: h.z, dx: 0, dy: 0, dz: -1, weapon: conn.player.weapon, ads: 1, heat: 0, seq: ++SEQ, ...over };
}
const shoot = (mgr, conn, over = {}) => mgr.fire(conn, frame(mgr, conn, over));
// Test fixture: give a server-side player a gun and select it (matches start with the pistol only).
function grant(p, w) {
  const k = ORDER[w];
  p.own.add(k); p.ammo[k] = { m: ARMS[k].mag, r: ARMS[k].res };
  return w;
}
const arm = (conn, w) => { grant(conn.player, w); return w; };
const equip = (mgr, conn, w) => { arm(conn, w); mgr.setWeapon(conn, w); };

// ---------------------------------------------------------------------------
// weapon damage and balance (the four shared arms, headshots, falloff, pellets)
// ---------------------------------------------------------------------------
test('carbine body shot: 28 damage, ammo decremented, SHOT + DMG confirmed by the server', async () => {
  const { mgr, conns } = await match();
  const [A, B] = conns;
  equip(mgr, A, 0);
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.equal(B.player.hp, FFA.health - 28);
  assert.equal(A.player.ammo.carbine.m, ARMS.carbine.mag - 1);
  assert.equal(B.last(MSG.DMG).d, 28);
  const shot = decodeShot(A.bin()[0]);
  assert.equal(shot.src, A.player.id);
  assert.equal(shot.hits.length, 1);
  assert.equal(shot.hits[0].dmg, 28);
  assert.equal(shot.hits[0].hp, 72);
});

test('pistol body shot: 36 damage after a validated weapon switch', async () => {
  const { mgr, conns } = await match();
  const [A, B] = conns;
  mgr.setWeapon(A, 3);
  assert.equal(A.player.weapon, 3);
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.equal(B.player.hp, FFA.health - 36);
  assert.equal(A.player.ammo.pistol.m, ARMS.pistol.mag - 1);
});

test('shotgun at point blank: all 9 pellets land for 144 and a kill', async () => {
  const { mgr, conns } = await match();
  const [A, B] = conns;
  place(B.player, 2);
  equip(mgr, A, 1);
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.equal(B.player.hp, 0);
  assert.ok(B.player.dead);
  const kill = B.last(MSG.KILL);
  assert.equal(kill.k, A.player.id);
  assert.equal(kill.v, B.player.id);
  assert.equal(kill.w, 1);
  assert.equal(decodeShot(A.bin()[0]).hits[0].dmg, 144);
  assert.equal(A.player.ammo.shotgun.m, ARMS.shotgun.mag - 1);
});

test('sniper body shot: 150 damage is lethal', async () => {
  const { mgr, conns } = await match();
  const [A, B] = conns;
  equip(mgr, A, 2);
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.ok(B.player.dead);
  assert.equal(B.player.hp, 0);
  assert.equal(decodeShot(A.bin()[0]).hits[0].dmg, 150);
});

test('headshot: carbine at eye line multiplies 28 by 1.5 (42) and flags the SHOT', async () => {
  const { mgr, conns } = await match();
  const [A, B] = conns;
  equip(mgr, A, 0);
  shoot(mgr, A, headAim(A.player, B.player));
  assert.equal(B.player.hp, FFA.health - 42);
  assert.equal(B.last(MSG.DMG).d, 42);
  const shot = decodeShot(A.bin()[0]);
  assert.ok(shot.head, 'SHOT frame carries the headshot flag');
  assert.equal(shot.hits[0].head, true);
});

test('falloff: a carbine shot at a target 60 world units away deals 21 damage', async () => {
  const { mgr, conns } = await match();
  const [A, B] = conns;
  equip(mgr, A, 0);
  place(B.player, 60);
  shoot(mgr, A, bodyAim(A.player, B.player));
  // The capsule begins just short of 90 player metres, so 28 - (89.7 - 40) * .15 rounds to 21.
  assert.equal(B.player.hp, FFA.health - 21);
  assert.equal(B.last(MSG.DMG).d, 21);
});

test('shotgun tube reload: one shell per rl tick, never a full refill', async () => {
  const { mgr, conns, clock, room } = await match();
  const [A] = conns;
  equip(mgr, A, 1);
  shoot(mgr, A, { dx: 0, dy: -1, dz: 0 });          // fires into the ground, m 7 -> 6
  assert.equal(A.player.ammo.shotgun.m, 6);
  mgr.reload(A, 1);
  assert.ok(A.player.reload?.shell);
  clock.t += 499; room.combat.tick();
  assert.equal(A.player.ammo.shotgun.m, 6, 'no shell before rl elapses');
  clock.t += 2; room.combat.tick();
  assert.equal(A.player.ammo.shotgun.m, 7, 'exactly one shell loaded');
  assert.equal(A.player.ammo.shotgun.r, ARMS.shotgun.res - 1);
});

test('pump between shells: firing during a tube reload is allowed and stops it', async () => {
  const { mgr, conns, clock } = await match();
  const [A] = conns;
  equip(mgr, A, 1);
  shoot(mgr, A, { dx: 0, dy: -1, dz: 0 });
  mgr.reload(A, 1);
  clock.t += 900;                              // past both rl (500 ms) and rpm (833 ms)
  shoot(mgr, A, { dx: 0, dy: -1, dz: 0 });
  assert.equal(A.player.ammo.shotgun.m, 5, 'second shot fired, magazine down again');
  assert.equal(A.player.reload, null, 'pumping interrupted the tube reload');
});

// ---------------------------------------------------------------------------
// server-side validation: nothing a client submits is trusted
// ---------------------------------------------------------------------------
test('fire-rate: a second shot inside the rpm cooldown is rejected and costs no ammo', async () => {
  const { mgr, conns, clock } = await match();
  const [A, B] = conns;
  equip(mgr, A, 0);
  shoot(mgr, A, bodyAim(A.player, B.player));
  clock.t += 10;
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.equal(A.last(MSG.REJECT).why, 'rate');
  assert.equal(A.player.ammo.carbine.m, ARMS.carbine.mag - 1, 'only one round spent');
  assert.equal(B.player.hp, FFA.health - 28, 'only one hit landed');
});

test('empty magazine: the server owns ammo and refuses the shot', async () => {
  const { mgr, conns } = await match();
  const [A, B] = conns;
  equip(mgr, A, 0);
  A.player.ammo.carbine.m = 0;
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.equal(A.last(MSG.REJECT).why, 'ammo');
  assert.equal(B.player.hp, FFA.health);
});

test('reload: blocked while the magazine reload runs, refilled only after w.rl seconds', async () => {
  const { mgr, conns, clock, room } = await match();
  const [A, B] = conns;
  equip(mgr, A, 0);
  shoot(mgr, A, bodyAim(A.player, B.player));      // m 30 -> 29
  mgr.reload(A, 0);
  assert.ok(A.player.reload);
  clock.t += 100;                                  // past rpm, still inside the 2 s reload
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.equal(A.last(MSG.REJECT).why, 'reload');
  assert.equal(A.player.ammo.carbine.m, 29);
  clock.t += 2000; room.combat.tick();
  assert.equal(A.player.ammo.carbine.m, ARMS.carbine.mag, 'magazine refilled after rl');
  assert.equal(A.player.ammo.carbine.r, ARMS.carbine.res - 1);
  assert.ok(A.last(MSG.AMMO), 'client told about the new magazine');
  assert.equal(B.player.hp, FFA.health - 28, 'the blocked shot did not hit');
});

test('invalid weapon: unknown index, unowned gun, unselected weapon and bad switch are all rejected', async () => {
  const { mgr, conns, clock } = await match();
  const [A] = conns;
  shoot(mgr, A, { weapon: 9 });
  assert.equal(A.last(MSG.REJECT).why, 'weapon');
  clock.t += 200;
  assert.equal(A.player.weapon, 3, 'everyone starts on the pistol');
  mgr.setWeapon(A, 0);                             // carbine is not owned yet
  assert.equal(A.player.weapon, 3, 'unowned switch ignored');
  assert.equal(A.last(MSG.REJECT).why, 'weapon');
  clock.t += 200;
  arm(A, 1);                                       // owned, but not selected
  shoot(mgr, A, { weapon: 1 });
  assert.equal(A.last(MSG.REJECT).why, 'weapon');
  clock.t += 200;
  mgr.setWeapon(A, 7);
  assert.equal(A.player.weapon, 3, 'bad switch ignored');
  assert.equal(A.last(MSG.REJECT).why, 'weapon');
  clock.t += 200;
  mgr.reload(A, 1);                                // reloading an unselected gun is refused too
  assert.equal(A.last(MSG.REJECT).why, 'weapon');
});

test('dead players cannot fire', async () => {
  const { mgr, conns } = await match();
  const [A, B] = conns;
  equip(mgr, A, 0);
  A.player.dead = true;
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.equal(A.last(MSG.REJECT).why, 'dead');
  assert.equal(A.player.ammo.carbine.m, ARMS.carbine.mag);
});

test('bad aim: a direction that is not a finite unit vector is rejected', async () => {
  const { mgr, conns, clock } = await match();
  const [A, B] = conns;
  shoot(mgr, A, { dx: 1, dy: 1, dz: 0 });          // length sqrt(2)
  assert.equal(A.last(MSG.REJECT).why, 'aim');
  clock.t += 200;
  shoot(mgr, A, { dx: 0, dy: 0, dz: 0 });          // zero vector
  assert.equal(A.last(MSG.REJECT).why, 'aim');
  assert.equal(B.player.hp, FFA.health);
});

test('impossible origin: a shot origin far from the player state is rejected', async () => {
  const { mgr, conns, clock } = await match();
  const [A, B] = conns;
  const { far } = dirs();
  const h = headOf(A.player);
  shoot(mgr, A, { x: h.x + far.x * 4, y: h.y, z: h.z + far.z * 4 });
  assert.equal(A.last(MSG.REJECT).why, 'origin');
  clock.t += 200;
  shoot(mgr, A, { y: headOf(A.player).y + 5 });    // 5 m above the head
  assert.equal(A.last(MSG.REJECT).why, 'origin');
  assert.equal(B.player.hp, FFA.health);
});

test('malformed frames: short, wrong-typed and NaN fire/shot buffers decode to null', () => {
  assert.equal(decodeFire(new Uint8Array(10)), null);
  assert.equal(decodeFire(new Uint8Array(40)), null);
  const wrong = new Uint8Array(36); wrong[0] = 0x10;
  assert.equal(decodeFire(wrong), null);
  const nan = new ArrayBuffer(36), dv = new DataView(nan);
  dv.setUint8(0, 0x30); dv.setFloat32(5, NaN, true);
  assert.equal(decodeFire(new Uint8Array(nan)), null);
  assert.equal(decodeShot(new Uint8Array(5)), null);
  // valid round-trips
  const f = encodeFire({ tick: 7, x: 1.5, y: -2, z: 3, dx: 0, dy: 0, dz: -1, weapon: 2, ads: 1, heat: .5, seq: 99 });
  assert.equal(f.length, 36);
  const d = decodeFire(f);
  assert.equal(d.tick, 7); assert.equal(d.weapon, 2); assert.equal(d.seq, 99);
  assert.ok(Math.abs(d.heat - .5) < .01);
  const s = encodeShot({ src: 5, weapon: 0, dx: 0, dy: 0, dz: -1, head: false, hits: [{ id: 7, dmg: 25, hp: 75, head: false, dist: 10 }] });
  assert.equal(s.length, 19);
  const ds = decodeShot(s);
  assert.equal(ds.src, 5); assert.equal(ds.hits[0].id, 7); assert.equal(ds.hits[0].hp, 75);
});

// ---------------------------------------------------------------------------
// hit detection: wall occlusion, hit zones, lag compensation, duplicates
// ---------------------------------------------------------------------------
test('wall occlusion: a player behind campus geometry takes no damage', async () => {
  const { mgr, conns } = await match();
  const [A, B] = conns;
  equip(mgr, A, 0);
  B.traces = true;
  const { wall } = dirs();
  const d = wall.t + 2;                           // two metres beyond the wall face
  B.player.state.x = ORIGIN.x + wall.d.x * d; B.player.state.z = ORIGIN.z + wall.d.z * d;
  B.player.state.y = ORIGIN.y;
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.equal(B.player.hp, FFA.health, 'the wall ate the bullet');
  const shot = decodeShot(A.bin()[0]);
  assert.equal(shot.hits.length, 0, 'confirmed shot with no hits is still broadcast');
  const trace = decodeShot(B.bin()[0]);
  assert.equal(trace.ends.length, 1);
  const end = trace.ends[0], eye = headOf(A.player);
  assert.ok(Math.hypot(end.x-eye.x,end.y-eye.y,end.z-eye.z) < d, 'tracer ends on the near side');
  assert.equal(A.player.ammo.carbine.m, ARMS.carbine.mag - 1, 'the shot itself fired normally');
});

test('observer receives three shotgun paths, shooter and legacy peer retain the original wire frame', async () => {
  const { mgr, conns: [A,B,C] } = await match(3);
  place(B.player, 2); place(C.player, 12);
  A.traces = B.traces = true;
  equip(mgr, A, 1); shoot(mgr, A, bodyAim(A.player, B.player));
  const bytes = B.bin()[0], shot = decodeShot(bytes);
  assert.deepEqual(A.bin()[0], C.bin()[0]);
  assert.deepEqual(bytes.subarray(0,-36), A.bin()[0]);
  assert.equal(shot.ends.length, 3);
  assert.ok(shot.ends.every(p => Math.hypot(p.x-B.player.state.x,p.z-B.player.state.z) < .3));
  assert.equal(decodeShot(bytes.subarray(0,-1)), null);
  bytes.writeFloatLE(NaN, bytes.length-4);
  assert.equal(decodeShot(bytes), null);
});

test('crouch hitbox: the head zone drops with the pose', async () => {
  const { mgr, conns, clock } = await match();
  const [A, B] = conns;
  equip(mgr, A, 0);
  B.player.state.eye = 0.65;                      // crouched eye height
  B.player.state.flags |= 2;                      // F.CROUCH
  shoot(mgr, A, { dx: dirs().far.x, dy: 0, dz: dirs().far.z });   // standing head height: miss
  assert.equal(decodeShot(A.bin()[0]).hits.length, 0);
  assert.equal(B.player.hp, FFA.health);
  clock.t += 100;
  shoot(mgr, A, headAim(A.player, B.player));     // crouched head height: headshot
  assert.equal(B.player.hp, FFA.health - 42);
});

test('sniper penetration: one round hits two heads and stops before the third', async () => {
  const { mgr, conns } = await match(4);
  const [A, B, C, D] = conns;
  place(C.player, 7); place(D.player, 10);
  equip(mgr, A, 2);
  shoot(mgr, A, { dx: dirs().far.x, dy: 0, dz: dirs().far.z });   // eye line hits both heads
  assert.ok(B.player.dead && C.player.dead, 'both lined-up players die');
  assert.deepEqual(decodeShot(A.bin()[0]).hits.map(h => [h.id, h.dmg, h.head]),
    [[B.player.id, 225, true], [C.player.id, 225, true]]);
  assert.equal(D.player.hp, FFA.health);
  assert.equal(room_kills(A), 2);
  function room_kills(c) { return c.json(MSG.KILL).length; }
});

test('lag compensation: only the echoed snapshot tick counts, clamped and bounded', async () => {
  const { mgr, conns, clock } = await match();
  const [A, B] = conns;
  equip(mgr, A, 0);
  mgr.tick = 500;
  const aim = bodyAim(A.player, B.player);
  shoot(mgr, A, { ...aim, tick: 490 });            // 500 ms old > 300 ms reject window
  assert.equal(A.last(MSG.REJECT).why, 'lag');
  assert.equal(A.player.ammo.carbine.m, ARMS.carbine.mag, 'rejected shot costs nothing');
  shoot(mgr, A, { ...aim, tick: 505 });            // 250 ms in the future
  assert.equal(A.last(MSG.REJECT).why, 'lag');
  shoot(mgr, A, { ...aim, tick: 0x7ffffff0 });     // absurd timestamp
  assert.equal(A.last(MSG.REJECT).why, 'lag');
  shoot(mgr, A, { ...aim, tick: 497 });            // 150 ms old: inside the window, accepted
  assert.equal(A.player.ammo.carbine.m, ARMS.carbine.mag - 1);
  assert.equal(B.player.hp, FFA.health - 28);
  clock.t += 100;                                 // past the carbine's 87 ms cooldown
  shoot(mgr, A, { ...aim, tick: 496 });            // 200 ms: clamped to the max rewind, accepted
  assert.equal(A.player.ammo.carbine.m, ARMS.carbine.mag - 2);
  assert.equal(B.player.hp, FFA.health - 56);
});

test('duplicate shots: a replayed fire sequence is dropped silently', async () => {
  const { mgr, conns } = await match();
  const [A, B] = conns;
  equip(mgr, A, 0);
  const f = frame(mgr, A, bodyAim(A.player, B.player));
  mgr.fire(A, f);
  mgr.fire(A, f);
  mgr.fire(A, { ...f, seq: f.seq - 1 });           // out-of-order replay
  assert.equal(A.player.ammo.carbine.m, ARMS.carbine.mag - 1, 'one round spent');
  assert.equal(B.player.hp, FFA.health - 28, 'one hit applied');
  assert.equal(A.bin().length, 1, 'one confirmed SHOT frame');
});

test('fire flood: the per-player token bucket caps sustained fire', async () => {
  const { mgr, conns } = await match();
  const [A] = conns;
  equip(mgr, A, 0);
  const s0 = SEQ;
  for (let i = 0; i < 70; i++) shoot(mgr, A, { dx: 0, dy: -1, dz: 0 });
  assert.equal(A.player.fireTok, 0, 'burst of 60 drained, refill rate capped');
  assert.equal(A.player.ammo.carbine.m, ARMS.carbine.mag - 1, 'rate limit kept the gun on cooldown');
  assert.equal(A.player.fireSeq, s0 + 70, 'every sequence was consumed for replay protection');
});

// ---------------------------------------------------------------------------
// death rules, protection, respawn, scoring and match end
// ---------------------------------------------------------------------------
test('kill attribution: scores, kill feed fields and no damage to a corpse', async () => {
  const { mgr, conns, clock } = await match();
  const [A, B] = conns;
  equip(mgr, A, 2);
  shoot(mgr, A, bodyAim(A.player, B.player));      // 150: lethal
  const kill = B.last(MSG.KILL);
  assert.equal(kill.k, A.player.id);
  assert.equal(kill.v, B.player.id);
  assert.equal(kill.kn, 'P0');
  assert.equal(kill.vn, 'P1');
  assert.equal(kill.head, false);
  assert.equal(roomScore(A).get(A.player.id).k, 1);
  assert.equal(roomScore(A).get(B.player.id).d, 1);
  assert.equal(B.last(MSG.DMG), undefined, 'a dead player gets no damage event');
  // corpse: another round through the same body does nothing
  clock.t += 1400;
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.equal(B.player.hp, 0);
  assert.equal(B.json(MSG.KILL).length, 1, 'no duplicate kill');
  assert.equal(decodeShot(A.bin()[1]).hits.length, 0);
  function roomScore(c) { return c.room.combat.scores; }
});

test('respawn: nothing before respawnMs, then full health, a fresh pistol and a protected spawn', async () => {
  const { mgr, conns, clock, room } = await match();
  const [A, B] = conns;
  equip(mgr, A, 2);
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.ok(B.player.dead);
  B.player.ammo.pistol = { m: 3, r: 9 };          // corrupt the magazine to prove the reset
  clock.t += 2999; room.combat.tick();
  assert.ok(B.player.dead, 'no early respawn');
  assert.equal(B.last(MSG.RESPAWN), undefined);
  clock.t += 2; room.combat.tick();
  assert.equal(B.player.dead, false);
  const rs = B.last(MSG.RESPAWN);
  assert.equal(rs.hp, FFA.health);
  assert.equal(rs.id, B.player.id);
  assert.equal(rs.weapon, 3);
  assert.deepEqual(rs.own, [3]);
  assert.equal(B.player.hp, FFA.health);
  assert.equal(B.player.weapon, 3);
  assert.deepEqual([...B.player.own], ['pistol'], 'respawn restarts with the pistol only');
  assert.equal(B.player.ammo.pistol.m, ARMS.pistol.mag, 'full magazine reset');
  assert.equal(B.player.ammo.pistol.r, ARMS.pistol.res, 'full reserve reset');
  assert.equal(B.player.protectUntil, clock.t + FFA.protectMs);
  assert.ok(!(B.player.state.flags & 16), 'dead flag cleared');   // F.DEAD
  const ammo = B.last(MSG.AMMO);
  assert.deepEqual(ammo.list, [[3, ARMS.pistol.mag, ARMS.pistol.res]], 'AMMO lists only the owned pistol');
  const atSpawn = FFA.spawns.some(s => s.x === B.player.state.x && s.z === B.player.state.z);
  assert.ok(atSpawn, 'respawn placed on a validated spawn point');
  // The killer picked nothing up, so the drop from the kill is still lying where B died.
  const drop = B.last(MSG.LOOT);
  assert.equal(drop.items.length, 1);
  assert.deepEqual([drop.items[0].w, drop.items[0].x, drop.items[0].z], [3, dirs().far.x * 5 + ORIGIN.x, dirs().far.z * 5 + ORIGIN.z]);
});

test('spawn protection: the protected take no damage and the protected deal none', async () => {
  const { mgr, conns, clock } = await match();
  const [A, B] = conns;
  equip(mgr, A, 0);
  B.player.protectUntil = clock.t + 2000;
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.equal(B.player.hp, FFA.health, 'protected target untouched');
  assert.equal(decodeShot(A.bin()[0]).hits.length, 0);
  assert.equal(A.player.ammo.carbine.m, ARMS.carbine.mag - 1, 'the shot still fired (tracer shows)');
  clock.t += 200;
  A.player.protectUntil = clock.t + 2000;
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.equal(A.last(MSG.REJECT).why, 'protect');
  assert.equal(A.player.ammo.carbine.m, ARMS.carbine.mag - 1, 'protected shooter spends nothing');
  assert.equal(B.player.hp, FFA.health);
});

test('no self-damage: a shot into your own feet cannot kill you', async () => {
  const { mgr, conns } = await match();
  const [A] = conns;
  equip(mgr, A, 0);
  shoot(mgr, A, { dx: 0, dy: -1, dz: 0 });
  assert.equal(A.player.hp, FFA.health);
  assert.equal(decodeShot(A.bin()[0]).hits.length, 0);
  assert.equal(A.player.ammo.carbine.m, ARMS.carbine.mag - 1, 'the shot still fired');
});

test('score limit: the 30th kill ends the match and returns the room to the lobby', async () => {
  const { mgr, conns, room } = await match();
  const [A, B] = conns;
  room.combat.scores.get(A.player.id).k = FFA.killLimit - 1;
  equip(mgr, A, 2);
  shoot(mgr, A, bodyAim(A.player, B.player));
  const m = A.last(MSG.MATCH);
  assert.equal(m.over, 1);
  assert.equal(m.winner, A.player.id);
  assert.equal(room.state, 'lobby');
  const top = m.scores[0];
  assert.equal(top.k, FFA.killLimit);
  assert.equal(top.id, A.player.id);
});

test('time limit: when the clock expires the standings decide, ties by deaths then join order', async () => {
  const { mgr, conns, room, clock } = await match();
  const [A, B] = conns;
  room.combat.scores.get(A.player.id).k = 3;
  room.combat.scores.get(B.player.id).k = 3;
  room.combat.scores.get(B.player.id).d = 2;       // same kills, more deaths: A wins
  clock.t = room.combat.endAt + 50;
  room.combat.tick();
  const m = A.last(MSG.MATCH);
  assert.equal(m.over, 1);
  assert.equal(m.winner, A.player.id);
  assert.equal(room.state, 'lobby');
});

test('room isolation: shots, kills and scores never cross between two live rooms', async () => {
  const clock = { t: 8_000_000 };
  const mgr = new RoomManager({ now: () => clock.t });
  const A = fakeConn(), B = fakeConn(), C = fakeConn(), D = fakeConn();
  mgr.create(A, { name: 'A' }); mgr.join(B, A.room.code, { name: 'B' });
  mgr.create(C, { name: 'C' }); mgr.join(D, C.room.code, { name: 'D' });
  mgr.setReady(B, true); mgr.setReady(D, true);
  mgr.start(A); mgr.start(C);
  const r1 = A.room, r2 = C.room;
  r1.combat.solid = r2.combat.solid = await mgr.world;
  place(A.player, 0); place(B.player, 5);
  place(C.player, 0); place(D.player, 5);          // identical coordinates on purpose
  equip(mgr, A, 0); equip(mgr, C, 0);
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.equal(B.player.hp, FFA.health - 28, 'room 1 victim hit');
  assert.equal(D.player.hp, FFA.health, 'the same coordinates in room 2 were untouched');
  assert.equal(C.player.hp, FFA.health);
  assert.equal(r2.combat.scores.size, 2);
  assert.equal([...r2.combat.scores.values()].reduce((n, s) => n + s.k + s.d, 0), 0, 'no scores leaked');
  assert.equal(r2.state, 'playing', 'room 2 still running');
  shoot(mgr, C, bodyAim(C.player, D.player));      // room 2 fights back normally
  assert.equal(D.player.hp, FFA.health - 28);
  assert.equal(r1.combat.over, false);
});

// ---------------------------------------------------------------------------
// FFA loot: random spawns, pistol-only start, weapon chests and dropped guns
// ---------------------------------------------------------------------------
test('match start: random distinct spawns, pistol only, and chests whose contents stay on the server', async () => {
  const clock = { t: 8_000_000 };
  const mgr = new RoomManager({ now: () => clock.t });
  const conns = [];
  for (let i = 0; i < 10; i++) {
    const c = fakeConn();
    if (!i) mgr.create(c, { name: `P${i}` }); else mgr.join(c, conns[0].room.code, { name: `P${i}` });
    conns.push(c);
  }
  for (const c of conns.slice(1)) mgr.setReady(c, true);
  mgr.start(conns[0]);
  const room = conns[0].room;
  const start = conns[0].last(MSG.START);
  assert.equal(start.chests.length, FFA.chests.length);
  for (const c of start.chests) {
    assert.deepEqual(Object.keys(c).sort(), ['id', 'x', 'y', 'z'], 'START never reveals the rolled gun');
  }
  assert.deepEqual(start.loot, []);
  const players = [...room.players.values()];
  for (const p of players) {
    assert.equal(p.weapon, 3, 'every player starts on the pistol');
    assert.deepEqual([...p.own], ['pistol']);
    assert.deepEqual(Object.keys(p.ammo), ['pistol']);
    assert.deepEqual(p.ammo.pistol, { m: ARMS.pistol.mag, r: ARMS.pistol.res });
    const sp = FFA.spawns[p.spawn];
    assert.deepEqual([p.state.x, p.state.y, p.state.z, p.state.weapon], [sp.x, sp.y, sp.z, 3]);
  }
  const seen = new Set();
  for (let round = 0; round < 6; round++) {
    const order = players.map(p => p.spawn);
    assert.equal(new Set(order).size, order.length, 'no two players share a spawn');
    assert.ok(order.every(i => Number.isInteger(i) && i >= 0 && i < FFA.spawns.length));
    seen.add(order.join(','));
    if (round < 5) {
      // back to the lobby and start again: the next match re-deals the spawn slots
      room.state = 'lobby';
      for (const c of conns.slice(1)) mgr.setReady(c, true);
      mgr.start(conns[0]);
    }
  }
  assert.ok(seen.size > 1, 'spawns are shuffled per match, not fixed to join order');
});

test('chest preview: OPEN offers the gun without consuming the chest; TAKE equips it and removes the chest', async () => {
  const { mgr, conns, clock, room } = await match();
  const [A, B] = conns;
  assert.equal(room.combat.chests.length, FFA.chests.length);
  for (const c of room.combat.chests) {
    assert.ok(Number.isInteger(c.w) && c.w >= 0 && c.w < ORDER.length);
    assert.equal(c.name, FFA.chests.find(f => f.id === c.id).name);
  }
  // Walk the first player onto a chest (prefer one that is not a duplicate pistol) and open it.
  const c = room.combat.chests.find(x => x.w !== 3) || room.combat.chests[0];
  const at = FFA.chests.find(f => f.id === c.id);
  A.player.state.x = at.x; A.player.state.y = at.y; A.player.state.z = at.z;
  if (c.w === 3) A.player.ammo.pistol.m = 1;       // force the duplicate-pistol restock branch
  // Opening only previews: the chest and its roll stay in the world and nothing is equipped yet.
  assert.equal(room.combat.open(A.player, c.id), true);
  assert.deepEqual(A.last(MSG.OFFER), { t: MSG.OFFER, id: c.id, w: c.w, own: [3], cap: FFA.carryLimit, src: 'chest', at: c.name });
  assert.equal(B.last(MSG.OFFER), undefined, 'the preview is private to the player who opened it');
  assert.ok(room.combat.chests.some(x => x.id === c.id), 'opening does not consume the chest');
  assert.deepEqual([...A.player.own], ['pistol']);
  assert.equal(A.player.weapon, 3);
  // TAKE confirms straight away (the open throttle never blocks the confirmation).
  assert.equal(room.combat.take(A.player, c.id), true);
  const k = ORDER[c.w];
  if (c.w === 3) {
    assert.deepEqual([...A.player.own], ['pistol'], 'a pistol chest adds no duplicate weapon');
    assert.equal(A.player.weapon, 3);
    assert.equal(A.player.ammo.pistol.m, ARMS.pistol.mag, 'duplicate pickup refills the magazine');
  } else {
    assert.deepEqual([...A.player.own], ['pistol', k]);
    assert.equal(A.player.weapon, c.w, 'a fresh gun is equipped at once');
    assert.deepEqual(A.player.ammo[k], { m: ARMS[k].mag, r: ARMS[k].res });
  }
  assert.equal(room.combat.chests.length, FFA.chests.length - 1, 'the chest is consumed');
  assert.ok(!room.combat.chests.some(x => x.id === c.id));
  const taken = A.last(MSG.TAKEN);
  assert.deepEqual(taken, { t: MSG.TAKEN, id: c.id, by: A.player.id, w: c.w, out: -1 });
  assert.deepEqual(B.last(MSG.TAKEN), taken, 'everyone sees who took what');
  const ammo = A.last(MSG.AMMO);
  assert.deepEqual(ammo.list.find(e => e[0] === c.w), [c.w, ARMS[k].mag, ARMS[k].res]);
  // The chest cannot be opened twice, even from right on top of it.
  clock.t += 200;
  const mag = A.player.ammo[k].m;
  assert.equal(room.combat.open(A.player, c.id), false);
  assert.deepEqual(A.last(MSG.OFFER), { t: MSG.OFFER, id: null }, 'a stale preview is dismissed');
  assert.equal(room.combat.pickup(A.player, c.id), false);
  assert.equal(A.player.ammo[k].m, mag);
});

test('kill drops: every gun the victim carried falls as pickable loot, and respawn restores only the pistol', async () => {
  const { mgr, conns, clock, room } = await match();
  const [A, B] = conns;
  arm(B, 1); arm(B, 2);                            // B is carrying shotgun + sniper + pistol
  equip(mgr, A, 2);
  shoot(mgr, A, bodyAim(A.player, B.player));      // sniper kill
  assert.ok(B.player.dead);
  assert.deepEqual([...B.player.own], []);
  assert.deepEqual(B.player.ammo, {});
  const drops = B.last(MSG.LOOT).items;
  assert.deepEqual(drops.map(d => d.w).sort(), [1, 2, 3], 'all three guns dropped');
  const bom = B.player.state;
  for (const d of drops) {
    assert.equal(d.y, bom.y);
    assert.ok(Math.hypot(d.x - bom.x, d.z - bom.z) <= .43, 'drops fan out around the body');
    assert.ok(room.combat.loot.some(l => l.id === d.id && l.w === d.w));
  }
  assert.equal(new Set(drops.map(d => d.id)).size, 3);
  // The dead victim cannot preview or pick anything up.
  const shotgun = drops.find(d => d.w === 1), sniper = drops.find(d => d.w === 2), pistolDrop = drops.find(d => d.w === 3);
  A.player.state.x = shotgun.x; A.player.state.y = shotgun.y; A.player.state.z = shotgun.z;
  clock.t += 200;
  assert.equal(room.combat.open(B.player, shotgun.id), false, 'dead players cannot open loot');
  assert.equal(room.combat.take(B.player, shotgun.id), false, 'dead players cannot take loot');
  assert.equal(room.combat.pickup(B.player, shotgun.id), false, 'dead players cannot pick up loot');
  // A opens the shotgun drop (preview only), then confirms it by leaving the sniper behind.
  assert.equal(room.combat.open(A.player, shotgun.id), true);
  assert.equal(A.last(MSG.OFFER).src, 'loot');
  assert.ok(room.combat.loot.some(l => l.id === shotgun.id), 'the preview leaves the drop in the world');
  assert.equal(room.combat.take(A.player, shotgun.id, 2), true);
  assert.deepEqual([...A.player.own].sort(), ['pistol', 'shotgun']);
  assert.equal(A.player.weapon, 1);
  assert.deepEqual(A.player.ammo.shotgun, { m: ARMS.shotgun.mag, r: ARMS.shotgun.res });
  assert.deepEqual(A.last(MSG.TAKEN), { t: MSG.TAKEN, id: shotgun.id, by: A.player.id, w: 1, out: 2 });
  assert.deepEqual(B.last(MSG.TAKEN), A.last(MSG.TAKEN));
  assert.equal(room.combat.loot.some(l => l.id === shotgun.id), false);
  const swap1 = A.last(MSG.LOOT);
  assert.equal(swap1.swap, true);
  assert.equal(swap1.items[0].w, 2, 'the sniper A was carrying drops at A\'s feet');
  // OPEN has its own throttle, separate from TAKE: once the 120 ms open cooldown has passed,
  // previewing the sniper drop works while confirming inside the 150 ms pickup cooldown is ignored.
  clock.t += 130;
  assert.equal(room.combat.open(A.player, sniper.id), true);
  assert.equal(room.combat.take(A.player, sniper.id, 1), false);
  clock.t += 30;
  // A is at the carry limit (pistol + shotgun), so the fresh sniper needs a swap.
  assert.equal(room.combat.take(A.player, sniper.id), false);
  assert.equal(A.last(MSG.REJECT).why, 'carry');
  assert.deepEqual([...A.player.own], ['pistol', 'shotgun'], 'a refused take leaves the loadout unchanged');
  assert.ok(room.combat.loot.some(l => l.id === sniper.id), 'the sniper stays on the ground');
  assert.equal(A.last(MSG.OFFER).id, sniper.id, 'the preview is re-sent after a refused swap');
  // Swap out the shotgun (slot 1): it drops slightly ahead of A and the sniper is equipped.
  assert.equal(room.combat.take(A.player, sniper.id, 1), true);
  assert.deepEqual([...A.player.own].sort(), ['pistol', 'sniper']);
  assert.equal(A.player.weapon, 2);
  assert.equal(A.player.ammo.shotgun, undefined);
  assert.deepEqual(A.player.ammo.sniper, { m: ARMS.sniper.mag, r: ARMS.sniper.res });
  assert.deepEqual(A.last(MSG.TAKEN), { t: MSG.TAKEN, id: sniper.id, by: A.player.id, w: 2, out: 1 });
  const swap = A.last(MSG.LOOT);
  assert.equal(swap.swap, true);
  assert.equal(swap.items.length, 1);
  assert.equal(swap.items[0].w, 1, 'the swapped-out shotgun drops');
  const yaw = A.player.state.yaw || 0;
  assert.ok(Math.hypot(swap.items[0].x - (A.player.state.x - Math.sin(yaw) * .55), swap.items[0].z - (A.player.state.z - Math.cos(yaw) * .55)) < 1e-9);
  assert.ok(room.combat.loot.some(l => l.id === swap.items[0].id && l.w === 1));
  // Duplicate gun (the victim's dropped pistol) restocks without changing the loadout or equipped gun.
  A.player.state.x = pistolDrop.x; A.player.state.y = pistolDrop.y; A.player.state.z = pistolDrop.z;
  A.player.ammo.pistol = { m: 2, r: 1 };
  clock.t += 200;
  assert.equal(room.combat.open(A.player, pistolDrop.id), true);
  assert.equal(A.last(MSG.OFFER).own.join(), '2,3');
  assert.equal(room.combat.take(A.player, pistolDrop.id), true);
  assert.deepEqual(A.last(MSG.TAKEN), { t: MSG.TAKEN, id: pistolDrop.id, by: A.player.id, w: 3, out: -1 });
  assert.deepEqual([...A.player.own].sort(), ['pistol', 'sniper'], 'a duplicate adds no third gun');
  assert.equal(A.player.weapon, 2, 'a duplicate restock keeps the equipped gun');
  assert.deepEqual(A.player.ammo.pistol, { m: ARMS.pistol.mag, r: 1 + ARMS.pistol.res }, 'duplicate pickup refills the magazine and reserve');
  assert.deepEqual(room.combat.loot.map(l => l.w).sort(), [1, 2], 'only the two swapped-out guns are left');
  // B respawns with the pistol only; the swapped drops are still there for anyone to collect.
  clock.t += 3000; room.combat.tick(); B.player.protectUntil = 0;
  assert.equal(B.player.dead, false);
  assert.deepEqual([...B.player.own], ['pistol']);
  assert.equal(B.player.weapon, 3);
  assert.deepEqual(room.combat.loot.map(l => l.w).sort(), [1, 2]);
});

test('loot rules: duplicates restock up to the reserve cap; full loadouts need a valid swap; bad ids are ignored', async () => {
  const { mgr, conns, clock, room } = await match();
  const [A] = conns, pick = id => room.combat.pickup(A.player, id);
  arm(A, 1);                                       // owns pistol + shotgun (at the carry limit), shotgun not selected
  A.player.ammo.shotgun = { m: 2, r: 5 };
  const chest = room.combat.chests[5];
  chest.w = 1;                                     // force the roll so the test is deterministic
  const at = FFA.chests.find(f => f.id === chest.id);
  A.player.state.x = at.x; A.player.state.y = at.y; A.player.state.z = at.z;
  assert.equal(room.combat.open(A.player, chest.id), true);
  assert.deepEqual(A.last(MSG.OFFER).own, [1, 3]);
  assert.equal(room.combat.take(A.player, chest.id), true);
  assert.equal(A.player.weapon, 3, 'a duplicate pickup keeps the equipped gun');
  assert.deepEqual(A.player.ammo.shotgun, { m: ARMS.shotgun.mag, r: 5 + ARMS.shotgun.res });
  // Another shotgun at the player's feet, with the reserve now high enough to test the cap.
  A.player.ammo.shotgun.r = 40;
  room.combat.loot.push({ id: 'lt1', w: 1, x: at.x, y: at.y, z: at.z });
  clock.t += 200;
  assert.equal(pick('lt1'), true);
  assert.equal(A.player.ammo.shotgun.r, ARMS.shotgun.max, 'reserve capped at the gun maximum');
  // A fresh gun cannot be taken without a swap while the loadout is full, even via legacy pickup.
  room.combat.loot.push({ id: 'lt2', w: 2, x: at.x, y: at.y, z: at.z });
  clock.t += 200;
  assert.equal(pick('lt2'), false);
  assert.equal(A.last(MSG.REJECT).why, 'carry');
  assert.ok(room.combat.loot.some(l => l.id === 'lt2'), 'the refused item stays in the world');
  // Unknown, malformed and already-taken ids never grant anything.
  for (const [i, id] of [undefined, '', 'nope', 'x'.repeat(40), 42].entries()) {
    clock.t += 200;
    assert.equal(pick(id), false);
    assert.equal(room.combat.open(A.player, id), false);
  }
  assert.deepEqual([...A.player.own], ['pistol', 'shotgun']);
});

test('carry limit: a third gun needs a swap, the replaced gun drops ahead and the new one is equipped full', async () => {
  const { mgr, conns, clock, room } = await match();
  const [A] = conns;
  const c1 = room.combat.chests[0], c2 = room.combat.chests[1];
  c1.w = 0; c2.w = 1;
  const a1 = FFA.chests.find(f => f.id === c1.id), a2 = FFA.chests.find(f => f.id === c2.id);
  const go = at => { A.player.state.x = at.x; A.player.state.y = at.y; A.player.state.z = at.z; };
  go(a1);
  assert.equal(room.combat.open(A.player, c1.id), true);
  assert.equal(room.combat.take(A.player, c1.id), true);
  assert.deepEqual([...A.player.own], ['pistol', 'carbine']);
  assert.equal(A.player.weapon, 0);
  clock.t += 200; go(a2);
  A.player.state.yaw = Math.PI / 2;              // facing -X, so "ahead" is -X
  assert.equal(room.combat.open(A.player, c2.id), true);
  const offer = A.last(MSG.OFFER);
  assert.equal(offer.w, 1); assert.equal(offer.cap, FFA.carryLimit);
  assert.deepEqual(offer.own, [0, 3]);
  // Every invalid swap is refused with a refreshed preview and no change to the loadout.
  for (const bad of [undefined, null, 1, 2, '0', 1.5]) {
    clock.t += 200;
    assert.equal(room.combat.take(A.player, c2.id, bad), false, `swap=${String(bad)} refused`);
    assert.equal(A.last(MSG.REJECT).why, 'carry');
    assert.ok(room.combat.chests.some(c => c.id === c2.id));
    assert.deepEqual([...A.player.own], ['pistol', 'carbine']);
    assert.equal(A.last(MSG.OFFER).id, c2.id);
  }
  // Swap out the carbine (slot 0), which was the equipped gun: the shotgun takes over.
  clock.t += 200;
  assert.equal(room.combat.take(A.player, c2.id, 0), true);
  assert.deepEqual([...A.player.own].sort(), ['pistol', 'shotgun']);
  assert.equal(A.player.weapon, 1, 'the new gun is equipped');
  assert.equal(A.player.ammo.carbine, undefined);
  assert.deepEqual(A.player.ammo.shotgun, { m: ARMS.shotgun.mag, r: ARMS.shotgun.res });
  assert.deepEqual(A.last(MSG.TAKEN), { t: MSG.TAKEN, id: c2.id, by: A.player.id, w: 1, out: 0 });
  const drop = A.last(MSG.LOOT);
  assert.equal(drop.swap, true);
  assert.equal(drop.items.length, 1);
  assert.equal(drop.items[0].w, 0, 'the replaced carbine drops');
  assert.ok(Math.abs(drop.items[0].x - (a2.x - Math.sin(Math.PI / 2) * .55)) < 1e-9, 'the drop sits 0.55 m ahead');
  assert.ok(Math.abs(drop.items[0].z - a2.z) < 1e-9);
  assert.deepEqual(A.last(MSG.AMMO).list, [[1, ARMS.shotgun.mag, ARMS.shotgun.res], [3, ARMS.pistol.mag, ARMS.pistol.res]], 'AMMO lists only the two carried guns');
  // The swapped-out carbine is real world loot: preview it and take it back by swapping the pistol.
  clock.t += 200; A.player.state.yaw = 0; go(drop.items[0]);
  assert.equal(room.combat.open(A.player, drop.items[0].id), true);
  assert.equal(A.last(MSG.OFFER).src, 'loot');
  assert.equal(A.last(MSG.OFFER).w, 0);
  assert.equal(room.combat.take(A.player, drop.items[0].id, 3), true);
  assert.deepEqual([...A.player.own].sort(), ['carbine', 'shotgun']);
  assert.equal(A.player.weapon, 0);
  assert.equal(A.last(MSG.TAKEN).out, 3);
  assert.equal(room.combat.chests.length, FFA.chests.length - 2, 'both opened chests are gone');
});

test('preview lifecycle: CANCEL clears the preview without taking, and a rival take cancels it too', async () => {
  const { mgr, conns, clock, room } = await match();
  const [A, B] = conns;
  const c = room.combat.chests[0]; c.w = 0;
  const at = FFA.chests.find(f => f.id === c.id);
  for (const C of [A, B]) { C.player.state.x = at.x; C.player.state.y = at.y; C.player.state.z = at.z; }
  // Open throttle: a second OPEN inside 120 ms is ignored; after it a fresh OPEN succeeds.
  assert.equal(room.combat.open(A.player, c.id), true);
  assert.equal(room.combat.open(A.player, c.id), false);
  assert.equal(A.player.preview?.id, c.id);
  clock.t += 150;
  room.combat.cancel(A.player, 'not-this-one');
  assert.equal(A.player.preview?.id, c.id, 'a cancel for another item is ignored');
  room.combat.cancel(A.player, c.id);
  assert.equal(A.player.preview, null);
  clock.t += 200;
  assert.equal(room.combat.take(A.player, c.id), false, 'taking without a live preview is refused');
  assert.deepEqual(A.last(MSG.OFFER), { t: MSG.OFFER, id: null });
  assert.ok(room.combat.chests.some(x => x.id === c.id), 'the chest is still there');
  // Out of reach: a preview is refused and dismissed.
  clock.t += 200;
  const sx = A.player.state.x; A.player.state.x = sx + 6;
  assert.equal(room.combat.open(A.player, c.id), false);
  assert.deepEqual(A.last(MSG.OFFER), { t: MSG.OFFER, id: null });
  A.player.state.x = sx;
  // Both players open the same chest; the first to confirm takes it and the other preview closes.
  clock.t += 200;
  assert.equal(room.combat.open(A.player, c.id), true);
  assert.equal(room.combat.open(B.player, c.id), true);
  assert.equal(room.combat.take(A.player, c.id), true);
  assert.deepEqual(B.last(MSG.CANCEL), { t: MSG.CANCEL, id: c.id });
  assert.equal(B.player.preview, null);
  clock.t += 200;
  assert.equal(room.combat.take(B.player, c.id), false);
  assert.deepEqual(B.last(MSG.OFFER), { t: MSG.OFFER, id: null });
  assert.deepEqual([...B.player.own], ['pistol']);
});

test('respawn placement: the server picks the furthest validated spawn from living opponents', async () => {
  const { mgr, conns, clock, room } = await match();
  const [A, B] = conns;
  equip(mgr, A, 2);
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.ok(B.player.dead);
  clock.t += 3000; room.combat.tick();
  assert.equal(B.player.dead, false);
  // A is still at the front lawn spawn; the respawn must maximise distance from A.
  const dist = i => { const s = FFA.spawns[i]; return Math.min(Math.hypot(s.x - A.player.state.x, s.z - A.player.state.z), 60); };
  const best = Math.max(...FFA.spawns.map((_, i) => dist(i)));
  assert.ok(dist(B.player.spawn) > best - .02, 'respawn chose a furthest valid spawn');
  assert.ok(B.player.spawn !== 0, 'never respawns on top of the live opponent');
  const sp = FFA.spawns[B.player.spawn];
  assert.deepEqual([B.player.state.x, B.player.state.y, B.player.state.z, B.player.state.yaw], [sp.x, sp.y, sp.z, sp.yaw]);
});

test('match end clears the remaining chests and dropped guns', async () => {
  const { mgr, conns, room } = await match();
  const [A, B] = conns;
  equip(mgr, A, 2);
  room.combat.scores.get(A.player.id).k = FFA.killLimit - 1;
  shoot(mgr, A, bodyAim(A.player, B.player));
  assert.equal(room.state, 'lobby');
  assert.equal(room.combat.chests.length, 0);
  assert.equal(room.combat.loot.length, 0);
});

// ---------------------------------------------------------------------------
// live server sessions: the real wire path (JSON control + binary fire/shot)
// ---------------------------------------------------------------------------
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(fn, ms = 4000) {
  const t0 = Date.now();
  for (;;) { const v = fn(); if (v) return v; if (Date.now() - t0 > ms) throw new Error('timeout waiting for message'); await wait(15); }
}
function wsOpen(port) {
  return new Promise((res, rej) => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`);
    const msgs = [];
    ws.on('message', (d, bin) => msgs.push({ bin, d: bin ? Buffer.from(d) : JSON.parse(d.toString()) }));
    ws.on('open', () => res({ ws, msgs }));
    ws.on('error', rej);
  });
}
const j = (c, t) => c.msgs.find(m => !m.bin && m.d.t === t);
const send = (c, o) => c.ws.send(JSON.stringify(o));
let LIVE_SEQ = 0;
function liveFrame(player, over = {}) {
  const h = headOf(player);
  return { tick: 0, x: h.x, y: h.y, z: h.z, dx: 0, dy: 0, dz: -1, weapon: player.weapon, ads: 1, heat: 0, seq: ++LIVE_SEQ, ...over };
}
async function bootPair({ grantGuns = true } = {}) {
  const clock = { t: 9_000_000 };
  const srv = createMpServer({ now: () => clock.t, serveStatic: false });
  const { port } = await srv.listen(0, '127.0.0.1');
  const A = await wsOpen(port), B = await wsOpen(port);
  send(A, { t: 'create', name: 'Alice' });
  const wa = await until(() => j(A, 'welcome'));
  send(B, { t: 'join', code: wa.d.room.code, name: 'Bob' });
  await until(() => j(B, 'welcome'));
  send(B, { t: 'ready', ready: true });
  send(A, { t: 'start' });
  await until(() => j(A, 'start') && j(B, 'start'));
  const room = [...srv.rooms.rooms.values()][0];
  room.combat.solid = await srv.rooms.world;
  const [pa, pb] = [...room.players.values()];
  place(pa, 0); place(pb, 5);
  if (grantGuns) { grant(pa, 0); grant(pa, 2); room.combat.setWeapon(pa, 0); }   // the live shooter carries a carbine and a sniper
  return { clock, srv, A, B, pa, pb, room };
}

test('live combat: rifle hit, reload rejection, sniper kill and timed respawn over the wire', async () => {
  const { clock, srv, A, B, pa, pb } = await bootPair();
  try {
    // rifle body shot: binary FIRE in, SHOT broadcast + DMG to the victim
    A.ws.send(encodeFire(liveFrame(pa, bodyAim(pa, pb))));
    const shot = await until(() => A.msgs.find(m => m.bin && m.d[0] === 0x31));
    const ds = decodeShot(shot.d);
    assert.equal(ds.hits.length, 1);
    assert.equal(ds.hits[0].dmg, 28);
    assert.equal(ds.hits[0].hp, 72);
    const dmg = await until(() => j(B, 'dmg'));
    assert.equal(dmg.d.d, 28);
    assert.equal(dmg.d.from, pa.id);

    // JSON reload starts, firing during it is rejected by the server
    send(A, { t: 'reload', w: 0 });
    await wait(30);
    clock.t += 100;
    A.ws.send(encodeFire(liveFrame(pa, bodyAim(pa, pb))));
    const rj = await until(() => j(A, 'reject'));
    assert.equal(rj.d.why, 'reload');

    // switch to the sniper, let the reload finish on the server tick, then kill
    send(A, { t: 'weapon', w: 2 });
    clock.t += 3000;
    await wait(120);                              // server tick completes the reload
    A.ws.send(encodeFire(liveFrame(pa, bodyAim(pa, pb))));
    const kill = await until(() => j(B, 'kill'));
    assert.equal(kill.d.k, pa.id);
    assert.equal(kill.d.v, pb.id);
    assert.equal(kill.d.w, 2);
    assert.ok(pb.dead);
    // the victim's pistol falls where they died, announced to the room
    const loot = await until(() => j(B, 'loot'));
    assert.equal(loot.d.items.length, 1);
    assert.equal(loot.d.items[0].w, 3, 'pistol drop');
    assert.ok(Math.hypot(loot.d.items[0].x - pb.state.x, loot.d.items[0].z - pb.state.z) < .01);

    // respawn after the configured delay: back to the pistol only, full ammo restored
    clock.t += 3000;
    const rs = await until(() => j(B, 'respawn'));
    assert.equal(rs.d.hp, FFA.health);
    assert.equal(rs.d.weapon, 3);
    assert.deepEqual(rs.d.own, [3]);
    assert.equal(pb.dead, false);
    assert.equal(pb.hp, FFA.health);
    assert.equal(pb.ammo.pistol.m, ARMS.pistol.mag);
    assert.equal(pb.ammo.sniper, undefined, 'respawn took the sniper away');
    const ammo = await until(() => j(B, 'ammo'));
    assert.deepEqual(ammo.d.list, [[3, ARMS.pistol.mag, ARMS.pistol.res]]);
  } finally { await srv.close(); }
});

test('live loot: OPEN returns a private OFFER, TAKE equips, and a full loadout must swap', async () => {
  const { clock, srv, A, B, pa, room } = await bootPair({ grantGuns: false });
  try {
    const c1 = room.combat.chests[0], c2 = room.combat.chests[1];
    c1.w = 0; c2.w = 1;
    const a1 = FFA.chests.find(f => f.id === c1.id), a2 = FFA.chests.find(f => f.id === c2.id);
    const offers = () => A.msgs.filter(m => !m.bin && m.d.t === 'offer');
    const lastOffer = id => until(() => { const o = offers().at(-1); return o && o.d.id === id ? o : null; });

    // OPEN shows the chest's gun to the opener only; the chest stays in the world.
    Object.assign(pa.state, { x: a1.x, y: a1.y, z: a1.z });
    send(A, { t: MSG.OPEN, id: c1.id });
    const off1 = await lastOffer(c1.id);
    assert.deepEqual([off1.d.id, off1.d.w, off1.d.cap, off1.d.src, off1.d.at], [c1.id, 0, FFA.carryLimit, 'chest', c1.name]);
    assert.deepEqual(off1.d.own, [3]);
    assert.equal(j(B, MSG.OFFER), undefined, 'the offer is not broadcast');
    assert.ok(room.combat.chests.some(c => c.id === c1.id), 'nothing is consumed by OPEN');
    assert.equal(pa.preview?.id, c1.id);

    // TAKE confirms the preview and equips the carbine with full ammo.
    send(A, { t: MSG.TAKE, id: c1.id });
    const taken1 = await until(() => A.msgs.find(m => !m.bin && m.d.t === MSG.TAKEN && m.d.id === c1.id));
    assert.deepEqual(taken1.d, { t: MSG.TAKEN, id: c1.id, by: pa.id, w: 0, out: -1 });
    assert.deepEqual([...pa.own], ['pistol', 'carbine']);
    assert.equal(pa.weapon, 0);

    // Second chest: the loadout is full (pistol + carbine). A take without a swap is refused
    // with reason 'carry' and a fresh OFFER; no swap is consumed by the refusal.
    Object.assign(pa.state, { x: a2.x, y: a2.y, z: a2.z });
    clock.t += 300;
    send(A, { t: MSG.OPEN, id: c2.id });
    const off2 = await lastOffer(c2.id);
    assert.equal(off2.d.w, 1);
    assert.deepEqual(off2.d.own, [0, 3]);
    send(A, { t: MSG.TAKE, id: c2.id });
    const rej = await until(() => A.msgs.find(m => !m.bin && m.d.t === MSG.REJECT));
    assert.equal(rej.d.why, 'carry');
    await until(() => offers().length >= 3 && offers().at(-1).d.id === c2.id);
    assert.deepEqual([...pa.own], ['pistol', 'carbine']);
    assert.ok(room.combat.chests.some(c => c.id === c2.id), 'the chest survives a refused take');

    // A valid swap names the carried gun to leave behind (carbine = slot 0): it drops in the
    // world, the shotgun takes its place, and everyone is told about both.
    send(A, { t: MSG.TAKE, id: c2.id, swap: 0 });
    const taken2 = await until(() => A.msgs.find(m => !m.bin && m.d.t === MSG.TAKEN && m.d.id === c2.id));
    assert.deepEqual(taken2.d, { t: MSG.TAKEN, id: c2.id, by: pa.id, w: 1, out: 0 });
    assert.deepEqual([...pa.own].sort(), ['pistol', 'shotgun']);
    assert.equal(pa.weapon, 1);
    const drop = await until(() => B.msgs.find(m => !m.bin && m.d.t === MSG.LOOT && m.d.swap));
    assert.equal(drop.d.items.length, 1);
    assert.equal(drop.d.items[0].w, 0, 'the swapped-out carbine is broadcast as loot');
    const ammo = await until(() => A.msgs.filter(m => !m.bin && m.d.t === MSG.AMMO).at(-1));
    assert.deepEqual(ammo.d.list.map(e => e[0]), [1, 3], 'AMMO lists only the two carried guns');

    // CANCEL dismisses a preview without consuming the chest; a later TAKE has no preview.
    const c3 = room.combat.chests.find(c => c.id !== c1.id && c.id !== c2.id); c3.w = 2;
    Object.assign(pa.state, { x: c3.x, y: c3.y, z: c3.z });
    clock.t += 300;
    send(A, { t: MSG.OPEN, id: c3.id });
    await lastOffer(c3.id);
    send(A, { t: MSG.CANCEL, id: c3.id });
    await until(() => pa.preview === null);
    assert.ok(room.combat.chests.some(c => c.id === c3.id), 'CANCEL leaves the chest in place');
    clock.t += 300;
    send(A, { t: MSG.TAKE, id: c3.id });
    await lastOffer(null);
    assert.deepEqual([...pa.own].sort(), ['pistol', 'shotgun']);
    assert.ok(room.combat.chests.some(c => c.id === c3.id));
  } finally { await srv.close(); }
});

test('live isolation: two rooms fight at identical coordinates without crossing', async () => {
  const clock = { t: 9_500_000 };
  const srv = createMpServer({ now: () => clock.t, serveStatic: false });
  try {
    const { port } = await srv.listen(0, '127.0.0.1');
    const A = await wsOpen(port), B = await wsOpen(port), C = await wsOpen(port), D = await wsOpen(port);
    send(A, { t: 'create', name: 'A1' });
    const code1 = (await until(() => j(A, 'welcome'))).d.room.code;
    send(B, { t: 'join', code: code1, name: 'B1' });
    send(C, { t: 'create', name: 'A2' });
    const code2 = (await until(() => j(C, 'welcome'))).d.room.code;
    send(D, { t: 'join', code: code2, name: 'B2' });
    await until(() => j(B, 'welcome') && j(D, 'welcome'));
    send(B, { t: 'ready', ready: true }); send(D, { t: 'ready', ready: true });
    send(A, { t: 'start' }); send(C, { t: 'start' });
    await until(() => j(A, 'start') && j(B, 'start') && j(C, 'start') && j(D, 'start'));
    const [r1, r2] = [...srv.rooms.rooms.values()];
    r1.combat.solid = r2.combat.solid = await srv.rooms.world;
    const pa = [...r1.players.values()][0], pb = [...r1.players.values()][1];
    const pc = [...r2.players.values()][0], pd = [...r2.players.values()][1];
    place(pa, 0); place(pb, 5); place(pc, 0); place(pd, 5);   // same world coordinates
    grant(pa, 0); r1.combat.setWeapon(pa, 0); grant(pc, 0); r2.combat.setWeapon(pc, 0);
    A.ws.send(encodeFire(liveFrame(pa, bodyAim(pa, pb))));
    await until(() => j(B, 'dmg'));
    await wait(150);
    assert.equal(pb.hp, FFA.health - 28, 'room 1 took the hit');
    assert.equal(pd.hp, FFA.health, 'room 2 occupant at the same spot untouched');
    assert.equal(D.msgs.filter(m => m.bin && m.d[0] === 0x31).length, 0, 'no stray shot frames');
    assert.equal(D.msgs.filter(m => !m.bin && (m.d.t === 'dmg' || m.d.t === 'kill')).length, 0);
    assert.equal(r1.state, 'playing');
    assert.equal(r2.state, 'playing');
    // room 2 still fights normally
    C.ws.send(encodeFire(liveFrame(pc, bodyAim(pc, pd))));
    await until(() => j(D, 'dmg'));
    assert.equal(pd.hp, FFA.health - 28);
    for (const c of [A, B, C, D]) c.ws.close();
  } finally { await srv.close(); }
});

test('live load: a ten-player room starts, all nine fire at once, one kill, snapshots for everyone', async () => {
  const clock = { t: 9_700_000 };
  const srv = createMpServer({ now: () => clock.t, serveStatic: false });
  try {
    const { port } = await srv.listen(0, '127.0.0.1');
    const clients = [];
    const first = await wsOpen(port); clients.push(first);
    send(first, { t: 'create', name: 'P0' });
    const code = (await until(() => j(first, 'welcome'))).d.room.code;
    for (let i = 1; i < 10; i++) {
      const c = await wsOpen(port); clients.push(c);
      send(c, { t: 'join', code, name: `P${i}` });
      await until(() => j(c, 'welcome'));
      send(c, { t: 'ready', ready: true });
    }
    send(first, { t: 'start' });
    await until(() => clients.every(c => j(c, 'start')), 6000);
    const room = [...srv.rooms.rooms.values()][0];
    assert.equal(room.players.size, 10, 'capacity 10 accepted');
    room.combat.solid = await srv.rooms.world;
    const players = [...room.players.values()];
    const victim = players[0];
    place(victim, 5);
    // shooters stand on the line perpendicular to the fire direction through the origin, so
    // nobody's ray passes through anybody else on the way to the victim.
    const { far } = dirs(), perp = { x: -far.z, z: far.x };
    const offsets = [0, .7, -.7, 1.4, -1.4, 2.1, -2.1, 2.8, -2.8];
    const shooters = players.slice(1);
    shooters.forEach((p, i) => {
      p.state.x = ORIGIN.x + perp.x * offsets[i]; p.state.y = ORIGIN.y; p.state.z = ORIGIN.z + perp.z * offsets[i];
      p.state.eye = EYE; p.protectUntil = 0;
      const h = headOf(p), chest = new THREE.Vector3(victim.state.x, victim.state.y + .6, victim.state.z);
      assert.ok(solid.see(new THREE.Vector3(h.x, h.y, h.z), chest), `shooter ${i} has line of sight`);
    });
    victim.protectUntil = 0;
    const byId = new Map(players.map((p, i) => [p.id, clients[i]]));
    shooters.forEach(p => byId.get(p.id).ws.send(encodeFire(liveFrame(p, bodyAim(p, victim)))));
    await until(() => victim.dead, 5000);
    assert.equal(victim.hp, 0);
    // snapshots run at 20 Hz; give every client a moment to receive one
    await until(() => clients.every(c => c.msgs.some(m => m.bin && m.d[0] === 0x20)), 3000);
    for (const c of clients) {
      assert.ok(c.msgs.some(m => !m.bin && m.d.t === 'kill' && m.d.v === victim.id), 'everyone got the kill feed entry');
      assert.ok(c.msgs.some(m => m.bin && m.d[0] === 0x31), 'everyone got confirmed shot frames');
      assert.ok(c.msgs.some(m => m.bin && m.d[0] === 0x20), 'snapshots flowing');
      const snap = c.msgs.find(m => m.bin && m.d[0] === 0x20);
      assert.equal(decodeSnapshot(snap.d).players.length, 10, 'snapshot carries all ten players');
    }
    assert.equal(room.combat.scores.get(victim.id).d, 1, 'exactly one death recorded');
    const killers = [...room.combat.scores.values()].reduce((n, s) => n + s.k, 0);
    assert.equal(killers, 1, 'exactly one kill recorded');
    const health = await (await fetch(`http://127.0.0.1:${port}/health`)).json();
    assert.equal(health.players, 10);
    assert.equal(health.ok, true);
    // the victim respawns on the next window
    clock.t += 3000;
    await until(() => j(byId.get(victim.id), 'respawn'), 3000);
    assert.equal(victim.dead, false);
    for (const c of clients) c.ws.close();
  } finally { await srv.close(); }
});
