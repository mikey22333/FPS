// Gate, junction, roads, walls, courts, steps, furniture, vehicles and hand-placed planting
import { AB, NB, SB, ARC, GATE, GROUND, CURBS, ROAD, pol, frame, D2R } from './layout.js';
import { lin } from './kit.js';
import { gz, ELL, smooth } from './terrain.js';
import { len, lerp2, area } from './campus_blocks.js';
const STONE = lin('#a79f93'), LAT = lin('#b0704c'), IRON = lin('#25292c'), DARK = lin('#23211f'), WHITEP = [1, 1, 1], WOOD = lin('#4a2a1e'), TARW = lin('#e6e4da'), REDT = lin('#a8503f');
const at = (a, b) => frame(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0]) / D2R);
const walk = (P, step, fn, closed) => { let d = 0; const Q = closed ? [...P, P[0]] : P; for (let i = 0; i + 1 < Q.length; i++) { const L = len(Q[i], Q[i + 1]); for (; d < L; d += step) fn(lerp2(Q[i], Q[i + 1], d / L), Math.atan2(Q[i + 1][1] - Q[i][1], Q[i + 1][0] - Q[i][0]) / D2R); d -= L; } };

// ribbon laid on the ground
function ribbon(K, P, w, lift, col, m = 'mark') { for (let i = 0; i + 1 < P.length; i++) { const a = P[i], b = P[i + 1], o = P[i - 1] || a, q = P[i + 2] || b, n = (p, r) => { const l = len(p, r) || 1; return [-(r[1] - p[1]) / l * w / 2, (r[0] - p[0]) / l * w / 2]; }, n0 = n(o, b), n1 = n(a, q), Z = p => [...p, gz(p[0], p[1]) + lift]; K.quad(m, Z([a[0] - n0[0], a[1] - n0[1]]), Z([b[0] - n1[0], b[1] - n1[1]]), Z([b[0] + n1[0], b[1] + n1[1]]), Z([a[0] + n0[0], a[1] + n0[1]]), { col, solid: false, sub: 99 }); } }
export const resample = (P, s) => { const R = []; walk(P, s, p => R.push(p)); R.push(P[P.length - 1]); return R; };
export const catmull = (P, n = 8) => { const R = []; for (let i = 0; i + 1 < P.length; i++) { const a = P[i - 1] || P[i], b = P[i], c = P[i + 1], d = P[i + 2] || c; for (let k = 0; k < n; k++) { const t = k / n, f = j => .5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t * t * t); R.push([f(0), f(1)]); } } R.push(P[P.length - 1]); return R; };
const shift = (P, d) => P.map((p, i) => { const a = P[i - 1] || p, b = P[i + 1] || p, l = len(a, b) || 1; return [p[0] + (b[1] - a[1]) / l * d, p[1] - (b[0] - a[0]) / l * d]; });
export const ROADC = catmull(ROAD, 6);

// wall along a polyline: top follows the ground (or zt), bottom buried; optional fence on top
function wallLine(K, P, h, o = {}) { const t = o.t || .24, m = o.m || 'stone', R = resample(P, 3.2); for (let i = 0; i + 1 < R.length; i++) { const a = R[i], b = R[i + 1], L = len(a, b); if (L < .05) continue; const za = (o.zt ? o.zt(a) : gz(...a)) + h, zb = (o.zt ? o.zt(b) : gz(...b)) + h, lo = Math.min(gz(...a), gz(...b)) - 1.2, col = o.col; K.with(at(a, b), () => { K.quad(m, [0, -t / 2, lo], [L, -t / 2, lo], [L, -t / 2, zb], [0, -t / 2, za], { col, sub: 6 }); K.quad(m, [L, t / 2, lo], [0, t / 2, lo], [0, t / 2, za], [L, t / 2, zb], { col, sub: 6 }); K.quad(o.mt || m, [0, -t / 2 - .04, za], [L, -t / 2 - .04, zb], [L, t / 2 + .04, zb], [0, t / 2 + .04, za], { col: o.ct || col, sub: 6 }); if (o.fence) { K.cut(o.fence, [0, 0, za], [L, 0, zb], [L, 0, zb + o.fh], [0, 0, za + o.fh], Math.max(1, Math.round(L / 2.4))); } if (o.post) K.box('plaster', -.14, .14, -.2, .2, lo, za + o.post, {}); }); } }
function pillar(K, x, y, h = 7.1, z = gz(x, y)) { K.with(frame(x, y, 0), () => { K.box('plaster', -.55, .55, -.55, .55, z - 1, z + .28); K.cyl('plaster', 0, 0, z + .28, z + h - .55, .36, .32, 16); K.cyl('plaster', 0, 0, z + h - .55, z + h - .3, .32, .5, 16, { solid: false }); K.box('plaster', -.52, .52, -.52, .52, z + h - .3, z + h - .12, { f: 'nsewtb', solid: false }); K.cyl('paint', 0, 0, z + h - .12, z + h + .16, .12, .2, 8, { col: IRON, solid: false }); K.cyl('paint', 0, 0, z + h + .16, z + h + .62, .17, .3, 8, { col: lin('#e8dcae'), solid: false }); K.cyl('paint', 0, 0, z + h + .62, z + h + .95, .33, .04, 8, { col: IRON, solid: false }); }); K.lights.push([x, y, z + h + .4]); }

