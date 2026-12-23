// Applied Sciences, workshop area, canteen, roadside buildings
import { WS, frame, D2R } from './layout.js';
import { lin } from './kit.js';
import { shell, band, flatRoof, ccw, len, offset, gallery } from './campus_blocks.js';
const STONE = lin('#a9a294'), FLOOR = lin('#b9b2a4'), BLUE = lin('#7f8fa3'), RED = lin('#b52a2c'), DARK = lin('#23211f'), MAROON = lin('#6b2224'), WOOD = lin('#4a2a1e'), LAT = lin('#9c5a3c');
const at = (a, b) => frame(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0]) / D2R);
const rect = (a, b) => [[-a, -b], [a, -b], [a, b], [-a, b]];

// entrance block of Applied Sciences and the two buildings beside the road; the rest is in campus_east.js
export function artsFront(K) {
  const G = -11, z0 = -13;
  // front block: flat roof with parapet and a red sheet canopy along the entrance side
  K.chunk = 'ASf'; K.with(frame(118.7, -126, 0), () => { const a = 19.2, b = 8, T = -5.7, Q = rect(a, b);
    K.wall([-a, -b], [a, -b], z0, T, { op: [{ x: 14, w: 8.4, z: G, h: 3.5, t: 'open', r: .05 }, ...[3, 8.4, 26.6, 32].map(x => ({ x, w: 2.2, z: G + 1, h: 1.5, t: 'win', c: 'win4', sh: .5 }))] }); K.wall([a, -b], [a, b], z0, T, { op: K.row(2 * b, 3, 1.8, G + 1, 1.5, { c: 'win4', sh: .5 }) }); K.wall([a, b], [-a, b], z0, T, { op: K.row(2 * a, 7, 2, G + 1, 1.5, { c: 'win4', sh: .5 }) }); K.wall([-a, b], [-a, -b], z0, T, { op: K.row(2 * b, 3, 1.8, G + 1, 1.5, { c: 'win4', sh: .5 }) });
    flatRoof(K, Q, T - 1, 1); K.quad('concrete', [-5.2, -b, G], [3.2, -b, G], [3.2, -b + 5, G], [-5.2, -b + 5, G], { col: FLOOR }); K.wall([-5.2, -b + 5], [3.2, -b + 5], G, -7.4, { op: [{ x: 2.4, w: 3.6, z: G, h: 2.9, t: 'win', c: 'door2' }] }); K.quad('plaster', [-5.2, -b + 5, -7.5], [3.2, -b + 5, -7.5], [3.2, -b, -7.5], [-5.2, -b, -7.5]); K.quad('plaster', [-5.2, -b + 5, G], [-5.2, -b, G], [-5.2, -b, -7.5], [-5.2, -b + 5, -7.5]); K.quad('plaster', [3.2, -b, G], [3.2, -b + 5, G], [3.2, -b + 5, -7.5], [3.2, -b, -7.5]);
    K.hip(-15, a + .6, -b - 1, -1.4, T - .15, 2, { m: 'metal', col: RED, fin: false, ov: .5 }); K.hip(-1.4, 10.6, -4, 4.4, T + .7, 2.2, { m: 'metal', col: RED, axis: 'v', fin: false, ov: .4 });
    for (const u of [-14.8, -5.2, 3.2, 12, a + .2]) K.box('plaster', u - .2, u + .2, -b - .95, -b - .55, z0, T - .3, { f: 'nsew' }); K.cell('sArts', [-5.6, -b - .97, -7.05], [3.6, -b - .97, -7.05], [3.6, -b - .97, -6.4], [-5.6, -b - .97, -6.4]); K.box('paint', -5.6, 3.6, -b - .96, -b - .9, -7.07, -6.38, { col: lin('#efe9dd'), solid: false, f: 'nsewtb' });
    for (const u of [-16, 14]) K.box('plaster', u - .7, u + .7, 2, 3.6, T - 1, T + .5, { mt: 'paint', col: undefined }); });
  // two-wheeler shed and a tiled annex beside the road
  K.chunk = 'ASx'; K.with(frame(97.5, -146.5, 16), () => { for (const u of [-6.5, -2.2, 2.2, 6.5]) for (const v of [-1.8, 1.8]) K.box('paint', u - .06, u + .06, v - .06, v + .06, -12, -8.1, { col: lin('#66696b'), f: 'nsew' }); K.hip(-7, 7, -2, 2, -8.2, .8, { m: 'metal', col: RED, h0: 0, h1: 0, gable: 'none', fin: false, ov: .3, soffit: false }); });
  K.with(frame(112, -147.5, -18), () => { shell(K, rect(6.6, 4), z0, -6.6, (i, L) => ({ op: K.row(L, Math.round(L / 4), 1.6, -10, 1.35, { c: 'win3', sh: .4 }) })); K.hip(-6.6, 6.6, -4, 4, -6.6, 2.6, { ov: .8, fin: false, rcol: lin('#b06a4c') }); });
}

