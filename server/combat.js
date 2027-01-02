// Server-authoritative FFA combat (Stage 4). Owns every number the client may not decide:
// health, ammo, reload and fire cooldowns, the selected weapon, spawn protection, damage,
// kill attribution, respawns and the scoreboard. Shots are resolved here with a server-side
// hitscan: the client sends only its validated eye origin and aim direction, the server
// applies the shared weapon spread, traces against the game's own collision BVH for wall
// occlusion, tests capsule + head hitboxes on a lag-compensated position history, and
// applies shared falloff / headshot / pellet rules. Nothing a client submits is trusted as
// a hit, a damage number, an ammo count or a kill.
//
// Framing and rate limits live in server/app.js; room membership in server/rooms.js.
import * as THREE from 'three';
import { FFA, STAND_EYE } from '../shared/config.js';
import { MSG, F, encodeShot } from '../shared/protocol.js';
import { ARMS, ORDER, damageAt, shotRange } from '../shared/arms.js';
import { K } from '../src/scale.js';
import { RAD, HT, HC } from '../src/player.js';

const D = Math.PI / 180;
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const HEAD_R = .14 * K;             // head sphere radius: centre sits exactly at eye height
const ORIGIN_H = 1.5;               // fire origin may not sit farther than this from the state
const ORIGIN_V = 2.5;               // (vertical allowance covers fast falls between packets)
const SEE_MIN = .5;                 // origins closer than this to the head skip the LOS snap
const RATE_GRACE = 15;              // ms of network jitter tolerated inside a weapon's cooldown

// ---- ray primitives (same maths as src/robots.js rayCapsule/raySphere, in scalars) ----
function raySphere(ox, oy, oz, dx, dy, dz, cx, cy, cz, r) {
  const wx = ox - cx, wy = oy - cy, wz = oz - cz;
  const b = wx * dx + wy * dy + wz * dz, q = wx * wx + wy * wy + wz * wz - r * r, disc = b * b - q;
  if (disc < 0) return null;
  const t = -b - Math.sqrt(disc);
  return t >= 0 ? t : (q < 0 ? 0 : null);
}
function rayCapsule(ox, oy, oz, dx, dy, dz, ax, ay, az, bx, by, bz, r) {
  const abx = bx - ax, aby = by - ay, abz = bz - az;
  const wx = ox - ax, wy = oy - ay, wz = oz - az;
  const bb = abx * abx + aby * aby + abz * abz;
  const bd = abx * dx + aby * dy + abz * dz;
  const bw = abx * wx + aby * wy + abz * wz;
  const dw = dx * wx + dy * wy + dz * wz;
  const k = bb - bd * bd;
  if (k > 1e-7) {
    const qq = bb * dw - bw * bd, c = bb * (wx * wx + wy * wy + wz * wz) - bw * bw - r * r * bb, disc = qq * qq - k * c;
    if (disc < 0) return null;
    const t = (-qq - Math.sqrt(disc)) / k, y = bw + t * bd;
    if (y > 0 && y < bb) return t >= 0 ? t : (c < 0 ? 0 : null);
  }
  const s = raySphere(ox, oy, oz, dx, dy, dz, ax, ay, az, r);
  const u = raySphere(ox, oy, oz, dx, dy, dz, bx, by, bz, r);
  return s === null ? u : u === null ? s : Math.min(s, u);
}

// Server-side spread: a faithful port of Arsenal.spread()/dir() in src/weapons.js, driven by
// the relayed movement flags instead of the local Player, so the ray the server traces has
// the same cone the client's crosshair showed.
function spreadDeg(w, ads, heat, vx, vz, on, crouch) {
  const mv = Math.min(1, Math.hypot(vx, vz) / (5 * K));
  return lerp(
    w.hip * (1 + mv * .9 + (on ? 0 : 1.2) - (crouch ? .3 : 0)),
    w.ads * (1 + mv * .6 + (on ? 0 : 5)) + (w.scope ? (on ? mv * .35 : 3) : 0),
    ads) + heat * lerp(1, .45, ads);
}

const _ov = new THREE.Vector3(), _dv = new THREE.Vector3(), _hv = new THREE.Vector3();

