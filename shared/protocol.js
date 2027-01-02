// Compact wire protocol for multiplayer: JSON for lobby/control, binary for movement and shots.
import { MP, FFA } from './config.js';

export const MSG = Object.freeze({
  CREATE: 'create', JOIN: 'join', READY: 'ready', LEAVE: 'leave', PING: 'ping',
  WELCOME: 'welcome', ROOM: 'room', START: 'start', PEER_LEAVE: 'peer_leave', PONG: 'pong', ERROR: 'error',
  RESUME: 'resume', RESUMED: 'resumed', PEER_BACK: 'peer_back', CORRECT: 'correct',
  // Stage 4 combat (JSON control messages; shots themselves are binary)
  RELOAD: 'reload', WEAPON: 'weapon', KILL: 'kill', DMG: 'dmg', RESPAWN: 'respawn',
  AMMO: 'ammo', MATCH: 'match', REJECT: 'reject',
  // FFA loot: weapon chests, dropped guns and pickups. PICKUP is the legacy no-preview
  // take used by older clients; OPEN shows a preview (OFFER), TAKE confirms it with an
  // optional swapped-out gun, CANCEL dismisses it.
  PICKUP: 'pickup', LOOT: 'loot', TAKEN: 'taken',
  OPEN: 'open', OFFER: 'offer', TAKE: 'take', CANCEL: 'cancel',
});
export const BIN = Object.freeze({ INPUT: 0x10, SNAPSHOT: 0x20, FIRE: 0x30, SHOT: 0x31 });
// State flags bitfield
// ADS and RELOAD are visual pose hints only; combat still uses its own validated state.
export const F = Object.freeze({ ON: 1, CROUCH: 2, SPRINT: 4, SLIDE: 8, DEAD: 16, ADS: 32, RELOAD: 64 });

export const ERRORS = Object.freeze({
  BAD_MESSAGE: 'The server could not read that request.',
  BAD_CODE: 'Enter the 4-character room code.',
  ROOM_NOT_FOUND: 'No room with that code. Check the code and try again.',
  ROOM_FULL: 'That room is full (10 players).',
  MATCH_IN_PROGRESS: 'That match has already started. Wait for it to finish or create a new room.',
  NOT_IN_ROOM: 'You are not in a room.',
  NOT_HOST: 'Only the host can start the match.',
  NOT_READY: 'Everyone needs to be ready before the match starts.',
  NOT_LOBBY: 'The match has already started.',
  SERVER_FULL: 'The server has too many open rooms right now. Try again later.',
  ROOM_EXPIRED: 'The room closed after being idle.',
  RESUME_EXPIRED: 'The room or reconnect window has expired.',
  STILL_CONNECTED: 'Waiting for the old connection to close.',
  UNKNOWN_TYPE: 'Unknown request.',
});

// Binary layout: [u8 type][u32 seq][state...] for input; [u8 type][u32 tick][u16 count][player...] for snapshots.
// state = f32 x,y,z | f32 yaw,pitch,roll | i16 vx,vy,vz (m/s * 1000) | f32 ph,eye,lift,dip,slide | u8 flags | u8 weapon
const STATE_BYTES = 52, INPUT_BYTES = 5 + STATE_BYTES, SNAP_HEAD = 7, SNAP_PLAYER = 8 + STATE_BYTES + 2;

const view = buf => buf instanceof DataView ? buf : ArrayBuffer.isView(buf) ? new DataView(buf.buffer, buf.byteOffset, buf.byteLength) : new DataView(buf);
const fin = v => typeof v === 'number' && Number.isFinite(v) ? v : 0;
const i16 = v => Math.max(-32768, Math.min(32767, Math.round(fin(v) * 1000)));

function writeState(dv, o, s) {
  dv.setFloat32(o, fin(s.x), true); dv.setFloat32(o + 4, fin(s.y), true); dv.setFloat32(o + 8, fin(s.z), true);
  dv.setFloat32(o + 12, fin(s.yaw), true); dv.setFloat32(o + 16, fin(s.pitch), true); dv.setFloat32(o + 20, fin(s.roll), true);
  dv.setInt16(o + 24, i16(s.vx), true); dv.setInt16(o + 26, i16(s.vy), true); dv.setInt16(o + 28, i16(s.vz), true);
  dv.setFloat32(o + 30, fin(s.ph), true); dv.setFloat32(o + 34, fin(s.eye), true); dv.setFloat32(o + 38, fin(s.lift), true);
  dv.setFloat32(o + 42, fin(s.dip), true); dv.setFloat32(o + 46, fin(s.slide), true);
  dv.setUint8(o + 50, (s.flags | 0) & 0xff);
  dv.setUint8(o + 51, Math.max(0, Math.min(3, (s.weapon ?? 3) | 0)));   // ORDER index; unset -> pistol (3)
}
function readState(dv, o) {
  const w = dv.getUint8(o + 51);
  return {
    x: dv.getFloat32(o, true), y: dv.getFloat32(o + 4, true), z: dv.getFloat32(o + 8, true),
    yaw: dv.getFloat32(o + 12, true), pitch: dv.getFloat32(o + 16, true), roll: dv.getFloat32(o + 20, true),
    vx: dv.getInt16(o + 24, true) / 1000, vy: dv.getInt16(o + 26, true) / 1000, vz: dv.getInt16(o + 28, true) / 1000,
    ph: dv.getFloat32(o + 30, true), eye: dv.getFloat32(o + 34, true), lift: dv.getFloat32(o + 38, true),
    dip: dv.getFloat32(o + 42, true), slide: dv.getFloat32(o + 46, true), flags: dv.getUint8(o + 50),
    weapon: w <= 3 ? w : 3,
  };
}

