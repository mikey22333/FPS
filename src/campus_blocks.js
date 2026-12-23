// RB, VB, AK blocks, auditoriums, ladies' hostels. Footprints from layout.js, heights partly measured in the calibrated 2018 drone photo (RB and VB roof edges, AUD1 and AUD2 roofs), the rest by eye (AK, hostels, TALL, floor levels).
import { FP, WS, frame, D2R } from './layout.js';
import { lin } from './kit.js';
const STONE = lin('#a9a294'), FLOOR = lin('#b9b2a4'), RED = lin('#a3282b'), MAR = lin('#6d2422'), BRK = [1, 1, 1], DARK = lin('#23211f');

export const area = P => P.reduce((s, p, i) => { const q = P[(i + 1) % P.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;
export const ccw = P => area(P) > 0 ? P : [...P].reverse();
export const len = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1]);
export const lerp2 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
// offset polygon (d > 0 outwards, ccw)
export function offset(P, d) { const n = P.length, L = P.map((a, i) => { const b = P[(i + 1) % n], l = len(a, b), nx = (b[1] - a[1]) / l, ny = -(b[0] - a[0]) / l; return [a[0] + nx * d, a[1] + ny * d, (b[0] - a[0]) / l, (b[1] - a[1]) / l]; });
  return P.map((_, i) => { const p = L[(i + n - 1) % n], q = L[i], den = p[2] * q[3] - p[3] * q[2]; if (Math.abs(den) < .08) return [q[0], q[1]]; const t = ((q[0] - p[0]) * q[3] - (q[1] - p[1]) * q[2]) / den; return [p[0] + p[2] * t, p[1] + p[3] * t]; }); }
export const shell = (K, P, z0, z1, fn) => P.forEach((a, i) => { const b = P[(i + 1) % P.length], L = len(a, b), o = fn ? fn(i, L, a, b) : {}; if (o) K.wall(a, b, z0, z1, o); });
export function band(K, P, z0, z1, e, o = {}) { const Q = offset(P, e), n = P.length, s = { solid: false, ...o }, m = o.m || 'plaster'; P.forEach((p, i) => { const j = (i + 1) % n; K.quad(m, [...Q[i], z0], [...Q[j], z0], [...Q[j], z1], [...Q[i], z1], s); K.quad(m, [...Q[i], z1], [...Q[j], z1], [...P[j], z1], [...P[i], z1], s); K.quad(m, [...P[i], z0], [...P[j], z0], [...Q[j], z0], [...Q[i], z0], s); }); }
const ROOFC = lin('#8f8d86');
export function flatRoof(K, P, z, par = .95, o = {}) { K.poly('concrete', P, z, true, { col: o.col || ROOFC }); if (!par) return; const Q = offset(P, -.24), n = P.length; P.forEach((p, i) => { const j = (i + 1) % n; K.quad('plaster', [...Q[j], z], [...Q[i], z], [...Q[i], z + par], [...Q[j], z + par]); K.quad('plaster', [...p, z + par], [...P[j], z + par], [...Q[j], z + par], [...Q[i], z + par], { solid: false }); }); }
// open gallery cut into a wall: slab, soffit, back wall with doors, piers and a railing. a->b with the interior on the left
export function gallery(K, a, b, floors, h, o = {}) {
  const L = len(a, b), F = frame(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0]) / D2R), d = o.d || 2, n = o.n || Math.round(L / 3.6), g = L / n;
  K.with(F, () => floors.forEach((z, k) => { const t = z + h;
    K.quad('concrete', [0, 0, z], [L, 0, z], [L, d, z], [0, d, z], { col: FLOOR, sub: 2.4 }); K.quad('plaster', [0, d, t], [L, d, t], [L, 0, t], [0, 0, t], { sub: 2.4 });
    K.wall([0, d], [L, d], z, t, { op: Array.from({ length: n }, (_, i) => i % 2 === (k & 1) ? [{ x: g * i + g * .12, w: 1.1, z: z + .02, h: 2.3, t: 'win', c: 'door', r: .1 }, { x: g * i + g * .5, w: g * .4, z: z + 1, h: 1.3, t: 'win', c: 'win3', r: .1 }] : [{ x: g * i + g * .18, w: g * .64, z: z + 1, h: 1.35, t: 'win', c: 'win4', r: .1 }]).flat() });
    K.quad('plaster', [0, d, z], [0, 0, z], [0, 0, t], [0, d, t]); K.quad('plaster', [L, 0, z], [L, d, z], [L, d, t], [L, 0, t]);
    for (let i = 1; i < n; i++) if (o.round) K.cyl('plaster', g * i, .22, z, t, .2, .2, 9); else K.box('plaster', g * i - .16, g * i + .16, .02, .42, z, t, { f: 'nsew' });
    for (let i = 0; i < n; i++) { const p = i ? g * i + .16 : 0, q = i < n - 1 ? g * (i + 1) - .16 : L; if (o.rail === 'glass') K.cut('rail', [p, .1, z + .1], [q, .1, z + .1], [q, .1, z + 1], [p, .1, z + 1], 2); else K.cut(o.rail || 'conc', [p, .1, z], [q, .1, z], [q, .1, z + .95], [p, .1, z + .95], 1); }
  }));
}
const at = (a, b) => frame(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0]) / D2R);
const grid = (K, L, n, floors, w, h, sill, o = {}) => floors.flatMap(z => K.row(L, n, w, z + sill, h, { c: 'win3', ...o }));