export class Combat {
  constructor(mgr, room) {
    this.mgr = mgr; this.room = room;
    this.active = false; this.over = false; this.winner = 0;
    this.scores = new Map();        // player id -> { k, d }
    this.endAt = 0; this.nextMatchAt = 0;
    this.solid = null;              // set once the shared world collision has loaded
    this.chests = [];               // weapon chests left in the match: { id, name, x, y, z, w }
    this.loot = [];                 // dropped guns waiting to be picked up: { id, w, x, y, z }
    this.lootSeq = 0;
  }
  now() { return this.mgr.now(); }
  _send(p, obj) { try { p.conn.send(JSON.stringify(obj)); } catch { } }
  _bcast(obj) { const raw = JSON.stringify(obj); for (const p of this.room.players.values()) try { p.conn.send(raw); } catch { } }
  _broadcastShot(shot) {
    const bytes = encodeShot(shot), base = bytes.subarray(0, bytes.length - shot.ends.length * 12);
    // Preserve the original confirmation for older tabs and the shooter's hit markers.
    for (const p of this.room.players.values()) try {
      p.conn.send(p.conn.traces && p.id !== shot.src ? bytes : base);
    } catch { }
  }
  drop(id) { this.scores.delete(id); }   // a disconnecting player leaves the standings entirely

  // ---------- match lifecycle ----------
  start(players) {
    const now = this.now();
    this.active = true; this.over = false; this.winner = 0;
    this.scores = new Map();
    this.endAt = now + FFA.timeLimit * 1000;
    this.nextMatchAt = now + 1000;
    // Every chest holds exactly one randomly chosen gun for this match.
    this.chests = FFA.chests.map(c => ({ id: c.id, name: c.name, x: c.x, y: c.y, z: c.z, w: Math.floor(Math.random() * ORDER.length) }));
    this.loot = []; this.lootSeq = 0;
    for (const p of players) { this.scores.set(p.id, { k: 0, d: 0 }); this.resetPlayer(p, now); }
    this._match(now);
  }
  resetPlayer(p, now = this.now()) {
    p.hp = FFA.health; p.dead = false; p.respawnAt = 0;
    p.protectUntil = now + FFA.protectMs;
    // Every player starts (and respawns) with the pistol only; other guns come from chests and drops.
    const sidearm = ORDER[3];
    p.own = new Set([sidearm]);
    p.weapon = 3;
    p.ammo = { [sidearm]: { m: ARMS[sidearm].mag, r: ARMS[sidearm].res } };
    p.reload = null; p.nextFireAt = now; p.fireSeq = 0;
    p.nextRejectAt = 0; p.nextPickupAt = 0; p.nextOpenAt = 0; p.ammoPending = false; p.preview = null;
    p.fireTok = FFA.fireBurst; p.fireRefillAt = now;
    p.hist = [];
    if (p.state) { p.state.flags &= ~F.DEAD; p.state.weapon = 3; }
  }
  // Serialisable item snapshot for START/RESUMED. Chest contents stay hidden until opened.
  items() {
    return {
      chests: this.chests.map(c => ({ id: c.id, x: c.x, y: c.y, z: c.z })),
      loot: this.loot.map(l => ({ id: l.id, w: l.w, x: l.x, y: l.y, z: l.z })),
    };
  }
  ownList(p) { return ORDER.map((k, i) => p.own?.has(k) ? i : -1).filter(i => i >= 0); }

  // ---------- snapshot history ----------
  sample(p, now, state) {
    const h = p.hist;
    h.push({ t: now, x: state.x, y: state.y, z: state.z, eye: state.eye });
    while (h.length > 2 && now - h[0].t > FFA.histMs) h.shift();
    while (h.length > 32) h.shift();
  }
  // Position of a target as it was `rewindMs` ago, interpolated through the bounded history.
  _rewind(p, now, rewindMs) {
    const h = p.hist, t = now - rewindMs;
    if (!h.length) { const s = p.state; return s ? { x: s.x, y: s.y, z: s.z, eye: s.eye } : null; }
    if (t <= h[0].t) return h[0];
    const last = h[h.length - 1];
    if (t >= last.t) return last;
    for (let i = h.length - 1; i > 0; i--) {
      const a = h[i - 1], b = h[i];
      if (a.t <= t) { const u = (t - a.t) / Math.max(1, b.t - a.t); return { x: lerp(a.x, b.x, u), y: lerp(a.y, b.y, u), z: lerp(a.z, b.z, u), eye: lerp(a.eye, b.eye, u) }; }
    }
    return last;
  }

