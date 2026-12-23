// Collision world: BVH over the campus shell plus the terrain height field. three.js space (y up).
import * as THREE from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import { gz, gnorm } from './terrain.js';
export const ground = (x, z) => gz(x, -z);
const _r = new THREE.Ray(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _seg = new THREE.Line3(), _box = new THREE.Box3();
export class Solid {
  constructor(so) { this.so = so; this.dead = new Set(); this.build(); }
  // rebuild the BVH from the triangles whose chunk is still standing
  build() {
    const so = this.so, T = so.T, idx = [], C = [];
    for (let t = 0; t < T.length; t++) { if (this.dead.has(T[t])) continue; idx.push(so.I[t * 3], so.I[t * 3 + 1], so.I[t * 3 + 2]); C.push(so.C[t]); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(so.P, 3)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(idx), 1));
    this.g?.dispose(); this.g = g; this.C = new Uint8Array(C); this.bvh = new MeshBVH(g, { indirect: true, maxLeafSize: 8 });
  }
  kill(ids) { let any = false; for (const i of ids) if (!this.dead.has(i)) { this.dead.add(i); any = true; } if (any) this.build(); }
  reviveAll() { if (this.dead.size) { this.dead.clear(); this.build(); } }
  // terrain along a ray: distance or Infinity
  tray(o, d, max) { let t = 0, p = 0, dy = o.y - ground(o.x, o.z); if (dy < 0) return 0; if (d.y > 0 && dy > 30) return Infinity; const s0 = Math.max(.5, Math.min(2.2, max / 40)); while (t < max) { p = t; t = Math.min(max, t + Math.max(s0, dy * .55)); const x = o.x + d.x * t, y = o.y + d.y * t, z = o.z + d.z * t; dy = y - ground(x, z); if (dy < 0) { let a = p, b = t; for (let i = 0; i < 12; i++) { const m = (a + b) / 2; if (o.y + d.y * m < ground(o.x + d.x * m, o.z + d.z * m)) b = m; else a = m; } return b; } if (d.y > .05 && dy > 25) return Infinity; if (t >= max) break; } return Infinity; }
  // nearest hit: {t, n, code} (code 3 = earth) or null
  ray(o, d, max = 400) { _r.origin.copy(o); _r.direction.copy(d); const h = this.bvh.raycastFirst(_r, THREE.DoubleSide, 0, max), tt = this.tray(o, d, h ? h.distance : max); if (h && h.distance <= tt) { const n = h.face.normal.clone(); if (n.dot(d) > 0) n.negate(); return { t: h.distance, n, code: this.C[h.faceIndex] ?? 0, up: n.y > .7 }; } if (tt === Infinity) return null; const x = o.x + d.x * tt, z = o.z + d.z * tt, q = gnorm(x, -z); return { t: tt, n: new THREE.Vector3(q[0], q[2], -q[1]), code: 7, up: true }; }
  see(a, b) { _a.subVectors(b, a); const L = _a.length(); if (L < .01) return true; _a.divideScalar(L); _r.origin.copy(a); _r.direction.copy(_a); if (this.bvh.raycastFirst(_r, THREE.DoubleSide, 0, L)) return false; return this.tray(a, _a, L) === Infinity; }
  bvhHit(o, d, max) { _r.origin.copy(o); _r.direction.copy(d); return !!this.bvh.raycastFirst(_r, THREE.DoubleSide, 0, max); }
  // floor below a point; returns {y, code}
  floor(x, y, z, down = 3) { _r.origin.set(x, y, z); _r.direction.set(0, -1, 0); const h = this.bvh.raycastFirst(_r, THREE.DoubleSide, 0, down), g = ground(x, z); if (h && h.point.y > g) return { y: h.point.y, code: this.C[h.faceIndex] ?? 6 }; return { y: g, code: 7 }; }
  // push a vertical capsule out of the geometry. p = feet; returns summed push
  capsule(p, r, h, out) { out.set(0, 0, 0); _seg.start.set(p.x, p.y + r, p.z); _seg.end.set(p.x, p.y + h - r, p.z); const S = _seg; let it = 3, moved = true; while (it-- && moved) { moved = false; _box.makeEmpty(); _box.expandByPoint(S.start); _box.expandByPoint(S.end); _box.min.addScalar(-r); _box.max.addScalar(r);
      this.bvh.shapecast({ intersectsBounds: b => b.intersectsBox(_box), intersectsTriangle: t => { const d = t.closestPointToSegment(S, _b, _c); if (d < r) { const k = r - d; _c.sub(_b); const l = _c.length(); if (l < 1e-6) t.getNormal(_c); else _c.divideScalar(l); S.start.addScaledVector(_c, k); S.end.addScaledVector(_c, k); out.addScaledVector(_c, k); moved = true; } } }); } p.set(S.start.x, S.start.y - r, S.start.z); return out; }
  // would the capsule touch anything here?
  hits(x, y, z, r, h) { _seg.start.set(x, y + r, z); _seg.end.set(x, y + h - r, z); _box.makeEmpty(); _box.expandByPoint(_seg.start); _box.expandByPoint(_seg.end); _box.min.addScalar(-r); _box.max.addScalar(r); let hit = false; this.bvh.shapecast({ intersectsBounds: b => !hit && b.intersectsBox(_box), intersectsTriangle: t => { if (!hit && t.closestPointToSegment(_seg, _b, _c) < r) hit = true; return hit; } }); return hit; }
}
