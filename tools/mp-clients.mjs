// npm run test:clients [-- <port|https://host|local> [count] [total] [room]]
// npm run test:clients -- local profile   (one 1080p renderer + nine idle sockets)
// Without a URL, own an ephemeral server so we can also exercise a real restart.
import { spawn, execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { createMpServer } from '../server/app.js';
import { MpNet } from '../src/mp/net.js';
import { F, encodeInput, encodeFire } from '../shared/protocol.js';
import { flightPath, advancePath } from './flypath.mjs';

const [, , target, requested = '10', total, join] = process.argv;
const bench = requested === 'profile', count = bench ? 1 : Number(requested);
const mood = process.env.FPS_MOOD || 'morning';
const fire = bench && process.env.FPS_FIRE === '1';
const incoming = bench && process.env.FPS_INCOMING === '1';
const turns = bench && process.env.FPS_TURNS === '1';
let shooter;
const duration = bench ? Number(process.env.FPS_SECONDS || 10) : 10;
assert.ok(Number.isInteger(duration) && duration >= 10 && duration <= 120);
if (bench) assert.ok(['morning','evening','monsoon'].includes(mood) && !total && !join);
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
    const timeout = method === 'Runtime.evaluate' ? Math.max(30000, duration * 1000 + 15000) : 30000;
    const timer = setTimeout(() => { pending.delete(id); reject(Error('CDP timeout: ' + method)); }, timeout);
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
  if (bench) await ask('Emulation.setDeviceMetricsOverride', {width:1920,height:1080,deviceScaleFactor:1,mobile:false}, sessionId);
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
  await ev(`G.I.mx=.5; G.opt.gfx='high'; G.quality(0)`);
  if (bench) await ev(`G.opt.mood=${JSON.stringify(mood)}; G.mood(G.opt.mood)`);
  if (bench && process.env.FPS_CAPTURE) {
    // The held frame still contains random particles and a flash from warm().
    // Let them expire before comparing the same view across builds.
    await ev('G.fx.update(1,G.C,G.solid)');
    for (const i of [0,1,2,4]) {
      const png = await ev(`(()=>{const [p,,q]=G.shots[${i}]; G.C.position.set(p[0],p[2],-p[1]); G.C.lookAt(q[0],q[2],-q[1]);
        G.W.setClock(new Date(2020,0,1,12)); G.time2=1; G.draw(0); return G.R.domElement.toDataURL().split(',')[1]})()`);
      writeFileSync(path.join(process.env.FPS_CAPTURE, i+'.png'), Buffer.from(png,'base64'));
    }
  }
  await ev(`document.querySelector('#mpopen').click()`);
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

// Replace one idle socket with a rifleman on the lawn. Follow the server's
// snapshots and aim above the camera so deaths don't interrupt the benchmark.
async function joinShooter(code, hostId) {
  shooter = new MpNet(root.replace(/^http/,'ws') + '/ws');
  const SPOT = { x: 115, y: -5.62, z: -13 };
  let id, seq = 0, shots = 0, next = 0, pos = null, path = null;
  shooter.on('welcome', m => { id = m.id; shooter.send({t:'ready',ready:true}); });
  shooter.on('correct', m => {
    if (!pos) return;
    Object.assign(pos, { x: m.x, y: m.y, z: m.z });
    path = flightPath(pos, SPOT);
  });
  shooter.on('snap', ({players,tick}) => {
    const p = players.find(q => q.id === id)?.state, target = players.find(q => q.id === hostId)?.state;
    if (!p || !target) return;
    if (!pos) { pos = { x: p.x, y: p.y, z: p.z }; path = flightPath(pos, SPOT); }
    if (path.length) advancePath(pos, path, 1.5);
    const d = Math.hypot(SPOT.x-p.x, SPOT.y-p.y, SPOT.z-p.z);
    const x = target.x-pos.x, y = target.y+target.eye+.5-pos.y-p.eye, z = target.z-pos.z, len = Math.hypot(x,y,z);
    shooter.sendBin(encodeInput({ ...p, seq:++seq, x:pos.x, y:pos.y, z:pos.z,
      yaw:Math.atan2(-x,-z), pitch:Math.asin(y/len), flags:F.ON|F.ADS }));
    if (d > .01 || tick < next) return;
    shooter.sendBin(encodeFire({tick,x:pos.x,y:pos.y+p.eye,z:pos.z,dx:x/len,dy:y/len,dz:z/len,weapon:3,ads:1,heat:0,seq:++shots}));
    if (shots%15 === 0) shooter.send({t:'reload',w:3});
    next = tick + (shots%15 === 0 ? 46 : 4);
  });
  await shooter.connect();
  shooter.send({t:'join',name:'Rifleman',code});
  await until(() => id, 'rifleman join');
}

const all = expr => Promise.all(clients.map(ev => ev(expr)));
const measure = `new Promise(resolve => {
  const mp=G.mp, r=G.R, start=performance.now(), seq=mp.seq, ws=mp.net.ws, after=G.S.onAfterRender;
  let snaps=0, frames=0, worst=0, last=start, walking=true, firstTick, lastTick, complete=true;
  let received=0, blurFrames=0;
  if (${turns}) G.opt.motionBlur=true;
  if (${incoming}) {
    const path=G.fx.incoming.bind(G.fx);
    G.fx.incoming=(...args)=>{ received++; path(...args); };
  }
  const roster = [...mp.remotes.meta.keys()].sort((a,b)=>a-b), intervals=[], yaw=G.pl.yaw, startPos=G.pl.p.clone();
  G.S.onAfterRender=function(...args){ frames++; after.apply(this,args); };
  mp.net.on('snap',s=>{
    firstTick ??= s.tick; lastTick=s.tick; snaps++;
    if(s.players.length!==roster.length || s.players.some(p=>!roster.includes(p.id))) complete=false;
  });
  dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW'}));
  const sample=()=>{
    const now=performance.now(), seconds=(now-start)/1000;
    intervals.push(now-last); worst=Math.max(worst,now-last); last=now;
    if (${turns}) {
      // Drive the normal look path. Each sweep slows to a stop before reversing.
      if (G.post.mF.uniforms.uTurn.value.z>0) blurFrames++;
      const target=yaw+.93*Math.sin(seconds*6);
      G.I.dx=(G.pl.yaw-target)/(.0021*G.opt.sens);
    } else if (${bench}) G.pl.yaw=yaw+.65*Math.sin(seconds*Math.PI*.4);
    if(${fire}) {
      G.pl.pitch = 0; // compensate for recoil to keep the same campus view
      G.I.fire = seconds % 2 < 1.2;
      G.I.press = G.I.fire; // FFA starts with the semi-automatic pistol; pulse the trigger
    }
    if(seconds>2&&walking){walking=false;dispatchEvent(new KeyboardEvent('keyup',{code:'KeyW'}));}
    if(seconds<${duration}) return requestAnimationFrame(sample);
    G.S.onAfterRender=after;
    if(${fire}) G.I.fire=false;
    resolve({id:mp.id, peers:[...mp.remotes.avatars.values()].filter(a=>a.ready&&a.root.visible).length,
      live:mp.playing&&G.state==='play'&&mp.net?.ws===ws&&mp.net.open&&!document.hidden&&!r.getContext().isContextLost(),
      frames, fps:+(frames/seconds).toFixed(1), p95Ms:Math.round(intervals.sort((a,b)=>a-b)[Math.floor(intervals.length*.95)]), worstMs:Math.round(worst),
       moved:+G.pl.p.distanceTo(startPos).toFixed(2), shots:mp.fireSeq, received, blurFrames,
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
  // Socket peers never count towards rendered-client capacity.
  if (incoming) await joinShooter(code, await host('G.mp.id'));
  if (bench) await host(`window.peers=Array.from({length:${incoming ? 8 : 9}},(_,i)=>{
    const s=new WebSocket(G.mp.net.ws.url);
    s.onopen=()=>s.send(JSON.stringify({t:'join',name:'Bench'+i,code:G.mp.room.code}));
    s.onmessage=e=>{if(typeof e.data==='string' && JSON.parse(e.data).t==='welcome')s.send(JSON.stringify({t:'ready',ready:true}))};
    return s;
  });true`);
  const expected = bench ? 10 : total ? +total : n;
  if (join) await until(() => host('G.mp.playing'), 'remote host start', 180000);
  else {
    await until(() => host(`G.mp.room?.players.length===${expected} && G.mp.room.canStart`), 'ready', 180000);
    await host(`document.querySelector('#mp-start').click()`);
  }
  await all('G.hold=false');
  await until(async () => (await all(`G.mp.playing && G.mp.remotes.avatars.size===${expected-1} && [...G.mp.remotes.avatars.values()].every(a=>a.ready&&a.root.visible)`)).every(Boolean), 'avatars');
  await wait(3000); // flush queued events from loading and shader compilation
  if (bench) {
    const scene = await host(`(()=>{
      const r=G.R, gl=r.getContext(), dbg=gl.getExtension('WEBGL_debug_renderer_info'), groups={};
      const old=r.renderBufferDirect;
      r.renderBufferDirect=function(c,s,g,m,o,...rest){
        if(c===G.C && o.isMesh){
          const name=!m.colorWrite?'depth':o.parent===G.W.F.group?'flora':o.parent===G.W.G?'campus':
            o.parent===G.W.V?'vehicles':o===G.W.T.mesh?'ground':'other';
          groups[name]=(groups[name]||0)+Math.floor((g.index||g.attributes.position).count/3)*(o.isInstancedMesh?o.count:1);
        }
        return old.call(this,c,s,g,m,o,...rest);
      };
      try { G.draw(0); } finally { r.renderBufferDirect=old; }
      // Check every LOD, including batches outside this frame's frustum.
      const flora=G.W.F, variants=new Set();
      for(const set of flora.sets) for(const lod of ['near','mid','far']) {
        if(lod==='mid' && set.k==='tuft') continue;
        const leaf=set[lod][0], cutout=lod==='far'||set.k==='tuft';
        if(leaf.material.alphaTest!==(cutout ? .36 : 0) || leaf.material.map!==flora.map || !leaf.instanceColor ||
           !leaf.castShadow || leaf.receiveShadow!==(lod!=='far')) throw Error('Invalid foliage: '+set.k+' '+lod);
        variants.add(leaf.material.customProgramCacheKey());
      }
      const shadow=G.sky.sun.shadow.map, {rt,rtB,mF}=G.post;
      const hdr=rt?.texture.type===G.THREE.HalfFloatType && rt.width===1920 && rt.height===1080;
      const bloom=rtB?.length===2 && rtB.every(b=>b.width===480 && b.height===270) && mF.uniforms.tB.value===rtB[0].texture;
      const effects=bloom && ['uPaint','uPoster','uInk','uCA','uBloom','uAO','uFogK','uVig'].every(k=>mF.uniforms[k].value>0);
      return {gpu:dbg&&gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL),groups,calls:G.calls,triangles:G.tris,
        shadow:[shadow.width,shadow.height],level:G.post.lv,plants:flora.q,variants:variants.size,hdr,effects,mood:G.sky.name};
    })()`);
    console.log(scene);
    assert.equal(scene.mood, mood);
    assert.deepEqual(scene.shadow, [4096, 4096]);
    assert.equal(scene.variants, 2, 'Expected separate opaque and cutout foliage shaders');
    assert.ok(scene.level === 0 && scene.hdr && scene.effects && scene.plants === 1.25, 'Expected High graphics');
  }
  const rows = await all(measure); console.table(rows);
  if (turns) assert.ok(rows[0].blurFrames > rows[0].frames * .5 && rows[0].blurFrames < rows[0].frames * .95,
    'Expected blur during fast turns and sharp frames near the ends of each sweep');
  if (fire) assert.ok(rows[0].shots > 0, 'Expected multiplayer gunfire');
  if (incoming) assert.ok(rows[0].received >= duration*2, 'Expected sustained incoming tracers');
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
  if (bench) assert.ok(rows[0].width===1920 && rows[0].height===1080 && rows[0].fps>30, 'Target: above 30 FPS at 1080p High');
  else assert.ok(rows.every(r => r.fps >= 20), 'One or more clients averaged under 20 FPS');
  console.log(`PASS ${n} simultaneous rendered clients on this machine`);
} finally {
  if (shooter) { shooter.send({t:'leave'}); shooter.close(); }
  if (bench) await Promise.allSettled(clients.map(ev => ev(`window.peers?.forEach(s=>{if(s.readyState===1)s.send('{"t":"leave"}');s.close()})`)));
  await Promise.allSettled(clients.map(ev => ev('G.mp.toMenu()')));
  if (browser?.pid && browser.exitCode === null) {
    const exit = once(browser, 'exit'); browser.stdio[3].end();
    const stop = setTimeout(() => browser.kill(), 3000); await exit; clearTimeout(stop);
  }
  await server?.close();
  try { rmSync(profile, { recursive: true, force: true, maxRetries: 3 }); } catch { console.warn('Profile still in use:', profile); }
}