  // ---------- weapon select / reload ----------
  setWeapon(p, w) {
    if (!this.active || this.over || this.room.state !== 'playing') return;
    if (!Number.isInteger(w) || w < 0 || w >= ORDER.length || p.dead) { this._reject(p, 'weapon'); return; }
    if (!p.own?.has(ORDER[w])) { this._reject(p, 'weapon'); return; }
    if (w !== p.weapon) p.reload = null;
    p.weapon = w;
    if (p.state) p.state.weapon = w;   // snapshots relay the server's choice, never the client's
  }
  reload(p, w) {
    if (!this.active || this.over || this.room.state !== 'playing') return;
    if (p.dead) { this._reject(p, 'dead'); return; }
    if (!Number.isInteger(w) || w < 0 || w >= ORDER.length || w !== p.weapon || !p.own?.has(ORDER[w])) { this._reject(p, 'weapon'); return; }
    const name = ORDER[w], arm = ARMS[name], am = p.ammo[name], now = this.now();
    if (!am) { this._reject(p, 'weapon'); return; }
    if (p.reload) return;                                   // duplicate reload request
    if (am.m >= arm.mag || am.r <= 0) { this._reject(p, 'ammo'); return; }
    p.reload = arm.shell ? { w, shell: true, next: now + arm.rl * 1000 } : { w, end: now + arm.rl * 1000 };
  }
  _ammo(p) {
    p.ammoPending = false;
    const list = [];
    ORDER.forEach((k, i) => { if (p.own?.has(k) && p.ammo[k]) list.push([i, p.ammo[k].m, p.ammo[k].r]); });
    this._send(p, { t: MSG.AMMO, list });
  }
  _reject(p, why) {
    const now = this.now();
    if (now < p.nextRejectAt) { p.ammoPending = true; return; }
    p.nextRejectAt = now + 150;
    this._send(p, { t: MSG.REJECT, why });
    // every refusal resyncs the shooter's ammo (the client predicted a shot that never happened)
    if (why !== 'state') this._ammo(p);
  }

