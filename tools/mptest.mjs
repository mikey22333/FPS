// Stage 1 tests: protocol codec, movement validation, room/match rules and a live two-client
// WebSocket session against the real server. Run: node --test tools/mptest.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { WebSocket } from 'ws';
import { MP, FFA, LIMITS, WORLD } from '../shared/config.js';
import { MSG, F, encodeInput, decodeInput, encodeSnapshot, decodeSnapshot, sanitizeName, sanitizeCode, sanitizeChar, sanitizeMood } from '../shared/protocol.js';
import { validateState } from '../server/validate.js';
import { RoomManager } from '../server/rooms.js';
import { createMpServer } from '../server/app.js';

const baseState = (over = {}) => ({ seq: 1, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, ph: 0, eye: 1.0933, lift: 0, dip: 0, slide: 0, flags: F.ON, ...over });
function fakeConn() {
  const c = { player: null, room: null, sent: [], send(raw) { c.sent.push(typeof raw === 'string' ? JSON.parse(raw) : raw.slice()); } };
  c.json = () => c.sent.filter(m => typeof m === 'object' && !(m instanceof Uint8Array));
  c.last = t => [...c.json()].reverse().find(m => m.t === t);
  c.clear = () => { c.sent.length = 0; };
  return c;
}

test('FFA config: capacity 10, unique validated spawns, moods', () => {
  assert.equal(MP.MAX_PLAYERS, 10); assert.equal(FFA.maxPlayers, 10); assert.equal(FFA.id, 'ffa');
  assert.equal(FFA.spawns.length, 10);
  for (const s of FFA.spawns) {
    assert.ok(s.x >= WORLD.x0 && s.x <= WORLD.x1 && s.z >= WORLD.z0 && s.z <= WORLD.z1 && s.y > WORLD.yMin && s.y < 40, s.name);
    assert.ok(Number.isFinite(s.yaw));
  }
  const keys = new Set(FFA.spawns.map(s => `${s.x},${s.z}`));
  assert.equal(keys.size, 10);
  for (let i = 0; i < 10; i++) for (let j = i + 1; j < 10; j++) {
    const a = FFA.spawns[i], b = FFA.spawns[j];
    assert.ok(Math.hypot(a.x - b.x, a.z - b.z) > 20, `spawns ${a.name} / ${b.name} too close`);
  }
});

test('protocol: input and snapshot round-trip (including negatives, flags, precision)', () => {
  const s = baseState({ seq: 0xdeadbeef, x: -101.25, y: -13.5625, z: 160.1, yaw: -2.551, pitch: .42, roll: -.07, vx: -5.25, vy: 6.001, vz: 3.333, ph: 12.75, eye: .653, lift: -.25, dip: -.125, slide: .85, weapon: 2, flags: F.ON | F.SPRINT });
  const bytes = encodeInput(s); assert.equal(bytes.byteLength, 57);
  const d = decodeInput(bytes); assert.ok(d);
  for (const k of ['seq', 'x', 'y', 'z', 'yaw', 'pitch', 'roll', 'ph', 'eye', 'lift', 'dip', 'slide']) {
    assert.ok(Math.abs(d[k] - s[k]) < 1e-4, `${k}: ${d[k]} vs ${s[k]}`);
  }
  assert.equal(d.seq, s.seq); assert.equal(d.flags, s.flags); assert.equal(d.weapon, 2);
  for (const k of ['vx', 'vy', 'vz']) assert.ok(Math.abs(d[k] - s[k]) < .002, `${k}: ${d[k]} vs ${s[k]}`);
  assert.equal(decodeInput(new Uint8Array([1, 2, 3])), null);
  assert.equal(decodeInput(new Uint8Array(56)), null);

  const snap = encodeSnapshot(123456, [{ id: 7, ping: 42, state: s }, { id: 8, ping: 0, state: baseState({ seq: 2, x: 99 }) }]);
  const sd = decodeSnapshot(snap); assert.ok(sd);
  assert.equal(sd.tick, 123456); assert.equal(sd.players.length, 2);
  assert.equal(sd.players[0].id, 7); assert.equal(sd.players[0].ping, 42); assert.equal(sd.players[0].state.seq, 0xdeadbeef);
  assert.ok(Math.abs(sd.players[0].state.z - 160.1) < 1e-4);
  assert.equal(sd.players[1].id, 8); assert.equal(sd.players[1].state.x, 99);
  assert.equal(decodeSnapshot(new Uint8Array(5)), null);
});

