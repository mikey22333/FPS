// Remote players: one PlayerAvatar per peer, fed from a short interpolation buffer so the
// server's 20 Hz snapshots render smoothly at the display's frame rate. The buffer plays back
// about 100 ms behind the newest packet, which absorbs network jitter without making the other
// player feel laggy; a long silence resets it instead of sliding across the gap.
import { PlayerAvatar } from '../avatar.js';
import { FFA, STAND_EYE } from '../../shared/config.js';
import { F } from '../../shared/protocol.js';

const DELAY = .1;        // seconds behind the newest snapshot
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
    this.buf = [];              // [{ t, m: Map(id -> packet) }]
    this.cur = new Map();       // player id -> interpolated avatar state (spawn state before the first packet)
    this.me = 0;
  }

  // The START roster: who is in the match, where they spawn, which body they wear.
  setRoster(players, me) {
    this.me = me;
    this.renderTick = 0;
    this.meta = new Map(players.map(p => [p.id, p]));
    for (const id of [...this.avatars.keys()]) if (!this.meta.has(id)) this._drop(id);
    this.buf.length = 0; this.cur.clear();
    for (const p of players) {
      if (p.id === me) continue;
      const sp = FFA.spawns[p.spawn] || FFA.spawns[0];
      this.cur.set(p.id, {
        p: { x: sp.x, y: sp.y, z: sp.z }, yaw: sp.yaw, pitch: 0, roll: 0,
        v: { x: 0, y: 0, z: 0 }, sp: 0, ph: 0, eye: STAND_EYE, lift: 0, dip: 0, slide: 0,
        on: true, dead: false, by: 0, weapon: 0,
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
    if (last && now - last.t > GAP * 1000) this.buf.length = 0;
    const m = new Map();
    for (const q of snap.players) m.set(q.id, q);
    this.buf.push({ t: now, m, tick: snap.tick });
    if (this.buf.length > MAX_BUF) this.buf.shift();
  }
  remove(id) {
    if (this.meta.has(id)) this._drop(id);
    for (const b of this.buf) b.m.delete(id);
  }

  // Sample the buffer DELAY seconds in the past and drive every avatar from it.
  step(dt, now) {
    const pair = this._sample(now);
    if (pair) {
      const { a, c, u } = pair;
      this.renderTick = u < .5 ? a.tick : c.tick;
      for (const id of this.meta.keys()) {
        if (id === this.me) continue;
        const qa = a.m.get(id), qc = c.m.get(id);
        if (!qa && !qc) continue;
        this.cur.set(id, this._state((qa || qc).state, (qc || qa).state, qa && qc ? u : 1));
      }
    }
    for (const [id, s] of this.cur) {
      const av = this.avatars.get(id) || this._ensure(this.meta.get(id));
      if (av) av.update(dt, s);
    }
  }

  _sample(now) {
    const b = this.buf;
    if (!b.length) return null;
    // The snapshot's trip out and the FIRE frame's trip back both consume the
    // server's rewind window. Avoid displaying an unreachable pose on slow links.
    const budget = Math.max(0, FFA.rewindMaxMs - (this.G.mp?.net?.rtt || 0));
    const target = now - Math.min(DELAY * 1000, budget);
    if (b.length === 1 || target <= b[0].t) return { a: b[0], c: b[0], u: 1 };
    const last = b[b.length - 1];
    if (target >= last.t) return { a: last, c: last, u: 1 };
    let i = b.length - 1;
    while (i > 0 && b[i - 1].t > target) i--;
    const a = b[i - 1], c = b[i];
    return { a, c, u: c.t === a.t ? 1 : Math.max(0, Math.min(1, (target - a.t) / (c.t - a.t))) };
  }

  // Interpolate two network states into the Player-shaped state driveGait expects.
  _state(a, b, u) {
    const far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) > SNAP_FAR;
    if (far || u >= 1) return this._shape(b, b);
    return this._shape(a, b, u);
  }
  _shape(a, b, u = 1) {
    const s = {
      p: { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u) },
      yaw: yawLerp(a.yaw, b.yaw, u), pitch: lerp(a.pitch, b.pitch, u), roll: lerp(a.roll, b.roll, u),
      v: { x: lerp(a.vx, b.vx, u), y: lerp(a.vy, b.vy, u), z: lerp(a.vz, b.vz, u) },
      ph: lerp(a.ph, b.ph, u), eye: lerp(a.eye, b.eye, u), lift: lerp(a.lift, b.lift, u),
      dip: lerp(a.dip, b.dip, u), slide: lerp(a.slide, b.slide, u),
      on: !!((u < .5 ? a.flags : b.flags) & F.ON),
      dead: !!((u < .5 ? a.flags : b.flags) & F.DEAD),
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
    this.buf.length = 0; this.cur.clear(); this.meta.clear(); this.me = 0; this.renderTick = 0;
  }
}
