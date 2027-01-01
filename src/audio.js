// Synthesised game effects and ambience. Relay Six is rendered by tools/score.py.
import { K } from './scale.js';
import { assetURL } from './textures.js';
const SR = 44100, TAU = Math.PI * 2, rnd = (a, b) => a + Math.random() * (b - a), N = () => Math.random() * 2 - 1;
const LP = fc => { let y = 0; return (x, f = fc) => y += (1 - Math.exp(-TAU * f / SR)) * (x - y); }, HP = fc => { const l = LP(fc); return x => x - l(x); };
const BP = (f, q) => { const w = TAU * f / SR, a = Math.sin(w) / (2 * q), c = Math.cos(w), n = 1 + a; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return x => { const y = (a * x - a * x2 + 2 * c * y1 - (1 - a) * y2) / n; x2 = x1; x1 = x; y2 = y1; y1 = y; return y; }; };
const mk = (s, f) => { const n = s * SR | 0, b = new Float32Array(n); for (let i = 0; i < n; i++) b[i] = f(i / SR, i); const e = Math.min(300, n >> 2); for (let i = 0; i < e; i++) b[n - 1 - i] *= i / e; return b; }, ex = (t, k) => t < 0 ? 0 : Math.exp(-t / k);
const norm = (b, p = .95) => { let m = 0; for (const v of b) m = Math.max(m, Math.abs(v)); if (m) for (let i = 0; i < b.length; i++) b[i] *= p / m; return b; };
const shot = o => { const l = LP(4000), l2 = LP(o.tf || 700), h = HP(1800), h2 = HP(35); let ph = 0; return norm(mk(o.len, t => { const n = N(); ph += TAU * (o.f1 + (o.f0 - o.f1) * ex(t, .018)) / SR; const crack = h(n) * ex(t, o.ck || .0035) * 1.5, body = l(n, 500 + (o.bf || 6500) * ex(t, o.bd * .8)) * ex(t, o.bd) * 1.7, th = Math.sin(ph) * ex(t, o.td) * (o.th || 1), tail = l2(N()) * ex(t - .012, o.tl) * Math.min(1, t / .03) * (o.tv || .5); return h2(Math.tanh((crack + body + th + tail) * (o.dr || 2.2))); })); };
const click = (f, d, q = 6, v = 1, ns = .3) => { const b = BP(f, q), c = BP(f * 1.83, q * 1.3); return t => t < 0 ? 0 : (b(N() * ex(t, .0016) * 9) + c(N() * ex(t, .001) * 6)) * v * ex(t, d) + N() * ns * ex(t, .003) * v; };
const seq = (len, L) => norm(mk(len, t => L.reduce((s, [at, f]) => s + (t >= at ? f(t - at) : 0), 0)), .8);