// two-storey tiled lab block over a blue-grey basement
function lab(K, id, r, base, eave, rise, o = {}) {
  K.chunk = id; K.with(frame(...r.c, r.a), () => { const a = r.hl, b = r.hw, F1 = eave - 7.1, F2 = eave - 3.5, n = Math.round(a / 1.9);
    const f = (i, L) => { const m = i % 2 ? 3 : n; return { op: [...K.row(L, m, 1.5, F2 + 1, 1.35, { c: 'win3' }), ...K.row(L, m, 1.5, F1 + .95, 1.3, { c: 'win3', sh: .6 }), ...(F1 - base > 2.4 ? K.row(L, m, 1.4, base + 1.5, .9, { c: 'win3' }).map((q, k) => k % 4 === 1 && i === 0 ? { ...q, z: base + .3, h: 2.2, w: 1.1, c: 'door' } : q) : [])] }; };
    shell(K, rect(a, b), base - 2, eave, f); band(K, rect(a, b), F2 - .1, F2 + .25, .3); band(K, rect(a, b), F1 - .25, F1 + .05, .3);
    const P = rect(a, b); P.forEach((p, i) => { const q = P[(i + 1) % 4]; if (F1 - base > 2) K.with(at(p, q), () => K.box('paint', 0, len(p, q), -.035, 0, base - 2, base + .55, { col: BLUE, f: 'st', solid: false })); });
    K.hip(-a, a, -b, b, eave, rise, { ov: .95, fin: false, h1: o.flat ? 0 : 1, gable: 'plaster', e1: o.flat ? 0 : .95, gi: 0 });
    if (o.flat) { const w = o.flat; K.wall([a, -b + .3], [a + w, -b + .3], base - 2, eave + 1.6, { op: [{ x: w / 2 - 1.6, w: 3.2, z: F2 + .4, h: 2.1, t: 'win', c: 'grille' }, { x: w / 2 - .8, w: 1.6, z: base + .3, h: 2.4, t: 'win', c: 'door2' }] }); K.wall([a + w, -b + .3], [a + w, b - .3], base - 2, eave + 1.6, {}); K.wall([a + w, b - .3], [a, b - .3], base - 2, eave + 1.6, { op: K.row(w, 1, 2, F2 + 1, 1.3, {}) }); const Q = [[a, -b + .3], [a + w, -b + .3], [a + w, b - .3], [a, b - .3]]; flatRoof(K, Q, eave + .7, .9); }
  });
}
// gabled asbestos shed with ridge ventilators
function shed(K, id, r, base, eave, ridge, o = {}) {
  K.chunk = id; K.with(frame(...r.c, r.a), () => { const a = r.hl, b = r.hw, ov = .9, m = o.m || 'asbestos', col = o.col || [1, 1, 1], n = Math.max(3, Math.round(a / 1.9));
    shell(K, rect(a, b), base - 2, eave + .05, (i, L) => ({ op: i % 2 ? (o.open === i ? [{ x: L / 2 - 1.7, w: 3.4, z: base + .1, h: 2.7, t: 'win', c: 'door2' }, { x: 1, w: 2, z: base + 1.2, h: 1.3, t: 'win', c: 'win4' }, { x: L - 3, w: 2, z: base + 1.2, h: 1.3, t: 'win', c: 'win4' }] : K.row(L, 3, 1.7, base + 1.2, 1.3, { c: 'win4' })) : K.row(L, n, 1.7, base + 1.3, 1.3, { c: 'win4' }) }));
    const P = rect(a, b); P.forEach((p, i) => { const q = P[(i + 1) % 4]; K.with(at(p, q), () => { K.box('paint', 0, len(p, q), -.03, 0, base - 2, base + 1, { col: BLUE, f: 'st', solid: false }); K.box('plaster', 0, len(p, q), -.25, 0, base + 2.75, base + 2.9, { f: 'stb', solid: false }); }); });
    const A = a + (o.ov1 || .8), B = b + ov, zz = eave - ov * (ridge - eave) / b; K.quad(m, [-A, -B, zz], [A, -B, zz], [A, 0, ridge], [-A, 0, ridge], { col, sub: 9 }); K.quad(m, [A, B, zz], [-A, B, zz], [-A, 0, ridge], [A, 0, ridge], { col, sub: 9 }); K.quad(m, [-A, 0, ridge - .06], [A, 0, ridge - .06], [A, -B, zz - .06], [-A, -B, zz - .06], { col: col.map(v => v * .5), sub: 9 }); K.quad(m, [A, 0, ridge - .06], [-A, 0, ridge - .06], [-A, B, zz - .06], [A, B, zz - .06], { col: col.map(v => v * .5), sub: 9 });
    for (const s of [-1, 1]) { const t = [[a * s, -b * s, eave], [a * s, b * s, eave], [a * s, 0, ridge - .05]]; K.tri(o.gcol ? 'paint' : 'plaster', ...t, { col: o.gcol, solid: false }); }
    if (o.sign) K.cell(o.sign, [a + .03, -1.7, eave - .5], [a + .03, 1.7, eave - .5], [a + .03, 1.7, eave - .02], [a + .03, -1.7, eave - .02]);
    if (!o.novent) for (let i = 0; i < Math.round(a / 2.6); i++) { const u = -a + (i + .6) * 2 * a / Math.round(a / 2.6), v = i % 2 ? .9 : -.9, z = ridge - .9 * (ridge - eave) / b; K.cyl('paint', u, v, z - .1, z + .42, .2, .2, 9, { col: lin('#d5d3cc'), solid: false }); K.cyl('paint', u, v, z + .42, z + .72, .34, .12, 10, { col: lin('#ecebe6'), solid: false, cap: true }); const w = 2.4, k = (ridge - eave) / b; if (i % 2) K.quad('paint', [u - .5, -4.4, ridge - 4.4 * k + .03], [u + .4, -4.4, ridge - 4.4 * k + .03], [u + .4, -4.4 + w, ridge - (4.4 - w) * k + .03], [u - .5, -4.4 + w, ridge - (4.4 - w) * k + .03], { col: lin('#4f4a47'), solid: false }); }
  });
}
export function workshops(K) {
  const B = -13.2; lab(K, 'WSa', WS.LAB, B, -2.5, 3.4, { flat: 6 }); lab(K, 'WSb', WS.WS, -8.6, .8, 3.2); lab(K, 'WSc', WS.LABE1, -9.4, -.6, 3, {}); lab(K, 'WSd', WS.LABE2, B, -1, 3.4, {});
  // blue-grey upper walls of the eastern pair
  shed(K, 'SHa', WS.MECH, B, -9.5, -6.5, { sign: 'sLab', open: 1 }); shed(K, 'SHb', WS.ELECW, B, -9.7, -7, { m: 'metal', col: lin('#b9bdbf') }); shed(K, 'SHc', WS.ELECE, B, -9.4, -6.4, { open: 1 }); shed(K, 'SHd', WS.SHED1, B, -9.5, -6.7, {}); shed(K, 'SHe', WS.SHED2, B, -9.4, -6.5, {});
  K.chunk = 'SHf'; K.with(frame(31.6, -187, 8), () => { shell(K, rect(4.2, 2.6), -15.5, -10, (i, L) => ({ op: K.row(L, i % 2 ? 1 : 2, 1.2, -12.2, 1.1, { c: 'winS' }) })); K.hip(-4.2, 4.2, -2.6, 2.6, -10, 1, { m: 'metal', col: RED, fin: false, ov: .5 }); });
  // low plinth paving in front of the labs, drain and steps down into the court
  K.chunk = 'WSa'; K.with(frame(...WS.LAB.c, WS.LAB.a), () => { K.box('concrete', -19, 25, -9.4, -6.7, B - .6, B + .25, { col: STONE, f: 'sewt' }); });
  // red corrugated store and yellow sheet-metal hall below the South Block
  K.chunk = 'RYs'; K.with(frame(...WS.RED.c, WS.RED.a), () => { const a = WS.RED.hl, b = WS.RED.hw; for (let i = 0; i <= 5; i++) for (const s of [-1, 1]) K.box('paint', -a + .3 + i * (2 * a - .6) / 5 - .06, -a + .3 + i * (2 * a - .6) / 5 + .06, s * b * .92 - .06, s * b * .92 + .06, -10, -6.05, { col: lin('#5c5f60'), f: 'nsew' }); K.box('paint', -a + 1, a - 6, -b * .9, b * .9, -8.6, -6.6, { col: lin('#1f5a4a'), f: 'nsew' }); K.hip(-a, a, -b, b, -6, 1.2, { m: 'metal', col: RED, h0: 0, h1: 0, gable: 'none', fin: false, ov: .5, soffit: false }); K.quad('metal', [-a - .5, -b - .5, -6.06], [-a - .5, b + .5, -6.06], [a + .5, b + .5, -6.06], [a + .5, -b - .5, -6.06], { col: lin('#6b2a2a'), solid: false }); });
  K.with(frame(...WS.YEL.c, WS.YEL.a), () => { const a = WS.YEL.hl, b = WS.YEL.hw, Y = lin('#d1a22b'), z = -9.4; K.box('metal', -a, a - 3, -b, b, z - 1, -6, { col: Y, f: 'nsw' }); K.box('metal', a - 3, a, -b, b, z - 1, -6, { col: RED, f: 'nse' }); const R = (u0, u1, c) => { K.quad('metal', [u0, -b - .5, -6.1], [u1, -b - .5, -6.1], [u1, 0, -4.6], [u0, 0, -4.6], { col: c }); K.quad('metal', [u1, b + .5, -6.1], [u0, b + .5, -6.1], [u0, 0, -4.6], [u1, 0, -4.6], { col: c }); }; R(-a - .4, a - 3, Y); R(a - 3, a + .4, RED); K.tri('metal', [a, -b, -6], [a, b, -6], [a, 0, -4.65], { col: RED }); K.tri('metal', [-a, b, -6], [-a, -b, -6], [-a, 0, -4.65], { col: Y }); K.cell('door2', [a + .03, -1.5, z], [a + .03, 1.5, z], [a + .03, 1.5, z + 2.6], [a + .03, -1.5, z + 2.6]); });
}

