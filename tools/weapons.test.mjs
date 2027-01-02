import test from 'node:test';
import assert from 'node:assert/strict';
import { Object3D, PerspectiveCamera, Vector3 } from 'three';
import { ARMS, damageAt, shotRange } from '../shared/arms.js';
import { Combat } from '../server/combat.js';
import { Arsenal } from '../src/weapons.js';
import { Player } from '../src/player.js';
import { MpSession } from '../src/mp/session.js';
import { K } from '../src/scale.js';

const rad = Math.PI / 180;
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, `${a} should be close to ${b}`);

// Run the real firing code without needing a WebGL context. The target reports a
// fixed impact depth for every pellet so we can compare sums independently of spread.
function lane(key, depth = Infinity) {
  const shots = [], damage = [], paths = [], target = {};
  const pl = new Player({ floor: () => ({ y: 0 }) }), C = new PerspectiveCamera();
  const G = {
    pl, C, time: 0, fpBody: true, snd() {}, hud: { hit() {}, weapon() {} },
    mp: { onFire(o, dir, ads, heat) { shots.push({ dir: dir.clone(), heat }); } },
    solid: { ray(o, d, range) { near(range, shotRange(ARMS[key])); } },
    army: {
      hitscan(o, d, lim, skip) {
        if (!skip.has(target) && depth < lim) return { e: target, t: depth, f: 1, name: 'body' };
      },
      damage(e, n) { damage.push(n); },
    },
    fx: { sparks() {}, flash() {}, casing() {}, add() {}, tracer(m, end) { paths.push(end.distanceTo(C.position)); } },
  };
  const gun = { o: new Object3D(), g: { muzzle: [0,0,0], sight: [0,0,0], eye: 0 }, mv: {},
    r: new Object3D(), l: new Object3D(), R: new Vector3(), L: new Vector3() };
  const arms = Object.assign(Object.create(Arsenal.prototype), {
    G, cur: key, m: { [key]: gun }, am: { [key]: { m: ARMS[key].mag } },
    st: 'idle', cd: 0, t: 0, a: 0, shots: 0, hits: 0, heat: 0, kr: 0, kz: 0, tN: 0, tM: 0,
    root: new Object3D(), mf: new Object3D(), fl: new Object3D(), sw: new Vector3(), gm: [], gn: [],
  });
  pl.cam(C);
  return { arms, pl, C, shots, damage, paths };
}

// Centre a capsule on the server's unspread ray with its front at the given depth.
function trace(key, depth) {
  const combat = new Combat(), ends = [], z = -depth - .25;
  const target = { id: 1, ax: 0, ay: -1, az: z, bx: 0, by: 1, bz: z, r: .25, hx: 0, hy: 1, hz: z, hr: .1 };
  const hits = combat._trace(0, 0, 0, 0, 0, -1, ARMS[key], 0, [target], ends);
  return { damage: hits.get(target)?.dmg ?? 0, paths: ends.map(p => -p.z) };
}

for (const [key, base, full, min, fade, range, pellets] of [
  ['carbine', 28, 40, 16, 120, 200, 1],
  ['shotgun', 16, 9, 3, 32, 45, 9],
  ['sniper', 150, 180, 90, 400, 420, 1],
  ['pistol', 36, 20, 14, 65, 90, 1],
]) {
  test(`${key}: full damage, linear falloff, minimum damage and maximum range`, () => {
    const w = ARMS[key];
    near(shotRange(w), range * K);
    for (const [metres, expected] of [[1, base], [full, base], [(full + fade) / 2, (base + min) / 2],
      [fade, min], [range - .01, min], [range, 0], [range + .01, 0]]) {
      const t = metres * K;
      near(damageAt(w, t), expected);
      const client = lane(key, t);
      client.arms.fire();
      assert.equal(client.damage.length, expected ? 1 : 0);
      near(client.damage[0] ?? 0, expected * pellets);
      // Intersection math can shift an exact boundary by a few ulps.
      if (metres === range) continue;
      const server = trace(key, t);
      near(server.damage, expected * pellets);
      if (!expected) {
        assert.equal(server.paths.length, Math.min(3, pellets));
        assert.equal(client.paths.length, server.paths.length);
        for (const length of [...client.paths, ...server.paths]) near(length, range * K);
      }
    }
  });
}

test('the HUD shows one round consumed per shot, including multi-pellet shells', () => {
  for (const [key, w] of Object.entries(ARMS)) {
    const { arms } = lane(key);
    const displayed = [];
    arms.G.hud.weapon = a => displayed.push(a.am[a.cur].m);
    arms.fire(); arms.fire();
    assert.deepEqual(displayed, [w.mag - 1, w.mag - 2]);
  }
});

