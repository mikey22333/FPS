// Free-for-all loot view: one weapon chest per fixed map point (each holding one random gun)
// and the guns dropped by eliminated players. The server owns the contents and who picked
// what; this class only draws the world items, the "pick up" prompt and the KeyE request.
import * as THREE from 'three';
import { loadGunProp } from '../vandal-visual.js';
import { GUNS } from '../character.js';
import { ARMS, ORDER } from '../weapons.js';

const COL = ['#7fd0ff', '#ffb14a', '#c79bff', '#ffe066'];
const REACH = 2.3; // planar pickup reach in metres (matches the server's validation radius)
// Slightly larger than life so a pickup reads from a few metres away, sized per real gun.
const GUN_SCALE = { carbine: 1.15, shotgun: 1.05, sniper: 1.0, pistol: 1.5 };

export class LootView {
  constructor(G) {
    this.G = G;
    this.chests = new Map(); this.loot = new Map();
    this.t = 0; this.near = null; this.used = false; this.prompting = false;
    // Dropped guns use the assembled GLB models players carry, loaded once and cloned per item.
    this.gg = {};
    for (const k of ORDER) loadGunProp(GUNS[k].file).then(m => {
      this.gg[k] = m;
      for (const l of this.loot.values()) if (ORDER[l.w] === k) this._mountGun(l);
    }).catch(e => console.warn('Could not load dropped gun model', k, e));
    this.ringGeo = new THREE.RingGeometry(.60, .76, 28); this.ringGeo.rotateX(-Math.PI / 2);
    this.ringM = COL.map(c => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: .62, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }));
    this.chestM = new THREE.MeshBasicMaterial({ color: '#f3b61f', transparent: true, opacity: .58, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
  }

  _chest(c) {
    const P = this.G.props, g = new THREE.Group(); g.position.set(c.x, c.y, c.z);
    const m = new THREE.Mesh(P.cg, P.M); m.receiveShadow = true; g.add(m);
    const s = new THREE.Mesh(P.bg, P.blob); s.scale.set(.78, 1, .52); s.position.set(0, .012, 0); m.add(s);
    const r = new THREE.Mesh(this.ringGeo, this.chestM); r.scale.setScalar(1.22); r.position.y = .025; g.add(r);
    this.G.S.add(g);
    return { id: c.id, x: c.x, y: c.y, z: c.z, g, r };
  }

  _loot(l) {
    const g = new THREE.Group();
    g.position.set(l.x, l.y, l.z);
    const base = new THREE.Group(); base.position.y = .55;
    const ring = new THREE.Mesh(this.ringGeo, this.ringM[l.w] || this.ringM[3]); ring.scale.setScalar(.62); ring.position.y = .03; g.add(ring);
    g.add(base);
    const item = { id: l.id, w: l.w, x: l.x, y: l.y, z: l.z, g, base, ring, ph: (this.loot.size % 7) * .9, model: null };
    this._mountGun(item);
    this.G.S.add(g);
    return item;
  }
  _mountGun(l) {
    const k = ORDER[l.w], tpl = k && this.gg[k];
    if (l.model || !tpl) return;
    const m = new THREE.Group(); m.scale.setScalar(GUN_SCALE[k] ?? 1); m.add(tpl.clone(true));
    l.base.add(m); l.model = m;
  }

  _dropItem(it) {
    if (!it || this.chests.has(it.id) || this.loot.has(it.id)) return;
    if (ORDER[it.w] && it.x !== undefined) this.loot.set(it.id, this._loot(it));
  }
  _removeItem(id) {
    const c = this.chests.get(id);
    if (c) { this.G.S.remove(c.g); this.chests.delete(id); }
    const l = this.loot.get(id);
    if (l) { this.G.S.remove(l.g); this.loot.delete(id); }
    if (this.near?.id === id) { this.near = null; this._hideAsk(); }
  }

  addLoot(items) { for (const it of items) this._dropItem(it); }
  remove(id) { this._removeItem(id); }
  setSnapshot(chests = [], loot = []) {
    this.clear();
    for (const c of chests) if (c && c.id && !this.chests.has(c.id)) this.chests.set(c.id, this._chest(c));
    this.addLoot(loot);
  }
  clear() {
    for (const c of this.chests.values()) this.G.S.remove(c.g);
    for (const l of this.loot.values()) this.G.S.remove(l.g);
    this.chests.clear(); this.loot.clear();
    this.near = null; this.used = false; this._hideAsk();
  }
  _hideAsk() { if (this.prompting) { this.prompting = false; this.G.hud?.ask(); } }

  cyls() {
    const L = [];
    for (const c of this.chests.values()) L.push({ x: c.x, z: c.z, r: .50, y0: c.y, y1: c.y + .62 });
    return L;
  }

  update(dt) {
    this.t += dt;
    for (const c of this.chests.values()) {
      const q = .55 + .18 * Math.sin(this.t * 3.1 + c.x);
      c.r.material.opacity = q;
      c.r.rotation.y = this.t * .6;
    }
    for (const l of this.loot.values()) {
      l.base.position.y = .55 + Math.sin(this.t * 2.4 + l.ph) * .06;
      l.base.rotation.y += dt * 1.3;
      l.ring.rotation.y -= dt * .8;
    }
    const G = this.G, p = G.pl, mp = G.mp, hold = !!mp?.offer;
    if (G.mode?.id !== 'ffa' || !mp?.playing || !p || p.dead || hold) {
      if (this.near) { this.near = null; this._hideAsk(); }
      // While the preview is open (or just closed) keep the key latched until it is released.
      if (hold) this.used = true; else if (!G.use) this.used = false;
      return;
    }
    if (!G.use) this.used = false;
    let near = null, nd = REACH * REACH;
    for (const c of this.chests.values()) {
      if (Math.abs(p.p.y - c.y) > 2.4) continue;
      const d = (p.p.x - c.x) ** 2 + (p.p.z - c.z) ** 2;
      if (d < nd) { nd = d; near = { id: c.id, label: 'Open weapon chest' }; }
    }
    for (const l of this.loot.values()) {
      if (Math.abs(p.p.y - l.y) > 2.4) continue;
      const d = (p.p.x - l.x) ** 2 + (p.p.z - l.z) ** 2;
      if (d < nd) { nd = d; near = { id: l.id, label: `Pick up ${ARMS[ORDER[l.w]]?.n || 'weapon'}` }; }
    }
    if (near?.id !== this.near?.id) {
      this.near = near;
      if (near) { this.prompting = true; G.hud?.ask('E', near.label); }
      else this._hideAsk();
    }
    // KeyE only asks the server for a preview; nothing is taken until the player confirms it.
    if (this.near && G.use && !this.used) { this.used = true; mp.openItem(this.near.id); }
  }
}
