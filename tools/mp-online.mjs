// Exercise one private room on the deployed build without server access or test hooks.
// node tools/mp-online.mjs https://YOUR-SERVICE.onrender.com [added shooter RTT in ms]
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { FFA, STAND_EYE } from '../shared/config.js';
import { BIN, F, encodeInput, decodeSnapshot, decodeShot } from '../shared/protocol.js';
import { MpSession } from '../src/mp/session.js';
import { Remotes } from '../src/mp/remote.js';
import { ORDER } from '../shared/arms.js';
import { RAD } from '../src/player.js';
import { flightPath, advancePath } from './flypath.mjs';

const root = new URL(process.argv[2]).origin, clients = [], rtts = [];
const added = Number(process.argv[3] || 0);
assert.ok(Number.isFinite(added) && added >= 0 && added <= 200);
const endpoint = root.replace(/^http/, 'ws') + '/ws?traces=1';
const health = async () => (await fetch(root + '/health', { signal: AbortSignal.timeout(60000) })).json();
const percentile = p => [...rtts].sort((a,b) => a-b)[Math.floor((rtts.length-1)*p)];
async function until(fn, label, timeout = 12000) {
  const start = Date.now();
  do { const v = fn(); if (v) return v; await wait(10); } while (Date.now()-start < timeout);
  throw Error('Timed out: ' + label);
}
async function connect(delay = 0) {
  const ws = new WebSocket(endpoint, { handshakeTimeout: 15000 });
  const transmit = data => { if (ws.readyState === 1) ws.send(data); };
  const peer = { ws, open: true, messages: [], snaps: 0, seq: 0,
    send(t, data) { this.sendBin(JSON.stringify({ t, ...data })); },
    sendBin(data) { if (delay) setTimeout(transmit, delay, data); else transmit(data); },
    next(t) { return until(() => {
      const i = this.messages.findIndex(m => m.t === t || m.t === 'error' || m.t === 'reject');
      if (i < 0) return;
      const [m] = this.messages.splice(i, 1); assert.equal(m.t, t, m.why || m.code); return m;
    }, t); },
  };
  clients.push(peer);
  const receive = (raw, binary) => {
    if (binary && raw[0] === BIN.SNAPSHOT) {
      const snap = decodeSnapshot(raw); peer.snaps++; peer.latest = snap;
      peer.remotes?.push(snap, performance.now()); return;
    }
    const m = binary ? { t: 'shot', ...decodeShot(raw) } : JSON.parse(raw);
    if (m.t === 'pong') {
      const sample = performance.now()-m.c; rtts.push(Math.round(sample));
      peer.rtt = peer.rtt ? peer.rtt*.75 + sample*.25 : sample;
    }
    else if (m.t === 'correct') peer.correction = m;
    else peer.messages.push(m);
  };
  ws.on('message', (raw, binary) => delay ? setTimeout(receive, delay, raw, binary) : receive(raw, binary));
  ws.on('close', () => { peer.open = false; clearInterval(peer.ping); });
  ws.on('error', e => console.error(e.message)); await once(ws, 'open');
  return peer;
}