export function gate(K) {
  const g = -4.75, { cu, r } = GATE, P = (a, s, q = r) => [cu + q * Math.cos((180 - s * a) * D2R), q * Math.sin((180 - s * a) * D2R)]; K.chunk = 'GATE';
  K.with(AB, () => {
    for (const s of [1, -1]) {
      const A = P(GATE.col0, s), B = P(GATE.col1, s), [p, q] = s > 0 ? [B, A] : [A, B], L = len(p, q); // u runs south->north or reverse; +v towards the campus is handled by the frame below
      const F = (() => { const o = AB.w(...(s > 0 ? A : B)), e = AB.w(...(s > 0 ? B : A)); return at(o, e); })();
      K.with(F, () => { // u along the pavilion, v across it
        const top = g + 5.2, roof = REDT;
        // corner piers at each end of the block
        for (const u of [0, L]) {
          K.box('plaster', u - .5, u + .5, -1.95, 1.95, g - 1.2, top - .3, { f: 'nsew' });
          K.box('plaster', u - .6, u + .6, -2.05, 2.05, top - .3, top, { f: 'nsewtb' });
          K.cyl('paint', u, 0, top, top + .26, .09, .15, 8, { col: IRON, solid: false });
        }
        // solid gatehouse body: arch straight through for pedestrians, windows either side
        const body = g + 3.5, arch = { x: L / 2 - 1.7, w: 3.4, z: g - .7, h: 3.95, t: 'open', r: .06 }, win = x => ({ x, w: 1.7, z: g + .35, h: 1.55, t: 'win', c: 'win2', sh: .4 });
        K.wall([0, 1.75], [L, 1.75], g - .9, body, { op: [arch, win(1.1), win(L - 2.8)] });
        K.wall([L, -1.75], [0, -1.75], g - .9, body, { op: [arch, win(1.1), win(L - 2.8)] });
        K.wall([0, -1.75], [0, 1.75], g - .9, body, {});
        K.wall([L, -1.75], [L, 1.75], g - .9, body, {});
        K.box('paint', 1.4, 3.6, 1.68, 1.8, g + 2.45, g + 3, { col: DARK, solid: false });
        // steep tiled roof with deep eaves, ridge along the gate line
        K.hip(-.55, L + .55, -2.35, 2.35, top - .15, 2.6, { m: 'tile', col: roof, h0: 1, h1: 1, fin: false, gable: 'none', solid: false, ov: .5 });
      });
      // low wing walls with a capped top
      for (const [a0, a1] of [[GATE.pin, GATE.col0], [GATE.col1, GATE.pout]]) {
        const a = P(a0, s), b = P(a1, s), o = AB.w(...a), e = AB.w(...b), l = len(a, b);
        K.with(at(o, e), () => { const d0 = l * .5, d1 = d0 + 1.5; K.box('plaster', 0, d0, -.2, .2, g - 1, g + 2.15, { f: 'nsew' }); K.box('plaster', d1, l, -.2, .2, g - 1, g + 2.15, { f: 'nsew' }); K.box('plaster', d0, d1, -.2, .2, g + 1.95, g + 2.15, { f: 'nsew' }); K.box('plaster', -.12, l + .12, -.28, .28, g + 2.15, g + 2.32, { f: 'nsewtb', solid: false, mt: 'concrete' }); });
      }
      for (const a of [GATE.pin, GATE.pout]) { const w = AB.w(...P(a, s)); pillar(K, w[0], w[1], 7.2, g - .05); }
      // low red name board on a plinth
      const a = AB.w(...P(52, s)), b = AB.w(...P(66, s)), [x, y] = s > 0 ? [b, a] : [a, b], l = len(x, y); K.with(at(y, x), () => { const z = gz(...x) - .05; K.box('plaster', 0, l, -.2, .2, z - .6, z + .35); K.box('paint', .1, l - .1, -.12, .12, z + .35, z + 1.5, { col: lin('#8a1c1c') }); for (const v of [1, -1]) { const d = [[.3, z + .5], [l - .3, z + .5], [l - .3, z + 1.36], [.3, z + 1.36]].map(q => [v > 0 ? q[0] : l - q[0], -v * .13, q[1]]); K.cell('sWelcome', ...d); } });
    }
    // ornamental iron arch across the drive between the inner columns
    {
      const a = AB.w(...P(GATE.col0, 1)), b = AB.w(...P(GATE.col0, -1));
      const arc = (t, h) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, g + h + 2.2 * Math.sin(Math.PI * t)];
      for (let i = 0; i < 16; i++) { K.bar('paint', arc(i / 16, 2.8), arc((i + 1) / 16, 2.8), .16, .14, { col: IRON }); K.bar('paint', arc(i / 16, 2.1), arc((i + 1) / 16, 2.1), .09, .08, { col: IRON }); }
      for (let i = 1; i < 16; i += 2) K.bar('paint', arc(i / 16, 2.1), arc(i / 16, 2.8), .07, .06, { col: IRON });
      const c = arc(.5, 1.85);
      for (let i = 0; i < 18; i++) { const t0 = i / 18 * 6.283, t1 = (i + 1) / 18 * 6.283; K.bar('paint', [c[0], c[1] + Math.cos(t0) * .6, c[2] + Math.sin(t0) * .6], [c[0], c[1] + Math.cos(t1) * .6, c[2] + Math.sin(t1) * .6], .08, .07, { col: IRON }); }
    }
    // tiled gatehouse roof carried over the drive between the two side blocks
    {
      const a = AB.w(...P(GATE.col0, 1)), b = AB.w(...P(GATE.col0, -1)), W = len(a, b);
      K.with(at(a, b), () => {
        const e = g + 5.6;
        for (const u of [0, W]) K.box('plaster', u - .55, u + .55, -2.7, 2.7, g - 1.2, e - .2, { f: 'nsew' });
        K.box('plaster', 0, W, -2.8, 2.8, e - .2, e, { f: 'nsewtb' });
        K.hip(-.6, W + .6, -3.1, 3.1, e, 2.5, { m: 'tile', col: REDT, h0: 1, h1: 1, fin: false, gable: 'none', solid: false, ov: .55 });
      });
    }
    // iron fence with feather flags in front of the lawn
    const N = 8, m = i => P(-GATE.pin + 2 * GATE.pin * i / N, 1); for (let i = 0; i < N; i++) { const a = AB.w(...m(i)), b = AB.w(...m(i + 1)), l = len(a, b); K.with(at(a, b), () => { K.box('plaster', 0, l, -.16, .16, g - 1, g + .4, { f: 'nsewt' }); K.cut('fence', [0, 0, g + .4], [l, 0, g + .4], [l, 0, g + 2.2], [0, 0, g + 2.2], 1); }); const q = AB.w(...P(-GATE.pin + 2 * GATE.pin * (i + .5) / N, 1, r + .9)); K.with(frame(q[0], q[1], 13.4), () => { K.cyl('paint', 0, 0, g - .5, g + 4.6, .035, .025, 5, { col: TARW, solid: false }); const c = lin(['#e23b2e', '#f1b521', '#2d8a4e', '#2459a8', '#e2641f', '#a02a80', '#22a0b8', '#e23b2e'][i]); for (const w of [0, 1]) { const a = [0, .03, g + 2.2], b = [0, .85, g + 2.5], e = [0, .7, g + 4.4], d = [0, .03, g + 4.6]; w ? K.quad('paint', b, a, d, e, { col: c, solid: false }) : K.quad('paint', a, b, e, d, { col: c, solid: false }); } }); }
  });
  // ring of white lamp pillars around the junction (first five and the last read off the drone photo at an assumed height, the one at 117.4,4.2 interpolated)
  for (const [x, y] of [[92.7, 36.8], [105.6, 33.2], [115, 23.4], [118.8, 14.5], [117.4, 4.2], [106.7, -8.1]]) pillar(K, x, y, 7.2);
}