test('protocol: sanitizers strip control characters and clamp lengths', () => {
  assert.equal(sanitizeName('  Arin\u0000\u001b[31m  Kumar  '), 'Arin[31m Kumar');
  assert.equal(sanitizeName(''), 'Player'); assert.equal(sanitizeName(null), 'Player');
  assert.equal(sanitizeName('abcdefghijklmnopqrstuvwxyz'), 'abcdefghijklmnop');
  assert.equal(Array.from(sanitizeName('😀'.repeat(30))).length, 16);
  assert.equal(sanitizeCode(' ab-cd '), 'ABCD'); assert.equal(sanitizeCode(null), '');
  assert.equal(sanitizeChar('SWAT'), 'swat'); assert.equal(sanitizeChar('evil;drop'), 'swat'); assert.equal(sanitizeMood('rain'), 'morning'); assert.equal(sanitizeMood('monsoon'), 'monsoon');
});

test('validateState: accepts sane states, rejects bad numbers, staleness, speed, bounds and teleports', () => {
  const t0 = 1000, ok = (s, prev, prevAt, now) => validateState(s, prev, prevAt, now).ok;
  assert.equal(ok(baseState(), null, 0, t0), true);
  assert.equal(ok(baseState({ x: NaN }), null, 0, t0), false);
  assert.equal(ok(baseState({ seq: 'x' }), null, 0, t0), false);
  assert.equal(ok(baseState({ x: WORLD.x1 + 1 }), null, 0, t0), false);
  assert.equal(ok(baseState({ y: 500 }), null, 0, t0), false);
  assert.equal(ok(baseState({ pitch: 1.9 }), null, 0, t0), false);
  assert.equal(ok(baseState({ vx: 30 }), null, 0, t0), false);
  assert.equal(ok(baseState({ eye: 0.05 }), null, 0, t0), false);
  assert.equal(ok(baseState({ slide: 3 }), null, 0, t0), false);
  assert.equal(ok(baseState({ weapon: 4 }), null, 0, t0), false, 'weapon index beyond ORDER rejected');
  assert.equal(ok(baseState({ weapon: 2.5 }), null, 0, t0), false, 'fractional weapon rejected');
  assert.equal(ok(baseState({ weapon: 3 }), null, 0, t0), true, 'pistol accepted');
  const p = baseState({ seq: 10, x: 50 });
  assert.equal(ok(baseState({ seq: 10, x: 50.1 }), p, t0, t0 + 50), false, 'duplicate seq is stale');
  assert.equal(ok(baseState({ seq: 9, x: 50.1 }), p, t0, t0 + 50), false, 'older seq is stale');
  assert.equal(ok(baseState({ seq: 11, x: 50.3 }), p, t0, t0 + 50), true, 'normal step within allowance');
  assert.equal(ok(baseState({ seq: 11, x: 60 }), p, t0, t0 + 50), false, 'teleport rejected');
  assert.equal(ok(baseState({ seq: 11, x: 56.0 }), p, t0, t0 + 50), false, 'faster than sprint rejected');
  assert.equal(ok(baseState({ seq: 11, x: 57 }), p, t0, t0 + 500), true, 'after a stall the allowance grows (capped)');
  assert.equal(ok(baseState({ seq: 11, x: 62 }), p, t0, t0 + 500), false, 'allowance cap still rejects far teleports');
  assert.equal(ok(baseState({ seq: 11, x: 70 }), p, t0, t0 + 5000), false, 'allowance cap still rejects far teleports after a long gap');
  const r = validateState(baseState({ seq: 11, x: 100 }), p, t0, t0 + 50); assert.equal(r.reason, 'distance');
});

