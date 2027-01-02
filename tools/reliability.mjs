import test from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createMpServer } from '../server/app.js';
import { RoomManager } from '../server/rooms.js';
import { FFA, MP } from '../shared/config.js';
import { F, encodeInput, decodeShot, decodeSnapshot, BIN } from '../shared/protocol.js';
import { MpSession } from '../src/mp/session.js';
import { Remotes } from '../src/mp/remote.js';
import { ARMS, ORDER } from '../shared/arms.js';
import { contact } from '../shared/contact.js';
import { FX } from '../src/fx.js';
import { Vector3 } from 'three';

test('steady playback, bounded projection, no wall drift, jitter recovery and gap reset', () => {
  const net = {rtt: 50}, rem = new Remotes({mp:{net}});
  rem.meta.set(2, {id:2}); rem.avatars.set(2, {update(){}});
  const push = (tick, at, x, flags = F.ON) => rem.push({tick,players:[{id:2,state:{
    seq:tick, x,y:0,z:0, vx:4,vy:0,vz:0, flags, ph:tick*.15, eye:1, slide:0, dip:0, lift:0,
    yaw:tick%2 ? Math.PI-.01 : -Math.PI+.01, pitch:0, roll:0, weapon:0,
  }}]},at);
  push(1,0,0); push(2,50,.2); push(3,100,.4,F.ON|F.ADS|F.RELOAD);
  rem.step(.016,115);
  assert.equal(rem.cursor,77);
  assert.ok(Math.abs(rem.cur.get(2).p.x-.308)<.001);
  assert.ok(Math.abs(rem.cur.get(2).yaw)>3.12);
  assert.ok(rem.cur.get(2).ads && rem.cur.get(2).reload);
  rem.step(.016,184); assert.equal(rem.renderTick,3);
  assert.ok(Math.abs(rem.cur.get(2).p.x-.528)<.001);
  push(4,185,.4); rem.step(.016,240); assert.equal(rem.cur.get(2).p.x,.4);
  assert.ok(240-rem.cursor>38 && 240-rem.cursor<=82);
  const cursor = rem.cursor;
  push(5,242,.4); push(4,243,-10); rem.step(.016,243);
  assert.ok(rem.cursor>=cursor); assert.equal(rem.buf.at(-1).tick,5);
  net.rtt=200; rem.step(.016,250); assert.equal(rem.cursor,250);
  push(18,900,20); rem.step(.016,900);
  assert.equal(rem.buf.length,1); assert.equal(rem.cur.get(2).p.x,20);
});

test('remote gunfire stays behind cover and clips the muzzle path against the nearer wall', () => {
  const paths = [], flashes = [];
  let covered = true;
  const rem = new Remotes({
    solid: { see: () => !covered, ray: () => ({t: .25}) },
    fx: { remoteFlash: p => flashes.push(p), incoming: (p,d,len) => paths.push(len) },
  });
  rem.avatars.set(2, {ready:true, fire(){}, update(){}, muzzle: p => p.set(.1,.9,-.5)});
  rem.cur.set(2, {p:new Vector3(), eye:1, lift:0, dip:0});
  for (covered of [true,false]) {
    rem.shot({src:2, weapon:0, dx:0, dy:0, dz:-1, ends:[{x:0,y:1,z:-5}]});
    rem.step(.016,100);
  }
  assert.deepEqual(flashes,[new Vector3(0,1,0),new Vector3(.1,.9,-.5)]);
  assert.deepEqual(paths,[.25,.25]);
});

test('head-on tracer remains visible for multiple slow frames and stops at the endpoint', () => {
  const fx = Object.assign(Object.create(FX.prototype), {im:[],rounds:[]});
  const camera = {position:new Vector3(0,0,-1)};
  fx.incoming(new Vector3(),new Vector3(0,0,-1),.9,1);
  const tips = [];
  for (let i=0; i<5; i++) {
    fx._rounds(.05,camera);
    for (const q of fx.im) {
      assert.ok(q[2] >= -.9 && q[2]-q[5] <= 1e-6);
      if (q[5] === 0) tips.push(q[2]);
    }
    fx.im.length=0;
  }
  assert.ok(tips.length>=2 && tips[1]<tips[0]); assert.equal(fx.rounds.length,0);
});

