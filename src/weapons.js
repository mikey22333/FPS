// Weapon rules and the first-person view model (own scene, own field of view, lit by the same sun and sky)
import * as THREE from 'three';
import * as GN from './guns.js';
import { loadVandalVisual, loadSniperVisual, loadPistolVisual, loadShotgunVisual, loadArinArms } from './vandal-visual.js';
import { partMaterial } from './geo.js';
import { SCALE, K } from './scale.js';
import { ARMS as BALANCE, ORDER, damageAt, shotRange } from '../shared/arms.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), D = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), lerp = (a, b, t) => a + (b - a) * t, ss = (a, b, t) => { t = clamp((t - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); }, bump = (a, b, c, t) => ss(a, b, t) * (1 - ss(b, c, t)), rnd = (a = 1) => (Math.random() - .5) * 2 * a;
// Gameplay balance (damage, rpm, mags, spread, falloff) lives in shared/arms.js so the
// multiplayer server validates shots against the exact same numbers; this table only adds
// the client-only halves: view-model geometry, sounds, recoil, zoom and ADS timing.
// Recoil in degrees: peak upward kick, maximum lateral kick and lasting climb per shot.
export const ARMS = {
  carbine: { ...BALANCE.carbine, make: GN.carbine, rec: { up: .55, side: .18, climb: .15 }, kz: .020, zoom: .72, at: .17, snd: ['carbine', 'carbine2'], v: .52, flash: 1, hp: [.088, -.122, -.30], case: 1 },
  shotgun: { ...BALANCE.shotgun, make: GN.shotgun, rec: { up: 2.5, side: .52, climb: .68 }, kz: .062, zoom: .82, at: .20, snd: ['shotgun'], v: .8, flash: 1.7, hp: [.090, -.118, -.33], az: -.17 },
  sniper: { ...BALANCE.sniper, make: GN.sniper, rec: { up: 3.05, side: .44, climb: .52 }, kz: .075, zoom: .20, at: .26, snd: ['sniper'], v: .85, flash: 1.6, hp: [.070, -.108, -.44] },
  pistol: { ...BALANCE.pistol, make: GN.pistol, rec: { up: .95, side: .23, climb: .18 }, kz: .030, zoom: .80, at: .13, snd: ['pistol'], v: .5, flash: .75, hp: [.056, -.064, -.47], az: -.46, hs: .86, case: 1 },
};
export { ORDER };
export class Arsenal {
  constructor(G) {
    this.G = G; const S = this.S = new THREE.Scene(); this.C = new THREE.PerspectiveCamera(54, 1, .008, 6); this.M = partMaterial({ rim: .22 }); this.sun = new THREE.DirectionalLight(); this.hemi = new THREE.HemisphereLight(); this.fl = new THREE.PointLight('#ffb560', 0, 3, 1.6); S.add(this.sun, this.sun.target, this.hemi, this.C); this.rig = new THREE.Group(); S.add(this.rig); this.root = new THREE.Group(); this.rig.add(this.root); this.rig.add(this.fl); this.sv = 1;
    this.m = {}; const HR = {}, HL = {}; for (const k of ORDER) { const g = ARMS[k].make(), o = new THREE.Group(); o.add(new THREE.Mesh(g.body, this.M)); const mv = {}; for (const n in g.move) { const [q, p] = g.move[n], m = mv[n] = new THREE.Mesh(q, this.M); m.position.set(...p); m.userData.p = V(...p); o.add(m); } const r = new THREE.Mesh(HR[0] ||= GN.hand(1, 'grip'), this.M), l = new THREE.Mesh(HL[g.Lk] ||= GN.hand(-1, g.Lk), this.M); r.position.set(...g.R); l.position.set(...g.L); o.add(r, l); if (g.glass) { const [w, h, z, y] = g.glass, q = new THREE.Mesh(new THREE.CircleGeometry(Math.min(w, h) / 2, 24), new THREE.MeshBasicMaterial({ color: '#8fd0e8', transparent: true, opacity: .07, depthWrite: false })); q.position.set(0, y, z); o.add(q); } o.visible = false; this.root.add(o); this.m[k] = { o, mv, r, l, g, R: V(...g.R), L: V(...g.L) }; }
    const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.translate(64, 64); const q = x.createRadialGradient(0, 0, 0, 0, 0, 60); q.addColorStop(0, 'rgba(255,250,225,1)'); q.addColorStop(.22, 'rgba(255,214,130,.95)'); q.addColorStop(.6, 'rgba(255,130,40,.28)'); q.addColorStop(1, 'rgba(255,90,20,0)'); x.fillStyle = q; x.beginPath(); for (let i = 0; i < 18; i++) { const r = i % 2 ? 16 : 40 + Math.random() * 22, a = i / 18 * 6.283; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.fill(); x.beginPath(); x.arc(0, 0, 26, 0, 7); x.fill(); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; this.mf = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: t, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false })); this.mf.visible = false; this.root.add(this.mf);
    // thrown frag grenades
    const gg = GN.grenade(); this.gm = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(gg, this.M); m.visible = false; m.scale.setScalar(K); G.S.add(m); return m; }); this.gn = []; this.hg = new THREE.Mesh(gg, this.M); this.hg.visible = false; this.hg.scale.setScalar(.82); this.hgo = V(.008, .031, -.020); this.rig.add(this.hg); this.gl = new THREE.Mesh(GN.hand(-1, 'cup'), this.M); this.gl.visible = false; this.rig.add(this.gl);
    // with the first-person aim body (character.js) the imported guns and arms are loaded
    // straight onto the body's mounts, so the separate view-model scene stays procedural only
    if (!G.fpBody) {
      loadVandalVisual(this.m.carbine);
      loadShotgunVisual(this.m.shotgun);
      loadSniperVisual(this.m.sniper);
      loadPistolVisual(this.m.pistol);
      loadArinArms(this);
    }
    this.reset();
  }
  reset(o = {}) { this.am = {}; for (const k of ORDER) this.am[k] = { m: ARMS[k].mag, r: ARMS[k].res }; this.nades = 3; this.own = new Set(o.own || ORDER); this.cur = null; this.last = 'pistol'; this.st = 'idle'; this.t = 0; this.cd = 0; this.a = 0; this.heat = 0; this.kz = 0; this.kr = 0; this.sw = V(); this.swv = V(); this.bobk = 0; this.sprintk = 0; this.gn.length = 0; this.gm.forEach(m => m.visible = false); this.gl.visible = false; this.hg.visible = false; this.shots = 0; this.hits = 0; this.heads = 0; this.tN = 0; this.tM = 0; for (const k in this.m) this.m[k].o.visible = false; this.off = false; const first = o.first && this.own.has(o.first) ? o.first : this.own.has('carbine') ? 'carbine' : [...this.own][0] || 'carbine'; this.pick(first, true); }
  env(sky, scene) { this.S.environment = scene.environment; this.S.environmentIntensity = scene.environmentIntensity; this.sun.color.copy(sky.sun.color); this.si = sky.sun.intensity; this.hemi.color.copy(sky.hemi.color); this.hemi.groundColor.copy(sky.hemi.groundColor); this.hemi.intensity = sky.hemi.intensity; this.sd = sky.dir; }
  useArms(src) { if (!this.G.fpBody) loadArinArms(this, src); }
  get w() { return ARMS[this.cur]; }
  pick(k, now) { if (!this.own.has(k) || k === this.cur && this.st !== 'lower') return; const prev = this.cur; if (now || !this.cur) { if (this.cur) this.m[this.cur].o.visible = false; if (this.cur) this.last = this.cur; this.cur = k; this.heat = this.kr = this.kz = 0; this.m[k].o.visible = true; this.st = 'raise'; this.t = 0; this.want = null; this.rest(); } else { this.want = k; if (this.st !== 'lower') { this.st = 'lower'; this.t = 0; this.G.snd('swap', { v: .35 }); } } this.G.hud?.weapon(this); if (this.cur !== prev) this.G.mp?.onWeapon?.(ORDER.indexOf(this.cur)); }
  rest() { const m = this.m[this.cur], hs = this.w.hs || 1; for (const n in m.mv) { m.mv[n].position.copy(m.mv[n].userData.p); m.mv[n].rotation.set(0, 0, 0); m.mv[n].visible = n !== 'shell'; } m.l.position.copy(m.L); m.r.position.copy(m.R); m.l.rotation.set(0, 0, 0); m.r.rotation.set(0, 0, 0); m.l.scale.setScalar(hs); m.r.scale.setScalar(hs); m.l.visible = true; }
  reload() { const w = this.w, a = this.am[this.cur]; if (this.st !== 'idle' && this.st !== 'fire' || a.m >= w.mag || a.r <= 0 || this.tN > 0) return; this.st = 'reload'; this.t = 0; this.ev = 0; this.rp = [0, 0, 0, 0, 0, 0]; this.G.hud?.weapon(this); this.G.mp?.onReload?.(ORDER.indexOf(this.cur)); }
  give(f = 1) { let any = false; for (const k of this.own) { const w = ARMS[k]; if (!w) continue; const a = this.am[k], n = Math.min(w.max, a.r + Math.ceil(w.mag * f * (k === 'sniper' ? 1.6 : k === 'shotgun' ? 1.7 : 2))); if (n > a.r) any = true; a.r = n; } this.G.hud?.weapon(this); return any; }
  // Multiplayer pickup: add a gun to the inventory (full magazine + reserve) and equip it if new.
  acquire(k) { const w = ARMS[k]; if (!w) return false; const fresh = !this.own.has(k); this.own.add(k); this.am[k] = { m: w.mag, r: w.res }; if (fresh) this.pick(k); else this.G.hud?.weapon(this); return fresh; }
  spread() { const w = this.w, p = this.G.pl, mv = Math.min(1, p.sp / (5 * K)); return lerp(w.hip * (1 + mv * .9 + (p.on ? 0 : 1.2) - (p.crouch ? .3 : 0)), w.ads * (1 + mv * .6 + (p.on ? 0 : 5)) + (w.scope ? (p.on ? mv * .35 : 3) : 0), this.a) + this.heat * lerp(1, .45, this.a); }
  dir(o, sp) { const c = this.G.C, f = V(0, 0, -1).applyQuaternion(c.quaternion), r = V(1, 0, 0).applyQuaternion(c.quaternion), u = V(0, 1, 0).applyQuaternion(c.quaternion), a = Math.random() * 6.283, q = Math.sqrt(Math.random()) * Math.tan(sp * D); return o.copy(f).addScaledVector(r, Math.cos(a) * q).addScaledVector(u, Math.sin(a) * q).normalize(); }
  fire() {
    const G = this.G, w = this.w, a = this.am[this.cur], p = G.pl, c = G.C; if (a.m <= 0) { G.snd('dry', { v: .5 }); this.cd = .25; if (a.r > 0) this.reload(); return; } a.m--; this.shots++; this.cd = 60 / w.rpm; this.st = 'fire'; this.t = 0; this.ev = 0; const sp = this.spread(), o = c.position.clone(), d = V(), f = V(0, 0, -1).applyQuaternion(c.quaternion), r = V(1, 0, 0).applyQuaternion(c.quaternion), u = V(0, 1, 0).applyQuaternion(c.quaternion), mz = o.clone().addScaledVector(f, K).addScaledVector(r, .15 * (1 - this.a) * K).addScaledVector(u, (-.13 * (1 - this.a) - .035 * this.a) * K); let any = 0, crit = 0, dead = 0; const tally = new Map();
    G.mp?.onFire?.(o, f, this.a, this.heat);
    const range = shotRange(w);
    for (let i = 0; i < (w.pel || 1); i++) {
      this.dir(d, !i && w.pel ? sp * .3 : sp);
      const skip = new Set(), h = G.solid.ray(o, d, range), lim = h ? Math.min(range, h.t) : range;
      let left = w.pen || 1, end = null;
      while (left-- > 0) {
        const e = G.army.hitscan(o, d, lim, skip);
        if (!e || e.t >= lim) break;
        skip.add(e.e);
        const at = o.clone().addScaledVector(d, e.t);
        const q = tally.get(e.e) || { dmg: 0, crit: false, at, part: e.name };
        q.dmg += damageAt(w, e.t) * e.f;
        q.crit ||= e.f > 1.5;
        tally.set(e.e, q); any++;
        if (i < 5) G.fx.sparks(at, d.clone().negate(), e.f > 1.5 ? 10 : 6, e.name === 'core' ? [.5, .85, 1] : undefined);
        if (!left) end = at;
      }
      if (!end) {
        end = o.clone().addScaledVector(d, lim);
        if (h && h.t < range) {
          G.fx.impact(end, h.n, h.code, G.soil(end));
          if (i < 2) {
            const c = h.code;
            G.snd(c === 1 ? 'imetal' : c === 5 ? 'iglass' : c === 7 || c === 4 ? 'iearth' : 'iplaster', { v: .8, p: end, max: 70 });
            if (c === 7 && i === 0) G.fx.grass(end, h.n, 5);
          }
        }
      }
      if (!w.pel || i % 3 === 0) G.fx.tracer(mz, end, [1, .84, .55], (w.scope ? .035 : .018) * K, (w.scope ? 16 : 8) * K, (w.scope ? 520 : 330) * K);
    }
    for (const [e, q] of tally) { this.hits++; if (q.crit) { crit = 1; this.heads++; } if (G.army.damage(e, q.dmg, { d, at: q.at, crit: q.crit, part: q.part, w: this.cur, push: (w.pel ? 5 : w.scope ? 6 : 2.2) * K })) dead = 1; } if (any) { G.hud.hit(dead ? 2 : crit ? 1 : 0); G.snd(dead ? 'kill' : crit ? 'crit' : 'hit', { v: dead ? .5 : .42, j: 0 }); }
    // feel: sound, flash, recoil, casing
    G.snd(w.snd[this.shots % w.snd.length], { v: w.v, rev: w.scope || w.pel ? .55 : .3 });
    // Resolve this shot before adding kick. Rapid follow-ups see both climb and residual sway.
    const scale = D * lerp(1, .72, this.a) * (p.crouch ? .8 : 1), burst = ss(.12, .68, this.heat);
    const up = w.rec.up * (1 + .3 * burst);
    p.kick(up * scale, rnd(w.rec.side) * scale * (1 + .75 * burst), w.rec.climb * scale * (1 + burst));
    this.kz = Math.min(.12, this.kz + w.kz); this.kr += up * D * 2.2;
    this.heat = Math.min(2.4, this.heat + w.bloom);
    p.shake = Math.min(1, p.shake + (w.pel || w.scope ? .28 : .07));
    const F = this.m[this.cur].g.muzzle;
    this.mf.position.set(F[0], F[1], F[2] - .035); this.mf.rotation.z = rnd(3);
    this.mf.scale.setScalar(.17 * w.flash * (.8 + Math.random() * .5)); this.mf.visible = true; this.mt = .038;
    this.fl.position.copy(this.root.position).add(V(F[0], F[1] + .03, F[2])); this.fl.intensity = 1.1 * w.flash;
    G.fx.flash(mz, 30 * w.flash, .07);
    // In first person the view-model sprite already draws the flash.
    if (!G.fpBody) G.fx.muzzle(mz, f, w.flash, true);
    G.fx.add(mz.clone().addScaledVector(f, .5 * K), f.clone().multiplyScalar(1.4 * K).add(V(rnd(.2 * K), .4 * K, rnd(.2 * K))), { l: .6, s0: .06 * K, s1: .36 * w.flash * K, k: 'smoke', c: [.85, .85, .85], a: .10, d: 2 });
    if (w.case) this.eject();
    G.rumble?.(w.pel || w.scope ? .7 : .25);
    G.hud.weapon(this);
    G.army.noise?.(p.p);
  }
  eject(red) { const G = this.G, c = G.C, r = V(1, 0, 0).applyQuaternion(c.quaternion), u = V(0, 1, 0).applyQuaternion(c.quaternion), f = V(0, 0, -1).applyQuaternion(c.quaternion), q = c.position.clone().addScaledVector(f, .42 * K).addScaledVector(r, (.10 * (1 - this.a) + .03) * K).addScaledVector(u, -.10 * K); G.fx.casing(q, r.multiplyScalar((1.7 + Math.random()) * K).addScaledVector(u, (1.3 + Math.random() * .7) * K).addScaledVector(f, rnd(.4) * K).add(G.pl.v), red); }
  throwN() { if (this.tN > 0 || this.st === 'lower' || this.st === 'raise') return; if (this.nades <= 0) { this.G.snd('dry', { v: .4 }); return; } if (this.st === 'reload') { this.st = 'idle'; this.rest(); } this.tN = .001; this.G.snd('pin', { v: .5 }); this.thrown = false; }
  melee() { if (this.tM > 0 || this.tN > 0 || this.st === 'lower' || this.st === 'raise') return; if (this.st === 'reload') { this.st = 'idle'; this.rest(); } this.tM = .001; this.mh = false; this.G.snd('swing', { v: .6 }); }
  // i: {fire, press, ads, reload, slot, wheel, last, nade, melee, dx, dy, noads}
  update(dt, i) {
    const G = this.G, p = G.pl, w = this.w, m = this.m[this.cur], am = this.am[this.cur]; this.t += dt; this.cd -= dt;
    // Exact cooling for d(heat)/dt = -2*heat - .6. A short pause restores first-shot accuracy.
    if (this.heat > 0) this.heat = Math.max(0, (this.heat + .3) * Math.exp(-2 * dt) - .3);
    const busy = this.tN > 0 || this.tM > 0;
    if (i.slot !== undefined && ORDER[i.slot] && this.own.has(ORDER[i.slot]) && ORDER[i.slot] !== this.cur) this.pick(ORDER[i.slot]); if (i.wheel) { const L = ORDER.filter(k => this.own.has(k)); this.pick(L[(L.indexOf(this.want || this.cur) + i.wheel + L.length) % L.length]); } if (i.last) this.pick(this.last); if (i.reload) this.reload(); if (i.nade) this.throwN(); if (i.melee) this.melee();
    const sprint = p.sprint && !i.fire && this.st !== 'reload', canAds = i.ads && this.st !== 'lower' && this.st !== 'raise' && !(this.st === 'reload' && !w.shell) && !busy && !(w.scope && this.st === 'fire' && this.t > .16 && this.t < 1.0); this.a = clamp(this.a + (canAds ? 1 : -1) * dt / w.at, 0, 1); const A = this.a * this.a * (3 - 2 * this.a);
    if (this.st === 'raise' && this.t > .34) { this.st = 'idle'; this.t = 0; } if (this.st === 'lower' && this.t > .20) { this.pick(this.want, true); return this.update(0, {}); }
    if (this.st === 'fire') { const T = w.scope ? 1.18 : w.pel ? .74 : .10; if (w.pel && this.t > .20 && !this.ev) { this.ev = 1; G.snd('pump', { v: .55 }); } if (w.pel && this.t > .34 && this.ev === 1) { this.ev = 2; this.eject(true); } if (w.scope && this.t > .34 && !this.ev) { this.ev = 1; G.snd('bolt', { v: .6 }); } if (w.scope && this.t > .55 && this.ev === 1) { this.ev = 2; this.eject(); } if (this.t > T) { this.st = 'idle'; this.t = 0; this.rest(); } }
    if (this.st === 'reload') this.doReload(dt, w, am, i);
    const can = (this.st === 'idle' || (this.st === 'fire' && this.cd <= 0)) && !busy && this.cd <= 0 && !p.dead; if (can && (this.spk || 0) < .4 && (w.auto ? i.fire : i.press || this.buf > 0)) { this.buf = 0; this.fire(); } if (i.press && !w.auto) this.buf = .14; else this.buf = Math.max(0, (this.buf || 0) - dt); if (can && am.m === 0 && am.r > 0 && this.st === 'idle' && this.t > .15) this.reload();
    // ---- pose
    this.spk = (this.spk || 0) + ((sprint && p.sp > 5.5 * K ? 1 : 0) - (this.spk || 0)) * (1 - Math.exp(-dt * 11)); const sk = this.spk; this.kz += (0 - this.kz) * (1 - Math.exp(-dt * 13)); this.kr += (0 - this.kr) * (1 - Math.exp(-dt * 12)); const sw = this.sw; sw.x += (clamp(-(i.dx || 0) * .0011, -.030, .030) - sw.x) * (1 - Math.exp(-dt * 11)); sw.y += (clamp((i.dy || 0) * .0011, -.026, .026) - sw.y) * (1 - Math.exp(-dt * 11)); const b = Math.min(1, p.sp / (4.7 * K)) * (p.on ? 1 : .15), a = p.ph * Math.PI, bk = lerp(1, .10, A), t = G.time, h = w.hp, s = m.g.sight, az = w.az ?? -(m.g.eye + s[2]), dip = p.dip * SCALE;
    let x = lerp(h[0], -s[0], A) + sw.x * lerp(1, .35, A) + Math.cos(a) * .0085 * b * bk + Math.sin(t * 1.1) * .0011 * bk, y = lerp(h[1], -s[1], A) + sw.y * lerp(1, .35, A) - Math.abs(Math.sin(a)) * .010 * b * bk + Math.sin(t * 1.7) * .0014 * bk - clamp(p.v.y * SCALE, -6, 6) * .0022 * (p.on ? 0 : 1) * bk + dip * .10, z = lerp(h[2], az, A) + this.kz * lerp(1, .55, A), rx = this.kr * lerp(1, .3, A) - dip * .25 + sw.y * 1.3 * bk, ry = sw.x * 1.6 * bk, rz = sw.x * 1.8 * bk + Math.cos(a) * .010 * b * bk + (p.slide > 0 ? .20 * (1 - A) : 0);
    x += sk * -.035; y += sk * -.030; z += sk * .035; rx += sk * -.10 + sk * Math.sin(a * 2) * .025; ry += sk * .72; rz += sk * .16; x += sk * Math.cos(a) * .020; y -= sk * Math.abs(Math.sin(a)) * .014;
    if (this.st === 'raise') { const q = 1 - ss(0, .32, this.t); y -= q * .20; rx -= q * .75; rz += q * .25; } if (this.st === 'lower') { const q = ss(0, .20, this.t); y -= q * .20; rx -= q * .7; }
    if (this.st === 'fire') { this.cycle(w, m); if (w.scope) { const q = bump(.38, .52, .92, this.t); x += q * .045; y += q * .030; rx += q * .12; ry += q * .10; rz += q * .40; } }
    if (this.st === 'reload') { const q = this.rp; x += q[0]; y += q[1]; z += q[2]; rx += q[3]; ry += q[4]; rz += q[5]; }
    if (this.tN > 0) { this.tN += dt; const q = this.tN, dn = bump(0, .16, .72, q); y -= dn * .09; rx -= dn * .25; rz -= dn * .3; x += dn * .05; m.l.visible = false; this.gl.visible = true; const u = ss(.05, .30, q), v = ss(.30, .44, q), e = ss(.48, .72, q); this.gl.position.set(lerp(-.34, -.15, u) + v * .10, lerp(-.36, -.02, u) + v * .05 - e * .42, lerp(-.25, -.26, u) - v * .30 + e * .1); this.gl.rotation.set(lerp(.8, .75, u) - v * 1.5, .3, .5); this.hg.visible = !this.thrown && this.root.visible; this.hg.position.copy(this.hgo).applyQuaternion(this.gl.quaternion).add(this.gl.position); if (q > .37 && !this.thrown) { this.thrown = true; this.launch(); } if (q > .74) { this.tN = 0; this.gl.visible = false; m.l.visible = true; this.hg.visible = false; } }
    if (this.tM > 0) { this.tM += dt; const q = this.tM, k = bump(0, .13, .42, q); x -= k * .12; y += k * .05; z -= k * .17; ry += k * .95; rz += k * .7; rx += k * .15; if (q > .12 && !this.mh) { this.mh = true; this.strike(); } if (q > .48) this.tM = 0; }
    this.root.position.set(x, y, z); this.root.rotation.set(rx, ry, rz, 'YXZ'); this.root.visible = !(w.scope && A > .93) && !this.off && !p.dead; if (this.mt > 0) { this.mt -= dt; if (this.mt <= 0) this.mf.visible = false; } this.fl.intensity *= Math.exp(-dt * 34); if (this.fl.intensity < .01) this.fl.intensity = 0; this.stepN(dt);
  }
  // pump and bolt after a shot
  cycle(w, m) { const t = this.t; if (w.pel) { const q = bump(.20, .34, .56, t); m.mv.pump.position.z = m.mv.pump.userData.p.z + q * .095; m.l.position.z = m.L.z + q * .095; this.kr = Math.max(this.kr, q * .05); } else if (w.scope) { const u = bump(.24, .36, 1.05, t), q = bump(.40, .56, .86, t), b = m.mv.bolt; b.position.z = q * .085; b.rotation.z = u * .9; const h = bump(.16, .32, 1.12, t); m.r.position.set(m.R.x + h * .052, m.R.y + h * .070, m.R.z + h * .050 + q * .085); m.r.rotation.z = -h * .5; this.root.rotation.z = 0; } else if (m.mv.slide) m.mv.slide.position.z = bump(0, .025, .085, t) * .030; }
  doReload(dt, w, am, i) {
    const G = this.G, m = this.m[this.cur], T = w.rl, t = this.t, P = this.rp = [0, 0, 0, 0, 0, 0], mp = !!G.mp?.playing, done = () => { if (!mp) { const n = Math.min(w.mag - am.m, am.r); am.m += n; am.r -= n; } G.hud.weapon(this); };
    if (w.shell) { // tube magazine: one shell at a time, can be interrupted by firing
      const k = ss(0, .22, this.rt = (this.rt || 0) + dt), u = (t / T) % 1, sh = m.mv.shell; P[0] = -.02 * k; P[1] = .035 * k; P[3] = .20 * k; P[5] = -.55 * k; P[4] = .12 * k; sh.visible = u > .1 && u < .62; const q = ss(.1, .55, u); sh.position.set(lerp(-.05, 0, q), lerp(-.16, -.016, q), lerp(.10, -.02, q)); sh.rotation.set(0, 0, 0); m.l.position.set(lerp(m.L.x - .04, -.02, bump(.0, .5, 1, u)), lerp(-.18, -.055, bump(0, .55, 1, u)), lerp(.10, -.0, bump(0, .55, 1, u))); if (u > .52 && this.ev !== Math.floor(t / T) + 1) { this.ev = Math.floor(t / T) + 1; if (!mp) { am.m++; am.r--; } G.snd('shell', { v: .6 }); G.hud.weapon(this); } if ((u > .8 && (am.m >= w.mag || am.r <= 0)) || (i.press && am.m > 0)) { this.st = 'idle'; this.t = 0; this.rt = 0; this.rest(); if (!i.press) G.snd('pump', { v: .4 }); G.hud.weapon(this); if (i.press) this.buf = .2; } return;
    }
    const u = t / T, k = bump(0, .16, 1, u) > 0 ? ss(0, .14, u) * (1 - ss(.86, 1, u)) : 0; P[0] = -.022 * k; P[1] = .028 * k; P[2] = .02 * k; P[3] = .16 * k + bump(.60, .66, .76, u) * .05; P[4] = .10 * k; P[5] = (this.cur === 'pistol' ? -.28 : -.42) * k; const mg = m.mv.mag, out = ss(.18, .32, u), inn = ss(.42, .62, u), L = m.l; if (mg) { const pm = mg.userData.p; mg.visible = u < .32 || u > .42; if (u < .38) mg.position.set(pm.x, pm.y - out * .26, pm.z + out * .04); else mg.position.set(pm.x - (1 - inn) * .05, pm.y - (1 - inn) * .22, pm.z + (1 - inn) * .05); mg.rotation.x = (u < .38 ? out : 1 - inn) * .25; const g = this.cur === 'pistol' ? [-.012, -.13, .07] : [-.02, -.13, -.075], r = ss(.04, .16, u), bk = ss(.66, .74, u); L.position.set(lerp(m.L.x, g[0], r * (1 - bk)), lerp(m.L.y, g[1] - (u < .38 ? out * .24 : (1 - inn) * .22), r * (1 - bk)), lerp(m.L.z, g[2] + (u < .38 ? out * .04 : (1 - inn) * .05), r * (1 - bk))); }
    if (m.mv.slide) m.mv.slide.position.z = u < .70 ? (am.m ? 0 : .030) : (1 - ss(.70, .76, u)) * (am.m ? 0 : .030); if (this.cur === 'carbine') { const c = bump(.70, .79, .87, u); m.mv.bolt.position.z = c * .055; const h = bump(.66, .74, .92, u); L.position.lerp(V(-.035, .035, .13 + c * .055), h); } if (w.scope) { const b = m.mv.bolt, q = bump(.10, .20, .88, u); b.position.z = q * .085; b.rotation.z = bump(.05, .12, .93, u) * .9; const h = ss(.18, .32, u) * (1 - ss(.68, .80, u)); L.position.set(lerp(m.L.x, -.02, h), lerp(m.L.y, -.12 - bump(.30, .42, .60, u) * .12, h), lerp(m.L.z, -.06, h)); }
    if (this.ev === 0 && u > .20) { this.ev = 1; G.snd('magout', { v: .6 }); } if (this.ev === 1 && u > .59) { this.ev = 2; G.snd('magin', { v: .65 }); done(); } if (this.ev === 2 && u > .74) { this.ev = 3; if (this.cur !== 'pistol') G.snd('bolt', { v: .5 }); } if (u >= 1) { this.st = 'idle'; this.t = 0; this.rest(); G.hud.weapon(this); }
  }
  strike() { const G = this.G, o = G.C.position, f = V(0, 0, -1).applyQuaternion(G.C.quaternion); let b = null, bd = 2.7 * K; for (const e of G.army.list) { const q = V(e.p.x, e.p.y + (e.k === 'drone' ? 0 : e.k === 'hound' ? .6 * K : 1.2 * K), e.p.z).sub(o), d = q.length(); if (d < bd && q.dot(f) / d > .55) { b = e; bd = d; } } if (b) { const at = o.clone().addScaledVector(f, Math.min(1.1 * K, bd)); G.fx.sparks(at, f.clone().negate(), 12); G.snd('imetal', { v: .8 }); G.snd('thud', { v: .8 }); const k = G.army.damage(b, 85, { d: f, at, crit: false, part: 'body', w: 'melee', push: 7 * K }); G.hud.hit(k ? 2 : 0); G.pl.shake = Math.min(1, G.pl.shake + .25); } else { const h = G.solid.ray(o, f, 1.7 * K); if (h) { G.snd(h.code === 1 ? 'imetal' : 'thud', { v: .5 }); G.pl.shake += .12; } } }
  launch() {
    const G = this.G, c = G.C, f = V(0, 0, -1).applyQuaternion(c.quaternion), r = V(1, 0, 0).applyQuaternion(c.quaternion);
    this.nades--;
    const g = { p: c.position.clone().addScaledVector(f, .35 * K).addScaledVector(r, -.12 * K), v: f.multiplyScalar(16.5 * K).add(V(0, 3.4 * K, 0)).addScaledVector(G.pl.v, .7), t: 0, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(rnd(2), rnd(2), rnd(2))), w: V(rnd(8), rnd(5), rnd(8)), rest: false };
    const h = G.solid.ray(c.position, g.p.clone().sub(c.position).normalize(), .45 * K); if (h) g.p.copy(c.position);
    this.gn.push(g); G.snd('swing', { v: .5 }); G.snd('bounce', { v: .16, r: 1.7 }); G.hud.weapon(this);
  }
  // timed frag grenades: bounce and roll for 3 s after release, then burst with blast, shrapnel, smoke and dust
  stepN(dt) {
    const G = this.G; this.gm.forEach((m, i) => m.visible = i < this.gn.length);
    const ax = V(), tq = new THREE.Quaternion(), FUSE = 3.0;
    for (let i = this.gn.length - 1; i >= 0; i--) {
      const g = this.gn[i]; g.t += dt; let blow = g.t > FUSE;
      if (!g.rest) {
        g.v.y -= 15 * K * dt; const sp = g.v.length(), L = sp * dt;
        if (L > 1e-5) {
          const d = g.v.clone().divideScalar(sp), e = G.army.hitscan(g.p, d, L + .10 * K, null, .12 * K);
          if (e) { g.p.addScaledVector(d, Math.max(0, e.t - .08 * K)); blow = true; }
          else {
            const h = G.solid.ray(g.p, d, L + .036 * K);
            if (h) {
              g.p.addScaledVector(d, Math.max(0, h.t - .036 * K));
              const n = h.n, vn = g.v.dot(n);
              if (vn < -1.1 * K) { // bounce: keep 32% of the normal speed, lose part of the slide
                g.v.addScaledVector(n, -vn * 1.32);
                const q = g.v.dot(n), f = .78; g.v.x = n.x * q + (g.v.x - n.x * q) * f; g.v.y = n.y * q + (g.v.y - n.y * q) * f; g.v.z = n.z * q + (g.v.z - n.z * q) * f;
                G.snd('bounce', { v: Math.min(.85, .16 - vn * .1 * SCALE), p: g.p, r: 1 + rnd(.08) });
                g.w.set(g.v.z * 16 * SCALE, rnd(5), -g.v.x * 16 * SCALE);
              } else { // skid and roll on the surface
                g.v.addScaledVector(n, -vn);
                g.v.multiplyScalar(Math.exp(-dt * (n.y > .7 ? 3.6 : 1.4)));
                g.w.multiplyScalar(Math.exp(-dt * 2.6));
                if (n.y > .7) { g.w.x = g.v.z * 18 * SCALE; g.w.z = -g.v.x * 18 * SCALE; }
                if (n.y > .7 && g.v.lengthSq() < .02 * K * K) { g.rest = true; g.v.set(0, 0, 0); g.w.set(0, 0, 0); }
              }
              g.p.addScaledVector(n, .002 * K);
            } else g.p.addScaledVector(d, L);
          }
        }
        const wl = g.w.length(); if (wl > 1e-3) { ax.copy(g.w).divideScalar(wl); tq.setFromAxisAngle(ax, wl * dt); g.q.premultiply(tq); }
      }
      // fuse smoke and sparks trailing from the top of a live grenade
      if (!blow) {
        if (Math.random() < dt * 16) G.fx.add(g.p.clone().add(V(rnd(.012 * K), .04 * K, rnd(.012 * K))), V(rnd(.12 * K), rnd(.15, .45) * K, rnd(.12 * K)), { l: rnd(.35, .65), s0: .045 * K, s1: .16 * K, k: 'smoke', c: [.66, .66, .62], a: .3, d: 1.1, vr: rnd(1) });
        if (Math.random() < dt * 5) G.fx.add(g.p.clone().add(V(rnd(.02 * K), .05 * K, rnd(.02 * K))), V(rnd(.4 * K), rnd(.1, .7) * K, rnd(.4 * K)), { l: .1, s0: .06 * K, s1: .03 * K, k: 'star', ad: 1, c: [1, .72, .36], a: .85 });
      }
      const m = this.gm[i]; if (m) { m.position.copy(g.p); m.quaternion.copy(g.q); }
      if (blow) {
        this.gn.splice(i, 1);
        // ground under the burst, for the scorch mark and the dust plume
        let n = null, at = g.p.clone(); const gh = G.solid.ray(g.p.clone().add(V(0, .15 * K, 0)), V(0, -1, 0), 1.15 * K);
        if (gh && gh.n.y > .55) { n = gh.n.clone(); at = g.p.clone().add(V(0, .15 * K - gh.t, 0)); }
        G.blast(g.p.clone(), 7 * K, 215, { frag: true, n, at, soil: G.soil(at) });
      }
    }
  }
  draw(R, dt, keep) { const G = this.G, c = G.C; if (G.fpBody && G.char?.ready) return; this.C.quaternion.copy(c.quaternion); this.rig.quaternion.copy(c.quaternion); this.C.aspect = c.aspect; this.C.fov = lerp(54, 46, this.a); if (c.aspect < 1.2) this.C.fov = 68; this.C.updateProjectionMatrix(); this.svT = (this.svT || 0) - dt; if (this.svT <= 0) { this.svT = .15; this.svW = this.sd && !G.solid.bvhHit(c.position, this.sd, 120) ? 1 : 0; } this.sv += (this.svW - this.sv) * (1 - Math.exp(-dt * 7)); this.sun.position.copy(this.sd); this.sun.intensity = this.si * this.sv; if (keep) { const gl = R.getContext(); gl.depthRange(0, .04); R.render(this.S, this.C); gl.depthRange(0, 1); } else { R.clearDepth(); R.render(this.S, this.C); } }
}