export function roads(K) {
  K.chunk = 'MARK'; const R = resample(ROADC, 1.5); let d = 0;
  for (let i = 0; i + 1 < R.length; i++) { const y = R[i][1]; if (d % 9 < 3 && !(y < 36 && y > -9)) ribbon(K, [R[i], R[i + 1]], .13, .03, TARW); d += 1.5; }
  for (const s of [-1, 1]) { const E = shift(R, s * 4.1); for (let i = 0; i + 1 < E.length; i++) { const y = R[i][1]; if (y < 38 && y > -12) continue; ribbon(K, [E[i], E[i + 1]], .11, .03, TARW); } }
  // zebra crossing on the campus axis: bars run with the traffic
  for (let i = 0; i < 8; i++) { const c = [94.7 + i * 1.03, 13.1 - i * .12]; ribbon(K, [[c[0] + .1, c[1] - 1.7], [c[0], c[1]], [c[0] - .1, c[1] + 1.7]], .52, .035, TARW); }
  ribbon(K, resample([[104.4, 4], [103.2, 12], [102.5, 21]], 2), .11, .03, TARW);
  // parking text strips by the oval
  for (let i = 0; i < 9; i++) { const t = (100 + i * 14) * D2R, c = [25.7 + Math.cos(t) * 10.6, -2 + Math.sin(t) * 13.6]; if (c[0] < 17) continue; ribbon(K, [c, [25.7 + Math.cos(t) * 12.4, -2 + Math.sin(t) * 15.6]], .1, .03, TARW); }
  // two-tone curbs
  K.chunk = 'CURB'; for (const id of CURBS) { const g = GROUND.find(q => q.id === id); let P = g.p === 'ellipse' ? ELL(g) : smooth(g.p, 2); if (area(P) < 0) P = [...P].reverse(); let k = 0; walk(P, .8, (p, a) => { const z = gz(...p); K.with(frame(p[0], p[1], a), () => K.box('paint', 0, .77, -.1, .12, z - .2, z + .2, { col: k++ % 2 ? lin('#1c1c1c') : lin('#e8e6dc'), f: 'nst', solid: false })); }, true); }
}

