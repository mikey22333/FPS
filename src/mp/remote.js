// Remote players: one PlayerAvatar per peer, fed from a short interpolation buffer so the
// server's 20 Hz snapshots render smoothly at the display's frame rate. Follow the server tick
// cadence instead of letting network jitter speed up or slow down individual strides.
import * as THREE from 'three';
import { PlayerAvatar } from '../avatar.js';
import { MP, FFA, STAND_EYE } from '../../shared/config.js';
import { F } from '../../shared/protocol.js';
import { ARMS, ORDER } from '../weapons.js';
import { shotRange } from '../../shared/arms.js';
import { K } from '../scale.js';

const BASE_MS = 38, MAX_MS = 82, LEAD_MS = 32;
const MAX_BUF = 40;      // snapshots kept (~2 s)
const GAP = .4;          // a longer silence between packets resets the buffer
const SNAP_FAR = 6;      // metres: never interpolate across a jump this large

const lerp = (a, b, u) => a + (b - a) * u;
const yawLerp = (a, b, u) => {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2; else if (d < -Math.PI) d += Math.PI * 2;
  return a + d * u;
};

export class Remotes {
  constructor(G) {
    this.G = G;
    this.avatars = new Map();   // player id -> PlayerAvatar
    this.free = [];             // avatars waiting to be reused
    this.meta = new Map();      // player id -> roster entry { id, name, char, spawn }
    this.buf = [];              // [{ t: playback time, at: arrival time, tick, m }]
    this.cur = new Map();       // player id -> interpolated avatar state (spawn state before the first packet)
    this.shots = [];
    this.me = 0;
  }

  // The START roster: who is in the match, where they spawn, which body they wear.
  setRoster(players, me) {
    this.me = me;
    this.renderTick = 0;
    this.meta = new Map(players.map(p => [p.id, p]));
    for (const id of [...this.avatars.keys()]) if (!this.meta.has(id)) this._drop(id);
    this.buf.length = this.shots.length = 0; this.cur.clear();
    for (const p of players) {
      if (p.id === me) continue;
      const sp = FFA.spawns[p.spawn] || FFA.spawns[0];
      this.cur.set(p.id, {
        p: { x: sp.x, y: sp.y, z: sp.z }, yaw: sp.yaw, pitch: 0, roll: 0,
        v: { x: 0, y: 0, z: 0 }, sp: 0, ph: 0, eye: STAND_EYE, lift: 0, dip: 0, slide: 0,
        on: true, dead: false, by: 0, weapon: 3,
      });
      this._ensure(p);
    }
  }

  _ensure(meta) {
    if (!meta) return null;
    let av = this.avatars.get(meta.id);
    if (!av) {
      av = this.free.pop() || new PlayerAvatar(this.G);
      av.root.visible = false;
      this.avatars.set(meta.id, av);
    }
    if (meta.char && meta.char !== av.id) av.load(meta.char);
    return av;
  }
  _drop(id) {
    const av = this.avatars.get(id);
    this.avatars.delete(id); this.cur.delete(id); this.meta.delete(id);
    if (av) { av.hide(); this.free.push(av); }
  }

  push(snap, now) {
    const last = this.buf[this.buf.length - 1];
    if (last && ((snap.tick - last.tick) | 0) <= 0) return;
    const span = last && ((snap.tick - last.tick) >>> 0) * MP.TICK_MS;
    let t = now;
    if (!last || now - last.at > GAP * 1000 || span > GAP * 1000) {
      this.buf.length = 0;
      this.jitter = 0; this.cursor = -Infinity;
    } else {
      const error = Math.abs(now - last.at - span);
      this.jitter += (Math.min(error, 80) - this.jitter) * .14;
      // A burst of queued packets belongs on separate ticks. Slowly follow clock
      // drift, but snap back to the real arrival time if we're running ahead.
      const expected = last.t + span;
      t = Math.min(now, expected + Math.min(3, (now - expected) * .08));
      t = Math.max(last.t + 1, t);
    }
    const m = new Map();
    for (const q of snap.players) m.set(q.id, q);
    this.buf.push({ t, at: now, m, tick: snap.tick });
    if (this.buf.length > MAX_BUF) this.buf.shift();
  }
  remove(id) {
    if (this.meta.has(id)) this._drop(id);
    for (const b of this.buf) b.m.delete(id);
  }

  shot(s) {
    const av = this.avatars.get(s.src);
    if (!av || s.src === this.me) return;
    const dir = new THREE.Vector3(s.dx, s.dy, s.dz).normalize();
    const key = ORDER[s.weapon] || ORDER[3];
    av.fire(key, dir);
    // Resolve the muzzle once the new aim and recoil pose has been applied.
    if (this.shots.length === 32) this.shots.shift();
    this.shots.push({ s, dir, key });
  }

