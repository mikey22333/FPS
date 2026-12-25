// Core campus: Admin Block, North & South Blocks, CLC, amphitheatre
import { AB, NB, SB, ARC, pol, frame, D2R } from './layout.js';
import { lin } from './kit.js';
const DARK = lin('#23211f'), FLOOR = lin('#b9b2a4'), WOOD = lin('#4a2a1e'), LAT = lin('#b9795a'), STONE = lin('#a79f93');

// mirrored helpers: geometry is described for the +v side, s = -1 mirrors it
const mir = K => ({
  wall: (s, a, b, z0, z1, o = {}) => { if (s > 0) return K.wall(a, b, z0, z1, o); const L = Math.hypot(b[0] - a[0], b[1] - a[1]); K.wall([b[0], -b[1]], [a[0], -a[1]], z0, z1, { ...o, op: o.op?.map(q => ({ ...q, x: L - q.x - q.w })) }); },
  box: (s, m, u0, u1, v0, v1, z0, z1, o) => s > 0 ? K.box(m, u0, u1, v0, v1, z0, z1, o) : K.box(m, u0, u1, -v1, -v0, z0, z1, o),
  cut: (s, n, u, v0, v1, z0, z1, rep) => { const [a, b] = s > 0 ? [v0, v1] : [-v1, -v0]; K.cut(n, [u, a, z0], [u, b, z0], [u, b, z1], [u, a, z1], rep); },
});
const doorBay = (n, L, z, o = {}) => { const g = L / n, r = []; for (let i = 0; i < n; i++) { r.push({ x: g * i + g * .12, w: 1.15, z: z + .02, h: 2.25, t: 'win', c: 'door', r: .12 }); r.push({ x: g * i + g * .5, w: 1.7, z: z + .95, h: 1.3, t: 'win', c: 'win3', r: .12, ...o }); } return r; };

