// Stage 4 live-server simulation (raw WebSocket bots, no browser):
//   A) two simultaneous rooms stay isolated (shots/damage/kills never cross rooms)
//   B) a full 10-player room plays to the 30-kill limit: an 11th join is refused,
//      kills/deaths accumulate, the server ends the match with a winner + standings
//      and returns the room to the lobby.
// Usage: node tools/mp-sim.mjs [port]   (default 8091; start the server first: npm run mp)
import * as THREE from 'three';
import { WebSocket } from 'ws';
import { MSG, F, encodeInput, encodeFire, decodeSnapshot, decodeShot } from '../shared/protocol.js';
import { FFA, STAND_EYE } from '../shared/config.js';
import { loadWorld } from '../server/world.js';
import { positionBlocked } from '../server/validate.js';
import { flightPath, advancePath } from './flypath.mjs';

const PORT = process.argv[2] || '8090';
const URL = `ws://localhost:${PORT}/ws`;
const sleep = ms => new Promise(r => setTimeout(r, ms));
const results = [];
const check = (name, ok, extra) => { results.push({ name, ok, extra }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  [' + extra + ']' : '')); };

const ORIGIN = { x: 121.7, y: -7.33, z: -18.1 };
const EYE = STAND_EYE;

// open direction from the front-lawn spawn: clear line of fire plus a full player capsule
// lane for the bots to fly along without crossing walls or sinking into the rising lawn.
async function openDir() {
  const solid = await loadWorld();
  const o = new THREE.Vector3(ORIGIN.x, ORIGIN.y + EYE, ORIGIN.z);
  for (let i = 0; i < 1440; i++) {
    const a = i / 1440 * Math.PI * 2, d = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    if (solid.ray(o, d, 90)) continue;
    const target = new THREE.Vector3(ORIGIN.x + d.x * 60, ORIGIN.y + .6, ORIGIN.z + d.z * 60);
    if (solid.ray(o, target.clone().sub(o).normalize(), 90)) continue;
    let clear = true;
    for (let dist = 0; dist <= 13; dist += .1) {
      if (positionBlocked(solid, { x: ORIGIN.x + d.x * dist, y: ORIGIN.y, z: ORIGIN.z + d.z * dist, flags: F.ON })) { clear = false; break; }
    }
    if (clear) return d;
  }
  throw new Error('no open direction from the front lawn');
}

class Bot {
  constructor(name) {
    this.name = name; this.id = 0; this.room = null; this.msgs = []; this.snap = new Map(); this.tick = 0;
    this.ws = null; this.errored = [];
  }
  connect() {
    return new Promise((res, rej) => {
      const ws = this.ws = new WebSocket(URL);
      ws.on('open', () => res());
      ws.on('error', e => rej(e));
      ws.on('message', (data, isBinary) => {
        if (!isBinary) {
          let m; try { m = JSON.parse(data.toString('utf8')); } catch { return; }
          this.msgs.push(m);
          if (m.t === MSG.WELCOME) { this.id = m.id; this.room = m.room; }
          else if (m.t === MSG.ROOM) this.room = m.room;
          else if (m.t === MSG.ERROR) this.errored.push(m.code);
          this.onMsg?.(m);
        } else {
          const u8 = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
          if (u8[0] === 0x31) { const s = decodeShot(u8); if (s) { this.msgs.push(s); this.onMsg?.(s); } return; }
          const s = decodeSnapshot(u8);
          if (s) { this.tick = s.tick; for (const p of s.players) this.snap.set(p.id, p.state); }
        }
      });
    });
  }
  send(o) { if (this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
  sendBin(bytes) { if (this.ws.readyState === 1) this.ws.send(bytes); }
  close() { try { this.ws.close(); } catch { } }
  json(t) { return this.msgs.filter(m => m.t === t); }
  shots() { return this.msgs.filter(m => m.dx !== undefined && m.src !== undefined && Array.isArray(m.hits)); }
  of(t, pred) { return this.msgs.filter(m => m.t === t && (!pred || pred(m))); }
}

async function until(fn, ms, label) {
  const t0 = Date.now();
  for (;;) {
    const v = fn(); if (v) return v;
    if (Date.now() - t0 > ms) throw new Error('timeout: ' + label);
    await sleep(25);
  }
}

// Movement + combat driver for one bot. Positions are client-reported states validated by the
// server; shots are validated + resolved entirely on the server.
class Fighter {
  constructor(bot, role, slot) {
    this.b = bot; this.role = role; this.slot = slot;
    this.seq = 0; this.fireSeq = 0; this.pos = null; this.dead = false; this.protectUntil = 0;
    this.mag = 30; this.shotsSinceAmmo = 0; this.reloadAt = 0; this.nextShotAt = 0;
    this.readyAt = new Map(); this.startAt = 0;
    bot.onMsg = m => {
      if (m.t === MSG.START) this.onStart(m);
      else if (m.t === MSG.RESPAWN && m.id === bot.id) {
        this.pos = { x: m.x, y: m.y, z: m.z }; this.path = flightPath(this.pos, this.slot);
        this.dead = false; this.protectUntil = Date.now() + FFA.protectMs + 60;
      } else if (m.t === MSG.CORRECT && !this.dead && this.pos) {
        Object.assign(this.pos, { x: m.x, y: m.y, z: m.z });
      } else if (m.t === MSG.KILL) {
        if (m.v === bot.id) { this.dead = true; }
        // Do not waste rounds on the victim while it is dead, respawning or spawn-protected:
        // protection only starts when the server respawns it (respawnMs after the kill).
        this.readyAt.set(m.v, Date.now() + FFA.respawnMs + FFA.protectMs + 150);
      } else if (m.t === MSG.AMMO) {
        this.mag = m.list[0][1]; this.shotsSinceAmmo = 0;
      }
    };
    const started = bot.json(MSG.START)[0]; if (started) this.onStart(started);
  }
  onStart(m) {
    const sp = FFA.spawns[m.players.find(p => p.id === this.b.id).spawn];
    this.pos = { x: sp.x, y: sp.y, z: sp.z }; this.path = flightPath(this.pos, this.slot); this.startAt = Date.now();
    this.protectUntil = this.startAt + FFA.protectMs;
    if (!this.timer) this.timer = setInterval(() => this.tick(), 50);
  }
  stop() { clearInterval(this.timer); }
  atSlot() { const p = this.pos; return Math.hypot(p.x - this.slot.x, p.z - this.slot.z) < 0.05 && Math.abs(p.y - this.slot.y) < 0.05; }
  tick() {
    const b = this.b, p = this.pos; if (!p) return;
    if (this.dead) return;
    // fly from the spawn to the assigned slot: climb above the campus, cross, descend. Each
    // packet moves at most 1.85 m (server allow is 2.2 m per 50 ms, minimum 2 m).
    if (this.path.length) advancePath(p, this.path, 1.85);
    this.seq++;
    b.sendBin(encodeInput({
      seq: this.seq, x: p.x, y: p.y, z: p.z, yaw: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0,
      ph: 0, eye: EYE, lift: 0, dip: 0, slide: 0, weapon: 0, flags: F.ON,
    }));
    if (this.role === 'killer') this.killLoop();
  }
  // nearest victim that is alive, standing on its slot and out of spawn protection
  pickTarget() {
    const now = Date.now(); let best = null, bd = 1e9;
    for (const v of this.victims) {
      const st = this.b.snap.get(v.b.id); if (!st) continue;
      if (st.flags & F.DEAD) continue;
      if (Math.hypot(st.x - v.slot.x, st.y - v.slot.y, st.z - v.slot.z) > 0.25) continue;   // still flying back from a spawn (incl. descent)
      if (now < (this.readyAt.get(v.b.id) || 0) + 120) continue;           // spawn protection
      const d = Math.hypot(v.slot.x - this.pos.x, v.slot.z - this.pos.z);
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  }
  killLoop() {
    const now = Date.now();
    if (!this.atSlot()) return;                                          // wait at the firing slot
    if (now < this.startAt + FFA.protectMs + 150) return;                 // own spawn protection
    if (now < this.reloadAt) return;
    if (this.mag - this.shotsSinceAmmo <= 0) {                             // empty mag: ask the server to reload
      this.b.send({ t: MSG.RELOAD, w: 0 }); this.reloadAt = now + 2300; return;
    }
    if (now < this.nextShotAt) return;
    const t = this.pickTarget(); if (!t) return;
    const ox = this.pos.x, oy = this.pos.y + EYE, oz = this.pos.z;
    const tx = t.slot.x, ty = t.slot.y + .6, tz = t.slot.z;
    const dx = tx - ox, dy = ty - oy, dz = tz - oz, l = Math.hypot(dx, dy, dz) || 1;
    this.nextShotAt = now + 95; this.shotsSinceAmmo++;
    this.b.sendBin(encodeFire({ tick: this.b.tick, x: ox, y: oy, z: oz, dx: dx / l, dy: dy / l, dz: dz / l, weapon: 0, ads: 0, heat: 0, seq: ++this.fireSeq }));
  }
}

const V = (d, lat = 0) => ({ x: ORIGIN.x + far.x * d + perp.x * lat, y: ORIGIN.y, z: ORIGIN.z + far.z * d + perp.z * lat });
let far, perp;

async function main() {
  const health0 = await (await fetch(`http://localhost:${PORT}/health`)).json().catch(() => null);
  check('server /health up', !!health0 && health0.ok === true, JSON.stringify(health0));

  far = await openDir(); perp = new THREE.Vector3(-far.z, 0, far.x);
  const K = V(1.0);                                     // killer stands 1 m down the open lane
  const S = i => V(3.0 + i * 0.55);                     // leave clearance between live bodies

  // ================= A) two simultaneous rooms, isolated =================
  console.log('\n-- two simultaneous rooms --');
  const a = new Bot('A'), b = new Bot('B'), c = new Bot('C'), d = new Bot('D');
  await Promise.all([a.connect(), b.connect(), c.connect(), d.connect()]);
  a.send({ t: MSG.CREATE, name: 'A' });
  await until(() => a.room, 4000, 'A room');
  const code1 = a.room.code;
  b.send({ t: MSG.JOIN, code: code1, name: 'B' });
  await until(() => b.room, 4000, 'B join');
  b.send({ t: MSG.READY, ready: true });
  await until(() => a.room && a.room.canStart, 4000, 'room1 canStart');
  a.send({ t: MSG.START });

  // room 2 is created + started while room 1 is already playing
  await until(() => a.json(MSG.START).length > 0, 4000, 'room1 start');
  c.send({ t: MSG.CREATE, name: 'C' });
  await until(() => c.room, 4000, 'C room');
  const code2 = c.room.code;
  d.send({ t: MSG.JOIN, code: code2, name: 'D' });
  await until(() => d.room, 4000, 'D join');
  d.send({ t: MSG.READY, ready: true });
  await until(() => c.room && c.room.canStart, 4000, 'room2 canStart');
  c.send({ t: MSG.START });
  await until(() => c.json(MSG.START).length > 0 && d.json(MSG.START).length > 0, 4000, 'room2 start');
  check('two rooms exist at once with different codes', code1 !== code2 && /^[A-Z0-9]{4}$/.test(code1) && /^[A-Z0-9]{4}$/.test(code2), `${code1} / ${code2}`);

  const fa = new Fighter(a, 'killer', K), fb = new Fighter(b, 'victim', S(0));
  const fc = new Fighter(c, 'killer', K), fd = new Fighter(d, 'victim', S(0));
  fa.victims = [fb]; fc.victims = [fd];
  await until(() => fa.atSlot() && fb.atSlot() && fc.atSlot() && fd.atSlot(), 25000, 'bots reach slots');
  await sleep(2300);                                    // spawn protection (2 s) expires
  check('all four bots reached their slots', fa.atSlot() && fb.atSlot() && fc.atSlot() && fd.atSlot());

  // A shoots B in room 1 until B dies; C shoots D in room 2 at the same time
  const [ka, kc] = await Promise.all([
    until(() => a.of(MSG.KILL, m => m.k === a.id && m.v === b.id)[0], 9000, 'room1 kill'),
    until(() => c.of(MSG.KILL, m => m.k === c.id && m.v === d.id)[0], 9000, 'room2 kill'),
  ]);
  const dmgB = b.of(MSG.DMG), dmgD = d.of(MSG.DMG);
  check('room 1: A killed B with 4 server-confirmed carbine hits', ka.w === 0 && dmgB.length === 3 && dmgB.every(m => m.d === 28) && dmgB.map(m => m.hp).join(',') === '72,44,16', 'dmg=' + dmgB.map(m => m.d + '->' + m.hp).join(' '));
  check('room 2: C killed D independently', kc.w === 0 && dmgD.length === 3 && dmgD.every(m => m.d === 28), 'dmg=' + dmgD.map(m => m.d + '->' + m.hp).join(' '));
  // isolation: nobody in either room ever saw the other room's combat traffic
  const ids1 = new Set([a.id, b.id]), ids2 = new Set([c.id, d.id]);
  const leak = [];
  for (const m of [...a.msgs, ...b.msgs]) { if (m.t === MSG.DMG || m.t === MSG.KILL) { if (!ids1.has(m.from ?? m.k) || !ids1.has(m.v ?? m.from)) leak.push('r1:' + m.t); } if (m.hits && m.hits.some(h => !ids1.has(h.id))) leak.push('r1:shot'); }
  for (const m of [...c.msgs, ...d.msgs]) { if (m.t === MSG.DMG || m.t === MSG.KILL) { if (!ids2.has(m.from ?? m.k) || !ids2.has(m.v ?? m.from)) leak.push('r2:' + m.t); } if (m.hits && m.hits.some(h => !ids2.has(h.id))) leak.push('r2:shot'); }
  const shotsA = a.shots(), shotsC = c.shots();
  check('cross-room isolation: no foreign ids in any damage/kill/shot frame', leak.length === 0 && shotsA.length > 0 && shotsC.length > 0, leak.length ? leak.slice(0, 4).join(',') : `r1 shots=${shotsA.length} r2 shots=${shotsC.length}`);
  await sleep(1300);                                    // the standings push runs once a second
  const m1 = a.json(MSG.MATCH).pop(), m2 = c.json(MSG.MATCH).pop();
  check('each room scores only its own players', m1 && m2 && m1.scores.length === 2 && m2.scores.length === 2 && m1.scores.some(s => s.id === a.id && s.k === 1) && !m1.scores.some(s => ids2.has(s.id)) && m2.scores.some(s => s.id === c.id && s.k === 1), `r1=${m1?.scores.map(s => s.n + ':' + s.k + '/' + s.d).join(',')} r2=${m2?.scores.map(s => s.n + ':' + s.k + '/' + s.d).join(',')}`);
  // a shot in room 1 must not damage room 2's players even at identical world coordinates
  const hpD0 = d.of(MSG.DMG).length;
  await sleep(400);
  check('room 2 player at the same coordinates was not hit by room 1 fire', d.of(MSG.DMG).length === hpD0 && a.of(MSG.KILL).length === 1 && c.of(MSG.KILL).length === 1);

  fa.stop(); fb.stop(); fc.stop(); fd.stop(); c.close(); d.close();
  await sleep(300);
  let h = await (await fetch(`http://localhost:${PORT}/health`)).json();
  check('closing room 2 leaves room 1 running', h.rooms === 1 && h.players === 2, `rooms=${h.rooms} players=${h.players}`);
  a.close(); b.close();
  await sleep(400);

  // ================= B) 10-player room to the kill limit =================
  console.log('\n-- 10-client room to the 30-kill limit --');
  const bots = Array.from({ length: 10 }, (_, i) => new Bot('Bot' + i));
  await Promise.all(bots.map(x => x.connect()));
  bots[0].send({ t: MSG.CREATE, name: 'Bot0' });
  await until(() => bots[0].room, 4000, 'host room');
  const code = bots[0].room.code;
  for (let i = 1; i < 10; i++) bots[i].send({ t: MSG.JOIN, code, name: 'Bot' + i });
  await until(() => bots.every(x => x.room && x.room.players.length === 10), 6000, '10 players in room');
  check('10 players joined one room', bots[0].room.players.length === 10 && bots[0].room.max === 10);

  // 11th client is refused
  const extra = new Bot('Extra'); await extra.connect();
  extra.send({ t: MSG.JOIN, code, name: 'Extra' });
  await until(() => extra.errored.length > 0, 4000, '11th rejected');
  check('11th player is refused with ROOM_FULL', extra.errored[0] === 'ROOM_FULL', extra.errored.join(','));
  extra.close();

  for (let i = 1; i < 10; i++) bots[i].send({ t: MSG.READY, ready: true });
  await until(() => bots[0].room.canStart, 5000, 'canStart 10');
  const tStart = Date.now();
  bots[0].send({ t: MSG.START });
  await until(() => bots.every(x => x.json(MSG.START).length > 0), 5000, 'all started');

  const f0 = new Fighter(bots[0], 'killer', K);
  const fv = bots.slice(1).map((x, i) => new Fighter(x, 'victim', S(i)));
  f0.victims = fv;

  // wait for the match to end on the server (30 kills or the 600 s clock)
  let ended = null;
  try {
    ended = await until(() => bots[0].of(MSG.MATCH, m => m.over === 1)[0], 150000, 'match over');
  } catch (e) {
    const sc = bots[0].json(MSG.MATCH).pop();
    check('match reached the kill limit', false, e.message + ' scores=' + JSON.stringify(sc?.scores));
    for (const f of [f0, ...fv]) f.stop(); for (const x of bots) x.close();
    throw e;
  }
  const dur = ((Date.now() - tStart) / 1000).toFixed(1);
  const rows = ended.scores;
  const overAll = bots.filter(x => x.of(MSG.MATCH, m => m.over === 1).length === 1).length;
  const kills = rows.reduce((s, r) => s + r.k, 0), deaths = rows.reduce((s, r) => s + r.d, 0);
  check('server ended the match at the kill limit', ended.winner === bots[0].id && rows[0].id === bots[0].id && rows[0].k === FFA.killLimit, `winner=${rows[0].n} k=${rows[0].k} in ${dur}s`);
  check('final standings are complete and sorted', rows.length === 10 && rows.every((r, i) => i === 0 || rows[i - 1].k > r.k || (rows[i - 1].k === r.k && rows[i - 1].d <= r.d)) && kills === FFA.killLimit && deaths === FFA.killLimit, `kills=${kills} deaths=${deaths} ` + rows.map(r => `${r.n}:${r.k}/${r.d}`).join(' '));
  check('every client received the match-over frame', overAll === 10, overAll + '/10');
  const roomAfter = bots[0].json(MSG.ROOM).pop();
  check('room returned to the lobby, everyone un-ready', !!roomAfter && roomAfter.room.state === 'lobby' && roomAfter.room.players.every(p => !p.ready), roomAfter ? `state=${roomAfter.room.state}` : 'no room frame');

  // a shot sent after the match ended is ignored by the room (never traced, no shot/damage/kill)
  const before = { shots: bots[0].shots().length, kills: bots[0].of(MSG.KILL).length, dmg: bots[1].of(MSG.DMG).length };
  for (let i = 0; i < 4; i++) bots[0].sendBin(encodeFire({ tick: bots[0].tick, x: K.x, y: K.y + EYE, z: K.z, dx: far.x, dy: 0, dz: far.z, weapon: 0, ads: 0, heat: 0, seq: 999990 + i }));
  await sleep(300);
  const after = { shots: bots[0].shots().length, kills: bots[0].of(MSG.KILL).length, dmg: bots[1].of(MSG.DMG).length, over: bots[0].of(MSG.MATCH, m => m.over === 1).length };
  check('fire after match end is ignored (no shot, damage or kill)', after.shots === before.shots && after.kills === before.kills && after.dmg === before.dmg && after.over === 1, JSON.stringify(after));

  for (const f of [f0, ...fv]) f.stop(); for (const x of bots) x.close();
  await sleep(600);
  h = await (await fetch(`http://localhost:${PORT}/health`)).json();
  check('server is clean after the simulation', h.players === 0 && h.rooms === 0, `players=${h.players} rooms=${h.rooms}`);
}

main().catch(e => { console.error('FATAL', e); results.push({ name: 'fatal', ok: false }); }).finally(() => {
  const fails = results.filter(r => !r.ok);
  console.log(`\n${results.length - fails.length}/${results.length} checks passed`);
  process.exit(fails.length ? 1 : 0);
});