export function rbBlock(K) {
  const P = ccw(FP.RB), F = [5, 9.4, 13.9, 18.4], R = 22.9, T = 24.6, z0 = -.6; K.chunk = 'RB1';
  shell(K, P, z0, T, (i, L) => {
    if (i === 5) { const op = [{ x: 2.3, w: 11.6, z: 5, h: 3.5, t: 'open', r: .05 }, { x: 2.3, w: 11.6, z: 9.4, h: 3.5, t: 'open', r: .05 }, { x: 2.3, w: 11.6, z: 13.9, h: 3.5, t: 'open', r: .05 }]; for (let k = 0; k < 4; k++) op.push({ x: 2.3 + 2.9 * k + .06, w: 2.78, z: 20.3, h: 1.6, t: 'win', c: 'strip', r: .14 }); return { op }; }
    if (i === 2) return { op: [...grid(K, 6, 2, F.slice(0, 3), 1.15, 1.2, 1.3, { c: 'winS', sh: .4 }).map(q => ({ ...q, x: q.x + 7.6 })), { x: 1.2, w: 5, z: 20.3, h: 1.6, t: 'win', c: 'strip', r: .14 }, ...grid(K, 6, 2, F.slice(0, 3), 1.5, 1.35, 1.1, { sh: .45 }).map(q => ({ ...q, x: q.x + .8 }))] };
    if (i === 7) return { op: grid(K, L, 9, [.9, ...F], 1.8, 1.4, 1.1, { sh: .5 }) };
    if (L > 6) return { op: grid(K, L, Math.max(2, Math.round(L / 4.4)), [.9, ...F], 1.7, 1.35, 1.1, { sh: .5 }) };
    return {};
  });
  K.chunk = 'RB2'; band(K, P, 23.2, 23.55, .28); band(K, P, T - .12, T + .02, .12);
  const a = P[5], b = P[6], G = at(a, b), p = G.w(2.3, .05), q = G.w(13.9, .05); gallery(K, p, q, [9.4, 13.9], 3.5, { d: 2.2, n: 3, rail: 'conc' });
  { const lp = G.w(8.1, 1.2); K.lights.push({ p: [lp[0], lp[1], 6.2], c: '#ffe0a8', i: .9, d: 11 }); }
  K.with(G, () => { K.quad('concrete', [2.3, 0, 5], [13.9, 0, 5], [13.9, 4.6, 5], [2.3, 4.6, 5], { col: FLOOR }); K.quad('plaster', [2.3, 4.6, 8.5], [13.9, 4.6, 8.5], [13.9, 0, 8.5], [2.3, 0, 8.5]); K.wall([2.3, 4.6], [13.9, 4.6], 5, 8.5, { op: [{ x: .6, w: 2.8, z: 5.02, h: 2.7, t: 'win', c: 'glass' }, { x: 4.3, w: 3, z: 5.02, h: 2.7, t: 'win', c: 'door2' }, { x: 8.2, w: 2.8, z: 5.02, h: 2.7, t: 'win', c: 'glass' }] }); K.quad('plaster', [2.3, 4.6, 5], [2.3, 0, 5], [2.3, 0, 8.5], [2.3, 4.6, 8.5]); K.quad('plaster', [13.9, 0, 5], [13.9, 4.6, 5], [13.9, 4.6, 8.5], [13.9, 0, 8.5]);
    for (const u of [2.5, 6.2, 10, 13.7]) K.box('plaster', u - .28, u + .28, .02, .6, 4.6, 8.5, { f: 'nsew' }); for (const s of [0, 1]) K.sub(8.1, -1.1 + s * 0, 90, () => { }); K.box('plaster', 1.9, 14.3, -.35, 0, 8.55, 8.95, { f: 'sewtb', solid: false }); K.box('plaster', 1.9, 14.3, -.35, 0, 13.0, 13.4, { f: 'sewtb', solid: false }); K.box('plaster', 1.9, 14.3, -.35, 0, 17.5, 17.9, { f: 'sewtb', solid: false });
    K.box('concrete', 2, 14.2, -1.5, 0, 4.2, 5, { col: FLOOR, f: 'sewt' }); K.box('concrete', 2.3, 13.9, -1.85, -1.5, 4.2, 4.95 - .3, { col: FLOOR, f: 'sewt' }); K.cell('sRB', [14.6, -.06, 7.4], [17, -.06, 7.4], [17, -.06, 8.1], [14.6, -.06, 8.1]); });
  // terrace: slab, light well surround, lift head, red sheet canopy added by the time of the newest aerial
  flatRoof(K, P, R, T - R); K.chunk = 'RB3'; K.with(frame(-45, 48, 12), () => { K.box('plaster', -4, 3.2, 6, 14, R, 26.9, { mt: 'concrete' }); K.hip(-5.5, 4.5, -13, 4, 25.3, 2, { axis: 'v', m: 'metal', col: RED, h0: 1, h1: 1, fin: false, ov: .5 }); for (const u of [-5.4, 4.4]) for (const v of [-12.6, -7, -1.4, 3.6]) K.box('plaster', u - .15, u + .15, v - .15, v + .15, R, 25.1, { f: 'nsew' }); });
  K.with(frame(-52, 38, -12), () => { K.box('plaster', -4.6, 2.6, -1.4, 3.8, R, 25.9, { mt: 'concrete' }); });
}