export function adminBlock(K) {
  const M = mir(K), G = .75, F1 = 4.6, F2 = 8.95, E = 12.9, LC = 4.25;
  K.with(AB, () => {
    for (const s of [1, -1]) {
      K.chunk = s > 0 ? 'ABn' : 'ABs';
      const v0 = 9.2, v1 = 34, L = v1 - v0, bay = L / 5;
      // rear elevation: three rows of shuttered windows, round pilasters, string course
      M.wall(s, [-6.3, v1], [-6.3, 8], -.5, E, { op: [...K.row(L, 5, 1.9, G + .95, 1.45, { sh: .5, fr: true, c: 'win4' }), ...K.row(L, 5, 1.9, F1 + .95, 1.45, { sh: .5, fr: true, c: 'win4' }), ...K.row(L, 5, 1.9, F2 + 1.0, 1.35, { c: 'win4' })] });
      M.box(s, 'paint', -6.42, -6.3, 8, v1, -.5, .62, { col: DARK, f: 'wtns', solid: false });
      M.box(s, 'plaster', -6.72, -6.3, 8, v1, F2 - .3, F2 + .2, { f: 'wtbns', solid: false });
      for (let i = 0; i <= 5; i++) K.column(-6.55, s * (v0 + bay * i + (i ? (i === 5 ? -.3 : 0) : .6)), .1, F2 - .28, .25);
      // front: verandas on three levels
      const fv = 8.4;
      M.box(s, 'concrete', 3.6, 6.15, fv, 38.6, -.4, G, { col: FLOOR, f: 'te', me: 'plaster', sub: 2.5 });
      M.box(s, 'concrete', 3.6, 6.15, fv, 38.6, F1 - .28, F1, { col: FLOOR, f: 'teb', me: 'plaster', mb: 'plaster', sub: 2.5 });
      M.box(s, 'concrete', 3.6, 6.15, fv, 38.6, F2 - .28, F2, { col: FLOOR, f: 'teb', me: 'plaster', mb: 'plaster', sub: 2.5 });
      for (const z of [G, F1, F2]) { const ops = doorBay(5, L, z), ox = L / 2 - 1.8; M.wall(s, [3.6, fv], [3.6, v1], z, z === F2 ? E : z + 3.5, { op: [...(z === G ? ops.filter(q => q.x + q.w < ox || q.x > ox + 3.6) : ops).map(q => ({ ...q, x: q.x + v0 - fv })), ...(z === G ? [{ x: ox + v0 - fv, w: 3.6, z: G, h: 3.0, t: 'open', r: .05 }] : [])] }); }
      M.box(s, 'plaster', 5.75, 6.3, v0 + .6, 38.6, F2 - .5, F2 + .92, { f: 'ewtb' });
      for (let i = 0; i <= 5; i++) { const v = s * (v0 + bay * i + (i ? 0 : .9)); K.column(5.95, v, -.35, F2 - .5, .27); K.box('plaster', 5.78, 6.1, v - .16, v + .16, F2 + .9, E - .2, { f: 'nsew' }); if (i < 5) { const a = v0 + bay * i + (i ? .3 : 1.2), b = v0 + bay * (i + 1) - .3; M.cut(s, 'balus', 6, a, b, F1, F1 + .95, 3); } }
      M.cut(s, 'balus', 6, v1 + .3, 38.4, F1, F1 + .95, 3);
      K.column(5.95, s * 38.3, -.35, F2 - .5, .27);
      M.box(s, 'paint', 6.15, 6.22, fv, 38.6, -.5, .6, { col: DARK, f: 'et', solid: false });
      // steps from the lawn into the veranda
      for (const v of [v0 + bay * 2.5, 36.3]) K.sub(7.5, s * v, 180, () => K.steps(0, 1.35, -1.2, 1.2, 0, G, { col: FLOOR }));
      // ground-floor hall inside the wing: slab, ceiling, partitions, desks and a light
      M.box(s, 'concrete', -6.3, 3.6, 8.4, v1, G - .30, G, { col: FLOOR, f: 't', sub: 2.5 });
      M.box(s, 'plaster', -6.3, 3.6, 8.4, v1, F1 - .32, F1 - .05, { f: 'b', solid: false, col: lin('#e9e3d3') });
      for (const vv of [16.5, 25.5]) M.wall(s, [-6.3, vv], [3.6, vv], G, F1 - .35, { op: [{ x: 2.4, w: 1.8, z: G, h: 2.5, t: 'open', r: .04 }] });
      for (const vv of [12.5, 21, 30]) M.box(s, 'paint', -4.9, -3.2, vv, vv + 1.1, G, G + .76, { col: WOOD, f: 'nsewt' });
      { const lp = K.F.w(-1.3, 21); K.lights.push({ p: [lp[0], lp[1], G + 2.6], c: '#ffe2b0', i: 1.0, d: 14 }); }
      // main roof
      K.hip(-6.3, 6.2, s > 0 ? 9.2 : -34, s > 0 ? 34 : -9.2, E, 4.6, { axis: 'v', h0: s > 0 ? 0 : 1, h1: s > 0 ? 1 : 0, gable: 'none', e0: s > 0 ? 0 : .9, e1: s > 0 ? .9 : 0 });
      // connector with the open stair
      M.wall(s, [3.6, v1], [-6.3, v1], -.3, E); M.wall(s, [-4.6, 38.6], [-4.6, v1], -.5, E - .5, { back: .25, op: [{ x: .7, w: 3.2, z: 3.7, h: 1.6, t: 'open' }, { x: .7, w: 3.2, z: 7.7, h: 1.6, t: 'open' }, { x: .7, w: 3.2, z: 10.6, h: 1.1, t: 'open' }] });
      M.wall(s, [-4.6, 38.6], [5.2, 38.6], -.3, E, { op: [G, F1, F2].map(z => ({ x: 8.6, w: 1.1, z: z + .02, h: 2.2, t: 'win', c: 'door' })) });
      M.box(s, 'concrete', -4.6, 3.6, v1, 38.6, G - .3, G, { col: FLOOR, f: 't' });
      K.sub(-4.35, s > 0 ? v1 + .08 : -38.5, 0, () => K.dogleg(7.95, 4.4, [G, F1, F2], { ld: 2.1 }));
      M.box(s, 'concrete', -4.9, 6.3, v1, 38.6, E - .5, E - .25, { col: STONE, f: 'tbew', mb: 'plaster', me: 'plaster', mw: 'plaster' });
      // end pavilion
      const P = [-7.2, 5.2, 38.6, 50];
      M.wall(s, [P[0], P[3]], [P[0], P[2]], -.5, E, { op: [G, F1, F2].flatMap(z => K.row(11.4, 3, 1.5, z + .95, 1.4, { fr: true, c: 'win2', sh: z < 8 ? .5 : 0 })) });
      M.wall(s, [P[1], P[3]], [P[0], P[3]], -.5, E, { op: [G, F1, F2].flatMap(z => K.row(12.4, 4, 1.35, z + .95, 1.4, { fr: true, c: 'win2', sh: z < 8 ? .5 : 0 })) });
      M.wall(s, [P[1], P[2]], [P[1], P[3]], -.5, E, { op: [{ x: 1.2, w: 3.6, z: F2 + 1.3, h: 1.1, t: 'win', c: 'strip' }, { x: 6.6, w: 3.6, z: F2 + 1.3, h: 1.1, t: 'win', c: 'strip' }, { x: 4.6, w: 2.2, z: G + 1, h: 1.3, t: 'win', c: 'win4' }] });
      M.wall(s, [P[0], P[2]], [-4.6, P[2]], -.5, E);
      M.box(s, 'paint', P[0] - .1, P[1] + .1, P[2], P[3] + .1, -.5, .6, { col: DARK, f: s > 0 ? 'newt' : 'sewt', solid: false });
      M.box(s, 'plaster', P[0] - .3, P[1] + .2, P[2], P[3] + .3, F2 - .3, F2 + .15, { f: s > 0 ? 'newtb' : 'sewtb', solid: false });
      K.hip(P[0], P[1], s > 0 ? P[2] : -P[3], s > 0 ? P[3] : -P[2], E + .1, 4.7, { ov: .85 });
    }
    // ---------- clock tower
    K.chunk = 'ABt';
    const O = K.ngon(0, 0, 10.6, 8), T = 18.8, FL = Math.hypot(O[1][0] - O[0][0], O[1][1] - O[0][1]);
    const gal = { x: 1.15, w: FL - 2.3, z: 15.2, h: 2.9, t: 'dark', c: 'win4', r: 1.3 };
    for (let i = 0; i < 8; i++) {
      const a = O[i], b = O[(i + 1) % 8], op = [], front = i === 0, rear = i === 4, side = i === 2 || i === 6;
      if (front) op.push({ x: (FL - 6.4) / 2, w: 6.4, z: G, h: 3.4, t: 'open' });
      else if (rear) op.push({ x: (FL - 6.8) / 2, w: 6.8, z: G, h: 3.4, t: 'open' }, { x: (FL - 5) / 2, w: 5, z: F1 + 1.15, h: 1.45, t: 'win', c: 'win4', fr: true }, { x: (FL - 5.6) / 2, w: 5.6, z: F2 + .1, h: 2.35, t: 'dark', c: 'win4', r: .9 });
      else if (!side) {
        const fr = i === 1 || i === 7, inner = (i === 1 || i === 3);
        op.push(gal, { x: FL / 2 - 1.4, w: 2.8, z: F1 + 1.0, h: 1.25, t: 'win', c: 'win4', r: fr ? .55 : .2, fr: !fr }, { x: FL / 2 - 1.4, w: 2.8, z: F2 + (fr ? .8 : .3), h: fr ? 1.25 : 2.1, t: 'win', c: 'win4', r: fr ? .55 : .3 });
        if (fr) for (const z of [G, F1, F2]) op.push({ x: i === 1 ? 6.75 : FL - 6.75 - 1.75, w: 1.75, z: z + .01, h: 2.55, t: z === G ? 'open' : 'win', c: 'door2' });
      }
      K.wall(a, b, -.5, T, { op });
      if (!side) {
        const F = frameOn(K, a, b); K.with(F, () => { // x along the face, y inward
          if (op.includes(gal)) { K.box('plaster', .9, FL - .9, -.9, 0, 14.75, 15.22, { f: 'sewtb', solid: false }); K.quad('plaster', [.9, 0, 13.75], [FL - .9, 0, 13.75], [FL - .9, -.9, 14.76], [.9, -.9, 14.76], { solid: false }); for (const x of [.9, FL - .9]) K.quad('plaster', [x, 0, 13.75], [x, -.9, 14.76], [x, -.9, 14.8], [x, 0, 14.8], { solid: false }); for (const x of [FL * .36, FL * .64]) K.column(x, .25, 15.2, 18.1, .16, {}); }
          if (front || rear) { K.cell('clock', [FL / 2 - 1.3, -.05, 15.8], [FL / 2 + 1.3, -.05, 15.8], [FL / 2 + 1.3, -.05, 18.4], [FL / 2 - 1.3, -.05, 18.4]); K.marks.push({ k: 'clock', p: K.W([FL / 2, -.09, 17.1]), a: K.F.deg }); }
        });
      }
      // Stand the plinth just proud of the plaster face to avoid coplanar
      // surfaces flickering as the camera moves.
      const plinth = p => [p[0] * 1.004, p[1] * 1.004];
      K.wall(plinth(a), plinth(b), -.52, .62, { m: 'paint', col: DARK, solid: false, op: front || rear ? [{ x: .9, w: FL - 1.8, z: -.52, h: 1.14, t: 'none', r: .02 }] : [] , sub: 9});
    }
    K.spire(K.ngon(0, 0, 12.2, 8), [0, 0], T, 10.2, { fin: 2.4 });
    for (let i = 0; i < 4; i++) K.sub(0, 0, i * 90, () => { // roof gablets
      K.tri('atlas', [6.05, -1.7, 23.9], [6.05, 1.7, 23.9], [6.05, 0, 26.15], { solid: false, uvs: [[.57, .76], [.8, .76], [.68, .87]] });
      for (const s of [1, -1]) { const q = [[6.7, 0, 26.4], [3.0, 0, 26.4], [6.2, s * 2, 23.8], [6.7, s * 2, 23.8]]; K.quad('tile', ...(s > 0 ? [q[3], q[2], q[1], q[0]] : [q[0], q[1], q[2], q[3]]), { solid: false }); K.bar('plaster', [6.72, 0, 26.35], [6.72, s * 2.05, 23.75], .12, .16); }
      K.bar('paint', [6.7, 0, 26.4], [3, 0, 26.4], .3, .13, { col: lin('#8a4a35') }); K.finial(6.6, 0, 26.45, 1);
    });
    // lobby
    K.poly('concrete', O, G, true, { col: lin('#8d8a86') }); K.poly('plaster', O, LC, false);
    { const lp = K.F.w(0, 0); K.lights.push({ p: [lp[0], lp[1], LC - 2.4], c: '#ffe6b8', i: 1.1, d: 14 }); }
    for (const s of [1, -1]) {
      M.wall(s, [-9.7, 4.6], [9.9, 4.6], G, LC, { op: [{ x: 2.2, w: 1.3, z: G, h: 2.3, t: 'win', c: 'door2' }, { x: 5, w: 3.4, z: G + 1, h: 1.6, t: 'win', c: 'notice', r: .04 }, { x: 9.6, w: 1.3, z: G, h: 2.3, t: 'win', c: 'door2' }, { x: 13.35, w: 2.1, z: G, h: 2.6, t: 'open' }] });
      M.wall(s, [3.6, 4.6], [3.6, 8.4], G, LC); M.wall(s, [5.95, 9.1], [5.95, 4.6], G, LC);
      for (const u of [-6.6, 0, 6.6]) K.column(u, s * 3.4, G, LC, .24);
      for (const u of [-10.45, 10.45]) K.column(u, s * 1.25, G, LC, .2);
    }
    K.box('paint', -1.6, 1.6, 2.6, 3.3, G, G + 1.05, { col: WOOD }); K.box('paint', -1.7, 1.7, 2.5, 3.4, G + 1.05, G + 1.12, { col: lin('#d9d2c4'), solid: false });
    // rear: curved steps and balcony
    for (let j = 0; j < 4; j++) { const r = 6.6 - j * .75, z = G * (j + 1) / 5 , P = Array.from({ length: 13 }, (_, i) => { const a = (90 + i * 15) * D2R; return [-10.3 + r * .62 * Math.cos(a), r * Math.sin(a)]; }); K.poly('concrete', P, z, true, { col: FLOOR, solid: false }); for (let i = 0; i < 12; i++) K.quad('concrete', [...P[i], z - .15], [...P[i + 1], z - .15], [...P[i + 1], z], [...P[i], z], { col: FLOOR, solid: false, sub: 9 }); }
    K.cquad([-13.4, -4.6, 0], [-10.5, -4.6, G], [-10.5, 4.6, G], [-13.4, 4.6, 0]);
    { const n = 14, R1 = 12.35, q = i => { const a = (129 + i * 102 / n) * D2R; return [Math.cos(a), Math.sin(a)]; };
      for (let i = 0; i < n; i++) { const p = q(i), r = q(i + 1), A = [p[0] * R1, p[1] * R1], B = [r[0] * R1, r[1] * R1], a = [p[0] * 9.8, p[1] * 9.8], b = [r[0] * 9.8, r[1] * 9.8];
        K.quad('plaster', [...A, F2 - .95], [...B, F2 - .95], [...B, F2 + .4], [...A, F2 + .4]); K.quad('plaster', [...a, F2 - .95], [...b, F2 - .95], [...B, F2 - .95], [...A, F2 - .95]); K.quad('concrete', [...A, F2 + .04], [...B, F2 + .04], [...b, F2 + .04], [...a, F2 + .04], { col: FLOOR }); K.cut('rail', [...A, F2 + .4], [...B, F2 + .4], [...B, F2 + 1.2], [...A, F2 + 1.2], 1); } }
    // ---------- porch
    K.chunk = 'ABp';
    const g1 = 'grille';
    K.wall([10.3, -4.35], [17, -4.35], LC, 9.5, { op: [{ x: 1.1, w: 5.0, z: 6.55, h: 2.4, t: 'win', c: g1 }] }); K.wall([17, 4.35], [10.3, 4.35], LC, 9.5, { op: [{ x: .6, w: 5.0, z: 6.55, h: 2.4, t: 'win', c: g1 }] });
    K.wall([17, -4.35], [17, 4.35], LC, 9.5, { op: [{ x: .35, w: 1.9, z: 6.55, h: 2.4, t: 'win', c: 'win3' }, { x: 2.65, w: 3.4, z: 6.55, h: 2.4, t: 'win', c: g1 }, { x: 6.45, w: 1.9, z: 6.55, h: 2.4, t: 'win', c: 'win3' }] });
    K.box('plaster', 17, 17.75, -2.6, 2.6, 4.2, 6.1, { f: 'nsetb' }); K.quad('plaster', [10.3, 4.35, LC], [17, 4.35, LC], [17, -4.35, LC], [10.3, -4.35, LC]);
    K.hip(9.2, 18.3, -4.6, 4.6, 9.6, 3.9, { h0: 0, h1: 0, e0: 0, e1: 1.1, ov: 1.0, gable: 'louv', gi: 1.0, fin: 2 });
    K.quad('tile', [19.4, -5.6, 9.6], [19.4, 5.6, 9.6], [18.4, 4.6, 10.3], [18.4, -4.6, 10.3], { solid: false });
    for (const s of [1, -1]) { K.column(18.35, s * 2.35, -.35, 9.35, .3); K.column(17.1, s * 4.75, -.35, 9.35, .3); K.column(11.6, s * 4.75, -.35, LC, .28); }
    K.cell('sAdmin', [10.75, -2.6, 3.7], [10.75, 2.6, 3.7], [10.75, 2.6, 4.18], [10.75, -2.6, 4.18]);
    K.sub(12.5, 0, 180, () => K.steps(0, 1.75, -3.6, 3.6, 0, G, { col: FLOOR }));
    for (const s of [1, -1]) for (let i = 0; i < 6; i++) K.put('pot', 12.6 + i * 1.05, s * 5.4, 0, i * 40, .9);
    for (const s of [1, -1]) K.put('areca', 11.6, s * 5.9, 0, 0, 1.1);
  });
}
export function frameOn(K, a, b) { const A = K.F.w(a[0], a[1]), B = K.F.w(b[0], b[1]); return frame(A[0], A[1], Math.atan2(B[1] - A[1], B[0] - A[0]) / D2R); }