async function until(fn) {
  const end = Date.now() + 5000;
  do { const result = fn(); if (result) return result; await wait(10); } while (Date.now() < end);
  throw Error('Timed out: ' + fn);
}
async function connect(port, delay = 0) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`), messages = [];
  const deliver = (bytes, binary) => {
    if (!binary) messages.push(JSON.parse(bytes));
    else if (bytes[0] === BIN.SHOT) messages.push({ t: 'shot', ...decodeShot(bytes) });
    else messages.push({ t: 'snap', at: performance.now(), ...decodeSnapshot(bytes) });
  };
  ws.on('message', (bytes, binary) => delay ? setTimeout(deliver, delay, bytes, binary) : deliver(bytes, binary));
  const sendBin = data => delay ? setTimeout(() => { if (ws.readyState === 1) ws.send(data); }, delay) : ws.send(data);
  await once(ws, 'open');
  return { ws, messages, sendBin, send: (t, data) => sendBin(JSON.stringify({ t, ...data })),
    next: t => until(() => { const i = messages.findIndex(m => m.t === t); if (i >= 0) return messages.splice(i, 1)[0]; }) };
}

test('full room: host drop, migration, reserved slot, restored stats, death timer and explicit leave', async () => {
  let now = 10000;
  const srv = createMpServer({ now: () => now });
  try {
    const { port } = await srv.listen(0, '127.0.0.1');
    const a = await connect(port); a.send('create', { resume: true });
    const { token, id, room: { code } } = await a.next('welcome');
    const room = srv.rooms.rooms.get(code), p = room.players.get(id);
    const guests = [];
    for (let i = 0; i < 9; i++) {
      const g = await connect(port); guests.push(g); g.send('join', { code });
      assert.ok(!JSON.stringify(await g.next('welcome')).includes(token)); g.send('ready', { ready: true });
    }
    await until(() => srv.rooms.canStart(room));
    const other = await connect(port), request = { id, token, code };
    a.ws.terminate(); await until(() => room.away.has(id));
    assert.notEqual(room.hostId, id); assert.equal(srv.rooms.canStart(room), false);
    other.send('join', { code }); assert.equal((await other.next('error')).code, 'ROOM_FULL');
    const b = await connect(port); b.send('resume', request);
    assert.equal((await b.next('resumed')).id, id);
    b.send('ready', { ready: true }); await until(() => srv.rooms.canStart(room));
    guests[0].send('start'); await b.next('start');
    other.send('join', { code }); assert.equal((await other.next('error')).code, 'MATCH_IN_PROGRESS');
    p.hp = 42; p.state.x += 1; p.own.add('sniper'); p.ammo.sniper = { m: 2, r: ARMS.sniper.res }; p.fireSeq = 17; room.combat.setWeapon(p, 2);
    room.combat.scores.get(id).k = 8;
    b.ws.terminate(); await guests[0].next('peer_leave');
    assert.equal(room.players.size, 9); assert.equal(room.combat.scores.has(id), false);
    other.send('resume', { ...request, token: 'wrong' }); assert.equal((await other.next('error')).code, 'RESUME_EXPIRED');
    const c = await connect(port); c.send('resume', request);
    const m = await c.next('resumed'); assert.equal(m.hp, 42); assert.equal(m.state.x, p.state.x);
    assert.equal(m.state.weapon, 2); assert.equal(m.fireSeq, 17); assert.equal((await c.next('ammo')).list.find(e => e[0] === 2)[1], 2);
    assert.equal((await guests[0].next('peer_back')).player.id, id);
    assert.equal((await c.next('match')).scores.find(q => q.id === id).k, 8);
    assert.equal((await c.next('snap')).players.length, 10);
    room.combat._kill(room.players.get(room.hostId), p, 2, false, now);
    c.ws.terminate(); await until(() => room.away.has(id)); now += 1000;
    other.send('resume', request); const dead = await other.next('resumed');
    assert.equal(dead.dead, true); assert.equal(dead.respawnMs, FFA.respawnMs - 1000);
    now += 2000; assert.equal((await other.next('respawn')).hp, 100);
    other.send('leave'); await until(() => !srv.rooms.liveIds.has(id));
    other.send('resume', request); assert.equal((await other.next('error')).code, 'RESUME_EXPIRED');
    for (const g of guests) g.send('leave');
    await until(() => !srv.health().rooms); assert.equal(srv.rooms.liveIds.size, 0);
  } finally { await srv.close(); }
});

// Real sockets and real time, with controlled one-way delay on the shooter's link.
// Only the setup of each firing lane is synthetic. Use the browser's interpolation,
// tick selection and FIRE encoder, then verify server damage and the returned SHOT.
async function lane(port, mgr, rtt) {
  const a = await connect(port, rtt / 2), b = await connect(port), c = await connect(port);
  a.send('create'); const { room: { code }, id } = await a.next('welcome');
  const room = mgr.rooms.get(code);
  for (const peer of [b, c]) {
    peer.send('join', { code }); await peer.next('welcome'); peer.send('ready', { ready: true });
  }
  await until(() => mgr.canStart(room)); a.send('start'); await a.next('start');
  const [shooter, first, second] = room.players.values();
  for (const w of [0, 1, 2]) { const k = ORDER[w]; shooter.own.add(k); shooter.ammo[k] = { m: ARMS[k].mag, r: ARMS[k].res }; }
  const G = { mode: { id: 'ffa' }, arms: {}, mp: { net: { rtt } } };
  const remotes = new Remotes(G), net = { open: true, rtt, sendBin: a.sendBin };
  remotes.meta.set(first.id, first);
  remotes.avatars.set(first.id, { update() {} }); // exercise the actual visual prediction without WebGL
  const session = { G, net, remotes, playing: true, fireSeq: 0 };
  // The lane is synthetic: root it at the open Front lawn instead of the shuffled spawn slot.
  const s = shooter.state, lane0 = FFA.spawns[0];
  s.x = lane0.x; s.y = lane0.y + 5; s.z = lane0.z;
  const eye = { x: s.x, y: s.y + s.eye, z: s.z };
  const reset = (p, distance) => {
    p.dead = false; p.hp = 100; p.hist = []; p.protectUntil = 0;
    p.state = { ...s, z: s.z + distance }; p.stateAt = Date.now();
  };
  shooter.protectUntil = 0;
  const fire = async (weapon, stale = false) => {
    a.send('weapon', { w: weapon }); G.arms.cur = ORDER[weapon];
    const snaps = a.messages.filter(m => m.t === 'snap');
    for (const m of snaps) remotes.push(m, m.at);
    remotes.step(.016, performance.now());
    const target = remotes.cur.get(first.id).p;
    session.lastTick = stale ? snaps[0].tick : snaps.at(-1).tick;
    const x = target.x-eye.x, y = target.y+.6-eye.y, z = target.z-eye.z, d = Math.hypot(x,y,z);
    MpSession.prototype.onFire.call(session, eye, { x:x/d, y:y/d, z:z/d }, 1, 0);
    const result = await until(() => a.messages.find(m => m.t === 'shot' || m.t === 'reject'));
    assert.equal(result.t, stale ? 'reject' : 'shot', JSON.stringify(result));
    if (!stale) assert.equal(result.src, id);
    return result;
  };
  reset(first, 6); reset(second, 15);
  let seq = 0; const start = performance.now();
  const motion = setInterval(() => {
    b.sendBin(encodeInput({ ...first.state, x: s.x + (performance.now()-start-600)*.0035, vx:3.5, seq: ++seq }));
  }, 40);
  try {
    await wait(640);
    const moving = await fire(0);
    assert.equal(moving.hits[0]?.id, first.id, `moving target at ${rtt} ms`);
    assert.equal(first.hp, 72);
  } finally { clearInterval(motion); }
  const setup = async (near, far) => {
    reset(first, near); reset(second, far); a.messages.length = 0; remotes.buf.length = 0;
    await wait(300 + rtt / 2);
  };
  for (let i = 0; i < 3; i++) {
    await setup(2, 8);
    const shot = await fire(1);
    assert.deepEqual(shot.hits.map(h => [h.id, h.dmg, h.hp]), [[first.id,144,0]]);
    assert.equal(second.hp, 100); await wait(850);
  }
  await setup(6, 9);
  const sniper = await fire(2);
  assert.deepEqual(sniper.hits.map(h => [h.id,h.dmg,h.hp]), [[first.id,150,0],[second.id,150,0]]);
  await wait(1350); await setup(6, 9); await wait(200);
  assert.equal((await fire(2, true)).why, 'lag'); assert.equal(first.hp, 100);
  assert.equal(shooter.ammo.sniper.m, 4); assert.equal(shooter.ammo.shotgun.m, 4);
}

test('delayed WebSockets: moving rifle hit, three full shotgun volleys, sniper penetration and stale rejection', async t => {
  const srv = createMpServer();
  try {
    const { port } = await srv.listen(0, '127.0.0.1'); await srv.rooms.world;
    await Promise.all([50,100,150,200].map(async rtt => {
      await lane(port, srv.rooms, rtt); t.diagnostic(`PASS simulated ${rtt} ms RTT`);
    }));
  } finally { await srv.close(); }
});

test('last player returns, expires cleanly, and rapid lobby churn releases all IDs', () => {
  let now = 1; const mgr = new RoomManager({ now: () => now }), c = { send() {} };
  const { room, player: { token, id } } = mgr.create(c, { resume: true });
  const { code } = room;
  for (let i = 0; i < 100; i++) { const g = { send() {} }; mgr.join(g, code); mgr.leave(g); }
  mgr.start(c); mgr.disconnect(c); now += MP.RESUME_MS - 1; mgr.expireReservations();
  mgr.resume(c, { code, id, token }); assert.equal(c.player.id, id); assert.equal(room.hostId, id);
  mgr.disconnect(c); now += MP.RESUME_MS; mgr.expireReservations();
  assert.equal(mgr.rooms.size, 0); assert.equal(mgr.liveIds.size, 0);
});

test('restart on the same port: stale room rejected, a fresh room works', async () => {
  const first = createMpServer(); const { port } = await first.listen(0, '127.0.0.1');
  let saved;
  try {
    const c = await connect(port); c.send('create', { resume: true }); saved = await c.next('welcome');
    c.send('start'); await c.next('start');
  } finally { await first.close(); }
  const next = createMpServer();
  try {
    await next.listen(port, '127.0.0.1'); const c = await connect(port);
    c.send('resume', { code: saved.room.code, id: saved.id, token: saved.token });
    assert.equal((await c.next('error')).code, 'RESUME_EXPIRED');
    c.send('create'); await c.next('welcome'); c.send('start'); await c.next('snap');
  } finally { await next.close(); }
});

test('swept contact stops pass-through, allows sliding, respects height and walls', () => {
  const prev = { x: 0, y: 0, z: 0 }, q = { x: 1, y: 0, z: 0, flags: F.ON };
  const pos = { ...prev, x: 1.8 }; assert.ok(contact(prev, pos, false, q));
  assert.ok(pos.x < .561 && pos.x > .55);
  const slide = { ...prev, x: 1, z: .1 }; contact(prev, slide, false, q); assert.ok(slide.z > .1);
  assert.equal(contact(prev, { ...pos, x: 1, y: 1.3 }, false, q), false);
  assert.equal(contact(prev, { ...pos, x: 1, y: .8 }, false, { ...q, flags: F.CROUCH }), false);
  const wall = { ...prev, x: 1 }; contact(prev, wall, false, q, { hits: () => true }); assert.equal(wall.x, 0);
});

test('server collision corrects the sender, ignores corpses and retains authoritative flags and weapon', () => {
  let now = 5000; const mgr = new RoomManager({ now: () => now });
  const a = { send(raw) { this.last = JSON.parse(raw); } }, b = { send() {} };
  mgr.create(a); mgr.join(b, a.room.code); mgr.setReady(b, true); mgr.start(a);
  const s = a.player.state; b.player.state = { ...s, x: s.x + 1 };
  mgr.input(a, { ...s, seq: 1, x: s.x + 1.5, flags: F.DEAD, weapon: 2 });
  assert.equal(a.last.t, 'correct'); assert.ok(a.player.state.x < s.x + .57);
  assert.equal(a.player.state.flags & F.DEAD, 0); assert.equal(a.player.state.weapon, 3);
  now += 50; b.player.dead = true; mgr.input(a, { ...s, seq: 2, x: s.x + 1.5 });
  assert.equal(a.player.state.x, s.x + 1.5);
});
