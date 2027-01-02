// Saintgits FPS: loading, input, rules, loop and menus
import * as THREE from 'three';
import { buildWorld, collisionSoup, bin } from './world.js';
import { Sky } from './sky.js';
import { Arcane } from './arcane.js';
import { Solid } from './solid.js';
import { Nav } from './nav.js';
import { Player } from './player.js';
import { CharacterBody, CHARS, charById, cardURL } from './character.js';
import { PlayerAvatar, devRemote } from './avatar.js';
import { Arsenal, ORDER } from './weapons.js';
import { Army, KIND } from './enemies.js';
import { RobotView } from './robots.js';
import { Tornado, WindDebris, gustAt } from './tornado.js';
import { FX, Rain } from './fx.js';
import { Audio } from './audio.js';
import { HUD, campusMap } from './hud.js';
import { Props } from './props.js';
import { RelayRun, HoldOut, Walk } from './modes.js';
import { MpMatch } from './mp/match.js';
import { MpSession } from './mp/session.js';
import { LootView } from './mp/loot.js';
import { sanitizeName } from '../shared/protocol.js';
import { START, CRATES, SHOTS, RELAYS } from './places.js';
import { gz, KIND as SURFACE } from './terrain.js';
import { wind } from './wind.js';
import { SCALE, K } from './scale.js';
const $ = s => document.querySelector(s), V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), D = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), DEV = /[?&]dev/.test(location.search), TOUCH = matchMedia('(pointer: coarse)').matches && !matchMedia('(pointer: fine)').matches;
const store = { get(k, d) { try { const v = localStorage.getItem('sgfps.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } }, set(k, v) { try { localStorage.setItem('sgfps.' + k, JSON.stringify(v)); } catch { } } };
const DIFF = {
  easy: { dmg: .5, hp: .8, tok: 1, aim: 1.6, sp: .85, count: .7, boss: .65 },
  normal: { dmg: .67, hp: .9, tok: 2, aim: 1.4, sp: .92, count: .85, boss: .85 },
  hard: { dmg: .8, hp: 1, tok: 3, aim: 1.4, sp: 1, count: 1, boss: 1.1 },
};
const opt = Object.assign({ mode: 'relay', mood: 'morning', diff: 'normal', sens: 1, fov: 90, master: .8, music: .5, gfx: 'auto', inv: false, bob: true, motionBlur: !matchMedia('(prefers-reduced-motion: reduce)').matches, fps: false, char: 'swat' }, store.get('opt', {})); opt.char = charById(opt.char).id;
const G = { time: 0, state: 'load', use: false, slow: 0, pts: 0, mult: 1, cp: 0, dif: DIFF.normal, opt, fpBody: false };
if (DEV) { window.G = G; G.hold = /[?&]hold/.test(location.search); }

// ---------- renderer
// Three normally evaluates the entire lighting model for every point light,
// including the eight street lamps in daylight. Apply its exact finite cutoff
// before attenuation and BRDF work. Keep the shader variant stable during flashes.
const pointLoop = /(pointLight = pointLights\[ i \];)(\s+getPointLightInfo\([\s\S]*?RE_Direct\([^;]+;)/;
THREE.ShaderChunk.lights_fragment_begin = THREE.ShaderChunk.lights_fragment_begin.replace(pointLoop, `$1
  {
  vec3 delta = pointLight.position - geometryPosition;
  if (any(notEqual(pointLight.color, vec3(0.))) &&
      (pointLight.distance <= 0. || dot(delta, delta) < pointLight.distance * pointLight.distance)) {
    $2
  }
  }`);
const canvas = $('#view'), loader = $('#load'), ltxt = $('#ltxt');
function loadError(e, message = 'The campus could not be loaded. Reload to try again.') {
  console.error(e); window.err = e?.stack || String(e);
  loader.classList.add('failed');
  ltxt.textContent = message + ' ' + (e?.message || e);
}
let R;
try { R = new THREE.WebGLRenderer({ canvas, antialias: true, stencil: true, powerPreference: 'high-performance', preserveDrawingBuffer: DEV }); }
catch (e) { loadError(e, 'This game needs WebGL 2. Try enabling hardware acceleration or updating your browser.'); throw e; }
R.toneMapping = THREE.ACESFilmicToneMapping; R.autoClear = false; G.R = R;
const post = G.post = new Arcane(R); // Arcane painterly pass; falls back to direct rendering where HDR targets are unavailable
const C = G.C = new THREE.PerspectiveCamera(60, 1, .08, 4200), vfov = () => 2 * Math.atan(Math.tan(opt.fov * D / 2) * 9 / 16) / D;
const Q = [[2, 1.25], [1.5, 1], [1, .85], [.8, .7], [.62, .5], [.48, .38], [.36, .28]]; let ql = 2, qt = 0, qn = 0, qg = 0;
function resize() { const w = innerWidth, h = innerHeight; R.setPixelRatio(Math.min(devicePixelRatio || 1, Q[ql][0]) * (Q[ql][0] < 1 ? 1 : 1)); R.setSize(w, h, false); C.aspect = w / h; C.updateProjectionMatrix(); post.size(ql); G.fx?._px?.(); G.hud?.res(); if (G.W) { G.W.F.q = Q[ql][1]; G.W.F.last = null; } }
addEventListener('resize', resize);
const quality = l => { l = clamp(l, 0, Q.length - 1); if (l !== ql) { ql = l; resize(); } }, setGfx = () => quality(opt.gfx === 'low' ? 3 : opt.gfx === 'high' ? 0 : 2);

// ---------- loading
// Write the opaque building shells to depth before evaluating the expensive
// surface shaders. All kit vertices are in world space. Omit decals, cutouts,
// and single-sided materials, and keep this pass out of exports and shadows.
function buildingDepth(world) {
  const shells = world.G.children.filter(m => m.isMesh && /\|(plaster|concrete|tile|brick|stone)$/.test(m.name)
    && m.material.side === THREE.DoubleSide && !m.material.alphaTest && !m.material.polygonOffset);
  const positions = new Float32Array(shells.reduce((n, m) => n + m.geometry.attributes.position.array.length, 0));
  const indices = new Uint32Array(shells.reduce((n, m) => n + m.geometry.index.count, 0));
  let p = 0, i = 0;
  for (const { geometry } of shells) {
    positions.set(geometry.attributes.position.array, p);
    for (const v of geometry.index.array) indices[i++] = v + p / 3;
    p += geometry.attributes.position.array.length;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geo.setIndex(new THREE.BufferAttribute(indices, 1));
  const depth = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide }));
  // Three sorts groups before individual meshes. Fill in the shell depth
  // with parked vehicles and foliage before shading the walls behind them.
  const pass = new THREE.Group();
  pass.renderOrder = -3;
  pass.add(depth);
  world.S.add(pass);
  world.V.renderOrder = -2;
  world.F.group.renderOrder = -1;
}
const lbar = $('#load i'), lpercent = $('#lpercent'), pause = () => new Promise(r => setTimeout(r, 0));
function progress(f, text) {
  const percent = Math.round(f * 100);
  lbar.style.transform = `scaleX(${f})`;
  lbar.parentElement.setAttribute('aria-valuenow', percent);
  lpercent.textContent = percent;
  if (text) ltxt.textContent = text;
}
function tick(f, text) { progress(f, text); return pause(); }
function revealMenu() {
  canvas.style.visibility = 'visible';
  progress(1, 'Campus ready');
  const done = () => { loader.hidden = true; G.audio.menuMusic(mainMenuVisible()); };
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) done();
  else loader.animate({ opacity: [1, 0] }, { duration: 440, easing: 'ease-in' }).finished.then(done);
}
async function load() {
  await tick(.02, 'Opening the gate'); const W = G.W = await buildWorld({ an: Math.min(8, R.capabilities.getMaxAnisotropy()), tick: (f, t) => tick(f * .72, t) }), S = G.S = W.S; G.soilAt = (x, y) => W.T.mask.at(x, y);
  buildingDepth(W);
  await tick(.72, 'Checking the corridors'); G.soup = collisionSoup(W.K, W.K.inst); G.solid = new Solid(G.soup); W.K.b.clear(); W.K.cp = W.K.ci = W.K.ct = W.K.inst = null; await pause(); /* the build arrays are on the GPU now */ G.nav = new Nav(await bin('nav.bin.gz'), (x, y) => W.T.mask.at(x, y, true) === 6); /* base rough ground keeps the baked forest costs unchanged under surface overlays */ await tick(.78, 'Drawing the campus map'); G.map2d = campusMap(W.T.mask, new Uint8Array(await bin('roof.bin.gz')), gz);
  await tick(.82, 'Switching on the robots'); G.view = new RobotView(S); G.fx = new FX(S); G.pl = new Player(G.solid); G.audio = new Audio(); G.audio.vol = { master: opt.master, music: opt.music }; G.army = new Army(G); G.props = new Props(G); G.arms = new Arsenal(G); G.char = new CharacterBody(G); if (/[?&]remote/.test(location.search)) G.avatar = new PlayerAvatar(G); G.hud = new HUD(G); G.loot = new LootView(G); G.rain = new Rain(S, G.solid); G.rain.m.visible = false; G.tornado = new Tornado(S); G.debris = new WindDebris(S);
  for (const [x, y, z] of CRATES) { const a = G.nav.at(x, y, z, 8); if (a >= 0) G.props.crate(G.nav.X(a), G.nav.Y(a), G.solid.floor(G.nav.X(a), G.nav.Z[a] + .4, -G.nav.Y(a), 2).y, (x * 37 + y * 11) % 6.28); }
  G.pl.ev = playerEvent; G.fx.onCase = c => G.snd('brass', { v: .22, p: c.p, max: 12, r: c.red ? .55 : 1 }); setGfx(); resize();
  await tick(.86, 'Waiting for the sun'); G.sky = new Sky(R, S, { shadow: DEV && +new URLSearchParams(location.search).get('sh') || (TOUCH ? 2048 : 4096) }); R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.shadowMap.autoUpdate = false; G.sky.set(opt.mood); G.arms.env(G.sky, S); try { await R.compileAsync(S, C); if (!G.fpBody) await R.compileAsync(G.arms.S, G.arms.C); } catch (e) { console.warn('compile', e); } G.sky.name = null; mood(opt.mood); await tick(.92, 'Checking weapon sounds'); await G.audio.build(f => tick(.92 + f * .05)); await tick(.97, 'Warming up'); warm(); await pause();
  $('#main').hidden = false; menu(); if (DEV) { G.step = step; G.draw = draw; G.start = start; G.I = I; G.opt = opt; G.mood = mood; G.THREE = THREE; G.quality = quality; G.shots = SHOTS; G.RELAYS = RELAYS; G.DIFF = DIFF; G.openMap = openMap; }
  if (DEV && G.hold) loader.hidden = true; // Test harnesses drive rendering manually.
  requestAnimationFrame(loop); window.ready = true;
}
function mood(n) { if (G.sky.name === n) return; G.sky.set(n); post.mood(G.sky.m, G.sky.dir);
  G.W.updateVehicles(null); G.W.F.update(C, true); G.W.updateVehicles(G.W.F.fr); // Refresh plants and parked vehicles for the current camera.
  G.fx.size(1100, G.state === 'menu' ? 52 : C.fov);
  G.sky.bakeShadow(G.W.F, G.S, C); G.fx.env(G.sky); G.arms.env(G.sky, G.S); G.audio.mood = n; G.rain.m.visible = !!G.sky.m.rain; G.tornado.active = !!G.sky.m.rain; G.debris.m.visible = !!G.sky.m.rain; if (G.sky.m.rain) { G.tornado.pickTarget(); G.tornado.placeMap(G.pl ? G.pl.p.x - 70 : 50, G.pl ? -G.pl.p.z - 40 : 35); } G.view.sun.copy(G.sky.dir); G.W.setClock(); G.W.setLamps?.(n === 'evening' ? .52 : n === 'monsoon' ? 1 : 0); if (G.state === 'menu') { fly.o = -1; G.draw(0); } }
// draw one of everything so no shader is compiled during play
function warm() { const c = V(100, 0, -16); C.position.set(100, 0, -10); C.lookAt(c); G.view.begin(); let i = 0; for (const k in KIND) G.view.pose({ k, p: V(98 + i++, -4, -16), yaw: 0, ph: 0, sp: 0, aim: 1, spin: 0, gn: V(0, 1, 0), sun: true, gy: -4 }); G.view.end(); G.fx.explode(c, 2 * K, { n: V(0, 1, 0) }); G.fx.casing(c, V()); G.props.setRelay(V(101, -4, -16)); G.props.zone(3); G.fx.update(.01, C, G.solid); G.pl.put(100, 0, -10, 0); G.arms.reset(); draw(.016); for (const k of ORDER) { G.arms.pick(k, true); G.arms.root.visible = true; G.arms.draw(R, .016); } G.fx.clear(); G.fx.L.length = 0; G.props.clear(); G.view.begin(); G.view.end(); }

// ---------- game services used by the modules
G.snd = (n, o) => G.audio.play(n, o);
const dustColors = [[.30, .31, .18], [.50, .43, .28], [.52, .30, .19], [.32, .32, .33], [.58, .52, .47], [.40, .40, .30], [.30, .24, .17], [.58, .56, .52], [.79, .63, .40]];
G.soil = p => dustColors[G.soilAt(p.x, -p.z)] || [.45, .38, .3];
G.score = (n, m = 1) => { G.pts += Math.round(n * m); G.hud.score(G.pts, G.mult); };
G.hurt = (d, from, k) => { const p = G.pl; if (p.dead || G.god || G.state !== 'play' || G.mode?.id === 'walk' || G.mode?.id === 'ffa' || G.slow > 0) return; const a = Math.min(p.armor, d * .6); p.armor -= a; p.hp -= d - a; p.hurtT = 0; p.shake = Math.min(1, p.shake + d * .016); G.taken += d; G.hud.damage(from); G.snd('hurt', { v: .75 }); if (p.hp <= 0) { p.hp = 0; p.dead = true; G.deadT = 2.3; G.by = k; G.snd('down', { v: .5, r: .6 }); } };
const NAME = { sentry: 'a Sentry', bite: 'a Hound', drone: 'a Drone', warden: 'the Warden', rocket: 'the Warden', stomp: 'the Warden', fall: 'the fall', self: 'your own frag grenade' };
// o.foe: enemy rocket; o.frag: fragmentation grenade (o.n / o.at: ground normal and point for scorch and dust; o.soil: dirt colour)
G.blast = (p, r, d, o = {}) => {
  const up = V(p.x, p.y + .35 * K, p.z);
  if (o.frag) { G.fx.frag(p, r, { n: o.n, at: o.at, soil: o.soil }); G.snd('frag', { v: 1, p, ref: 28, rev: .5 }); }
  else { G.fx.explode(p, r * 1.15, { n: o.n }); G.snd('boom', { v: 1, p, ref: 26, rev: .5 }); }
  if (!o.foe) {
    let n = 0, k = 0;
    for (const e of G.army.list.slice()) { const c = V(e.p.x, e.p.y + KIND[e.k].chest, e.p.z), L = c.distanceTo(p); if (L > r + .4 * K || !G.solid.see(up, c)) continue; n++; if (G.army.damage(e, d * (1 - .7 * L / r), { w: 'blast', push: (6 * (1 - L / r) + 1) * K, d: c.sub(p).normalize() })) k = 1; }
    if (o.frag && G.army.list.length) { // shrapnel: steel splinters fly past the blast radius but stop at walls
      const o0 = V(p.x, p.y + .2 * K, p.z), range = r * 1.8, hit = new Map();
      for (let i = 0; i < 40; i++) {
        const a = Math.random() * 6.283, y = Math.random() * 1.25 - .3, q = Math.sqrt(Math.max(0, 1 - y * y)), dir = V(Math.cos(a) * q, y, Math.sin(a) * q);
        const w = G.solid.ray(o0, dir, range), e = G.army.hitscan(o0, dir, w ? w.t : range, null, .08 * K);
        if (e) hit.set(e.e, (hit.get(e.e) || 0) + 22 * (1 - .45 * e.t / range));
      }
      for (const [e, dm] of hit) { n++; if (G.army.damage(e, dm, { w: 'shrapnel', push: .8 * K, d: e.p.clone().sub(p).normalize() })) k = 1; }
    }
    if (n) G.hud.hit(k ? 2 : 0);
  }
  const q = G.pl.chest(V()), L = q.distanceTo(p); if (L < r && G.solid.see(up, q)) G.hurt(d * (1 - L / r) * (o.foe ? 1 : .22), p, o.foe ? 'rocket' : 'self'); G.pl.shake = Math.min(1, G.pl.shake + .9 * clamp(1 - L / (r * 4), 0, 1));
};
G.collect = k => { const p = G.pl, A = G.arms; if (k === 'med') { if (p.hp >= 100) return false; p.hp = Math.min(100, p.hp + 30); G.hud.feed('First aid <b>+30</b>'); } if (k === 'armor') { if (p.armor >= 100) return false; p.armor = Math.min(100, p.armor + 50); G.hud.feed('Armour <b>+50</b>'); } if (k === 'ammo') { if (!A.give(.8)) return false; G.hud.feed('Ammo'); } if (k === 'nade') { if (A.nades >= 4) return false; A.nades++; G.hud.weapon(A); G.hud.feed('Frag grenade'); } G.snd('pick', { v: .5 }); return true; };
G.army = null; const LAST = {}; G.onKillBase = (e, o) => { G.kills++; G.streakT = 4.5; G.mult = Math.min(5, 1 + Math.floor((G.streak = (G.streak || 0) + 1) / 3)); const c = o.crit ? 1.5 : 1, n = Math.round(KIND[e.k].pts * c) * G.mult; G.score(n); if (G.army.quiet) return; G.hud.feed(`${KIND[e.k].n}${o.part === 'head' ? ' headshot' : o.part === 'core' ? ' core hit' : ''} <b>+${n}</b>`); const p = V(e.p.x, e.p.y, e.p.z), hp = G.pl.hp, x = Math.random(); if (e.k === 'warden') { for (const [i, k] of ['med', 'armor', 'ammo'].entries()) G.props.drop(k, V(p.x + (i - 1) * K, p.y + .5 * K, p.z)); } else if (x < (hp < 55 ? .40 : .12)) G.props.drop('med', p); else if (x < .62) { const a = G.arms.am[G.arms.cur]; if (x < (a.r < 60 ? .62 : .34)) G.props.drop('ammo', p); } else if (x > .95) G.props.drop('armor', p); else if (x > .89) G.props.drop('nade', p); };
G.onKill = G.onKillBase;
function playerEvent(n, o) { const p = G.pl, soil = G.soil(p.p), hard = p.code === 1 || p.code === 2, fx = G.fx, f = V(); if (n === 'step' || n === 'land') { let s = 's_hard'; if (p.code === 7) {
    const k = G.soilAt(p.p.x, -p.p.z);
    s = k === SURFACE.soil || k === SURFACE.sand ? 's_grit' : k === SURFACE.asphalt || k === SURFACE.paver || k === SURFACE.conc ? 's_hard' : 's_grass';
  } else if (p.code === 1) s = 'clank'; const in_ = G.roof ? .25 : 0; G.snd(s, { v: n === 'land' ? .6 : p.crouch ? .10 : p.sprint ? .34 : .22, r: 1, j: .1, rev: in_ }); f.set(p.p.x, p.p.y, p.p.z).addScaledVector(p.v, .06); if (n === 'step') { if (!p.crouch && !hard && fx) fx.foot(f, soil, p.sprint ? 2 : 1, p.sprint ? 1.15 : .75, p.v); } else { G.snd('land', { v: clamp(o.hit * SCALE * .07, .1, .8) }); const k = clamp(o.hit * .09, .35, 1.3); if (fx) { if (hard) fx.foot(f, [.62, .6, .56], 3, k * 1.1, p.v); else { fx.foot(f, soil, 6, k * 1.5, p.v); if (k > .6) fx.dust(f, soil, 3, k * 1.3); } } if (o.drop > 4.6 * K) G.hurt((o.drop - 4.6 * K) * 11 * SCALE, null, 'fall'); } } else if (n === 'slide') { G.snd('s_grit', { v: .8, r: .55 }); if (fx) { fx.foot(f, hard ? [.62, .6, .56] : soil, 4, 1.3, p.v); if (p.slide > .2) fx.dust(f, hard ? [.62, .6, .56] : soil, 2, 1.2); } } }

// ---------- input
const I = { k: new Set(), dx: 0, dy: 0, fire: false, press: false, ads: false, wheel: 0, tap: new Set(), mx: 0, tf: 0, ts: 0, tsp: false }, clearIn = () => { I.k.clear(); I.tap.clear(); I.fire = I.press = I.ads = false; I.dx = I.dy = I.wheel = I.tf = I.ts = 0; I.tsp = false; };
let locked = false, everLocked = false, free = false, want = false;
const lock = () => { if (TOUCH || free || G.hold || G.offerOpen) return; want = true; try { const r = canvas.requestPointerLock({ unadjustedMovement: false }); r?.catch?.(noLock); } catch { noLock(); } };
let lockTry = 0; function noLock() { if (!want || G.state !== 'play' || G.mapOn || G.offerOpen) return; if (everLocked || lockTry < 1) { lockTry++; setTimeout(() => { if (G.state === 'play' && !document.pointerLockElement && !G.mapOn && !G.offerOpen && lockTry < 6) lock(); else if (!document.pointerLockElement && G.state === 'play' && !G.mapOn && !G.offerOpen) halt(); }, everLocked ? 700 : 250); return; } free = true; G.hud.e.nolock.hidden = false; G.hud.e.nolock.textContent = 'This window does not allow mouse capture. Move the mouse to look, and push it to the edge to keep turning. For full control, open the game in its own tab.'; setTimeout(() => G.hud.e.nolock.hidden = true, 9000); }
document.addEventListener('pointerlockchange', () => { locked = document.pointerLockElement === canvas; if (locked) { everLocked = true; lockTry = 0; } else if (G.state === 'play' && !G.mapOn && !G.offerOpen && !G.leaving) halt(); });
document.addEventListener('pointerlockerror', () => noLock());
addEventListener('mousemove', e => { if (G.state !== 'play' || G.mapOn || G.offerOpen) return; I.mx = e.clientX / innerWidth; if (locked || free) { const l = 220; I.dx += clamp(e.movementX, -l, l); I.dy += clamp(e.movementY, -l, l); } });
canvas.addEventListener('mousedown', e => { if (G.state !== 'play' || TOUCH || G.offerOpen) return; e.preventDefault(); canvas.focus(); if (!locked && !free) { lock(); return; } if (e.button === 0) { I.fire = I.press = true; } if (e.button === 2) I.ads = true; });
addEventListener('mouseup', e => { if (e.button === 0) I.fire = false; if (e.button === 2) I.ads = false; }); addEventListener('contextmenu', e => { if (G.state === 'play') e.preventDefault(); });
canvas.addEventListener('wheel', e => { if (G.state === 'play' && !G.offerOpen) { e.preventDefault(); I.wheel = Math.sign(e.deltaY); } }, { passive: false });
const GAMEKEYS = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight', 'KeyC', 'KeyR', 'KeyE', 'KeyG', 'KeyV', 'KeyQ', 'KeyM', 'KeyP', 'Tab', 'Digit1', 'Digit2', 'Digit3', 'Digit4', 'Escape']);
addEventListener('keydown', e => { if (e.code === 'Escape' && document.querySelector('.board[data-sheet]:not([hidden])')) { closeSheet(); return; } if (G.state === 'pause' && (e.code === 'KeyP' || e.code === 'Escape') && !e.repeat) { if (e.code === 'KeyP') resume(); return; } if (G.state !== 'play') return;
  if (G.mp?.offer) { // loot preview: keyboard shortcuts for take / swap / leave
    if (GAMEKEYS.has(e.code) && !e.ctrlKey && !e.metaKey) e.preventDefault();
    if (e.repeat) return;
    if (e.code === 'Escape') G.mp.cancelOffer();
    else if (e.code === 'Enter' || e.code === 'KeyE') G.mp.offerPrimary();
    else if (/^Digit[1-4]$/.test(e.code)) G.mp.offerSlot(Number(e.code.slice(5)) - 1);
    return;
  }
  if (GAMEKEYS.has(e.code) && !e.ctrlKey && !e.metaKey) e.preventDefault(); if (e.repeat) return; if (e.code === 'KeyM' || e.code === 'Tab') return openMap(!G.mapOn); if (G.mapOn) { if (e.code === 'Escape') openMap(false); return; } if (e.code === 'KeyP' || (e.code === 'Escape' && !locked)) return halt(); I.k.add(e.code); I.tap.add(e.code); });
addEventListener('keyup', e => I.k.delete(e.code)); addEventListener('blur', () => { clearIn(); if (G.state === 'play' && !DEV) halt(); }); document.addEventListener('visibilitychange', () => { if (document.hidden && G.state === 'play' && !DEV) halt(); });
function openMap(on) { if (!G.pl || G.state !== 'play') return; G.mapOn = on; clearIn(); $('#map').hidden = !on; if (on) { G.hud.bigmap(); document.exitPointerLock?.(); } else lock(); }
$('#map').addEventListener('click', e => { if (G.mode?.id === 'walk' && e.target.tagName === 'CANVAS') { const [x, y] = G.hud.mapPos(e), N = G.nav; let b = -1; for (const z of [gz(x, y), gz(x, y) + 4]) { const a = N.at(x, y, z, 14); if (a >= 0 && (b < 0 || Math.hypot(N.X(a) - x, N.Y(a) - y) < Math.hypot(N.X(b) - x, N.Y(b) - y) - .5)) b = a; } if (b >= 0) { fade(() => { G.pl.put(N.X(b), N.Z[b] + .1, -N.Y(b)); G.W.F.last = null; }); openMap(false); } } else if (e.target.tagName !== 'CANVAS' || G.mode?.id !== 'walk') openMap(false); });
// touch controls
function touchUI() { const T = $('#touch'), B = [['fire', 'Fire', 92, 26, 118], ['ads', 'Aim', 62, 134, 84], ['jump', 'Jump', 62, 30, 226], ['reload', 'Reload', 58, 134, 160], ['nade', 'Frag', 58, 206, 100], ['use', 'Use', 58, 206, 172], ['low', 'Low', 58, 104, 236], ['swap', 'Gun', 58, 278, 128]]; for (const [id, t, s, r, b] of B) { const e = document.createElement('button'); e.textContent = t; e.dataset.b = id; e.style.cssText = `width:${s}px;height:${s}px;right:${r}px;bottom:${b}px`; T.append(e); } const st = T.querySelector('.st'), kn = st.firstElementChild, P = new Map(); for (const [id, t, x] of [['pause', 'II', 14], ['map', 'Map', 70]]) { const e = document.createElement('button'); e.textContent = t; e.dataset.b = id; e.style.cssText = `width:46px;height:46px;right:${x}px;top:12px`; T.append(e); }
  const btn = (id, on, e) => { e?.classList.toggle('on', on); if (id === 'fire') { I.fire = on; if (on) I.press = true; } else if (id === 'ads') { if (on) I.ads = !I.ads; e?.classList.toggle('on', I.ads); } else if (id === 'use') on ? I.k.add('KeyE') : I.k.delete('KeyE'); else if (id === 'low') on ? I.k.add('KeyC') : I.k.delete('KeyC'); else if (id === 'swap') { if (on) I.wheel = 1; } else if (on) { if (id === 'pause') halt(); else if (id === 'map') openMap(true); else I.tap.add({ jump: 'Space', reload: 'KeyR', nade: 'KeyG' }[id]); } };
  T.addEventListener('pointerdown', e => { e.preventDefault(); T.setPointerCapture?.(e.pointerId); const b = e.target.closest('button'); if (b) { btn(b.dataset.b, true, b); P.set(e.pointerId, { b, id: b.dataset.b, x: e.clientX, y: e.clientY, look: b.dataset.b === 'fire' }); return; } if (e.clientX < innerWidth * .42) { P.set(e.pointerId, { mv: true }); mv(e); } else P.set(e.pointerId, { look: true, x: e.clientX, y: e.clientY }); });
  const mv = e => { const r = st.getBoundingClientRect(), x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2), l = Math.max(1, Math.hypot(x, y)); I.ts = x / l; I.tf = -y / l; I.tsp = -y > 1.05; kn.style.transform = `translate(${x / l * 41}px,${y / l * 41}px)`; };
  T.addEventListener('pointermove', e => { const q = P.get(e.pointerId); if (!q) return; if (q.mv) mv(e); else if (q.look) { I.dx += (e.clientX - q.x) * 2.1; I.dy += (e.clientY - q.y) * 2.1; q.x = e.clientX; q.y = e.clientY; } }); const end = e => { const q = P.get(e.pointerId); if (!q) return; P.delete(e.pointerId); if (q.b) btn(q.id, false, q.b); if (q.mv) { I.tf = I.ts = 0; I.tsp = false; kn.style.transform = ''; } }; T.addEventListener('pointerup', end); T.addEventListener('pointercancel', end); document.querySelector('#slots').addEventListener('pointerdown', e => { const n = parseInt(e.target.textContent); if (n >= 1 && n <= ORDER.length && e.target.tagName === 'SPAN') I.tap.add('Digit' + n); }); document.body.classList.add('tch'); }

// ---------- one simulation step
const _r = V(), turn = new THREE.Vector2();
function step(dt) {
  turn.set(0, 0);
  if (G.mode.id === 'ffa') {
    if (G.mp.retry || !G.mp.playing) { clearIn(); G.hud.update(dt); return; }
    G.mp.before.copy(G.pl.p);
  }
  const p = G.pl, A = G.arms, walk = G.mode.id === 'walk' || G.mode.id === 'ffa', k = I.k, has = (...c) => c.some(q => k.has(q)) ? 1 : 0; G.time += dt; if (G.slow > 0) { G.slow -= dt; dt *= .35; }
  // look
  const zf = C.fov / vfov(), s = .0021 * opt.sens * (A.a > .5 ? Math.max(.12, zf) : 1); if (free && !TOUCH) { const e = I.mx; if (e < .07) I.dx -= (0.07 - e) * 220; if (e > .93) I.dx += (e - .93) * 220; }
  if (!p.dead) {
    const pitch = p.pitch;
    p.yaw -= I.dx * s; p.pitch = clamp(pitch - I.dy * s * (opt.inv ? -1 : 1), -1.5, 1.5);
    // Only the applied look input moves the image. Ignore recoil, shake and spawn changes.
    if (opt.motionBlur && post.on && !I.ads && !A.a && (I.dx || I.dy)) {
      turn.set(-I.dx * s * Math.cos(p.pitch), pitch - p.pitch);
    }
  }
  const hold = !!G.mp?.offer;
  const f = hold ? 0 : has('KeyW', 'ArrowUp') - has('KeyS', 'ArrowDown') + I.tf, sd = hold ? 0 : has('KeyD', 'ArrowRight') - has('KeyA', 'ArrowLeft') + I.ts, ads = !hold && I.ads, fire = !hold && I.fire; G.use = !hold && k.has('KeyE');
  p.update(dt, { f: clamp(f, -1, 1), s: clamp(sd, -1, 1), jump: !hold && I.tap.has('Space'), crouch: !hold && k.has('KeyC'), sprint: !hold && (has('ShiftLeft', 'ShiftRight') || I.tsp) && !fire && !ads, ads, slow: walk ? 1.12 : 1 });
  for (const c of G.props.cyls()) push(c.x, c.z, c.r, c.y0, c.y1); for (const c of G.loot?.cyls() || []) push(c.x, c.z, c.r, c.y0, c.y1); for (const e of G.army.list) if (e.k !== 'drone' && e.st !== 'leap') push(e.p.x, e.p.z, (e.k === 'warden' ? .85 : .42) * K, e.p.y, e.p.y + 1.6 * K);
  if (G.mode.id === 'ffa') G.mp.collide(p);
  if (!walk && !p.dead && p.hurtT > 6 && p.hp < 50) p.hp = Math.min(50, p.hp + dt * 7);
  p.cam(C, opt.bob ? 1 : 0, G.time);
  const n = hold ? undefined : I.tap.has('Digit1') ? 0 : I.tap.has('Digit2') ? 1 : I.tap.has('Digit3') ? 2 : I.tap.has('Digit4') ? 3 : undefined; A.update(dt, hold || p.dead ? {} : { fire, press: I.press, ads, reload: I.tap.has('KeyR'), slot: n, wheel: I.wheel, last: I.tap.has('KeyQ'), nade: I.tap.has('KeyG'), melee: I.tap.has('KeyV'), dx: I.dx, dy: I.dy }); p.cam(C, opt.bob ? 1 - A.a * .85 : 0, G.time);
  const z = 1 + (A.w.zoom - 1) * (A.a * A.a * (3 - 2 * A.a)), fv = vfov() * z * (1 + (p.sprint && opt.bob ? .05 : 0)); C.fov += (fv - C.fov) * (1 - Math.exp(-dt * 16)); if (Math.abs(fv - C.fov) < .02) C.fov = fv; C.updateProjectionMatrix(); C.updateMatrixWorld(); G.char.update(dt, p); if (G.avatar) devRemote(G, dt); if (G.mode.id === 'ffa') G.mp?.sync(dt);
  I.dx = I.dy = I.wheel = 0; I.press = false; I.tap.clear();
  // world
  G.army.update(dt); G.mode.update(dt); crates(dt, walk); G.props.update(dt, G.time); G.loot?.update(dt); if ((G.streakT -= dt) <= 0 && G.mult > 1) { G.mult = 1; G.streak = 0; G.hud.score(G.pts, 1); } G.view.begin(); G.army.draw(); G.view.step(dt, G.solid); G.view.end(); G.fx.update(dt, C, G.solid); const g = G.rain.roof(p.p.x, p.p.z); G.roof = g > p.p.y + 2 * K; G.tornado.update(dt, C); { const T = G.tornado, px = T.prox(p.p), dx = T.p.x - C.position.x, dy = T.p.y + 6 - C.position.y, dz = T.p.z - C.position.z, L = Math.hypot(dx, dy, dz) || 1; _r.set(1, 0, 0).applyQuaternion(C.quaternion); G.audio.loop('tw', 'wind', px * px * 1.15, clamp((dx * _r.x + dy * _r.y + dz * _r.z) / L * .8, -1, 1), .62 + px * .75, 'sfx'); } if (G.sky.m.rain) { G.rain.u.uWind.value = gustAt(G.time) * 2.3; { const fl = G.tornado.flowAt(p.p.x, p.p.y, p.p.z);
  if (fl && !p.dead) { const grip = fl[3], lift = fl[5];
    if (p.on && lift > 8.2) { p.on = false; p.air = 0; p.v.y = Math.max(p.v.y, lift * .5); p.p.y += .03 * K; }
    const bk = 1 - Math.exp(-dt * (p.on ? grip * 3.4 : grip * 17));
    p.v.x += (fl[0] - p.v.x) * bk; p.v.z += (fl[2] - p.v.z) * bk;
    if (!p.on) p.v.y += (fl[1] - p.v.y) * Math.min(1, bk * 1.5);
    if (!p.on && grip > .22) { p.tumble = -1.05 * grip; p.shake = Math.max(p.shake, grip * .8); }
    else if (grip > .45) p.shake = Math.max(p.shake, grip * .45); }
  const px = G.tornado.prox(p.p);
  if (px > .4 && (G.twT = (G.twT || 0) - dt) < 0) { G.twT = 4; G.hud.say('🌪 Tornado', 'move away!', 3); } } G.rain.update(dt, C, G.fx); G.debris.update(dt, C, G.time); if ((G.thT = (G.thT ?? 4) - dt) < 0) { G.thT = 2.5 + Math.random() * 5.5; G.sky.strike(); if (Math.random() < .7) setTimeout(() => G.sky.strike(), 90 + Math.random() * 240); G.audio.thunder(); const R = Math.random() < .35 ? 26 : 80, ax = C.position.x + (Math.random() - .5) * R, az = C.position.z + (Math.random() - .5) * R, ay = 34 + Math.random() * 14, gy = G.solid.floor(ax, ay, az, 90).y; G.fx.lightning(V(ax, ay, az), V(ax + (Math.random() - .5) * 9, gy, az + (Math.random() - .5) * 9));
    if (Math.random() < .3) {
      const bx = ax + (Math.random() * 2 - 1) * 14, bz = az + (Math.random() * 2 - 1) * 14;
      G.fx.lightning(V(bx, ay + 6, bz), V(bx, G.solid.floor(bx, ay, bz, 90).y, bz));
    }
  } }
  G.audio.listen(C, _r.set(1, 0, 0).applyQuaternion(C.quaternion)); G.audio.update(dt, { roof: G.roof, breeze: wind.strength.value }); drones(); if (!walk && p.hp < 30 && !p.dead) { if ((G.hb = (G.hb || 0) - dt) < 0) { G.hb = .95; G.snd('beat', { v: .6, j: 0 }); } }
  G.hud.update(dt); G.playT += dt; if (p.dead && G.mode.id !== 'ffa' && (G.deadT -= dt) <= 0) G.finish(false);
}
function push(x, z, r, y0, y1) { const p = G.pl; if (p.p.y > y1 - .05 * K || p.p.y + p.h < y0) return; const dx = p.p.x - x, dz = p.p.z - z, L = Math.hypot(dx, dz), m = r + .30 * K; if (L < m && L > 1e-4) { const k = (m - L) / L; if (!G.solid.hits(p.p.x + dx * k, p.p.y + .46, p.p.z + dz * k, .28 * K, Math.max(.6 * K, p.h - .46))) { p.p.x += dx * k; p.p.z += dz * k; } } }
function crates(dt, walk) { if (walk) return; let c = null; const p = G.pl.p; for (const q of G.props.crates) if (q.cd <= 0 && Math.hypot(q.p.x - p.x, q.p.z - p.z) < 1.9 * K && Math.abs(q.p.y - p.y) < 1.4 * K) c = q; const relay = G.mode.st === 'go' && G.mode.p && Math.hypot(G.mode.p.x - p.x, G.mode.p.z - p.z) < 2.6 * K; if (c && !relay) { const A = G.arms; G.hud.ask('E', 'Restock ammo'); if (G.use && !G.pl.dead) { c.cd = 40; A.give(2); A.nades = Math.min(4, Math.max(2, A.nades + 1)); G.pl.hp = Math.min(100, G.pl.hp + 25); A.reload(); G.hud.weapon(A); G.hud.feed('Restocked'); G.snd('refill', { v: .6 }); G.hud.ask(); } } else if (!relay) G.hud.ask(); }
// the nearest drone and the Warden carry a looping sound
function drones() { let b = null, w = null; for (const e of G.army.list) { if (e.k === 'drone' && (!b || e.d < b.d)) b = e; if (e.k === 'warden') w = e; } const f = (e, id, n, v, r) => { let g = 0, pan = 0; if (e) { const dx = e.p.x - C.position.x, dy = e.p.y - C.position.y, dz = e.p.z - C.position.z, L = Math.hypot(dx, dy, dz) || 1; g = v / (1 + (L / (7 * K)) ** 1.6); pan = (dx * _r.x + dy * _r.y + dz * _r.z) / L * .8; } G.audio.loop(id, n, g, pan, r, 'sfx'); }; f(b, 'dr', 'hum', .22, 1 + (b ? b.v.length() * .03 * SCALE : 0)); f(w, 'wd', 'servo', .4, 1 + (w ? w.sp * .1 * SCALE : 0)); }
function draw(dt) { G.time2 = (G.time2 || 0) + dt; G.sky.tick(G.time2); G.W.U.time.value = G.time2;
  const frustum = G.W.F.update(C);
  G.W.updateVehicles(frustum);
  post.size(ql);
  if (post.on) {
    post.begin(); R.render(G.S, C); G.tris = R.info.render.triangles; G.calls = R.info.render.calls;
    if ((G.state === 'play' || G.state === 'pause') && G.mode) G.arms.draw(R, dt, true);
    post.end(dt, G.time2, C, G.state === 'play' && G.mode && !G.mapOn && !G.pl.dead ? turn : null);
    turn.set(0, 0);
  }
  else { R.clear(); R.render(G.S, C); G.tris = R.info.render.triangles; G.calls = R.info.render.calls; if ((G.state === 'play' || G.state === 'pause') && G.mode) G.arms.draw(R, dt); } }

// ---------- loop
let last = 0, fpsN = 0, fpsT = 0; const cap = $('#cap'); let sh = 0, st = 0;
function loop(now) {
  requestAnimationFrame(loop); if (DEV && G.hold) return; const raw = (now - last) / 1000; last = now; const dt = clamp(raw, 0, .05);
  if (G.state === 'play' && G.mode && !G.mapOn) { step(dt); } else if (G.state === 'menu') fly(dt); draw(G.state === 'pause' || G.mapOn ? 0 : dt);
  // Reveal the canvas only after the first complete menu frame. Loading renders stay hidden.
  if (canvas.style.visibility !== 'visible') revealMenu();
  tune(raw);
  fpsN++; fpsT += raw; if (fpsT > .5) { if (opt.fps) $('#fps').textContent = `${Math.round(fpsN / fpsT)} fps${document.querySelector('.bld') ? ' · ' + document.querySelector('.bld').textContent : ''}`; fpsN = fpsT = 0; }
}
function tune(raw) { if (opt.gfx !== 'auto' || raw > .25 || document.hidden || G.state === 'load') return; qt += raw; qn++; if (qt < 1.0) return; const f = qn / qt; qt = qn = 0; if (f < 43 && ql < Q.length - 1) { quality(ql + 1); qg = -10; } else if (f > 57.5 && ql > 1 && ++qg > 10) { qg = 0; quality(ql - 1); } }
function fly(dt) { const S = SHOTS[sh]; st += dt; const t = clamp(st / S[4], 0, 1), e = t * .9 + .1 * (t * t * (3 - 2 * t)), L = (a, b) => V(a[0] + (b[0] - a[0]) * e, a[2] + (b[2] - a[2]) * e, -(a[1] + (b[1] - a[1]) * e)); C.position.copy(L(S[0], S[1])); C.up.set(0, 1, 0); C.lookAt(L(S[2], S[3])); const w = innerWidth, b = w > 700 ? Math.min(470, w) : 0; C.fov = 52; if (b) C.setViewOffset(w, innerHeight, -b / 2, 0, w, innerHeight); else C.clearViewOffset(); C.updateProjectionMatrix(); if (cap.textContent !== S[5]) cap.textContent = S[5]; const o = st > S[4] - .6 || st < .15 ? 1 : 0; if (fly.o !== o) { fly.o = o; $('#fade').style.opacity = o; cap.style.opacity = 1 - o; } if (st > S[4]) { st = 0; sh = (sh + 1) % SHOTS.length; } G.view.begin(); G.view.end(); G.fx.update(dt, C, G.solid); G.tornado.update(dt, C); G.audio.loop('tw', 'wind', 0, 0, 1, 'sfx'); if (G.sky.m.rain) { G.rain.update(dt, C, G.fx); G.rain.u.uWind.value = gustAt(G.time2 || 0) * 2.3; G.debris.update(dt, C, G.time2 || 0); } }
function fade(f) { const e = $('#fade'); e.style.opacity = 1; setTimeout(() => { f(); e.style.opacity = 0; }, 260); }

// ---------- flow between screens
const boards = ['menu', 'pause', 'end'];
function mainMenuVisible() { return G.state === 'menu' && loader.hidden && !$('#menu').hidden && !document.hidden; }
function board(n) {
  for (const b of boards) $('#' + b).hidden = b !== n;
  closeSheet(true);
  if (n !== 'menu') G.audio.menuMusic(false);
}
function menu(stay) { G.state = 'menu'; G.leaving = true; document.exitPointerLock?.(); G.leaving = false; G.mapOn = false; $('#map').hidden = true; G.hud.show(false); $('#touch').hidden = true; G.army.clear(); G.props.clear(); G.loot?.clear(); G.fx.clear(); G.char.root.visible = false; G.avatar && G.avatar.hide(); G.mp?.toMenu(!!stay); G.mode = null; board('menu'); cap.hidden = false; st = 0; fly.o = -1; $('.menu-info').hidden = false; selectItem(items[0]); G.audio.stopLoops(); G.audio.menuMusic(!stay && mainMenuVisible()); G.audio.hush(document.hidden); sync(); }
function start(mode = opt.mode, cp = 0) { // cp: relay to continue from
  $('#again').hidden = mode === 'ffa';
  store.set('opt', opt); G.audio.start(); G.audio.hush(false); const target = mode === 'ffa' ? (G.mp?.mood || opt.mood) : opt.mood;
  const go = () => { mood(target); const p = G.pl, S = START[mode] || START.walk; C.clearViewOffset(); G.dif = { ...DIFF[opt.diff] }; G.army.clear(); G.army.kills = 0; Object.assign(G.army.dif, { dmg: G.dif.dmg, hp: G.dif.hp, tok: G.dif.tok, aim: G.dif.aim, sp: G.dif.sp }); G.props.clear(); G.fx.clear(); p.reset(); G.char.reset(); G.slow = 0; let [x, y, z, h] = S; if (mode === 'relay' && cp > 0) { const q = Math.floor(cp); [x, y, z] = RELAYS[cp % 1 ? q : q - 1].at; h = cp % 1 ? 90 : Math.atan2(-(RELAYS[q].at[0] - x), RELAYS[q].at[1] - y) / D; } if (mode === 'ffa') { if (G.mp?.spawn) { const q = G.mp.spawn; x = q.x; y = q.y; z = q.z; h = q.yaw / D; } p.put(x, y + .1, z, h * D); } else { const a = G.nav.at(x, y, z, 8); p.put(G.nav.X(a), G.nav.Z[a] + .1, -G.nav.Y(a), h * D); } p.hp = 100; p.armor = mode === 'hold' ? 50 : cp > 2 ? 50 : 0; if (!cp) { G.pts = 0; G.kills = 0; G.playT = 0; G.taken = 0; G.cp = 0; } G.mult = 1; G.streak = 0; G.streakT = 0; const sc = [G.arms.shots, G.arms.hits, G.arms.heads]; G.arms.reset(mode === 'ffa' ? { own: ['pistol'], first: 'pistol' } : {}); if (cp) [G.arms.shots, G.arms.hits, G.arms.heads] = sc; G.arms.off = false; G.nav.flush(p.p.x, -p.p.z, p.p.y); C.fov = vfov(); clearIn(); G.W.F.last = null; G.hud.e.ask.hidden = true; G.hud.e.feed.innerHTML = ''; G.hud.zn = ''; G.hud.c = {}; G.hud.sayT = 0; G.state = 'play'; G.mode = mode === 'relay' ? new RelayRun(G, cp) : mode === 'hold' ? new HoldOut(G) : mode === 'ffa' ? new MpMatch(G, G.mp?.info) : new Walk(G); G.hud.show(true); G.hud.weapon(G.arms); G.hud.score(mode === 'walk' || mode === 'ffa' ? null : G.pts, 1); $('#touch').hidden = !TOUCH; if (mode !== 'walk') G.snd('bell', { v: .35, rev: .6 }); };
  board(null); cap.hidden = true; $('#fade').style.opacity = 0; if (G.sky.name !== target) { G.mode = null; $('#fade').style.opacity = 1; setTimeout(() => { go(); $('#fade').style.opacity = 0; }, 80); } else go(); G.state = 'play'; lockTry = 0; lock(); if (!TOUCH) canvas.focus(); }
function halt() { if (G.state !== 'play' || !G.mode) return; G.state = 'pause'; clearIn(); G.mp?.cancelOffer?.(); G.leaving = true; document.exitPointerLock?.(); G.leaving = false; $('#touch').hidden = true; board('pause'); G.audio.hush(true); const T = { relay: 'Relays only count down while you stand near them. Clear the ground first.', hold: 'Blue squares on the small map are supply crates. Each refills after 40 seconds.', walk: 'Press M for the map and click any place to go there.', ffa: 'Free-for-all: first to 30 kills wins. Dead players respawn after 3 seconds with brief spawn protection.' }; $('#ptip').textContent = T[G.mode.id]; $('#resume').focus({ preventScroll: true }); }
function resume() { if (G.state !== 'pause') return; board(null); G.state = 'play'; G.audio.hush(false); $('#touch').hidden = !TOUCH; clearIn(); lockTry = 0; lock(); if (!TOUCH) canvas.focus(); }
G.finish = win => { if (G.state !== 'play') return; G.state = 'end'; clearIn(); G.leaving = true; document.exitPointerLock?.(); G.leaving = false; $('#touch').hidden = true; G.hud.show(false); const id = G.mode.id, key = `best.${id}.${opt.diff}`, best = store.get(key, 0), nb = G.pts > best; if (nb) store.set(key, G.pts); const A = G.arms, t = Math.round(G.playT), rel = id === 'relay'; if (!win) G.snd('fail', { v: .6 });
  $('#etitle').textContent = win ? 'Campus secured' : rel ? 'You went down' : `Wave ${G.mode.w}`; $('#etext').textContent = win ? 'All six relays are off and the Warden is scrap. Classes resume Monday.' : `Taken out by ${NAME[G.by] || 'the robots'}.`; const rows = [['Score', G.pts.toLocaleString('en-IN')], ['Best on ' + opt.diff, Math.max(best, G.pts).toLocaleString('en-IN')], ...G.mode.stats(), ['Robots destroyed', G.kills], ['Accuracy', A.shots ? Math.round(A.hits / A.shots * 100) + '%' : '0%'], ['Time', `${t / 60 | 0}:${String(t % 60).padStart(2, '0')}`]]; $('#stats').innerHTML = rows.map(([a, b]) => `<tr><td>${a}</td><td>${b}</td></tr>`).join(''); $('#retry').textContent = win ? 'Play again' : rel && G.cp > 0 ? (G.cp % 1 ? 'Fight the Warden again' : `Continue at ${RELAYS[G.cp].n}`) : 'Try again'; G.retry = win ? 0 : rel ? G.cp : 0; board('end'); $('#retry').focus({ preventScroll: true }); };
// End of a free-for-all match: the server's final standings on the shared end board. The
// retry button returns to the lobby sheet (still in the room) instead of restarting alone.
G.mpEnd = m => {
  if (!['play', 'pause'].includes(G.state) || G.mode?.id !== 'ffa') return;
  G.mapOn = false; $('#map').hidden = true;
  G.state = 'end'; clearIn(); G.leaving = true; document.exitPointerLock?.(); G.leaving = false; $('#touch').hidden = true; G.hud.show(false);
  const rows = m.scores || [], me = G.mp?.id, win = m.winner === me, w = rows.find(r => r.id === m.winner);
  const escH = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  $('#etitle').textContent = win ? 'Victory' : 'Match over';
  $('#etext').textContent = win ? 'You topped the free-for-all.' : `${w ? w.n : 'Nobody'} won the free-for-all.`;
  $('#stats').innerHTML = rows.map((r, i) => `<tr><td>${i + 1}. ${r.id === me ? '<b>' + escH(r.n) + '</b>' : escH(r.n)}</td><td>${r.k} kills · ${r.d} deaths</td></tr>`).join('');
  $('#retry').textContent = 'Back to lobby';
  G.retry = -1;
  board('end'); $('#retry').focus({ preventScroll: true });
};
// ---------- menu controls
// Clicks bubble after navigation. Unlock effects on a gesture, but only play
// the theme if the main list is still on screen.
function unlockMenuAudio(e) {
  if (G.state !== 'menu' || document.hidden || !$('#mp').hidden || !e.isTrusted || e.repeat) return;
  if (G.audio.ctx?.state !== 'running') G.audio.start();
  G.audio.menuMusic(mainMenuVisible());
}
addEventListener('click', unlockMenuAudio);
addEventListener('keydown', unlockMenuAudio);
document.addEventListener('visibilitychange', () => {
  if (G.state !== 'menu') return;
  G.audio.menuMusic(mainMenuVisible());
  G.audio.hush(document.hidden);
});
const items = [...document.querySelectorAll('#main button')];
function selectItem(item) {
  for (const b of items) {
    b.classList.toggle('selected', b === item);
    b.tabIndex = b === item ? 0 : -1;
  }
  item.focus({ preventScroll: true });
}
for (const b of items) {
  b.addEventListener('pointermove', e => { if (e.pointerType === 'mouse' && !b.classList.contains('selected')) selectItem(b); });
  b.addEventListener('click', () => selectItem(b));
}
addEventListener('keydown', e => {
  if (G.state !== 'menu' || $('#menu').hidden || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
  const i = items.indexOf($('#main .selected'));
  const next = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: items.length - 1 }[e.key];
  if (next !== undefined) {
    e.preventDefault();
    selectItem(items[(next + items.length) % items.length]);
  } else if (e.key === 'Enter' && e.target === document.body && !e.repeat) {
    e.preventDefault(); items[i].click();
  }
});

function updateProfile(raw) {
  const name = sanitizeName(raw);
  $('#profile-label').textContent = name;
  $('#profile-name').value = $('#mp-name').value = name;
}
function showRecords() {
  const table = $('#records'); table.replaceChildren();
  for (const d of Object.keys(DIFF)) {
    const row = table.insertRow();
    row.insertCell().textContent = d[0].toUpperCase() + d.slice(1);
    for (const k of ['relay', 'hold']) {
      const score = store.get(`best.${k}.${d}`, 0);
      row.insertCell().textContent = score ? score.toLocaleString('en-IN') : '—';
    }
  }
}
let back = null, opener = null;
function sheet(n) {
  G.audio.menuMusic(false);
  back = boards.find(b => !$('#' + b).hidden);
  opener = document.activeElement;
  if (back) $('#' + back).hidden = true;
  if (n === 'extras') showRecords();
  if (n === 'chars') updateProfile($('#mp-name').value);
  const panel = $('#' + n);
  panel.dataset.sheet = 1; panel.hidden = false; panel.scrollTop = 0;
  const target = panel.querySelector('[aria-checked=true]:not([disabled]), input[type=range], #mp-create, [data-close]');
  target.focus({ preventScroll: true });
}
function closeSheet(silent = false) {
  const panel = document.querySelector('.board[data-sheet]:not([hidden])');
  if (!panel) return;
  if (panel.id === 'chars' || panel.id === 'mp') {
    updateProfile($(panel.id === 'chars' ? '#profile-name' : '#mp-name').value);
    try { localStorage.setItem('sgfps.mpname', $('#mp-name').value); } catch { }
  }
  panel.hidden = true;
  store.set('opt', opt);
  if (!silent && back) {
    const parent = $('#' + back); parent.hidden = false;
    G.audio.menuMusic(mainMenuVisible());
    if (parent.contains(opener)) opener.focus({ preventScroll: true });
    else if (back === 'menu') selectItem($('#main .selected'));
  }
  opener = back = null;
}
$('#profile-name').addEventListener('keydown', e => {
  if (e.key !== 'Enter' || e.isComposing) return;
  e.preventDefault();
  closeSheet();
});
const radio = (id, key, f) => { const g = $('#' + id), B = [...g.querySelectorAll('button')], sel = v => { opt[key] = v; B.forEach(b => { const on = b.dataset.v === v; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; }); }; B.forEach((b, i) => { b.addEventListener('click', () => { sel(b.dataset.v); G.audio?.ok && G.snd('ui', { v: .5 }); f?.(b.dataset.v); }); b.addEventListener('keydown', e => { const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (d) { e.preventDefault(); const n = B[(i + d + B.length) % B.length]; n.focus(); n.click(); } }); }); sel(opt[key]); return sel; };
const PL = { relay: 'Start the relay run', hold: 'Hold out', walk: 'Walk in' }, sync = () => { $('#play').textContent = PL[opt.mode]; $('#menu-weather').textContent = opt.mood; for (const b of $('#diff').children) b.disabled = opt.mode === 'walk'; $('#diff').style.opacity = opt.mode === 'walk' ? .4 : 1; };
radio('mode', 'mode', sync); radio('diff', 'diff'); radio('o-gfx', 'gfx', setGfx); radio('mood', 'mood', v => { sync(); if (G.state === 'menu') { $('#fade').style.opacity = 1; fly.o = 1; setTimeout(() => { if (G.state === 'menu' && opt.mood === v) { mood(v); fly.o = -1; } }, 420); } });
for (const [k, f] of [['sens', v => v.toFixed(2)], ['fov', v => v + '°'], ['master', v => Math.round(v * 100) + '%'], ['music', v => Math.round(v * 100) + '%']]) { const e = $('#o-' + k), o = e.nextElementSibling; e.value = opt[k]; o.textContent = f(+opt[k]); e.addEventListener('input', () => { opt[k] = +e.value; o.textContent = f(opt[k]); if (k === 'master' || k === 'music') G.audio?.set(k, opt[k]); }); }
for (const k of ['inv', 'bob', 'motionBlur', 'fps']) { const e = $('#o-' + k); e.checked = opt[k]; const s = () => { opt[k] = e.checked; if (k === 'fps') $('#fps').hidden = !e.checked; }; e.addEventListener('change', s); s(); }
// characters
const roster = $('#roster');
for (const c of CHARS) { const b = document.createElement('button'); b.type = 'button'; b.className = 'char'; b.dataset.v = c.id; b.setAttribute('role', 'radio'); b.innerHTML = '<img alt=""><span class="tick">Selected</span><span class="meta"><b></b><em></em></span>'; b.querySelector('img').src = cardURL(c); b.querySelector('b').textContent = c.name; b.querySelector('em').textContent = c.tag; roster.append(b); }
const selChar = id => { const c = charById(id); opt.char = c.id; for (const b of roster.children) { const on = b.dataset.v === c.id; b.setAttribute('aria-checked', on); b.tabIndex = on ? 0 : -1; } return c; };
const useChar = id => { const c = selChar(id); store.set('opt', opt); G.char?.load(c.id); G.arms?.useArms(c.arms); };
roster.addEventListener('click', e => { const b = e.target.closest('.char'); if (!b) return; useChar(b.dataset.v); G.audio?.ok && G.snd('ui', { v: .5 }); });
roster.addEventListener('keydown', e => { const B = [...roster.children], d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d) return; e.preventDefault(); const i = Math.max(0, B.indexOf(document.activeElement)), n = B[(i + d + B.length) % B.length]; n.focus(); n.click(); });
selChar(opt.char);
G.mp = new MpSession(G); G.mpStart = () => start('ffa'); G.toMenu = () => fade(menu);
// Loot preview open/close: release the mouse for the overlay's buttons, and lock it again after.
G.offerOpen = false;
G.onOffer = (on, relock = true) => {
  on = !!on; if (G.offerOpen === on) return;
  G.offerOpen = on; clearIn();
  if (on) {
    G.leaving = true; document.exitPointerLock?.(); G.leaving = false;
    $('#touch').hidden = true;
  } else if (relock && G.state === 'play' && G.mp?.playing && !G.mapOn && !G.mp.dead) {
    $('#touch').hidden = !TOUCH; lockTry = 0; lock();
    if (!TOUCH) canvas.focus();
  } else $('#touch').hidden = !TOUCH || G.state !== 'play';
}; $('#mpopen').addEventListener('click', () => { sheet('mp'); G.mp.open(); });
updateProfile($('#mp-name').value);
$('#play').addEventListener('click', () => start()); $('#resume').addEventListener('click', resume); $('#again').addEventListener('click', () => start(G.mode.id)); $('#quit').addEventListener('click', () => { store.set('opt', opt); fade(menu); }); $('#equit').addEventListener('click', () => fade(menu)); $('#retry').addEventListener('click', () => { if (G.retry === -1) { G.retry = 0; fade(() => { menu(true); $('#mpopen').click(); }); } else start(G.mode.id, G.retry); }); document.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => sheet(b.dataset.open))); document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', () => closeSheet()));
document.addEventListener('keydown', e => {
  if (e.code === 'Escape' && !$('#mp').hidden) G.mp.close();
}, true);
if (TOUCH) touchUI();
load().catch(loadError);
