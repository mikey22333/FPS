// npm run test:clients [-- <port|https://host|local> [count] [total] [room]]
// Without a URL, own an ephemeral server so we can also exercise a real restart.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { createMpServer } from '../server/app.js';

const [, , target, requested = '10', total, join] = process.argv, count = Number(requested);
assert.ok(Number.isInteger(count) && count > 0 && count <= 10);
if (total) assert.ok(target && target !== 'local' && Number.isInteger(+total) && +total >= count && +total <= 10);
if (join) assert.match(join, /^[A-Z0-9]{4}$/);
const chrome = process.env.CHROME_PATH || (process.platform === 'win32' ? 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe' : 'google-chrome');
const profile = mkdtempSync(path.join(os.tmpdir(), 'fps-bench-'));
const clients = [];
let server, browser, port, root;

async function boot() {
  server = createMpServer();
  ({ port } = await server.listen(port || 0, '127.0.0.1'));
  assert.ok(await server.rooms.world);
  return `http://127.0.0.1:${port}`;
}

async function until(fn, label, timeout = 60000) {
  const end = Date.now() + timeout;
  do { const v = await fn(); if (v) return v; await wait(250); } while (Date.now() < end);
  throw Error('Timed out: ' + label);
}

// Use an anonymous pipe: no debugging port, existing Chrome profiles or unrelated tabs.
function launch() {
  browser = spawn(chrome, ['--headless=new', '--enable-gpu', '--ignore-gpu-blocklist', '--no-first-run',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--remote-debugging-pipe', '--user-data-dir=' + profile, 'about:blank'], { stdio: ['ignore','ignore','ignore','pipe','pipe'] });
  const pending = new Map(); let seq = 0, partial = '';
  const abort = e => { for (const cb of pending.values()) cb({ error: { message: e.message } }); };
  browser.on('error', abort); browser.on('exit', () => abort(Error('Chrome exited')));
  browser.stdio[3].on('error', abort);
  browser.stdio[4].setEncoding('utf8').on('data', chunk => {
    const frames = (partial + chunk).split('\0'); partial = frames.pop();
    for (const frame of frames) { const m = JSON.parse(frame); pending.get(m.id)?.(m); }
  });
  return (method, params = {}, sessionId) => new Promise((resolve, reject) => {
    const id = ++seq;
    const timer = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout: ' + method)); }, 30000);
    pending.set(id, m => {
      clearTimeout(timer); pending.delete(id);
      if (m.error) reject(Error(m.error.message)); else resolve(m.result);
    });
    browser.stdio[3].write(JSON.stringify({ id, method, params, sessionId }) + '\0');
  });
}

async function page(ask) {
  const { targetId } = await ask('Target.createTarget', { url: 'about:blank', newWindow: true, width: 1600, height: 900 });
  const { sessionId } = await ask('Target.attachToTarget', { targetId, flatten: true });
  const ev = async expression => {
    const r = await ask('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, sessionId);
    if (r.exceptionDetails) throw Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
    return r.result.value;
  };
  await ask('Page.navigate', { url: root + '/?dev&hold' }, sessionId);
  try {
    await until(() => ev(`(()=>{if(window.err)throw Error(window.err);return window.ready===true})()`), 'campus load');
  } catch (e) {
    console.error(await ev(`({err:window.err, stage:document.querySelector('#ltxt')?.textContent,lost:window.G?.R?.getContext().isContextLost()})`));
    await ask('Target.closeTarget', { targetId }); throw e;
  }
  await ask('HeapProfiler.collectGarbage', {}, sessionId);
  await ev(`G.I.mx=.5; G.opt.gfx='high'; G.quality(0); document.querySelector('#mpopen').click()`);
  await until(() => ev('G.mp.net?.open'), 'open socket');
  return ev;
}

function headroom() {
  const ram = Math.round(os.freemem() / 1048576);
  const commit = process.platform === 'win32' ? Math.floor(Number(execFileSync('powershell.exe', ['-NoProfile','-Command',
    '(Get-CimInstance Win32_OperatingSystem).FreeVirtualMemory'], { encoding: 'utf8' })) / 1024) : Infinity;
  console.log(`${clients.length} loaded; available RAM ${ram} MiB, commit headroom ${commit} MiB`);
  return ram > 750 && commit > 2350;
}

const all = expr => Promise.all(clients.map(ev => ev(expr)));
const measure = `new Promise(resolve => {
  const mp=G.mp, r=G.R, start=performance.now(), seq=mp.seq, ws=mp.net.ws, after=G.S.onAfterRender;
  let snaps=0, frames=0, worst=0, last=start, walking=true, firstTick, lastTick, complete=true;
  const roster = [...mp.remotes.meta.keys()].sort((a,b)=>a-b);
  G.S.onAfterRender=function(...args){ frames++; after.apply(this,args); };
  mp.net.on('snap',s=>{
    firstTick ??= s.tick; lastTick=s.tick; snaps++;
    if(s.players.length!==roster.length || s.players.some(p=>!roster.includes(p.id))) complete=false;
  });
  dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}));
  const sample=()=>{
    const now=performance.now(), seconds=(now-start)/1000;
    worst=Math.max(worst,now-last); last=now;
    if(seconds>2&&walking){walking=false;dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW'}));}
    if(seconds<10) return requestAnimationFrame(sample);
    G.S.onAfterRender=after;
    resolve({id:mp.id, peers:[...mp.remotes.avatars.values()].filter(a=>a.ready&&a.root.visible).length,
      live:mp.playing&&G.state==='play'&&mp.net?.ws===ws&&mp.net.open&&!document.hidden&&!r.getContext().isContextLost(),
      frames, fps:+(frames/seconds).toFixed(1), worstMs:Math.round(worst),
      snapshots:+(snaps/seconds).toFixed(1), inputs:+((mp.seq-seq)/seconds).toFixed(1), ping:Math.round(mp.net?.rtt),
      post:G.post.on, width:r.domElement.width, height:r.domElement.height, firstTick, lastTick, complete});
  };
  requestAnimationFrame(sample);
})`;

try {
  root = !target || target==='local' ? await boot() : /^\d+$/.test(target) ? `http://localhost:${target}` : new URL(target).origin;
  const health = await (await fetch(root + '/health')).json(); assert.ok(health.ok);
  const ask = launch(); let code = join;
  for (let i = 0; i < count; i++) {
    if (!headroom()) { console.warn('Stopping ramp before memory exhaustion'); break; }
    let ev;
    try { ev = await page(ask); } catch (e) { if (!clients.length) throw e; console.error(e); break; }
    clients.push(ev);
    await ev(`G.mp.e.name.value='Client${i+1}'; ${code ? `G.mp.e.code.value=${JSON.stringify(code)}; G.mp.join()` : 'G.mp.create()'}`);
    code = await until(() => ev('G.mp.room?.code'), 'join lobby');
    if (i || join) await ev('G.mp.toggleReady()');
    else console.log('Room:', code);
  }
  const n = clients.length, host = clients[0]; assert.ok(n);
  const expected = total ? +total : n;
  if (join) await until(() => host('G.mp.playing'), 'remote host start', 180000);
  else {
    await until(() => host(`G.mp.room?.players.length===${expected} && G.mp.room.canStart`), 'ready', 180000);
    await host(`document.querySelector('#mp-start').click()`);
  }
  await all('G.hold=false');
  await until(async () => (await all(`G.mp.playing && G.mp.remotes.avatars.size===${expected-1} && [...G.mp.remotes.avatars.values()].every(a=>a.ready&&a.root.visible)`)).every(Boolean), 'avatars');
  await wait(3000); // flush queued events from loading and shader compilation
  const rows = await all(measure); console.table(rows);
  assert.equal(new Set(rows.map(r => r.id)).size, n);
  assert.ok(rows.every(r => r.live && r.complete && r.post && r.frames > 0 && r.fps > 0 && r.peers === expected-1 && r.snapshots >= 18 && r.inputs > 0));
  const first = Math.max(...rows.map(r => r.firstTick)), last = Math.min(...rows.map(r => r.lastTick));
  assert.ok((last-first)*health.tickMs >= 8000, 'Less than eight seconds of simultaneous measurements');
  console.log(`${n} rendered clients, shared ticks ${first}–${last}`);
  if (total) await wait(10000); // let other hosts finish measuring before leaving
  if (server) {
    await server.close(); await boot();
    await until(async () => (await all(`G.state==='menu' && !G.mp.room && !G.mp.retry && !G.mp.playing`)).every(Boolean), 'restart recovery');
    await host('G.mp.create()'); await until(() => host('G.mp.room?.code'), 'fresh room');
    console.log('PASS return to menu after restart and create a new room');
  }
  assert.equal(n, count, 'Memory guard limited the number of clients');
  assert.ok(rows.every(r => r.fps >= 20), 'One or more clients averaged under 20 FPS');
  console.log(`PASS ${n} simultaneous rendered clients on this machine`);
} finally {
  await Promise.allSettled(clients.map(ev => ev('G.mp.toMenu()')));
  if (browser?.pid && browser.exitCode === null) {
    const exit = once(browser, 'exit'); browser.stdio[3].end();
    const stop = setTimeout(() => browser.kill(), 3000); await exit; clearTimeout(stop);
  }
  await server?.close();
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { console.warn('Profile still in use:', profile); }
}
