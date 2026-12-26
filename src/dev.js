// test harness: window.shot({x,y,z,yaw,pitch,roll,f|fov}) renders from map coordinates
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { Sky } from './sky.js';
import { Arcane } from './arcane.js';
import { Rain, FX } from './fx.js';
import { Tornado, WindDebris, gustAt } from './tornado.js';
import { gz } from './terrain.js';
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); document.body.appendChild(R.domElement); R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1;
const C = new THREE.PerspectiveCamera(60, 1, .1, 4000), D = Math.PI / 180; let W;
(async () => { W = await buildWorld({ ao: !location.search.includes('noao') }); const S = W.S; W.sky = new Sky(R, S); W.post = new Arcane(R); W.mood = n => { W.sky.set(n); W.post.mood(W.sky.m, W.sky.dir); W.sky.bakeShadow(W.F, S, C); W.setLamps?.(n === 'monsoon' ? 1 : 0); }; W.mood('morning');
  window.info = () => ({ tris: R.info.render.triangles, calls: R.info.render.calls, terr: W.T.tris }); window.ready = true; })().catch(e => { window.err = e.stack || String(e); });
function renderShot(o) { if (o.post) { W.post.size(o.postLv ?? 2); if (W.post.on) { W.post.begin(); R.render(W.S, C); W.post.end(0, 1.5, C); return; } } R.render(W.S, C); }
function stormy(o) {
  if (!W.rain) { W.shim = { floor: (x, y, z) => ({ y: gz(x, -z) }) }; W.rain = new Rain(W.S, W.shim); W.tornado = new Tornado(W.S); W.debris = new WindDebris(W.S); W.stormT = 0; }
  if (W.sky.name !== 'monsoon') W.mood('monsoon');
  const T = W.tornado; T.active = true; W.rain.m.visible = true; W.debris.m.visible = true;
  const tx = o.tx ?? 60, ty = o.ty ?? 20, az = (o.saz ?? 45) * D, dist = o.sd ?? 80, hh = o.sh ?? 7;
  const cx = tx - Math.sin(az) * dist, cy = ty - Math.cos(az) * dist, cz = gz(cx, cy) + hh;
  C.position.set(cx, cz, -cy); C.rotation.set(Math.atan2((o.saim ?? 20) - hh, dist), -az, 0, 'YXZ'); C.updateMatrixWorld();
  T.placeMap(tx, ty);
  for (let i = 0; i < 14; i++) { T.update(.5, C); W.stormT += .5; W.rain.u.uWind.value = gustAt(W.stormT) * 2.3; W.rain.update(.5, C, { add() {} }); W.debris.update(.5, C, W.stormT); }
  T.placeMap(tx, ty); T.update(.4, C);
  if (o.flash) { W.sky.fl = 1; W.sky.u.flash.value = o.flash; }
  if (o.bolt) { if (!W.fx) { W.fx = new FX(W.S); W.fx.env(W.sky); } W.fx.lightning(new THREE.Vector3(T.p.x - 16, T.p.y + 44, T.p.z + 10), new THREE.Vector3(T.p.x - 11, T.p.y, T.p.z + 6)); for (let i = 0; i < 3; i++) W.fx.update(.05, C, W.shim); }
  W.F.q = o.q || 1; W.F.update(C, true); W.lampPool?.(C); renderShot(o);
  return { x: cx, y: cy, z: cz, torn: [T.p.x, -T.p.z, T.p.y], cam: C.position.toArray(), rot: C.rotation.toArray(), k: T.k, uK: T.mats[0].uniforms.uK.value, alpha: T.mats[0].uniforms.uAlpha.value, sky: W.sky.name, fog: W.S.fog && W.S.fog.density, info: window.info() };
}
window.W = () => W; window.shot = o => { const w = o.w || 1280, h = o.h || 720; R.setPixelRatio(1); R.setSize(w, h); C.aspect = w / h; C.fov = o.f ? 2 * Math.atan(h / 2 / (o.f * w / 5472)) / D : o.fov || 60; if (o.box) { const [x0, y0, x1, y1] = o.box; C.setViewOffset(5472, 3078, x0, y0, x1 - x0, y1 - y0); C.aspect = 5472 / 3078; C.fov = 2 * Math.atan(1539 / o.f) / D; } else C.clearViewOffset(); C.updateProjectionMatrix(); if (o.storm) return stormy(o); C.position.set(o.x, o.z, -o.y); C.rotation.set(o.pitch * D, -o.yaw * D, -(o.roll || 0) * D, 'YXZ'); if (o.near !== undefined) C.near = o.near; if (o.mood && o.mood !== W.sky.name) W.mood(o.mood); W.F.q = o.q || 1; W.F.update(C, true); W.lampPool?.(C); renderShot(o); return window.info(); };