export function site(K) {
  // ---- walls and fences
  K.chunk = 'WL1'; const lvl = z => () => z;
  wallLine(K, [[92.6, -11.5], [91.2, -22], [89.8, -30], [87.6, -41], [84.4, -46.6]], .55, { zt: lvl(-4.95), t: .4, col: lin('#8f8a80'), fence: 'fence', fh: 1.15 });
  wallLine(K, [[84.4, -46.6], [79.4, -58], [75.2, -70], [72.6, -80], [71.6, -89]], 1.15, { t: .36, col: lin('#8f8a80'), fence: 'fence', fh: .95 });
  K.chunk = 'WL2'; wallLine(K, [[101.6, -13.5], [100.2, -25], [94.6, -44], [89.4, -58], [85.2, -72], [82.7, -84]], .42, { m: 'plaster', t: .3, post: .75 });
  { const P = resample([[101.6, -13.5], [100.2, -25], [94.6, -44], [89.4, -58], [85.2, -72], [82.7, -84]], 3.2); for (let i = 0; i + 1 < P.length; i++) for (const h of [.72, 1.02]) K.bar('paint', [...P[i], gz(...P[i]) + h], [...P[i + 1], gz(...P[i + 1]) + h], .06, .06, { col: IRON }); }
  wallLine(K, [[70.6, -92], [69.4, -99], [68.4, -106], [66.5, -111.5]], 1.5, { m: 'plaster', t: .22, post: .3 });
  K.chunk = 'WL3'; wallLine(K, [[-97, -62], [-100.5, -84], [-98, -108], [-62, -116.5], [-49, -118], [-49.5, -146]], 1.7, { m: 'concrete', col: lin('#9b978c'), t: .2, post: .15 }); wallLine(K, [[-49, -195.5], [-10, -194], [30, -193.5], [73, -188], [78, -170], [73.5, -146], [70.5, -122]], 1.6, { m: 'concrete', col: lin('#9b978c'), t: .2, post: .15 }); wallLine(K, [[-88, 6], [-80, 34], [-66, 60], [-58, 92], [-64, 110]], 1.7, { m: 'concrete', col: lin('#a39d90'), t: .2, post: .15 });
  K.chunk = 'WL4'; wallLine(K, [[136, 76], [128.6, 76], [126, 60], [127.5, 38], [131, 28]], 1.1, { col: LAT, t: .45 }); wallLine(K, [[158, 76], [136, 76]], 1.1, { col: LAT, t: .45 }); wallLine(K, [[59, 75], [66, 73], [76, 70.5], [84, 70.6]], 1.6, { m: 'plaster', col: lin('#dcd6c8'), t: .22, post: .2 });
  wallLine(K, [[83, -120.5], [82.6, -133], [87.4, -153], [93, -170], [96.8, -184]].map(p => [p[0] + 1.2, p[1]]).slice(2), .9, { m: 'concrete', col: lin('#a8a498'), t: .24 });
  wallLine(K, [[200.8, -42], [201.8, -52], [203.4, -60], [204.6, -68]], .55, { m: 'plaster', t: .3 }); // field edge
  // hoarding and name garden at the bend
  K.chunk = 'SIMS'; K.with(at([70.8, -101], [70.3, -110]), () => { const z = -8.9; for (const u of [.3, 3.4, 6.5]) K.box('paint', u - .06, u + .06, -.06, .06, z - .6, z + 2.4, { col: IRON, f: 'nsew' }); K.box('paint', 0, 6.8, -.05, .05, z + 1.3, z + 4.1, { col: TARW }); K.cell('sWelcome', [6.6, .07, z + 2.9], [.2, .07, z + 2.9], [.2, .07, z + 3.7], [6.6, .07, z + 3.7]); K.box('paint', 0, 6.8, .052, .06, z + 1.35, z + 1.7, { col: lin('#2459a8'), solid: false }); });
  // ---- creeper pergolas on the drive
  K.chunk = 'PERG'; for (const [x, y] of [[37, -12.4], [30.4, 12]]) { const z = gz(x, y); K.with(frame(x, y, 10), () => { K.cyl('plaster', 0, 0, z - .4, z + .45, 1.5, 1.45, 20, { cap: true }); for (let i = 0; i < 6; i++) { const a = i * 60 * D2R; K.cyl('plaster', 1.12 * Math.cos(a), 1.12 * Math.sin(a), z + .45, z + 2.75, .13, .12, 9, { solid: false }); } const ring = K.ngon(0, 0, 1.4, 12); for (let i = 0; i < 12; i++) { const p = ring[i], q = ring[(i + 1) % 12]; K.quad('plaster', [...p, z + 2.7], [...q, z + 2.7], [...q, z + 3], [...p, z + 3], { solid: false }); } K.poly('plaster', ring, z + 2.7, false, { solid: false }); K.poly('plaster', ring, z + 3, true, { solid: false }); }); K.inst.push({ k: 'creeper', x, y, z: z + 2.75, r: x * 9, s: 1 }); }
  // ---- two-wheeler parking pergolas
  K.chunk = 'PARK'; const perg = (x, y, d, L, w, n, h = 2.7) => K.with(frame(x, y, d), () => { const z = gz(x, y); for (let i = 0; i <= n; i++) for (const v of [-w / 2, w / 2]) K.box('plaster', L * i / n - .13, L * i / n + .13, v - .13, v + .13, z - .8, z + h, { f: 'nsew' }); for (const v of [-w / 2, w / 2]) K.box('plaster', -.4, L + .4, v - .12, v + .12, z + h, z + h + .32, { f: 'nsewtb' }); const m = Math.round(L / 1.5); for (let i = 0; i <= m; i++) K.box('plaster', L * i / m - .07, L * i / m + .07, -w / 2 - .5, w / 2 + .5, z + h + .3, z + h + .52, { f: 'nsewtb', solid: false }); K.box('metal', .1, L - .1, -w / 2, w / 2, z + h + .5, z + h + .54, { f: 'tb', col: lin('#8f8c86') }); });
  perg(84.9, 43.4, 102.5, 21, 4.6, 5); perg(75.6, 46, 101, 22, 4.4, 5); perg(82.6, -24.6, 285, 13.5, 3.8, 3); perg(74.9, -22.8, 288, 20, 3.8, 5);
  for (const [x, y, d, n] of [[85.8, 45.5, 102.5, 13], [76.4, 48, 101, 13], [83, -26, 285, 9], [75.6, -25, 288, 13]]) for (let i = 0; i < n; i++) { const c = Math.cos(d * D2R), s = Math.sin(d * D2R), t = i * 1.38; if ((i * 7 + x | 0) % 6 === 0) continue; K.inst.push({ k: 'bike', x: x + c * t, y: y + s * t, z: gz(x + c * t, y + s * t), r: d + 90 + ((i * 37) % 17 - 8), s: 1, c: (i * 5 + (x | 0)) % 6 }); }
  walk([[91.3, -12.6], [90, -24], [88.2, -36], [86.4, -44]].map(p => [p[0] + 2.1, p[1]]), 1.5, (p, a) => { if ((p[1] * 7 | 0) % 4) K.inst.push({ k: 'bike', x: p[0], y: p[1], z: gz(...p), r: a + 78, s: 1, c: Math.abs(p[1] * 3 | 0) % 6 }); });
  // ---- laterite steps from the VB yard, lily pond, lower steps to the workshop court
  K.chunk = 'STEP'; const S1 = [18.6, -113.2], S0 = [9.6, -97.6]; K.with(at(S1, S0), () => { const L = len(S1, S0); K.steps(0, L, -3.4, 3.4, gz(...S1), gz(...S0) + .05, { col: LAT, m: 'stone', n: 38, side: true, base: gz(...S1) - 1.2, ms: 'stone' }); for (const v of [0]) { K.quad('plaster', [0, v - .16, gz(...S1) - .4], [L, v - .16, gz(...S0) - .4], [L, v - .16, gz(...S0) + .8], [0, v - .16, gz(...S1) + .8]); K.quad('plaster', [L, v + .16, gz(...S0) - .4], [0, v + .16, gz(...S1) - .4], [0, v + .16, gz(...S1) + .8], [L, v + .16, gz(...S0) + .8]); K.quad('plaster', [0, v - .22, gz(...S1) + .8], [L, v - .22, gz(...S0) + .8], [L, v + .22, gz(...S0) + .8], [0, v + .22, gz(...S1) + .8]); } });
  { const c = [14.6, -120.6], z = gz(...c), N = 22; for (let i = 0; i < N; i++) { const a = i / N * 6.2832, b = (i + 1) / N * 6.2832, p = (q, r) => [c[0] + r * Math.cos(q), c[1] + r * Math.sin(q)]; const h = Math.sin((a + b) / 2) > .1 ? 1.5 : .5; K.quad('stone', [...p(a, 5), z - .6], [...p(b, 5), z - .6], [...p(b, 5), z + h], [...p(a, 5), z + h], { col: lin('#8c8176') }); K.quad('stone', [...p(b, 4.6), z - .6], [...p(a, 4.6), z - .6], [...p(a, 4.6), z + h], [...p(b, 4.6), z + h], { col: lin('#8c8176') }); K.quad('stone', [...p(a, 5.05), z + h], [...p(b, 5.05), z + h], [...p(b, 4.55), z + h], [...p(a, 4.55), z + h], { col: STONE }); } K.poly('water', Array.from({ length: N }, (_, i) => [c[0] + 4.65 * Math.cos(i / N * 6.2832), c[1] + 4.65 * Math.sin(i / N * 6.2832)]), z + .24, true); for (let i = 0; i < 16; i++) { const a = i * 2.4, r = 1.2 + (i * 1.7) % 3; K.cyl('paint', c[0] + r * Math.cos(a), c[1] + r * Math.sin(a), z + .22, z + .26, .3, .3, 8, { col: lin('#3f6b2c'), solid: false, cap: true }); } }
  { const a = [22.4, -141.2], b = [19.4, -128.6]; K.with(at(a, b), () => K.steps(0, len(a, b), -2.6, 2.6, gz(...a), gz(...b) + .05, { col: LAT, m: 'stone', n: 30, base: gz(...a) - 1, ms: 'stone' })); }
  // red-tiled workshop court with its grey grid
  K.chunk = 'COURT'; const C0 = [[9.6, -152], [14, -150.6], [30, -147.4], [38.4, -147.6], [43.4, -163], [39.6, -172], [10.2, -173.4], [8.6, -158]], cz = -13.14; K.poly('paver', C0, cz, true, { col: lin('#c08a72'), solid: false });
  // ---- basketball, volleyball, football
  // basketball court re-measured from satellite: paved rectangle 128..150 x 52..72
  // (was 137..156 x 39.5..72, 12 m too far south and 6 m too far east)
  K.chunk = 'BALL'; K.quad('court', [128, 52, -11.55], [150, 52, -11.55], [150, 72, -11.55], [128, 72, -11.55], { uv: [0, 0, 1, 1] }); K.box('concrete', 128, 150, 52, 72, -13, -11.56, { f: 'nsew', col: STONE });
  for (const s of [-1, 1]) K.with(frame(139, 62 + s * 8, s > 0 ? -90 : 90), () => { const z = -11.55; K.box('paint', -.12, .12, -.12, .12, z, z + 3.6, { col: lin('#2c4f8a') }); K.bar('paint', [0, 0, z + 3.3], [1.5, 0, z + 3.3], .12, .14, { col: lin('#2c4f8a') }); K.box('paint', 1.5, 1.56, -.9, .9, z + 2.9, z + 3.95, { col: TARW }); K.cell('hoop', [1.57, -.9, z + 2.9], [1.57, .9, z + 2.9], [1.57, .9, z + 3.95], [1.57, -.9, z + 3.95]); for (let i = 0; i < 10; i++) { const a = i * 36 * D2R, b = (i + 1) * 36 * D2R; K.bar('paint', [1.85 + .23 * Math.cos(a), .23 * Math.sin(a), z + 3.05], [1.85 + .23 * Math.cos(b), .23 * Math.sin(b), z + 3.05], .03, .03, { col: lin('#d8501f') }); } K.cut('net', [1.72, -.2, z + 2.6], [1.98, .2, z + 2.6], [2.05, .22, z + 3.05], [1.65, -.22, z + 3.05], 1, { }); });
  K.with(frame(170, 47.5, 0), () => { const z = gz(170, 47.5); for (const v of [-4.9, 4.9]) K.cyl('paint', 0, v, z - .5, z + 2.5, .06, .05, 7, { col: lin('#3a6ea5') }); K.cut('net', [0, -4.9, z + 1.4], [0, 4.9, z + 1.4], [0, 4.9, z + 2.35], [0, -4.9, z + 2.35], 10, { block: false }); for (const [a, b] of [[[-9, -4.5], [9, -4.5]], [[-9, 4.5], [9, 4.5]], [[-9, -4.5], [-9, 4.5]], [[9, -4.5], [9, 4.5]]]) { const p = K.F.w(...a), q = K.F.w(...b); K.with(frame(0, 0, 0), () => ribbon(K, resample([p, q], 1.5), .08, .04, TARW)); } });
  // ---- power line along the road, floodlights, street lamps
  K.chunk = 'POLE'; K.wires = []; const poles = [[104.6, 62], [104.8, 40], [107.2, -13.5], [101.5, -31], [92.6, -56], [84.8, -84], [83.2, -109], [87, -133], [93.6, -158], [101, -186]]; let prev = null; for (const [x, y] of poles) { const z = gz(x, y), a = 80; K.with(frame(x, y, a), () => { K.box('paint', -.09, .09, -.09, .09, z - .5, z + 8.6, { col: lin('#5d3626') }); for (const h of [8.2, 7.4]) K.box('paint', -.05, .05, -.85, .85, z + h, z + h + .09, { col: lin('#5d3626'), solid: false }); for (const v of [-.75, 0, .75]) K.cyl('paint', 0, v, z + 8.28, z + 8.5, .05, .04, 6, { col: TARW, solid: false }); }); const T = [-.75, 0, .75].map(v => { const w = frame(x, y, a).w(0, v); return [w[0], w[1], z + 8.5]; }); if (prev) T.forEach((t, i) => K.wires.push([prev[i], t])); prev = T; }
  for (const [x, y] of [[134.6, 40], [158, 71], [134.6, 71.5], [158, 40]]) { const z = gz(x, y); K.with(frame(x, y, 0), () => { K.cyl('paint', 0, 0, z - .5, z + 9, .11, .07, 8, { col: lin('#7d8285') }); K.box('paint', -.5, .5, -.12, .12, z + 8.8, z + 9.3, { col: IRON, solid: false }); }); }
  const lamp = (x, y) => { const z = gz(x, y); K.with(frame(x, y, 0), () => { K.cyl('paint', 0, 0, z - .3, z + .5, .1, .08, 8, { col: IRON }); K.cyl('paint', 0, 0, z + .5, z + 3.6, .05, .045, 7, { col: TARW }); K.cyl('paint', 0, 0, z + 3.6, z + 3.95, .1, .2, 9, { col: lin('#f2ecd2'), solid: false }); K.cyl('paint', 0, 0, z + 3.95, z + 4.05, .22, .06, 9, { col: IRON, solid: false }); }); K.lights.push([x, y, z + 3.8]); };
  for (const [x, y] of [[22.5, 20.8], [33.4, 16], [41.5, 25.5], [58.6, 22.2], [36.4, -28], [44.5, -20], [57.6, -16.5], [68.8, -4], [-1.2, 43], [22.4, -56], [-43, 12], [-46, -14], [-37.5, -41], [120, 30], [108.4, 24.6], [152, 24], [64.5, 60], [90, 58]]) lamp(x, y);
  // ---- benches, bins, notice boards, planters
  K.chunk = 'FURN'; const bench = (x, y, d) => { const z = gz(x, y); K.with(frame(x, y, d), () => { for (const u of [-.75, .75]) K.box('plaster', u - .1, u + .1, -.2, .2, z - .2, z + .4, { f: 'nsew' }); K.box('concrete', -1, 1, -.24, .24, z + .4, z + .48, { col: lin('#c9c2b2') }); }); }; for (const [x, y, d] of [[-38.6, 16, 70], [-41, 4, 80], [-41.6, -10, 95], [-39, -26, 115], [122, 12, 90], [121, 26, 60], [133.4, 50, 90], [133.4, 60, 90], [26, -120, 40], [6, -100, 20]]) bench(x, y, d);
  const bin = (x, y) => { const z = gz(x, y); K.with(frame(x, y, 20), () => { K.box('paint', -.24, .24, -.24, .24, z - .1, z + .85, { col: lin('#1c7a5a') }); K.box('paint', -.28, .28, -.28, .28, z + .85, z + .95, { col: lin('#155a43'), solid: false, f: 'nsewtb' }); }); }; for (const [x, y] of [[121.5, 6.5], [122.4, 8.2], [-36, 30], [38, -30.5], [131, 14], [104.6, -116.4]]) bin(x, y);
  const board = (x, y, d) => { const z = gz(x, y); K.with(frame(x, y, d), () => { for (const u of [-.95, .95]) K.box('paint', u - .05, u + .05, -.05, .05, z - .3, z + 2.1, { col: WOOD, f: 'nsewt' }); K.box('paint', -1, 1, -.05, .05, z + .85, z + 2, { col: WOOD }); K.cell('notice', [-.95, -.06, z + .9], [.95, -.06, z + .9], [.95, -.06, z + 1.95], [-.95, -.06, z + 1.95]); }); }; board(-9.6, 42, 13); board(10.8, 46.4, 190); board(98.4, -118.6, 90); board(-34.6, 33.4, 40);
  K.with(NB, () => { for (let i = 0; i < 7; i++) { K.put('pot', 47.6 + i * 1.6, -13.8, gz(...NB.w(47.6 + i * 1.6, -13.8)), i * 40); } }); K.with(AB, () => { for (const [u, v] of [[18.9, 3.6], [18.9, -3.6], [16.6, 6], [16.6, -6], [11.7, 2.9], [11.7, -2.9]]) K.put('areca', u, v, gz(...AB.w(u, v)), v * 30); });
}