  _drawShot({ s, dir, key }) {
    const av = this.avatars.get(s.src), state = this.cur.get(s.src);
    if (!av || !state) return;
    const { solid, fx } = this.G;
    const eye = new THREE.Vector3().copy(state.p);
    eye.y += state.eye + state.lift + state.dip;
    const start = av.ready ? av.muzzle(new THREE.Vector3()) : eye.clone().addScaledVector(dir, .45 * K);
    // A long barrel can poke through thin cover. Keep the visual on the shooter's side.
    if (!solid.see(eye, start)) start.copy(eye);
    fx.remoteFlash(start, dir, ARMS[key].flash);
    // Older servers send only a direction and a coarse hit distance.
    const range = shotRange(ARMS[key]);
    const ends = s.ends?.length ? s.ends : [eye.clone().addScaledVector(dir,
      s.hits.length ? Math.min(range, Math.max(...s.hits.map(h => h.dist))) : range)];
    for (const end of ends) {
      const path = new THREE.Vector3().subVectors(end, start), distance = path.length();
      if (distance < .02 || path.dot(dir) <= 0) continue;
      path.divideScalar(distance);
      // The muzzle is offset from the server's eye ray, especially near corners.
      const wall = solid.ray(start, path, distance);
      fx.incoming(start, path, wall ? wall.t : distance, ARMS[key].flash);
    }
  }

  // Sample all peers on one clock. Prediction is visual only; collision and the
  // echoed shot tick always use server snapshots.
  step(dt, now) {
    const pair = this._sample(now);
    if (pair) {
      const { a, c, u, lead } = pair;
      this.renderTick = u < .5 ? a.tick : c.tick;
      for (const id of this.meta.keys()) {
        if (id === this.me) continue;
        const qa = a.m.get(id), qc = c.m.get(id);
        if (!qa && !qc) continue;
        const s = this._state((qa || qc).state, (qc || qa).state, qa && qc ? u : 1);
        if (lead && !s.dead) {
          const prev = this.buf.at(-2), old = prev?.m.get(id)?.state;
          if (old && old.seq !== qc.state.seq && !(old.flags & F.DEAD)) {
            const interval = (c.t - prev.t) / 1000;
            // Limit projection to motion we actually observed. At walls velocity
            // can remain nonzero even though a player's feet have stopped.
            const advance = (delta, v) => delta * v > 0 ? Math.sign(v) * Math.min(Math.abs(v), Math.abs(delta) / interval) * lead : 0;
            s.p.x += advance(s.p.x - old.x, s.v.x);
            s.p.z += advance(s.p.z - old.z, s.v.z);
            if (!s.on) s.p.y += advance(s.p.y - old.y, s.v.y);
            if (s.on && !s.slide) s.ph += Math.min(4, Math.max(0, (s.ph - old.ph) / interval)) * lead;
          }
        }
        this.cur.set(id, s);
      }
    }
    for (const [id, s] of this.cur) {
      const av = this.avatars.get(id) || this._ensure(this.meta.get(id));
      if (av) av.update(dt, s);
    }
    for (const shot of this.shots) this._drawShot(shot);
    this.shots.length = 0;
  }

  _sample(now) {
    const b = this.buf;
    if (!b.length) return null;
    // The snapshot's trip out and the FIRE frame's trip back both consume the
    // server's rewind window. Avoid displaying an unreachable pose on slow links.
    const budget = Math.max(0, FFA.rewindMaxMs - (this.G.mp?.net?.rtt || 0));
    const delay = Math.min(BASE_MS + 1.6 * this.jitter, MAX_MS, budget);
    const target = this.cursor = Math.max(this.cursor, now - delay);
    if (b.length === 1 || target <= b[0].t) return { a: b[0], c: b[0], u: 1 };
    const last = b[b.length - 1];
    if (target >= last.t) return { a: last, c: last, u: 1, lead: Math.min(LEAD_MS, target - last.t) / 1000 };
    let i = b.length - 1;
    while (i > 0 && b[i - 1].t > target) i--;
    const a = b[i - 1], c = b[i];
    return { a, c, u: c.t === a.t ? 1 : Math.max(0, Math.min(1, (target - a.t) / (c.t - a.t))) };
  }

  // Interpolate two network states into the Player-shaped state driveGait expects.
  _state(a, b, u) {
    const far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > SNAP_FAR;
    if (far || u >= 1 || ((a.flags ^ b.flags) & F.DEAD)) return this._shape(b, b);
    return this._shape(a, b, u);
  }
  _shape(a, b, u = 1) {
    const flags = u < .5 ? a.flags : b.flags;
    const s = {
      p: { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u) },
      yaw: yawLerp(a.yaw, b.yaw, u), pitch: lerp(a.pitch, b.pitch, u), roll: lerp(a.roll, b.roll, u),
      v: { x: lerp(a.vx, b.vx, u), y: lerp(a.vy, b.vy, u), z: lerp(a.vz, b.vz, u) },
      ph: lerp(a.ph, b.ph, u), eye: lerp(a.eye, b.eye, u), lift: lerp(a.lift, b.lift, u),
      dip: lerp(a.dip, b.dip, u), slide: lerp(a.slide, b.slide, u),
      on: !!(flags & F.ON), dead: !!(flags & F.DEAD), sprint: !!(flags & F.SPRINT),
      ads: !!(flags & F.ADS), reload: !!(flags & F.RELOAD), crouch: !!(flags & F.CROUCH),
      weapon: (u < .5 ? a.weapon : b.weapon) | 0,   // discrete: snaps, never blends
      by: 0,
    };
    s.sp = Math.hypot(s.v.x, s.v.z);
    return s;
  }

  dots() { const out = []; for (const s of this.cur.values()) out.push({ x: s.p.x, z: s.p.z }); return out; }
  reset() {
    for (const id of [...this.avatars.keys()]) this._drop(id);
    // Roots remain in the scene. Reuse the bounded pool across rounds and rooms.
    this.buf.length = this.shots.length = 0; this.cur.clear(); this.meta.clear(); this.me = 0; this.renderTick = 0;
  }
}
