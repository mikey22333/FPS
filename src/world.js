import * as THREE from 'three';
import { buildMaterials, assetURL, U, rng, patch } from './textures.js';
import { buildTerrain, buildFar, setHeights, gz, gnorm, T } from './terrain.js';
import { buildCampus } from './campus.js';
import { buildModels, placeCollegeBus, placeCollegeCars, CAR_KINDS, MODELS } from './models.js';
import { Flora, FLORA } from './flora.js';
import { ROADC } from './campus_site.js';
import { ARC, pol } from './layout.js';
// binary asset; *.gz is unpacked in the browser
export const bin = async n => { const u = assetURL(n); let b; if (u.startsWith('data:')) { const s = atob(u.slice(u.indexOf(',') + 1)), a = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) a[i] = s.charCodeAt(i); b = a.buffer; } else { const r = await fetch(u); if (!r.ok) throw new Error(n + ' ' + r.status); b = await r.arrayBuffer(); } const h = new Uint8Array(b, 0, 2); if (n.endsWith('.gz') && h[0] === 31 && h[1] === 139) b = await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); return b; };
export const text = async n => new TextDecoder().decode(await bin(n));
export function kitMeshes(K, M, ao) {
  const finish = new URLSearchParams(location.search).get('tower') || 'soft';
  const towerM = {};
  for (const [name, kind] of [['plaster', 'wall'], ['tile', 'roof']]) {
    const m = M[name].clone();
    if (name === 'plaster') m.roughness = .85;
    if (finish === 'rich') m.color.set('#fff4e5');
    if (finish === 'cinematic') { m.color.set('#f8eee0'); m.roughness = .8; }
    towerM[name] = patch(m, kind, ['rich', 'cinematic'].includes(finish) ? finish : 'soft');
  }
  const out = []; let o = 0; for (const [key, b] of K.b) { const n = b.p.length / 3, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(Int8Array.from(b.n, v => Math.round(v * 127)), 3, true)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.t, 2)); g.setAttribute('color', new THREE.BufferAttribute(Uint16Array.from(b.c, v => Math.min(65535, Math.round(v * 65535))), 3, true));
    g.setAttribute('ao', new THREE.BufferAttribute(ao ? ao.slice(o, o + n) : new Uint8Array(n).fill(255), 1, true)); o += n; g.setIndex(b.i); if (!M[b.m]) throw new Error('no material ' + b.m); const m = new THREE.Mesh(g, key.startsWith("ABt|") && towerM[b.m] ? towerM[b.m] : M[b.m]); m.castShadow = !['atlas', 'mark', 'court', 'water'].includes(b.m); m.receiveShadow = true; m.name = key; out.push(m); } return out;
}
// ground paint that is not in layout.js: public road, CLC plaza, stage, verges
export const groundPaint = ({ fill, stroke, KIND }) => {
  const arc = (r0, r1, a0, a1) => { const P = []; for (let a = a0; a <= a1; a += 3) P.push(pol(r0, a)); for (let a = a1; a >= a0; a -= 3) P.push(pol(r1, a)); return P; };
  fill(KIND.grassp, arc(53.6, 65.4, 146, 241)); fill(KIND.paver, arc(0, ARC.rowIn + .5, 128, 256).filter(p => p[0] < -4)); stroke(KIND.dry, ROADC, 12.4); stroke(KIND.asphalt, ROADC, 9.4);
  fill(KIND.asphalt, [[92, 36], [103, 38], [109, 27], [113.4, 10], [108, -2], [103, -11], [93, -10], [84, -5], [84, 30]]); stroke(KIND.asphalt, [[107, 4], [120, 6], [128, 3.6]], 4); fill(KIND.soil, [[104, 32], [110, 34], [121, 26], [124, 10], [131, 6], [131, -10], [122, -4], [112, -4], [114, 12]]); fill(KIND.asphalt, [[104, 33], [110, 24], [113, 12], [109, 0], [103, -9], [100, 0], [100, 30]]);
  fill(KIND.paver, [[115.4, -30.6], [121, -31.4], [133.6, -33.4], [131.8, -41], [129.2, -47], [115, -48]]); stroke(KIND.asphalt, [[131, 4], [130.6, -5], [131.6, -11], [134, -16.5], [135.2, -24], [134.2, -31.5]], 4.4); stroke(KIND.soil, [[139.6, -10.5], [141.2, -17], [141.4, -26], [143.8, -35.4], [147.8, -41.6], [152.4, -46.6]], 1.9); fill(KIND.conc, [[128, 52], [150, 52], [150, 72], [128, 72]]);
  fill(KIND.lawn, [[-48, -196.6], [-10, -195.2], [30, -194.6], [73, -189.4], [80, -172], [88, -184], [92, -205], [95, -240], [-70, -240]]);
  fill(KIND.soil, [[-34, -94], [-10, -87], [-2, -82], [4, -80], [12, -96], [4, -100], [-20, -101], [-34, -99]]); fill(KIND.conc, [[-26, -153], [15, -148.6], [23, -147], [23, -145], [14, -147.6], [-25, -152]]); fill(KIND.lawn, [[-7.6, -90], [-1, -83.4], [2.4, -78], [3.6, -80], [0, -86], [-6, -91.6]]);
};
export function collisionSoup(K, inst) { // campus shell + boxes for vehicles + prisms for trunks (three.js space)
  const P = K.cp, I = K.ci, C = K.ct, add = (V, F, code) => { const n = P.length / 3; for (const v of V) P.push(...v); for (const f of F) { I.push(...f.map(k => k + n)); C.push(code); } };
  for (const t of inst) { const m = MODELS[t.k], f = FLORA[t.k], c = Math.cos(t.r * Math.PI / 180), s = Math.sin(t.r * Math.PI / 180);
    if (m) { const B = (x0, x1, w, z0, z1) => add([[x0, -w], [x1, -w], [x1, w], [x0, w]].flatMap(([u, v]) => [z0, z1].map(z => [t.x + u * c - v * s, t.z + z, -(t.y + u * s + v * c)])), [[0, 2, 3], [0, 3, 1], [2, 4, 5], [2, 5, 3], [4, 6, 7], [4, 7, 5], [6, 0, 1], [6, 1, 7], [1, 3, 5], [1, 5, 7]], t.k === 'pot' ? 0 : 1); const a = m.l / 2, w = m.w / 2; if (t.k === 'bus' || t.k === 'bike' || t.k === 'pot') B(-a, a, w, 0, m.h); else { B(-a, a, w, 0, m.h * .62); B(-a * .74, a * .3, w * .8, m.h * .6, m.h); } }
    else if (f && f.r && t.z !== null && (t.x > -155 && t.x < 255 && t.y > -235 && t.y < 205)) { const r = f.r * (t.s || 1), h = (f.h ?? 4.5) * (t.s || 1), V = []; for (let i = 0; i < 5; i++) { const a = i / 5 * 6.2832; V.push([t.x + r * Math.cos(a), t.z - .5, -(t.y + r * Math.sin(a))], [t.x + r * Math.cos(a), t.z + h, -(t.y + r * Math.sin(a))]); } const F = []; for (let i = 0; i < 5; i++) { const a = i * 2, b = (i + 1) % 5 * 2; F.push([a, b, b + 1], [a, b + 1, a + 1]); } add(V, F, 4); } }

  return { P: new Float32Array(P), I: new Uint32Array(I), C: new Uint8Array(C) };
}
export async function prepare() { setHeights(new Int16Array(await bin('terrain.bin'))); return { K: buildCampus(JSON.parse(await text('trees.json'))) }; }
export async function buildWorld(o = {}) {
  const tick = o.tick || (async () => { }); await tick(.08, 'Surveying the campus'); const { K } = await prepare(); const far = new Int16Array(await bin('far.bin')), field = new Uint8Array(await bin('field.bin'));
  await tick(.25, 'Mixing plaster and tiles'); const M = await buildMaterials(o.an || 8), S = new THREE.Scene();
  let ao = null; if (o.ao !== false) try { ao = new Uint8Array(await bin('ao.bin.gz')); } catch (e) { console.warn('no ao'); }
  let roof = null; try { roof = new Uint8Array(await bin('roof.bin.gz')); } catch (e) { console.warn('no roof'); }
  await tick(.5, 'Raising the blocks'); const nk = [...K.b.values()].reduce((s, b) => s + b.p.length / 3, 0); if (ao && ao.length < nk) { console.warn('ao size', ao.length, nk); ao = null; } const ms = kitMeshes(K, M, ao), G = new THREE.Group(); ms.forEach(m => G.add(m)); S.add(G);
  // entries are either [x, y, z] lamp positions or {p, c, i, d} interior fixtures; rooms first
  const lampPts3 = K.lights.filter(q => Array.isArray(q)).map(p => [p[0], p[2], -p[1]]);
  for (const q of K.lights.filter(q => !Array.isArray(q)).slice(0, 6)) { const l = new THREE.PointLight(q.c || '#ffe2b0', (q.i ?? 1.1) * 6, q.d ?? 13, 1.8); l.position.set(q.p[0], q.p[2], -q.p[1]); G.add(l); }
  const lampPool = [];
  for (let i = 0; i < 8; i++) { const l = new THREE.PointLight('#ffb36b', 0, 24, 1.8); G.add(l); lampPool.push(l); }
  const glowMat = new THREE.MeshBasicMaterial({ color: '#e6dfc4' });
  const glow = new THREE.InstancedMesh(new THREE.SphereGeometry(.3, 10, 8), glowMat, lampPts3.length);
  { const d = new THREE.Object3D(); lampPts3.forEach((p, i) => { const s = p[1] - gz(p[0], -p[2]) > 5 ? 1.3 : 1; d.position.set(p[0], p[1], p[2]); d.scale.setScalar(s); d.updateMatrix(); glow.setMatrixAt(i, d.matrix); }); glow.frustumCulled = false; glow.visible = false; }
  G.add(glow);
  let lampLevel = 0; const glowOff = new THREE.Color('#e6dfc4'), glowOn = new THREE.Color(2.3, 1.28, .42);
  const setLamps = k => { lampLevel = k; glow.visible = k > .02; glowMat.color.copy(glowOff).lerp(glowOn, k); for (const l of lampPool) l.intensity = 72 * k; };
  const lampPoolPos = cam => { if (!lampLevel) return; const cp = cam.position; lampPts3.sort((a, b) => { const da = (a[0] - cp.x) * (a[0] - cp.x) + (a[1] - cp.y) * (a[1] - cp.y) + (a[2] - cp.z) * (a[2] - cp.z), db = (b[0] - cp.x) * (b[0] - cp.x) + (b[1] - cp.y) * (b[1] - cp.y) + (b[2] - cp.z) * (b[2] - cp.z); return da - db; }); lampPool.forEach((l, i) => { const p = lampPts3[i]; if (p) l.position.set(p[0], p[1], p[2]); }); };
  await tick(.62, 'Laying lawns and laterite'); const Tr = await buildTerrain(null, groundPaint, field); S.add(Tr.mesh); S.add(buildFar(far));
  await tick(.8, 'Parking the college buses'); for (const t of K.inst) { const m = MODELS[t.k]; if (!m || t.z === null) continue;
      const a = t.r * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), P = [[0, 0]];
      for (const lx of [-.28 * m.l, .32 * m.l]) for (const ly of [-.44 * m.w, .44 * m.w]) P.push([lx * ca - ly * sa, lx * sa + ly * ca]);
      let s01 = 0, s02 = 0, s11 = 0, s12 = 0, s22 = 0, b0 = 0, b1 = 0, b2 = 0; const H = []; // least-squares ground plane h = c + gx*dx + gy*dy over centre + 4 wheel points
      for (const [dx, dy] of P) { const h = gz(t.x + dx, t.y + dy); H.push(h); s01 += dx; s02 += dy; s11 += dx * dx; s12 += dx * dy; s22 += dy * dy; b0 += h; b1 += dx * h; b2 += dy * h; }
      const A = [[P.length, s01, s02], [s01, s11, s12], [s02, s12, s22]], det = A[0][0] * (A[1][1] * A[2][2] - A[1][2] * A[2][1]) - A[0][1] * (A[1][0] * A[2][2] - A[1][2] * A[2][0]) + A[0][2] * (A[1][0] * A[2][1] - A[1][1] * A[2][0]);
      if (Math.abs(det) < 1e-9) { const n = gnorm(t.x, t.y); t.nx = [n[0], n[2], -n[1]]; continue; }
      const inv = (i, j) => (A[(i + 1) % 3][(j + 1) % 3] * A[(i + 2) % 3][(j + 2) % 3] - A[(i + 1) % 3][(j + 2) % 3] * A[(i + 2) % 3][(j + 1) % 3]) / det, B = [b0, b1, b2];
      const c = inv(0, 0) * B[0] + inv(0, 1) * B[1] + inv(0, 2) * B[2], gx = inv(1, 0) * B[0] + inv(1, 1) * B[1] + inv(1, 2) * B[2], gy = inv(2, 0) * B[0] + inv(2, 1) * B[1] + inv(2, 2) * B[2];
      let mx = -1e9; P.forEach(([dx, dy], i) => mx = Math.max(mx, c + gx * dx + gy * dy - H[i]));
      t.z = c - Math.min(.10, Math.max(0, mx) + .03); const il = 1 / Math.hypot(gx, gy, 1); t.nx = [-gx * il, il, gy * il]; } const V = buildModels(M, K.inst, new Set(['bus', ...CAR_KINDS])); placeCollegeBus(M, K.inst, V); placeCollegeCars(M, K.inst, V); S.add(V);
  await tick(.88, 'Growing palms'); const farH = (x, y) => { const u = (x + 1600) / 50, v = (y + 1600) / 50, a = u | 0, b = v | 0, s = u - a, t = v - b, z = (i, j) => far[j * 65 + i] / 100; return (z(a, b) * (1 - s) + z(a + 1, b) * s) * (1 - t) + (z(a, b + 1) * (1 - s) + z(a + 1, b + 1) * s) * t; };
  { // painted grass tufts scattered over lawns, dry patches and rough ground (mask kinds 0,1,5,6)
    const rn = rng(23); let tries = 0, n = 0;
    while (n < 1500 && tries++ < 16000) { const x = -130 + rn() * 360, y = -215 + rn() * 425, k = Tr.mask.at(x, y); if (k !== 0 && k !== 1 && k !== 5 && k !== 6) continue; const ri = (x + 112) * 2 | 0, rj = (y + 206) * 2 | 0; if (roof && ri >= 0 && ri < 656 && rj >= 0 && rj < 824 && roof[rj * 656 + ri] > 2) continue; K.inst.push({ k: 'tuft', x, y, z: gz(x, y), r: rn() * 180, s: .55 + rn() * .85 }); n++; }
  }
  const items = K.inst.filter(t => FLORA[t.k]).filter(t => { if (t.z === null) t.z = farH(t.x, t.y) - 6; if (t.scatter) { const k = Tr.mask.at(t.x, t.y); return (k === 1 || k === 6) && !(t.x > 154 && t.x < 200 && t.y > -72 && t.y < 18); } return true; }); const F = new Flora(M, items); S.add(F.group);
  if (K.wires) { const p = []; for (const [a, b] of K.wires) for (let i = 0; i < 8; i++) for (const t of [i / 8, (i + 1) / 8]) p.push(a[0] + (b[0] - a[0]) * t, a[2] + (b[2] - a[2]) * t - 1.1 * 4 * t * (1 - t), -(a[1] + (b[1] - a[1]) * t)); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); S.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: '#2a2a2a' }))); }
  const hands = []; for (const c of K.marks) if (c.k === 'clock') { const g = new THREE.Group(), a = c.a * Math.PI / 180; g.position.set(c.p[0], c.p[2], -c.p[1]); g.rotation.y = a; const H = (l, w) => { const q = new THREE.BoxGeometry(w, l, .03); q.translate(0, l * .42, .03); const m = new THREE.Mesh(q, new THREE.MeshStandardMaterial({ color: '#16110e', roughness: .6 })); g.add(m); return m; }; hands.push([H(.62, .10), H(.98, .07)]); S.add(g); }
  const setClock = (d = new Date()) => { const m = d.getMinutes() + d.getSeconds() / 60, h = d.getHours() % 12 + m / 60; for (const [a, b] of hands) { a.rotation.z = -h * Math.PI / 6; b.rotation.z = -m * Math.PI / 30; } }; setClock();
  await tick(.94, 'Checking the corridors'); return { S, M, K, T: Tr, G, F, V, U, setClock, setLamps, lampPool: lampPoolPos };
}
