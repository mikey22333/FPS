// test harness: window.shot({x,y,z,yaw,pitch,roll,f|fov}) renders from map coordinates
import * as THREE from 'three';
import { buildWorld } from './world.js';
import { Sky } from './sky.js';
const R = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true }); document.body.appendChild(R.domElement); R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 1;
const C = new THREE.PerspectiveCamera(60, 1, .1, 4000), D = Math.PI / 180; let W;
(async () => { W = await buildWorld({ ao: !location.search.includes('noao') }); const S = W.S; W.sky = new Sky(R, S); W.mood = n => { W.sky.set(n); W.sky.bakeShadow(W.F, S, C); }; W.mood('morning');
  window.info = () => ({ tris: R.info.render.triangles, calls: R.info.render.calls, terr: W.T.tris }); window.ready = true; })().catch(e => { window.err = e.stack || String(e); });
window.W = () => W; window.shot = o => { const w = o.w || 1280, h = o.h || 720; R.setPixelRatio(1); R.setSize(w, h); C.aspect = w / h; C.fov = o.f ? 2 * Math.atan(h / 2 / (o.f * w / 5472)) / D : o.fov || 60; if (o.box) { const [x0, y0, x1, y1] = o.box; C.setViewOffset(5472, 3078, x0, y0, x1 - x0, y1 - y0); C.aspect = 5472 / 3078; C.fov = 2 * Math.atan(1539 / o.f) / D; } else C.clearViewOffset(); C.updateProjectionMatrix(); C.position.set(o.x, o.z, -o.y); C.rotation.set(o.pitch * D, -o.yaw * D, -(o.roll || 0) * D, 'YXZ'); if (o.near !== undefined) C.near = o.near; if (o.mood && o.mood !== W.sky.name) W.mood(o.mood); W.F.q = o.q || 1; W.F.update(C, true); R.render(W.S, C); return window.info(); };