test('rooms: create/join, unique ids, capacity 10, lobby ready and host start rules', () => {
  let t = 100000; const mgr = new RoomManager({ now: () => t });
  const host = fakeConn(); const c = mgr.create(host, { name: 'Host', char: 'swat', mood: 'evening' });
  assert.equal(c.ok, true); assert.match(c.room.code, /^[A-HJ-NP-Z2-9]{4}$/);
  assert.equal(c.room.state, 'lobby'); assert.equal(c.room.mood, 'evening'); assert.equal(c.room.max, 10);
  assert.equal(host.last(MSG.WELCOME).id, c.player.id); assert.equal(c.player.spawn, 0);
  assert.equal(host.last(MSG.ROOM).room.canStart, true, 'host alone can start');
  const guests = [];
  for (let i = 1; i < 10; i++) {
    const g = fakeConn(); const j = mgr.join(g, c.room.code.toLowerCase(), { name: `Guest ${i}`, char: 'swat' });
    assert.equal(j.ok, true, `join ${i}`); guests.push({ g, id: j.player.id, p: j.player });
  }
  const ids = new Set([c.player.id, ...guests.map(q => q.id)]); assert.equal(ids.size, 10, 'ids are unique');
  assert.deepEqual(new Set([c.player, ...guests.map(q => q.p)].map(p => p.spawn)).size, 10, 'spawns are unique');
  assert.equal(c.room.players.size, 10);
  assert.equal(mgr.join(fakeConn(), c.room.code, { name: 'Eleventh' }).code, 'ROOM_FULL');
  assert.equal(mgr.join(fakeConn(), 'ZZZZ', { name: 'x' }).code, 'ROOM_NOT_FOUND');
  assert.equal(mgr.join(fakeConn(), '12', { name: 'x' }).code, 'BAD_CODE');
  assert.equal(mgr.create(host).ok, true, 'creating again leaves the old room');
  const h2 = host.last(MSG.WELCOME), code2 = h2.room.code;
  assert.notEqual(code2, c.room.code);
  assert.equal(mgr.rooms.size, 2, 'the old room survives with its 9 guests');
  const oldRoom = mgr.rooms.get(c.room.code);
  assert.equal(oldRoom.players.size, 9);
  assert.equal(oldRoom.hostId, [...oldRoom.players.keys()][0], 'host handed over on create');

  // lobby rules on a fresh room
  mgr.leave(host, 'left');
  const h = fakeConn(), g = fakeConn(); const r = mgr.create(h, { name: 'A' }).room; mgr.join(g, r.code, { name: 'B' });
  assert.equal(h.last(MSG.ROOM).room.canStart, false, 'guest not ready blocks start');
  assert.equal(mgr.start(h).code, 'NOT_READY');
  assert.equal(mgr.start(g).code, 'NOT_HOST');
  mgr.setReady(g, true);
  assert.equal(h.last(MSG.ROOM).room.canStart, true);
  const startsBefore = h.json().filter(m => m.t === MSG.START).length;
  assert.equal(mgr.start(g).code, 'NOT_HOST');
  const res = mgr.start(h); assert.equal(res.ok, true);
  const st = h.last(MSG.START); assert.ok(st); assert.equal(st.players.length, 2); assert.equal(st.mood, r.mood);
  assert.equal(g.last(MSG.START).players.length, 2);
  assert.equal(mgr.join(fakeConn(), r.code, { name: 'late' }).code, 'MATCH_IN_PROGRESS');
  assert.equal(mgr.setReady(g, false).code, 'NOT_LOBBY');
  assert.equal(mgr.start(h).code, 'NOT_LOBBY');
  assert.equal(h.json().filter(m => m.t === MSG.START).length, startsBefore + 1);
  assert.equal(g.json().filter(m => m.t === MSG.START).length, 1);

  // leave during a match notifies peers and hands host over; last leave deletes the room
  const hostId = h.player.id; mgr.leave(h, 'left');
  const notice = g.last(MSG.PEER_LEAVE); assert.equal(notice.id, hostId); assert.equal(notice.name, 'A');
  const room = mgr.rooms.get(r.code); assert.equal(room.hostId, g.player.id, 'host handed to the remaining player');
  mgr.leave(g, 'left'); assert.equal(mgr.rooms.has(r.code), false, 'room deleted with its last player');
  assert.equal(mgr.rooms.size, 1, 'only the abandoned 9-guest room from earlier remains');
});

