// Multiplayer session: owns the WebSocket, the lobby UI, the match lifecycle and the movement
// state uplink. game.js calls sync(dt) once per simulated frame while an FFA match runs; the
// lobby is plain DOM inside the shared signboard (the #mp sheet).
//
// Stage 4 combat: every number the server owns arrives as an event — ammo, damage, kills,
// respawns, standings, the match clock — and the client only sends intent (fire, reload,
// weapon select). Local firing still plays its sound, recoil and view-model animation at
// once; hit markers appear only when the server's confirmed SHOT frame comes back.
import * as THREE from 'three';
import { MP, FFA } from '../../shared/config.js';
import { MSG, F, encodeInput, encodeFire, sanitizeCode } from '../../shared/protocol.js';
import { ORDER, ARMS } from '../weapons.js';
import { MpNet, serverURL } from './net.js';
import { Remotes } from './remote.js';
import { contact } from '../../shared/contact.js';
import { HT, HC } from '../player.js';

const $ = s => document.querySelector(s);
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const mmss = ms => { const t = Math.max(0, Math.ceil(ms / 1000)); return `${(t / 60) | 0}:${String(t % 60).padStart(2, '0')}`; };

export class MpSession {
  constructor(G) {
    this.G = G;
    this.net = null;
    this.retry = null; this.token = null; this.before = new THREE.Vector3();
    this.remotes = new Remotes(G);
    this.id = 0; this.room = null; this.info = null; this.playing = false;
    this.spawn = null; this.mood = null; this.seq = 0; this.sendT = 0; this.statT = 0;
    this.lag = 0; this.jit = 0;   // dev hooks: milliseconds of artificial latency for tests
    // combat state
    this.lastTick = 0;            // newest server snapshot tick (echoed in every FIRE frame)
    this.fireSeq = 0;
    this.dead = false; this.respawnAt = 0;
    this.ms = FFA.timeLimit * 1000; this.scores = [];
    this.wantW = -1; this.wantAt = 0; this.resyncW = false;
    // FFA loot preview: the server offers one gun (OFFER) before anything is equipped.
    this.offer = null;            // { id, w, own, cap, src, at }
    this.e = {
      status: $('#mp-status'), room: $('#mp-room'), rcode: $('#mp-rcode'), list: $('#mp-list'),
      ready: $('#mp-ready'), start: $('#mp-start'), code: $('#mp-code'), name: $('#mp-name'),
      server: $('#mp-server'), stat: $('#mpstat'),
    };
    this.e.name.value = localStorage.getItem('sgfps.mpname') || 'Player';
    this.e.server.value = location.host || 'localhost:8090';
    this.e.code.addEventListener('input', () => { this.e.code.value = sanitizeCode(this.e.code.value); });
    this.e.code.addEventListener('keydown', e => { if (e.key === 'Enter') this.join(); });
    $('#mp-create').addEventListener('click', () => this.create());
    $('#mp-join').addEventListener('click', () => this.join());
    this.e.ready.addEventListener('click', () => this.toggleReady());
    this.e.start.addEventListener('click', () => this.net?.send({ t: MSG.START }));
    $('#mp-back').addEventListener('click', () => this.close());
    $('#of-acts')?.addEventListener('click', e => {
      const b = e.target.closest('button[data-act]'); if (!b || !this.offer) return;
      const act = b.dataset.act;
      if (act === 'take') this.takeItem(this.offer.id);
      else if (act === 'swap') this.takeItem(this.offer.id, Number(b.dataset.swap));
      else if (act === 'cancel') this.cancelOffer();
    });
    this.render();
  }

