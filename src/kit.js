// Geometry kit. Works in map coordinates (x east, y north, z up); output is three.js space (x, z, -y).
import { frame, D2R } from './layout.js';
import { ShapeUtils, Vector2 } from 'three';

export const lin = h => { const n = parseInt(h.slice(1), 16), f = v => { v /= 255; return v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }; return [f(n >> 16), f(n >> 8 & 255), f(n & 255)]; };
const WHITE = [1, 1, 1];
// atlas cells: [x, y, w, h] in a 2048 sheet (y down); see textures.js for the drawings
export const CELL = {
  win2: [0, 0, 256, 256], win4: [256, 0, 512, 256], win3: [768, 0, 384, 256], strip: [1152, 0, 512, 192], winS: [1664, 0, 192, 192], louv: [1856, 0, 192, 192],
  door: [0, 256, 192, 384], door2: [192, 256, 320, 384], grille: [512, 256, 384, 320], glass: [896, 256, 256, 256], gable: [1152, 256, 512, 256], ventw: [1664, 256, 192, 192],
  clock: [0, 640, 384, 384], sAdmin: [384, 640, 640, 80], sGits: [384, 720, 640, 160], sClc: [384, 880, 320, 80], sNorth: [704, 880, 320, 80], sBus: [1024, 640, 640, 80],
  sLab: [1024, 720, 320, 80], sArts: [1024, 800, 640, 80], sBank: [1344, 720, 320, 80], sRB: [1024, 880, 256, 80], sVB: [1280, 880, 256, 80], sAK: [1536, 880, 256, 80], sWelcome: [384, 960, 640, 64],
  busSide: [0, 1024, 1024, 256], busFront: [1024, 1024, 256, 256], busBack: [1280, 1024, 256, 256], carSide: [1536, 1024, 512, 160], carFront: [1536, 1184, 256, 128], carBack: [1792, 1184, 256, 128],
  notice: [1664, 448, 256, 192], sCant: [1664, 640, 320, 80], sFlag: [1664, 720, 256, 64], sGround: [1664, 800, 320, 80], sLH: [1024, 960, 512, 64], hoop: [1024, 1280, 256, 160], sAmphi: [1536, 960, 512, 64], darkw: [1024, 1440, 64, 64], sGate: [0, 1504, 640, 160],
};
// alpha-tested sheet (1024)
export const CUT = { balus: [0, 0, 512, 128], rail: [0, 128, 512, 128], conc: [0, 256, 512, 128], fence: [0, 384, 512, 256], gate: [0, 640, 512, 384], net: [512, 0, 256, 256], brack: [768, 0, 256, 256], lattice: [512, 256, 512, 256], net2: [512, 512, 256, 256] };
// 0 plaster, 1 metal, 2 tile, 3 earth/stone, 4 wood, 5 glass, 6 concrete
export const MATCODE = { plaster: 0, metal: 1, gloss: 1, paint: 1, cut: 1, tile: 2, stone: 3, soil: 3, brick: 3, grass: 3, wood: 4, bark: 4, glassd: 5, atlas: 5, concrete: 6, paver: 6, asphalt: 6, court: 6, asbestos: 6 };
const uvr = (c, S) => [c[0] / S, 1 - (c[1] + c[3]) / S, (c[0] + c[2]) / S, 1 - c[1] / S];

export class Kit {
  constructor() { this.b = new Map(); this.cp = []; this.ci = []; this.ct = []; this.cm = 'plaster'; this.chunk = 'x'; this.F = frame(0, 0, 0); this.solid = true; this.inst = []; this.lights = []; this.marks = []; this.cn = []; this.ck = []; this.cm2 = new Map(); }
  with(F, fn) { const o = this.F; this.F = F; fn(); this.F = o; }
  sub(u, v, deg, fn) { const [x, y] = this.F.w(u, v); this.with(frame(x, y, this.F.deg + deg), fn); }
  buf(m) { const k = this.chunk + '|' + m; let b = this.b.get(k); if (!b) this.b.set(k, b = { m, p: [], n: [], t: [], c: [], i: [] }); return b; }
  W(p) { const F = this.F; return [F.ox + p[0] * F.c - p[1] * F.s, F.oy + p[0] * F.s + p[1] * F.c, p[2]]; }
  put(kind, u, v, z, rot = 0, s = 1, o = {}) { const [x, y] = this.F.w(u, v); this.inst.push({ k: kind, x, y, z, r: rot + this.F.deg, s, ...o }); }

