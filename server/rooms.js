// Authoritative room and match bookkeeping for the FFA prototype: room codes, generated player
// ids, capacity, lobby ready states, host control, spawn assignment, state validation and
// snapshots. Transport (WebSocket framing, timers) lives in server/app.js; this module is pure
// enough to unit-test with fake connections.
import crypto from 'node:crypto';
import { MP, FFA, LIMITS, WORLD, STAND_EYE } from '../shared/config.js';
import { MSG, F, ERRORS, sanitizeName, sanitizeChar, sanitizeMood, sanitizeCode, encodeSnapshot } from '../shared/protocol.js';
import { validateState } from './validate.js';
import { Combat } from './combat.js';
import { loadWorld } from './world.js';
import { contact } from '../shared/contact.js';

const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O or 1/I
const send = (conn, raw) => { try { conn.send(raw); } catch { } };
const fail = (conn, code) => send(conn, JSON.stringify({ t: MSG.ERROR, code, message: ERRORS[code] || code }));

export class RoomManager {
  constructor({ now = () => Date.now(), maxRooms = MP.MAX_ROOMS, tickMs = MP.TICK_MS, epoch = Date.now(), worldRoot } = {}) {
    this.now = now; this.maxRooms = maxRooms; this.tickMs = tickMs; this.epoch = epoch;
    this.rooms = new Map(); this.liveIds = new Set(); this.tick = 0;
    this.tickTimes = new Map();
    this.nextId = crypto.randomInt(1, 0x7fffffff);
    this.solid = null;
    // World collision for server-side hit detection and movement validation loads in the
    // background (~1 s on first boot); /health stays 503 and combat refuses shots until it is
    // ready so wall occlusion and collision checks are never skipped.
    this.world = loadWorld(worldRoot).then(s => this.solid = s).catch(e => { console.error('[mp] world collision failed:', e.message); return null; });
  }
  _newId() {
    for (let i = 0; i < 100000; i++) {
      this.nextId = (this.nextId + 1) >>> 0; if (this.nextId === 0) continue;
      if (!this.liveIds.has(this.nextId)) { this.liveIds.add(this.nextId); return this.nextId; }
    }
    throw new Error('player id space exhausted');
  }
  _newCode() {
    for (let i = 0; i < 200; i++) {
      let c = ''; for (let k = 0; k < MP.CODE_LEN; k++) c += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
      if (!this.rooms.has(c)) return c;
    }
    throw new Error('room code space exhausted');
  }
  playerCount() { let n = 0; for (const r of this.rooms.values()) n += r.players.size; return n; }

  view(room) {
    return {
      code: room.code, game: FFA.id, state: room.state, host: room.hostId, max: room.max, mood: room.mood,
      canStart: this.canStart(room), reconnecting: room.away.size,
      players: [...room.players.values()].map(p => ({ id: p.id, name: p.name, char: p.char, ready: p.ready, host: p.id === room.hostId, spawn: p.spawn, ping: p.ping })),
    };
  }
  canStart(room) {
    if (room.state !== 'lobby' || room.away.size || room.players.size < FFA.minPlayers) return false;
    for (const p of room.players.values()) if (p.id !== room.hostId && !p.ready) return false;
    return true;
  }
  _broadcastRoom(room) {
    const raw = JSON.stringify({ t: MSG.ROOM, room: this.view(room) });
    for (const p of room.players.values()) send(p.conn, raw);
  }
  _welcome(conn, room, p) {
    send(conn, JSON.stringify({ t: MSG.WELCOME, id: p.id, token: p.token, room: this.view(room), epoch: this.epoch, tickMs: this.tickMs, now: this.now() }));
  }
  _add(conn, room, info) {
    const id = this._newId(), used = new Set([...room.players.values(), ...room.away.values()].map(p => p.spawn));
    let spawn = 0; while (used.has(spawn) && spawn < FFA.spawns.length) spawn++;
    const p = {
      id, name: sanitizeName(info.name), char: sanitizeChar(info.char), ready: false, spawn: Math.min(spawn, FFA.spawns.length - 1),
      ping: 0, conn, state: null, stateAt: 0, lastInputAt: 0, joinedAt: this.now(),
      token: info.resume ? crypto.randomBytes(24).toString('base64url') : undefined,
    };
    room.players.set(id, p); if (!room.hostId) room.hostId = id;
    conn.player = p; conn.room = room; room.updatedAt = this.now();
    return p;
  }