test('rooms: input validation, spawn init, snapshots and idle pruning', () => {
  let t = 50000; const mgr = new RoomManager({ now: () => t });
  const a = fakeConn(), b = fakeConn(); const ra = mgr.create(a, { name: 'A' }); mgr.join(b, ra.room.code, { name: 'B' });
  assert.equal(mgr.input(a, baseState({ seq: 1 })), false, 'inputs ignored in lobby');
  assert.equal(mgr.start(a).code, 'NOT_READY', 'guest must be ready first');
  mgr.setReady(b, true); assert.equal(mgr.start(a).ok, true);
  const sa = a.last(MSG.START), sb = b.last(MSG.START);
  const spawnA = FFA.spawns[sa.players.find(p => p.id === ra.player.id).spawn];
  // first snapshot before any input: both players at their spawns
  assert.equal(mgr.broadcastSnapshots(), 1); assert.equal(mgr.tick, 1);
  const s0 = decodeSnapshot(a.sent.find(m => m instanceof Uint8Array)); assert.equal(s0.players.length, 2);
  const me = s0.players.find(p => p.id === ra.player.id); assert.ok(Math.abs(me.state.x - spawnA.x) < 1e-3 && Math.abs(me.state.yaw - spawnA.yaw) < 1e-3);
  // move A along +x in 0.25 m steps at 20 Hz
  let x = spawnA.x, seq = 0, accepted = 0;
  for (let i = 0; i < 8; i++) { t += 50; x += .25; seq++; if (mgr.input(a, baseState({ seq, x, y: spawnA.y, z: spawnA.z, vx: 5 }))) accepted++; }
  assert.equal(accepted, 8);
  // same millisecond as the last accepted packet would be throttled; a teleport is rejected without moving the server state
  t += 50; assert.equal(mgr.input(a, baseState({ seq: ++seq, x: x + 60, y: spawnA.y, z: spawnA.z })), false, 'teleport dropped');
  t += 50; assert.equal(mgr.input(a, baseState({ seq: ++seq, x: x + .25, y: spawnA.y, z: spawnA.z })), true, 'valid packet after a drop still accepted');
  mgr.broadcastSnapshots();
  const lastSnap = [...a.sent].reverse().find(m => m instanceof Uint8Array); const sd = decodeSnapshot(lastSnap);
  assert.equal(sd.tick, 2); assert.ok(Math.abs(sd.players.find(p => p.id === ra.player.id).state.x - (x + .25)) < 1e-3);
  // B sees A, A sees B; peer leave cleans up
  mgr.leave(b);
  assert.equal(a.last(MSG.PEER_LEAVE).id, sb.players.find(p => p.id !== ra.player.id).id);
  mgr.broadcastSnapshots(); const sd2 = decodeSnapshot([...a.sent].reverse().find(m => m instanceof Uint8Array)); assert.equal(sd2.players.length, 1);
  // idle lobby pruning
  const c = fakeConn(); const rc = mgr.create(c, { name: 'Idle' }); t += LIMITS.ROOM_IDLE_MS + 1; mgr.prune();
  assert.equal(mgr.rooms.has(rc.room.code), false); assert.equal(c.last(MSG.ERROR).code, 'ROOM_EXPIRED');
  assert.equal(mgr.liveIds.has(rc.player.id), false, 'ids of expired room released');
});

test('rooms: server full guard and host migration in lobby', () => {
  const mgr = new RoomManager({ maxRooms: 2 });
  const c1 = fakeConn(), c2 = fakeConn(), c3 = fakeConn();
  assert.equal(mgr.create(c1).ok, true); assert.equal(mgr.create(c2).ok, true);
  assert.equal(mgr.create(c3).code, 'SERVER_FULL');
  mgr.leave(c1); mgr.leave(c2);
  const h = fakeConn(), g = fakeConn(); const r = mgr.create(h, { name: 'H' }).room; mgr.join(g, r.code, { name: 'G' });
  mgr.leave(h, 'left');
  assert.equal(g.last(MSG.ROOM).room.host, g.player.id, 'guest becomes host');
  assert.equal(mgr.setReady(g, true).ok, true); assert.equal(mgr.start(g).ok, true);
});