export function canteenAndRoadside(K) {
  K.chunk = 'CAN'; const W = lin('#8c2327'), SH = lin('#662226');
  K.with(frame(143.7, -1.5, 3.2), () => { const T = -4.8, B = -9.6, G = -7.7; const wall = (a, b, op) => { K.wall(a, b, B, T, { m: 'paint', col: W, op }); };
    const L1 = 24, w = 10; wall([-5, -12], [5, -12], K.row(10, 3, 1.7, G + 1.1, 1.3, { c: 'win3', fr: true })); wall([5, -12], [5, 12], [...K.row(24, 5, 1.8, G + 1.1, 1.3, { c: 'win3', fr: true })]); wall([5, 12], [-5, 12], []); wall([-5, 12], [-5, -12], [{ x: 10.4, w: 3.2, z: G + .05, h: 2.4, t: 'win', c: 'door2' }, ...[2, 6, 16, 20].map(x => ({ x, w: 1.9, z: G + 1.1, h: 1.3, t: 'win', c: 'win3', fr: true }))]);
    K.hip(-5, 5, -12, 12, T, 1.9, { axis: 'v', m: 'metal', col: SH, h0: 0, h1: 0, gable: 'paint', gcol: W, fin: false, ov: .8 }); K.box('paint', -1.5, 1.5, -9, 9, T + 1.6, T + 2.4, { col: lin('#e7e2d8'), f: 'nsew' }); K.hip(-1.5, 1.5, -9, 9, T + 2.4, .5, { axis: 'v', m: 'metal', col: SH, h0: 0, h1: 0, gable: 'none', fin: false, ov: .4, soffit: false });
    wall([-3.6, 12], [-3.6, 23.4], K.row(11.4, 2, 1.8, G + 1.1, 1.3, { c: 'win3', fr: true }).slice(0, 0)); K.wall([3.6, 12], [3.6, 23.4], B, T, { m: 'paint', col: W, op: K.row(11.4, 3, 1.7, G + 1.1, 1.3, { c: 'win3', fr: true }) }); K.wall([3.6, 23.4], [-3.6, 23.4], B, T, { m: 'paint', col: W, op: K.row(7.2, 2, 1.5, G + 1.1, 1.3, { c: 'win3', fr: true }) }); K.wall([-3.6, 23.4], [-3.6, 12], B, T, { m: 'paint', col: W, op: [{ x: 4.4, w: 2.6, z: G + .05, h: 2.4, t: 'win', c: 'door2' }] });
    K.hip(-3.6, 3.6, 12, 23.4, T - .2, 1.5, { axis: 'v', m: 'metal', col: lin('#7a3a30'), h0: 0, h1: 0, gable: 'none', fin: false, ov: .7 });
    // lean-to and sign on the junction side
    K.quad('metal', [-8.4, 9, T - .9], [-8.4, -9, T - .9], [-5.6, -9, T - .05], [-5.6, 9, T - .05], { col: SH }); K.quad('metal', [-5.6, 9, T - .1], [-5.6, -9, T - .1], [-8.4, -9, T - .95], [-8.4, 9, T - .95], { col: SH, solid: false }); for (const v of [-8.6, -4.3, 0, 4.3, 8.6]) K.cyl('paint', -8.1, v, -9.4, T - .85, .06, .06, 6, { col: DARK }); K.box('concrete', -8.4, -5, -9, 9, -9.4, G + .02, { col: FLOOR, f: 'nsewt' });
    K.box('paint', -8.52, -8.44, -2.2, 2.2, T - .85, T - .05, { col: lin('#7d1c22') }); K.cell('sCant', [-8.55, 2.1, T - .8], [-8.55, -2.1, T - .8], [-8.55, -2.1, T - .1], [-8.55, 2.1, T - .1]); });
  // octagonal roadside kiosk
  K.chunk = 'KIO'; K.with(frame(111.4, -25.6, 13), () => { const O = K.ngon(0, 0, 3.1, 8), Q = K.ngon(0, 0, 3.6, 8), T = .2; O.forEach((p, i) => { const q = O[(i + 1) % 8], L = len(p, q); K.wall(p, q, -8.6, T, { op: i === 4 || i === 3 || i === 5 ? [{ x: L / 2 - .9, w: 1.8, z: -5.4, h: 2.4, t: 'win', c: 'glass' }] : [{ x: L / 2 - .6, w: 1.2, z: -1.9, h: 1.1, t: 'win', c: 'winS' }] }); }); K.poly('concrete', O, T - .7, true, { col: STONE }); band(K, O, T - .25, T + .1, .45);
    Q.forEach((p, i) => { const q = Q[(i + 1) % 8]; K.quad('tile', [...p, T + .1], [...q, T + .1], [...O[(i + 1) % 8].map(v => v * .86), T + 1.2], [...O[i].map(v => v * .86), T + 1.2]); K.quad('paint', [...O[(i + 1) % 8].map(v => v * .85), T - .7], [...O[i].map(v => v * .85), T - .7], [...O[i].map(v => v * .85), T + 1.2], [...O[(i + 1) % 8].map(v => v * .85), T + 1.2], { col: lin('#8d4236') }); }); K.sub(0, 0, 180, () => { K.box('paint', 3.12, 3.24, -2, 2, -2.9, -2, { col: lin('#c4161c') }); K.cell('sBank', [3.27, -1.9, -2.85], [3.27, 1.9, -2.85], [3.27, 1.9, -2.05], [3.27, -1.9, -2.05]); }); });
  // tea-shop row north of the car park and neighbouring houses beyond the wall
  K.chunk = 'SHO'; K.with(frame(90, 66.5, -8), () => { shell(K, rect(6.2, 3.4), -5, -.9, (i, L) => ({ op: i === 0 ? K.row(L, 3, 2.8, -3.6, 2.3, { c: 'grille' }) : [] })); flatRoof(K, rect(6.2, 3.4), -1.3, .4); K.hip(-6.2, 6.4, -6, -3.2, -1.6, .7, { m: 'metal', col: RED, h0: 0, h1: 0, gable: 'none', fin: false, ov: .2, soffit: false }); });
  for (const [x, y, d, a, b, z, c] of [[122, 96, 14, 6.4, 4.8, -4.6, '#b06a55'], [68, 100, -10, 6, 5, -2.6, '#c27a62'], [152, 98, 30, 7, 5, -11, '#a4583c'], [-128, -30, 20, 6, 5, 9, '#a4583c'], [-118, 70, -30, 6, 4.6, 5.5, '#a4583c']]) { K.chunk = 'HH' + x; K.with(frame(x, y, d), () => { shell(K, rect(a, b), z - 3, z + 3.4, (i, L) => ({ op: K.row(L, 3, 1.5, z + 1, 1.3, { c: 'win3', sh: .4 }) })); K.hip(-a, a, -b, b, z + 3.4, 2.4, { ov: .9, fin: false, rcol: lin(c) }); }); }
}
