// WebSocket transport for the multiplayer client. Lobby messages are JSON, player states and
// snapshots are binary, and a 1 Hz ping keeps a smoothed round-trip time for the HUD. The
// socket knows nothing about rooms or avatars: it emits decoded messages and hands raw state
// packets to whoever is listening.
import { MP } from '../../shared/config.js';
import { MSG, BIN, decodeSnapshot, decodeShot } from '../../shared/protocol.js';

// Same origin when the game is served by the multiplayer server, localhost:8090 otherwise
// (tools/serve.mjs, the offline single file, a file:// open).
export function serverURL(host) {
  const h = host || (typeof location !== 'undefined' ? location.host : '') || 'localhost:8090';
  const scheme = typeof location !== 'undefined' && location.protocol === 'https:' ? 'wss' : 'ws';
  return `${scheme}://${h}${MP.PATH}?traces=1`;
}

export class MpNet {
  constructor(url) {
    this.url = url; this.ws = null; this.state = 'idle'; this.rtt = 0;
    this.h = new Map(); this.timer = 0; this.pid = 0; this.connecting = null; this.closing = false;
  }
  on(t, fn) { if (!this.h.has(t)) this.h.set(t, []); this.h.get(t).push(fn); }
  emit(t, m) { const l = this.h.get(t); if (l) for (const f of l) f(m); }
  get open() { return !!this.ws && this.ws.readyState === 1; }

  connect() {
    if (this.open) return Promise.resolve();
    if (this.connecting) return this.connecting;
    this.state = 'connecting'; this.closing = false;
    this.connecting = new Promise((res, rej) => {
      let ws;
      try { ws = new WebSocket(this.url); } catch (e) { this.state = 'closed'; rej(e); return; }
      ws.binaryType = 'arraybuffer'; this.ws = ws;
      const to = setTimeout(() => { try { ws.close(); } catch { } }, 7000);
      ws.onopen = () => { if (this.ws !== ws) return; clearTimeout(to); this.state = 'open'; this.connecting = null; this._ping(); res(); };
      ws.onmessage = e => { if (this.ws === ws) { this.lastRx = performance.now(); this._msg(e.data); } };
      ws.onerror = () => { };
      ws.onclose = e => {
        clearTimeout(to);
        if (this.ws !== ws) { rej(new Error('connection cancelled')); return; }
        const was = this.state; this.state = 'closed';
        this._stopPing(); this.connecting = null; this.ws = null;
        if (!this.closing) this.emit('_close', { code: e.code });
        if (was === 'connecting') rej(new Error('connection refused (' + e.code + ')'));
      };
    });
    return this.connecting;
  }

  _msg(data) {
    if (typeof data === 'string') {
      let m; try { m = JSON.parse(data); } catch { return; }
      if (!m || typeof m.t !== 'string') return;
      if (m.t === MSG.PONG && typeof m.c === 'number') {
        const r = performance.now() - m.c;
        this.rtt = this.rtt ? this.rtt * .75 + r * .25 : r;
      }
      this.emit(m.t, m);
    } else {
      const u8 = new Uint8Array(data);
      if (u8[0] === BIN.SHOT) { const sh = decodeShot(u8); if (sh) this.emit('shot', sh); return; }
      const s = decodeSnapshot(u8);
      if (s) this.emit('snap', s);
    }
  }

  _ping() {
    this._stopPing();
    this.lastRx = performance.now();
    this.timer = setInterval(() => {
      const c = performance.now();
      if (c - this.lastRx > MP.STALE_MS) {
        this.close(); this.emit('_close', { code: 1006 }); return;
      }
      this.send({ t: MSG.PING, id: ++this.pid, c });
    }, MP.PING_INTERVAL_MS);
  }
  _stopPing() { if (this.timer) { clearInterval(this.timer); this.timer = 0; } }

  send(obj) { if (this.open) try { this.ws.send(JSON.stringify(obj)); } catch { } }
  sendBin(bytes) { if (this.open) try { this.ws.send(bytes); } catch { } }
  close() {
    this.closing = true; this._stopPing(); this.connecting = null; this.state = 'closed';
    const ws = this.ws; this.ws = null;
    try { ws?.close(1000, 'bye'); } catch { }
  }
}
