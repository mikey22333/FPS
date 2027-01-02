// Stage 3 two-client validation: two isolated headless Chrome instances join one room,
// start an FFA match, sync movement/look/crouch/jump/weapon-switch under simulated latency,
// and clean up on disconnect. Prints a PASS/FAIL line per check and exits non-zero on any failure.
//   node tools/mp-e2e.cjs [port|https://host]   (default 8090)
// Screenshots land in <tmp>/mp-shots. Chrome is expected at the default Windows path.
const fs = require('fs');
const path = require('path');
const os = require('os');
const { spawn, execSync } = require('child_process');

const endpoint = process.argv[2] || '8090';
const root = /^\d+$/.test(endpoint) ? `http://localhost:${endpoint}` : new URL(endpoint).origin;
const chrome = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const SHOT = path.join(os.tmpdir(), 'mp-shots');
fs.mkdirSync(SHOT, { recursive: true });
const sleep = ms => new Promise(r => setTimeout(r, ms));

const results = [];
const KILLS = [];
const check = (name, ok, extra) => { results.push({ name, ok, extra }); console.log((ok ? 'PASS ' : 'FAIL ') + name + (extra !== undefined ? '  [' + extra + ']' : '')); };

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
  const ask = (method, params = {}) => new Promise((res, rej) => {
    const id = ++n; pending.set(id, res);
    ws.send(JSON.stringify({ id, method, params }));
    setTimeout(() => { if (pending.delete(id)) rej(new Error('timeout ' + method)); }, 70000);
  });
  const ev = async expr => {
    const r = await ask('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    const res = r.result || {};
    if (res.exceptionDetails) throw new Error((res.exceptionDetails.exception?.description || res.exceptionDetails.text || 'eval error') + ' :: ' + expr.slice(0, 120));
    return res.result?.value;
  };
  const until = async (expr, ms = 20000, every = 250) => {
    const t0 = Date.now(); let lastErr = null, n = 0;
    for (;;) {
      let v = null; try { v = await ev(expr); } catch (e) { lastErr = e.message; }
      if (v) return v;
      if (Date.now() - t0 > ms) throw new Error('timeout waiting: ' + expr.slice(0, 140) + (lastErr ? ' | last error: ' + lastErr : ''));
      if (++n % 20 === 0) console.log('  waiting (' + Math.round((Date.now() - t0) / 1000) + 's): ' + expr.slice(0, 80));
      await sleep(every);
    }
  };
  const shot = async name => { const s = await ask('Page.captureScreenshot', { format: 'png' }); const f = path.join(SHOT, name); fs.writeFileSync(f, Buffer.from(s.result.data, 'base64')); console.log('  shot', f); };
  return { ask, ev, until, shot, kill, ws };
}