async function waitFor(fn, label, ms = 3000) {
  const end = Date.now() + ms;
  while (Date.now() < end) { const v = fn(); if (v) return v; await new Promise(r => setTimeout(r, 10)); }
  throw new Error('timeout waiting for ' + label);
}
function wsClient(url) {
  const ws = new WebSocket(url); ws.binaryType = 'arraybuffer';
  const c = { ws, msgs: [], snaps: [], closed: null, send: o => ws.send(JSON.stringify(o)), input: s => ws.send(encodeInput(s)), open: new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; }) };
  ws.onmessage = e => { if (typeof e.data === 'string') c.msgs.push(JSON.parse(e.data)); else c.snaps.push(decodeSnapshot(new Uint8Array(e.data))); };
  ws.onclose = e => { c.closed = { code: e.code }; };
  c.last = t => [...c.msgs].reverse().find(m => m.t === t);
  return c;
}

test('live server: /health, two clients join, sync 20 Hz states, leave cleanup', async () => {
  const srv = createMpServer();
  const addr = await srv.listen(0, '127.0.0.1'); const base = `127.0.0.1:${addr.port}`, url = `ws://${base}${MP.PATH}`;
  try {
    let h = await (await fetch(`http://${base}${MP.HEALTH_PATH}`)).json();
    assert.equal(h.ok, true); assert.equal(h.name, MP.NAME); assert.equal(h.maxPlayers, 10); assert.equal(h.rooms, 0); assert.equal(h.players, 0);
    assert.equal((await fetch(`http://${base}/health`, { method: 'POST' })).status, 405);
    assert.equal((await fetch(`http://${base}/..%2fpackage.json`)).status, 403, 'path traversal refused');
    assert.equal(srv.rooms.rooms.size, 0);

    const a = wsClient(url), b = wsClient(url), o = wsClient(url); await Promise.all([a.open, b.open, o.open]);
    o.send({ t: 'bogus' }); await waitFor(() => o.last(MSG.ERROR)?.code === 'UNKNOWN_TYPE', 'unknown type error');
    o.ws.send('not json{'); await waitFor(() => o.msgs.filter(m => m.t === MSG.ERROR).length >= 2, 'bad message error');
    assert.equal(o.last(MSG.ERROR).code, 'BAD_MESSAGE');
    o.send({ t: MSG.PING, id: 5, c: 1234.5 }); const pong = await waitFor(() => o.last(MSG.PONG), 'pong'); assert.equal(pong.id, 5); assert.equal(pong.c, 1234.5); assert.ok(pong.now > 0);

    a.send({ t: MSG.CREATE, name: 'Arin', char: 'swat', mood: 'morning' });
    const wa = await waitFor(() => a.last(MSG.WELCOME), 'welcome A'); const code = wa.room.code;
    assert.equal(wa.room.players.length, 1); assert.equal(wa.room.host, wa.id);
    b.send({ t: MSG.JOIN, code, name: 'Meera', char: 'swat' });
    const wb = await waitFor(() => b.last(MSG.WELCOME), 'welcome B'); assert.notEqual(wb.id, wa.id);
    await waitFor(() => a.last(MSG.ROOM)?.room.players.length === 2, 'A sees B in room');
    assert.equal(a.last(MSG.ROOM).room.canStart, false); assert.equal(wb.room.players.length, 2);
    a.send({ t: MSG.START }); await waitFor(() => a.last(MSG.ERROR)?.code === 'NOT_READY', 'start blocked while B unready');
    b.send({ t: MSG.READY, ready: true }); await waitFor(() => a.last(MSG.ROOM)?.room.canStart === true, 'canStart after ready');
    a.send({ t: MSG.START });
    const sa = await waitFor(() => a.last(MSG.START), 'start A'), sb = await waitFor(() => b.last(MSG.START), 'start B');
    assert.equal(sa.players.length, 2); assert.deepEqual(sa.players.map(p => p.id).sort(), [wa.id, wb.id].sort());
    const spawnOf = id => FFA.spawns[sa.players.find(p => p.id === id).spawn];
    const me = spawnOf(wa.id), other = spawnOf(wb.id);
    assert.ok(Math.hypot(me.x - other.x, me.z - other.z) > 20);

    const t0 = Date.now(); let seqA = 0, seqB = 0, posA = me.x, posB = other.x, acceptedStates = 0;
    while (Date.now() - t0 < 600) {
      await new Promise(r => setTimeout(r, 50));
      posA += .25; posB -= .25; seqA++; seqB++;
      a.input(baseState({ seq: seqA, x: posA, y: me.y, z: me.z, yaw: .25, vx: 5, ph: seqA * .1, flags: F.ON }));
      b.input(baseState({ seq: seqB, x: posB, y: other.y, z: other.z, yaw: -.25, vx: -5, ph: seqB * .1, flags: F.ON | F.CROUCH }));
      acceptedStates++; srv.rooms.setPing(srv.rooms.rooms.get(code).players.get(wb.id).conn, 37);
    }
    const snapsA = a.snaps.filter(s => s && s.players.length === 2), snapsB = b.snaps.filter(s => s && s.players.length === 2);
    assert.ok(snapsA.length >= 8, `A received ${snapsA.length} snapshots`); assert.ok(snapsB.length >= 8, `B received ${snapsB.length} snapshots`);
    const lastA = snapsA[snapsA.length - 1], lastB = snapsB[snapsB.length - 1];
    const seenBbyA = lastA.players.find(p => p.id === wb.id), seenAbyB = lastB.players.find(p => p.id === wa.id);
    assert.ok(Math.abs(seenBbyA.state.x - posB) < .6, `A sees B moving: ${seenBbyA.state.x} vs ${posB}`);
    assert.ok(Math.abs(seenAbyB.state.x - posA) < .6, `B sees A moving: ${seenAbyB.state.x} vs ${posA}`);
    assert.equal(seenBbyA.state.flags & F.CROUCH, F.CROUCH, 'crouch flag relayed');
    assert.equal(seenBbyA.ping, 37, 'ping relayed');
    assert.equal(seenAbyB.ping, 0);
    assert.ok(lastA.tick > snapsA[0].tick && snapsB.length >= 8);
    const ticks = snapsA.map(s => s.tick); assert.equal(new Set(ticks).size, ticks.length, 'ticks strictly increase');
    void acceptedStates;

    h = await (await fetch(`http://${base}${MP.HEALTH_PATH}`)).json();
    assert.equal(h.rooms, 1); assert.equal(h.players, 2); assert.equal(h.connections, 3);
    // B disconnects: A is told, and snapshots shrink to one player
    b.ws.close(); await waitFor(() => a.last(MSG.PEER_LEAVE)?.id === wb.id, 'peer_leave after B closes');
    assert.equal(a.last(MSG.PEER_LEAVE).name, 'Meera');
    const n0 = a.snaps.length; await waitFor(() => a.snaps.slice(n0).some(s => s && s.players.length === 1), 'A snapshots with only A');
    h = await (await fetch(`http://${base}${MP.HEALTH_PATH}`)).json(); assert.equal(h.players, 1); assert.equal(h.connections, 2);
    // A leaves: room disappears
    a.send({ t: MSG.LEAVE });
    await waitFor(() => srv.rooms.rooms.size === 0, 'room deleted after last leave');
    a.ws.close(); o.ws.close();
    await waitFor(() => srv.rooms.playerCount() === 0, 'all players gone');
    h = await (await fetch(`http://${base}${MP.HEALTH_PATH}`)).json(); assert.equal(h.players, 0);
  } finally { await srv.close(); }
});

test('live server: oversized frames are refused and the server stays healthy', async () => {
  const srv = createMpServer(); const addr = await srv.listen(0, '127.0.0.1'); const url = `ws://127.0.0.1:${addr.port}${MP.PATH}`;
  try {
    const x = wsClient(url); await x.open; x.send({ t: 'create', name: 'ok' }); await waitFor(() => x.last(MSG.WELCOME), 'welcome');
    const bad = wsClient(url); await bad.open; bad.ws.send('x'.repeat(MP.MAX_PAYLOAD + 100));
    await waitFor(() => bad.closed, 'oversized connection closed'); assert.equal(bad.closed.code, 1009);
    x.send({ t: MSG.PING, id: 1 }); await waitFor(() => x.last(MSG.PONG), 'server still answers after oversized frame');
    x.ws.close(); await waitFor(() => srv.rooms.playerCount() === 0, 'cleanup');
  } finally { await srv.close(); }
});