const VB = [[-37.1, -78.1], [-34, -93.2], [-10.4, -86.4], [-10.1, -87.3], [-5.4, -85.9], [-4.6, -82.2], [-1.7, -81.3], [1.2, -78], [.9, -74], [-.6, -72.1], [-20.1, -63.6], [-22.1, -63], [-24.1, -63.9], [-34.1, -76.1]];
export function vbBlock(K) {
  const P = ccw(VB), F = [-1.4, 2.2, 5.9, 9.6, 13.3, 17], T = 20.9, z0 = -3.4, hood = { sh: .55, c: 'win3' }; K.chunk = 'VB1';
  shell(K, P, z0, T, (i, L) => {
    if (i === 1) return { op: [...F.slice(1).flatMap(z => K.row(L, 5, 1.75, z + 1, 1.35, hood)), ...[0, 1, 2].map(k => ({ x: L * (k + .5) / 5 - .9, w: 1.8, z: -.5, h: 1.35, t: 'win', c: 'win3', sh: .5 })), { x: L - 7.6, w: 2.7, z: -1.4, h: 2.6, t: 'win', c: 'door2', r: .4 }, { x: L - 4.5, w: 2.4, z: -1.4, h: 2.6, t: 'win', c: 'glass', r: .4 }] };
    if (i === 3) return { op: F.map(z => ({ x: .5, w: 1.1, z: z + 1.2, h: .95, t: 'win', c: 'winS', sh: .4 })).concat(F.slice(1).map(z => ({ x: 2.7, w: 1.6, z: z + .2, h: 2.2, t: 'dark', c: 'darkw', r: .5 }))) };
    if (i === 6 || i === 5) return { op: F.map(z => ({ x: L / 2 - .85, w: 1.7, z: z + 1, h: 1.35, t: 'win', ...hood })) };
    if (i === 7) return { op: F.map(z => ({ x: L / 2 - .85, w: 1.7, z: z + 1, h: 1.35, t: 'win', ...hood })) };
    if (i === 9) return { op: [{ x: 1.2, w: L - 2.4, z: F[1], h: 3.05, t: 'open', r: .05 }, { x: 1.2, w: L - 2.4, z: F[2], h: 3.05, t: 'open', r: .05 }, { x: 1.2, w: L - 2.4, z: F[3], h: 3.05, t: 'open', r: .05 }, { x: 1.2, w: L - 2.4, z: F[4], h: 3.05, t: 'open', r: .05 }, { x: 1.2, w: L - 2.4, z: F[5], h: 3.05, t: 'open', r: .05 }, { x: L / 2 - 1.6, w: 3.2, z: -1.4, h: 2.7, t: 'win', c: 'door2', r: .4 }, { x: 2.4, w: 3, z: -.4, h: 1.4, t: 'win', c: 'win4' }, { x: L - 5.4, w: 3, z: -.4, h: 1.4, t: 'win', c: 'win4' }] };
    if (L > 6) return { op: F.flatMap(z => K.row(L, Math.round(L / 4), 1.7, z + 1, 1.35, hood)) };
    return {};
  });
  const G = at(P[9], P[10]), L = len(P[9], P[10]); gallery(K, G.w(1.2, .05), G.w(L - 1.2, .05), F.slice(1), 3.05, { d: 2.1, n: 5, round: true, rail: 'conc' });
  { const lp = G.w(L / 2, 1.2); K.lights.push({ p: [lp[0], lp[1], F[1] + 1.2], c: '#ffe0a8', i: .9, d: 11 }); }
  K.chunk = 'VB2'; band(K, P, T - .28, T + .12, .55);
  K.with(G, () => { K.box('plaster', L / 2 - 2.6, L / 2 + 2.6, -2.6, 0, 1.45, 1.75, { f: 'sewtb' }); for (const u of [L / 2 - 2.3, L / 2 + 2.3]) K.cyl('plaster', u, -2.3, -2.6, 1.45, .2, .2, 9); K.cell('sVB', [L / 2 - 1.3, -2.64, 1.48], [L / 2 + 1.3, -2.64, 1.48], [L / 2 + 1.3, -2.64, 2.1], [L / 2 - 1.3, -2.64, 2.1]); K.box('concrete', L / 2 - 2.8, L / 2 + 2.8, -2.8, 0, -3, -1.4, { col: FLOOR, f: 'sewt' }); });
  { const H = at(P[1], P[2]), l = len(P[1], P[2]); K.with(H, () => { K.box('plaster', l - 8.4, l - 1.6, -2.2, 0, 1.35, 1.6, { f: 'sewtb' }); for (const u of [l - 8.1, l - 5, l - 1.9]) K.box('plaster', u - .16, u + .16, -2.1, -1.75, -3.2, 1.35, { f: 'nsew' }); K.box('concrete', l - 9, l - 1, -2.6, 0, -3.4, -1.42, { col: FLOOR, f: 'sewt' }); for (let i = 0; i < 6; i++) K.pbox('plaster', (x, z, d = 0) => [x, -d, z], l * (i + .02) / 5, l * (i + .02) / 5 + .12, 2, T - .3, .1); }); }
  // corner balcony on the fifth floor
  { const Q = [P[5], P[6], P[7], P[8]], R = offset(P, 1).slice(5, 9); for (let i = 0; i < 3; i++) { K.quad('plaster', [...R[i], 16.3], [...R[i + 1], 16.3], [...R[i + 1], 17.05], [...R[i], 17.05]); K.quad('concrete', [...R[i], 17.04], [...R[i + 1], 17.04], [...Q[i + 1], 17.04], [...Q[i], 17.04], { col: FLOOR }); K.quad('plaster', [...Q[i], 16.3], [...Q[i + 1], 16.3], [...R[i + 1], 16.3], [...R[i], 16.3]); K.cut('rail', [...R[i], 17.05], [...R[i + 1], 17.05], [...R[i + 1], 18], [...R[i], 18], 2); } }
  // terrace with the two set-back upper rooms and the stair tower
  flatRoof(K, P, T, .75); K.chunk = 'VB3';
  const up = (Q, z, n, o = {}) => { const C = ccw(Q); shell(K, C, T, z, (i, l) => ({ op: l > 3.5 ? K.row(l, Math.max(1, Math.round(l / 4.4)), 1.7, T + 1.3, 1.4, { c: 'win3' }) : [] })); band(K, C, z - .3, z + .05, .4); K.poly('concrete', offset(C, .4), z + .06, true, { col: STONE }); };
  up([[-36.6, -78.3], [-33.7, -92.7], [-22.6, -89.5], [-26.6, -69], [-33.8, -75.8]], 25.2); up([[-4.4, -81.8], [-1.8, -80.9], [.8, -77.8], [.5, -74.2], [-.9, -72.5], [-9.6, -68.6], [-13.5, -76.5]], 25.2); up([[-10.4, -87], [-5.8, -85.6], [-7, -81.6], [-11.6, -83]], 24, 0);
  K.with(frame(-29.5, -81, -15), () => { for (let i = 0; i < 5; i++) K.box('plaster', -3.6, 7.4, -6 + i * 2.9, -5.7 + i * 2.9, 25.4, 25.8, { solid: false }); K.box('plaster', -3.8, -3.4, -6.4, 6.6, 25.4, 25.75, { solid: false }); });
  K.box('paint', -5.9, -4.6, -75, -73.9, 25.3, 26.5, { col: RED }); K.box('plaster', -8.5, -4, -78, -75.6, 25.3, 26.2, { mt: 'concrete' });
}

