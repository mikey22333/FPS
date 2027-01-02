// Stage 4 end-to-end combat harness: real headless Chrome clients plus raw WebSocket bots
// against the live multiplayer server. Prints a PASS/FAIL line per check and exits non-zero
// on any failure.
//   node tools/mp-combat-e2e.cjs [port|https://host]   (default 8090)
//
//   Phase 1  two browsers (Alpha, Bravo) play an FFA match. Checks: combat HUD (health, pistol
//            ammo, checklist of world chests), a miss leaves no hit marker, a body hit only
//            after the server's SHOT frame (36 dmg, HUD 64, ammo 13), a rapid triple-fire
//            that the server trims to one round and resyncs the magazine, a headshot kill
//            (54 dmg) with a world loot drop, kill feed on both screens, death UI + respawn
//            countdown, 3 s respawn with full health and pistol-only ammo at a valid spawn,
//            spawn protection refusing a shot (ammo resynced), the dead client sending no
//            FIRE frame, then the reverse kill on the other browser, and leaving the match.
//   Phase 2  the Bravo browser (pistol only) + nine raw-WS victims play to the 30-kill limit:
//            the browser itself lands all 30 kills (aimed shots through G.arms.fire -> FIRE
//            -> server hitscan), the end board shows Victory + the 10-row final standings,
//            every dropped gun is present in the browser loot view, and "Back to lobby"
//            returns to the lobby sheet with the room intact.
//   Phase 3  single-player walk mode still works in the same browser after multiplayer.
// Screenshots land in <tmp>/mp-shots. Chrome is expected at the default Windows path.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execSync } = require('child_process');
const { WebSocket } = require('ws');