  create(conn, info = {}) {
    this.leave(conn, 'switched');
    if (this.rooms.size >= this.maxRooms) { fail(conn, 'SERVER_FULL'); return { ok: false, code: 'SERVER_FULL' }; }
    const now = this.now();
    const room = {
      code: this._newCode(), hostId: 0, state: 'lobby', mood: sanitizeMood(info.mood), max: Math.min(MP.MAX_PLAYERS, FFA.maxPlayers),
      createdAt: now, updatedAt: now, startAt: 0, players: new Map(), away: new Map(),
    };
    room.combat = new Combat(this, room);
    this.world.then(s => { if (s && room.combat) room.combat.solid = s; });
    this.rooms.set(room.code, room);
    const p = this._add(conn, room, info);
    this._welcome(conn, room, p); this._broadcastRoom(room);
    return { ok: true, room, player: p };
  }

  join(conn, code, info = {}) {
    code = sanitizeCode(code);
    if (code.length !== MP.CODE_LEN) { fail(conn, 'BAD_CODE'); return { ok: false, code: 'BAD_CODE' }; }
    const room = this.rooms.get(code);
    if (!room) { fail(conn, 'ROOM_NOT_FOUND'); return { ok: false, code: 'ROOM_NOT_FOUND' }; }
    if (conn.player && conn.room === room && room.players.has(conn.player.id)) { // already here: resync, keep id
      this._welcome(conn, room, conn.player); this._broadcastRoom(room); return { ok: true, room, player: conn.player };
    }
    if (room.state !== 'lobby') { fail(conn, 'MATCH_IN_PROGRESS'); return { ok: false, code: 'MATCH_IN_PROGRESS' }; }
    if (room.players.size + room.away.size >= room.max) { fail(conn, 'ROOM_FULL'); return { ok: false, code: 'ROOM_FULL' }; }
    this.leave(conn, 'switched');
    const p = this._add(conn, room, info);
    this._welcome(conn, room, p); this._broadcastRoom(room);
    return { ok: true, room, player: p };
  }

  setReady(conn, ready) {
    const p = conn.player, room = conn.room;
    if (!p || !room) { fail(conn, 'NOT_IN_ROOM'); return { ok: false, code: 'NOT_IN_ROOM' }; }
    if (room.state !== 'lobby') { fail(conn, 'NOT_LOBBY'); return { ok: false, code: 'NOT_LOBBY' }; }
    p.ready = !!ready; room.updatedAt = this.now(); this._broadcastRoom(room);
    return { ok: true };
  }