export { wallLine };
export function vehicles(K) {
  const V = (k, x, y, r, c = 0) => K.inst.push({ k, x, y, z: gz(x, y), r, s: 1, c });
  // four of these buses stand where the 2018 drone photo shows buses (north drive); the other positions are made up
  for (const [x, y, r] of [[6.5, 45.4, -14], [18.6, 41.9, -17], [30.6, 37.7, -20], [42.4, 33.2, -21], [55, 26.6, -26], [59.2, 29.7, -26], [50.6, 48.6, 72], [36.2, 5.6, 238], [34, -16.6, 128], [40.4, -27.6, 128], [57.4, -30.6, 222], [49.6, -38.2, 222]]) V('bus', x, y, r);
  const cars = [['hatch', 20.4, 18, 46, 0], ['sedan', 25.4, 25.6, 100, 1], ['suv', 14.8, -12.4, -58, 5], ['suv', 20, -16.6, -40, 1], ['sedan', 27.6, -20.4, -20, 1],
    ['sedan', -6.4, -40, 104, 1], ['hatch', -4.6, -47.6, 104, 0], ['suv', -45.6, 2.4, 96, 2], ['hatch', -46.6, -6, 92, 0], ['sedan', -45.4, -20, 74, 2], ['suv', -30.6, 28.4, 130, 0],
    ['hatch', -12.6, -92.4, 200, 0], ['sedan', -7.6, -90.6, 205, 1], ['hatch', -40, -86, 100, 0],
    ['suv', 60.4, 57, 165, 2], ['hatch', 61.6, 52.4, 165, 4], ['sedan', 62.8, 48, 165, 0], ['suv', 64, 43.6, 165, 1], ['hatch', 65, 39.6, 165, 3], ['sedan', 71.4, 57.6, 345, 1], ['hatch', 72.7, 53, 345, 0], ['suv', 73.4, 48.6, 345, 0], ['sedan', 62, 66, 150, 5],
    ['hatch', 78.4, 31.2, 20, 0], ['sedan', 84, 32.6, 14, 1], ['van', 88.6, 20.6, -8, 0], ['hatch', 86.6, 15.4, -6, 0], ['hatch', 86.2, 12.2, -8, 1], ['suv', 76.6, 9.6, 60, 0], ['sedan', 109.2, 28.4, 150, 0], ['hatch', 111, 25.2, 146, 0], ['suv', 112, 21.6, 160, 4], ['sedan', 108.4, 18.6, 164, 0], ['suv', 113.4, 16.4, 168, 3], ['hatch', 108.6, 12.8, 172, 0], ['sedan', 109.6, 8.2, 176, 1], ['hatch', 104.4, -2.6, 196, 3], ['sedan', 101.2, -5.4, 200, 0],
    ['suv', 91.6, -133.4, 100, 1], ['hatch', 95.4, -134.6, 98, 0], ['suv', 93.8, -128.6, 10, 2], ['suv', 100.6, -139.6, 20, 0], ['hatch', 103.4, -133.8, 340, 1], ['sedan', 66, -98, 340, 3], ['hatch', 74, -103.4, 80, 1], ['hatch', 24.6, -148, 5, 0], ['sedan', 146, 28, 20, 1], ['sedan', 128.6, 14, 85, 0], ['hatch', 128, 2, 88, 5]];
  for (const c of cars) V(...c);
}