export function encodeInput(s) {
  const ab = new ArrayBuffer(INPUT_BYTES), dv = new DataView(ab);
  dv.setUint8(0, BIN.INPUT); dv.setUint32(1, s.seq >>> 0, true); writeState(dv, 5, s);
  return new Uint8Array(ab);
}
export function decodeInput(buf) {
  let dv; try { dv = view(buf); } catch { return null; }
  if (dv.byteLength !== INPUT_BYTES || dv.getUint8(0) !== BIN.INPUT) return null;
  const seq = dv.getUint32(1, true), st = readState(dv, 5); st.seq = seq; return st;
}

// players: [{ id, ping, state }]
export function encodeSnapshot(tick, players) {
  const n = players.length, ab = new ArrayBuffer(SNAP_HEAD + n * SNAP_PLAYER), dv = new DataView(ab);
  dv.setUint8(0, BIN.SNAPSHOT); dv.setUint32(1, tick >>> 0, true); dv.setUint16(5, n, true);
  let o = SNAP_HEAD;
  for (const p of players) {
    dv.setUint32(o, p.id >>> 0, true); dv.setUint32(o + 4, p.state.seq >>> 0, true); writeState(dv, o + 8, p.state);
    dv.setUint16(o + 8 + STATE_BYTES, Math.max(0, Math.min(65535, Math.round(fin(p.ping)))), true); o += SNAP_PLAYER;
  }
  return new Uint8Array(ab);
}
export function decodeSnapshot(buf) {
  let dv; try { dv = view(buf); } catch { return null; }
  if (dv.byteLength < SNAP_HEAD || dv.getUint8(0) !== BIN.SNAPSHOT) return null;
  const tick = dv.getUint32(1, true), n = dv.getUint16(5, true);
  if (dv.byteLength !== SNAP_HEAD + n * SNAP_PLAYER) return null;
  const players = []; let o = SNAP_HEAD;
  for (let i = 0; i < n; i++) {
    const id = dv.getUint32(o, true), seq = dv.getUint32(o + 4, true), state = readState(dv, o + 8); state.seq = seq;
    players.push({ id, ping: dv.getUint16(o + 8 + STATE_BYTES, true), state }); o += SNAP_PLAYER;
  }
  return { tick, players };
}

// ---- Stage 4 combat frames ----
// Fire: [u8 0x30][u32 snapshot tick][f32 origin xyz][f32 dir xyz][u8 weapon][u8 ads][u8 heat][u32 seq]
// The tick is the client's echo of a server snapshot counter — never a client clock — so the
// server can clamp lag compensation to its own rewind window. 36 bytes per shot.
export const FIRE_BYTES = 36;
export function encodeFire(f) {
  const ab = new ArrayBuffer(FIRE_BYTES), dv = new DataView(ab);
  dv.setUint8(0, BIN.FIRE); dv.setUint32(1, f.tick >>> 0, true);
  dv.setFloat32(5, fin(f.x), true); dv.setFloat32(9, fin(f.y), true); dv.setFloat32(13, fin(f.z), true);
  dv.setFloat32(17, fin(f.dx), true); dv.setFloat32(21, fin(f.dy), true); dv.setFloat32(25, fin(f.dz), true);
  dv.setUint8(29, Math.max(0, Math.min(3, (f.weapon ?? 3) | 0)));
  dv.setUint8(30, Math.max(0, Math.min(255, Math.round(fin(f.ads) * 255))));
  dv.setUint8(31, Math.max(0, Math.min(255, Math.round(fin(f.heat) * 100))));
  dv.setUint32(32, f.seq >>> 0, true);
  return new Uint8Array(ab);
}
export function decodeFire(buf) {
  let dv; try { dv = view(buf); } catch { return null; }
  if (dv.byteLength !== FIRE_BYTES || dv.getUint8(0) !== BIN.FIRE) return null;
  const f = {
    tick: dv.getUint32(1, true),
    x: dv.getFloat32(5, true), y: dv.getFloat32(9, true), z: dv.getFloat32(13, true),
    dx: dv.getFloat32(17, true), dy: dv.getFloat32(21, true), dz: dv.getFloat32(25, true),
    weapon: dv.getUint8(29), ads: dv.getUint8(30) / 255, heat: dv.getUint8(31) / 100,
    seq: dv.getUint32(32, true),
  };
  for (const k of ['x', 'y', 'z', 'dx', 'dy', 'dz']) if (!Number.isFinite(f[k])) return null;
  return f;
}