  // ---------- weapon chests and dropped guns ----------
  // The server owns each chest's random gun roll and every dropped-gun item. Opening an item
  // only offers a preview (OFFER) — nothing is removed and the chest keeps its roll until the
  // player confirms with TAKE. A take is accepted only when the item still exists, sits within
  // reach of the player's state, and respects the carry limit (a third gun needs a swap).
  _item(id) {
    const ci = this.chests.findIndex(c => c.id === id);
    if (ci >= 0) return { chest: true, idx: ci, item: this.chests[ci] };
    const li = this.loot.findIndex(l => l.id === id);
    if (li >= 0) return { chest: false, idx: li, item: this.loot[li] };
    return null;
  }
  _inReach(st, at) {
    return Math.hypot(st.x - at.x, st.z - at.z) <= 2.4 && Math.abs(st.y - at.y) <= 2.6;
  }
  _spawnLoot(w, x, y, z) {
    const item = { id: 'l' + (++this.lootSeq), w, x, y, z };
    this.loot.push(item);
    return { id: item.id, w: item.w, x: item.x, y: item.y, z: item.z };
  }
  _offer(p, id) {
    const f = this._item(id);
    if (!f) { p.preview = null; this._send(p, { t: MSG.OFFER, id: null }); return false; }
    p.preview = { id, w: f.item.w };
    this._send(p, {
      t: MSG.OFFER, id, w: f.item.w, own: this.ownList(p), cap: FFA.carryLimit,
      src: f.chest ? 'chest' : 'loot', at: f.chest ? f.item.name : null,
    });
    return true;
  }
  // Show the preview for a chest or dropped gun without consuming it.
  open(p, id) {
    if (!this.active || this.over || this.room.state !== 'playing' || p.dead) return false;
    if (typeof id !== 'string' || !id || id.length > 24) return false;
    const now = this.now();
    if (now < (p.nextOpenAt || 0)) return false;
    p.nextOpenAt = now + 120;
    const st = p.state; if (!st || !p.own) return false;
    const f = this._item(id);
    if (!f) { p.preview = null; this._send(p, { t: MSG.OFFER, id: null }); return false; }
    const w = f.item.w;
    if (!Number.isInteger(w) || w < 0 || w >= ORDER.length || !this._inReach(st, f.item)) {
      p.preview = null;
      this._send(p, { t: MSG.OFFER, id: null });
      return false;
    }
    return this._offer(p, id);
  }
  // Confirm the open preview, optionally naming the carried gun (ORDER index) to leave behind.
  take(p, id, swap) {
    if (!this.active || this.over || this.room.state !== 'playing' || p.dead) return false;
    if (typeof id !== 'string' || !id || id.length > 24) return false;
    if (!p.preview || p.preview.id !== id) { this._send(p, { t: MSG.OFFER, id: null }); return false; }
    const st = p.state; if (!st || !p.own) return false;
    const f = this._item(id);
    if (!f || f.item.w !== p.preview.w || !this._inReach(st, f.item)) {
      p.preview = null;
      this._send(p, { t: MSG.OFFER, id: null });
      return false;
    }
    const now = this.now();
    if (now < (p.nextPickupAt || 0)) return false;
    const ok = this._take(p, id, swap, now);
    if (ok) p.nextPickupAt = now + 150;   // refused swaps do not consume the cooldown
    return ok;
  }
  cancel(p, id) {
    if (!p.preview) return;
    if (id !== undefined && id !== null && p.preview.id !== id) return;
    p.preview = null;
  }
  // Legacy no-preview pickup (kept for older tabs). New clients use OPEN then TAKE.
  pickup(p, id) {
    if (!this.active || this.over || this.room.state !== 'playing' || p.dead) return false;
    if (typeof id !== 'string' || !id || id.length > 24) return false;
    const now = this.now();
    if (now < (p.nextPickupAt || 0)) return false;
    p.nextPickupAt = now + 150;
    return this._take(p, id, null, now);
  }
  _take(p, id, swap, now) {
    const st = p.state; if (!st || !p.own) return false;
    const f = this._item(id); if (!f || !this._inReach(st, f.item)) return false;
    const w = f.item.w;
    if (!Number.isInteger(w) || w < 0 || w >= ORDER.length) return false;
    const k = ORDER[w], arm = ARMS[k], fresh = !p.own.has(k);
    let out = -1;
    if (fresh && p.own.size >= FFA.carryLimit) {
      // Full loadout: the player must name one carried gun to leave behind on the ground.
      if (!Number.isInteger(swap) || swap < 0 || swap >= ORDER.length || swap === w || !p.own.has(ORDER[swap])) {
        this._reject(p, 'carry');
        if (p.preview?.id === id) this._offer(p, id);
        return false;
      }
      out = swap;
    }
    if (f.chest) this.chests.splice(f.idx, 1); else this.loot.splice(f.idx, 1);
    p.preview = null;
    let dropped = null;
    if (out >= 0) {
      const ok = ORDER[out];
      p.own.delete(ok); delete p.ammo[ok];
      if (p.weapon === out) { p.weapon = 3; if (p.state) p.state.weapon = 3; }
      p.reload = null;
      // the replaced gun falls at the player's feet, slightly ahead so it is easy to see
      const fx = -Math.sin(st.yaw || 0), fz = -Math.cos(st.yaw || 0);
      dropped = this._spawnLoot(out, st.x + fx * .55, st.y, st.z + fz * .55);
    }
    if (fresh) {
      // a new gun arrives with a full magazine and reserve, and is equipped at once
      p.own.add(k); p.ammo[k] = { m: arm.mag, r: arm.res };
      p.reload = null; p.weapon = w; if (p.state) p.state.weapon = w;
    } else {
      // duplicates restock the owned gun so a pickup is never wasted
      const am = p.ammo[k];
      if (am) { am.m = arm.mag; am.r = Math.min(arm.max, am.r + arm.res); }
      else p.ammo[k] = { m: arm.mag, r: arm.res };
    }
    this._bcast({ t: MSG.TAKEN, id, by: p.id, w, out });
    if (dropped) this._bcast({ t: MSG.LOOT, items: [dropped], by: p.id, swap: true });
    // anyone else previewing the same item loses it too
    for (const q of this.room.players.values()) if (q !== p && q.preview?.id === id) {
      q.preview = null; this._send(q, { t: MSG.CANCEL, id });
    }
    this._ammo(p);
    return true;
  }