  code() { return MATCODE[this.cm] ?? 0; }
  cid() { let i = this.cm2.get(this.chunk); if (i === undefined) { i = this.cm2.size; this.cm2.set(this.chunk, i); this.cn.push(this.chunk); } return i; }
  ctri(a, b, c) { this.ct.push(this.code()); this.ck.push(this.cid()); const n = this.cp.length / 3; for (const q of [a, b, c]) this.cp.push(q[0], q[2], -q[1]); this.ci.push(n, n + 1, n + 2); }
  cquad(a, b, c, d) { const k = this.code(), id = this.cid(); this.ct.push(k, k); this.ck.push(id, id); const A = this.W(a), B = this.W(b), C = this.W(c), D = this.W(d), n = this.cp.length / 3; for (const q of [A, B, C, D]) this.cp.push(q[0], q[2], -q[1]); this.ci.push(n, n + 1, n + 2, n, n + 2, n + 3); }

  // quad a,b,c,d counter-clockwise seen from outside. o: {uv:[u0,v0,u1,v1], col, solid, sub}
  quad(m, a, b, c, d, o = {}) {
    const A = this.W(a), B = this.W(b), C = this.W(c), D = this.W(d);
    let nx, ny, nz; { const e = [C[0] - A[0], C[1] - A[1], C[2] - A[2]], f = [D[0] - B[0], D[1] - B[1], D[2] - B[2]];
      nx = e[1] * f[2] - e[2] * f[1]; ny = e[2] * f[0] - e[0] * f[2]; nz = e[0] * f[1] - e[1] * f[0]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l; }
    const g = this.buf(m), col = o.col || WHITE, uv = o.uv, h = Math.hypot(nx, ny), flat = Math.abs(nz) > .97;
    const dl = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]);
    const sb = uv ? 1e9 : (o.sub || 4.5), nu = Math.max(1, Math.ceil(Math.max(dl(A, B), dl(D, C)) / sb)), nv = Math.max(1, Math.ceil(Math.max(dl(A, D), dl(B, C)) / sb)), s0 = g.p.length / 3;
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const s = i / nu, t = j / nv, q = [0, 1, 2].map(k => (A[k] * (1 - s) + B[k] * s) * (1 - t) + (D[k] * (1 - s) + C[k] * s) * t);
      g.p.push(q[0], q[2], -q[1]); g.n.push(nx, nz, -ny); g.c.push(col[0], col[1], col[2]);
      if (uv) g.t.push(uv[0] + (uv[2] - uv[0]) * s, uv[1] + (uv[3] - uv[1]) * t);
      else if (flat) g.t.push(q[0], q[1]); else g.t.push((-ny * q[0] + nx * q[1]) / h, q[2] / h);
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const k = s0 + j * (nu + 1) + i; g.i.push(k, k + 1, k + nu + 2, k, k + nu + 2, k + nu + 1); }
    if (o.solid ?? this.solid) { this.cm = m; this.cquad(a, b, c, d); }
  }
  tri(m, a, b, c, o = {}) {
    const A = this.W(a), B = this.W(b), C = this.W(c), e = [B[0] - A[0], B[1] - A[1], B[2] - A[2]], f = [C[0] - A[0], C[1] - A[1], C[2] - A[2]];
    let nx = e[1] * f[2] - e[2] * f[1], ny = e[2] * f[0] - e[0] * f[2], nz = e[0] * f[1] - e[1] * f[0]; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
    const g = this.buf(m), col = o.col || WHITE, h = Math.hypot(nx, ny), s0 = g.p.length / 3;
    [A, B, C].forEach((q, i) => { g.p.push(q[0], q[2], -q[1]); g.n.push(nx, nz, -ny); g.c.push(...col); if (o.uvs) g.t.push(...o.uvs[i]); else if (Math.abs(nz) > .97) g.t.push(q[0], q[1]); else g.t.push((-ny * q[0] + nx * q[1]) / h, q[2] / h); });
    g.i.push(s0, s0 + 1, s0 + 2); if (o.solid ?? this.solid) { this.cm = m; this.ctri(A, B, C); }
  }
  cell(name, a, b, c, d, o = {}) { this.quad('atlas', a, b, c, d, { solid: false, ...o, uv: uvr(CELL[name], 2048) }); }
  cut(name, a, b, c, d, rep = 1, o = {}) { // alpha-tested, repeated along u by splitting
    const r = uvr(CUT[name], 1024), n = Math.max(1, Math.round(rep)), L = (p, q, t) => p.map((v, k) => v + (q[k] - v) * t);
    for (let i = 0; i < n; i++) this.quad('cut', L(a, b, i / n), L(a, b, (i + 1) / n), L(d, c, (i + 1) / n), L(d, c, i / n), { solid: false, ...o, uv: r });
    if (o.block !== false) { this.cm = name === 'balus' || name === 'conc' ? 'plaster' : 'metal'; this.cquad(a, b, c, d); this.cquad(b, a, d, c); }
  }
  box(m, u0, u1, v0, v1, z0, z1, o = {}) {
    const f = o.f || 'nsewt', q = (...a) => this.quad(o['m' + a[0]] || m, a[1], a[2], a[3], a[4], o);
    if (f.includes('s')) q('s', [u0, v0, z0], [u1, v0, z0], [u1, v0, z1], [u0, v0, z1]);
    if (f.includes('n')) q('n', [u1, v1, z0], [u0, v1, z0], [u0, v1, z1], [u1, v1, z1]);
    if (f.includes('e')) q('e', [u1, v0, z0], [u1, v1, z0], [u1, v1, z1], [u1, v0, z1]);
    if (f.includes('w')) q('w', [u0, v1, z0], [u0, v0, z0], [u0, v0, z1], [u0, v1, z1]);
    if (f.includes('t')) q('t', [u0, v0, z1], [u1, v0, z1], [u1, v1, z1], [u0, v1, z1]);
    if (f.includes('b')) q('b', [u0, v1, z0], [u1, v1, z0], [u1, v0, z0], [u0, v0, z0]);
  }
  // box centred at u,v rotated by deg
  rbox(m, u, v, deg, l, w, z0, z1, o = {}) { this.sub(u, v, deg, () => this.box(m, -l / 2, l / 2, -w / 2, w / 2, z0, z1, o)); }
  cyl(m, u, v, z0, z1, r0, r1 = r0, n = 10, o = {}) {
    const g = this.buf(m), col = o.col || WHITE, s0 = g.p.length / 3, sl = (r0 - r1) / (z1 - z0);
    for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), A = this.W([u + r0 * c, v + r0 * s, z0]), B = this.W([u + r1 * c, v + r1 * s, z1]);
      const N = [c * this.F.c - s * this.F.s, c * this.F.s + s * this.F.c], l = Math.hypot(1, sl);
      for (const [q, vv] of [[A, z0], [B, z1]]) { g.p.push(q[0], q[2], -q[1]); g.n.push(N[0] / l, sl / l, -N[1] / l); g.t.push(i / n * Math.PI * 2 * r0, vv); g.c.push(...col); } }
    for (let i = 0; i < n; i++) { const k = s0 + i * 2; g.i.push(k, k + 2, k + 3, k, k + 3, k + 1); }
    if (o.cap) for (let i = 1; i < n - 1; i++) { const P = j => { const a = j / n * Math.PI * 2; return [u + r1 * Math.cos(a), v + r1 * Math.sin(a), z1]; }; this.tri(m, P(0), P(i), P(i + 1), { col, solid: false }); }
    if (o.solid ?? this.solid) { const r = Math.max(r0, r1) * .92; this.cm = m; for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2, b = (i + 1) / 6 * Math.PI * 2; this.cquad([u + r * Math.cos(a), v + r * Math.sin(a), z0], [u + r * Math.cos(b), v + r * Math.sin(b), z0], [u + r * Math.cos(b), v + r * Math.sin(b), z1], [u + r * Math.cos(a), v + r * Math.sin(a), z1]); } }
  }
  column(u, v, z0, z1, r = .26, o = {}) { const m = o.m || 'plaster'; this.cyl(m, u, v, z0 + .22, z1 - .22, r, r * .92, 10); this.box(m, u - r * 1.35, u + r * 1.35, v - r * 1.35, v + r * 1.35, z0, z0 + .22, { solid: false }); this.box(m, u - r * 1.3, u + r * 1.3, v - r * 1.3, v + r * 1.3, z1 - .22, z1, { solid: false, f: 'nsewb' }); }
  poly(m, P, z, up = true, o = {}) {
    const f = ShapeUtils.triangulateShape(P.map(p => new Vector2(p[0], p[1])), []);
    for (const [a, b, c] of f) { const A = [...P[a], z], B = [...P[b], z], C = [...P[c], z], w = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); (w > 0) === up ? this.tri(m, A, B, C, o) : this.tri(m, A, C, B, o); }
  }
  // bar between two 3D points (ridge caps, rails)
  bar(m, a, b, w, h, o = {}) {
    const d = [b[0] - a[0], b[1] - a[1]], l = Math.hypot(...d) || 1, n = [-d[1] / l * w / 2, d[0] / l * w / 2], S = o => ({ solid: false, ...o });
    const P = (p, s, k) => [p[0] + n[0] * s, p[1] + n[1] * s, p[2] + k * h];
    this.quad(m, P(a, -1, 0), P(b, -1, 0), P(b, -.55, 1), P(a, -.55, 1), S(o)); this.quad(m, P(b, 1, 0), P(a, 1, 0), P(a, .55, 1), P(b, .55, 1), S(o)); this.quad(m, P(a, -.55, 1), P(b, -.55, 1), P(b, .55, 1), P(a, .55, 1), S(o));
  }
  finial(u, v, z, h = 1.5, o = {}) { const c = o.col || lin('#3d332e'); this.cyl('paint', u, v, z - .1, z + h * .32, .1, .06, 6, { col: c, solid: false }); this.cyl('paint', u, v, z + h * .3, z + h * .42, .13, .03, 6, { col: c, solid: false }); this.cyl('paint', u, v, z + h * .4, z + h, .035, .005, 5, { col: c, solid: false }); }

  // wall from a to b (interior on the left), openings: {x,w,z,h,t:'win'|'open'|'dark'|'none', c: atlas cell, r recess, sh sunshade, fr frame}
  wall(a, b, z0, z1, o = {}) {
    const m = o.m || 'plaster', L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .02) return;
    const dx = (b[0] - a[0]) / L, dy = (b[1] - a[1]) / L, nx = dy, ny = -dx, P = (x, z, d = 0) => [a[0] + dx * x + nx * d, a[1] + dy * x + ny * d, z];
    const ops = (o.op || []).filter(q => q.x > -.01 && q.x + q.w < L + .01), mx = o.sub || 4.2;
    const cuts = (lo, hi, A) => { const s = [...new Set([lo, hi, ...A.filter(v => v > lo + .02 && v < hi - .02)].map(v => +v.toFixed(3)))].sort((p, q) => p - q), r = [s[0]]; for (let i = 1; i < s.length; i++) { const n = Math.ceil((s[i] - s[i - 1]) / mx); for (let k = 1; k <= n; k++) r.push(s[i - 1] + (s[i] - s[i - 1]) * k / n); } return r; };
    const xs = cuts(0, L, ops.flatMap(q => [q.x, q.x + q.w])), zs = cuts(z0, z1, ops.flatMap(q => [q.z, q.z + q.h])), hasOpen = ops.some(q => q.t === 'open'), S = o.solid ?? this.solid;
    for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) {
      const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2; if (ops.some(q => cx > q.x && cx < q.x + q.w && cz > q.z && cz < q.z + q.h)) continue;
      this.quad(m, P(xs[i], zs[j]), P(xs[i + 1], zs[j]), P(xs[i + 1], zs[j + 1]), P(xs[i], zs[j + 1]), { col: o.col, solid: S && hasOpen, sub: 99 });
    }
    if (S) this.cm = m; if (S && !hasOpen) this.cquad(P(0, z0), P(L, z0), P(L, z1), P(0, z1));
    if (o.back) { // inner face with the same holes, thickness o.back
      const t = -o.back; for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < zs.length; j++) { const cx = (xs[i] + xs[i + 1]) / 2, cz = (zs[j] + zs[j + 1]) / 2; if (ops.some(q => cx > q.x && cx < q.x + q.w && cz > q.z && cz < q.z + q.h)) continue; this.quad(m, P(xs[i + 1], zs[j], t), P(xs[i], zs[j], t), P(xs[i], zs[j + 1], t), P(xs[i + 1], zs[j + 1], t), { col: o.col, solid: S, sub: 99 }); }
    }
    for (const q of ops) {
      const r = q.r ?? (q.t === 'open' ? (o.back || .3) : .16), x0 = q.x, x1 = q.x + q.w, a0 = q.z, a1 = q.z + q.h, D = { solid: false, col: q.rc || o.col, sub: 99 };
      this.quad(m, P(x0, a0), P(x0, a0, -r), P(x0, a1, -r), P(x0, a1), { ...D, solid: q.t === 'open' && S }); this.quad(m, P(x1, a0, -r), P(x1, a0), P(x1, a1), P(x1, a1, -r), { ...D, solid: q.t === 'open' && S });
      this.quad(m, P(x0, a1), P(x0, a1, -r), P(x1, a1, -r), P(x1, a1), D); if (q.t !== 'open' || q.z > z0 + .05) this.quad(m, P(x0, a0, -r), P(x0, a0), P(x1, a0), P(x1, a0, -r), D);
      if (q.t !== 'open' && q.t !== 'none') this.cell(q.c || 'win2', P(x0, a0, -r), P(x1, a0, -r), P(x1, a1, -r), P(x0, a1, -r));
      if (S && hasOpen && q.t !== 'open') { this.cm = 'glassd'; this.cquad(P(x0, a0, -r), P(x1, a0, -r), P(x1, a1, -r), P(x0, a1, -r)); } // recessed doors and windows stay solid in walls that also have open arches
      if (q.fr) { const f = .13, e = .07, B = (p, s, u, v) => this.pbox(m, P, p, s, u, v, e); B(x0 - f, x0, a0 - f, a1 + f); B(x1, x1 + f, a0 - f, a1 + f); B(x0, x1, a1, a1 + f); B(x0, x1, a0 - f, a0); }
      if (q.sh) { const e = q.sh === true ? .55 : q.sh, zt = a1 + .12; this.pbox(m, P, x0 - .3, x1 + .3, zt, zt + .11, e); }
      if (q.sill) this.pbox(m, P, x0 - .12, x1 + .12, a0 - .1, a0, .14);
    }
  }
  pbox(m, P, x0, x1, z0, z1, e, o = {}) { // small box standing proud of a wall
    const s = { solid: false, sub: 99, ...o };
    this.quad(m, P(x0, z0, e), P(x1, z0, e), P(x1, z1, e), P(x0, z1, e), s); this.quad(m, P(x0, z1, e), P(x1, z1, e), P(x1, z1, 0), P(x0, z1, 0), s); this.quad(m, P(x0, z0, 0), P(x1, z0, 0), P(x1, z0, e), P(x0, z0, e), s);
    this.quad(m, P(x0, z0, 0), P(x0, z0, e), P(x0, z1, e), P(x0, z1, 0), s); this.quad(m, P(x1, z0, e), P(x1, z0, 0), P(x1, z1, 0), P(x1, z1, e), s);
  }
  // evenly spaced openings
  row(L, n, w, z, h, o = {}) { const g = (L - 2 * (o.m0 || 0)) / n; return Array.from({ length: n }, (_, i) => ({ x: (o.m0 || 0) + g * (i + .5) - w / 2, w, z, h, t: 'win', ...o })); }

  // hipped / gabled roof over a rectangle, ridge along u (axis 'u') or v
  hip(u0, u1, v0, v1, z, rise, o = {}) {
    if (o.axis === 'v') return this.sub(0, 0, 90, () => this.hip(v0, v1, -u1, -u0, z, rise, { ...o, axis: 'u' }));
    const ov = o.ov ?? .9, m = o.m || 'tile', col = o.col, A = u0 - (o.e0 ?? ov), B = u1 + (o.e1 ?? ov), C = v0 - ov, D = v1 + ov, vm = (C + D) / 2, hw = (D - C) / 2, h0 = o.h0 ?? 1, h1 = o.h1 ?? 1, k = Math.min(hw * (o.k ?? 1), (B - A) / 2);
    const R0 = [A + h0 * k, vm, z + rise], R1 = [B - h1 * k, vm, z + rise], fb = o.fb ?? .26, S = o.solid ?? this.solid;
    const T = (...q) => this.quad(m, ...q, { col, sub: 9, solid: S });
    T([A, C, z], [B, C, z], R1, R0); T([B, D, z], [A, D, z], R0, R1);
    for (const [h, X, Rr, sgn] of [[h0, A, R0, -1], [h1, B, R1, 1]]) {
      const p = sgn > 0 ? [[X, C, z], [X, D, z], Rr] : [[X, D, z], [X, C, z], Rr];
      if (h > 0) this.tri(m, ...p, { col, solid: S });
      else if (o.gable !== 'none') { const i = -sgn * (o.gi ?? ov * .8), gm = o.gable || 'plaster', q = p.map(t => [t[0] + i, t[1], t[2]]); if (gm === 'louv') { const c = uvr(CELL.gable, 2048); this.tri('atlas', ...q, { solid: false, uvs: [[c[0], c[1]], [c[2], c[1]], [(c[0] + c[2]) / 2, c[3]]] }); } else this.tri(gm, ...q, { col: o.gcol, solid: false }); 
        const w = .22, e1 = [X, C, z], e2 = [X, D, z]; this.quad('plaster', [X, C, z - .05], [X, C, z + .22], [Rr[0], vm, z + rise + .2], [Rr[0], vm, z + rise - .12], { solid: false }); this.quad('plaster', [X, C, z + .22], [X, C, z - .05], [Rr[0], vm, z + rise - .12], [Rr[0], vm, z + rise + .2], { solid: false }); this.quad('plaster', [X, D, z + .22], [X, D, z - .05], [Rr[0], vm, z + rise - .12], [Rr[0], vm, z + rise + .2], { solid: false }); this.quad('plaster', [X, D, z - .05], [X, D, z + .22], [Rr[0], vm, z + rise + .2], [Rr[0], vm, z + rise - .12], { solid: false }); }
    }
    const fm = o.fm || 'plaster', fz = z - fb;
    if (fb) { for (const [p, q] of [[[A, C], [B, C]], [[B, C], [B, D]], [[B, D], [A, D]], [[A, D], [A, C]]]) this.quad(fm, [...p, fz], [...q, fz], [...q, z + .02], [...p, z + .02], { solid: false, col: o.fcol, sub: 9 }); }
    if (o.soffit !== false) this.quad(fm, [A, D, fz], [B, D, fz], [B, C, fz], [A, C, fz], { solid: S, col: o.fcol, sub: 3 });
    if (m === 'tile') { const c = o.rcol || lin('#8a4a35'), e = { col: c }; this.bar('paint', R0, R1, .34, .16, e); if (h0) { this.bar('paint', [A, C, z], R0, .3, .13, e); this.bar('paint', [A, D, z], R0, .3, .13, e); } if (h1) { this.bar('paint', [B, C, z], R1, .3, .13, e); this.bar('paint', [B, D, z], R1, .3, .13, e); } }
    if (o.fin !== false && m === 'tile') { this.finial(R0[0], R0[1], R0[2], o.fin || 1.5); if (R1[0] - R0[0] > 2) this.finial(R1[0], R1[1], R1[2], o.fin || 1.5); }
  }
  ngon(u, v, r, n, rot = 0) { const R = r / Math.cos(Math.PI / n); return Array.from({ length: n }, (_, i) => { const a = (rot + (i - .5) * 360 / n) * D2R; return [u + R * Math.cos(a), v + R * Math.sin(a)]; }); }
  spire(P, c, z, rise, o = {}) { // pyramid roof over polygon P (ccw)
    const fb = o.fb ?? .28, m = o.m || 'tile', ap = [c[0], c[1], z + rise], n = P.length;
    P.forEach((p, i) => { const q = P[(i + 1) % n]; this.tri(m, [...p, z], [...q, z], ap, { col: o.col }); this.quad('plaster', [...p, z - fb], [...q, z - fb], [...q, z + .02], [...p, z + .02], { solid: false }); if (m === 'tile') this.bar('paint', [...p, z], ap, .32, .14, { col: o.rcol || lin('#8a4a35') }); });
    this.poly('plaster', P, z - fb, false); if (o.fin !== false) this.finial(c[0], c[1], ap[2], o.fin || 2);
  }
  // steps rising from (z0) to (z1) towards +u between v0..v1; collision is a ramp
  steps(u0, u1, v0, v1, z0, z1, o = {}) {
    const n = o.n || Math.max(1, Math.round((z1 - z0) / .165)), m = o.m || 'concrete', du = (u1 - u0) / n, dz = (z1 - z0) / n, D = { solid: false, col: o.col, sub: 99 };
    for (let i = 0; i < n; i++) { const a = u0 + i * du, z = z0 + (i + 1) * dz; this.quad(m, [a, v1, z - dz], [a, v0, z - dz], [a, v0, z], [a, v1, z], D); this.quad(m, [a, v0, z], [a + du, v0, z], [a + du, v1, z], [a, v1, z], D); }
    if (o.side !== false) { const b = o.base ?? z0; for (let i = 0; i < n; i++) { const a = u0 + i * du, z = z0 + (i + 1) * dz, lo = o.th ? Math.max(b, z - dz - o.th) : b; this.quad(o.ms || m, [a, v0, lo], [a + du, v0, lo], [a + du, v0, z], [a, v0, z], D); this.quad(o.ms || m, [a + du, v1, lo], [a, v1, lo], [a, v1, z], [a + du, v1, z], D); } }
    if (o.th) this.quad('plaster', [u0, v1, z0 - o.th], [u1, v1, z1 - o.th], [u1, v0, z1 - o.th], [u0, v0, z0 - o.th], D);
    const e = Math.min(.25, du); this.cm = m; this.cquad([u0 - e, v0, z0], [u1, v0, z1], [u1, v1, z1], [u0 - e, v1, z0]); this.cquad([u0, v1, z0 - (o.th || .02)], [u1, v1, z1 - (o.th || .02)], [u1, v0, z1 - (o.th || .02)], [u0, v0, z0 - (o.th || .02)]);
  }
  // dog-leg stair in a well u:[0,du], v:[0,dv]: enters at u=du side, goes to u=0, returns. floors: list of z
  dogleg(du, dv, floors, o = {}) {
    const ld = o.ld || 1.5, hw = dv / 2 - .06, rail = lin('#e9e7e0');
    for (let i = 0; i + 1 < floors.length; i++) {
      const a = floors[i], b = floors[i + 1], m = (a + b) / 2;
      this.sub(du, dv / 2, 180, () => { this.steps(0, du - ld, dv / 2 - hw, dv / 2, a, m, { th: .2, base: a - .2, ms: 'plaster' }); });       // first flight along v low side
      this.steps(ld, du, dv - hw, dv, m, b, { th: .2, base: m - .2, ms: 'plaster' });
      this.box('concrete', 0, ld, 0, dv, m - .2, m, { f: 'tbe', mb: 'plaster', me: 'plaster' });
      const w = dv / 2; this.quad('plaster', [du, w - .05, a - .1], [ld, w - .05, m - .1], [ld, w - .05, m + .85], [du, w - .05, a + .85], {}); this.quad('plaster', [ld, w - .05, m - .1], [du, w - .05, a - .1], [du, w - .05, a + .85], [ld, w - .05, m + .85], {});
      this.quad('plaster', [ld, w + .05, m - .1], [du, w + .05, b - .1], [du, w + .05, b + .85], [ld, w + .05, m + .85], {}); this.quad('plaster', [du, w + .05, b - .1], [ld, w + .05, m - .1], [ld, w + .05, m + .85], [du, w + .05, b + .85], {});
    }
  }
}