  // ---------- loot preview overlay ----------
  // Opening a chest or dropped gun only asks the server for a preview. The overlay lists the
  // offered gun's stats and the carried guns; nothing is equipped until the player confirms.
  _offer(m) {
    if (!this.playing) return;
    if (!m) return;
    if (m.id == null) { this._closeOffer(false); return; }
    if (this.dead || this.G.state !== 'play') {
      if (this.net?.open) this.net.send({ t: MSG.CANCEL, id: m.id });
      return;
    }
    const o = this.offer;
    if (o && o.id === m.id) {
      // a refreshed offer (e.g. after a refused swap) keeps the overlay open
      o.w = m.w; o.own = Array.isArray(m.own) ? m.own : o.own; o.cap = m.cap || o.cap;
      o.src = m.src || o.src; o.at = m.at ?? o.at;
    } else {
      this.offer = { id: m.id, w: m.w, own: Array.isArray(m.own) ? m.own : [], cap: m.cap || FFA.carryLimit, src: m.src || 'chest', at: m.at || null };
    }
    this._drawOffer();
    this.G.hud?.ask();
    this.G.onOffer?.(true);
  }
  // relock=false for closes the player did not trigger (server CANCEL, death, match end): the
  // mouse is only grabbed again after a user action, so the browser accepts the lock request.
  _closeOffer(relock = true) {
    if (!this.offer) return;
    this.offer = null;
    const el = $('#offer'); if (el) el.hidden = true;
    this.G.onOffer?.(false, relock);
  }
  _drawOffer() {
    const o = this.offer, el = $('#offer'); if (!o || !el) return;
    const A = this.G.arms, w = ARMS[ORDER[o.w]]; if (!w) { this._closeOffer(); return; }
    const esc2 = esc;
    const own = [...new Set(o.own)].filter(i => ORDER[i]).sort((a, b) => a - b);
    const cap = o.cap > 0 ? o.cap : FFA.carryLimit;
    const full = own.length >= cap, owned = own.includes(o.w), name = w.n;
    $('#of-kind').textContent = o.src === 'loot' ? 'Dropped weapon' : o.at ? `Weapon chest · ${o.at}` : 'Weapon chest';
    $('#of-name').textContent = name;
    $('#of-by').textContent = `Dept. of ${w.by}`;
    const stat = (k, v, u = '') => `<div><dt>${k}</dt><dd>${v}${u ? `<small>${u}</small>` : ''}</dd></div>`;
    const dmg = w.pel ? `${w.dmg} × ${w.pel}` : `${w.dmg}`;
    $('#of-stats').innerHTML = [
      stat('Damage', dmg, w.pel ? 'pellets' : w.scope ? 'per round' : ''),
      stat('Fire rate', `${w.rpm}`, 'rpm'),
      stat('Magazine', `${w.mag}`),
      stat('Reserve', `${w.res}`),
      stat('Reload', `${w.shell ? w.rl.toFixed(2) + ' s / shell' : w.rl.toFixed(2).replace(/0$/, '') + ' s'}`),
      stat('Falloff', `${w.full}–${w.fade}`, 'm'),
    ].join('');
    $('#of-carry').innerHTML = `<div class="of-cap"><span>Carried</span><b>${own.length}<small>/${cap}</small></b></div><div class="of-slots">${own.map(i => {
      const k = ORDER[i], c = ARMS[k];
      return `<span class="of-slot${A?.cur === k ? ' on' : ''}"><kbd>${i + 1}</kbd><b>${esc2(c.n)}</b><small>${c.dmg}${c.pel ? '×' + c.pel : ''} dmg · ${c.rpm} rpm</small></span>`;
    }).join('') || '<span class="of-slot">Empty</span>'}</div>`;
    const note = $('#of-note'), acts = $('#of-acts'), keys = $('#of-keys');
    if (owned) {
      note.textContent = `Already carried — taking this restocks its magazine and reserve ammo.`;
      acts.innerHTML = `<button type="button" class="go" id="of-take" data-act="take"><kbd>E</kbd> Restock ${esc2(name)}</button><button type="button" class="of-alt" id="of-cancel" data-act="cancel">Leave it</button>`;
      keys.innerHTML = `<kbd>E</kbd> restock · <kbd>Esc</kbd> leave it`;
    } else if (!full) {
      note.textContent = `New weapon — it joins your loadout with a full magazine and is equipped right away.`;
      acts.innerHTML = `<button type="button" class="go" id="of-take" data-act="take"><kbd>E</kbd> Take ${esc2(name)}</button><button type="button" class="of-alt" id="of-cancel" data-act="cancel">Leave it</button>`;
      keys.innerHTML = `<kbd>E</kbd> take · <kbd>Esc</kbd> leave it`;
    } else {
      note.textContent = `Inventory full — you already carry ${own.length} guns. Choose one to swap out; it drops at your feet.`;
      acts.innerHTML = own.map(i => {
        const k = ORDER[i], c = ARMS[k];
        return `<button type="button" class="of-swap" id="of-swap-${i}" data-act="swap" data-swap="${i}"><kbd>${i + 1}</kbd><span>Swap out <b>${esc2(c.n)}</b><small>${c.dmg}${c.pel ? '×' + c.pel : ''} dmg · ${c.rpm} rpm</small></span></button>`;
      }).join('') + `<button type="button" class="of-alt" id="of-cancel" data-act="cancel">Leave it</button>`;
      keys.innerHTML = `<kbd>1</kbd>–<kbd>4</kbd> swap out a carried gun · <kbd>Esc</kbd> leave it`;
    }
    el.hidden = false;
  }
  openItem(id) {
    if (!this.playing || this.retry || this.dead || !this.net?.open || this.offer) return;
    this.net.send({ t: MSG.OPEN, id });
  }
  takeItem(id, swap) {
    if (!this.playing || this.retry || this.dead || !this.net?.open) return;
    if (!this.offer || this.offer.id !== id) return;
    const m = { t: MSG.TAKE, id };
    if (swap !== undefined && swap !== null) m.swap = swap;
    this.net.send(m);
  }
  cancelOffer(send = true) {
    const o = this.offer; if (!o) return;
    if (send && this.playing && this.net?.open) this.net.send({ t: MSG.CANCEL, id: o.id });
    this._closeOffer();
  }
  // Keyboard shortcuts while the overlay is open (E/Enter confirms when there is room).
  offerPrimary() {
    const o = this.offer; if (!o) return;
    const own = o.own || [], owned = own.includes(o.w), full = own.length >= (o.cap || FFA.carryLimit);
    if (owned || !full) this.takeItem(o.id);
  }
  offerSlot(i) {
    const o = this.offer; if (!o) return;
    const own = o.own || [], owned = own.includes(o.w), full = own.length >= (o.cap || FFA.carryLimit);
    if (!owned && full) { if (own.includes(i)) this.takeItem(o.id, i); }
    else if (owned || !full) { if (i === o.w) this.offerPrimary(); }
  }