  // ---------- the shot ----------
  fire(p, f) {
    const room = this.room, now = this.now();
    if (!this.active || this.over || room.state !== 'playing') { this._reject(p, 'state'); return; }
    if (!this.solid) { this._reject(p, 'world'); return; }      // wall occlusion must exist before any shot resolves
    if (p.dead) { this._reject(p, 'dead'); return; }
    if (now < p.protectUntil) { this._reject(p, 'protect'); return; }   // spawn protection: no damage dealt
    // duplicate / replayed / out-of-order shots are dropped silently (flood-shaped traffic)
    if (f.seq <= (p.fireSeq || 0)) return;
    p.fireSeq = f.seq;
    // per-player fire token bucket (fastest legal weapon is ~11.5 shots/s)
    if (now >= p.fireRefillAt) { p.fireTok = Math.min(FFA.fireBurst, p.fireTok + (now - p.fireRefillAt) / 1000 * FFA.fireRateMax); p.fireRefillAt = now; }
    if (p.fireTok < 1) { this._reject(p, 'flood'); return; }
    p.fireTok -= 1;
    // weapon must be owned, selected and valid
    if (f.weapon >= ORDER.length || f.weapon !== p.weapon || !p.own?.has(ORDER[f.weapon])) { this._reject(p, 'weapon'); return; }
    const w = ARMS[ORDER[f.weapon]], am = p.ammo[ORDER[f.weapon]];
    if (!w || !am) { this._reject(p, 'weapon'); return; }
    if (now + RATE_GRACE < p.nextFireAt) { this._reject(p, 'rate'); return; }   // fire-rate cooldown
    if (am.m <= 0) { this._reject(p, 'ammo'); return; }                 // server owns the magazine
    const rl = p.reload;
    if (rl && !w.shell) { this._reject(p, 'reload'); return; }          // tube guns may pump between shells
    // aim must be a finite, normalised direction
    const len = Math.hypot(f.dx, f.dy, f.dz);
    if (!(Math.abs(len - 1) < .02)) { this._reject(p, 'aim'); return; }
    const st = p.state;
    if (!st) { this._reject(p, 'origin'); return; }
    const dx = f.x - st.x, dz = f.z - st.z, dy = f.y - (st.y + st.eye + st.lift + st.dip);
    if (Math.hypot(dx, dz) > ORIGIN_H || Math.abs(dy) > ORIGIN_V) { this._reject(p, 'origin'); return; }
    // lag compensation: the echoed snapshot tick is the only clock, clamped and bounded
    let rewindMs = 0;
    if (f.tick !== 0) {
      const future = (f.tick - this.mgr.tick) >>> 0;
      if (future !== 0 && future < 0x80000000) {
        if (future * this.mgr.tickMs > 100) { this._reject(p, 'lag'); return; }   // tick from the future
      } else {
        const age = (this.mgr.tick - f.tick) >>> 0;
        const sent = this.mgr.tickTimes.get(f.tick);
        const elapsed = sent === undefined ? age * this.mgr.tickMs : Math.max(0, now - sent);
        if (elapsed > FFA.rewindRejectMs) { this._reject(p, 'lag'); return; }
        rewindMs = Math.min(elapsed, FFA.rewindMaxMs);
      }
    }
    // the shot origin must be reachable from the player's own head; otherwise snap it back
    let ox = f.x, oy = f.y, oz = f.z;
    const hx = st.x, hy = st.y + st.eye + st.lift + st.dip, hz = st.z;
    if (this.solid && Math.hypot(ox - hx, oy - hy, oz - hz) > SEE_MIN) {
      _hv.set(hx, hy, hz);
      if (!this.solid.see(_hv, _ov.set(ox, oy, oz))) { ox = hx; oy = hy; oz = hz; }
    }
    // fire! (anchored to the schedule, so the grace cannot compound into an over-rate)
    p.nextFireAt = Math.max(p.nextFireAt, now) + 60000 / w.rpm;
    am.m--;
    if (rl && w.shell) p.reload = null;                    // pumping interrupts the tube reload
    const dir = _dv.set(f.dx / len, f.dy / len, f.dz / len);
    const sdx = dir.x, sdy = dir.y, sdz = dir.z;            // _trace borrows the scratch vector
    const on = !!(st.flags & F.ON), crouch = !!(st.flags & F.CROUCH);
    const sp = spreadDeg(w, f.ads, f.heat, st.vx, st.vz, on, crouch) * D;
    // targets: every other live player in THIS room (cross-room attacks cannot exist)
    const targets = [];
    for (const q of room.players.values()) {
      if (q.id === p.id || q.dead || !q.state) continue;
      if (now < q.protectUntil) continue;               // spawn protection: no damage taken
      const at = rewindMs ? this._rewind(q, now, rewindMs) : q.state;
      if (!at) continue;
      const h = clamp(at.eye + HEAD_R, HC, HT);            // eye height carries the crouch pose
      targets.push({
        id: q.id, ref: q,
        ax: at.x, ay: at.y + RAD, az: at.z, bx: at.x, by: at.y + h - RAD, bz: at.z, r: RAD,
        hx: at.x, hy: at.y + at.eye, hz: at.z, hr: HEAD_R,
      });
    }
    const ends = [];
    const hits = this._trace(ox, oy, oz, sdx, sdy, sdz, w, sp, targets, ends);
    // broadcast the confirmed shot (tracers for everyone, hit markers for the shooter)
    const list = [];
    let anyHead = false;
    for (const [t, acc] of hits) {
      const q = t.ref, dmg = Math.max(1, Math.round(acc.dmg));
      const hs = acc.head;
      q.hp -= dmg;
      const dead = q.hp <= 0;
      if (dead) q.hp = 0;
      list.push({ id: q.id, dmg, hp: q.hp, head: hs, dist: acc.dist });
      if (hs) anyHead = true;
      if (!dead) this._send(q, { t: MSG.DMG, from: p.id, hp: q.hp, d: dmg, w: f.weapon, x: st.x, y: st.y, z: st.z });
      if (dead) this._kill(p, q, f.weapon, hs, now);
      if (this.over) break;
    }
    this._broadcastShot({ src: p.id, weapon: f.weapon, dx: sdx, dy: sdy, dz: sdz, head: anyHead, hits: list, ends });
    if (rl && w.shell) this._ammo(p);                      // tube state may have changed
  }