test('each gun kicks after the shot; aiming and crouching reduce kick and climb', () => {
  for (const [key, up, climb] of [['carbine', .55, .15], ['shotgun', 2.5, .68], ['sniper', 3.05, .52], ['pistol', .95, .18]]) {
    for (const [ads, crouch, scale] of [[0,false,1], [1,false,.72], [0,true,.8], [1,true,.576]]) {
      const { arms, pl, shots } = lane(key);
      pl.crouch = crouch; arms.a = ads; arms.fire();
      near(shots[0].dir.y, 0); near(pl.rec.x, 0);
      near(pl.pitch, climb * rad * scale);
      pl.recover(1 / 16);
      near(pl.rec.x, up * rad * scale);
      assert.ok(Math.abs(pl.rec.y) <= arms.w.rec.side * rad * scale);
    }
  }
});

test('sustained fire raises follow-up aim and increases climb; pausing cools the rifle', () => {
  const { arms, pl, C, shots } = lane('carbine');
  const frame = fire => {
    pl.recover(1 / 60); pl.cam(C); arms.update(1 / 60, { fire });
  };
  frame(true);
  const first = pl.pitch;
  for (let i = 0; i < 60; i++) frame(true);
  assert.ok(shots.length >= 9 && shots[1].dir.y > first);
  assert.ok(shots.at(-1).heat > shots[1].heat && pl.pitch > first * shots.length);
  const climb = pl.pitch;
  for (let i = 0; i < 120; i++) frame(false);
  assert.equal(arms.heat, 0); assert.equal(pl.rec.lengthSq(), 0);
  frame(true);
  near(pl.pitch - climb, first);
});

test('recovery is independent of frame rate, and spawning cancels residual movement', () => {
  const { pl } = lane('pistol');
  for (const fps of [30, 60, 120, 144]) {
    pl.kick(.04, -.01, .02);
    for (let i = 0; i < fps / 6; i++) pl.recover(1 / fps);
    const factor = (16 / 6) * Math.exp(1 - 16 / 6);
    near(pl.rec.x, .04 * factor); near(pl.rec.y, -.01 * factor); near(pl.pitch, .02);
    pl.put(0, 0, 0, 0);
    assert.equal(pl.rec.lengthSq() + pl.recv.lengthSq() + pl.pitch, 0);
  }
});

test('switching guns clears heat and view-model kick without undoing aim climb', () => {
  const { arms, pl } = lane('carbine');
  arms.own = new Set(['carbine', 'pistol']);
  arms.m.pistol = lane('pistol').arms.m.pistol;
  arms.am.pistol = { m: ARMS.pistol.mag };
  arms.fire();
  const pitch = pl.pitch;
  assert.ok(arms.heat > 0 && arms.kz > 0 && arms.kr > 0);
  arms.update(.01, { slot: 3 });
  assert.equal(arms.st, 'lower');
  for (let i = 0; i < 13; i++) arms.update(1 / 60, {});
  assert.equal(arms.cur, 'pistol');
  assert.deepEqual([arms.heat, arms.kz, arms.kr], [0, 0, 0]);
  near(pl.pitch, pitch);
});

test('multiplayer respawn clears recoil and heat only for the local player', () => {
  const { arms, pl } = lane('carbine');
  // Respawn restarts the kit with the pistol only; the partial test rig only models reset's state fields.
  arms.reset = function (o = {}) {
    this.own = new Set(o.own || ['pistol']); this.cur = o.first || 'pistol';
    this.am = { pistol: { m: ARMS.pistol.mag, r: ARMS.pistol.res } };
    this.heat = this.kz = this.kr = 0; this.st = 'idle'; this.t = 0; this.a = 0; this.cd = 0; this.tN = 0; this.tM = 0; this.off = false;
  };
  const session = { id: 1, playing: true, offer: null, _closeOffer() {}, G: { pl, arms } };
  const spawn = id => MpSession.prototype._respawn.call(session, { id, hp: 100, x: 2, y: 0, z: 2, yaw: 1 });
  arms.fire(); pl.recover(.04);
  spawn(2);
  assert.ok(arms.heat > 0 && pl.rec.x > 0 && pl.pitch > 0);
  spawn(1);
  assert.equal(arms.cur, 'pistol');
  assert.deepEqual([...arms.own], ['pistol']);
  assert.deepEqual([arms.heat, arms.kz, arms.kr, pl.rec.lengthSq(), pl.recv.lengthSq(), pl.pitch], [0, 0, 0, 0, 0, 0]);
  near(pl.yaw, 1);
});