export function akBlock(K) {
  const P = ccw(FP.AK), F = [-.5, 3.4, 7.3, 11.2, 15.1, 19, 22.9], T = 28.2, z0 = -3; K.chunk = 'AK1';
  shell(K, P, z0, T, (i, L) => {
    if (i === 0) return { op: F.flatMap(z => K.row(L, 7, 2.4, z + 1, 1.4, { c: 'win4', sh: .5 })) };
    if (i === 1) return { op: F.flatMap(z => K.row(L, 7, 2.6, z + 1, 1.5, { c: 'win4', sh: .5 })) };
    if (i === 8) return { op: F.slice(1).flatMap(z => K.row(L, 7, 1.7, z + 1, 1.4, { c: 'win3', sh: .5 })).concat([{ x: L - 9, w: 3.4, z: -.5, h: 2.8, t: 'win', c: 'door2', r: .3 }, { x: L - 14, w: 3, z: .4, h: 1.5, t: 'win', c: 'win4' }, { x: 5, w: 3, z: .4, h: 1.5, t: 'win', c: 'win4' }]) };
    return { op: F.flatMap(z => K.row(L, Math.max(1, Math.round(L / 3.6)), 2.1, z + .8, 1.9, { c: 'win4', r: .3 })) };
  });
  // vertical fins along the curved east side, seen from the VB yard
  K.chunk = 'AK2'; for (let i = 2; i < 8; i++) { const a = P[i], b = P[i + 1], L = len(a, b), n = Math.max(2, Math.round(L / 1.8)); K.with(at(a, b), () => { for (let k = 0; k <= n; k++) K.box('plaster', L * k / n - .11, L * k / n + .11, -.75, 0, 2.6, 25.8, { f: 'sewtb', solid: false }); for (const z of F.slice(1)) K.box('plaster', 0, L, -.45, 0, z - .35, z - .1, { f: 'stb', solid: false }); }); }
  band(K, P, 26, 26.5, .85); band(K, P, T - .14, T + .02, .14); flatRoof(K, P, 27, 1.2);
  K.with(frame(-68, -87, -13), () => { K.box('plaster', -5, 5, -4, 4, 27, 31.6, { mt: 'concrete' }); K.box('plaster', -5.3, 5.3, -4.3, 4.3, 31.3, 31.6, { mt: 'concrete', f: 'nsewtb', solid: false }); K.box('plaster', 9, 14, -2, 3, 27, 30, { mt: 'concrete' }); K.cyl('paint', -12, 2, 27, 29.6, 1.3, 1.3, 14, { col: DARK, cap: true }); K.cyl('paint', -12, -2, 27, 29.6, 1.3, 1.3, 14, { col: DARK, cap: true }); });
  K.with(at(P[8], P[0]), () => { const L = len(P[8], P[0]); K.box('plaster', L - 11, L - 3.6, -3.2, 0, 2.7, 3, { f: 'sewtb' }); for (const u of [L - 10.6, L - 4]) K.box('plaster', u - .2, u + .2, -3, -2.6, -3, 2.7, { f: 'nsew' }); K.cell('sAK', [L - 8.7, -3.24, 2.72], [L - 5.9, -3.24, 2.72], [L - 5.9, -3.24, 3.4], [L - 8.7, -3.24, 3.4]); K.box('concrete', L - 11, L - 3.6, -3.4, 0, -2.4, -.5, { col: FLOOR, f: 'sewt' }); const lp = K.F.w(L / 2, -1.6); K.lights.push({ p: [lp[0], lp[1], 1.6], c: '#ffe0a8', i: .9, d: 11 }); });
}