// ---------- North / South Block. fs = side of the front elevation in v (-1: north block faces south, +1: south block faces north)
export function sideBlock(K, F, fs, south) {
  const G = -.9, F1 = 2.9, F2 = 6.6, E = 10.1, base = south ? -5 : -3.3, id = south ? 'SB' : 'NB';
  const w = (a, b, z0, z1, o = {}) => { if (fs < 0) return K.wall(a, b, z0, z1, o); const L = Math.hypot(b[0] - a[0], b[1] - a[1]); K.wall([b[0], -b[1]], [a[0], -a[1]], z0, z1, { ...o, op: o.op?.map(q => ({ ...q, x: L - q.x - q.w })) }); };
  const bx = (m, u0, u1, v0, v1, z0, z1, o) => fs < 0 ? K.box(m, u0, u1, v0, v1, z0, z1, o) : K.box(m, u0, u1, -v1, -v0, z0, z1, { ...o, f: (o?.f || 'nsewt').replace(/[ns]/g, c => c === 'n' ? 's' : 'n') });
  const ct = (n, u0, u1, v, z0, z1, r) => fs < 0 ? K.cut(n, [u0, v, z0], [u1, v, z0], [u1, v, z1], [u0, v, z1], r) : K.cut(n, [u1, -v, z0], [u0, -v, z0], [u0, -v, z1], [u1, -v, z1], r);
  // described as if the front faces -v
  K.with(F, () => {
    K.chunk = id + 'w';
    const x0 = 6, x1 = 45.6, L = x1 - x0, n = 8, g = L / n;
    // west pavilion
    for (const [a, b, len, k] of [[[-6.2, -7.7], [6, -7.7], 12.2, 3], [[6, -7.7], [6, 7.7], 15.4, 0], [[6, 7.7], [-6.2, 7.7], 12.2, 3], [[-6.2, 7.7], [-6.2, -7.7], 15.4, 4]])
      w(a, b, base, 13.25, { op: k ? [.6, 4.6, 8.9].flatMap(z => K.row(len, k, 1.5, z + .9, 1.4, { fr: true, sh: z < 8 ? .5 : 0, c: 'win2' })) : [] });
    K.hip(-6.2, 6, -7.7, 7.7, 13.3, 4.4, { axis: 'v' });
    bx('plaster', -6.45, 6.2, -7.95, 7.95, 8.2, 8.6, { f: 'nsewtb', solid: false });
    // front: ground arcade with flat terrace, windowed middle floor, open top corridor
    w([x0, -5.2], [x1, -5.2], F1 - .1, F2 + .95, { op: K.row(L, n, 1.9, F1 + 1.05, 1.45, { fr: true, c: 'win4' }) });
    for (let i = 0; i <= n; i++) { const u = x0 + g * i + (i ? (i === n ? -.3 : 0) : .3); K.box('plaster', u - .2, u + .2, fs * 5.2 - (fs < 0 ? .22 : 0), fs * 5.2 + (fs < 0 ? 0 : .22), F1, F2 + .9, { solid: false, f: 'nsew' }); K.box('plaster', u - .16, u + .16, fs * 5.05 - .16, fs * 5.05 + .16, F2 + .9, E - .1, { f: 'nsew' }); K.column(u, fs * 7.15, G - .1, F1 - .3, .24); }
    bx('plaster', x0, x1, -5.4, -4.95, F2 - .35, F2 + .02, { f: 'nstb' }); ct('balus', x0, x1, -5.37, F2 + .02, F2 + .94, 3); bx('plaster', x0, x1, -5.5, -5.22, F2 + .9, F2 + 1.04, { f: 'nstb' });
    bx('concrete', x0, x1, -7.5, -5.2, F1 - .32, F1 - .02, { col: STONE, f: 'stb', ms: 'plaster', mb: 'plaster', sub: 3 });
    bx('plaster', x0, x1, -7.5, -7.32, F1 - .32, F1 + .02, { f: 'nstb', solid: false }); ct('balus', x0, x1, -7.41, F1 + .02, F1 + .96, 3); bx('plaster', x0, x1, -7.55, -7.28, F1 + .92, F1 + 1.06, { f: 'nstb' });
    bx('concrete', x0, x1, -7.5, -3.2, base, G, { col: FLOOR, f: 'st', ms: 'plaster', sub: 3 });
    w([x0, -3.2], [x1, -3.2], G, F1 - .1, { op: [...doorBay(n, L, G).filter(q => q.x + q.w < L / 2 - 1.7 || q.x > L / 2 + 1.7), { x: L / 2 - 1.6, w: 3.2, z: G, h: 2.8, t: 'open', r: .05 }] }); w([x0, -3.0], [x1, -3.0], F2, E, { op: doorBay(n, L, F2) });
    bx('concrete', x0, x1, -5.0, -3.0, F2 - .3, F2, { col: FLOOR, f: 't', sub: 3 }); bx('plaster', x0, x1, -5.2, -3.2, F1 - .3, F1 - .1, { f: 'b' });
    for (const u of [x0 + g * 1.5, x0 + g * 4.5]) K.sub(u, fs * 8.9, fs < 0 ? 90 : -90, () => K.steps(0, 1.4, -1.3, 1.3, G - .9, G, { col: FLOOR, base: G - 1.6 }));
    // rear
    const rv = 6;
    // enterable ground hall: floor slab, ceiling, partitions, desks
    bx('concrete', x0, x1, -3.2, rv, G - .30, G, { col: FLOOR, f: 't', sub: 2.5 });
    bx('plaster', x0, x1, -3.2, rv, F1 - .35, F1 - .08, { f: 'b', solid: false, col: lin('#e9e3d3') });
    for (const u of [x0 + g * 2.4, x0 + g * 5.6]) K.wall([u, -3.2], [u, rv], G, F1 - .35, { op: [{ x: 2.2, w: 1.8, z: G, h: 2.5, t: 'open', r: .04 }] });
    for (let i = 0; i < 5; i++) bx('paint', x0 + 3.4 + i * 7.2, x0 + 4.9 + i * 7.2, 1.0, 1.8, G, G + .76, { col: WOOD, f: 'nsewt' });
    const lp = K.F.w(x0 + g * 4, 1.6); K.lights.push({ p: [lp[0], lp[1], G + 2.6], c: '#ffe2b0', i: 1.0, d: 12 });
    if (south) {
      w([x1, rv], [x0, rv], base, E, { op: [...K.row(L, n, 1.8, F2 + 1.05, 1.4, { fr: true, sh: .5, c: 'win4' }), ...K.row(L, n, 1.8, F1 + 1.05, 1.4, { fr: true, sh: .5, c: 'win4' }), ...K.row(L, n * 2, 1.25, G + .9, 1.0, { c: 'win2' })] });
      for (let i = 0; i <= n; i++) { const u = x0 + g * i + (i ? (i === n ? -.25 : 0) : .25); K.box('plaster', u - .22, u + .22, fs * -6 - (fs < 0 ? 0 : .35), fs * -6 + (fs < 0 ? .35 : 0), base, E - .3, { solid: false, f: 'nsew' }); }
      bx('plaster', x0, x1, rv, rv + .3, F1 - .35, F1 - .05, { f: 'ntb', solid: false }); bx('paint', x0, x1, rv, rv + .06, base, -3.2, { f: 'nt', col: lin('#d8c9a8'), solid: false });
    } else w([x1, rv], [x0, rv], base, E, { op: [G, F1, F2].flatMap(z => K.row(L, n, 1.8, z + 1.05, 1.4, { fr: true, sh: z < 6 ? .5 : 0, c: 'win4' })) });
    w([47.95, rv], [x1, rv], base, E); w([x1, -5.2], [47.15, -5.2], F1 - .1, F2 + .95); // up to the slanted turret faces
    K.hip(x0 - .5, x1 + 1, fs < 0 ? -5.2 : -6, fs < 0 ? 6 : 5.2, E, 4.0, { h0: 0, h1: 0, e0: 0, e1: 0, gable: 'none', ov: .8, fin: false });
    // ---------- turret
    K.chunk = id + 't';
    const O = K.ngon(52.4, 0, 7.4, 8, 0), FL = Math.hypot(O[1][0] - O[0][0], O[1][1] - O[0][1]), T = 14.2;
    for (let i = 0; i < 8; i++) { const front = i === (fs < 0 ? 6 : 2); const op = []; for (const z of front ? [F2 + 3.4] : (south ? [-3.4, .2, 3.8, 7.3, 11.2] : [-.6, 3.2, 7.2, 11.2])) if (i % 2 === 0 || i === (fs < 0 ? 1 : 7) || z > 9) op.push({ x: FL / 2 - 1.15, w: 2.3, z: z + .75, h: 1.3, t: 'win', c: 'win3', fr: true, sh: z < 10 ? .45 : 0 }); if (i !== 4) K.wall(O[i], O[(i + 1) % 8], base, T, { op }); else K.wall(O[i], O[(i + 1) % 8], E - 1, T, {}); }
    K.spire(K.ngon(52.4, 0, 8.7, 8), [52.4, 0], T, 8.3, { fin: 2 });
    // porch
    const pz = -2.5, pv = fs * 12.3, vin = fs * 6.6, c = 52.4;
    for (const u of [c - 3.4, c + 3.4]) for (const v of [pv - fs * .5]) K.box('plaster', u - .55, u + .55, v - .5, v + .5, pz - .4, 6.0);
    const pl = (x) => fs < 0 ? [x, -12.3] : [x, 12.3];
    K.with(fs < 0 ? K.F : K.F, () => {
      w([c - 3.95, -11.9], [c + 3.95, -11.9], 2.35, 6.05, { op: [{ x: 2.2, w: 3.5, z: 3.2, h: 1.6, t: 'win', c: 'win4', fr: true }] });
      w([c - 3.95, -7], [c - 3.95, -11.9], 2.35, 6.05, { op: [{ x: 1.4, w: 1.6, z: 3.2, h: 1.6, t: 'win', c: 'win2' }] }); w([c + 3.95, -11.9], [c + 3.95, -7], 2.35, 6.05, { op: [{ x: 1.7, w: 1.6, z: 3.2, h: 1.6, t: 'win', c: 'win2' }] });
      bx('plaster', c - 3.95, c + 3.95, -12.1, -6.8, 1.9, 2.4, { f: 'nsewb' }); bx('concrete', c - 4.2, c + 4.2, -12.6, -6.4, pz - .5, pz + .18, { col: FLOOR, f: 'nsewt' });
      w([c - 2.6, -7.35], [c + 2.6, -7.35], pz + .18, 1.9, { op: [{ x: 1.3, w: 2.6, z: pz + .18, h: 2.8, t: 'win', c: 'door2' }], solid: false });
    });
    const rv0 = fs < 0 ? -12.0 : 6, rv1 = fs < 0 ? -6 : 12.0;
    K.hip(c - 3.95, c + 3.95, rv0, rv1, 6.1, 2.5, { axis: 'v', h0: 0, h1: 0, e0: fs < 0 ? .5 : 0, e1: fs < 0 ? 0 : .5, ov: .5, gable: 'plaster', gi: .5, fin: false });
    for (const s of [-1, 1]) { bx('plaster', c + s * 5.2 - 1.4, c + s * 5.2 + 1.4, -8.6, -6, base, 5.0, { f: 'sew' }); K.hip(c + s * 5.0 - 1.7, c + s * 5.0 + 1.7, fs < 0 ? -8.7 : 5, fs < 0 ? -5 : 8.7, 5.0, 1.5, { axis: 'v', h0: fs < 0 ? 1 : 0, h1: fs < 0 ? 0 : 1, ov: .4, gable: 'none', fin: false }); }
    if (south) { K.box('paint', c - .09, c + .09, fs * 12.42 - .04, fs * 12.42 + .04, 4.95, 6.35, { col: WOOD, solid: false, f: 'nsewt' }); K.box('paint', c - .42, c + .42, fs * 12.42 - .04, fs * 12.42 + .04, 5.72, 5.9, { col: WOOD, solid: false, f: 'nsewt' }); }
    else { const y = -12.33; K.cell('sNorth', [c - 1.9, y, 5.25], [c + 1.9, y, 5.25], [c + 1.9, y, 5.75], [c - 1.9, y, 5.75]); }
    if (south) { // low flat annex wrapping the turret foot
      K.box('plaster', 46, 61.2, -9.8, -6.2, base - .6, -.6, { f: 'nsew' }); K.box('concrete', 45.8, 61.4, -10, -6, -.6, -.35, { col: STONE, f: 'nsewtb', mn: 'plaster', ms: 'plaster', me: 'plaster', mw: 'plaster' });
      K.wall([46, -9.86], [61.2, -9.86], base + .2, -.7, { solid: false, op: K.row(15.2, 4, 1.7, -2.6, 1.2, { c: 'win3', fr: true }) });
      for (const u of [46.2, 50, 54, 58, 61]) K.box('plaster', u - .35, u + .35, -10.5, -9.8, base - .6, -.6, { f: 'nsew', solid: false });
    }
    if (!south) {
      // parallel wing and octagonal block on the north side
      K.chunk = 'NB2';
      const a = [24, 12.3], b = [46.4, 23], N = -1.6;
      K.wall([a[0], a[1]], [b[0], a[1]], base, E, { op: [N, 2.2, 6].flatMap(z => K.row(22.4, 5, 1.8, z + 1, 1.4, { c: 'win4', fr: true })) }); K.wall([b[0], b[1]], [a[0], b[1]], base, E, { op: [N, 2.2, 6].flatMap(z => K.row(22.4, 5, 1.8, z + 1, 1.4, { c: 'win4', fr: true, sh: true })) });
      K.wall([48.9, b[1]], [b[0], b[1]], base, E); K.wall([b[0], a[1]], [48, a[1]], base, E);
      K.wall([a[0], b[1]], [a[0], a[1]], base, E, { op: [N, 2.2, 6].flatMap(z => K.row(10.7, 2, 1.8, z + 1, 1.4, { c: 'win4', fr: true, sh: true })) });
      K.hip(a[0], b[0], a[1], b[1], E, 3.7, { ov: .8, h1: 0, e1: 0, gable: 'none', fin: false });
      const q = 1.9, OC = [[47 + q, 11.4], [56.4 - q, 11.4], [56.4, 11.4 + q], [56.4, 22.9 - q], [56.4 - q, 22.9], [47 + q, 22.9], [47, 22.9 - q], [47, 11.4 + q]];
      OC.forEach((p, i) => { const r = OC[(i + 1) % 8], l = Math.hypot(r[0] - p[0], r[1] - p[1]); K.wall(p, r, base, 12.4, { op: l > 4 ? [N, 2.2, 6, 9].flatMap(z => K.row(l, 2, 1.4, z + 1, 1.3, { c: 'win2', fr: true })) : [] }); K.wall(r, p, 11.6, 12.4, { solid: false }); });
      K.poly('concrete', OC, 11.7, true, { col: STONE });
      K.box('concrete', 24, 47, 6, 12.3, F1 - .2, F1, { col: STONE, f: 't' }); K.wall([24, 12.3], [24, 6], base, F1);
      // small east porch
      K.box('concrete', 59.6, 63, 0, 5.4, 1.1, 1.35, { f: 'nsewtb', mn: 'plaster', ms: 'plaster', me: 'plaster', mw: 'plaster', mb: 'plaster' }); for (const v of [.4, 5]) K.box('plaster', 62.4, 62.8, v - .2, v + .2, -2.4, 1.1);
    }
  });
}

