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
window.W = () => W; window.CAM = () => C; window.REN = () => R;
// window.prof({w,h,levels,reps,ablate,segments}) -> per-quality frame times with readPixels sync (works on real GPUs too; gl.finish does not sync SwiftShader)
window.prof = async o => {
  o = o || {}; const W = window.W(), C = window.CAM(), R = window.REN(), P = W.post, gl = R.getContext();
  const w = o.w || 1920, h = o.h || 1080, reps = o.reps || 3, levels = o.levels || [0, 1, 2, 3, 4, 5, 6];
  const FQ = [1.25, 1, .85, .7, .5, .38, .28], CAP = [.62, .48, .36];
  const px = new Uint8Array(4), sync = () => { R.setRenderTarget(null); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); };
  const med = a => { const s2 = [...a].sort((x, y) => x - y); return Math.round(s2[s2.length >> 1]); };
  const base = { mood: 'monsoon', post: true, x: 50, y: 14, z: 7, yaw: 92, pitch: -10, fov: 58 };
  const bench = (oo, n) => { window.shot(oo); sync(); const ts = []; for (let i = 0; i < n; i++) { const t0 = performance.now(); window.shot(oo); sync(); ts.push(performance.now() - t0); } return { ms: ts.map(v => Math.round(v)), median: med(ts) }; };
  const res = { buffer: [w, h], totals: {}, ablations: {}, segments: null };
  for (const lv of levels) { const bw = lv < 4 ? w : Math.round(w * CAP[lv - 4]), bh = lv < 4 ? h : Math.round(h * CAP[lv - 4]); const r = bench({ ...base, postLv: lv, w: bw, h: bh, q: FQ[lv] }, reps); res.totals['lv' + lv + (lv < 4 ? '-post-' + bw + 'x' + bh : '-direct-' + bw + 'x' + bh)] = r; console.log('prof lv' + lv, r.median + 'ms'); }
  const o2 = { ...base, postLv: 2, w, h, q: FQ[2] };
  if (o.ablate) {
    window.shot(o2); sync();
    const U = P.mF.uniforms, KEYS = ['uAO', 'uFogK', 'uBloom', 'uPoster', 'uInk', 'uCA', 'uPaint'];
    const snap0 = Object.fromEntries(KEYS.map(k => [k, U[k].value])), savedRtB = P.rtB;
    const abl = (name, fn) => { for (const k of KEYS) U[k].value = snap0[k]; P.rtB = savedRtB; if (fn) fn(); res.ablations[name] = bench(o2, reps); console.log('prof abl', name, res.ablations[name].median + 'ms'); };
    abl('base', null); abl('noKuwahara', () => { U.uPaint.value = 0; }); abl('noAO', () => { U.uAO.value = 0; }); abl('noFog', () => { U.uFogK.value = 0; });
    abl('noBloom', () => { U.uBloom.value = 0; P.rtB = null; }); abl('noGradeFX', () => { U.uPoster.value = 0; U.uInk.value = 0; U.uCA.value = 0; });
    abl('mainMinimal', () => { U.uPaint.value = 0; U.uAO.value = 0; U.uFogK.value = 0; U.uBloom.value = 0; U.uPoster.value = 0; U.uInk.value = 0; U.uCA.value = 0; P.rtB = null; });
    for (const k of KEYS) U[k].value = snap0[k]; P.rtB = savedRtB; window.shot(o2); sync();
  }
  if (o.segments !== false) {
    window.shot(o2); sync(); W.F.update(C, true);
    const U = P.mF.uniforms, seg = { scene: [], bloom: [], main: [] }; let tris = 0, calls = 0;
    const camU = () => { U.uTime.value = 1.5; U.nf.value.set(C.near, C.far); C.updateMatrixWorld(); const e = C.matrixWorld.elements, p = C.projectionMatrix.elements; U.uCamPos.value.set(e[12], e[13], e[14]); U.uCamR.value.set(e[0], e[1], e[2]); U.uCamU.value.set(e[4], e[5], e[6]); U.uCamB.value.set(e[8], e[9], e[10]); U.pj.value.set(1/p[0], 1/p[5], p[8]/p[0], p[9]/p[5]); };
    const bloomB = () => { const [b0, b1] = P.rtB; P.q.material = P.mX; P.mX.uniforms.tC.value = P.rt.texture; R.setRenderTarget(b0); R.render(P.sc, P.cam); const blur = (src, dst, dx, dy) => { P.q.material = P.mB; P.mB.uniforms.tC.value = src.texture; P.mB.uniforms.uDir.value.set(dx, dy); R.setRenderTarget(dst); R.render(P.sc, P.cam); }; const tx = 1/b0.width, ty = 1/b0.height; blur(b0, b1, tx, 0); blur(b1, b0, 0, ty); blur(b0, b1, tx*2.2, 0); blur(b1, b0, 0, ty*2.2); U.tB.value = b0.texture; };
    for (let rep = 0; rep < reps; rep++) {
      const t0 = performance.now(); R.info.autoReset = false; R.info.reset(); P.begin(); R.render(W.S, C); sync(); const t1 = performance.now();
      tris = R.info.render.triangles; calls = R.info.render.calls; R.info.autoReset = true;
      bloomB(); sync(); const t2 = performance.now();
      P.q.material = P.mK; P.mK.uniforms.tC.value = P.rt.texture; R.setRenderTarget(P.rtK); R.render(P.sc, P.cam); U.tK.value = P.rtK.texture;
      camU(); P.q.material = P.mF; R.setRenderTarget(null); R.render(P.sc, P.cam); sync(); const t3 = performance.now();
      seg.scene.push(t1-t0); seg.bloom.push(t2-t1); seg.main.push(t3-t2);
    }
    res.segments = { scene: med(seg.scene), bloom: med(seg.bloom), main: med(seg.main), tris, calls };
    console.log('prof segments', JSON.stringify(res.segments));
  }
  return res;
}; window.shot = o => { const w = o.w || 1280, h = o.h || 720; R.setPixelRatio(1); R.setSize(w, h); C.aspect = w / h; C.fov = o.f ? 2 * Math.atan(h / 2 / (o.f * w / 5472)) / D : o.fov || 60; if (o.box) { const [x0, y0, x1, y1] = o.box; C.setViewOffset(5472, 3078, x0, y0, x1 - x0, y1 - y0); C.aspect = 5472 / 3078; C.fov = 2 * Math.atan(1539 / o.f) / D; } else C.clearViewOffset(); C.updateProjectionMatrix(); if (o.storm) return stormy(o); C.position.set(o.x, o.z, -o.y); C.rotation.set(o.pitch * D, -o.yaw * D, -(o.roll || 0) * D, 'YXZ'); if (o.near !== undefined) C.near = o.near; if (o.mood && o.mood !== W.sky.name) W.mood(o.mood); W.F.q = o.q || 1; W.F.update(C, true); W.lampPool?.(C); renderShot(o); return window.info(); };