let drive;
try {
  const before = await health(); assert.ok(before.ok); console.log('Healthy:', root, before.tickMs, 'ms ticks');
  console.log(`Controlled delay on shooter: +${added} ms RTT`);
  const host = await connect(added / 2); host.send('create', { name: 'Network check', resume: true });
  const welcome = await host.next('welcome'), code = welcome.room.code;
  host.ping = setInterval(() => host.send('ping', { c: performance.now() }), 300);
  const peers = await Promise.all(Array.from({ length: 9 }, async (_, i) => {
    const p = await connect(); p.send('join', { code, name: 'Probe ' + (i+1) });
    const m = await p.next('welcome'); p.id = m.id; p.send('ready', { ready: true }); return p;
  }));
  await until(() => host.messages.some(m => m.room?.players.length === 10 && m.room.canStart), 'ten ready');
  const G = { mode: { id: 'ffa' }, arms: {}, mp: { net: host } };
  const remotes = host.remotes = new Remotes(G);
  const session = { G, net: host, remotes, playing: true, fireSeq: 0 };
  host.send('start'); const start = await host.next('start');
  const origin = { ...FFA.spawns[0], y: FFA.spawns[0].y + 5 };
  const eye = { ...origin, y: origin.y + STAND_EYE };
  // Independent firing lanes above the lawn isolate weapon behaviour from terrain.
  const slots = [[0,0],[0,6],[2,0],[-2,0],[0,-2],[5,5],[8,8],[6,-6],[-6,6],[-6,-6]];
  const roster = [host,...peers]; host.id = welcome.id;
  for (const [i,p] of roster.entries()) {
    p.pos = { ...FFA.spawns[start.players.find(q => q.id === p.id).spawn] };
    const [x,z] = slots[i]; p.target = { x: origin.x+x, y: origin.y, z: origin.z+z };
    // Climb out of any spawn overhang, cross above the campus, then descend onto the firing slot.
    p.path = flightPath(p.pos, p.target);
    if (i) { remotes.meta.set(p.id, {id:p.id}); remotes.avatars.set(p.id, {update(){}}); }
  }
  const state = p => host.latest?.players.find(q => q.id === p.id)?.state;
  const distance = (p,q) => Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z);
  const started = performance.now();
  drive = setInterval(() => {
    for (const p of roster) {
      if (!p.open || p.retired) continue;
      if (p.correction) {
        const { x,y,z } = p.correction; Object.assign(p.pos, { x,y,z }); p.correction = null;
      }
      if (p.path?.length) advancePath(p.pos, p.path, 1.2);
      else {
        const d = distance(p.pos,p.target), f = d ? Math.min(1,1.2/d) : 0;
        for (const k of ['x','y','z']) p.pos[k] += (p.target[k]-p.pos[k])*f;
      }
      p.sendBin(encodeInput({ ...p.pos, vx:p.vx || 0, seq: ++p.seq, eye: STAND_EYE, flags: F.ON }));
    }
  }, 50);
  await until(() => roster.every(p => state(p) && distance(state(p), p.target)<.05), 'firing positions', 30000);
  await wait(500);
  console.log('10 WebSocket clients, median RTT', percentile(.5), 'ms');

  // Everyone starts with the pistol only. Each weapon chest holds one random gun: open it
  // (OPEN -> OFFER preview), then confirm with TAKE. The carry limit is two guns, so a fresh
  // third gun swaps out the previously collected one (it drops at the host's feet).
  const C2 = FFA.chests.find(c => c.id === 'c2'), C2_OUT = { x: 3.07, y: 0.26, z: -14.36 };
  const C5 = FFA.chests.find(c => c.id === 'c5'), C5_OUT = { x: 10.31, y: -12.95, z: 152.26 };
  const cap = FFA.carryLimit;
  const line = (a, b) => { const n = Math.max(1, Math.ceil(distance(a, b) / 1.0)), pts = []; for (let i = 1; i <= n; i++) { const t = i / n; pts.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t }); } return pts; };
  const inC2 = p => Math.hypot(p.x - C2.x, p.z - C2.z) < 2.5 && Math.abs(p.y - C2.y) < 3;
  const flyTo = async (p, to, label, timeout = 45000) => {
    const from = { ...p.pos };
    let path;
    if (inC2(from)) path = [...line(from, C2_OUT), ...flightPath(C2_OUT, to)];
    else if (to === C2) path = [...flightPath(from, C2_OUT), ...line(C2_OUT, C2)];
    else path = flightPath(from, to);
    p.path = path; p.target = to === C2 ? { x: C2.x, y: C2.y, z: C2.z } : to;
    await until(() => { const s = state(p); return s && !p.path?.length && distance(s, p.target) < .05; }, label, timeout);
    await wait(140);
  };
  const home = { x: origin.x, y: origin.y, z: origin.z };
  let takenCount = 0, ownGun = null, carried = new Set([3]), rolled = new Set([3]);
  for (const c of FFA.chests) {
    const to = c.id === 'c2' ? C2 : c.id === 'c5' ? C5_OUT : { x: c.x, y: c.y, z: c.z };
    await flyTo(host, to, 'chest ' + c.id);
    host.send('open', { id: c.id });
    const offer = await host.next('offer');
    assert.equal(offer.id, c.id); assert.equal(offer.cap, cap);
    assert.deepEqual([...offer.own].sort((a, b) => a - b), [...carried].sort((a, b) => a - b));
    rolled.add(offer.w);
    // A fresh gun when full needs a swap; leave the previous extra gun behind ahead of the chest.
    const msg = { t: 'take', id: c.id };
    const fresh = !carried.has(offer.w);
    if (fresh && carried.size >= cap) msg.swap = [...carried].find(i => i !== 3);
    host.send('take', msg);
    const taken = await host.next('taken');
    assert.equal(taken.id, c.id); assert.equal(taken.w, offer.w);
    assert.equal(taken.out, msg.swap ?? -1);
    if (fresh) { if (msg.swap !== undefined) carried.delete(msg.swap); carried.add(offer.w); if (offer.w !== 3) ownGun = offer.w; }
    takenCount++; await wait(180);
  }
  await flyTo(host, home, 'return to firing lane');
  // Drop any stale AMMO messages from the tour and read the server's final carried list.
  const ammoList = [...host.messages].reverse().find(m => m.t === 'ammo')?.list || [];
  const owned = new Set(ammoList.map(e => e[0]));
  console.log(`Collected ${takenCount}/${FFA.chests.length} weapon chests (rolled: ${[...rolled].map(i => ORDER[i]).join(', ')}); carrying: ${[...owned].map(i => ORDER[i]).join(', ')}`);
  assert.ok(owned.has(3), 'Expected the starting pistol to remain owned');
  assert.ok(owned.size <= cap, `Carry limit ${cap} exceeded: ${owned.size}`);
  assert.deepEqual([...owned].sort((a, b) => a - b), [...carried].sort((a, b) => a - b));
  for (const w of [0, 1, 2]) if (!owned.has(w)) console.log(`NOTE: the tour did not end carrying ${ORDER[w]}; skipping its check this run`);

  const fire = async (weapon, p) => {
    G.arms.cur = ORDER[weapon]; host.send('weapon', { w: weapon });
    remotes.step(.016, performance.now());
    const q = remotes.cur.get(p.id).p;
    const pose = remotes.buf.find(m => m.tick === remotes.renderTick);
    session.lastTick = host.latest.tick;
    const x=q.x-eye.x, y=q.y+.6-eye.y, z=q.z-eye.z, d=Math.hypot(x,y,z);
    const sent = performance.now();
    MpSession.prototype.onFire.call(session, eye, { x:x/d,y:y/d,z:z/d }, 1, 0);
    const result = await host.next('shot').catch(e => {
      console.error(`Shot failed after ${Math.round(performance.now()-sent)} ms; sampled pose received ${Math.round(sent-pose.at)} ms before firing; recent RTTs:`, rtts.slice(-5));
      throw e;
    });
    assert.equal(result.src, host.id); assert.equal(result.weapon, weapon);
    const seen = await peers.at(-1).next('shot');
    assert.equal(seen.src, host.id); assert.equal(seen.weapon, weapon);
    assert.equal(seen.ends.length, weapon === 1 ? 3 : 1);
    assert.deepEqual(seen.hits, result.hits);
    console.log(ORDER[weapon], 'confirmed in', Math.round(performance.now()-sent), 'ms; damage', result.hits.map(h=>h.dmg));
    return result.hits;
  };
  const moving = peers[0];
  const t0 = performance.now();
  const strafe = setInterval(() => {
    const phase = (performance.now()-t0)*.0025;
    moving.target.x = origin.x + 1.4*Math.sin(phase); moving.vx = 3.5*Math.cos(phase);
  }, 25);
  let hostKills = 0;
  try {
    await wait(1100);
    if (owned.has(0)) {
      for (let i=0; i<3; i++) {
        const hits = await fire(0,moving); assert.equal(hits[0]?.id, moving.id); assert.equal(hits[0].dmg,28); await wait(350);
      }
    } else console.log('NOTE: skipping carbine hits (not rolled by any chest this run)');
  } finally { clearInterval(strafe); moving.vx = 0; }
  const pistol = await fire(3,peers[6]);
  assert.deepEqual(pistol.map(h=>[h.id,h.dmg,h.hp]), [[peers[6].id,36,64]]); await wait(350);
  if (owned.has(1)) {
    for (const p of peers.slice(1,4)) {
      p.retired=true; const hits = await fire(1,p);
      assert.deepEqual(hits.map(h=>[h.id,h.dmg]), [[p.id,144]]); hostKills++; await wait(900);
    }
  } else console.log('NOTE: skipping shotgun kills (not rolled by any chest this run)');
  if (owned.has(2)) {
    const hits = await fire(2,peers[4]);
    assert.deepEqual(hits.map(h=>[h.id,h.dmg]), peers.slice(4,6).map(p=>[p.id,150])); hostKills += 2;
  } else console.log('NOTE: skipping sniper penetration (not rolled by any chest this run)');
  // Move the last peer towards a stationary player, then try to cross it in a single step.
  const [blocker, runner] = peers.slice(-2);
  runner.target.z = blocker.target.z - 0.6;
  await until(() => distance(state(runner), runner.target) < .01, 'contact approach');
  runner.retired = true;
  await wait(150);
  runner.correction = null;
  runner.sendBin(encodeInput({ ...runner.pos, z: blocker.target.z + .6, seq: ++runner.seq, eye: STAND_EYE, flags: F.ON }));
  const stop = await until(() => runner.correction, 'contact correction');
  const gap = blocker.target.z - stop.z;
  assert.ok(gap >= 2*RAD && gap < 2*RAD + .01, `separation ${gap}`);
  await until(() => Math.abs(state(runner).z - stop.z) < .001, 'contact in snapshots');
  console.log('PASS player collision at', gap.toFixed(3), 'm');
  clearInterval(drive);
  const rate = host.snaps*1000/(performance.now()-started);
  console.log(`RTT n=${rtts.length} p50=${percentile(.5)} p95=${percentile(.95)} ms; ${rate.toFixed(1)} snapshots/s`);
  assert.ok(rate >= 18);
  host.ws.terminate(); assert.equal((await moving.next('peer_leave')).id, host.id);
  await until(() => moving.latest.players.length === 9, 'drop reflected in snapshots');
  const late = await connect(); late.send('join', { code });
  assert.equal((await late.next('error')).code, 'MATCH_IN_PROGRESS');
  const back = await connect(); back.send('resume', { code, id: host.id, token: welcome.token });
  const resumed = await back.next('resumed'); assert.equal(resumed.id, host.id); assert.equal(resumed.room.players.length,10);
  assert.equal(resumed.room.host, start.players[1].id);
  assert.equal((await moving.next('peer_back')).player.id, host.id);
  const resumedAmmo = await back.next('ammo');
  const sniperAmmo = resumedAmmo.list.find(e => e[0] === 2);
  if (owned.has(2)) assert.equal(sniperAmmo?.[1], 4);
  else assert.equal(sniperAmmo, undefined);
  assert.equal((await back.next('match')).scores.find(q=>q.id===host.id).k, hostKills);
  console.log(`PASS resumed score ${hostKills}${owned.has(2) ? ', sniper magazine 4' : ''}`);
  await until(() => back.latest?.players.length===10, 'resumed snapshots');
  back.send('leave'); assert.equal((await moving.next('peer_leave')).reason, 'left');
  console.log('PASS late join refused, host migrated, reconnect restored score, ammo and snapshots, explicit leave');
} finally {
  clearInterval(drive);
  for (const c of clients) {
    clearInterval(c.ping);
    if (c.ws.readyState === 1) c.ws.send(JSON.stringify({ t: 'leave' }));
    c.ws.close();
  }
}