(async () => {
  const health = await (await fetch(root + '/health')).json();
  check('server /health up', health.ok, JSON.stringify(health));

  const A = await launch(9333), B = await launch(9334);
  try {
    // ---------- boot ----------
    await A.until('window.ready === true', 60000); await B.until('window.ready === true', 60000);
    await sleep(4500); // character/weapon GLBs
    check('both clients booted', true);
    // headless has no mousemove, so I.mx stays 0 and the free-look edge correction would spin
    // the yaw; park the virtual cursor mid-screen like a real session would.
    await A.ev(`G.I.mx = 0.5`); await B.ev(`G.I.mx = 0.5`);

    // Unlock audio with a real key on A. B goes straight to the lobby.
    for (const type of ['keyDown', 'keyUp']) await A.ask('Input.dispatchKeyEvent', { type, key: 'ArrowDown', code: 'ArrowDown', windowsVirtualKeyCode: 40 });
    const theme = `G.audio.ctx?.state === 'running' && G.audio.menuSources?.length === 2 && G.audio.mus.gain.value > 0`;
    const quiet = `!G.audio.menuSources && G.audio.mus.gain.value === 0`;
    check('Relay Six plays on the main menu', await A.until(`${theme} && G.audio.ctx.currentTime > G.audio.menuStart`));
    check('opening Campaign stops both music layers immediately', await A.ev(`document.querySelector('#main [data-open=campaign]').click(); ${quiet}`));
    check('returning to the menu resumes the theme', await A.ev(`document.querySelector('#campaign [data-close]').click(); ${theme} && G.audio.menuOffset > 0`));

    // ---------- lobby: A creates, B joins ----------
    await A.ev(`document.getElementById('mpopen').click()`);
    check('lobby stops music', await A.ev(quiet));
    await A.until(`G.mp.net && G.mp.net.open`, 12000);
    await A.ev(`G.mp.create()`);
    const code = await A.until(`G.mp.room ? G.mp.room.code : null`, 8000);
    check('A created room', /^[A-Z0-9]{4}$/.test(code || ''), code);
    await A.shot('1-a-lobby.png');

    await B.ev(`document.getElementById('mpopen').click()`);
    await B.until(`G.mp.net && G.mp.net.open`, 12000);
    await B.ev(`G.mp.e.code.value = ${JSON.stringify(code)}; G.mp.join()`);
    const bRoom = await B.until(`G.mp.room ? G.mp.room.players.length : 0`, 8000);
    check('B joined room', bRoom === 2, 'players=' + bRoom);
    const aRoom = await A.until(`G.mp.room ? G.mp.room.players.length : 0`, 8000);
    check('A sees 2 players', aRoom === 2, 'players=' + aRoom);

    // ---------- ready + start ----------
    await B.ev(`G.mp.toggleReady()`);
    await A.until(`G.mp.room && G.mp.room.canStart === true`, 8000);
    check('host can start once B is ready', true);
    await A.ev(`document.getElementById('mp-start').click()`);
    const started = async C => C.until(`G.state === 'play' && G.mode && G.mode.id === 'ffa'`, 25000);
    const [sa, sb] = await Promise.all([started(A), started(B)]);
    check('both clients in FFA match', sa && sb);
    check('FFA stays music-free on both clients', await A.ev(quiet) && await B.ev(`${quiet} && !G.audio.score && !G.audio.loadingScore`));

    // ---------- spawns + avatars ----------
    await sleep(1500);
    const posA = JSON.parse(await A.ev(`JSON.stringify({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z})`));
    const posB = JSON.parse(await B.ev(`JSON.stringify({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z})`));
    const d = Math.hypot(posA.x - posB.x, posA.z - posB.z);
    check('distinct spawns', d > 3, 'distance=' + d.toFixed(1) + 'm');
    const avA = await A.ev(`G.mp.remotes.avatars.size`), avB = await B.ev(`G.mp.remotes.avatars.size`);
    check('each client has the other avatar', avA === 1 && avB === 1, `A:${avA} B:${avB}`);
    const visB = await B.until(`[...G.mp.remotes.avatars.values()][0].root.visible === true`, 8000);
    check('remote avatar visible on B', visB);
    const hudStat = await B.ev(`!document.getElementById('mpstat').hidden && document.getElementById('mpstat').textContent`);
    check('HUD room/ping readout', !!hudStat, hudStat);
    await A.shot('2-a-ingame.png'); await B.shot('3-b-ingame.png');

    // ---------- fly B to a point 2.5 m ahead of A so the avatar shots are close-range ----------
    // and A's forward walk meets B. Climb out of any spawn overhang, cross above the campus,
    // then descend onto the floor (server-valid steps; velocity zeroed).
    const solid = await (await import('../server/world.js')).loadWorld();
    const { flightPath } = await import('./flypath.mjs');
    const { FFA: FFA_CFG } = await import('../shared/config.js');
    const { positionBlocked } = await import('../server/validate.js');
    const { F } = await import('../shared/protocol.js');
    const clearColumn = (x, z, y0) => { for (let y = y0; y <= 36.5; y += .25) if (positionBlocked(solid, { x, y, z, flags: F.ON })) return false; return true; };
    // Random spawns: face A along an open 2.5 m lane so the walk-to-contact checks never start at a wall.
    const openLane = (x, y, z, yaw0) => {
      for (let k = 0; k < 72; k++) {
        const d = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 36), yaw = yaw0 + d;
        const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
        let ok = true;
        for (let dist = .25; dist <= 2.75 && ok; dist += .25) {
          const px = x + fx * dist, pz = z + fz * dist, fy = solid.floor(px, y + 1.5, pz, 6).y;
          if (!Number.isFinite(fy) || Math.abs(fy - y) > 0.9 || positionBlocked(solid, { x: px, y: fy, z: pz, flags: F.ON })) ok = false;
        }
        if (!ok) continue;
        const tx = x + fx * 2.5, tz = z + fz * 2.5, ty = solid.floor(tx, y + 1.5, tz, 6).y;
        if (Number.isFinite(ty) && Math.abs(ty - y) <= 0.9 && !positionBlocked(solid, { x: tx, y: ty, z: tz, flags: F.ON }) && clearColumn(tx, tz, ty)) return { yaw, target: { x: tx, y: ty, z: tz } };
      }
      return null;
    };
    const flyBrowser = async (C, target) => {
      const start = JSON.parse(await C.ev(`JSON.stringify({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z})`));
      await C.ev(`window.__path = ${JSON.stringify(flightPath(start, target))}`);
      let arrived = false;
      for (let i = 0; i < 900 && !arrived; i++) {
        arrived = await C.ev(`(()=>{const path=window.__path,p=G.pl.p;
          if(!path.length)return true;
          let left=1.3;
          while(path.length&&left>1e-9){const t=path[0],dx=t.x-p.x,dy=t.y-p.y,dz=t.z-p.z,d=Math.hypot(dx,dy,dz);
            if(d<=left+1e-9){p.x=t.x;p.y=t.y;p.z=t.z;left-=d;path.shift();}
            else {const s=left/d;p.x+=dx*s;p.y+=dy*s;p.z+=dz*s;left=0;}}
          G.pl.v.x=0;G.pl.v.y=0;G.pl.v.z=0;return path.length===0;})()`);
        if (!arrived) await sleep(65);
      }
      return arrived;
    };
    const apos = JSON.parse(await A.ev(`JSON.stringify({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z,yaw:G.pl.yaw})`));
    const lane = openLane(apos.x, apos.y, apos.z, apos.yaw);
    if (!lane) throw new Error('no open walk lane from A spawn');
    await A.ev(`G.pl.yaw = ${lane.yaw}; true`);
    await sleep(250);
    const target = lane.target;
    const bstart = JSON.parse(await B.ev(`JSON.stringify({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z})`));
    await B.ev(`window.__path = ${JSON.stringify(flightPath(bstart, target))}`);
    let arrived = false;
    for (let i = 0; i < 900 && !arrived; i++) {
      arrived = await B.ev(`(()=>{const path=window.__path,p=G.pl.p;
        if(!path.length)return true;
        let left=1.3;
        while(path.length&&left>1e-9){const t=path[0],dx=t.x-p.x,dy=t.y-p.y,dz=t.z-p.z,d=Math.hypot(dx,dy,dz);
          if(d<=left+1e-9){p.x=t.x;p.y=t.y;p.z=t.z;left-=d;path.shift();}
          else {const s=left/d;p.x+=dx*s;p.y+=dy*s;p.z+=dz*s;left=0;}}
        G.pl.v.x=0;G.pl.v.y=0;G.pl.v.z=0;return path.length===0;})()`);
      if (!arrived) await sleep(65);
    }
    check('B approached A in server-valid steps', arrived);
    // Random spawns can put B far away; wait until A's authoritative snapshot shows B at the
    // flight target so the contact test starts from a synced pair.
    const peerAt = `(()=>{const b=G.mp.remotes.buf.at(-1);if(!b)return null;for(const [id,q] of b.m)if(id!==G.mp.id)return q.state;return null;})()`;
    const synced = await A.until(`(()=>{const s=${peerAt};return s&&Math.hypot(s.x-(${target.x}),s.z-(${target.z}))<0.25&&Math.abs(s.y-(${target.y}))<0.5})()`, 6000, 100).then(() => true).catch(() => false);
    const syncDiag = JSON.parse(await A.ev(`JSON.stringify((()=>{const s=${peerAt};return {s:s?{x:+s.x.toFixed(2),y:+s.y.toFixed(2),z:+s.z.toFixed(2)}:null,target:${JSON.stringify(target)}}})())`));
    check('A snapshot shows B at the flight target', synced, JSON.stringify(syncDiag));
    // point each camera at the other player and verify the target lands on screen
    const aim = `(()=>{const av=[...G.mp.remotes.avatars.values()][0];if(!av)return false;const t=av.root.position,p=G.pl.p;G.pl.pitch=0;G.pl.yaw=Math.atan2(-(t.x-p.x),-(t.z-p.z));return true;})()`;
    const probe = C => C.ev(`(()=>{const av=[...G.mp.remotes.avatars.values()][0];if(!av)return JSON.stringify({err:'no-avatar'});const v=av.root.position.clone();v.y+=1;v.project(G.C);return JSON.stringify({x:+v.x.toFixed(2),y:+v.y.toFixed(2),z:+v.z.toFixed(3),d:+G.C.position.distanceTo(av.root.position).toFixed(1)});})()`);
    await A.ev(aim); await B.ev(aim); await sleep(800);
    const pA = JSON.parse(await probe(A)), pB = JSON.parse(await probe(B));
    const onscreen = p => p && p.z > 0 && p.z < 1 && Math.abs(p.x) < 0.95 && Math.abs(p.y) < 0.95 && p.d < 15;
    check('A has B on screen', onscreen(pA), JSON.stringify(pA));
    check('B has A on screen', onscreen(pB), JSON.stringify(pB));
    await A.shot('4-a-sees-b.png'); await B.shot('5-b-sees-a.png');

    // Measure only the client's added playback delay, apart from link transit.
    const delay = await B.ev(`new Promise(resolve => {
      const times = [], r = G.mp.remotes;
      function frame(now) {
        times.push(performance.now() - r.cursor);
        if (times.length < 35) requestAnimationFrame(frame);
        else resolve(times.sort((a,b)=>a-b)[17]);
      }
      requestAnimationFrame(frame);
    })`);
    check('local median playback delay below 85 ms', delay >= 0 && delay < 85, Math.round(delay) + ' ms');
    await A.ev(`G.I.ads = true`);
    await B.until(`[...G.mp.remotes.avatars.values()][0].ads > .8`, 3000);
    check('B sees A shoulder the weapon to aim', true);
    await A.ev(`G.I.ads = false`);

    // ---------- simulated latency ----------
    await A.ev(`G.mp.lag = 150; G.mp.jit = 60`); await B.ev(`G.mp.lag = 150; G.mp.jit = 60`);
    check('latency hooks set (150ms + 0-60ms jitter)', true);

    // frame health (headless can throttle rAF, which would distort movement measurements)
    const fps = JSON.parse(await A.ev(`new Promise(res=>{let n=0;const t0=performance.now();const f=()=>{n++;if(performance.now()-t0<1000)requestAnimationFrame(f);else res(JSON.stringify({fps:n,hidden:document.hidden}));};requestAnimationFrame(f);})`));
    check('A renders at a playable rate', fps.fps >= 20 && !fps.hidden, JSON.stringify(fps));

    // sample the OTHER player's interpolated state (never our own id)
    const sample = async C => JSON.parse(await C.ev(`(()=>{const id=[...G.mp.remotes.meta.keys()].find(k=>k!==G.mp.id);const s=id!=null?G.mp.remotes.cur.get(id):null;return s?JSON.stringify({x:s.p.x,y:s.p.y,z:s.p.z,yaw:s.yaw,eye:s.eye}):'null';})()`));

    // ---------- smoothness while B watches a stationary A ----------
    const steps = [];
    for (let i = 0; i < 12; i++) { const s = await sample(B); if (s) steps.push(s); await sleep(100); }
    let maxStill = 0;
    for (let i = 1; i < steps.length; i++) maxStill = Math.max(maxStill, Math.hypot(steps[i].x - steps[i - 1].x, steps[i].z - steps[i - 1].z));
    check('no drift while idle under latency', steps.length >= 10 && maxStill < 0.15, 'maxStep=' + maxStill.toFixed(3) + 'm');

    // ---------- A walks forward; B must see smooth motion ----------
    const before = JSON.parse(await A.ev(`JSON.stringify({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z})`));
    await A.ev(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}))`);
    const walkSteps = [], trace = [];
    const t0 = Date.now();
    while (Date.now() - t0 < 3000) {
      const s = await sample(B); if (s) walkSteps.push(s);
      trace.push(JSON.parse(await A.ev(`JSON.stringify({k:G.I.k.has('KeyW'),spd:+Math.hypot(G.pl.v.x,G.pl.v.z).toFixed(2),on:G.pl.on})`)));
      await sleep(150);
    }
    await A.ev(`window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW'}))`);
    await sleep(500);
    const after = JSON.parse(await A.ev(`JSON.stringify({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z})`));
    const moved = Math.hypot(after.x - before.x, after.z - before.z);
    const keysHeld = trace.length > 10 && trace.every(t => t.k);
    const maxSpd = Math.max(...trace.map(t => t.spd));
    check('W key held the whole walk', keysHeld, trace.filter(t => !t.k).length + ' drops of ' + trace.length);
    check('A walked forward', moved > 1.5, 'moved=' + moved.toFixed(1) + 'm over 3s (maxSpeed=' + maxSpd + ' m/s)');
    const seen = walkSteps.length > 10 && Math.hypot(walkSteps[walkSteps.length - 1].x - walkSteps[0].x, walkSteps[walkSteps.length - 1].z - walkSteps[0].z) > moved * 0.5;
    check('B saw A travel', seen, 'observed=' + (walkSteps.length ? Math.hypot(walkSteps[walkSteps.length - 1].x - walkSteps[0].x, walkSteps[walkSteps.length - 1].z - walkSteps[0].z).toFixed(1) : 0) + 'm');
    let maxStep = 0;
    for (let i = 1; i < walkSteps.length; i++) maxStep = Math.max(maxStep, Math.hypot(walkSteps[i].x - walkSteps[i - 1].x, walkSteps[i].z - walkSteps[i - 1].z));
    check('smooth interpolation (no teleport)', maxStep < 1.2, 'max step per sample=' + maxStep.toFixed(2) + 'm');
    const separation = Math.hypot(after.x - apos.x, after.z - apos.z);
    const blocker = await B.ev(`({x:G.pl.p.x,z:G.pl.p.z})`);
    const gap = Math.hypot(after.x - blocker.x, after.z - blocker.z);
    let contactDiag = '';
    if (gap < .43 || gap >= .5) {
      contactDiag = await A.ev(`JSON.stringify((()=>{const s=${peerAt};return {serv:s?{x:+s.x.toFixed(2),y:+s.y.toFixed(2),z:+s.z.toFixed(2)}:null,after:${JSON.stringify(after)},blocker:${JSON.stringify(blocker)},before:${JSON.stringify(before)},dead:G.pl.dead,playing:G.mp.playing,offer:!!G.mp.offer}})())`);
    }
    check('walking into another player stops at contact', gap >= .43 && gap < .5 && separation < Math.hypot(apos.x - blocker.x, apos.z - blocker.z), `gap=${gap.toFixed(3)}m${contactDiag ? ' ' + contactDiag : ''}`);
    await A.ev(aim); await B.ev(aim); await sleep(400);
    await B.shot('6-b-sees-a-moved.png');

    // ---------- jump (A's own height) ----------
    const y0 = parseFloat(await A.ev(`G.pl.p.y`));
    await A.ev(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'Space'}))`);
    await B.ev(`window.__air = 0; window.__trackAir = () => { const av = [...G.mp.remotes.avatars.values()][0];
      window.__air = Math.max(window.__air,av.st.air); if (__air < .7) requestAnimationFrame(__trackAir); }; __trackAir()`);
    let peak = y0;
    for (let i = 0; i < 10; i++) { peak = Math.max(peak, parseFloat(await A.ev(`G.pl.p.y`))); await sleep(80); }
    await A.ev(`window.dispatchEvent(new KeyboardEvent('keyup',{code:'Space'}))`);
    check('A jumped', peak > y0 + 0.25, 'peak+' + (peak - y0).toFixed(2) + 'm');
    check('B sees A tuck legs in the air', await B.ev(`__air >= .7`));

    // ---------- crouch: B should see the eye height drop ----------
    await A.ev(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyC'}))`);
    await sleep(900);
    const crouchEye = (await sample(B)).eye;
    const aCrouch = await A.ev(`!!G.pl.crouch`);
    await A.ev(`window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyC'}))`);
    check('crouch synced to B via eye height', aCrouch && crouchEye < 0.9, 'eye=' + (crouchEye || 0).toFixed(2));
    await sleep(600);

    // ---------- look rotation ----------
    const yaw0 = (await sample(B)).yaw;
    await A.ev(`G.pl.yaw += Math.PI / 2`);
    await sleep(800);
    const yaw1 = (await sample(B)).yaw;
    let dy = (yaw1 - yaw0) % (Math.PI * 2); if (dy > Math.PI) dy -= Math.PI * 2; if (dy < -Math.PI) dy += Math.PI * 2;
    check('look rotation synced', Math.abs(dy - Math.PI / 2) < 0.35, 'dy=' + dy.toFixed(2) + 'rad');

    // ---------- weapon sync: A opens a weapon chest with KeyE, switches to the new gun, B follows ----------
    // Only chests with an open vertical column can be reached by the sky-descent test flight.
    const chests = FFA_CFG.chests.filter(c => {
      const fy = solid.floor(c.x, c.y + 1, c.z, 6).y;
      return Number.isFinite(fy) && Math.abs(fy - c.y) < 0.5 && !positionBlocked(solid, { x: c.x, y: fy, z: c.z, flags: F.ON }) && clearColumn(c.x, c.z, fy);
    }).map(c => ({ ...c }));
    let got = null, opened = 0;
    while (!got && chests.length) {
      const aPos = JSON.parse(await A.ev(`JSON.stringify({x:G.pl.p.x,y:G.pl.p.y,z:G.pl.p.z})`));
      chests.sort((p, q) => Math.hypot(p.x - aPos.x, p.z - aPos.z) - Math.hypot(q.x - aPos.x, q.z - aPos.z));
      const c = chests.shift();
      const ok = await flyBrowser(A, { x: c.x, y: c.y, z: c.z });
      if (!ok) throw new Error('could not fly A to chest ' + c.id);
      await sleep(250);
      await A.until(`G.loot?.near?.id === ${JSON.stringify(c.id)}`, 4000);
      await A.ev(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyE'}))`);
      // KeyE opens a preview first; nothing is removed or equipped until the player confirms.
      await A.until(`G.offerOpen && !document.getElementById('offer').hidden && !!document.getElementById('of-take')`, 5000);
      const prev = JSON.parse(await A.ev(`JSON.stringify({name:document.getElementById('of-name').textContent,chestStill:G.loot.chests.has(${JSON.stringify(c.id)}),own:[...G.arms.own],take:!!document.getElementById('of-take'),stats:document.querySelectorAll('#of-stats>div').length,cap:document.querySelector('#of-carry .of-cap b')?.textContent||''})`));
      if (opened === 0) check('KeyE opens a gun preview before taking', prev.chestStill && prev.take && prev.name.length > 0 && prev.own.length === 1 && prev.stats === 6 && prev.cap.startsWith('1'), JSON.stringify(prev));
      if (opened === 0) await A.shot('8-a-chest-preview.png');
      await A.ev(`document.getElementById('of-take').click()`);
      await A.until(`!G.loot.chests.has(${JSON.stringify(c.id)}) && !G.offerOpen`, 5000);
      await sleep(120);
      await A.ev(`window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyE'}))`);
      opened++;
      const after = JSON.parse(await A.ev(`JSON.stringify({own:[...G.arms.own],cur:G.arms.cur})`));
      const extra = after.own.find(k => k !== 'pistol');
      if (extra) got = extra;
      await sleep(220);   // let G.use release so the next chest prompt can trigger
    }
    check('A opened a weapon chest with KeyE and received a new gun', !!got && opened >= 1, 'gun=' + got + ' chests=' + opened);
    await B.until(`G.loot?.chests?.size === ${FFA_CFG.chests.length - opened}`, 4000);
    const bChests = await B.ev(`G.loot?.chests?.size`);
    check('B sees the opened chest removed from the loot view', bChests === FFA_CFG.chests.length - opened, 'B chests=' + bChests + ' opened=' + opened);
    await A.until(`G.arms.cur === ${JSON.stringify(got)}`, 5000);
    await B.until(`[...G.mp.remotes.avatars.values()][0] && [...G.mp.remotes.avatars.values()][0].wkey === ${JSON.stringify(got)}`, 8000);
    check(`B sees A switch to the picked-up ${got}`, true);
    const gun = JSON.parse(await B.ev(`(()=>{const av=[...G.mp.remotes.avatars.values()][0];return JSON.stringify({w:av.wkey, vis:!!(av.guns[av.wkey]&&av.guns[av.wkey].wrap.visible)})})()`));
    check(`B avatar shows the ${got} mount`, gun.w === got && gun.vis === true, JSON.stringify(gun));
    await B.ev(aim); await sleep(600);
    await B.shot('9-b-sees-picked-gun.png');

    // ---------- full inventory: a fresh chest previews the swap chooser; swapping drops the old gun ----------
    const { ORDER: ORDER_CFG } = await import('../shared/arms.js');
    const remaining = chests.slice();
    let swapGun = null, cancelChecked = false;
    while (!swapGun && remaining.length) {
      const aNow = JSON.parse(await A.ev(`JSON.stringify({x:G.pl.p.x,z:G.pl.p.z})`));
      remaining.sort((p, q) => Math.hypot(p.x - aNow.x, p.z - aNow.z) - Math.hypot(q.x - aNow.x, q.z - aNow.z));
      const c = remaining.shift();
      const ok = await flyBrowser(A, { x: c.x, y: c.y, z: c.z });
      if (!ok) throw new Error('could not fly A to chest ' + c.id);
      await sleep(250);
      await A.until(`G.loot?.near?.id === ${JSON.stringify(c.id)}`, 4000);
      await A.ev(`window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyE'}))`);
      await A.until(`G.offerOpen && !document.getElementById('offer').hidden && G.mp.offer && G.mp.offer.id === ${JSON.stringify(c.id)}`, 5000);
      await A.ev(`window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyE'}))`);
      const full = JSON.parse(await A.ev(`JSON.stringify({w:G.mp.offer.w,own:G.mp.offer.own,cap:document.querySelector('#of-carry .of-cap b')?.textContent||'',swap:[...document.querySelectorAll('#of-acts .of-swap')].map(b=>Number(b.dataset.swap)),note:document.getElementById('of-note').textContent,hasTake:!!document.getElementById('of-take')})`));
      const idxGot = ORDER_CFG.indexOf(got);
      if (full.w !== 3 && !full.own.includes(full.w)) {
        check('full inventory: preview offers swap buttons instead of Take', full.cap === '2/2' && full.hasTake === false && full.swap.length === 2 && full.swap.includes(3) && full.swap.includes(idxGot) && /Inventory full/.test(full.note), JSON.stringify(full));
        await A.shot('8-b-swap-preview.png');
        await A.ev(`document.getElementById('of-swap-${idxGot}').click()`);
        swapGun = ORDER_CFG[full.w];
        await A.until(`!G.offerOpen && G.arms.cur === ${JSON.stringify(swapGun)} && [...G.loot.loot.values()].some(l => l.w === ${idxGot})`, 5000);
        await sleep(120);
        const sw = JSON.parse(await A.ev(`JSON.stringify({own:[...G.arms.own].sort(),cur:G.arms.cur,loot:[...G.loot.loot.values()].map(l=>l.w),chest:G.loot.chests.has(${JSON.stringify(c.id)})})`));
        check(`swapping in the ${swapGun} drops the ${got} at A's feet`, sw.cur === swapGun && sw.own.join() === ['pistol', swapGun].sort().join() && sw.loot.includes(idxGot) && !sw.chest, JSON.stringify(sw));
        await B.until(`[...G.mp.remotes.avatars.values()][0] && [...G.mp.remotes.avatars.values()][0].wkey === ${JSON.stringify(swapGun)}`, 8000);
        check(`B sees A swap to the ${swapGun}`, true);
        await B.until(`[...G.loot.loot.values()].some(l => l.w === ${idxGot})`, 4000);
        check('B sees the swapped-out gun as world loot', true);
      } else {
        await A.ev(`document.getElementById('of-cancel').click()`);
        await A.until(`!G.offerOpen`, 4000);
        const kept = await A.ev(`G.loot.chests.has(${JSON.stringify(c.id)})`);
        if (!cancelChecked) check('leaving a preview keeps the chest in the world', kept);
        cancelChecked = true;
      }
      await sleep(220);
    }
    check('a reachable fresh chest offered the swap chooser', !!swapGun, swapGun || 'none');

    await A.ev(`G.arms.pick('pistol')`);
    await A.until(`G.arms.cur === 'pistol'`, 5000);
    await B.until(`[...G.mp.remotes.avatars.values()][0] && [...G.mp.remotes.avatars.values()][0].wkey === 'pistol'`, 8000);
    check('B sees A switch back to the pistol', true);

    // Drop just the transport and require recovery before testing a hard browser exit.
    await B.ev(`window.oldId = G.mp.id; window.oldSocket = G.mp.net.ws; oldSocket.close()`);
    await B.until(`G.mp.net?.open && G.mp.net.ws !== oldSocket && !G.mp.retry && G.mp.playing && G.mp.id === oldId && G.mp.remotes.buf.length > 2`, 12000);
    await A.until(`G.mp.remotes.avatars.size === 1 && [...G.mp.remotes.avatars.values()][0].root.visible`, 6000);
    check('B automatically resumes with same id and A sees its avatar return', true);
    // ---------- disconnect cleanup ----------
    await A.ev(`window.__pl = null; window.__log = []; { const n = G.mp.net; const orig = n.emit.bind(n); n.emit = (t, m) => { window.__log.push(t); return orig(t, m); }; n.on('peer_leave', m => { window.__pl = m; }); }`);
    B.kill();
    let bGone = false;
    for (let i = 0; i < 10 && !bGone; i++) { try { await fetch('http://127.0.0.1:9334/json'); } catch (e) { bGone = true; } if (!bGone) await sleep(300); }
    check('B chrome terminated', bGone);
    try {
      await A.until(`window.__pl !== null && G.mp.remotes.avatars.size === 0 && G.mp.remotes.cur.size === 0`, 15000);
      await A.until(`G.mp.remotes.buf.at(-1)?.m.size === 1 && G.mp.scores.length === 1 && G.mp.scores[0].id === G.mp.id`, 5000);
      check('server removed B from snapshots and standings', true);
      check('A cleans up disconnected peer (avatar + roster)', true);
    } catch (e) {
      const d = JSON.parse(await A.ev(`JSON.stringify({pl:window.__pl, log:window.__log.slice(-12), av:G.mp.remotes.avatars.size, cur:G.mp.remotes.cur.size, net:G.mp.net && G.mp.net.state, playing:G.mp.playing})`));
      check('A cleans up disconnected peer (avatar + roster)', false, JSON.stringify(d));
    }
    await sleep(800);
    await A.shot('7-a-after-peer-left.png');

    // ---------- leaving the match resets everything ----------
    await A.ev(`G.toMenu()`);
    await A.until(`G.state === 'menu'`, 8000);
    const clean = await A.ev(`G.mp.room === null && G.mp.net === null && document.getElementById('mpstat').hidden`);
    check('menu() resets the session', !!clean);
    check('Relay Six resumes after leaving the match', await A.ev(theme));

    // ---------- single-player still works after MP ----------
    await A.ev(`G.I.mx = 0.5; G.start('walk')`);
    await A.until(`G.state === 'play' && G.mode && G.mode.id === 'walk'`, 25000);
    await sleep(1500);
    const spOk = await A.ev(`G.state === 'play' && G.mode.id === 'walk' && G.mp.room === null`);
    check('single-player walk mode intact', !!spOk);
    const ground = await A.ev(`(()=>{const k=(x,y)=>G.W.T.mask.at(x,y),old=G.snd,a=[],p=G.pl;G.snd=n=>a.push(n);try{G.I.mx=.5;p.put(-18,.3,-24);for(let i=0;i<90;i++)G.step(1/30);p.ev('step');return{sand:k(-18,24),painted:k(-24,40),lawn:k(-25,-8),code:p.code,sound:a[0],dust:G.soil(p.p)}}finally{G.snd=old}})()`);
    check('sand replaces marked paving with gritty steps and tan dust', ground.sand === 8 && ground.painted === 4 && ground.lawn === 6 && ground.code === 7 && ground.sound === 's_grit' && ground.dust[0] > .7, JSON.stringify(ground));
    const cement = await A.ev(`(()=>{const k=(x,y)=>G.W.T.mask.at(x,y),raw=(x,y)=>G.W.T.mask.at(x,y,true),old=G.snd,a=[],p=G.pl;G.snd=n=>a.push(n);try{G.I.mx=.5;p.put(-30,.3,-33);for(let i=0;i<90;i++)G.step(1/30);p.ev('step');const n={north:k(-30,33),northRaw:raw(-30,33),northOut:k(-37.55,32.05),northPaver:k(-24,40),code:p.code,sound:a[0],dust:G.soil(p.p),sandStill:k(-18,24),roughStill:k(-25,-8)};a.length=0;p.put(-8,.3,59);for(let i=0;i<90;i++)G.step(1/30);p.ev('step');n.south=k(-8,-59);n.southRaw=raw(-8,-59);n.southOut=k(-10.8,-52.76);n.southSoil=k(-8,-68);n.southCode=p.code;n.southSound=a[0];n.southDust=G.soil(p.p);return n}finally{G.snd=old}})()`);
    check('cement replaces both marked rough sections with hard steps and grey dust', cement.north === 7 && cement.northRaw === 6 && cement.south === 7 && cement.southRaw === 6 && cement.northOut === 6 && cement.southOut === 6 && cement.northPaver === 4 && cement.southSoil === 2 && cement.sandStill === 8 && cement.roughStill === 6 && cement.code === 7 && cement.southCode === 7 && cement.sound === 's_hard' && cement.southSound === 's_hard' && Math.abs(cement.dust[0] - .58) < .01 && Math.abs(cement.southDust[2] - .52) < .01, JSON.stringify(cement));
    await A.shot('8-a-singleplayer-walk.png');

    // Run the updates that used to bring the score back during combat.
    await A.ev(`G.start('relay', 5.5)`);
    await A.until(`G.mode?.id === 'relay' && G.mode.st === 'boss' && !!G.mode.w && G.mode.t > .1`);
    check('Warden fight has effects but no music', await A.ev(`${quiet} && !!G.audio.play('carbine')`));
    await A.ev(`G.start('hold'); G.mode.t = 0`);
    await A.until(`G.mode?.id === 'hold' && G.mode.st === 'fight' && G.army.list.length > 0`);
    check('Hold Out wave stays music-free', await A.ev(quiet));
  } finally {
    A.kill(); B.kill();
  }
  const fails = results.filter(r => !r.ok);
  console.log(`\n${results.length - fails.length}/${results.length} checks passed`);
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error('FATAL', e); for (const k of KILLS) try { k(); } catch (x) { } process.exit(1); });
