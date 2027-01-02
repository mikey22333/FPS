// Multiplayer server: one HTTP listener that serves the built game (public/) with a /health
// endpoint and accepts WebSocket clients on /ws. Room rules live in server/rooms.js; wire codec
// lives in shared/protocol.js. Importable from tests, and server/index.js runs it standalone.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { MP, FFA, LIMITS } from '../shared/config.js';
import { MSG, ERRORS, decodeInput, decodeFire, BIN } from '../shared/protocol.js';
import { RoomManager } from './rooms.js';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.bin': 'application/octet-stream', '.gz': 'application/gzip', '.glb': 'model/gltf-binary', '.mp3': 'audio/mpeg' };

export function createMpServer({ publicDir = path.join(ROOT, 'public'), tickMs = MP.TICK_MS, now = () => Date.now(), maxRooms = MP.MAX_ROOMS, serveStatic = true, tick = true, worldRoot } = {}) {
  const rooms = new RoomManager({ now, maxRooms, tickMs, worldRoot });
  const startedAt = now();
  const conns = new Set();
  const wss = new WebSocketServer({ noServer: true, maxPayload: MP.MAX_PAYLOAD, perMessageDeflate: false });

  const health = () => ({
    ok: !!rooms.solid, name: MP.NAME, version: MP.VERSION, game: FFA.id, maxPlayers: MP.MAX_PLAYERS,
    rooms: rooms.rooms.size, players: rooms.playerCount(), connections: conns.size,
    tick: rooms.tick, tickMs, uptime: Math.round((now() - startedAt) / 1000),
  });

  const json = (s, code, body) => { s.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); s.end(JSON.stringify(body)); };

  const httpServer = http.createServer((req, res) => {
    let url; try { url = new URL(req.url, 'http://x'); } catch { res.writeHead(400).end(); return; }
    if (req.method !== 'GET' && req.method !== 'HEAD') { json(res, 405, { ok: false, error: 'method not allowed' }); return; }
    if (url.pathname === MP.HEALTH_PATH) { json(res, rooms.solid ? 200 : 503, health()); return; }
    if (!serveStatic) { json(res, 404, { ok: false, error: 'not found' }); return; }
    let rel; try { rel = decodeURIComponent(url.pathname); } catch { res.writeHead(400).end(); return; }
    const file = path.join(publicDir, rel === '/' ? 'index.html' : rel);
    if (!path.resolve(file).startsWith(path.resolve(publicDir) + path.sep)) { res.writeHead(403).end('forbidden'); return; }
    fs.readFile(file, (err, buf) => {
      if (err) { res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('not found'); return; }
      res.writeHead(200, { 'content-type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', 'cache-control': 'no-store' });
      res.end(req.method === 'HEAD' ? undefined : buf);
    });
  });

  httpServer.on('upgrade', (req, socket, head) => {
    let pathname = ''; try { pathname = new URL(req.url, 'http://x').pathname; } catch { }
    if (pathname !== MP.PATH) { socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n'); socket.destroy(); return; }
    wss.handleUpgrade(req, socket, head, ws => wss.emit('connection', ws, req));
  });

  const fail = (conn, code) => conn.send(JSON.stringify({ t: MSG.ERROR, code, message: ERRORS[code] || code }));

  wss.on('connection', (ws, req) => {
    const conn = {
      traces: new URL(req.url, 'http://x').searchParams.get('traces') === '1',
      ws, player: null, room: null, pingAt: 0, tokens: LIMITS.MSG_BURST, refillAt: now(),
      send(raw) {
        if (ws.readyState !== ws.OPEN) return;
        if (ws.bufferedAmount > 512 * 1024) return ws.terminate();
        if (ws.bufferedAmount > 32 * 1024 && raw[0] === BIN.SNAPSHOT) return;
        ws.send(raw);
      },
    };
    conns.add(conn);

    // Token bucket for control frames; binary state packets are capped separately in RoomManager.input.
    const take = () => {
      const t = now(), refill = (t - conn.refillAt) / 1000 * LIMITS.MSG_RATE;
      if (refill > 0) { conn.tokens = Math.min(LIMITS.MSG_BURST, conn.tokens + refill); conn.refillAt = t; }
      if (conn.tokens < 1) return false;
      conn.tokens -= 1; return true;
    };

    ws.on('pong', () => { if (conn.pingAt) { rooms.setPing(conn, Math.max(0, now() - conn.pingAt)); conn.pingAt = 0; } });

    ws.on('message', (data, isBinary) => {
      if (isBinary) {
        if (!take()) return;
        // [0x10] movement state, [0x30] fire — both rate-limited here, combat adds its own
        // per-player fire token bucket and full validation inside RoomManager/Combat.
        const kind = data.length ? data[0] : 0;
        if (kind === BIN.FIRE) {
          const frame = decodeFire(data);
          if (frame) rooms.fire(conn, frame);
          return;
        }
        const state = decodeInput(data);
        if (state) rooms.input(conn, state);
        return;
      }
      if (!take()) return;
      let msg; try { msg = JSON.parse(data.toString('utf8')); } catch { fail(conn, 'BAD_MESSAGE'); return; }
      if (!msg || typeof msg !== 'object' || typeof msg.t !== 'string') { fail(conn, 'BAD_MESSAGE'); return; }
      const info = { name: msg.name, char: msg.char, mood: msg.mood, resume: msg.resume === true };
      switch (msg.t) {
        case MSG.CREATE: rooms.create(conn, info); break;
        case MSG.JOIN: rooms.join(conn, msg.code, info); break;
        case MSG.RESUME: rooms.resume(conn, msg); break;
        case MSG.READY: rooms.setReady(conn, !!msg.ready); break;
        case MSG.START: rooms.start(conn); break;
        case MSG.LEAVE: rooms.leave(conn, 'left'); break;
        case MSG.RELOAD: rooms.reload(conn, Number(msg.w)); break;
        case MSG.WEAPON: rooms.setWeapon(conn, Number(msg.w)); break;
        case MSG.PICKUP: rooms.pickup(conn, msg.id); break;
        case MSG.OPEN: rooms.open(conn, msg.id); break;
        case MSG.TAKE: rooms.take(conn, msg.id, msg.swap); break;
        case MSG.CANCEL: rooms.cancel(conn, msg.id); break;
        case MSG.PING:
          // Client clock stamp is echoed untouched; the client measures RTT, the server only measures its own ping RTT.
          conn.send(JSON.stringify({ t: MSG.PONG, id: msg.id ?? null, c: typeof msg.c === 'number' ? msg.c : null, now: now() }));
          break;
        default: fail(conn, 'UNKNOWN_TYPE');
      }
    });

    ws.on('close', () => { rooms.disconnect(conn, 'disconnected'); conns.delete(conn); });
    ws.on('error', () => { try { ws.terminate(); } catch { } });
  });

  let tickTimer = null, beatTimer = null, beats = 0;
  if (tick) {
    // Anchor the schedule to monotonic time so timer rounding doesn't accumulate.
    let due = performance.now() + tickMs;
    const beat = () => {
      rooms.broadcastSnapshots();
      const t = performance.now();
      due = Math.max(due + tickMs, t + tickMs / 2);
      tickTimer = setTimeout(beat, due - t);
    };
    tickTimer = setTimeout(beat, tickMs);
    const beatMs = Math.max(250, Math.round(MP.HEARTBEAT_MS));
    beatTimer = setInterval(() => {
      const t = now();
      for (const conn of conns) {
        if (conn.pingAt) {
          if (t - conn.pingAt >= MP.STALE_MS) conn.ws.terminate();
          continue;
        }
        conn.pingAt = t; try { conn.ws.ping(); } catch { }
      }
      rooms.expireReservations(t); rooms.refreshLobbies();
      if (++beats % 30 === 0) rooms.prune(t);
    }, beatMs);
  }

  return {
    http: httpServer, wss, rooms, health,
    listen(port = 0, host = '0.0.0.0') { return new Promise((resolve, reject) => { httpServer.once('error', reject); httpServer.listen(port, host, () => { httpServer.off('error', reject); resolve(httpServer.address()); }); }); },
    close() {
      if (tickTimer) clearTimeout(tickTimer); if (beatTimer) clearInterval(beatTimer); tickTimer = beatTimer = null;
      for (const conn of conns) { try { conn.ws.terminate(); } catch { } }
      conns.clear();
      return Promise.all([
        new Promise(r => wss.close(() => r())),
        new Promise(r => { if (!httpServer.listening) { r(); return; } httpServer.close(() => r()); httpServer.closeAllConnections?.(); }),
      ]).then(() => undefined);
    },
  };
}