  // ---------- lobby ----------
  status(msg) { this.e.status.textContent = msg; }

  async open() {
    this.render();
    if (this.retry) return;
    const url = serverURL(this.e.server.value.trim());
    if (this.net?.url === url && this.net.open) { this.status('Connected.'); return; }
    if (this.net?.url === url && this.net.connecting) return this.net.connecting.catch(() => {});
    this.net?.close();
    this.status(`Connecting to ${url} …`);
    const net = this.net = new MpNet(url);
    this._bind(net);
    try {
      await net.connect();
      if (this.net === net) this.status('Connected. Create a room, or join one with its 4-character code.');
    } catch (e) {
      if (this.net === net) { this.net = null; this.status('Could not reach the server. Start it with "npm run mp" and check the address.'); }
    }
  }

  _bind(net) {
    net.on(MSG.WELCOME, m => { this.id = m.id; this.token = m.token; this.room = m.room; this.status(`In room ${m.room.code}.`); this.render(); });
    net.on(MSG.RESUMED, m => this._resumed(m));
    net.on(MSG.PEER_BACK, m => {
      if (this.playing) { this.remotes.meta.set(m.player.id, m.player); this.remotes._ensure(m.player); this._stat(); }
    });
    net.on(MSG.CORRECT, m => {
      if (!this.playing || this.dead || this.retry) return;
      const p = this.G.pl; p.p.set(m.x, m.y, m.z); p.v.x = p.v.z = 0;
    });
    net.on(MSG.ROOM, m => { this.room = m.room; this.render(); });
    net.on(MSG.START, m => this._start(m));
    net.on(MSG.PEER_LEAVE, m => { if (this.playing) this.remotes.remove(m.id); });
    net.on(MSG.ERROR, m => {
      if (this.retry) {
        if (m.code === 'STILL_CONNECTED') { net.close(); this._retry(net); }
        else this._lost('Room no longer available');
        return;
      }
      this.status(m.message || 'The server refused that.');
      if (m.code === 'ROOM_EXPIRED') { this.room = null; this.id = 0; this.token = null; this.render(); }
    });
    net.on('snap', s => {
      this.lastTick = s.tick;
      if (this.playing && this.G.arms) {
        // the server's weapon choice is authoritative: roll back a switch it refused or never saw
        const me = s.players.find(q => q.id === this.id);
        if (me) {
          const A = this.G.arms, sw = me.state.weapon | 0, lw = ORDER.indexOf(A.cur);
          if (sw === lw) { this.wantW = -1; this.resyncW = false; }
          else if (this.resyncW || (this.wantAt && performance.now() - this.wantAt > 800)) {
            this.resyncW = false; this.wantW = -1; A.pick(ORDER[sw] || ORDER[3], true);
          }
        }
      }
      if (!this.playing) return;
      const d = (this.lag || 0) + (this.jit ? Math.random() * this.jit : 0);
      const roster = this.remotes.meta;
      if (d > 0) setTimeout(() => { if (this.playing && roster === this.remotes.meta) this.remotes.push(s, performance.now()); }, d);
      else this.remotes.push(s, performance.now());
    });
    net.on('shot', s => this._shot(s));
    net.on(MSG.DMG, m => this._dmg(m));
    net.on(MSG.KILL, m => this._kill(m));
    net.on(MSG.RESPAWN, m => this._respawn(m));
    net.on(MSG.AMMO, m => this._ammo(m));
    net.on(MSG.MATCH, m => this._match(m));
    net.on(MSG.REJECT, m => this._reject(m));
    net.on(MSG.LOOT, m => { if (this.playing && Array.isArray(m.items)) this.G.loot?.addLoot(m.items); });
    net.on(MSG.TAKEN, m => this._taken(m));
    net.on(MSG.OFFER, m => this._offer(m));
    net.on(MSG.CANCEL, m => { if (this.offer && (!m || m.id == null || m.id === this.offer.id)) this._closeOffer(false); });
    net.on('_close', () => {
      if (this.net !== net) return;
      if (this.room && this.token) this._retry(net);
      else this._lost('Disconnected from the server.');
    });
  }