// ---------- CLC: 72 degree arc, open corridors towards the amphitheatre
export function clc(K) {
  const G = 5.1, F1 = 9.3, F2 = 13.5, F3 = 17.7, TOP = 19.8, Rf = ARC.clcF, Rb = ARC.clcB, A0 = ARC.a0, A1 = ARC.a1, bay = 3.6, n = 20, z0 = 4.2;
  const P = (r, a) => pol(r, a), Q = (r, a, z) => [...P(r, a), z];
  // slab / wall segments between two angles. Arc runs counter-clockwise; the courtyard is on the inside (towards the centre).
  const inWall = (r, a, b, z, zt, o) => K.wall(P(r, b), P(r, a), z, zt, o), outWall = (r, a, b, z, zt, o) => K.wall(P(r, a), P(r, b), z, zt, o);
  const deck = (m, r0, r1, a, b, z, up, o) => up ? K.quad(m, Q(r0, b, z), Q(r0, a, z), Q(r1, a, z), Q(r1, b, z), o) : K.quad(m, Q(r0, a, z), Q(r0, b, z), Q(r1, b, z), Q(r1, a, z), o);
  const L = 2 * Rf * Math.sin(bay / 2 * D2R), Li = 2 * (Rf + 2.6) * Math.sin(bay / 2 * D2R), Lb = 2 * Rb * Math.sin(bay / 2 * D2R);
  const kind = i => i < 2 || i > 17 ? 'end' : i > 7 && i < 12 ? 'mid' : 'open', stair = i => i === 8 || i === 16;
  for (let i = 0; i < n; i++) {
    K.chunk = 'CLC' + (i >> 2);
    const a = A0 + i * bay, b = a + bay, k = kind(i), ST = stair(i), ds = L / 2;
    // back elevation: ribbon windows with sunshade bands
    outWall(Rb, a, b, 1.6, F3 + 1.4, { op: [G, F1, F2].flatMap(z => K.row(Lb, 2, 1.95, z + .95, 1.45, { c: 'win4', r: .14 })) });
    for (const z of [G, F1, F2]) { const q = z + 2.6; K.quad('plaster', Q(Rb + .5, a, q), Q(Rb + .5, b, q), Q(Rb + .5, b, q + .12), Q(Rb + .5, a, q + .12), { solid: false }); deck('plaster', Rb, Rb + .5, a, b, q + .12, true, { solid: false }); deck('plaster', Rb, Rb + .5, a, b, q, false, { solid: false }); }
    // floors
    deck('concrete', Rf - .5, Rf + 2.7, a, b, G, true, { col: FLOOR, sub: 2.2 }); inWall(Rf - .5, a, b, z0, G, { m: 'concrete', col: FLOOR });
    for (const z of [F1, F2]) { deck('concrete', Rf, Rf + 2.7, a, b, z, true, { col: FLOOR, sub: 2.2 }); deck('plaster', Rf - .1, Rf + 2.7, a, b, z - .3, false, { sub: 2.2 }); inWall(Rf - .1, a, b, z - .42, z, {}); }
    deck('concrete', Rf + .3, Rf + 2.9, a, b, F3, true, { col: STONE, sub: 2.2 }); deck('plaster', Rf, Rf + 2.7, a, b, F3 - .3, false, { sub: 2.2 });
    if (i === 9) { const c = P(Rf + 1.3, a + bay / 2); K.lights.push({ p: [c[0], c[1], G + 2.4], c: '#ffe0a8', i: .9, d: 12 }); }
    // top fascia / parapet
    inWall(Rf - .05, a, b, F3 - .35, TOP, {}); outWall(Rf + .3, a, b, F3, TOP, {}); deck('plaster', Rf - .2, Rf + .4, a, b, TOP, true, {}); inWall(Rf - .2, a, b, TOP - .28, TOP, { solid: false }); deck('plaster', Rf - .2, Rf, a, b, TOP - .28, false, { solid: false });
    // room wall behind the corridor
    if (k !== 'end') for (const z of [G, F1, F2]) inWall(Rf + 2.6, a, b, z, z + 3.92, { op: ST ? [{ x: .12, w: Li - .24, z, h: 2.9, t: 'open', r: .2 }] : [{ x: .45, w: 1.15, z: z + .02, h: 2.25, t: 'win', c: 'door', r: .1 }, { x: 2.05, w: 1.75, z: z + .95, h: 1.3, t: 'win', c: 'win3', r: .1 }] });
    if (k === 'open' || k === 'mid') {
      // ground arcade: deep rectangular piers with a bench between
      const p0 = P(Rf + .15, a); K.sub(p0[0], p0[1], a, () => { K.box('plaster', -.45, .55, -.24, .24, z0, F1 - .3, { f: 'nsew' }); });
      if (k === 'open') { K.sub(p0[0], p0[1], a, () => K.cyl('plaster', .02, 0, F1, F3 - .3, .2, .2, 8)); for (const z of [F1, F2]) K.cut('conc', Q(Rf + .02, b, z), Q(Rf + .02, a, z), Q(Rf + .02, a, z + .95), Q(Rf + .02, b, z + .95), 1); }
      else { inWall(Rf, a, b, F1 - .3, F2 + .95, { op: [{ x: L / 2 - .6, w: 1.2, z: F1 + 1, h: 1.35, t: 'win', c: 'winS', r: .15 }] }); K.sub(p0[0], p0[1], a, () => K.box('plaster', -.3, .1, -.2, .2, F1 - .3, F3 - .3, { f: 'nsew', solid: false })); outWall(Rf + .2, a, b, F1, F2 + .95, {}); deck('plaster', Rf, Rf + .2, a, b, F2 + .95, true, {}); }
    } else {
      inWall(Rf, a, b, z0, F3, { op: [G, F1, F2].map(z => ({ x: L / 2 - 1.1, w: 2.2, z: z + 1.35, h: .8, t: 'win', c: 'strip', r: .16 })) });
    }
    if (ST) { const c = a + bay / 2, o = P(Rf + 2.6 + 6.6, c), w = 4.05; K.with(frame(o[0], o[1], c + 180), () => K.sub(0, -w / 2, 0, () => { K.dogleg(6.6, w, [G, F1, F2, F3], { ld: 1.7 }); K.wall([6.6, 0], [0, 0].map((v, j) => j ? -.02 : 0), 0, 0); K.wall([0, w + .02], [6.6, w + .02], G, F3 + 3.6, {}); K.wall([6.6, -.02], [0, -.02], G, F3 + 3.6, {}); K.wall([0, -.02], [0, w + .02], G, F3 + 3.6, { op: [F1, F2, F3].map(z => ({ x: .6, w: w - 1.2, z: z - .6, h: 1.2, t: 'win', c: 'glass', r: .1 })) }); })); }
    // terrace level: set-back red panels under the salmon sheet roof
    const rI = Rf + 2.9; if (!ST && i > 0 && i < 19) inWall(rI, a, b, F3, 21.9, { m: 'paint', col: lin('#7a3730'), op: i % 2 ? [{ x: .8, w: 2.4, z: F3 + 2.2, h: 1.2, t: 'win', c: 'win4', r: .06 }] : [] });
    const notch = i === 9 || i === 10, SAL = lin('#dd8f7c'), rr = 71.6, ez = 21.6, rz = 23.4;
    if (i > 0 && i < 19) {
      K.quad('metal', Q(Rf + .9, b, ez), Q(Rf + .9, a, ez), Q(rr, a, rz), Q(rr, b, rz), { col: SAL }); K.quad('metal', Q(rr, b, rz - .06), Q(rr, a, rz - .06), Q(Rf + .9, a, ez - .06), Q(Rf + .9, b, ez - .06), { col: lin('#8a7a74'), solid: false });
      if (!notch) { K.quad('metal', Q(Rb + .5, a, ez - .2), Q(Rb + .5, b, ez - .2), Q(rr, b, rz), Q(rr, a, rz), { col: SAL }); outWall(Rb, a, b, F3 + 1.4, ez - .1, { m: 'paint', col: lin('#7a3730') }); }
      else { deck('concrete', rr, Rb, a, b, F3, true, { col: STONE }); outWall(rr, a, b, F3, rz, {}); }
      K.quad('plaster', Q(Rf + .88, b, ez - .2), Q(Rf + .88, a, ez - .2), Q(Rf + .88, a, ez + .03), Q(Rf + .88, b, ez + .03), { solid: false });
      if (i % 3 === 0) { const c = P(Rf + 1.15, a); K.cyl('paint', c[0], c[1], F3, ez, .07, .07, 6, { col: lin('#6b3028') }); }
    } else deck('concrete', Rf + 2.8, Rb, a, b, F3 + .02, true, { col: STONE });
  }
  // corridors end in a wall with a door before the closed end bays
  K.chunk = 'CLCd'; for (const [i, s] of [[2, 1], [18, -1]]) for (const z of [G, F1, F2]) { const a = A0 + i * bay, p = P(Rf, a), q = P(Rf + 2.6, a), o = { op: [{ x: .75, w: 1.1, z: z + .02, h: 2.25, t: 'win', c: 'door', r: .1 }] }; s > 0 ? K.wall(q, p, z, z + 3.92, o) : K.wall(p, q, z, z + 3.92, o); }
  // gable ends of the sheet roof and the classical end elevations
  K.chunk = 'CLCe';
  for (const [a, s] of [[A0, -1], [A1, 1]]) {
    const w = (r0, r1, z, zt, o) => s < 0 ? K.wall(P(r0, a), P(r1, a), z, zt, o) : K.wall(P(r1, a), P(r0, a), z, zt, o), W = Rb - Rf, b0 = s > 0 ? -1.5 : 2.0;
    w(Rf, Rb, b0, TOP, { op: [...(s > 0 ? [.9] : []), G, F1, F2].flatMap(z => [{ x: 1.7, w: 2, z: z + 1.2, h: .85, t: 'win', c: 'strip' }, { x: W / 2 - 1.2, w: 2.4, z: z + 1.0, h: 1.2, t: 'win', c: 'louv' }, { x: W - 3.7, w: 2, z: z + 1.2, h: .85, t: 'win', c: 'strip' }]) });
    const F = s < 0 ? frameOn({ F: frame(0, 0, 0) }, P(Rf, a), P(Rb, a)) : frameOn({ F: frame(0, 0, 0) }, P(Rb, a), P(Rf, a));
    K.with(F, () => { for (const x of [.75, 4.6, W - 4.6, W - .75]) { K.cyl('plaster', x, -.12, G - .4, F3 - .4, .34, .3, 10, { solid: false }); K.box('plaster', x - .45, x + .45, -.55, 0, G - 1.1, G - .4, { solid: false, f: 'nsewt' }); }
      K.box('plaster', 0, W, -.5, 0, F3 - .4, F3 + .05, { f: 'sewtb', solid: false }); K.tri('plaster', [1.5, -.35, F3 + .05], [W - 1.5, -.35, F3 + .05], [W / 2, -.35, F3 + 2.3], { solid: false }); K.bar('plaster', [1.2, -.4, F3], [W / 2, -.4, F3 + 2.3], .5, .2); K.bar('plaster', [W - 1.2, -.4, F3], [W / 2, -.4, F3 + 2.3], .5, .2);
      K.wall([W, .35], [0, .35], F3, TOP, { solid: false }); K.box('plaster', 0, W, -.02, .37, TOP - .02, TOP + .02, { f: 't', solid: false }); });
    // sheet roof gable
    const g = a - s * bay, gp = [Q(Rf + 1.2, g, F3), Q(Rf + 1.2, g, 21.6), Q(71.6, g, 23.35), Q(Rb, g, 21.4), Q(Rb, g, F3)]; const tri = s < 0 ? [[0, 1, 2], [0, 2, 4], [4, 2, 3]] : [[0, 2, 1], [0, 4, 2], [4, 3, 2]]; for (const t of tri) K.tri('plaster', gp[t[0]], gp[t[1]], gp[t[2]]);
  }
  K.sub(0, 0, 0, () => { const c = P(Rf - .3, 193), a = 193; K.with(frame(c[0], c[1], a - 90), () => { }); });
  const s0 = P(Rf - .16, 195.8), s1 = P(Rf - .16, 190.6); K.cell('sClc', [...s0, 18.1], [...s1, 18.1], [...s1, 19.3], [...s0, 19.3]);
}