// Confirmed shot: [u8 0x31][u32 src][u8 weapon][i8 dir xyz][u8 flags][u8 n] then n x
// [u32 victim][u8 dmg][u8 hp after][u8 flags (bit0 head)][u8 distance/2 m].
// New observers optionally receive 1–3 world-space pellet endpoints (f32 xyz) after the hits.
export function encodeShot(s) {
  const n = Math.min(4, s.hits.length), paths = Math.min(3, s.ends?.length || 0);
  const ab = new ArrayBuffer(11 + n * 8 + paths * 12), dv = new DataView(ab);
  dv.setUint8(0, BIN.SHOT); dv.setUint32(1, s.src >>> 0, true); dv.setUint8(5, Math.max(0, Math.min(3, (s.weapon ?? 3) | 0)));
  const q = v => Math.max(-127, Math.min(127, Math.round(fin(v) * 127)));
  dv.setInt8(6, q(s.dx)); dv.setInt8(7, q(s.dy)); dv.setInt8(8, q(s.dz));
  dv.setUint8(9, (s.head ? 1 : 0) | (s.flags || 0)); dv.setUint8(10, n);
  let o = 11;
  for (let i = 0; i < n; i++) {
    const h = s.hits[i];
    dv.setUint32(o, h.id >>> 0, true);
    dv.setUint8(o + 4, Math.max(0, Math.min(255, Math.round(fin(h.dmg)))));
    dv.setUint8(o + 5, Math.max(0, Math.min(255, Math.round(fin(h.hp)))));
    dv.setUint8(o + 6, h.head ? 1 : 0);
    dv.setUint8(o + 7, Math.max(0, Math.min(255, Math.round(fin(h.dist) / 2))));
    o += 8;
  }
  for (let i = 0; i < paths; i++, o += 12) {
    const p = s.ends[i];
    dv.setFloat32(o, p.x, true); dv.setFloat32(o + 4, p.y, true); dv.setFloat32(o + 8, p.z, true);
  }
  return new Uint8Array(ab);
}
export function decodeShot(buf) {
  let dv; try { dv = view(buf); } catch { return null; }
  if (dv.byteLength < 11 || dv.getUint8(0) !== BIN.SHOT) return null;
  const n = dv.getUint8(10);
  const paths = (dv.byteLength - 11 - n * 8) / 12;
  if (n > 4 || !Number.isInteger(paths) || paths < 0 || paths > 3) return null;
  const s = {
    src: dv.getUint32(1, true), weapon: dv.getUint8(5),
    dx: dv.getInt8(6) / 127, dy: dv.getInt8(7) / 127, dz: dv.getInt8(8) / 127,
    flags: dv.getUint8(9), head: !!(dv.getUint8(9) & 1), hits: [], ends: [],
  };
  let o = 11;
  for (let i = 0; i < n; i++) {
    s.hits.push({ id: dv.getUint32(o, true), dmg: dv.getUint8(o + 4), hp: dv.getUint8(o + 5), head: !!(dv.getUint8(o + 6) & 1), dist: dv.getUint8(o + 7) * 2 });
    o += 8;
  }
  for (let i = 0; i < paths; i++, o += 12) {
    const x = dv.getFloat32(o, true), y = dv.getFloat32(o + 4, true), z = dv.getFloat32(o + 8, true);
    if (![x, y, z].every(Number.isFinite)) return null;
    s.ends.push({ x, y, z });
  }
  return s;
}

export function sanitizeName(raw, max = MP.NAME_MAX) {
  const s = String(raw ?? '').replace(/[\u0000-\u001f\u007f-\u009f]/g, '').replace(/\s+/g, ' ').trim();
  return Array.from(s).slice(0, max).join('') || 'Player';
}
export function sanitizeChar(raw) { const s = String(raw ?? '').toLowerCase(); return /^[a-z0-9_]{1,24}$/.test(s) ? s : 'swat'; }
export function sanitizeCode(raw) { return String(raw ?? '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, MP.CODE_LEN); }
export function sanitizeMood(raw) { return FFA.moods.includes(raw) ? raw : FFA.defaultMood; }