  // Trace one shot: pellets, wall occlusion, head-first capsule hits, falloff, penetration.
  // Returns Map(target, { dmg, head, dist }) accumulating every pellet of the volley.
  _trace(ox, oy, oz, sdx, sdy, sdz, w, sp, targets, ends) {
    const tally = new Map();
    if (!targets.length && !this.solid) return tally;
    const solid = this.solid;
    const n = w.pel || 1, range = shotRange(w);
    let shownHits = 0;
    for (let i = 0; i < n; i++) {
      // per-pellet cone (the client's first pellet is a tight centre shot)
      const a = Math.random() * 6.283, q = Math.sqrt(Math.random()) * Math.tan((i === 0 && w.pel ? sp * .3 : sp));
      const fx = sdx, fy = sdy, fz = sdz;
      let rx = -fz, rz = fx; const nr = Math.hypot(rx, rz) || 1; rx /= nr; rz /= nr;   // right = normalize(cross(f, up))
      const ux = -rz * fy, uy = rz * fx - rx * fz, uz = rx * fy;                       // up = cross(r, f)
      let dx = fx + (rx * Math.cos(a) + ux * Math.sin(a)) * q;
      let dy = fy + (0 * Math.cos(a) + uy * Math.sin(a)) * q;
      let dz = fz + (rz * Math.cos(a) + uz * Math.sin(a)) * q;
      const dl = Math.hypot(dx, dy, dz) || 1; dx /= dl; dy /= dl; dz /= dl;
      // wall occlusion against the shared collision BVH — mandatory before any hit counts
      let lim = range;
      if (solid) { _ov.set(ox, oy, oz); _dv.set(dx, dy, dz); const h = solid.ray(_ov, _dv, range); if (h) lim = Math.min(range, h.t); }
      let left = w.pen || 1, prevT = -1;
      const skip = new Set();
      while (left-- > 0) {
        const hit = this._pelletHit(ox, oy, oz, dx, dy, dz, lim, targets, skip);
        if (!hit) break;
        skip.add(hit.target.id);
        if (hit.t <= prevT) break;                         // penetration never doubles back
        prevT = hit.t;
        const dmg = damageAt(w, hit.t) * (hit.head ? FFA.hsMult : 1);
        const acc = tally.get(hit.target) || { dmg: 0, head: false, dist: hit.t };
        acc.dmg += dmg; acc.head ||= hit.head; acc.dist = Math.min(acc.dist, hit.t);
        tally.set(hit.target, acc);
      }
      // Reuse real spread and occlusion. Show up to three shotgun paths, giving
      // pellets that connected priority over misses. Stop at the last victim.
      if (ends.length < 3 || (prevT >= 0 && shownHits < 3)) {
        const t = prevT >= 0 ? prevT : lim;
        const end = { x: ox + dx * t, y: oy + dy * t, z: oz + dz * t };
        if (prevT >= 0) ends.splice(shownHits++, ends.length === 3 ? 1 : 0, end);
        else ends.push(end);
      }
    }
    return tally;
  }