  _retry(net) {
    if (!this.retry) {
      this.retry = { attempt: 0, deadline: setTimeout(() => this._lost('Connection timed out'), MP.RESUME_MS) };
      this.status('Reconnecting …'); this.e.stat.textContent = 'Connection lost · reconnecting …';
      this.G.hud?.say('Connection lost', 'Reconnecting to your room …', MP.RESUME_MS / 1000);
    }
    const retry = this.retry;
    clearTimeout(retry.timer);
    retry.timer = setTimeout(async () => {
      try { await net.connect(); } catch { return; } // _close schedules the next attempt
      if (this.retry !== retry) return;
      net.send({ t: MSG.RESUME, code: this.room.code, id: this.id, token: this.token });
      retry.timer = setTimeout(() => { net.close(); this._retry(net); }, 3500);
    }, Math.min(2000, 300 * 2 ** retry.attempt++));
  }
  _cancelRetry() {
    clearTimeout(this.retry?.timer); clearTimeout(this.retry?.deadline); this.retry = null;
  }
  _lost(msg) {
    this._cancelRetry(); this.token = null; this.room = null; this.id = 0;
    this.net?.close(); this.render(); this.status(msg);
    if (this.playing) this._drop(msg);
  }
  _resumed(m) {
    if (!this.retry || this.id !== m.id) return;
    this.room = m.room; this.render(); this.status(`Reconnected to ${m.room.code}.`);
    if (m.room.state !== 'playing') {
      this._cancelRetry();
      if (this.playing) this._drop('Match ended while reconnecting');
      return;
    }
    // A start may have been sent just as the lobby socket dropped.
    if (!this.playing) this._start({ ...m.room, room: m.room.code });
    const p = this.G.pl, a = this.G.arms, s = m.state;
    this.seq = s.seq; this.fireSeq = m.fireSeq; this.lastTick = 0;
    this.dead = p.dead = m.dead; p.hp = m.hp; this.respawnAt = performance.now() + m.respawnMs;
    p.p.set(s.x, s.y, s.z); p.v.set(s.vx, s.vy, s.vz); p.yaw = s.yaw; p.pitch = s.pitch;
    p.on = !!(s.flags & F.ON); p.crouch = !!(s.flags & F.CROUCH); p.h = p.crouch ? HC : HT; p.eye = s.eye;
    p.slide = s.slide; p.lift = s.lift; p.dip = s.dip;
    const own = Array.isArray(m.own) ? m.own.map(i => ORDER[i]).filter(Boolean) : [];
    if (own.length) a.own = new Set(own);
    a.pick(ORDER[s.weapon] || ORDER[3], true); a.rest(); a.st = 'idle'; a.want = null; a.t = a.buf = 0;
    if (m.reloadMs) { a.st = 'reload'; a.ev = 0; a.rp = [0,0,0,0,0,0]; a.t = Math.max(0, a.w.rl - m.reloadMs / 1000); }
    this.wantAt = 0; this.resyncW = false; this.lastPickup = 0;
    this.remotes.setRoster(m.room.players, this.id);
    this._items(m);
    if (m.offer) this._offer(m.offer); else this._closeOffer(false);
    this._cancelRetry(); this._stat(); this.G.hud.say('Reconnected', `Room ${m.room.code}`, 1.5);
  }