// ---------- amphitheatre: 13 grass-and-stone rows cut off parallel to the rear lane
export function amphitheatre(K) {
  const { rowIn, rim, rows, cutU } = ARC, d = (rim - rowIn) / rows, dz = 4.9 / rows, cu = AB.l(ARC.x, ARC.y)[0], mid = 193.4, span = r => Math.acos((cu - cutU) / r) / D2R;
  const Q = (r, a, z) => [...pol(r, a), z], SE = lin('#a8846a'), TR = lin('#8f7a66');
  for (let i = 0; i < rows; i++) {
    const r0 = rowIn + i * d, r1 = r0 + d, z = (i + 1) * dz, z0 = i * dz, s0 = span(r0), s1 = span(r1), N = Math.ceil((s0 + s1) * r0 * D2R / 3);
    K.chunk = 'AM';
    for (let j = 0; j < N; j++) {
      K.chunk = 'AM' + (j * 4 / N | 0);
      const f = (s, q) => mid - s + 2 * s * q / N, a = f(s0, j), b = f(s0, j + 1), c = f(s1, j), e = f(s1, j + 1), rs = r0 + .42, ss = span(rs), g = f(ss, j), h = f(ss, j + 1);
      K.quad('stone', Q(r0, b, z0 - .1), Q(r0, a, z0 - .1), Q(r0, a, z), Q(r0, b, z), { col: TR, solid: false, sub: 9 });
      K.quad('stone', Q(r0, b, z), Q(r0, a, z), Q(rs, g, z), Q(rs, h, z), { col: SE, solid: false, sub: 9 });
      const am = (a + b) / 2, dry = Math.abs(am - mid) < 26 ? .62 : .1; K.quad('grass', Q(rs, h, z), Q(rs, g, z), Q(r1, c, z), Q(r1, e, z), { col: [1 + dry * .55, 1 - dry * .12, 1 - dry * .1], solid: false, sub: 9 });
    }
    // collision: one smooth ramp per row pair is enough, keep real steps for cover
    const M = 14; for (let j = 0; j < M; j++) { const f = (s, q) => mid - s + 2 * s * q / M; K.cquad(Q(r0, f(s0, j + 1), z0), Q(r0, f(s0, j), z0), Q(r0, f(s0, j), z), Q(r0, f(s0, j + 1), z)); K.cquad(Q(r0, f(s0, j + 1), z), Q(r0, f(s0, j), z), Q(r1, f(s1, j), z), Q(r1, f(s1, j + 1), z)); }
    // stepped end faces towards the lane
    K.chunk = 'AMe'; for (const s of [-1, 1]) { const a = pol(r0, mid + s * s0), b = pol(r1, mid + s * s1); s > 0 ? K.wall(b, a, -.4, z, { m: 'stone', col: STONE }) : K.wall(a, b, -.4, z, { m: 'stone', col: STONE }); }
    // stair aisles
    for (const q of [-.62, 0, .62]) { const a = mid + q * span(rowIn + 4), p = pol(r0, a); K.with(frame(p[0], p[1], a), () => K.box('concrete', -.32, 0, -.75, .75, z0, z0 + dz / 2, { col: STONE })); }
  }
  // rim wall with openings on the axis and at the aisles; its outer face drops where the two ramps descend
  K.chunk = 'AMr'; const S = span(rim), N = 36;
  for (let j = 0; j < N; j++) { const a = mid - S + 2 * S * j / N, b = a + 2 * S / N, m = (a + b) / 2, gap = Math.abs(m - mid) < 3 || Math.abs(Math.abs(m - mid) - 26) < 1.6; if (gap) continue; const lo = Math.abs(m - mid) > 30 ? -.4 : 4.5;
    K.quad('stone', Q(rim, b, 4.8), Q(rim, a, 4.8), Q(rim, a, 5.3), Q(rim, b, 5.3), { col: STONE }); K.quad('stone', Q(rim + .4, a, lo), Q(rim + .4, b, lo), Q(rim + .4, b, 5.3), Q(rim + .4, a, 5.3), { col: STONE }); K.quad('concrete', Q(rim, b, 5.3), Q(rim, a, 5.3), Q(rim + .4, a, 5.3), Q(rim + .4, b, 5.3), { col: STONE }); }
  for (const s of [-1, 1]) { const a = pol(rim, mid + s * S), b = pol(rim + .4, mid + s * S); s > 0 ? K.wall(b, a, -.4, 5.3, { m: 'stone', col: STONE }) : K.wall(a, b, -.4, 5.3, { m: 'stone', col: STONE }); }
  // two tiled lantern shelters beside the lane
  K.with(AB, () => { for (const s of [1, -1]) { const u = -13.3, v = s * 30.5; for (const a of [-1, 1]) for (const b of [-1, 1]) K.cyl('plaster', u + a * .85, v + b * .85, -.2, 2.9, .13, .13, 8); K.box('paint', u - 1.15, u + 1.15, v - 1.15, v + 1.15, 2.85, 3.95, { col: WOOD, f: 'nsewb' }); K.spire(K.ngon(u, v, 1.75, 4), [u, v], 4.0, 1.5, { fin: .7, fb: .12 }); } });
}