const target = process.argv[2] || '8090';
const root = /^\d+$/.test(target) ? `http://localhost:${target}` : new URL(target).origin;
const WSURL = root.replace(/^http/, 'ws') + '/ws';
const health = async () => (await fetch(root + '/health')).json();
const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SHOT = path.join(os.tmpdir(), 'mp-shots');
fs.mkdirSync(SHOT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const results = [];
const KILLS = [];
const BOTS = [];
const ascii = s => String(s).replace(/\u2316/g, '[HS]').replace(/\u00b7/g, '.').replace(/\u2014/g, '-').replace(/\u2713/g, 'ok');
const check = (name, ok, extra) => { results.push({ name, ok: !!ok, extra }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  [' + ascii(extra) + ']' : '')); };
const cleanup = () => { for (const b of BOTS) { try { b.stop?.(); b.close?.(); } catch (e) { } } for (const k of KILLS) { try { k(); } catch (e) { } } };

async function launch(cdpPort) {
  const prof = path.join(process.env.TEMP, 'chrome-cdp-mp-' + cdpPort);
  try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { }
  const p = spawn(chrome, ['--headless=new', '--enable-gpu', '--ignore-gpu-blocklist',
    '--window-size=1600,900', '--remote-debugging-port=' + cdpPort, '--user-data-dir=' + prof, root + '/?dev'], { stdio: 'ignore' });
  const kill = () => { if (p.exitCode !== null || p.killed) return; try { execSync('taskkill /PID ' + p.pid + ' /T /F', { stdio: 'ignore' }); } catch { p.kill(); } };
  KILLS.push(kill);
  let target = null;
  for (let i = 0; i < 80 && !target; i++) {
    try { const list = await (await fetch(`http://127.0.0.1:${cdpPort}/json`)).json(); target = list.find(q => q.type === 'page' && q.url.startsWith(root + '/')); } catch (e) { }
    if (!target) await sleep(300);
  }
  if (!target) throw new Error('no page target on ' + cdpPort);
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let n = 0;
  const pending = new Map();
  ws.addEventListener('message', e => { const m = JSON.parse(e.data); const h = pending.get(m.id); if (h) { pending.delete(m.id); h(m); } });
  const ask = (method, params = {}, timeout = 70000) => new Promise((res, rej) => {
    const id = ++n; pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.delete(id)) rej(new Error('timeout ' + method)); }, timeout);
  });
  const ev = async expr => {
    const r = await ask('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    const res = r.result || {};
    if (res.exceptionDetails) throw new Error((res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'eval error') + ' :: ' + expr.slice(0, 160));
    return res.result?.value;
  };
  const until = async (expr, ms = 20000, every = 250) => {
    const t0 = Date.now(); let lastErr = null, k = 0;
    for (;;) {
      let v = null; try { v = await ev(expr); } catch (e) { lastErr = e.message; }
      if (v) return v;
      if (Date.now() - t0 > ms) throw new Error('timeout waiting: ' + expr.slice(0, 160) + (lastErr ? ' | last error: ' + lastErr : ''));
      if (++k % 24 === 0) console.log('  waiting (' + Math.round((Date.now() - t0) / 1000) + 's): ' + expr.slice(0, 90));
      await sleep(every);
    }
  };
  // Screenshots are diagnostic artifacts; a slow headless compositor must never fail the run.
  const shot = async name => {
    try {
      const s = await ask('Page.captureScreenshot', { format: 'png' }, 8000);
      if (!s.result?.data) throw new Error('empty capture');
      const f = path.join(SHOT, name); fs.writeFileSync(f, Buffer.from(s.result.data, 'base64')); console.log('  shot', f);
    } catch (e) { console.log('  (screenshot skipped: ' + name + ' - ' + e.message + ')'); }
  };
  return { ev, until, shot, kill, ws };
}

async function untilNode(fn, ms, label, every = 50) {
  const t0 = Date.now();
  for (;;) {
    const v = await fn(); if (v) return v;
    if (Date.now() - t0 > ms) throw new Error('timeout: ' + label);
    await sleep(every);
  }
}

// Wrap hud.hit and the socket so the harness can observe confirmed hit markers, reject
// reasons and outgoing FIRE frames without touching game code.
async function instrument(C) {
  await C.ev(`(()=>{
    window.__hits = window.__hits || []; window.__hm = window.__hm || []; window.__rej = window.__rej || []; window.__tx = window.__tx || { fire: 0 };
    if (!window.__hooked) {
      window.__hooked = 1;
      const h = G.hud.hit.bind(G.hud);
      G.hud.hit = k => { window.__hits.push(k); h(k); window.__hm.push(G.hud.e.hm.className); };
      window.__flashes = []; window.__paths = [];
      const flash = G.fx.remoteFlash.bind(G.fx), path = G.fx.incoming.bind(G.fx);
      G.fx.remoteFlash = (p,d,s) => {
        const av = [...G.mp.remotes.avatars.values()][0];
        __flashes.push({offset:av.muzzle(p.clone()).distanceTo(p), kick:av.aim.position.z-av.shoulders.z});
        flash(p,d,s);
      };
      G.fx.incoming = (p,d,L,s) => {
        __paths.push({length:L, from:p.distanceTo(G.C.position), to:p.clone().addScaledVector(d,L).distanceTo(G.C.position)});
        path(p,d,L,s);
        // A previous miss may still be travelling when the next shot arrives.
        if (window.__captureAt != null) window.__captureRound = G.fx.rounds.at(-1);
      };
      const rounds = G.fx._rounds.bind(G.fx);
      G.fx._rounds = (dt,c) => {
        if (window.__captureRound && __captureRound.t >= __captureAt) {
          window.__captureAt = window.__captureRound = null; G.hold = true;
        }
        rounds(dt,c);
      };
    }
    const n = G.mp.net;
    if (n && !n.__w) {
      n.__w = 1;
      const sb = n.sendBin.bind(n);
      n.sendBin = b => { if (b && b[0] === 0x30) window.__tx.fire++; return sb(b); };
      const em = n.emit.bind(n);
      n.emit = (t, m) => { if (t === 'reject') window.__rej.push(m.why); return em(t, m); };
    }
    return true;
  })()`);
}

// Point the local camera at a world point and wait three rendered frames so p.cam() has
// written the new orientation into G.C. Resolves to dot(camera forward, aim direction).
async function aimAt(C, t) {
  return await C.ev(`new Promise(res=>{const p=G.pl;p.rec.set(0,0,0);p.recv.set(0,0,0);p.shake=0;p.roll=0;const c=G.C.position;const dx=${t.x}-c.x,dy=${t.y}-c.y,dz=${t.z}-c.z;p.yaw=Math.atan2(-dx,-dz);p.pitch=Math.atan2(dy,Math.hypot(dx,dz));let n=3;const s=()=>{if(--n>0)return requestAnimationFrame(s);p.rec.set(0,0,0);p.recv.set(0,0,0);p.shake=0;const f=new G.C.position.constructor(0,0,-1).applyQuaternion(G.C.quaternion);const L=Math.hypot(dx,dy,dz)||1;res(+((f.x*dx+f.y*dy+f.z*dz)/L).toFixed(5));};requestAnimationFrame(s);})`);
}
// Fly a browser player to a target point in steps the server's movement validator accepts:
// climb out of any spawn overhang, cross above the campus, then descend onto the target.
async function flyTo(C, t, buildPath) {
  const pos = await C.ev(`({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z})`);
  await C.ev(`window.__fpath = ${JSON.stringify(buildPath(pos, t))}`);
  let arrived = false;
  for (let i = 0; i < 900 && !arrived; i++) {
    arrived = await C.ev(`(()=>{const path=window.__fpath,p=G.pl.p;
      if(!path.length)return true;
      let left=1.3;
      while(path.length&&left>1e-9){const t=path[0],dx=t.x-p.x,dy=t.y-p.y,dz=t.z-p.z,d=Math.hypot(dx,dy,dz);
        if(d<=left+1e-9){p.x=t.x;p.y=t.y;p.z=t.z;left-=d;path.shift();}
        else {const s=left/d;p.x+=dx*s;p.y+=dy*s;p.z+=dz*s;left=0;}}
      G.pl.v.x=0;G.pl.v.y=0;G.pl.v.z=0;return path.length===0;})()`);
    if (!arrived) await sleep(65);
  }
  return arrived;
}

async function fireAt(C, t) { const dot = await aimAt(C, t); await C.ev(`(()=>{G.arms.fire();return true})()`); return dot; }

(async () => {
  const health0 = await health();
  check('server /health up (ffa, 10 players)', !!health0 && health0.ok === true && health0.game === 'ffa' && health0.maxPlayers === 10, JSON.stringify(health0));
  if (!health0 || !health0.ok) throw new Error('server not ready at ' + root);
  if (health0.rooms || health0.players || health0.connections) throw new Error('combat suite requires an empty server');

  const { MSG, F, encodeInput, decodeSnapshot } = await import('../shared/protocol.js');
  const { FFA, STAND_EYE } = await import('../shared/config.js');
  const THREE = await import('three');
  const { loadWorld } = await import('../server/world.js');
  const { positionBlocked } = await import('../server/validate.js');
  const { flightPath, advancePath } = await import('./flypath.mjs');
  const solid = await loadWorld();

  // Raw-WS victim bot: joins, readies, then flies to an assigned slot in server-valid steps
  // and stands there as a target. It never fires.
  class Victim {
    constructor(bot) {
      this.b = bot; this.slot = null; this.pos = null; this.dead = false; this.seq = 0; this.stillSince = 0; this.readyAt = 0; this.timer = 0;
      bot.onMsg = m => {
        if (m.t === MSG.START) {
          const me = m.players.find(p => p.id === bot.id); if (!me) return;
          const sp = FFA.spawns[me.spawn] || FFA.spawns[0];
          this.pos = { x: sp.x, y: sp.y, z: sp.z }; this.dead = false; this.stillSince = 0;
          this.pathFor = null;
          if (!this.timer) this.timer = setInterval(() => this.tick(), 50);
        } else if (m.t === MSG.CORRECT && !this.dead) {
          this.pos = { x: m.x, y: m.y, z: m.z }; this.stillSince = 0; this.pathFor = null;
        } else if (m.t === MSG.RESPAWN && m.id === bot.id) {
          this.pos = { x: m.x, y: m.y, z: m.z }; this.dead = false; this.stillSince = 0; this.pathFor = null;
        } else if (m.t === MSG.KILL && m.v === bot.id) {
          this.dead = true; this.stillSince = 0;
          this.readyAt = Date.now() + FFA.respawnMs + FFA.protectMs + 180;   // respawn + protection
        }
      };
      bot.onSnap = () => {
        const st = bot.snap.get(bot.id), now = Date.now();
        if (!st || (st.flags & F.DEAD) || !this.slot) { this.stillSince = 0; return; }
        const d = Math.hypot(st.x - this.slot.x, st.y - this.slot.y, st.z - this.slot.z);
        if (d < 0.08) { if (!this.stillSince) this.stillSince = now; } else this.stillSince = 0;
      };
    }
    stop() { clearInterval(this.timer); this.timer = 0; }
    tick() {
      const p = this.pos; if (!p || this.dead) return;
      if (this.slot) {
        // Climb out of any spawn overhang, cross above the campus, then descend onto the slot.
        if (this.pathFor !== this.slot) { this.pathFor = this.slot; this.path = flightPath(p, this.slot); }
        if (this.path?.length) advancePath(p, this.path, 1.2);
      }
      this.seq++;
      this.b.sendBin(encodeInput({ seq: this.seq, x: p.x, y: p.y, z: p.z, yaw: 0, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, ph: 0, eye: STAND_EYE, lift: 0, dip: 0, slide: 0, weapon: 3, flags: F.ON }));
    }
    // alive, standing on its slot long enough that the server's rewind window is at the slot too,
    // and past its respawn protection
    ready(now) {
      const st = this.b.snap.get(this.b.id);
      return !!st && !(st.flags & F.DEAD) && !!this.stillSince && now - this.stillSince > 420 && now > this.readyAt + 100;
    }
  }
  class Bot {
    constructor(name) { this.name = name; this.id = 0; this.room = null; this.msgs = []; this.snap = new Map(); this.tick = 0; this.ws = null; this.errored = []; BOTS.push(this); }
    connect() {
      return new Promise((res, rej) => {
        const ws = this.ws = new WebSocket(WSURL);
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
            const s = decodeSnapshot(u8);
            if (s) { this.tick = s.tick; for (const p of s.players) this.snap.set(p.id, p.state); this.onSnap?.(s); }
          }
        });
      });
    }
    send(o) { if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(o)); }
    sendBin(bytes) { if (this.ws && this.ws.readyState === 1) this.ws.send(bytes); }
    close() { try { this.ws.close(); } catch (e) { } }
  }

  // An open lane from a standing spot: a direction where eye height is clear for 90 m and
  // nine standing targets with clearance between live bodies have clear chest + head rays.
  function findLane(bx, by, bz, eye) {
    const o = new THREE.Vector3(bx, by + eye, bz);
    for (let i = 0; i < 1440; i++) {
      const a = i / 1440 * Math.PI * 2, dx = Math.sin(a), dz = Math.cos(a);
      if (solid.ray(o, new THREE.Vector3(dx, 0, dz), 90)) continue;
      const slots = []; let ok = true;
      for (let k = 0; k < 9 && ok; k++) {
        const dist = 3.0 + k * 0.55, x = bx + dx * dist, z = bz + dz * dist;
        const fy = solid.floor(x, by + 6, z, 14).y;
        if (!(Math.abs(fy - by) < 1.2) || positionBlocked(solid, { x, y: fy, z, flags: F.ON })) { ok = false; break; }
        for (const ty of [fy + 0.62, fy + eye]) {
          const t = new THREE.Vector3(x, ty, z), dir = t.clone().sub(o), L = dir.length(); dir.normalize();
          const h = solid.ray(o, dir, L + 4);
          if (h && h.t < L + 1.0) { ok = false; break; }
        }
        // The slot must also have a clear vertical drop from the sky route.
        if (ok) for (let cy = fy; cy <= 36.5; cy += .25) {
          if (positionBlocked(solid, { x, y: cy, z, flags: F.ON })) { ok = false; break; }
        }
        if (ok) slots.push({ x, y: fy, z });
      }
      if (ok) return { dx, dz, slots };
    }
    return null;
  }

  const A = await launch(9341), B = await launch(9342);
  try {
    // ================= boot =================
    // Chrome starts both heavy Three.js pages together; poll them in sequence to
    // avoid CDP request pileups on memory-limited CI and integrated GPUs.
    await A.until('window.ready === true', 90000);
    await B.until('window.ready === true', 90000);
    await sleep(4500);   // character / weapon GLBs
    await A.ev(`G.I.mx = 0.5`); await B.ev(`G.I.mx = 0.5`);   // park the virtual cursor mid-screen
    check('both browsers booted', true);

    // ================= Phase 1: two-browser duel =================
    console.log('\n-- phase 1: two browsers, server-confirmed combat --');
    const baseline = await health();
    if (baseline.rooms || baseline.players || baseline.connections) throw new Error('combat suite requires an empty server');
    await A.ev(`document.getElementById('mpopen').click()`);
    await A.until(`G.mp.net && G.mp.net.open`, 12000);
    await A.ev(`G.mp.e.name.value = 'Alpha'; G.mp.create()`);
    const code = await A.until(`G.mp.room ? G.mp.room.code : null`, 8000);
    await B.ev(`document.getElementById('mpopen').click()`);
    await B.until(`G.mp.net && G.mp.net.open`, 12000);
    await B.ev(`G.mp.e.name.value = 'Bravo'; G.mp.e.code.value = ${JSON.stringify(code)}; G.mp.join()`);
    await B.until(`G.mp.room && G.mp.room.players.length === 2`, 8000);
    await B.ev(`G.mp.toggleReady()`);
    await A.until(`G.mp.room && G.mp.room.canStart === true`, 8000);
    await instrument(A); await instrument(B);
    await A.ev(`document.getElementById('mp-start').click()`);
    await Promise.all([
      A.until(`G.state === 'play' && G.mode && G.mode.id === 'ffa'`, 25000),
      B.until(`G.state === 'play' && G.mode && G.mode.id === 'ffa'`, 25000),
    ]);
    check('Alpha created room, Bravo joined, host started the FFA match', /^[A-Z0-9]{4}$/.test(code || ''), code);

    // ---------- initial combat HUD (server-owned numbers) ----------
    const hud0 = JSON.parse(await A.ev(`JSON.stringify({hp:G.pl.hp,hpTxt:G.hud.e.hp.children[0].textContent,hpHidden:G.hud.e.hp.hidden,gun:G.hud.e.gun.querySelector('.m').textContent,gunHidden:G.hud.e.gun.hidden,ot:G.hud.e.obj.children[0].textContent,os:G.hud.e.obj.children[1].textContent,cur:G.arms.cur,own:[...G.arms.own],chests:G.loot?.chests?.size,state:G.state})`));
    check('HUD: health 100 + pistol 15/75 visible in FFA (pistol-only start)', hud0.hp === 100 && hud0.hpTxt === '100' && !hud0.hpHidden && hud0.gun === '1575' && !hud0.gunHidden && hud0.cur === 'pistol' && hud0.own.length === 1 && hud0.own[0] === 'pistol', JSON.stringify(hud0));
    check('HUD: objective line shows clock, personal K/D and kill limit', hud0.ot === 'Free-for-all' && /\d+:\d\d left/.test(hud0.os) && /you 0 \/ 0/.test(hud0.os) && /first to 30/.test(hud0.os), hud0.ot + ' | ' + hud0.os);
    check('loot view: every map chest is placed and visible in the browser', hud0.chests === FFA.chests.length, 'chests=' + hud0.chests);

    // ---------- fly Bravo to a spot 3 m in front of Alpha in server-valid steps ----------
    await sleep(2700);   // spawn protection (2 s) expires
    const a0 = JSON.parse(await A.ev(`JSON.stringify({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z,yaw:G.pl.yaw,eye:G.pl.eye})`));
    const fx = -Math.sin(a0.yaw), fz = -Math.cos(a0.yaw);
    const T = { x: a0.x + fx * 3.0, z: a0.z + fz * 3.0 };
    const floorB = solid.floor(T.x, a0.y + 3, T.z, 12).y;
    const arrived = await flyTo(B, { x: T.x, y: floorB, z: T.z }, flightPath);
    await sleep(800);   // settle on the ground
    const b0 = JSON.parse(await B.ev(`JSON.stringify({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z,on:G.pl.on,eye:G.pl.eye,hp:G.pl.hp,dead:G.mp.dead})`));
    check('Bravo reached the spot 3 m ahead of Alpha and settled on the ground', arrived && Math.hypot(b0.x - T.x, b0.z - T.z) < 0.2 && Math.abs(b0.y - floorB) < 0.25 && b0.on && !b0.dead, `pos=(${b0.x.toFixed(2)},${b0.y.toFixed(2)},${b0.z.toFixed(2)}) floor=${floorB.toFixed(2)} on=${b0.on}`);
    const chest = { x: b0.x, y: b0.y + 0.62, z: b0.z };
    const head = { x: b0.x, y: b0.y + b0.eye, z: b0.z };
    await A.ev(`(()=>{const p=G.pl,c=G.C.position,dx=${b0.x}-c.x,dy=${b0.y + 0.7}-c.y,dz=${b0.z}-c.z;p.rec.set(0,0,0);p.recv.set(0,0,0);p.yaw=Math.atan2(-dx,-dz);p.pitch=Math.atan2(dy,Math.hypot(dx,dz));return true;})()`);
    await sleep(400);
    await A.shot('combat-1-alpha-sees-bravo.png');

    // ---------- a deliberate miss: no hit marker, no damage, one round spent ----------
    const dotM = await fireAt(A, { x: b0.x, y: b0.y + 40, z: b0.z });
    await sleep(350);
    const sm = JSON.parse(await A.ev(`JSON.stringify({hits:window.__hits.slice(),m:G.arms.am.pistol.m,rej:window.__rej.slice(),tx:window.__tx.fire})`));
    const bm = JSON.parse(await B.ev(`JSON.stringify({hp:G.pl.hp,hits:window.__hits.length})`));
    check('miss into the sky: no hit marker, no damage, ammo 14 (no client-side prediction)', sm.hits.length === 0 && sm.rej.length === 0 && sm.m === 14 && sm.tx === 1 && bm.hp === 100 && bm.hits === 0, `dot=${dotM} ` + JSON.stringify(sm));

    // ---------- shot 1: body hit confirmed by the server ----------
    await aimAt(B, { x: a0.x, y: a0.y + .87, z: a0.z });
    await B.ev(`window.__captureAt = 0`);
    const dot1 = await fireAt(A, chest);
    await B.until(`G.hold`, 3000, 30);
    try { await B.shot('combat-bravo-incoming.png'); } finally { await B.ev(`G.hold = false`); }
    const effects = await B.ev(`({flashes:__flashes,paths:__paths})`);
    check('Bravo sees both shots flash at the animated muzzle with recoil', effects.flashes.length === 2 && effects.flashes.every(f=>f.offset < .001 && f.kick > .02), JSON.stringify(effects.flashes));
    const incoming = effects.paths.at(-1);
    check('incoming tracer approaches Bravo and ends at the hit', incoming?.from > 2 && incoming.to < .8 && incoming.length > 1.8, JSON.stringify(incoming));
    check('shooter does not see duplicate remote FX', await A.ev(`!__flashes.length && !__paths.length`));
    await A.until(`window.__hits.length >= 1`, 2000, 35);
    await sleep(250);
    const s1 = JSON.parse(await A.ev(`JSON.stringify({hits:window.__hits.slice(),hm:window.__hm.slice(),m:G.arms.am.pistol.m,gun:G.hud.e.gun.querySelector('.m').textContent,rej:window.__rej.slice(),tx:window.__tx.fire})`));
    const b1 = JSON.parse(await B.ev(`JSON.stringify({hp:G.pl.hp,hpTxt:G.hud.e.hp.children[0].textContent,taken:G.taken,hurtT:+G.hud.hurtT.toFixed(2),hits:window.__hits.length})`));
    check('body hit: hit marker shown only after the server SHOT frame', s1.hits.length === 1 && s1.hits[0] === 0 && s1.hm[0] === '' && dot1 > 0.9999, `dot=${dot1} hits=${JSON.stringify(s1.hits)}`);
    check('body hit: server dealt 36 (Bravo hp 100 -> 64, HUD 64, G.taken 36)', b1.hp === 64 && b1.hpTxt === '64' && b1.taken === 36 && b1.hits === 0, JSON.stringify(b1));
    check('body hit: magazine 14 -> 13 on the HUD (miss + hit = two rounds)', s1.m === 13 && s1.gun === '1375' && s1.tx === 2, `m=${s1.m} gun=${s1.gun}`);

    // ---------- rapid triple fire: the server accepts one round, rejects two, resyncs ammo ----------
    await aimAt(A, chest);
    await A.ev(`G.arms.fire(); G.arms.fire(); G.arms.fire(); true`);
    await A.until(`window.__rej.includes('rate')`, 2000, 35);
    await sleep(350);
    const s2 = JSON.parse(await A.ev(`JSON.stringify({hits:window.__hits.slice(),m:G.arms.am.pistol.m,gun:G.hud.e.gun.querySelector('.m').textContent,rej:window.__rej.slice(),tx:window.__tx.fire})`));
    const b2 = JSON.parse(await B.ev(`JSON.stringify({hp:G.pl.hp,hpTxt:G.hud.e.hp.children[0].textContent})`));
    check('rapid triple fire: server accepted 1 round, rejected the rest as rate', s2.tx === 5 && s2.rej.filter(x => x === 'rate').length >= 1 && s2.hits.length === 2, `tx=${s2.tx} rej=${JSON.stringify(s2.rej)} hits=${JSON.stringify(s2.hits)}`);
    check('rapid triple fire: ammo resynced from the server (13 -> 12, not 11)', s2.m === 12 && s2.gun === '1275', `m=${s2.m} gun=${s2.gun}`);
    check('rapid triple fire: only one extra hit landed (Bravo 64 -> 28)', b2.hp === 28 && b2.hpTxt === '28', JSON.stringify(b2));
    check('rejected shots do not produce remote flashes', await B.ev(`__flashes.length === 3`));

    // ---------- headshot kill (28 - 54 -> 0) ----------
    await sleep(1300);   // let heat / recoil fully decay so the cone fits inside the head sphere
    const dot4 = await fireAt(A, head);
    await A.until(`window.__hits.length >= 3`, 2000, 35);
    await B.until(`G.mp.dead === true && G.hud.e.obj.children[1].textContent.includes('you 0 / 1')`, 1500, 30).catch(() => {});
    await sleep(200);
    const s4 = JSON.parse(await A.ev(`JSON.stringify({hits:window.__hits.slice(),hm:window.__hm.slice(),feed:G.hud.e.feed.children[0]?G.hud.e.feed.children[0].textContent:'',nfeed:G.hud.e.feed.children.length,m:G.arms.am.pistol.m,rej:window.__rej.slice(),state:G.state,playing:G.mp.playing})`));
    const b4 = JSON.parse(await B.ev(`JSON.stringify({dead:G.mp.dead,pdead:G.pl.dead,hp:G.pl.hp,hpTxt:G.hud.e.hp.children[0].textContent,feed:G.hud.e.feed.children[0]?G.hud.e.feed.children[0].textContent:'',say:[G.hud.e.say.children[0].textContent,G.hud.e.say.children[1].textContent],os:G.hud.e.obj.children[1].textContent,state:G.state,hits:window.__hits.length,loot:G.loot?.loot?.size})`));
    check('headshot kill: kill hit marker (class k) after the confirmed SHOT frame', dot4 > 0.9999 && s4.hits.length === 3 && s4.hits[2] === 2 && s4.hm[2] === 'k' && s4.rej.length === 1, `dot=${dot4} hits=${JSON.stringify(s4.hits)} hm=${JSON.stringify(s4.hm)} rej=${JSON.stringify(s4.rej)}`);
    check('kill feed on killer: "You SIG Sauer P226 [headshot] Bravo"', /^You SIG Sauer P226 \u2316 Bravo$/.test(s4.feed) && s4.nfeed >= 1, s4.feed);
    check('kill feed on victim: "Alpha SIG Sauer P226 [headshot] You"', /^Alpha SIG Sauer P226 \u2316 You$/.test(b4.feed), b4.feed);
    check('kill drop: the victim\'s pistol appears as world loot for both clients', b4.loot === 1 && await A.ev(`G.loot?.loot?.size === 1`), 'B loot=' + b4.loot);
    check('death UI: Bravo dead, hp 0, "You were taken out / by Alpha . headshot"', b4.dead && b4.pdead && b4.hp === 0 && b4.hpTxt === '0' && b4.say[0] === 'You were taken out' && /^by Alpha . headshot$/.test(b4.say[1]) && b4.hits === 0, JSON.stringify(b4.say) + ' hp=' + b4.hpTxt);
    check('death UI: respawn countdown + 0/1 on the objective line, match still running', /respawning in \d\.\d s/.test(b4.os) && /you 0 \/ 1/.test(b4.os) && b4.state === 'play' && s4.state === 'play', b4.os);
    const tDead = Date.now();
    await A.until(`G.hud.e.obj.children[1].textContent.includes('you 1 / 0')`, 4000, 100);
    const sa = await A.ev(`G.hud.e.obj.children[1].textContent`);
    check('killer scoreboard: objective line shows you 1 / 0', /you 1 \/ 0/.test(sa) && s4.playing, sa);
    await A.shot('combat-2-alpha-killed-bravo.png');

    // ---------- dead client: no FIRE frame leaves the browser ----------
    const deadTx = JSON.parse(await B.ev(`(()=>{G.arms.fire();return JSON.stringify({tx:window.__tx.fire,dead:G.mp.dead});})()`));
    check('dead client sends no FIRE frame even if fire() is called directly', deadTx.dead === true && deadTx.tx === 0, JSON.stringify(deadTx));

    // ---------- respawn after ~3 s: full health, full ammo, valid spawn, protection ----------
    await B.until(`G.mp.dead === false && G.pl.hp === 100`, 7000, 40);
    const dtResp = Date.now() - tDead;
    await sleep(150);
    const br = JSON.parse(await B.ev(`JSON.stringify({hp:G.pl.hp,hpTxt:G.hud.e.hp.children[0].textContent,gun:G.hud.e.gun.querySelector('.m').textContent,am:G.arms.am.pistol,own:[...G.arms.own],dead:G.mp.dead,pdead:G.pl.dead,x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z,say:[G.hud.e.say.children[0].textContent,G.hud.e.say.children[1].textContent],os:G.hud.e.obj.children[1].textContent,hits:window.__hits.length,rej:window.__rej.slice()})`));
    const atSpawn = FFA.spawns.some(s => Math.hypot(s.x - br.x, s.z - br.z) < 0.3);
    check('respawn after ~3 s: alive, hp 100, pistol-only 15/75, placed at a spawn point', dtResp > 2300 && dtResp < 4500 && br.hp === 100 && br.hpTxt === '100' && br.gun === '1575' && br.am.m === 15 && br.am.r === 75 && br.own.length === 1 && br.own[0] === 'pistol' && atSpawn && !br.dead && !br.pdead && br.say[0] === 'Respawned' && br.hits === 0, `dt=${dtResp}ms hp=${br.hpTxt} gun=${br.gun} own=${JSON.stringify(br.own)} say=${JSON.stringify(br.say)} atSpawn=${atSpawn}`);

    // inside the 2 s protection window: fire is refused with 'protect' and ammo is resynced
    const nrej = br.rej.length;
    await B.ev(`G.arms.fire(); true`);
    await B.until(`window.__rej.slice(${nrej}).includes('protect')`, 1500, 30);
    await sleep(150);
    const bp = JSON.parse(await B.ev(`JSON.stringify({rej:window.__rej.slice(${nrej}),am:G.arms.am.pistol,gun:G.hud.e.gun.querySelector('.m').textContent,say:[G.hud.e.say.children[0].textContent,G.hud.e.say.children[1].textContent],hits:window.__hits.length})`));
    check('spawn protection: protected shooter refused (protect), ammo resynced to 15/75', bp.rej.includes('protect') && bp.am.m === 15 && bp.am.r === 75 && bp.gun === '1575' && bp.say[0] === 'Spawn protection' && bp.hits === 0, JSON.stringify(bp));

    // ---------- reverse kill: once protection drops, Bravo flies back to the spot and kills Alpha ----------
    await sleep(2500);   // spawn protection (2 s from respawn) expires
    const back = await flyTo(B, { x: T.x, y: floorB, z: T.z }, flightPath);
    await sleep(900);    // settle on the ground so the server's position history follows
    const bBack = JSON.parse(await B.ev(`JSON.stringify({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z,on:G.pl.on,hp:G.pl.hp,dead:G.mp.dead})`));
    check('Bravo flew back to the spot 3 m ahead of Alpha after respawning', back && Math.hypot(bBack.x - T.x, bBack.z - T.z) < 0.2 && Math.abs(bBack.y - floorB) < 0.25 && bBack.on && !bBack.dead, `pos=(${bBack.x.toFixed(2)},${bBack.y.toFixed(2)},${bBack.z.toFixed(2)}) floor=${floorB.toFixed(2)} on=${bBack.on}`);
    await A.ev(`G.arms.reload()`);
    await B.until(`[...G.mp.remotes.avatars.values()][0].reload > .8`, 3000);
    check('Bravo sees Alpha reload', true);
    await B.until(`[...G.mp.remotes.avatars.values()][0].reload < .1`, 4000);
    const aNow = JSON.parse(await A.ev(`JSON.stringify({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z,eye:G.pl.eye,hp:G.pl.hp,taken:G.taken,dead:G.mp.dead})`));
    const aChest = { x: aNow.x, y: aNow.y + 0.62, z: aNow.z };
    const aHead = { x: aNow.x, y: aNow.y + aNow.eye, z: aNow.z };
    const hpAfter = [];
    await aimAt(A, { x:bBack.x, y:bBack.y + .87, z:bBack.z });
    await A.ev(`window.__captureAt = .035`);
    for (let i = 0; i < 2; i++) {
      if (i) await sleep(380);
      await fireAt(B, aChest);
      if (!i) {
        await A.until(`G.hold`, 3000, 30);
        try { await A.shot('combat-alpha-incoming.png'); } finally { await A.ev(`G.hold = false`); }
      }
      await B.until(`window.__hits.length >= ${i + 1}`, 2000, 35);
      await sleep(180);
      hpAfter.push(JSON.parse(await A.ev(`JSON.stringify({hp:G.pl.hp,txt:G.hud.e.hp.children[0].textContent,taken:G.taken})`)));
    }
    check('Bravo damages Alpha: server hp 64 -> 28 and Alpha HUD follows', [64,28].every((hp,i) => hpAfter[i].hp === hp && hpAfter[i].txt === String(hp)) && hpAfter[1].taken === 72, hpAfter.map(h => h.hp + '/' + h.txt + '/t' + h.taken).join(' '));
    check('Alpha sees two incoming rounds from Bravo', await A.ev(`__flashes.length === 2 && __paths.length === 2 && __paths.every(p=>p.to < .8)`));
    await sleep(1300);
    await fireAt(B, aHead);
    await B.until(`window.__hits.length >= 3`, 2000, 35);
    await A.until(`G.mp.dead === true`, 2000, 40);
    await sleep(200);
    const aDead = JSON.parse(await A.ev(`JSON.stringify({dead:G.mp.dead,hp:G.pl.hp,hpTxt:G.hud.e.hp.children[0].textContent,feed:G.hud.e.feed.children[0]?G.hud.e.feed.children[0].textContent:'',say:[G.hud.e.say.children[0].textContent,G.hud.e.say.children[1].textContent],os:G.hud.e.obj.children[1].textContent,state:G.state,hits:window.__hm.slice()})`));
    const bKill = JSON.parse(await B.ev(`JSON.stringify({hits:window.__hits.slice(),hm:window.__hm.slice(),feed:G.hud.e.feed.children[0]?G.hud.e.feed.children[0].textContent:''})`));
    check('reverse kill: Bravo headshots Alpha, kill marker + feed on both screens', bKill.hits.length === 3 && bKill.hits[2] === 2 && bKill.hm[2] === 'k' && /^You SIG Sauer P226 \u2316 Alpha$/.test(bKill.feed) && /^Bravo SIG Sauer P226 \u2316 You$/.test(aDead.feed), `B feed="${bKill.feed}" A feed="${aDead.feed}"`);
    check('Alpha death UI: dead, hp 0, taken out by Bravo, respawn countdown, match not ended', aDead.dead && aDead.hp === 0 && aDead.hpTxt === '0' && aDead.say[0] === 'You were taken out' && /^by Bravo . headshot$/.test(aDead.say[1]) && /respawning in \d\.\d s/.test(aDead.os) && aDead.state === 'play', JSON.stringify(aDead.say) + ' | ' + aDead.os);
    await A.shot('combat-3-alpha-dead.png');
    await A.until(`G.mp.dead === false && G.pl.hp === 100`, 7000, 40);
    await sleep(200);
    const ar = JSON.parse(await A.ev(`JSON.stringify({hp:G.pl.hp,hpTxt:G.hud.e.hp.children[0].textContent,gun:G.hud.e.gun.querySelector('.m').textContent,am:G.arms.am.pistol,own:[...G.arms.own],dead:G.mp.dead,say:G.hud.e.say.children[0].textContent,x:G.pl.p.x,z:G.pl.p.z})`));
    check('Alpha respawns with full health and pistol-only ammo at a spawn point', ar.hp === 100 && ar.hpTxt === '100' && ar.gun === '1575' && ar.am.m === 15 && ar.am.r === 75 && ar.own.length === 1 && ar.own[0] === 'pistol' && !ar.dead && ar.say === 'Respawned' && FFA.spawns.some(s => Math.hypot(s.x - ar.x, s.z - ar.z) < 0.3), JSON.stringify(ar));

    // ---------- leaving resets both sessions ----------
    await A.ev(`G.toMenu()`); await B.ev(`G.toMenu()`);
    await Promise.all([A.until(`G.state === 'menu' && G.mp.room === null && G.mp.net === null`, 8000), B.until(`G.state === 'menu' && G.mp.room === null && G.mp.net === null`, 8000)]);
    const h1 = await health();
    const clean1 = h1.rooms === health0.rooms && h1.players === health0.players && h1.connections === health0.connections;
    check('both browsers left: sessions reset, counts back to baseline', clean1, `rooms=${h1.rooms} players=${h1.players} connections=${h1.connections}`);
    if (!clean1) throw new Error('phase 1 failed to return the server to its initial counts');

    // ================= Phase 2: browser wins a 10-player match to 30 kills =================
    console.log('\n-- phase 2: Bravo browser + 9 raw-WS victims to the 30-kill limit --');
    await B.ev(`document.getElementById('mpopen').click()`);
    await B.until(`G.mp.net && G.mp.net.open`, 12000);
    await B.ev(`G.mp.e.name.value = 'Bravo'; G.mp.create()`);
    const code2 = await B.until(`G.mp.room ? G.mp.room.code : null`, 8000);
    const bots = Array.from({ length: 9 }, (_, i) => new Bot('Bot' + i));
    const victims = bots.map(b => new Victim(b));
    await Promise.all(bots.map(b => b.connect()));
    for (const b of bots) b.send({ t: MSG.JOIN, code: code2, name: b.name });
    await B.until(`G.mp.room && G.mp.room.players.length === 10`, 10000);
    await untilNode(() => bots.every(b => b.room && b.room.players.length === 10), 8000, 'all bots in room');
    for (const b of bots) b.send({ t: MSG.READY, ready: true });
    await B.until(`G.mp.room && G.mp.room.canStart === true`, 8000);
    await B.ev(`document.getElementById('mp-start').click()`);
    await B.until(`G.state === 'play' && G.mode && G.mode.id === 'ffa' && G.mp.playing`, 25000);
    await untilNode(() => victims.every(v => v.pos), 10000, 'bots received START');
    await sleep(700);   // Bravo settles on the floor at its spawn
    const bStart = JSON.parse(await B.ev(`JSON.stringify({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z,eye:G.pl.eye,on:G.pl.on})`));
    const lane = findLane(bStart.x, bStart.y, bStart.z, bStart.eye);
    if (!lane) throw new Error('no open lane from the browser spawn');
    victims.forEach((v, i) => { v.slot = lane.slots[i]; });
    console.log(`  lane dir=(${lane.dx.toFixed(2)},${lane.dz.toFixed(2)}) slots y=${lane.slots.map(s => s.y.toFixed(2)).join(',')}`);

    const pick = now => {
      let best = null, bd = 1e9;
      for (const v of victims) {
        if (!v.ready(now)) continue;
        const d = Math.hypot(v.slot.x - bStart.x, v.slot.z - bStart.z);
        if (d < bd) { bd = d; best = v; }
      }
      return best;
    };
    const t0 = Date.now(); let fired = 0, skipped = 0, aimBad = 0, lastFireAt = 0, endSeen = false, lastLog = 0, restocks = 0;
    while (Date.now() - t0 < 240000) {
      const me = JSON.parse(await B.ev(`JSON.stringify({m:G.arms.am.pistol.m,r:G.arms.am.pistol.r,st:G.arms.st,dead:G.mp.dead,state:G.state,cur:G.arms.cur,k:(G.mp.scores.find(s=>s.id===G.mp.id)||{k:0}).k})`));
      if (me.state === 'end') { endSeen = true; break; }
      if (me.k >= FFA.killLimit) { await sleep(40); continue; }   // end frame is on its way
      if (me.dead) { await sleep(80); continue; }
      if (me.cur !== 'pistol') { await B.ev(`G.arms.pick('pistol', true)`); await sleep(120); continue; }
      // Low on pistol rounds: collect one of the dropped pistols (duplicate pickup restocks it)
      // the way a player would — fly to the drop, hold KeyE, then return to the firing spot.
      if (me.m + me.r <= 24 && me.st !== 'reload') {
        const loot = JSON.parse(await B.ev(`JSON.stringify([...G.loot.loot.values()].map(l=>({id:l.id,w:l.w,x:l.x,y:l.y,z:l.z})))`));
        const pool = loot.filter(l => l.w === 3);
        if (pool.length) {
          const l = pool.reduce((a, b) => (Math.hypot(a.x - bStart.x, a.z - bStart.z) <= Math.hypot(b.x - bStart.x, b.z - bStart.z) ? a : b));
          const dx = bStart.x - l.x, dz = bStart.z - l.z, dl = Math.hypot(dx, dz) || 1;
          let spot = null;
          for (const off of [1.1, 1.4, 1.8, 0.8, 2.0]) {
            const q = Math.min(off, dl), sx = l.x + dx / dl * q, sz = l.z + dz / dl * q;
            const fy = solid.floor(sx, l.y + 3, sz, 10).y;
            if (Number.isFinite(fy) && Math.abs(fy - l.y) < 1.5 && !positionBlocked(solid, { x: sx, y: fy, z: sz, flags: F.ON })) { spot = { x: sx, y: fy, z: sz }; break; }
          }
          if (spot) {
            const okFly = await flyTo(B, spot, flightPath);
            await sleep(260);
            const pre = JSON.parse(await B.ev(`JSON.stringify({state:G.state,dead:G.mp.dead,offer:!!G.mp.offer,offerOpen:G.offerOpen,near:G.loot.near,use:G.use,own:[...G.arms.own],p:{x:+G.pl.p.x.toFixed(2),y:+G.pl.p.y.toFixed(2),z:+G.pl.p.z.toFixed(2)},k:[...G.I.k]})`));
            await B.ev(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyE'}))`);
            const offered = await B.until(`G.offerOpen && !document.getElementById('offer').hidden && !!document.getElementById('of-take')`, 2000, 30).then(() => true).catch(() => false);
            const post = JSON.parse(await B.ev(`JSON.stringify({state:G.state,dead:G.mp.dead,offer:!!G.mp.offer,offerOpen:G.offerOpen,offerId:G.mp.offer&&G.mp.offer.id,w:G.mp.offer&&G.mp.offer.w,near:G.loot.near,use:G.use,used:G.loot.used,elHidden:document.getElementById('offer').hidden,acts:document.getElementById('of-acts').textContent.slice(0,80)})`));
            if (offered) await B.ev(`document.getElementById('of-take').click()`);
            const got = offered && await B.until(`G.arms.am.pistol.m >= 15 && G.arms.am.pistol.r > 26`, 3000, 30).then(() => true).catch(() => false);
            if (!(okFly && got)) console.log('  restock debug fly=' + okFly + ' spot=' + JSON.stringify(spot) + ' l=' + JSON.stringify(l) + '\n    pre=' + JSON.stringify(pre) + '\n    post=' + JSON.stringify(post));
            await sleep(100);
            await B.ev(`window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyE'}))`);
            await sleep(200);
            if (got) restocks++;
            const backOk = await flyTo(B, { x: bStart.x, y: bStart.y, z: bStart.z }, flightPath);
            await sleep(400);
            console.log(`  restock #${restocks}: ${okFly && got && backOk ? 'picked up a dropped pistol' : 'failed'} (loot left ${await B.ev(`G.loot.loot.size`)})`);
            continue;
          }
        }
      }
      if (me.m <= 0 || me.st === 'reload') { await sleep(50); continue; }
      const now = Date.now();
      if (now - lastFireAt < 170) { await sleep(170 - (now - lastFireAt)); continue; }
      const v = pick(now);
      if (!v) { await sleep(35); continue; }
      const dot = await aimAt(B, { x: v.slot.x, y: v.slot.y + 0.62, z: v.slot.z });
      if (!(dot > 0.9999)) { aimBad++; await sleep(20); continue; }
      const res = await B.ev(`(()=>{const a=G.arms.am.pistol;if(a.m<=0||G.arms.st==='reload')return 'skip';G.arms.fire();return 'fired';})()`);
      if (res === 'fired') { fired++; lastFireAt = Date.now(); } else skipped++;
      if (Date.now() - lastLog > 10000) { lastLog = Date.now(); console.log(`  ... ${((Date.now() - t0) / 1000).toFixed(0)}s fired=${fired} kills=${me.k} mag=${me.m}/${me.r} ready=${victims.filter(v=>v.ready(now)).length}`); }
    }
    const dur2 = ((Date.now() - t0) / 1000).toFixed(1);
    check('browser fired every winning shot and the server ended the match at 30 kills', endSeen && fired >= FFA.killLimit * 3, `fired=${fired} skipped=${skipped} aimBad=${aimBad} in ${dur2}s`);

    await B.until(`G.state === 'end' && !document.getElementById('end').hidden`, 8000);
    await sleep(350);
    const end = JSON.parse(await B.ev(`JSON.stringify({title:document.getElementById('etitle').textContent,text:document.getElementById('etext').textContent,rows:[...document.querySelectorAll('#stats tr')].map(r=>r.textContent),retry:document.getElementById('retry').textContent,retryG:G.retry,hudHidden:G.hud.e.hud.hidden,endHidden:document.getElementById('end').hidden,sc:G.mp.scores.slice(),ms:G.mp.ms,loot:G.loot?.loot?.size})`));
    const rows = end.sc;
    check('match end: every victim dropped a pistol, world drops minus collected restocks synced to the browser', end.loot === FFA.killLimit - restocks && restocks >= 1, `loot=${end.loot} restocks=${restocks}`);
    check('victory board: "Victory / You topped the free-for-all." with Back to lobby button', end.title === 'Victory' && end.text === 'You topped the free-for-all.' && end.retry === 'Back to lobby' && end.retryG === -1 && !end.endHidden && end.hudHidden && end.ms === 0, `${end.title} | ${end.text} | ${end.retry}`);
    const sorted = rows.length === 10 && rows.every((r, i) => i === 0 || rows[i - 1].k > r.k || (rows[i - 1].k === r.k && rows[i - 1].d <= r.d));
    const totalK = rows.reduce((s, r) => s + r.k, 0), totalD = rows.reduce((s, r) => s + r.d, 0);
    check('victory board: 10-row final standings, Bravo first with 30 kills / 0 deaths', sorted && rows[0].n === 'Bravo' && rows[0].k === 30 && rows[0].d === 0 && totalK === 30 && totalD === 30 && end.rows.length === 10 && end.rows[0].includes('Bravo') && end.rows[0].includes('30 kills') && end.rows[0].includes('0 deaths'), rows.map(r => `${r.n}:${r.k}/${r.d}`).join(' '));
    await B.shot('combat-4-victory-board.png');

    // Back to lobby: returns to the menu with the lobby sheet open on the same room
    await B.ev(`document.getElementById('retry').click()`);
    await B.until(`G.state === 'menu' && G.mp.room && G.mp.room.state === 'lobby' && !document.getElementById('mp').hidden`, 9000);
    await sleep(200);
    const lob = JSON.parse(await B.ev(`JSON.stringify({state:G.state,room:G.mp.room?G.mp.room.state:null,code:G.mp.room?G.mp.room.code:null,n:G.mp.room?G.mp.room.players.length:0,sheet:!document.getElementById('mp').hidden,startHidden:document.getElementById('mp-start').hidden,startDisabled:document.getElementById('mp-start').disabled,playing:G.mp.playing,statHidden:document.getElementById('mpstat').hidden,list:document.getElementById('mp-list').children.length,ready:document.getElementById('mp-ready').textContent})`));
    check('Back to lobby: end board closes, lobby sheet shows the same room (10 players, all un-ready, Start disabled)', lob.state === 'menu' && lob.room === 'lobby' && lob.code === code2 && lob.n === 10 && lob.sheet && lob.list === 10 && lob.playing === false && lob.statHidden && !lob.startHidden && lob.startDisabled === true, JSON.stringify(lob));
    await B.shot('combat-5-back-in-lobby.png');

    // Bravo leaves for good; the bots disconnect too
    await B.ev(`G.toMenu()`);
    await B.until(`G.state === 'menu' && G.mp.room === null && G.mp.net === null`, 9000);
    for (const b of bots) { try { b.stop?.(); } catch (e) { } }
    for (const v of victims) v.stop();
    for (const b of bots) b.close();
    await sleep(800);
    const h2 = await health();
    const clean2 = h2.rooms === health0.rooms && h2.players === health0.players && h2.connections === health0.connections;
    check('after the match counts return to baseline', clean2, `rooms=${h2.rooms} players=${h2.players} connections=${h2.connections}`);
    if (!clean2) throw new Error('phase 2 failed to return the server to its initial counts');

    // ================= Phase 3: single-player still works after multiplayer =================
    console.log('\n-- phase 3: single-player regression in the same browser --');
    await A.ev(`G.I.mx = 0.5; G.start('walk')`);
    await A.until(`G.state === 'play' && G.mode && G.mode.id === 'walk'`, 25000);
    await sleep(1500);
    const sp0 = JSON.parse(await A.ev(`JSON.stringify({state:G.state,mode:G.mode.id,room:G.mp.room,playing:G.mp.playing,hpHidden:G.hud.e.hp.hidden,hp:G.pl.hp,x:G.pl.p.x,z:G.pl.p.z,shots:G.arms.shots,m:G.arms.am.carbine.m,err:window.err||null})`));
    await A.ev(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}))`);
    await sleep(2600);
    await A.ev(`window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW'}))`);
    await sleep(300);
    const sp1 = JSON.parse(await A.ev(`JSON.stringify({x:G.pl.p.x,z:G.pl.p.z,state:G.state,mode:G.mode.id})`));
    const walked = Math.hypot(sp1.x - sp0.x, sp1.z - sp0.z);
    check('single-player walk mode loads after multiplayer (walk HUD, no room, no errors)', sp0.state === 'play' && sp0.mode === 'walk' && sp0.room === null && sp0.playing === false && sp0.hpHidden === true && sp0.hp === 100 && sp0.err === null, JSON.stringify(sp0));
    check('single-player walk: W moves the player', walked > 1.5 && sp1.state === 'play' && sp1.mode === 'walk', `moved=${walked.toFixed(1)}m`);
    const spFire = JSON.parse(await A.ev(`(()=>{const s0=G.arms.shots,m0=G.arms.am.carbine.m;G.arms.fire();return JSON.stringify({shots:G.arms.shots-s0,dm:m0-G.arms.am.carbine.m,st:G.arms.st,err:window.err||null});})()`));
    await sleep(200);
    const spFire2 = JSON.parse(await A.ev(`JSON.stringify({st:G.arms.st,state:G.state,err:window.err||null})`));
    check('single-player fire still works locally (Arsenal.fire untouched, no server involved)', spFire.shots === 1 && spFire.dm === 1 && spFire2.err === null && spFire2.state === 'play', JSON.stringify(spFire));
    await A.shot('combat-6-singleplayer-walk.png');
    for (const [slot, key, name] of [[1, 'carbine', 'M4A1'], [2, 'shotgun', 'Remington 870'], [3, 'sniper', 'AWM'], [4, 'pistol', 'SIG Sauer P226']]) {
      await A.ev(`for (const type of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(type, {code:'Digit${slot}'}))`);
      // Slot 1 is already equipped. Let the game consume its tap before sending slot 2.
      await A.until(`!G.I.tap.has('Digit${slot}') && G.arms.cur === '${key}' && G.arms.st === 'idle'`, 5000);
      const label = await A.ev(`document.querySelector('#gun .w').firstChild.textContent`);
      check(`weapon slot ${slot} shows ${name} on the HUD`, label === name, label);
    }
  } finally {
    cleanup();
  }
  const fails = results.filter(r => !r.ok);
  console.log(`\n${results.length - fails.length}/${results.length} checks passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('FATAL', e && e.stack || e); cleanup(); process.exit(1); });