  async create() {
    if (!await this._need()) return;
    this._remember();
    this.status('Creating a room …');
    this.net.send({ t: MSG.CREATE, resume: true, name: this.e.name.value, char: this.G.opt.char, mood: this.G.opt.mood });
  }
  async join() {
    const code = sanitizeCode(this.e.code.value);
    if (code.length !== MP.CODE_LEN) { this.status('Enter the 4-character room code.'); return; }
    if (!await this._need()) return;
    this._remember();
    this.status(`Joining ${code} …`);
    this.net.send({ t: MSG.JOIN, resume: true, code, name: this.e.name.value, char: this.G.opt.char, mood: this.G.opt.mood });
  }
  async _need() {
    if (this.retry) return false;
    await this.open();
    if (!this.net?.open) { this.status('Not connected to a server yet.'); return false; }
    return true;
  }
  _remember() { try { localStorage.setItem('sgfps.mpname', this.e.name.value.trim() || 'Player'); } catch { } }

  toggleReady() {
    const me = this.room?.players.find(p => p.id === this.id);
    if (!me || !this.net) return;
    this.net.send({ t: MSG.READY, ready: !me.ready });
  }

  render() {
    const r = this.room;
    this.e.room.hidden = !r;
    if (!r) return;
    if (this._last === JSON.stringify(r)) return;
    this._last = JSON.stringify(r);
    this.e.rcode.textContent = r.code;
    const me = r.players.find(p => p.id === this.id);
    this.e.list.innerHTML = r.players.map(p =>
      `<div class="row${p.id === this.id ? ' me' : ''}"><b>${esc(p.name)}</b>${p.host ? '<i class="h">host</i>' : ''}${p.ready ? '<i class="r">ready</i>' : ''}<span>${p.ping} ms</span></div>`).join('');
    const lobby = r.state === 'lobby';
    this.e.ready.hidden = !lobby || !me;
    this.e.ready.textContent = me?.ready ? 'Ready ✓' : 'Ready';
    this.e.ready.classList.toggle('on', !!me?.ready);
    this.e.start.hidden = !(lobby && me?.host);
    this.e.start.disabled = !r.canStart;
    this.e.start.textContent = r.reconnecting ? 'Waiting for reconnect …' : r.canStart ? 'Start match' : 'Waiting for everyone …';
  }