export function auditoriums(K) {
  { // rear hall next to CLC: tall white box under a red ribbed roof
    const P = ccw(FP.AUD1), z0 = 2.6, T = 16.9; K.chunk = 'AU1'; shell(K, P, z0, T, (i, L) => ({ op: [5.4, 10.6].flatMap(z => K.row(L, Math.max(2, Math.round(L / 4.6)), 1.8, z, 1.35, { c: 'win3', sh: .5 })) }));
    const Q = offset(P, .8), c = [(Q[0][0] + Q[3][0]) / 2, (Q[0][1] + Q[3][1]) / 2], d = [(Q[1][0] + Q[2][0]) / 2, (Q[1][1] + Q[2][1]) / 2], z = T - .1, r = T + 1.9, col = { col: RED };
    K.quad('metal', [...Q[0], z], [...Q[1], z], [...d, r], [...c, r], col); K.quad('metal', [...Q[2], z], [...Q[3], z], [...c, r], [...d, r], col); K.tri('plaster', [...Q[1], z], [...Q[2], z], [...d, r]); K.tri('plaster', [...Q[3], z], [...Q[0], z], [...c, r]); K.poly('plaster', Q, z - .12, false); band(K, Q, z - .3, z, .02);
  }
  { // auditorium: columns, brick-red infill panels, mono-pitch red sheet roof rising to the north
    const P = ccw(FP.AUD2), z0 = -2.6, S = 9.1, N = 11.8, zr = y => S + (y + 60) / 23.5 * (N - S); K.chunk = 'AU2';
    P.forEach((a, i) => { const b = P[(i + 1) % P.length], L = len(a, b), n = Math.max(1, Math.round(L / 4.4)), t = Math.min(zr(a[1]), zr(b[1])); K.wall(a, b, z0, t - .5, { op: Array.from({ length: n }, (_, k) => [{ x: L * (k + .5) / n - 1.3, w: 2.6, z: .5, h: 1.8, t: 'win', c: 'win4' }, { x: L * (k + .5) / n - 1.3, w: 2.6, z: 5.2, h: 1.4, t: 'win', c: 'win4' }]).flat() });
      K.with(at(a, b), () => { for (let k = 0; k < n; k++) { const u0 = L * k / n + .34, u1 = L * (k + 1) / n - .34; K.box('paint', u0, u1, -.05, 0, 3.1, 4.7, { col: MAR, f: 'sewtb', solid: false }); K.box('paint', u0, u1, -.05, 0, 7, t - .8, { col: MAR, f: 'sewtb', solid: false }); } for (let k = 0; k <= n; k++) K.box('plaster', L * k / n - .26, L * k / n + .26, -.36, 0, z0, t - .4, { f: 'nsew', solid: false }); K.box('plaster', 0, L, -.3, 0, 4.72, 5.0, { f: 'sewtb', solid: false }); K.box('plaster', 0, L, -.3, 0, 2.55, 2.95, { f: 'sewtb', solid: false }); });
      K.quad('plaster', [...a, t - .5], [...b, t - .5], [...b, zr(b[1]) - .05], [...a, zr(a[1]) - .05]); });
    const Q = offset(P, 1.1), Z = Q.map(p => [...p, zr(p[1])]); for (let i = 1; i < Z.length - 1; i++) { K.tri('metal', Z[0], Z[i], Z[i + 1], { col: RED }); K.tri('metal', [Z[0][0], Z[0][1], Z[0][2] - .08], [Z[i + 1][0], Z[i + 1][1], Z[i + 1][2] - .08], [Z[i][0], Z[i][1], Z[i][2] - .08], { col: lin('#77706a') }); } Z.forEach((p, i) => { const q = Z[(i + 1) % Z.length]; K.quad('paint', [p[0], p[1], p[2] - .32], [q[0], q[1], q[2] - .32], q, p, { col: lin('#8d1f22'), solid: false }); });
    K.with(at(P[1], P[2]), () => { const L = len(P[1], P[2]); K.box('concrete', L / 2 - 2.4, L / 2 + 2.4, -2, 0, -2.4, -.3, { col: FLOOR, f: 'sewt' }); K.cell('door2', [L / 2 - 1.5, -.06, -.3], [L / 2 + 1.5, -.06, -.3], [L / 2 + 1.5, -.06, 2.2], [L / 2 - 1.5, -.06, 2.2]); });
  }
}