export function planting(K, trees) {
  const P = (k, x, y, s = 1, r = (x * 53 + y * 31) % 360) => K.inst.push({ k, x, y, z: gz(x, y) - .05, r, s });
  // no scattered trees where the drone photo shows houses, yards, lanes or the open field
  const clear = [[[111, -30], [139, -30], [139, -66], [109, -66]], [[129, 6], [138.6, 6], [139, -34], [129.6, -34]], [[83.6, -88], [104, -68], [133, -68], [153, -90], [153, -108], [84, -108]], [[145, 28], [198, 24], [202, -40], [207, -90], [214, -118], [138, -118], [138, -50]], [[119, -23], [132, -24], [132, -33], [118, -32]]], inside = (P, x, y) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [a, b] = P[i], [c, d] = P[j]; if (b > y !== d > y && x < (c - a) * (y - b) / (d - b) + a) r = !r; } return r; };
  const kinds = ['broad', 'tall', 'coco', 'shrub']; for (const [x, y, k, s, r] of trees) if (!clear.some(P => inside(P, x, y))) K.inst.push({ k: kinds[k], x, y, z: (x > -159 && x < 259 && y > -239 && y < 209 ? gz(x, y) : null), r, s });
  // royal palms on both strip lawns and along the CLC plaza
  for (const [x, y] of [[10, 50.2], [15.6, 48.8], [21.2, 47], [27, 45.2], [32.6, 43.2], [38, 41.2], [43, 39], [47.6, 37.4]]) P('royal', x, y, .95 + (x % 3) * .06);
  for (const [x, y] of [[43, -48.4], [48.4, -46.2], [53, -42], [57.6, -38], [61.6, -33.4], [65.4, -28]]) P('royal', x, y, .95 + (x % 3) * .06);
  for (let a = 160; a <= 230; a += 5.4) { const p = pol(56.2 + (a % 3) * .3, a); P('royal', p[0], p[1], .82 + (a % 7) * .03); }
  // young trees in front of both Admin Block wings, big shade trees at the south lawn
  K.with(AB, () => { for (const s of [1, -1]) for (let i = 0; i < 6; i++) { const [x, y] = AB.w(9.7 + (i % 2) * .7, s * (12.6 + i * 4.1)); P('young', x, y, .84 + ((i * 7 + (s > 0 ? 0 : 3)) % 5) * .06); } });
  for (const [k, x, y, s] of [['broad', 24, -47.4, .78], ['broad', 30.6, -51.4, .7], ['tall', 20.6, -36, .62], ['young', 33.4, -40.6, 1], ['young', 14.6, 37.6, .6], ['young', 20.6, 31, .62], ['young', 40.4, 23.6, .52], ['young', 45.6, -17.4, .55], ['broad', 74.6, 27.8, .62], ['broad', 81, 34.8, .55], ['tall', 71.4, 38.8, .6], ['coco', 68.4, 66.4, .8], ['coco', 80, 38, .72], ['coco', 87.6, 37.6, .75], ['coco', 77.4, 56, .8],
    ['tall', 77.6, -14.6, .62], ['tall', 81.4, -18.4, .68], ['tall', 85, -15, .6], ['tall', 86.6, -23, .66], ['tall', 78.6, -31, .7], ['broad', 72, -45, .7], ['tall', 80.4, -46.4, .66], ['broad', 69.6, -13.6, .55], ['broad', 72.4, 2.6, .42], ['broad', 72, 11.6, .4], ['broad', 122, 20, .8], ['broad', 124, 34, 1], ['broad', 116, 38, .95], ['broad', 109, 44, .9], ['tall', 121, -2, .8], ['broad', 118.6, -14, .9], ['broad', 126.4, -14, .85], ['tall', 108, -17, .7],
    ['broad', -40.6, -60, .6], ['broad', -8, -71, .55], ['tall', 1.4, -86, .62], ['broad', 2, -92.6, .8], ['broad', -2, -108, .9], ['tall', -14, -107, .8], ['broad', 23.4, -103, .85], ['broad', 28, -110, .8], ['broad', 30, -141.6, .6], ['broad', 25.6, -138, .62], ['broad', 34.6, -146, .5], ['broad', 57.6, -96, .8], ['tall', 63.6, -118, .8], ['broad', 78.6, -148, .9], ['broad', 74, -134, .8], ['broad', 84.6, -110, .95], ['broad', 86.4, -118, 1], ['tall', 90, -112, .8], ['broad', 92.6, -121, .85], ['broad', 86, -101, .7]]) P(k, x, y, s);
  // clipped bushes on the lawn edges
  const edge = (id, d, n, off = -1) => { const g = GROUND.find(q => q.id === id); let Q = g.p === 'ellipse' ? ELL(g) : smooth(g.p, 2); if (area(Q) < 0) Q = [...Q].reverse(); const cx = Q.reduce((s, p) => s + p[0], 0) / Q.length, cy = Q.reduce((s, p) => s + p[1], 0) / Q.length; let i = 0; walk(Q, d, p => { const l = len(p, [cx, cy]); P('topiary', p[0] + (cx - p[0]) / l * 1.1, p[1] + (cy - p[1]) / l * 1.1, .85 + (i++ % 3) * .12); }, true); };
  edge('heart', 7.2); edge('oval', 9.6); edge('north', 11); edge('south', 11);
  P('bougain', 25.7, -2, 1); P('hedgeY', 26.8, -.6, .8);
  // flowering edge between the lane and the amphitheatre, hedges at the blocks, gate garden
  for (let i = 0; i < 9; i++) { const p = AB.w(-13.4 - (i % 2) * .8, -34 - i * 1.5); P(i % 3 ? 'hedgeY' : 'shrub', p[0], p[1], .9); const q = AB.w(-13.6 - (i % 2) * .8, 34 + i * 1.4); P(i % 3 ? 'hedgeY' : 'shrub', q[0], q[1], .9); }
  K.with(AB, () => { for (let i = 0; i < 9; i++) for (const s of [1, -1]) { const p = AB.w(-7.7, s * (11.4 + i * 2.7)); P(i % 4 === 3 ? 'bougain' : 'shrub', p[0], p[1], .62); } });
  for (let a = -10; a <= 10; a += 3.3) { const p = AB.w(95 - 25.4 * Math.cos(a * D2R), 25.4 * Math.sin(a * D2R)); P(a > 3 || a < -3 ? 'shrub' : 'hedgeY', p[0], p[1], .7); }
  for (const [x, y] of [[62, -90], [66, -101], [30, -84], [40, -82], [50, -79.4], [34, -192], [28, -191], [22, -190.4], [15, -190], [44, -186], [2, -189], [-8, -190]]) P('banana', x, y, 1.1);
  // grass tufts along walls and slopes (deterministic scatter)
  let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < 1500; i++) { const x = -150 + rnd() * 390, y = -220 + rnd() * 410; K.inst.push({ k: 'tuft', x, y, z: gz(x, y) - .04, r: rnd() * 360, s: .7 + rnd() * .9, scatter: 1 }); }
}