  // ---------- match ----------
  _start(m) {
    const me = m.players.find(p => p.id === this.id);
    if (!me) return;
    this._closeOffer(false);
    this.playing = true; this.info = m; this.mood = m.mood;
    this.spawn = FFA.spawns[me.spawn] || FFA.spawns[0];
    this.seq = 0; this.sendT = 0; this.statT = 0;
    this.lastTick = 0; this.fireSeq = 0; this.dead = false; this.respawnAt = 0;
    this.wantW = -1; this.wantAt = 0; this.resyncW = false; this.lastPickup = 0;
    this.ms = FFA.timeLimit * 1000;
    this.scores = m.players.map(p => ({ id: p.id, n: p.name, k: 0, d: 0 }));
    this.remotes.setRoster(m.players, this.id);
    this.e.stat.hidden = false;
    this.G.mpStart?.();
    this._items(m);
    this._stat();
    this._hud();
  }
  _items(m) { this.G.loot?.setSnapshot(Array.isArray(m?.chests) ? m.chests : [], Array.isArray(m?.loot) ? m.loot : []); }

  collide(p) {
    const latest = this.remotes.buf.at(-1);
    if (!latest || p.dead) return;
    for (const [id, q] of latest.m) if (id !== this.id && !(q.state.flags & F.DEAD)) {
      contact(this.before, p.p, p.crouch, q.state, this.G.solid);
    }
  }

  // Send the most recent pose, never a burst of old inputs after a stalled frame.
  sync(dt) {
    if (!this.playing || this.retry || !this.net?.open) return;
    this.sendT += dt;
    if (this.sendT >= 1 / MP.INPUT_HZ) { this.sendT %= 1 / MP.INPUT_HZ; this._send(); }
    const now = performance.now();
    this.remotes.step(dt, now);
    this.ms = Math.max(0, this.ms - dt * 1000);
    if ((this.statT -= dt) <= 0) { this.statT = .5; this._stat(); }
    this._hud();
  }

  _send() {
    const G = this.G, p = G.pl;
    if (!p) return;
    this.seq = (this.seq + 1) >>> 0;
    const wi = G.arms ? ORDER.indexOf(G.arms.cur) : -1;
    this.net.sendBin(encodeInput({
      seq: this.seq,
      x: p.p.x, y: p.p.y, z: p.p.z,
      yaw: p.yaw, pitch: p.pitch, roll: p.roll || 0,
      vx: p.v.x, vy: p.v.y, vz: p.v.z,
      ph: p.ph, eye: p.eye, lift: p.lift || 0, dip: p.dip || 0, slide: p.slide || 0,
      weapon: wi >= 0 ? wi : 3,
      flags: (p.on ? F.ON : 0) | (p.crouch ? F.CROUCH : 0) | (p.sprint ? F.SPRINT : 0) |
        (p.slide > 0 ? F.SLIDE : 0) | (p.dead ? F.DEAD : 0) |
        (G.arms?.a > .5 ? F.ADS : 0) | (G.arms?.st === 'reload' ? F.RELOAD : 0),
    }));
  }

  // ---------- combat uplink (called from Arsenal; a no-op outside an FFA match) ----------
  onFire(o, f, ads, heat) {
    if (!this.playing || this.retry || this.dead || this.offer || this.G.mode?.id !== 'ffa' || !this.net?.open) return;
    const A = this.G.arms;
    // Echo the pose actually displayed, up to the remaining rewind budget. A slow
    // link can consume that budget by itself; don't add interpolation age twice.
    const tick = this.remotes.renderTick || this.lastTick;
    const budget = Math.max(0, Math.round((FFA.rewindMaxMs - this.net.rtt) / MP.TICK_MS));
    const age = (this.lastTick - tick) >>> 0;
    const wi = ORDER.indexOf(A.cur);
    this.net.sendBin(encodeFire({
      tick: (this.lastTick - Math.min(age, budget)) >>> 0, x: o.x, y: o.y, z: o.z, dx: f.x, dy: f.y, dz: f.z,
      weapon: wi >= 0 ? wi : 3, ads, heat: heat || 0, seq: ++this.fireSeq,
    }));
  }
  onWeapon(w) {
    if (!this.playing || this.retry || this.offer || !this.net?.open) return;
    this.wantW = w; this.wantAt = performance.now();
    this.net.send({ t: MSG.WEAPON, w });
  }
  onReload(w) {
    if (!this.playing || this.retry || this.offer || !this.net?.open) return;
    this.net.send({ t: MSG.RELOAD, w });
  }
  pickup(id) { this.openItem(id); }