const MAKE = {
  carbine: () => shot({ len: .85, f0: 190, f1: 62, bd: .036, td: .055, tl: .20, tv: .42, dr: 2.5 }), carbine2: () => shot({ len: .85, f0: 178, f1: 58, bd: .040, td: .05, tl: .22, tv: .4, bf: 5800, dr: 2.4 }), shotgun: () => shot({ len: 1.3, f0: 150, f1: 42, bd: .085, td: .12, th: 1.5, tl: .34, tv: .6, bf: 5000, dr: 3 }), sniper: () => shot({ len: 1.9, f0: 210, f1: 44, bd: .060, ck: .007, td: .10, th: 1.3, tl: .55, tv: .75, tf: 900, dr: 3 }), pistol: () => shot({ len: .7, f0: 230, f1: 85, bd: .026, td: .035, tl: .15, tv: .34, dr: 2.2 }),
  bot: () => shot({ len: .7, f0: 320, f1: 110, bd: .030, td: .04, tl: .16, tv: .3, bf: 4200, dr: 2 }), mini: () => shot({ len: .32, f0: 240, f1: 80, bd: .030, td: .045, tl: .06, tv: .25, dr: 2.4 }), zapgun: () => { let p = 0; const h = HP(500); return norm(mk(.38, t => { p += TAU * (260 + 1500 * ex(t, .05)) / SR; return h((Math.sin(p) + .5 * Math.sin(p * 2.01)) * ex(t, .07) + N() * .4 * ex(t, .02)); }), .7); }, launch: () => { const l = LP(900); let p = 0; return norm(mk(.8, t => { p += TAU * (70 + 90 * ex(t, .06)) / SR; return Math.tanh(2 * (Math.sin(p) * ex(t, .12) + l(N(), 400 + 2600 * ex(t, .12)) * ex(t, .2) * 1.4)); })); },
  boom: () => { const l = LP(400), h = HP(25); let p = 0; return norm(mk(2.6, t => { p += TAU * (34 + 80 * ex(t, .05)) / SR; return h(Math.tanh(3 * (Math.sin(p) * ex(t, .26) * 1.2 + l(N(), 160 + 5200 * ex(t, .09)) * ex(t, .30) * 2 + l(N()) * .35 * ex(t, .8)))); })); }, frag: () => { const l = LP(520), h = HP(1500), lo = LP(160); let p = 0; return norm(mk(2.8, t => { p += TAU * (36 + 92 * ex(t, .05)) / SR; const th = Math.sin(p) * ex(t, .3) * 1.25, cr = h(N()) * ex(t, .01) * 1.4, bm = l(N(), 190 + 6200 * ex(t, .08)) * ex(t, .24) * 2.1, rum = lo(N()) * .42 * ex(t, .85), deb = h(N()) * ex(t, 1.4) * .09 * (Math.sin(t * 173) > .55 ? 1 : 0); return Math.tanh(3.2 * (th + cr + bm + rum + deb)); })); }, emp: () => { let p = 0, q = 0; const h = HP(300); return norm(mk(1.5, t => { p += TAU * (1900 * ex(t, .16) + 60) / SR; q += TAU * 47 / SR; return Math.tanh(1.8 * (Math.sin(p) * ex(t, .4) + h(N()) * (Math.sin(q) > .2 ? 1 : .1) * ex(t, .3) * .9 + Math.sin(TAU * 52 * t) * ex(t, .35))); })); },
  dry: () => seq(.12, [[0, click(2600, .012, 5, .9)], [.018, click(1500, .01, 4, .5)]]), magout: () => seq(.3, [[0, click(1900, .02, 5)], [.05, click(700, .05, 3, .6)], [.12, click(1200, .02, 3, .35)]]), magin: () => seq(.32, [[0, click(900, .04, 3, .8)], [.07, click(1500, .025, 5, 1.2)], [.085, click(420, .05, 2, .8)]]), bolt: () => seq(.36, [[0, click(2100, .025, 5, .8)], [.04, click(1200, .03, 3, .4)], [.17, click(1700, .03, 4, 1.2)], [.18, click(520, .04, 2, .7)]]), pump: () => seq(.5, [[0, click(950, .05, 2.5, 1)], [.02, t => N() * .16 * ex(t, .06)], [.2, click(720, .06, 2.5, 1.2)], [.21, click(1900, .03, 5, .7)]]), shell: () => seq(.22, [[0, click(1300, .02, 4, .5)], [.07, click(820, .04, 3, 1)], [.09, click(2300, .015, 6, .5)]]), swap: () => seq(.25, [[0, t => N() * .12 * ex(t, .05)], [.05, click(1100, .03, 3, .5)], [.12, click(1700, .02, 5, .5)]]), brass: () => seq(.3, [[0, t => Math.sin(TAU * 4300 * t) * ex(t, .03) + .6 * Math.sin(TAU * 6900 * t) * ex(t, .02)], [.09, t => .5 * Math.sin(TAU * 4700 * t) * ex(t, .025)]]), swing: () => { const l = BP(700, 1); return norm(mk(.28, t => l(N()) * Math.sin(Math.min(1, t / .22) * Math.PI) ** 2), .5); }, thud: () => { const l = LP(500); let p = 0; return norm(mk(.3, t => { p += TAU * (60 + 90 * ex(t, .02)) / SR; return Math.sin(p) * ex(t, .06) + l(N()) * ex(t, .03) * 2; }), .85); }, pin: () => seq(.2, [[0, click(3300, .03, 9, .8, .1)], [.06, t => Math.sin(TAU * 5200 * t) * .3 * ex(t, .04)]]), bounce: () => seq(.2, [[0, click(1300, .03, 6, 1)], [.002, click(500, .03, 3, .6)]]),
  iplaster: () => { const l = LP(2600); return norm(mk(.2, t => l(N()) * ex(t, .022) + N() * .3 * ex(t, .003)), .8); }, imetal: () => { const f = rnd(1500, 2100); return seq(.35, [[0, t => Math.sin(TAU * f * t) * ex(t, .05) + .7 * Math.sin(TAU * f * 1.47 * t) * ex(t, .035) + .5 * Math.sin(TAU * f * 2.63 * t) * ex(t, .02)], [0, t => N() * ex(t, .004)]]); }, iglass: () => { const f = [3100, 4700, 6100, 7300]; return seq(.4, [[0, t => f.reduce((s, q, i) => s + Math.sin(TAU * q * t) * ex(t, .03 + i * .01), 0) * .4], [0, t => N() * ex(t, .008)], [.05, t => Math.sin(TAU * 5200 * t) * .4 * ex(t, .03)], [.11, t => Math.sin(TAU * 6600 * t) * .3 * ex(t, .03)]]); }, iearth: () => { const l = LP(800); return norm(mk(.2, t => l(N()) * ex(t, .035)), .8); }, whiz: () => { const f = [900, 1300]; return norm(mk(.22, t => { const e = Math.sin(Math.min(1, t / .2) * Math.PI) ** 3; return (N() * .5 + Math.sin(TAU * (1500 - 3200 * t) * t)) * e; }), .5); },
  hit: () => mk(.06, t => (Math.sin(TAU * 1750 * t) + .4 * Math.sin(TAU * 3500 * t)) * ex(t, .011) * .6), crit: () => mk(.1, t => (Math.sin(TAU * 2350 * t) + .6 * Math.sin(TAU * 3525 * t)) * ex(t, .02) * .55), kill: () => seq(.24, [[0, t => Math.sin(TAU * 880 * t) * ex(t, .03)], [.05, t => Math.sin(TAU * 1320 * t) * ex(t, .05)]]),
  s_hard: () => { const l = LP(1500), b = BP(260, 1.5); return norm(mk(.16, t => l(N()) * ex(t, .010) + b(N()) * ex(t, .028) * 3), .7); }, s_grass: () => { const h = BP(2300, .7); return norm(mk(.2, t => h(N()) * Math.sin(Math.min(1, t / .16) * Math.PI) * (.6 + .4 * Math.sin(t * 190))), .5); }, s_grit: () => { const h = BP(1700, .6); let g = 0; return norm(mk(.2, t => { if (Math.random() < .02) g = 1; g *= .985; return h(N()) * (g + .15) * Math.sin(Math.min(1, t / .17) * Math.PI); }), .6); }, land: () => { const l = LP(420); return norm(mk(.3, t => l(N()) * ex(t, .05) + Math.sin(TAU * 62 * t) * ex(t, .05) * .6), .8); }, clank: () => { const f = rnd(420, 560); return seq(.2, [[0, t => (Math.sin(TAU * f * t) + .5 * Math.sin(TAU * f * 2.3 * t)) * ex(t, .025) + N() * .5 * ex(t, .006)]]); }, stomp: () => { let p = 0; const l = LP(300); return norm(mk(.5, t => { p += TAU * (38 + 40 * ex(t, .03)) / SR; return Math.sin(p) * ex(t, .11) + l(N()) * ex(t, .06) * 1.4 + Math.sin(TAU * 340 * t) * .15 * ex(t, .05); })); }, scrap: () => { const f = rnd(700, 1300); return seq(.28, [[0, t => (Math.sin(TAU * f * t) + .6 * Math.sin(TAU * f * 1.83 * t)) * ex(t, .035) + N() * .3 * ex(t, .01)]]); },
  alert: () => { let p = 0; return norm(mk(.34, t => { const s = t < .1 ? 760 : t < .17 ? 0 : 1140; p += TAU * s / SR; return s ? Math.sin(p + 2.2 * Math.sin(p * .5)) * .7 : 0; }), .5); }, down: () => { let p = 0; const l = LP(2600); return norm(mk(.95, t => { p += TAU * (620 * ex(t, .28) + 40) / SR; return l(((p / TAU % 1) * 2 - 1) * (.5 + .5 * Math.sin(TAU * 27 * t)) + N() * .45 * ex(t, .1)) * ex(t, .4); }), .7); }, growl: () => { let p = 0; const b = BP(520, 1.2); return norm(mk(.6, t => { p += TAU * (74 + 26 * Math.sin(t * 17)) / SR; return b(Math.tanh(4 * Math.sin(p + 3 * Math.sin(p * 2.01))) + N() * .3) * Math.sin(Math.min(1, t / .6) * Math.PI); }), .8); }, spin: () => { let p = 0; return norm(mk(1, t => { p += TAU * (60 + 300 * Math.min(1, t / .8)) / SR; return (Math.sin(p) + .5 * Math.sin(p * 3) + .2 * N()) * Math.min(1, t * 3); }), .5); }, hurt: () => { const l = LP(700); let p = 0; return norm(mk(.3, t => { p += TAU * (95 + 70 * ex(t, .03)) / SR; return Math.sin(p) * ex(t, .07) + l(N()) * ex(t, .05) * 1.3; }), .8); },
  pick: () => seq(.4, [[0, t => Math.sin(TAU * 659 * t) * ex(t, .07)], [.08, t => Math.sin(TAU * 988 * t) * ex(t, .11)]]), refill: () => seq(.6, [[0, click(900, .04, 3, .9)], [.1, click(1500, .03, 5, .9)], [.2, t => Math.sin(TAU * 523 * t) * .7 * ex(t, .1)], [.29, t => Math.sin(TAU * 784 * t) * .7 * ex(t, .14)]]), done: () => seq(1.6, [523, 659, 784, 1047].map((f, i) => [i * .11, t => (Math.sin(TAU * f * t) + .3 * Math.sin(TAU * f * 2 * t)) * ex(t, .34) * .6])), fail: () => seq(1.6, [392, 330, 262].map((f, i) => [i * .2, t => (Math.sin(TAU * f * t) + .4 * Math.sin(TAU * f * 1.5 * t)) * ex(t, .4) * .6])), ui: () => mk(.05, t => Math.sin(TAU * 1300 * t) * ex(t, .008) * .4), tick: () => mk(.04, t => Math.sin(TAU * 1900 * t) * ex(t, .006) * .3), beat: () => { let p = 0; return norm(mk(.5, t => { const h = u => u < 0 ? 0 : Math.sin(TAU * 52 * u) * ex(u, .05); return h(t) + .7 * h(t - .17); }), .8); },
  bell: () => { const P = [[1180, 1, .5], [1192, .8, .5], [2710, .8, .3], [3240, .5, .22], [4380, .5, .16], [5900, .3, .1]]; const L = []; const b = mk(2.6, () => 0), n = 23; for (let k = 0; k < n; k++) { const at = k * .066 * SR | 0; for (let i = 0; i + at < b.length && i < SR * .5; i++) { const t = i / SR; let s = N() * .3 * ex(t, .002); for (const [f, a, d] of P) s += a * Math.sin(TAU * f * t) * ex(t, d * .5); b[at + i] += s * Math.min(1, t * 900); } } return norm(b, .8); },
};
const LOOPS = {
  wind: () => { const l = LP(420), h = HP(90); return norm(mk(6, t => h(l(N(), 260 + 200 * Math.sin(TAU * t / 6) + 90 * Math.sin(TAU * t / 2))) * (.6 + .4 * Math.sin(TAU * t / 3 + 1))), .5); }, crick: () => norm(mk(4, t => { const g = (f, r, p) => Math.sin(TAU * f * t) * Math.max(0, Math.sin(TAU * r * t + p)) ** 3 * (Math.sin(TAU * t / 2 + p) > -.4 ? 1 : 0); return g(4350, 19, 0) + .7 * g(4820, 23, 2) + .4 * g(3900, 16, 4); }), .35), rain: () => { const h = HP(700), l = LP(7000), b = BP(1200, .8); let d = 0; return norm(mk(5, () => { if (Math.random() < .004) d = rnd(.4, 1.4); d *= .992; return l(h(N())) * .55 + b(N()) * (.35 + d); }), .5); }, hum: () => { let a = 0, b = 0; return norm(mk(1, t => { a = TAU * 184 * t; b = TAU * 191 * t; return Math.sin(a) + .6 * Math.sin(2 * a) + .5 * Math.sin(3 * a) + Math.sin(b) + .4 * Math.sin(3 * b); }), .4); }, servo: () => norm(mk(1, t => Math.sin(TAU * 96 * t) * .6 + .3 * Math.sin(TAU * 288 * t) + .2 * Math.sin(TAU * 530 * t)), .3),
};
export class Audio {
  constructor() { this.ok = false; this.vol = { master: .8, music: .5 }; this.L = {}; this.B = {}; this.loops = {}; this.mood = 'morning'; this.level = 0; this.mix = 0; }
  start() { if (this.ctx) { this.ctx.resume?.(); return; } const X = window.AudioContext || window.webkitAudioContext; if (!X) return; try { this.ctx = new X({ latencyHint: 'interactive', sampleRate: SR }); } catch { return; } const c = this.ctx, C = this.C = c.createDynamicsCompressor(); C.threshold.value = -14; C.ratio.value = 5; C.attack.value = .003; C.release.value = .16; this.out = c.createGain(); this.out.gain.value = this.vol.master; C.connect(this.out); this.out.connect(c.destination); this.sfx = c.createGain(); this.sfx.connect(C); this.mus = c.createGain(); this.mus.gain.value = this.vol.music * .55; this.mus.connect(C); this.amb = c.createGain(); this.amb.gain.value = .55; this.amb.connect(this.out);
    const ir = c.createBuffer(2, SR * 1.7 | 0, SR); for (let k = 0; k < 2; k++) { const d = ir.getChannelData(k), l = LP(3800); for (let i = 0; i < d.length; i++) { const t = i / SR; d[i] = l(N(), 700 + 4200 * ex(t, .35)) * ex(t, .34) * (t < .02 ? 0 : 1) * .6; } for (const [t, a] of [[.043, .5], [.071, .42], [.118, .36], [.19, .3], [.27, .22], [.41, .14]]) { const s = (t + k * .006) * SR | 0; for (let i = 0; i < 260; i++) d[s + i] += N() * a * ex(i / SR, .0018); } } this.rev = c.createConvolver(); this.rev.buffer = ir; const g = c.createGain(); g.gain.value = .55; this.rev.connect(g); g.connect(C); this.ok = true; }
  // generate everything a little at a time so loading never freezes
  async build(tick) { const K = Object.keys(MAKE), Q = Object.keys(LOOPS); let i = 0; for (const k of [...K, ...Q]) { this.B[k] = (MAKE[k] || LOOPS[k])(); if (++i % 9 === 0) await tick?.(i / (K.length + Q.length)); } }
  buf(n) { let b = this.L[n]; if (!b && this.B[n]) { const d = this.B[n]; b = this.L[n] = this.ctx.createBuffer(1, d.length, SR); b.copyToChannel(d, 0); } return b; }
  listen(cam, right) { this.lp = cam.position.clone(); this.lr = right.clone(); }
  // o: {v, r(ate), p(osition), rev, max}
  play(n, o = {}) { if (!this.ok || this.ctx.state !== 'running') return; const b = this.buf(n); if (!b) return; const c = this.ctx; let v = o.v ?? 1, pan = 0, cut = 0, D = 0; if (o.p && this.lp) { const dx = o.p.x - this.lp.x, dy = o.p.y - this.lp.y, dz = o.p.z - this.lp.z; D = Math.hypot(dx, dy, dz); if (D > (o.max || 160) * K) return; v *= 1 / (1 + (D / ((o.ref || 9) * K)) ** 1.35); pan = D > .6 * K ? (dx * this.lr.x + dy * this.lr.y + dz * this.lr.z) / D * Math.min(1, D / (3 * K)) * .85 : 0; cut = Math.max(700, 15000 * Math.exp(-D / (55 * K))); if (o.occ) cut = Math.min(cut, 1400); } if (v < .004) return; const s = c.createBufferSource(); s.buffer = b; s.playbackRate.value = (o.r || 1) * (o.j === 0 ? 1 : rnd(1 - (o.j || .035), 1 + (o.j || .035))); const g = c.createGain(); g.gain.value = v; let h = s; if (cut && cut < 14000) { const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = cut; h.connect(f); h = f; } h.connect(g); h = g; if (pan && c.createStereoPanner) { const q = c.createStereoPanner(); q.pan.value = pan; h.connect(q); h = q; } h.connect(this.sfx); if (o.rev) { const w = c.createGain(); w.gain.value = o.rev * (D ? 1 + D / (40 * K) : 1); h.connect(w); w.connect(this.rev); } s.start(c.currentTime + (o.at || 0)); return s; }
  loop(id, n, v, pan = 0, r = 1, dst = 'amb') { if (!this.ok) return; let q = this.loops[id]; if (!q) { if (v < .002) return; const b = this.buf(n); if (!b) return; const c = this.ctx, s = c.createBufferSource(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : null; s.buffer = b; s.loop = true; g.gain.value = 0; s.connect(g); p ? (g.connect(p), p.connect(this[dst])) : g.connect(this[dst]); s.start(0, Math.random() * b.duration * .9); q = this.loops[id] = { s, g, p }; } const t = this.ctx.currentTime; q.g.gain.setTargetAtTime(v, t, .12); q.p?.pan.setTargetAtTime(pan, t, .1); q.s.playbackRate.setTargetAtTime(r, t, .1); if (v < .002) { q.t = (q.t || 0) + 1; if (q.t > 90) { q.s.stop(); delete this.loops[id]; } } else q.t = 0; }
  bird() { const c = this.ctx, t0 = c.currentTime + .05, kind = Math.random(), o = c.createOscillator(), g = c.createGain(), p = c.createStereoPanner ? c.createStereoPanner() : c.createGain(); if (p.pan) p.pan.value = rnd(-.9, .9); o.connect(g); g.connect(p); p.connect(this.amb); const w = c.createGain(); w.gain.value = .5; p.connect(w); w.connect(this.rev); g.gain.value = 0; const v = rnd(.012, .05); let t = t0;
    if (kind < .16) { const n = 4 + Math.random() * 3 | 0; for (let i = 0; i < n; i++) { const f = 820 + i * 55; o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 1.5, t + .32); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v * (1 + i * .3), t + .1); g.gain.linearRampToValueAtTime(0, t + .42); t += .78; } } // koel
    else { const n = 2 + Math.random() * 6 | 0, f = rnd(2400, 5200), d = rnd(.05, .13); for (let i = 0; i < n; i++) { const q = f * rnd(.9, 1.12); o.frequency.setValueAtTime(q, t); o.frequency.exponentialRampToValueAtTime(q * rnd(.7, 1.35), t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + d * .3); g.gain.linearRampToValueAtTime(0, t + d); t += d * rnd(1.2, 2.2); } } o.start(t0); o.stop(t + .1); }
  thunder() { const c = this.ctx; const v = rnd(.38, .72); this.play('boom', { v, r: rnd(.27, .39), rev: 1.7, at: rnd(.7, 2.2), j: 0 }); }
  stopLoops() {
    for (const { s, g } of Object.values(this.loops)) {
      g.gain.setTargetAtTime(0, this.ctx.currentTime, .04);
      s.stop(this.ctx.currentTime + .3);
    }
    this.loops = {};
  }
  // Both 48-bar stems start on the same sample. Change only their gains, so
  // a new contact, a pause or the next wave never resets the riff.
  async loadScore() {
    if (this.loadingScore || !this.mix || !this.vol.master || !this.vol.music) return;
    this.loadingScore = true;
    const c = this.ctx;
    try {
      const tracks = await Promise.all(['signal', 'breach'].map(async name => {
        const r = await fetch(assetURL(`music/${name}.mp3`));
        if (!r.ok) throw new Error(`${name}: HTTP ${r.status}`);
        return c.decodeAudioData(await r.arrayBuffer());
      }));
      const sources = tracks.map(buffer => {
        const s = c.createBufferSource(), g = c.createGain();
        s.buffer = buffer; s.loop = true; g.gain.value = 0;
        s.connect(g); g.connect(this.mus);
        return { s, g };
      });
      this.score = sources;
      this.mixScore(); // The player may have changed modes during decoding.
      const at = c.currentTime + .05;
      for (const { s } of sources) s.start(at);
    } catch (err) {
      console.warn('Relay Six unavailable', err);
    } finally { this.loadingScore = false; }
  }
  music(level) {
    if (!this.ok || this.mix === level) return;
    const fromMenu = this.mix === 'menu';
    this.mix = level;
    if (this.score) this.mixScore(fromMenu);
    else this.loadScore();
  }
  mixScore(fromMenu = false) {
    const level = this.mix, menu = level === 'menu', t = this.ctx.currentTime;
    const signal = menu ? .8 : level ? .36 : 0;
    const breach = menu ? .45 : level >= 2 ? .30 : level > 1.5 ? .18 : 0;
    // Quick attack, longer release if a robot briefly loses sight of you.
    const fade = !level || fromMenu ? .065 : .12;
    this.score[0].g.gain.setTargetAtTime(signal, t, fade);
    this.score[1].g.gain.setTargetAtTime(breach, t, level && !breach && !fromMenu ? .75 : fade);
  }
  update(dt, { roof, breeze = .68, dead = false } = {}) {
    if (!this.ok || this.ctx.state !== 'running') return;
    const m = this.mood, storm = m === 'monsoon';
    this.loop('wind', 'wind', storm ? .82 : (.09 + .25 * breeze) * (roof ? .32 : 1));
    this.loop('crick', 'crick', m === 'evening' ? .10 : 0);
    this.loop('rain', 'rain', storm ? (roof ? .38 : .72) : 0, 0, roof ? .8 : 1);
    if (!storm && Math.random() < dt * (m === 'morning' ? .55 : .25)) this.bird();
    this.music(dead ? 0 : this.level);
  }
  set(k, v) { this.vol[k] = v; if (!this.ok) return; if (k === 'master') this.out.gain.setTargetAtTime(v, this.ctx.currentTime, .03); else this.mus.gain.setTargetAtTime(v * .55, this.ctx.currentTime, .03); if (!this.score) this.loadScore(); }
  hush(on) { if (this.ok) { on ? this.ctx.suspend() : this.ctx.resume(); } }
}
export const SOUND = { MAKE, LOOPS, SR };
