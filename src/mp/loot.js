// Free-for-all loot view: one weapon chest per fixed map point (each holding one random gun)
// and the guns dropped by eliminated players. The server owns the contents and who picked
// what; this class only draws the world items, the "pick up" prompt and the KeyE request.
import * as THREE from 'three';
import { PB } from '../geo.js';
import { ARMS, ORDER } from '../weapons.js';
import { K } from '../scale.js';

const COL = ['#7fd0ff', '#ffb14a', '#c79bff', '#ffe066'];
const REACH = 2.3; // planar pickup reach in metres (matches the server's validation radius)

// Small extruded side-profile silhouettes so each dropped gun reads at a glance.
function gunGeo(k) {
  const b = new PB();
  if (k === 'carbine') {
    b.box(.070, .095, .50, .012, 'dark', { p: [0, 0, .02] });
    b.box(.026, .026, .34, .006, 'steel', { p: [0, .025, -.40] });
    b.box(.060, .085, .20, .010, 'poly', { p: [0, -.02, .40] });
    b.box(.045, .17, .07, .008, 'dark', { p: [0, -.12, .04], r: [.22, 0, 0] });
    b.box(.040, .11, .055, .008, 'poly', { p: [0, -.10, .15], r: [-.28, 0, 0] });
    b.box(.018, .035, .24, .004, 'black', { p: [0, .06, -.02] });
  } else if (k === 'shotgun') {
    b.box(.030, .030, .70, .006, 'steel', { p: [0, .030, -.34] });
    b.box(.042, .042, .56, .008, 'dark', { p: [0, -.020, -.34] });
    b.box(.062, .060, .20, .010, 'wood', { p: [0, -.030, -.16] });
    b.box(.060, .100, .30, .012, 'wood', { p: [0, -.035, .38], r: [.16, 0, 0] });
    b.box(.045, .050, .10, .008, 'dark', { p: [0, .005, .02] });
  } else if (k === 'sniper') {
    b.box(.026, .026, .86, .006, 'steel', { p: [0, .020, -.42] });
    b.box(.055, .080, .40, .010, 'olive', { p: [0, -.005, .08] });
    b.box(.060, .110, .34, .012, 'wood', { p: [0, -.030, .42], r: [.12, 0, 0] });
    b.cyl(.034, .034, .30, 12, 'black', { p: [0, .095, .04] });
    b.cyl(.018, .018, .36, 10, 'dark', { p: [0, .095, .04] });
    b.box(.030, .050, .06, .006, 'dark', { p: [0, .040, -.02] });
    b.box(.045, .060, .08, .006, 'dark', { p: [0, -.08, .14], r: [-.25, 0, 0] });
  } else {
    b.box(.050, .068, .24, .008, 'dark', { p: [0, .045, -.03] });
    b.box(.022, .022, .06, .004, 'steel', { p: [0, .045, -.17] });
    b.box(.054, .150, .075, .010, 'poly', { p: [0, -.060, .07], r: [-.24, 0, 0] });
    b.box(.020, .020, .05, .004, 'black', { p: [0, .085, -.11] });
  }
  return b.build();
}

export class LootView {
  constructor(G) {
    this.G = G;
    this.chests = new Map(); this.loot = new Map();
    this.t = 0; this.near = null; this.used = false; this.prompting = false;
    this.gg = ORDER.map(k => gunGeo(k));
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
    const m = new THREE.Mesh(this.gg[l.w] || this.gg[3], this.G.props.M);
    m.scale.setScalar(1.55); m.castShadow = true; base.add(m); g.add(base);
    const ring = new THREE.Mesh(this.ringGeo, this.ringM[l.w] || this.ringM[3]); ring.scale.setScalar(.62); ring.position.y = .03; g.add(ring);
    this.G.S.add(g);
    return { id: l.id, w: l.w, x: l.x, y: l.y, z: l.z, g, base, ring, ph: (this.loot.size % 7) * .9 };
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
    const G = this.G, p = G.pl, mp = G.mp;
    if (G.mode?.id !== 'ffa' || !mp?.playing || !p || p.dead) { if (this.near) { this.near = null; this._hideAsk(); } this.used = false; return; }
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
    if (this.near && G.use && !this.used) { this.used = true; mp.pickup(this.near.id); }
  }
}