  // ---------- server events ----------
  // The local viewmodel already fired. Only other players need third-person effects.
  _shot(s) {
    if (!this.playing) return;
    const G = this.G;
    if (s.src === this.id) {
      if (s.hits.length) {
        const kill = s.hits.some(h => h.hp <= 0);
        G.hud?.hit(kill ? 2 : s.head ? 1 : 0);
        G.snd(kill ? 'kill' : s.head ? 'crit' : 'hit', { v: kill ? .5 : .42, j: 0 });
      }
      return;
    }
    const cur = this.remotes.cur.get(s.src), w = ARMS[ORDER[s.weapon] || ORDER[3]];
    if (G.state === 'play' && !G.mapOn && !this.retry) this.remotes.shot(s);
    if (cur && w?.snd?.length) G.snd(w.snd[0], { v: .9, rev: w.scope || w.pel ? .55 : .3, p: cur.p, max: 90 });
  }
  _dmg(m) {
    if (!this.playing) return;
    const G = this.G, p = G.pl; if (!p) return;
    p.hp = m.hp; p.hurtT = 0; p.shake = Math.min(1, p.shake + m.d * .016); G.taken += m.d;
    G.hud?.damage(new THREE.Vector3(m.x, m.y + 1.2, m.z));
    G.snd('hurt', { v: .75 });
  }
  _kill(m) {
    if (!this.playing) return;
    const G = this.G, w = ARMS[ORDER[m.w] || ORDER[3]];
    G.hud?.feed(`${m.k === this.id ? '<b>You</b>' : esc(m.kn)} <b>${esc(w?.n || '')}</b>${m.head ? ' ⌖' : ''} ${m.v === this.id ? '<b>You</b>' : esc(m.vn)}`);
    if (m.v === this.id) this._die(m);
  }
  _die(m) {
    const G = this.G, p = G.pl;
    this.dead = true; this.respawnAt = performance.now() + FFA.respawnMs;
    this._closeOffer(false);
    if (p) { p.dead = true; p.hp = 0; p.shake = Math.min(1, p.shake + .35); }
    G.snd('down', { v: .5, r: .6 });
    G.hud?.say('You were taken out', `by ${m.kn}${m.head ? ' · headshot' : ''}`, 2.2);
  }
  _respawn(m) {
    if (!this.playing || m.id !== this.id) return;
    const G = this.G, p = G.pl, A = G.arms;
    this.dead = false; this.respawnAt = 0;
    this._closeOffer(false);
    if (p) { p.dead = false; p.hp = m.hp; p.armor = 0; p.hurtT = 9; p.shake = 0; p.put(m.x, m.y + .1, m.z, m.yaw); }
    // Respawns restart with the pistol only (or whatever the server's RESPAWN payload lists).
    const own = Array.isArray(m.own) ? m.own.map(i => ORDER[i]).filter(Boolean) : ['pistol'];
    if (A) { A.reset({ own, first: ORDER[m.weapon] || 'pistol' }); A.off = false; }
    this.lastPickup = 0; this.wantAt = 0; this.resyncW = false;
    G.hud?.say('Respawned', 'pistol only · spawn protection active', 1.6);
  }
  _ammo(m) {
    if (!this.playing) return;
    const A = this.G.arms; if (!A || !Array.isArray(m.list)) return;
    // The server lists exactly the guns this player owns; reconcile the local inventory with it.
    const own = new Set();
    for (const [i, mm, rr] of m.list) {
      const k = ORDER[i], w = ARMS[k];
      if (!w) continue;
      own.add(k);
      if (!A.am[k]) A.am[k] = { m: ARMS[k].mag, r: ARMS[k].res };
      A.am[k].m = mm; A.am[k].r = rr;
    }
    let changed = own.size !== A.own.size;
    if (!changed) for (const k of own) if (!A.own.has(k)) { changed = true; break; }
    if (changed) {
      A.own = own;
      if (!own.has(A.cur)) {
        // Prefer the gun we were already raising (a fresh pickup) over an arbitrary slot.
        const k = A.want && own.has(A.want) ? A.want : [...own][0] || 'pistol';
        A.own.add(k); A.pick(k, true);
      }
    }
    this.G.hud?.weapon(A);
  }
  // Another player picked something up: remove its world pick, and apply it locally when it was us.
  _taken(m) {
    if (!this.playing) return;
    this.G.loot?.remove?.(m.id);
    if (this.offer?.id === m.id) this._closeOffer(m.by === this.id);
    if (m.by !== this.id) return;
    const G = this.G, A = G.arms, k = ORDER[m.w];
    if (!k || !A) return;
    const had = A.own.has(k), swapped = Number.isInteger(m.out) && m.out >= 0;
    // The server already removed the swapped-out gun from our inventory; mirror that here
    // before adding the new one so the HUD never flashes three carried guns.
    if (swapped && ORDER[m.out]) { A.own.delete(ORDER[m.out]); delete A.am[ORDER[m.out]]; }
    A.acquire(k);
    G.hud?.feed(`${swapped ? 'Swapped in' : had ? 'Restocked' : 'Picked up'} <b>${esc(ARMS[k].n)}</b>`);
    G.snd('pick', { v: .5 });
  }
  _match(m) {
    if (Array.isArray(m.scores)) this.scores = m.scores;
    this.ms = m.ms | 0;
    if (m.over === 1) { this.playing = false; this._closeOffer(false); this.G.mpEnd?.(m); return; }
    this._hud();
  }
  _reject(m) {
    if (!this.playing) return;
    if (m.why === 'weapon') this.resyncW = true;
    else if (m.why === 'protect') this.G.hud?.say('Spawn protection', 'your shield drops in a moment', 1.4);
    else if (m.why === 'carry') this.G.hud?.say('Inventory full', 'choose a gun to swap out, or leave it', 1.8);
  }

