// Vehicles and props as instanced meshes; +x forward, origin on the ground
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Kit, lin } from './kit.js';
import { assetURL } from './textures.js';

function skin(rings, col, close = false) { // smooth surface through rings of [x, y(left), z(up)]
  const p = [], i = [], n = rings[0].length; for (const r of rings) for (const q of r) p.push(q[0], q[2], -q[1]); for (let a = 0; a + 1 < rings.length; a++) for (let b = 0; b < n - (close ? 0 : 1); b++) { const c = (b + 1) % n, A = a * n + b, B = a * n + c, C = (a + 1) * n + c, D = (a + 1) * n + b; i.push(A, D, C, A, C, B); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(i); g.computeVertexNormals(); return fin(g, col); }
function fin(g, col = [1, 1, 1]) { const n = g.attributes.position.count, c = new Float32Array(n * 3), a = new Float32Array(n), P = g.attributes.position; for (let i = 0; i < n; i++) { c.set(col, i * 3); a[i] = Math.min(1, .45 + P.getY(i) * .9); } g.setAttribute('color', new THREE.BufferAttribute(c, 3)); g.setAttribute('ao', new THREE.BufferAttribute(a, 1)); if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2)); return g; }
export function merge(L) { L = L.filter(Boolean); const at = ['position', 'normal', 'uv', 'color', 'ao'], o = new THREE.BufferGeometry(), I = []; let v = 0; const N = L.reduce((s, g) => s + g.attributes.position.count, 0); for (const k of at) { const sz = L[0].attributes[k].itemSize, A = new Float32Array(N * sz); let q = 0; for (const g of L) { const a = g.attributes[k]; for (let i = 0; i < a.count; i++) for (let c = 0; c < sz; c++) A[q++] = a.getComponent(i, c); } o.setAttribute(k, new THREE.BufferAttribute(A, sz)); } for (const g of L) { const x = g.index; for (let i = 0; i < x.count; i++) I.push(x.getX(i) + v); v += g.attributes.position.count; } o.setIndex(I); return o; }
export function fromKit(fn) { const K = new Kit(); K.solid = false; K.chunk = 'm'; fn(K); const out = {}; for (const b of K.b.values()) { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(b.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(b.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(b.t, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(b.c, 3)); g.setIndex(b.i); const c = b.c.slice(); fin(g); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); out[b.m] = g; } return out; }
const BLK = lin('#17181a'), TYRE = lin('#1d1d1e'), HUB = lin('#9a9da0'), GREY = lin('#4a4d50');
const wheel = (K, x, y, r, w) => { const N = 14, s = Math.sign(y); for (let i = 0; i < N; i++) { const a = i / N * 6.2832, b = (i + 1) / N * 6.2832, p = (t, q, yy) => [x + q * Math.cos(t), yy, r + q * Math.sin(t)]; const y0 = y - w / 2, y1 = y + w / 2; K.quad('paint', p(a, r, y1), p(b, r, y1), p(b, r, y0), p(a, r, y0), { col: TYRE }); const yo = s > 0 ? y1 : y0; const f = (q0, q1, c, yy) => s < 0 ? K.quad('paint', p(a, q0, yy), p(a, q1, yy), p(b, q1, yy), p(b, q0, yy), { col: c }) : K.quad('paint', p(b, q0, yy), p(b, q1, yy), p(a, q1, yy), p(a, q0, yy), { col: c }); f(r * .6, r, TYRE, yo); f(.01, r * .62, i % 2 ? HUB : GREY, yo + s * .012); } };
const arch = (K, x, y, r) => { const s = Math.sign(y), N = 10; for (let i = 0; i < N; i++) { const a = i / N * Math.PI, b = (i + 1) / N * Math.PI, p = t => [x + r * 1.17 * Math.cos(t), y, r * .96 + r * 1.17 * Math.sin(t)], c = [x, y, r]; s > 0 ? K.tri('paint', p(b), p(a), c, { col: BLK }) : K.tri('paint', p(a), p(b), c, { col: BLK }); } };

// Raised trim gives the fleet a readable silhouette at street distance.
function vehicleTrim(L, W, H, bus = false) {
  const a = L / 2, w = W / 2, metal = lin('#56616a'), rubber = lin('#25292c'),
    lamp = lin('#e9d8a5'), tail = lin('#a83229'), glass = lin('#506b77');
  return fromKit(K => {
    const box = (x0, x1, y0, y1, z0, z1, col) =>
      K.box('paint', x0, x1, y0, y1, z0, z1, { col, f: 'nsewtb', solid: false });
    for (const s of [-1, 1]) {
      const side = (x0, x1, y0, y1, z0, z1, col) =>
        box(x0, x1, s > 0 ? y0 : -y1, s > 0 ? y1 : -y0, z0, z1, col);
      // Side mirrors and their supports.
      const mx = bus ? a - .18 : a * .38, mz = bus ? 2.08 : H * .69;
      side(mx, mx + .055, w - .03, w + .24, mz, mz + .045, rubber);
      side(mx - .12, mx + .12, w + .17, w + .29, mz - .09, mz + .13, rubber);
      side(mx - .125, mx - .115, w + .18, w + .28, mz - .07, mz + .1, glass);
      // Sill moulding and end lamps.
      side(-a + .12, a - .12, w + .008, w + .027, bus ? .82 : .36, bus ? .88 : .40, metal);
      box(a - .012, a + .045, s > 0 ? w * .48 : -w * .9, s > 0 ? w * .9 : -w * .48,
        bus ? .91 : .57, bus ? 1.18 : .73, lamp);
      box(-a - .045, -a + .012, s > 0 ? w * .65 : -w * .91, s > 0 ? w * .91 : -w * .65,
        bus ? .9 : .57, bus ? 1.28 : .82, tail);
      if (bus) {
        // Window posts sit just outside the painted glazing.
        for (let j = 0; j <= 8; j++) {
          const x = -a + L * (.105 + j * .098);
          side(x - .025, x + .025, w + .012, w + .035, 1.59, H - .28, rubber);
        }
        for (const z of [1.58, H - .27]) side(-a + .2, a - .2, w + .012, w + .035, z, z + .035, metal);
      }
    }
    if (bus) {
      for (const x of [-a * .5, 0, a * .5]) box(x - .45, x + .45, -.48, .48, H + .05, H + .14, metal);
      for (const z of [.55, .67, .79]) box(a + .045, a + .065, -w * .43, w * .43, z, z + .035, metal);
    }
  }).paint;
}
function car(o) {
  const { L, W, st, belt, roof, r } = o, wx = [-L * .315, L * .325], R = [];
  for (const [x, w, zl, zh] of st) { const y = W / 2 * w, m = (zl + zh) / 2; R.push([[x, -y * .86, zl], [x, -y * .985, zl + .1], [x, -y, m], [x, -y * .975, zh - .1], [x, -y * .9, zh - .02], [x, -y * .5, zh + .025], [x, 0, zh + .035], [x, y * .5, zh + .025], [x, y * .9, zh - .02], [x, y * .975, zh - .1], [x, y, m], [x, y * .985, zl + .1], [x, y * .86, zl]]); }
  const cap = (q, x, d) => { const n = q.length, C = [x + d, 0, (q[0][2] + q[6][2]) / 2]; return skin(d > 0 ? [q, q.map(p => C.map((c, i) => i === 1 ? p[1] * .0 : c))] : [q.map(p => C.map((c, i) => i === 1 ? 0 : c)), q], [1, 1, 1]); };
  const body = [skin(R), cap(R[R.length - 1], st[st.length - 1][0], .04), cap(R[0], st[0][0], -.04)];
  // greenhouse: [xb0, xt0, xt1, xb1] rear base, rear top, front top, front base
  const [b0, t0, t1, b1] = roof.x, yb = W / 2 * .9, yt = W / 2 * roof.w, zb = belt, zt = roof.z; const K = fromKit(K => {
    const q = (m, a, b, c, d, col) => K.quad(m, a, b, c, d, { col, sub: 9 });
    q('glassd', [b1, -yb * .96, zb], [b1, yb * .96, zb], [t1, yt * .95, zt - .02], [t1, -yt * .95, zt - .02]); q('glassd', [b0, yb * .96, zb], [b0, -yb * .96, zb], [t0, -yt * .95, zt - .02], [t0, yt * .95, zt - .02]);
    q('glassd', [b0, -yb, zb], [b1, -yb, zb], [t1, -yt, zt], [t0, -yt, zt]); q('glassd', [b1, yb, zb], [b0, yb, zb], [t0, yt, zt], [t1, yt, zt]);
    for (const x of wx) for (const s of [-1, 1]) { wheel(K, x, s * (W / 2 - .085), r, .22); arch(K, x, s * (W / 2 + .004), r); }
    const f = L / 2 - .015; K.cell('carFront', [f + .035, -W * .4, .3], [f + .035, W * .4, .3], [f + .0, W * .4, .84], [f + .0, -W * .4, .84]); K.cell('carBack', [-f - .035, W * .4, .32], [-f - .035, -W * .4, .32], [-f - .02, -W * .4, .95], [-f - .02, W * .4, .95]);
    for (const s of [-1, 1]) { K.box('paint', b1 - .42, b1 - .26, s > 0 ? W / 2 - .06 : -W / 2 - .14, s > 0 ? W / 2 + .14 : -W / 2 + .06, zb + .02, zb + .14, { col: BLK }); K.box('paint', -L * .2, L * .18, s > 0 ? W / 2 - .02 : -W / 2 - .008, s > 0 ? W / 2 + .008 : -W / 2 + .02, .24, .34, { col: BLK, f: 'nsewtb' }); }
    K.box('paint', -L * .44, L * .44, -W * .42, W * .42, .2, .3, { col: BLK, f: 'nsewb' });
  });
  const K2 = fromKit(K => { const e = .014, q = (a, b, c, d) => K.quad('gloss', a, b, c, d, { sub: 9 }); // roof and pillars
    q([t0, -yt, zt], [t1, -yt, zt], [t1 - .1, -yt * .5, zt + .045], [t0 + .1, -yt * .5, zt + .045]); q([t0 + .1, -yt * .5, zt + .045], [t1 - .1, -yt * .5, zt + .045], [t1 - .1, yt * .5, zt + .045], [t0 + .1, yt * .5, zt + .045]); q([t0 + .1, yt * .5, zt + .045], [t1 - .1, yt * .5, zt + .045], [t1, yt, zt], [t0, yt, zt]); q([t1, -yt, zt], [t1, yt, zt], [t1 - .1, yt * .5, zt + .045], [t1 - .1, -yt * .5, zt + .045]); q([t0, yt, zt], [t0, -yt, zt], [t0 + .1, -yt * .5, zt + .045], [t0 + .1, yt * .5, zt + .045]);
    for (const s of [-1, 1]) for (const [xb, xt, w] of [[b0, t0, .13], [b1 - .07, t1 - .06, .07], [(b0 + b1) / 2 - .05, (t0 + t1) / 2, .08], ...(o.dp ? [[b0 * .55 + b1 * .45 - L * .13, t0 * .6 + t1 * .4 - L * .1, .07]] : [])]) { const A = [xb, s * (yb + e), zb], B = [xb + w, s * (yb + e), zb], C = [xt + w, s * (yt + e), zt], D = [xt, s * (yt + e), zt]; s < 0 ? q(A, B, C, D) : q(B, A, D, C); } });
  return { gloss: merge([...body, K2.gloss]), glassd: K.glassd, paint: merge([K.paint, vehicleTrim(L, W, o.roof.z)]), atlas: K.atlas };
}
function bus() {
  const L = 10.8, W = 2.46, H = 3.02, h = .42, R = .48, a = L / 2; const K = fromKit(K => {
    K.cell('busSide', [-a, -W / 2, h], [a, -W / 2, h], [a, -W / 2, H - .1], [-a, -W / 2, H - .1], { uv: [.5, .375, 0, .5] }); K.cell('busSide', [a, W / 2, h], [-a, W / 2, h], [-a, W / 2, H - .1], [a, W / 2, H - .1], {}); K.cell('busFront', [a + .02, -W / 2 + .06, h], [a + .02, W / 2 - .06, h], [a - .1, W / 2 - .06, H - .1], [a - .1, -W / 2 + .06, H - .1]); K.cell('busBack', [-a - .02, W / 2 - .04, h], [-a - .02, -W / 2 + .04, h], [-a, -W / 2 + .04, H - .1], [-a, W / 2 - .04, H - .1]);
    const O = lin('#e39a22'), D = lin('#6d5a4c'); K.box('paint', -a, a - .08, -W / 2, W / 2, H - .12, H, { col: O, f: 'nsewt' }); K.box('paint', -a + .5, a - 1.6, -W / 2 + .2, W / 2 - .2, H - .02, H + .06, { col: D, f: 'nsewt' }); for (const s of [-1, 1]) K.box('paint', -a + .5, a - 1.6, s * (W / 2 - .2) - .02, s * (W / 2 - .2) + .02, H + .06, H + .2, { col: O }); K.box('paint', -a, a, -W / 2 + .05, W / 2 - .05, .3, h + .02, { col: BLK, f: 'nsewb' }); K.box('paint', a, a + .1, -W / 2 + .1, W / 2 - .1, .36, .62, { col: BLK }); K.box('paint', -a - .1, -a, -W / 2 + .1, W / 2 - .1, .36, .62, { col: BLK });
    for (const x of [-a * .5, a * .66]) for (const s of [-1, 1]) { wheel(K, x, s * (W / 2 - .105), R, .27); arch(K, x, s * (W / 2 + .012), R * 1.08); } for (const s of [-1, 1]) K.box('paint', a - .1, a + .25, s * (W / 2 + .1) - .06, s * (W / 2 + .1) + .06, 1.75, 2.2, { col: BLK }); });
  return { atlas: K.atlas, paint: merge([K.paint, vehicleTrim(L, W, H, true)]) };
}
function bike() {
  const K = fromKit(K => { for (const x of [-.62, .64]) { const N = 14, r = .3; for (let i = 0; i < N; i++) { const a = i / N * 6.2832, b = (i + 1) / N * 6.2832, p = (t, q, y) => [x + q * Math.cos(t), y, r + q * Math.sin(t)]; K.quad('paint', p(a, r, .055), p(b, r, .055), p(b, r, -.055), p(a, r, -.055), { col: TYRE }); for (const s of [-1, 1]) { const A = p(a, r, s * .055), B = p(b, r, s * .055), C = p(b, r * .68, s * .05), D = p(a, r * .68, s * .05); s < 0 ? K.quad('paint', A, B, C, D, { col: TYRE }) : K.quad('paint', B, A, D, C, { col: TYRE }); if (i % 2) { const E = p((a + b) / 2, .02, 0); s < 0 ? K.tri('paint', p(a, r * .68, s * .02), p(a + .12, r * .68, s * .02), E, { col: HUB }) : K.tri('paint', p(a + .12, r * .68, s * .02), p(a, r * .68, s * .02), E, { col: HUB }); } } } }
    K.box('paint', -.2, .26, -.13, .13, .24, .56, { col: GREY, f: 'nsewtb' }); K.bar('paint', [.64, .07, .3], [.42, .07, .92], .05, .05, { col: HUB }); K.bar('paint', [.64, -.07, .3], [.42, -.07, .92], .05, .05, { col: HUB }); K.box('paint', .3, .36, -.34, .34, .96, 1.0, { col: BLK, f: 'nsewtb' }); K.box('paint', -.78, .02, -.13, .13, .74, .83, { col: BLK, f: 'nsewtb' }); K.bar('paint', [-.9, -.13, .3], [-.1, -.15, .36], .08, .08, { col: HUB }); K.box('paint', .46, .56, -.08, .08, .78, .94, { col: lin('#e8e6da') }); K.box('paint', -.86, -.8, -.07, .07, .6, .7, { col: lin('#a5161a') }); });
  const y = [[-.84, .05, .62, .72], [-.6, .13, .5, .76], [-.1, .14, .52, .76], [.0, .15, .56, .92], [.2, .16, .58, .98], [.38, .1, .7, .96], [.44, .05, .76, .9]]; const body = skin(y.map(([x, w, a, b]) => [[x, -w * .7, a], [x, -w, (a + b) / 2], [x, -w * .7, b], [x, 0, b + .02], [x, w * .7, b], [x, w, (a + b) / 2], [x, w * .7, a]])); const mud = skin([[.36, .5], [.5, .63], [.66, .66], [.86, .58]].map(([x, z]) => [[x, -.08, z - .03], [x, 0, z], [x, .08, z - .03]])); return { gloss: merge([body, mud]), paint: K.paint }; }
function pot() { const K = fromKit(K => { K.cyl('paint', 0, 0, 0, .42, .2, .29, 12, { col: lin('#9c4a30') }); K.cyl('paint', 0, 0, .42, .48, .32, .32, 12, { col: lin('#a8563a'), cap: true }); }); return { paint: K.paint }; }
export const CARCOL = ['#e9e2cf', '#a3adb6', '#22262c', '#9c2226', '#c22a24', '#4f6d8f'], BIKECOL = ['#23252a', '#a51f24', '#274a75', '#23252a', '#8d949c', '#c63a2c'];
export const MODELS = {
  coupe: { l: 4.25, w: 1.78, h: 1.34, make: () => car({ L: 4.25, W: 1.78, r: .32, belt: .88, dp: 0,
    st: [[-2.11,.83,.4,.76],[-1.9,.96,.25,.87],[-1.2,1,.22,.92],[.3,1,.22,.91],[1.25,.97,.24,.82],[1.9,.94,.28,.69],[2.1,.83,.32,.58]],
    roof: { x: [-1.3,-.65,.12,1.12], w: .67, z: 1.29 } }) },
  jeep: { l: 4.25, w: 1.86, h: 1.95, make: () => car({ L: 4.25, W: 1.86, r: .38, belt: 1.1, dp: 1,
    st: [[-2.12,.94,.48,1.1],[-2.05,1,.32,1.15],[-1.3,1,.28,1.15],[.7,1,.28,1.13],[1.7,1,.3,1.1],[2.1,.94,.38,.98]],
    roof: { x: [-2.0,-1.94,.62,.98], w: .85, z: 1.88 } }) },
  mpv: { l: 4.7, w: 1.8, h: 1.85, make: () => car({ L: 4.7, W: 1.8, r: .32, belt: 1.15, dp: 1,
    st: [[-2.34,.9,.42,1.12],[-2.28,.98,.28,1.19],[-1.5,1,.25,1.2],[.8,1,.25,1.18],[1.65,.98,.26,1.06],[2.2,.95,.3,.89],[2.34,.84,.37,.75]],
    roof: { x: [-2.2,-2.03,.66,1.55], w: .78, z: 1.79 } }) },
  hatch: { l: 3.86, w: 1.68, h: 1.5, make: () => car({ L: 3.86, W: 1.68, r: .29, belt: .93, dp: 1, st: [[-1.92, .82, .42, .8], [-1.88, .93, .28, .93], [-1.5, .98, .22, .95], [-.6, 1, .2, .95], [.6, 1, .2, .94], [1.0, .985, .21, .92], [1.45, .96, .23, .82], [1.78, .94, .23, .72], [1.9, .86, .27, .62]], roof: { x: [-1.84, -1.5, .22, 1.06], w: .74, z: 1.46 } }) },
  sedan: { l: 4.36, w: 1.7, h: 1.47, make: () => car({ L: 4.36, W: 1.7, r: .3, belt: .92, dp: 1, st: [[-2.17, .8, .42, .82], [-2.12, .92, .28, .92], [-1.6, .97, .22, .97], [-.8, 1, .2, .95], [.6, 1, .2, .93], [1.05, .985, .21, .91], [1.6, .95, .23, .81], [2.0, .94, .23, .72], [2.14, .86, .27, .62]], roof: { x: [-1.58, -.98, .24, 1.08], w: .74, z: 1.43 } }) },
  suv: { l: 4.42, w: 1.8, h: 1.72, make: () => car({ L: 4.42, W: 1.8, r: .35, belt: 1.08, dp: 1, st: [[-2.2, .84, .48, .92], [-2.16, .95, .34, 1.08], [-1.5, .99, .28, 1.1], [-.6, 1, .27, 1.09], [.7, 1, .27, 1.08], [1.1, .99, .28, 1.06], [1.7, .97, .3, 1.0], [2.06, .96, .29, .92], [2.18, .89, .34, .8]], roof: { x: [-2.1, -1.84, .3, 1.08], w: .78, z: 1.68 } }) },
  van: { l: 4.98, w: 1.84, h: 1.82, make: () => car({ L: 4.98, W: 1.84, r: .33, belt: 1.12, dp: 1, st: [[-2.48, .88, .42, 1.06], [-2.40, .96, .29, 1.15], [-1.4, 1, .24, 1.16], [-.4, 1, .23, 1.15], [.6, 1, .23, 1.14], [1.3, 1, .24, 1.13], [2.06, .98, .26, 1.05], [2.4, .94, .3, .96], [2.48, .84, .38, .84]], roof: { x: [-2.35, -1.85, .46, 1.22], w: .8, z: 1.79 } }) },
  bus: { l: 10.9, w: 2.5, h: 3.1, make: bus }, bike: { l: 1.7, w: .5, h: 1, make: bike, nocol: 1 }, pot: { l: .6, w: .6, h: .5, make: pot, nocol: 1 },
};
export function buildModels(M, inst, skip) {
  const G = new THREE.Group(), by = {}; for (const t of inst) if (MODELS[t.k] && !(skip && skip.has(t.k))) (by[t.k] = by[t.k] || []).push(t); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  for (const k in by) { const parts = MODELS[k].make(), L = by[k]; for (const m in parts) { if (!parts[m]) continue; const g = parts[m], im = new THREE.InstancedMesh(g, M[m], L.length); L.forEach((t, i) => { q.setFromAxisAngle(Y, t.r * Math.PI / 180); if (t.nx) { const tq = new THREE.Quaternion().setFromUnitVectors(Y, new THREE.Vector3(...t.nx)); q.premultiply(tq); } m4.compose(new THREE.Vector3(t.x, t.z, -t.y), q, new THREE.Vector3(1, 1, 1)); im.setMatrixAt(i, m4); if (m === 'gloss') im.setColorAt(i, c.set((k === 'bike' ? BIKECOL : CARCOL)[t.c || 0])); }); im.castShadow = m !== 'atlas'; im.receiveShadow = true; im.name = k + ':' + m; im.computeBoundingSphere(); G.add(im); } }
  return G;
}
// The college bus is a low-poly model authored in Blender (blender/college_bus.blend,
// exported to assets/college_bus.glb). One clone per parked bus instance; collision
// still comes from MODELS.bus dimensions. Falls back to the procedural bus on error.
export function placeCollegeBus(M, inst, V) {
  const L = inst.filter(t => t.k === 'bus'); if (!L.length) return;
  const fallback = e => { console.warn('college_bus.glb unavailable, using procedural buses', e); buildModels(M, L).children.slice().forEach(c => V.add(c)); };
  new GLTFLoader().load(assetURL('college_bus.glb'), gltf => {
    const root = gltf.scene, m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    root.traverse(o => {
      if (!o.isMesh) return; const n = (o.name || '') + '|' + ((o.parent && o.parent.name) || '');
      o.castShadow = !/Decal|Windshield|MirrorGlass/.test(n); o.receiveShadow = true;
      if (o.material) { o.material.side = THREE.FrontSide; o.material.shadowSide = THREE.FrontSide; }
    });
    for (const t of L) {
      const c = root.clone(true); q.setFromAxisAngle(Y, t.r * Math.PI / 180);
      if (t.nx) { const tq = new THREE.Quaternion().setFromUnitVectors(Y, new THREE.Vector3(...t.nx)); q.premultiply(tq); }
      m4.compose(new THREE.Vector3(t.x, t.z, -t.y), q, new THREE.Vector3(1, 1, 1)); c.matrixAutoUpdate = false; c.matrix.copy(m4); c.matrixWorldNeedsUpdate = true;
      c.name = 'collegeBus'; V.add(c);
    }
  }, undefined, fallback);
}
// Campus cars are low-poly models authored in Blender (blender/college_cars.blend, exported
// to assets/car_<kind>.glb). Each kind loads once and is drawn as one InstancedMesh per
// material part, with per-instance CARCOL paint multiplying the white CarPaint material;
// collision and placement still come from MODELS[kind]. Falls back to procedural cars on error.
export const CAR_KINDS = ['hatch', 'sedan', 'coupe', 'suv', 'mpv', 'jeep', 'van'];
export function placeCollegeCars(M, inst, V) {
  const place = new THREE.Matrix4(), base = new THREE.Matrix4(), m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0), c = new THREE.Color();
  for (const k of CAR_KINDS) {
    const L = inst.filter(t => t.k === k); if (!L.length) continue;
    const fallback = e => { console.warn(`car_${k}.glb unavailable, using procedural ${k} cars`, e); buildModels(M, L).children.slice().forEach(ch => V.add(ch)); };
    new GLTFLoader().load(assetURL(`car_${k}.glb`), gltf => {
      gltf.scene.updateMatrixWorld(true);
      const parts = [];
      gltf.scene.traverse(o => { if (o.isMesh) parts.push(o); });
      for (const o of parts) {
        const paint = /CarPaint/.test((o.material && o.material.name) || '');
        const mat = o.material; mat.side = THREE.FrontSide; mat.shadowSide = THREE.FrontSide;
        const im = new THREE.InstancedMesh(o.geometry, mat, L.length);
        L.forEach((t, i) => {
          q.setFromAxisAngle(Y, t.r * Math.PI / 180);
          if (t.nx) { const tq = new THREE.Quaternion().setFromUnitVectors(Y, new THREE.Vector3(...t.nx)); q.premultiply(tq); }
          place.compose(new THREE.Vector3(t.x, t.z, -t.y), q, new THREE.Vector3(1, 1, 1));
          im.setMatrixAt(i, m4.multiplyMatrices(place, o.matrixWorld));
          if (paint) im.setColorAt(i, c.set(CARCOL[t.c || 0]));
        });
        im.castShadow = true; im.receiveShadow = true; im.name = `collegeCar:${k}:${mat.name}`; im.computeBoundingSphere();
        V.add(im);
      }
    }, undefined, fallback);
  }
}