  // Closest candidate for one pellet: every target's head sphere first (headshots must beat
  // the capsule that encloses it), then the bodies of targets whose heads were not hit.
  _pelletHit(ox, oy, oz, dx, dy, dz, lim, targets, skip) {
    let best = null;
    for (const t of targets) {
      if (skip.has(t.id)) continue;
      const th = raySphere(ox, oy, oz, dx, dy, dz, t.hx, t.hy, t.hz, t.hr);
      if (th !== null && th < lim && (!best || th < best.t)) best = { t: th, target: t, head: true };
    }
    for (const t of targets) {
      if (skip.has(t.id) || (best && best.target === t && best.head)) continue;
      const tb = rayCapsule(ox, oy, oz, dx, dy, dz, t.ax, t.ay, t.az, t.bx, t.by, t.bz, t.r);
      if (tb !== null && tb < lim && (!best || tb < best.t)) best = { t: tb, target: t, head: false };
    }
    return best;
  }

  // ---------- death, respawn, scoring ----------
  _dropLoot(victim) {
    const st = victim.state, own = victim.own;
    if (!st || !own || !own.size) { own?.clear(); victim.ammo = {}; return; }
    const guns = ORDER.filter(k => own.has(k)), items = [];
    for (let i = 0; i < guns.length; i++) {
      // fan multiple drops around the body so each gun can be seen and picked separately
      const a = guns.length > 1 ? (i / guns.length) * 6.283 + (victim.id % 11) * .37 : 0, r = guns.length > 1 ? .42 : 0;
      const item = { id: 'l' + (++this.lootSeq), w: ORDER.indexOf(guns[i]), x: st.x + Math.cos(a) * r, y: st.y, z: st.z + Math.sin(a) * r };
      this.loot.push(item);
      items.push({ id: item.id, w: item.w, x: item.x, y: item.y, z: item.z });
    }
    own.clear(); victim.ammo = {};
    this._bcast({ t: MSG.LOOT, items });
  }
  _kill(killer, victim, weapon, head, now) {
    victim.dead = true;
    victim.hp = 0;
    victim.reload = null;
    victim.preview = null;
    victim.respawnAt = now + FFA.respawnMs;
    if (victim.state) victim.state.flags |= F.DEAD;        // corpses fall over in every snapshot
    this._dropLoot(victim);                                // the victim's guns fall where they died
    const sc = this.scores.get(victim.id); if (sc) sc.d++;
    const kc = this.scores.get(killer.id); if (kc) kc.k++;
    this._bcast({
      t: MSG.KILL, k: killer.id, v: victim.id, w: weapon, head: !!head,
      kn: killer.name, vn: victim.name,
    });
    if (kc && kc.k >= FFA.killLimit) this._end(killer.id, now);
    else this._match(now);   // standings and K/D land on the same tick as the kill feed
  }
  _respawn(p, now) {
    // validated spawn assignment: the server picks the point farthest from live opponents,
    // breaking ties randomly so respawns are not biased towards the same slot.
    let best = p.spawn || 0, bestScore = -1;
    for (let i = 0; i < FFA.spawns.length; i++) {
      const s = FFA.spawns[i];
      let near = 1e9;
      for (const q of this.room.players.values()) if (q.id !== p.id && !q.dead && q.state) near = Math.min(near, Math.hypot(s.x - q.state.x, s.z - q.state.z));
      const score = Math.min(near, 60) + Math.random() * .01;
      if (score > bestScore) { bestScore = score; best = i; }
    }
    const s = FFA.spawns[best];
    p.spawn = best;
    p.dead = false; p.hp = FFA.health; p.respawnAt = 0;
    p.protectUntil = now + FFA.protectMs;
    const sidearm = ORDER[3];
    p.own = new Set([sidearm]); p.weapon = 3;
    p.ammo = { [sidearm]: { m: ARMS[sidearm].mag, r: ARMS[sidearm].res } };
    p.reload = null; p.nextFireAt = now; p.nextPickupAt = 0; p.nextOpenAt = 0; p.preview = null;
    const prevSeq = p.state ? p.state.seq : 0;
    p.state = {
      seq: prevSeq, x: s.x, y: s.y, z: s.z, yaw: s.yaw, pitch: 0, roll: 0,
      vx: 0, vy: 0, vz: 0, ph: 0, eye: STAND_EYE, lift: 0, dip: 0, slide: 0, flags: F.ON, weapon: 3,
    };
    p.stateAt = now;
    p.hist = [{ t: now, x: s.x, y: s.y, z: s.z, eye: STAND_EYE }];
    this._send(p, { t: MSG.RESPAWN, id: p.id, x: s.x, y: s.y, z: s.z, yaw: s.yaw, hp: FFA.health, protect: FFA.protectMs, weapon: 3, own: [3] });
    this._ammo(p);
  }
  standings() {
    const rows = [...this.scores.entries()].map(([id, s]) => {
      const p = this.room.players.get(id);
      return { id, n: p ? p.name : 'Player', k: s.k, d: s.d, at: p ? p.joinedAt : 0 };
    });
    rows.sort((a, b) => b.k - a.k || a.d - b.d || a.at - b.at);
    return rows;
  }
  _match(now) {
    // `ms` (not `t`) carries the remaining time — a second `t` key would clobber the type.
    this._bcast({ t: MSG.MATCH, ms: Math.max(0, this.endAt - now), over: 0, scores: this.standings() });
  }
  _end(winnerId, now) {
    if (this.over) return;
    this.over = true;
    const rows = this.standings();
    // No explicit winner (clock expired): the top of the standings takes it, ties broken by
    // fewer deaths and then by who joined first — the same order standings() already returns.
    this.winner = winnerId || (rows.length ? rows[0].id : 0);
    this._bcast({ t: MSG.MATCH, ms: 0, over: 1, winner: this.winner, scores: rows });
    // the room returns to the lobby so the host can run it again
    this.room.state = 'lobby';
    this.room.updatedAt = now;
    this.room.startAt = 0;
    this.chests = []; this.loot = [];
    for (const p of this.room.players.values()) {
      p.ready = false;
      if (p.preview) { p.preview = null; this._send(p, { t: MSG.OFFER, id: null }); }
    }
    const raw = JSON.stringify({ t: MSG.ROOM, room: this.mgr.view(this.room) });
    for (const p of this.room.players.values()) try { p.conn.send(raw); } catch { }
  }

  // 20 Hz room tick: reloads, respawns, the clock and the once-a-second standings push.
  tick() {
    if (!this.active || this.over) return;
    const now = this.now();
    for (const p of this.room.players.values()) {
      if (p.ammoPending && now >= p.nextRejectAt) this._ammo(p);
      const rl = p.reload;
      if (rl) {
        const name = ORDER[rl.w], arm = ARMS[name], am = p.ammo?.[name];
        if (!am) p.reload = null;
        else if (rl.shell) {
          let changed = false;
          while (now >= rl.next && am.m < arm.mag && am.r > 0) { am.m++; am.r--; rl.next += arm.rl * 1000; changed = true; }
          if (am.m >= arm.mag || am.r <= 0) p.reload = null;
          if (changed) this._ammo(p);
        } else if (now >= rl.end) {
          const n = Math.min(arm.mag - am.m, am.r); am.m += n; am.r -= n;
          p.reload = null; this._ammo(p);
        }
      }
      if (p.dead && now >= p.respawnAt) this._respawn(p, now);
    }
    if (now >= this.endAt) { this._end(0, now); return; }   // time expired: standings decide
    if (now >= this.nextMatchAt) { this.nextMatchAt = now + 1000; this._match(now); }
  }
}