  start(conn) {
    const p = conn.player, room = conn.room;
    if (!p || !room) { fail(conn, 'NOT_IN_ROOM'); return { ok: false, code: 'NOT_IN_ROOM' }; }
    if (room.hostId !== p.id) { fail(conn, 'NOT_HOST'); return { ok: false, code: 'NOT_HOST' }; }
    if (room.state !== 'lobby') { fail(conn, 'NOT_LOBBY'); return { ok: false, code: 'NOT_LOBBY' }; }
    if (!this.canStart(room)) { fail(conn, 'NOT_READY'); return { ok: false, code: 'NOT_READY' }; }
    const now = this.now(); room.state = 'playing'; room.startAt = now; room.updatedAt = now;
    const players = [...room.players.values()];
    // Random distinct spawns every match: shuffle the validated spawn slots and deal them out.
    const slots = FFA.spawns.map((_, i) => i);
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = slots[i]; slots[i] = slots[j]; slots[j] = t; }
    for (const [index, q] of players.entries()) {
      q.spawn = slots[index]; // respawns in the previous round may have reused a slot
      const sp = FFA.spawns[q.spawn]; q.ready = true;
      q.state = { seq: 0, x: sp.x, y: sp.y, z: sp.z, yaw: sp.yaw, pitch: 0, roll: 0, vx: 0, vy: 0, vz: 0, ph: 0, eye: STAND_EYE, lift: 0, dip: 0, slide: 0, flags: F.ON, weapon: 3 };
      q.stateAt = now; q.lastInputAt = 0;
    }
    room.combat.start(players);
    const items = room.combat.items();
    const raw = JSON.stringify({
      t: MSG.START, game: FFA.id, room: room.code, mood: room.mood, epoch: this.epoch, tickMs: this.tickMs, now,
      players: players.map(q => ({ id: q.id, name: q.name, char: q.char, spawn: q.spawn })),
      chests: items.chests, loot: items.loot,
    });
    for (const q of players) send(q.conn, raw);
    return { ok: true };
  }

  // A state packet is accepted only when it passes validation and is not faster than the input cap.
  // Dead players' packets are ignored outright: the corpse pose the kill produced is what every
  // snapshot keeps relaying until the server respawns them.
  input(conn, state) {
    const p = conn.player, room = conn.room;
    if (!p || !room || room.state !== 'playing' || !state) return false;
    const now = this.now();
    if (p.dead) return false;
    if (now - p.lastInputAt < LIMITS.STATE_MIN_MS) return false;
    const prev = p.state, v = validateState(state, prev, p.stateAt, now, LIMITS, WORLD, this.solid);
    if (!v.ok) {
      p.lastReject = v.reason;
      if (v.reason === 'distance' || v.reason === 'bounds' || v.reason === 'collision') this._correct(p, prev);
      return false;
    }
    state.flags &= ~F.DEAD; state.weapon = p.weapon;
    let changed = false;
    for (const q of room.players.values()) if (q !== p && !q.dead && q.state) {
      if (contact(prev, state, state.flags & F.CROUCH, q.state, this.solid)) changed = true;
    }
    if (changed) this._correct(p, state);
    p.state = state; p.stateAt = now; p.lastInputAt = now;
    return true;
  }

  _correct(p, { x, y, z }) {
    send(p.conn, JSON.stringify({ t: MSG.CORRECT, x, y, z }));
  }

  // ---- Stage 4 combat dispatch (framing/rate limits live in app.js) ----
  fire(conn, frame) {
    const p = conn.player, room = conn.room;
    if (!p || !room || room.state !== 'playing') return false;
    room.combat.fire(p, frame);
    return true;
  }
  reload(conn, w) {
    const p = conn.player, room = conn.room;
    if (!p || !room || room.state !== 'playing') return false;
    room.combat.reload(p, w);
    return true;
  }
  setWeapon(conn, w) {
    const p = conn.player, room = conn.room;
    if (!p || !room || room.state !== 'playing') return false;
    room.combat.setWeapon(p, w);
    return true;
  }
  pickup(conn, id) {
    const p = conn.player, room = conn.room;
    if (!p || !room || room.state !== 'playing') return false;
    room.combat.pickup(p, id);
    return true;
  }
  open(conn, id) {
    const p = conn.player, room = conn.room;
    if (!p || !room || room.state !== 'playing') return false;
    room.combat.open(p, id);
    return true;
  }
  take(conn, id, swap) {
    const p = conn.player, room = conn.room;
    if (!p || !room || room.state !== 'playing') return false;
    room.combat.take(p, id, swap);
    return true;
  }
  cancel(conn, id) {
    const p = conn.player, room = conn.room;
    if (!p || !room || room.state !== 'playing') return false;
    room.combat.cancel(p, id);
    return true;
  }

  setPing(conn, rtt) { if (conn.player) conn.player.ping = Math.max(0, Math.min(65535, Math.round(rtt))); }

  // Build and broadcast one snapshot for every match in progress; advances the server tick.
  // The same 20 Hz beat drives combat: reloads finish, respawns land and the match clock
  // advances exactly when snapshots go out.
  broadcastSnapshots() {
    this.tick = (this.tick + 1) >>> 0; let sent = 0;
    const now = this.now();
    this.tickTimes.set(this.tick, now);
    if (this.tickTimes.size > Math.ceil(FFA.histMs / this.tickMs) + 2) this.tickTimes.delete(this.tickTimes.keys().next().value);
    for (const room of this.rooms.values()) {
      if (room.state !== 'playing') continue;
      room.combat?.tick();
      if (room.state !== 'playing') continue;
      const list = [];
      // Rewind to the poses peers actually received. Inputs between snapshots were never displayed.
      for (const p of room.players.values()) if (p.state) {
        room.combat.sample(p, now, p.state);
        list.push({ id: p.id, ping: p.ping, state: p.state });
      }
      if (!list.length) continue;
      const bytes = encodeSnapshot(this.tick, list);
      for (const p of room.players.values()) send(p.conn, bytes);
      sent++;
    }
    return sent;
  }
  // Lobby ping values come from server-side WebSocket pings; refresh lobby views about once a second.
  refreshLobbies() { for (const room of this.rooms.values()) if (room.state === 'lobby') this._broadcastRoom(room); }

  leave(conn, reason = 'left', reserve = false) {
    const p = conn.player, room = conn.room;
    conn.player = null; conn.room = null;
    if (!p || !room) return { ok: false };
    room.players.delete(p.id); room.updatedAt = this.now();
    if (!reserve && p.preview) p.preview = null;
    if (reserve && p.token) {
      p.conn = null; p.expires = room.updatedAt + MP.RESUME_MS;
      p.score = room.combat.scores.get(p.id); room.away.set(p.id, p);
    } else this.liveIds.delete(p.id);
    room.combat?.drop(p.id);
    if (!room.players.size && !room.away.size) { this.rooms.delete(room.code); return { ok: true, deleted: true }; }
    if (room.hostId === p.id) room.hostId = room.players.keys().next().value || 0;
    if (room.state === 'playing') {
      const raw = JSON.stringify({ t: MSG.PEER_LEAVE, id: p.id, name: p.name, reason });
      for (const q of room.players.values()) send(q.conn, raw);
      room.combat._match(this.now());
    } else this._broadcastRoom(room);
    return { ok: true };
  }
  disconnect(conn, reason = 'disconnected') { return this.leave(conn, reason, true); }

  expireReservations(now = this.now()) {
    for (const [code, room] of this.rooms) {
      for (const [id, p] of room.away) if (now >= p.expires) {
        room.away.delete(id); this.liveIds.delete(id);
      }
      if (!room.players.size && !room.away.size) this.rooms.delete(code);
    }
  }

  resume(conn, { code, id, token }) {
    const room = this.rooms.get(code), now = this.now();
    if (!conn.player && token && room?.players.get(id)?.token === token) return fail(conn, 'STILL_CONNECTED');
    const p = room?.away.get(id);
    if (conn.player || !p || !token || p.token !== token || now >= p.expires) return fail(conn, 'RESUME_EXPIRED');
    room.away.delete(id); room.players.set(id, p); room.updatedAt = now;
    if (!room.hostId) room.hostId = id;
    conn.room = room; conn.player = p; p.conn = conn; p.ping = 0;
    const playing = room.state === 'playing';
    if (playing) {
      room.combat.scores.set(id, p.score);
      p.stateAt = now; p.hist = []; p.lastInputAt = 0;
      room.combat.tick(); // finish any respawn or reload due during the outage
    } else p.ready = false;
    const items = playing ? room.combat.items() : { chests: [], loot: [] };
    // A player who dropped while a preview was open gets the same preview back, unless
    // someone else already took the item (or a respawn cleared it) during the outage.
    let offer = null;
    if (playing && p.preview && room.combat._item(p.preview.id)) {
      const chest = room.combat.chests.find(c => c.id === p.preview.id);
      offer = { id: p.preview.id, w: p.preview.w, own: room.combat.ownList(p), cap: FFA.carryLimit,
        src: chest ? 'chest' : 'loot', at: chest ? chest.name : null };
    } else p.preview = null;
    send(conn, JSON.stringify({ t: MSG.RESUMED, id, room: this.view(room), state: p.state,
      hp: p.hp, dead: p.dead, respawnMs: Math.max(0, p.respawnAt - now), fireSeq: p.fireSeq,
      reloadMs: p.reload ? Math.max(0, (p.reload.end ?? p.reload.next) - now) : 0,
      weapon: p.weapon, own: playing ? room.combat.ownList(p) : [], chests: items.chests, loot: items.loot, offer }));
    if (room.state === 'playing') {
      const raw = JSON.stringify({ t: MSG.PEER_BACK, player: { id, name: p.name, char: p.char, spawn: p.spawn } });
      for (const q of room.players.values()) if (q !== p) send(q.conn, raw);
      room.combat._ammo(p); room.combat._match(now);
    } else this._broadcastRoom(room);
  }

  prune(now = this.now()) {
    this.expireReservations(now);
    for (const [code, room] of this.rooms) {
      if (room.away.size) continue;
      if (room.state === 'lobby' && now - room.updatedAt > LIMITS.ROOM_IDLE_MS) {
        for (const q of room.players.values()) {
          this.liveIds.delete(q.id); q.conn.player = null; q.conn.room = null;
          send(q.conn, JSON.stringify({ t: MSG.ERROR, code: 'ROOM_EXPIRED', message: ERRORS.ROOM_EXPIRED }));
        }
        this.rooms.delete(code);
      }
    }
  }
}