export function hostels(K) {
  // white frame with red-brick infill
  const H = (P, floors, h, id, o = {}) => { P = ccw(P); K.chunk = id; const T = floors[floors.length - 1] + h + 1, z0 = floors[0] - 2; shell(K, P, z0, T, (i, L) => ({ op: L > 3 ? floors.flatMap(z => K.row(L, Math.max(1, Math.round(L / 3.7)), 1.6, z + .95, 1.35, { c: 'win3', sh: .45 })) : [] }));
    P.forEach((a, i) => { const b = P[(i + 1) % P.length], L = len(a, b), n = Math.max(1, Math.round(L / 3.7)); if (L < 3) return; K.with(at(a, b), () => { for (const z of floors) for (let k = 0; k < n; k++) { const u0 = L * k / n + .22, u1 = L * (k + 1) / n - .22, m = (u0 + u1) / 2; for (const [p, q, y0, y1] of [[u0, m - .82, z + .1, z + h - .35], [m + .82, u1, z + .1, z + h - .35], [m - .82, m + .82, z + .1, z + .92]]) K.quad('brick', [p, -.03, y0], [q, -.03, y0], [q, -.03, y1], [p, -.03, y1], { solid: false }); } for (let k = 0; k <= n; k++) K.box('plaster', L * k / n - .2, L * k / n + .2, -.16, 0, z0, T - .9, { f: 'sew', solid: false }); }); });
    for (const z of floors) band(K, P, z + h - .32, z + h - .02, .2); band(K, P, T - .12, T + .02, .12);
    if (o.hip) { const xs = P.map(p => p[0]), ys = P.map(p => p[1]), u0 = Math.min(...xs) - .8, u1 = Math.max(...xs) + .8, v0 = Math.min(...ys) - .8, v1 = Math.max(...ys) + .8; K.hip(u0, u1, v0, v1, T - .2, 4.4, { axis: u1 - u0 > v1 - v0 ? 'u' : 'v', h0: 1, h1: 1, ov: .2, fin: false, gable: 'none' }); }
    else if (o.skirt) { const n = P.length, I = offset(P, -2.4), z1 = T + 1.9; P.forEach((p, i) => { const j = (i + 1) % n; K.quad('tile', [...p, T - .2], [...P[j], T - .2], [...I[j], z1], [...I[i], z1]); }); K.poly('tile', I, z1, true); }
    else flatRoof(K, P, T - 1, .98); };
  H(FP.LHI, [.4, 3.9, 7.4, 10.9, 14.4], 3.5, 'LHI', { hip: true }); H(FP.LH, [.2, 3.7, 7.2], 3.5, 'LH', { skirt: true });
  const P = ccw(FP.LH), i = P.reduce((bi, p, k) => { const q = P[(k + 1) % P.length], d = Math.hypot((p[0] + q[0]) / 2 + 51, (p[1] + q[1]) / 2 - 174); return d < (bi.d ?? 1e9) ? { i: k, d } : bi; }, {}).i; { const a = P[i], b = P[(i + 1) % P.length], L = len(a, b); K.with(at(a, b), () => { K.box('plaster', L / 2 - 3, L / 2 + 3, -3.4, 0, 3.1, 3.45, { f: 'sewtb' }); for (const u of [L / 2 - 2.6, L / 2 + 2.6]) K.column(u, -3, -.6, 3.1, .22); K.cell('sLH', [L / 2 - 2.8, -3.44, 3.0], [L / 2 + 2.8, -3.44, 3.0], [L / 2 + 2.8, -3.44, 3.6], [L / 2 - 2.8, -3.44, 3.6]); K.cell('door2', [L / 2 - 1.4, -.2, .2], [L / 2 + 1.4, -.2, .2], [L / 2 + 1.4, -.2, 2.8], [L / 2 - 1.4, -.2, 2.8]); }); }
  K.chunk = 'LH'; K.with(frame(-25, 176, -16), () => { K.box('plaster', -4, 4, -4, 4, 10.7, 14.6, { mt: 'concrete' }); K.hip(-22, -8, -7, 7, 11.8, 2.4, { m: 'metal', col: lin('#c08a80'), fin: false, ov: .6 }); });
  // roof head on the skirt roof (was floating at (-52, 142), off the new footprint)
  K.with(frame(-42, 185, -16), () => { K.box('plaster', -3, 3, -3, 3, 13.4, 17.1, { mt: 'concrete' }); });
}

// five-storey block at the west end of the workshops
export function tallBlock(K) {
  const w = WS.TALL; K.chunk = 'TALL'; const F = [-13.2, -9.3, -5.4, -1.5, 2.4], T = 7.4; K.with(frame(...w.c, w.a), () => { const a = w.hl, b = w.hv || w.hw, P = [[-a, -b], [a, -b], [a, b], [-a, b]];
    shell(K, P, -15, T, (i, L) => ({ op: F.flatMap((z, k) => K.row(L, Math.round(L / 3.8), i === 1 && k > 2 ? 2.6 : 1.7, z + 1, i === 1 && k > 2 ? 1.7 : 1.35, { c: 'win3', sh: k > 2 && i === 1 ? 0 : .5 })) })); for (const z of [-1.7, 2.2]) band(K, P, z - .25, z + .1, .7); band(K, P, T - .14, T + .02, .14); flatRoof(K, P, T - 1.1, 1.1); K.box('plaster', -3, 3, 1, 7, T - 1.1, T + 2.2, { mt: 'concrete' }); for (let i = 0; i < 6; i++) K.box('plaster', a, a + .5, 2.2 + i * 1.7, 2.45 + i * 1.7, -1.2, T - .3, { f: 'nsetb', solid: false }); });
}
