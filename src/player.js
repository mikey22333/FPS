// First-person body: walking, sprinting, sliding, crouching, jumping, stairs. The capsule floats STEP above the feet, so kerbs and stairs are climbed smoothly.
// All player lengths and speeds are multiplied by K (scale.js) so the world reads SCALE times larger; BOUND stays in world metres.
import * as THREE from 'three';
import { ground } from './solid.js';
import { SCALE, K } from './scale.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const STEP = .46, RAD = .33 * K, HT = 1.78 * K, HC = 1.12 * K, BOUND = [-108, 212, -202, 202]; // x0 x1 (map) y0 y1; STEP stays in world metres so fixed stair risers stay climbable
const _o = V(), _t = V(), RING = [[0, 0], [.2 * K, 0], [-.2 * K, 0], [0, .2 * K], [0, -.2 * K]];
const RECOVERY = 16; // critically damped spring, peak at 1/16 s
export class Player {
  constructor(solid) { this.S = solid; this.p = V(); this.v = V(); this.yaw = 0; this.pitch = 0; this.h = HT; this.eye = 1.64 * K; this.on = true; this.lift = 0; this.crouch = false; this.sprint = false; this.slide = 0; this.sdir = V(); this.air = 0; this.dip = 0; this.dipv = 0; this.ph = 0; this.sp = 0; this.code = 7; this.fallY = 0; this.reset(); }
  reset() { this.hp = 100; this.armor = 0; this.dead = false; this.hurtT = 9; this.shake = 0; this.rec = V(); this.recv = V(); this.v.set(0, 0, 0); this.slide = 0; this.crouch = false; this.h = HT; this.roll = 0; this.tumble = 0; this.coy = 0; this.jb = 0; }
  put(x, y, z, yaw) { this.p.set(x, y, z); const f = this.floor(x, y + .3 * K, z, 4 * K); this.p.y = f.y; this.v.set(0, 0, 0); if (yaw !== undefined) this.yaw = yaw; this.pitch = 0; this.rec.setScalar(0); this.recv.setScalar(0); this.on = true; this.lift = 0; this.fallY = this.p.y; }
  kick(up, side, climb) {
    // Convert peak angles to spring velocities. Only climb changes the underlying aim.
    this.recv.x += up * RECOVERY * Math.E;
    this.recv.y += side * RECOVERY * Math.E;
    this.pitch = clamp(this.pitch + climb, -1.5, 1.5);
  }
  recover(dt) {
    const r = this.rec, v = this.recv;
    if (!r.x && !r.y && !v.x && !v.y) return;
    // Exact step of x(t) = (x0 + (v0 + k*x0)*t) * exp(-k*t), independent of FPS.
    const decay = Math.exp(-RECOVERY * dt);
    const x = (v.x + RECOVERY * r.x) * dt, y = (v.y + RECOVERY * r.y) * dt;
    r.x = (r.x + x) * decay; r.y = (r.y + y) * decay;
    v.x = (v.x - RECOVERY * x) * decay; v.y = (v.y - RECOVERY * y) * decay;
    if (r.lengthSq() + v.lengthSq() < 1e-12) { r.setScalar(0); v.setScalar(0); }
  }
  floor(x, y, z, down) { let b = null; for (const [a, c] of RING) { const f = this.S.floor(x + a, y, z + c, down); if (!b || f.y > b.y + (a || c ? .012 * K : 0)) b = f; } return b; }
  // i: {f, s (move axes -1..1), jump, crouch, sprint, ads, slow}
  update(dt, i) {
    const n = Math.max(1, Math.ceil(dt / .0125)); for (let k = 0; k < n; k++) this.sub(dt / n, i); const c = this; c.lift += (0 - c.lift) * (1 - Math.exp(-dt * 13)); if (Math.abs(c.lift) < .001 * K) c.lift = 0;
    c.dipv += (-c.dip * 190 - c.dipv * 21) * dt; c.dip += c.dipv * dt; const eh = (c.dead ? .35 * K : c.h - .14 * K); c.eye += (eh - c.eye) * (1 - Math.exp(-dt * (c.dead ? 4 : 13))); c.shake = Math.max(0, c.shake - dt * 2.4 * (c.shake + .15)); c.recover(dt); c.hurtT += dt;
    const lat = (c.v.x * Math.cos(c.yaw) - c.v.z * Math.sin(c.yaw)) * SCALE; c.tumble = (c.tumble || 0) * Math.exp(-dt * .9); c.roll += (clamp(-lat * .0022, -.016, .016) + (c.slide > 0 ? -.05 : 0) + (c.dead ? .5 : 0) + (c.tumble || 0) - c.roll) * (1 - Math.exp(-dt * 7));
  }
  sub(dt, i) {
    const p = this.p, v = this.v, S = this.S, cy = Math.cos(this.yaw), sy = Math.sin(this.yaw); let f = i.f || 0, s = i.s || 0; const l = Math.hypot(f, s); if (l > 1) { f /= l; s /= l; } if (this.dead) f = s = 0;
    const wx = -sy * f + cy * s, wz = -cy * f - sy * s, moving = l > .1;
    // crouch, slide, sprint
    const want = i.crouch && !this.dead; if (want && !this.cw && this.on && this.sprint && Math.hypot(v.x, v.z) > 5.6 * K && this.slide <= 0 && !(this.scd > 0)) { this.slide = .85; const q = Math.hypot(v.x, v.z); this.sdir.set(v.x / q, 0, v.z / q); this.scd = 1.3; this.ev?.('slide'); } this.cw = want; this.scd = (this.scd || 0) - dt; if (this.slide > 0) { this.slide -= dt; if (this.slide <= 0 || !want || !this.on) this.slide = 0; }
    const low = want || this.slide > 0; if (low) this.h = Math.max(HC, this.h - dt * 5.2 * K); else if (this.h < HT) { const nh = Math.min(HT, this.h + dt * 5.2 * K); if (!S.hits(p.x, p.y + STEP, p.z, RAD - .03 * K, nh - STEP + .02 * K)) this.h = nh; } this.crouch = this.h < HT - .25 * K;
    this.sprint = i.sprint && f > .5 && !this.crouch && !i.ads && moving && !this.dead; let sp = (this.crouch ? 2.3 : this.sprint ? 7.1 : 4.7) * K; if (i.ads) sp *= .62; if (i.slow) sp *= i.slow;
    if (this.slide > 0) { const q = (5.2 + 4.6 * (this.slide / .85)) * K; v.x += (this.sdir.x * q + wx * .8 * K - v.x) * (1 - Math.exp(-dt * 16)); v.z += (this.sdir.z * q + wz * .8 * K - v.z) * (1 - Math.exp(-dt * 16)); }
    else { const k = this.on ? (moving ? 11 : 13) : 1.7; if (this.on || moving) { v.x += (wx * sp - v.x) * (1 - Math.exp(-dt * k)); v.z += (wz * sp - v.z) * (1 - Math.exp(-dt * k)); } }
    // jump with a little forgiveness on both sides
    this.coy = this.on ? .1 : this.coy - dt; this.jb = i.jump ? .12 : this.jb - dt; if (this.jb > 0 && this.coy > 0 && !this.dead && !(this.crouch && this.h < HC + .2 * K && S.hits(p.x, p.y + STEP, p.z, RAD - .03 * K, HT - STEP))) { v.y = 6.0 * K; this.on = false; this.coy = 0; this.jb = 0; this.slide = 0; this.fallY = p.y; this.air = 0; this.ev?.('jump'); }
    // horizontal move
    const ox = p.x, oz = p.z, oy = p.y; p.x += v.x * dt; p.z += v.z * dt; p.x = clamp(p.x, BOUND[0], BOUND[1]); p.z = clamp(p.z, -BOUND[3], -BOUND[2]);
    if (!this.on) { v.y -= 17.5 * K * dt; p.y += v.y * dt; this.air += dt; }
    _t.set(p.x, p.y + STEP, p.z); S.capsule(_t, RAD, Math.max(this.h - STEP, RAD * 2 + .01 * K), _o); if (_o.lengthSq() > 1e-10) { p.x += _o.x; p.z += _o.z; const q = Math.hypot(_o.x, _o.z); if (q > 1e-5) { const nx = _o.x / q, nz = _o.z / q, vn = v.x * nx + v.z * nz; if (vn < 0) { v.x -= nx * vn; v.z -= nz * vn; } } if (_o.y < -.001 * K && v.y > 0) v.y = 0; }
    // floor
    const fl = this.floor(p.x, p.y + STEP + .02 * K, p.z, STEP + (this.on ? .52 : .06)); let fy = fl.y; const mv = Math.hypot(p.x - ox, p.z - oz);
    if (fl.code === 7 && this.on && fy - oy > mv * 1.35 + .02 * K) { p.x = ox; p.z = oz; v.x *= .3; v.z *= .3; fy = this.floor(ox, oy + STEP + .02 * K, oz, STEP + .5).y; if (fy > oy + STEP) fy = oy; } // too steep to climb
    if (this.on) { const d = fy - p.y; if (d > -.50 && d <= STEP + .03 * K) { if (Math.abs(d) > .035 * K && fl.code !== 7) this.lift = clamp(this.lift - d, -.6 * K, .6 * K); p.y = fy; v.y = 0; this.code = fl.code; } else if (d < 0) { this.on = false; this.air = 0; this.fallY = p.y; v.y = 0; } }
    else { this.fallY = Math.max(this.fallY, p.y); if (v.y <= 0 && p.y <= fy + .01 * K) { const drop = this.fallY - fy, hit = -v.y; p.y = fy; v.y = 0; this.on = true; this.code = fl.code; this.dipv -= clamp(hit * .22 * SCALE, 0, 2.6 * K); if (this.air > .12) this.ev?.('land', { hit, drop }); } }
    const g = ground(p.x, p.z); if (p.y < g - .05 * K) { p.y = g; v.y = Math.max(0, v.y); this.on = true; }
    this.sp = Math.hypot(v.x, v.z); if (this.on && this.slide <= 0) { const st = (this.crouch ? 1.25 : this.sprint ? 2.35 : 1.72) * K, o = this.ph; this.ph += this.sp * dt / st; if (Math.floor(this.ph) !== Math.floor(o) && this.sp > .8 * K) this.ev?.('step'); }
  }
  // camera from the body; bob strength k
  cam(C, k = 1, t = 0) { const b = Math.min(1, this.sp / (5 * K)) * (this.on && this.slide <= 0 ? 1 : 0) * k, a = this.ph * Math.PI, sh = this.shake * this.shake; this.bx = Math.cos(a) * .020 * K * b; this.by = -Math.abs(Math.sin(a)) * .034 * K * b; const q = sh * .05; C.position.set(this.p.x + Math.cos(this.yaw) * this.bx, this.p.y + this.eye + this.lift + this.by + this.dip, this.p.z - Math.sin(this.yaw) * this.bx); C.rotation.set(clamp(this.pitch + this.rec.x, -1.54, 1.54) + (Math.sin(t * 61) + Math.sin(t * 37)) * q, this.yaw + this.rec.y + (Math.sin(t * 53) + Math.sin(t * 29)) * q, this.roll + Math.sin(t * 47) * q * 1.4, 'YXZ'); }
  chest(o) { return o.set(this.p.x, this.p.y + this.h * .70, this.p.z); }
  head(o) { return o.set(this.p.x, this.p.y + this.eye, this.p.z); }
}