  // Match HUD: clock, personal K/D and the respawn countdown share the objective line.
  _hud() {
    const hud = this.G.hud; if (!hud || !this.playing) return;
    const me = this.scores.find(r => r.id === this.id);
    const kd = `you ${me ? me.k : 0} / ${me ? me.d : 0}`;
    const sub = this.dead
      ? `respawning in ${Math.max(0, (this.respawnAt - performance.now()) / 1000).toFixed(1)} s · ${kd}`
      : `${mmss(this.ms)} left · ${kd} · first to ${FFA.killLimit}`;
    hud.objective('Free-for-all', sub);
  }

  _stat() {
    const n = this.remotes.meta.size || 1;
    this.e.stat.textContent = `Room ${this.info?.room || '—'} · ${n} player${n > 1 ? 's' : ''} · ${Math.round(this.net?.rtt || 0)} ms`;
  }

  _drop(msg) {
    if (!this.playing) return;
    this.playing = false;
    this._closeOffer(false);
    this.G.hud?.say(msg, 'Returning to the menu', 3);
    this.e.stat.textContent = `${msg} · returning to menu`;
    this.dropTimer = setTimeout(() => { if (this.G.mode?.id === 'ffa') this.G.toMenu?.(); }, 2600);
  }

  // ---------- leaving ----------
  // Called from menu(): quit a match, drop the room, close the socket, reset the lobby sheet.
  // stay=true keeps the connection and room (after a match ends, back to the lobby sheet).
  toMenu(stay = false) {
    clearTimeout(this.dropTimer); this._cancelRetry();
    this._closeOffer(false);
    if (!stay || !this.net?.open) {
      if (this.net?.open && this.room) this.net.send({ t: MSG.LEAVE });
      this.room = null; this.id = 0; this.token = null;
      if (this.net) { this.net.close(); this.net = null; }
      this.status('Not connected.');
    } else this.status('Connected.');
    this.playing = false; this.info = null;
    this.spawn = null; this.mood = null; this.seq = 0; this.sendT = 0;
    this.dead = false; this.respawnAt = 0; this.fireSeq = 0; this.lastTick = 0;
    this.scores = []; this.wantW = -1; this.wantAt = 0; this.resyncW = false;
    this.remotes.reset();
    this.G.loot?.clear?.();
    this.e.stat.hidden = true;
    this._last = '';
    this.render();
  }
  close() { this.toMenu(); }
}
