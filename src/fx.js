// Particles, tracers, bullet marks, casings, light flashes and rain. One draw call per system.
import * as THREE from 'three';
import { K } from './scale.js';
import { wind } from './wind.js';
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z), rnd = (a = 1, b) => b === undefined ? (Math.random() - .5) * 2 * a : a + Math.random() * (b - a), UP = V(0, 1, 0), RR = [1, .78, .42];
const T = { smoke: 0, soft: 1, star: 2, streak: 3, chip: 4, ring: 5, dust: 6, arc: 7, fire: 8, leaf: 9, shock: 10, drop: 11, flashstar: 12 };
function atlas() { // 4 x 4 cells of 128 px, white on transparent
  const c = document.createElement('canvas'); c.width = c.height = 512; const g = c.getContext('2d'), at = (i, f) => { g.save(); g.translate((i % 4) * 128 + 64, (i >> 2) * 128 + 64); g.beginPath(); g.rect(-64, -64, 128, 128); g.clip(); f(); g.restore(); }, rad = (r, S) => { const q = g.createRadialGradient(0, 0, 0, 0, 0, r); for (const [t, a] of S) q.addColorStop(t, `rgba(255,255,255,${a})`); return q; };
  const puff = (n, R, a) => { for (let i = 0; i < n; i++) { const t = Math.random() * 6.28, d = Math.sqrt(Math.random()) * R, r = 14 + Math.random() * 20; g.save(); g.translate(Math.cos(t) * d, Math.sin(t) * d); g.fillStyle = rad(r, [[0, a], [1, 0]]); g.fillRect(-r, -r, 2 * r, 2 * r); g.restore(); } };
  at(T.smoke, () => puff(46, 34, .22)); at(T.dust, () => puff(26, 36, .20)); at(T.soft, () => { g.fillStyle = rad(62, [[0, 1], [.25, .55], [.6, .12], [1, 0]]); g.fillRect(-64, -64, 128, 128); });
  at(T.star, () => { g.fillStyle = rad(30, [[0, 1], [.5, .6], [1, 0]]); g.fillRect(-64, -64, 128, 128); for (let i = 0; i < 7; i++) { const a = i / 7 * 6.28 + Math.random() * .5, l = 34 + Math.random() * 28, w = 5 + Math.random() * 5; g.save(); g.rotate(a); const q = g.createLinearGradient(0, 0, l, 0); q.addColorStop(0, 'rgba(255,255,255,.95)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, -w); g.lineTo(l, 0); g.lineTo(0, w); g.fill(); g.restore(); } });
  at(T.streak, () => { const q = g.createLinearGradient(0, -60, 0, 60); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.18, 'rgba(255,255,255,.95)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.ellipse(0, 0, 26, 60, 0, 0, 7); g.fill(); });
  at(T.chip, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-34, -20); g.lineTo(20, -38); g.lineTo(38, 18); g.lineTo(-12, 36); g.fill(); }); at(T.ring, () => { g.strokeStyle = '#fff'; g.lineWidth = 5; g.beginPath(); g.arc(0, 0, 52, 0, 7); g.stroke(); }); at(T.shock, () => { g.fillStyle = rad(63, [[0, 0], [.72, 0], [.9, .9], [1, 0]]); g.fillRect(-64, -64, 128, 128); });
  at(T.arc, () => { g.strokeStyle = '#fff'; g.lineJoin = 'round'; for (let k = 0; k < 3; k++) { g.lineWidth = 3.5 - k; g.beginPath(); g.moveTo(rnd(6), -62); for (let y = -62; y <= 62; y += 12) g.lineTo(rnd(20), y); g.stroke(); } }); at(T.fire, () => { puff(40, 30, .3); g.fillStyle = rad(44, [[0, .8], [1, 0]]); g.fillRect(-64, -64, 128, 128); });
  at(T.leaf, () => { g.fillStyle = '#fff'; g.beginPath(); g.moveTo(-50, 0); g.quadraticCurveTo(0, -30, 50, 0); g.quadraticCurveTo(0, 30, -50, 0); g.fill(); }); at(T.drop, () => { g.fillStyle = 'rgba(255,255,255,.8)'; g.beginPath(); g.ellipse(0, 0, 60, 22, 0, 0, 7); g.lineWidth = 6; g.strokeStyle = 'rgba(255,255,255,.8)'; g.stroke(); });
  at(12, () => { g.fillStyle = rad(18, [[0, 1], [.4, .7], [1, 0]]); g.fillRect(-64, -64, 128, 128); for (let i = 0; i < 5; i++) { const a = (i - 2) * .48 + rnd(.1), l = 46 - Math.abs(i - 2) * 8 + rnd(8), w = 7 + Math.random() * 3; g.save(); g.rotate(a); const q = g.createLinearGradient(0, 0, l, 0); q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(.45, 'rgba(255,255,255,.85)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(0, -w * .35); g.quadraticCurveTo(l * .45, -w, l, 0); g.quadraticCurveTo(l * .45, w, 0, w * .35); g.fill(); g.restore(); } });
  const t = new THREE.CanvasTexture(c); t.anisotropy = 2; return t;
}
function decalAtlas() { // plaster, metal, glass, earth, scorch, oil
  const c = document.createElement('canvas'); c.width = 768; c.height = 128; const g = c.getContext('2d'), at = (i, f) => { g.save(); g.translate(i * 128 + 64, 64); g.beginPath(); g.rect(-62, -62, 124, 124); g.clip(); f(); g.restore(); }, blob = (r, j, col) => { g.fillStyle = col; g.beginPath(); for (let i = 0; i <= 22; i++) { const a = i / 22 * 6.283, q = r * (1 + (i === 22 ? 0 : rnd(j))); g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.fill(); };
  at(0, () => { blob(40, .3, 'rgba(120,108,96,.55)'); blob(27, .28, 'rgba(214,206,192,1)'); blob(15, .25, 'rgba(74,64,56,1)'); blob(9, .2, 'rgba(16,13,11,1)'); g.strokeStyle = 'rgba(50,42,36,.55)'; g.lineWidth = 1.6; for (let i = 0; i < 6; i++) { const a = rnd(3.14); g.beginPath(); g.moveTo(Math.cos(a) * 14, Math.sin(a) * 14); g.lineTo(Math.cos(a + .2) * rnd(30, 52), Math.sin(a + .2) * rnd(30, 52)); g.stroke(); } });
  at(1, () => { blob(20, .12, 'rgba(188,190,190,.95)'); blob(14, .1, 'rgba(90,92,94,1)'); blob(9, .1, 'rgba(8,8,9,1)'); }); at(2, () => { g.strokeStyle = 'rgba(235,245,250,.85)'; for (let i = 0; i < 13; i++) { const a = i / 13 * 6.28 + rnd(.2), l = rnd(26, 58); g.lineWidth = rnd(.8, 2.2); g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(a) * l * .5, Math.sin(a) * l * .5); g.lineTo(Math.cos(a + rnd(.2)) * l, Math.sin(a + rnd(.2)) * l); g.stroke(); } for (const r of [15, 28]) { g.lineWidth = 1; g.beginPath(); for (let i = 0; i <= 13; i++) { const a = i / 13 * 6.28, q = r + rnd(3); g.lineTo(Math.cos(a) * q, Math.sin(a) * q); } g.stroke(); } blob(7, .2, 'rgba(10,14,16,1)'); });
  at(3, () => { blob(34, .35, 'rgba(58,40,28,.5)'); blob(20, .3, 'rgba(34,23,16,.85)'); }); at(4, () => { for (let i = 0; i < 90; i++) { const a = rnd(3.15), d = Math.random() ** 1.4 * 46, r = 12 + Math.random() * 12, q = g.createRadialGradient(Math.cos(a) * d, Math.sin(a) * d, 0, Math.cos(a) * d, Math.sin(a) * d, r); q.addColorStop(0, 'rgba(14,11,9,.26)'); q.addColorStop(1, 'rgba(14,11,9,0)'); g.fillStyle = q; g.fillRect(-64, -64, 128, 128); } }); at(5, () => { blob(30, .25, 'rgba(12,11,12,.72)'); for (let i = 0; i < 9; i++) { const a = rnd(3.14), d = rnd(34, 54); g.save(); g.translate(Math.cos(a) * d, Math.sin(a) * d); blob(rnd(2, 6), .2, 'rgba(12,11,12,.7)'); g.restore(); } });
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}
const PV = `attribute vec3 ip; attribute vec4 iv,ic,ie; varying vec2 vU; varying vec4 vC; varying float vAd,vF; uniform float den; void main(){ vec2 q=position.xy; vec4 mv; float sz=iv.w; if(dot(iv.xyz,iv.xyz)>1e-6){ vec3 s=normalize(cross(iv.xyz,ip-cameraPosition)); mv=viewMatrix*vec4(ip+iv.xyz*(q.y-.5)+s*q.x*sz,1.); } else if(ie.w>.5){ float c=cos(ie.y),s=sin(ie.y); mv=viewMatrix*vec4(ip+vec3(q.x*c-q.y*s,0.,q.x*s+q.y*c)*sz,1.); } else { mv=viewMatrix*vec4(ip,1.); float c=cos(ie.y),s=sin(ie.y); mv.xy+=vec2(q.x*c-q.y*s,q.x*s+q.y*c)*sz; } gl_Position=projectionMatrix*mv; float t=ie.x; vU=(vec2(mod(t,4.),3.-floor(t/4.))+position.xy+.5)*.25; vC=ic; vC.a*=smoothstep(.12,.7,-mv.z); vAd=ie.z; vF=exp(-pow(den*length(mv.xyz),2.)); }`;
const PF = `uniform sampler2D map; uniform vec3 fogC,amb; varying vec2 vU; varying vec4 vC; varying float vAd,vF; void main(){ float a=texture2D(map,vU).a*vC.a; if(a<.004) discard; vec3 c=vC.rgb*mix(amb,vec3(1.),vAd); c=mix(fogC,c,vF); gl_FragColor=vec4(c,1.);\n#include <tonemapping_fragment>\n#include <colorspace_fragment>\n gl_FragColor=vec4(gl_FragColor.rgb*a*mix(1.,vF,vAd),a*(1.-vAd)); }`;

export class FX {
  constructor(scene, o = {}) {
    this.rounds = [];
    this.S = scene; this.N = o.max || 1100; this.n = 0; const N = this.N; this.L = []; this.im = [];
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-.5, -.5, 0, .5, -.5, 0, .5, .5, 0, -.5, .5, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]); const A = (n, k) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(N * k), k); a.setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; }; this.a = [A('ip', 3), A('iv', 4), A('ic', 4), A('ie', 4)]; this.g = g; this.u = { map: { value: atlas() }, fogC: { value: new THREE.Color() }, amb: { value: new THREE.Color(1, 1, 1) }, den: { value: .001 } };
    const m = this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: PV, fragmentShader: PF, uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneMinusSrcAlphaFactor })); m.frustumCulled = false; m.renderOrder = 20; scene.add(m);
    // bullet marks
    const D = this.D = 220, q = new THREE.PlaneGeometry(1, 1), of = this.dof = new THREE.InstancedBufferAttribute(new Float32Array(D), 1); q.setAttribute('dt', of); const dm = new THREE.MeshLambertMaterial({ map: decalAtlas(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 }); dm.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float dt;').replace('#include <uv_vertex>', '#include <uv_vertex>\n vMapUv.x=(uv.x+dt)/6.;'); }; const dc = this.dec = new THREE.InstancedMesh(q, dm, D); dc.frustumCulled = false; dc.count = 0; dc.renderOrder = 1; dc.receiveShadow = true; scene.add(dc); this.di = 0;
    // ambient motes and wind-blown leaves, wrapped around the active camera (one Points draw call)
    { const N = this.AN = o.ambient ?? 340, p = new Float32Array(N * 3), r = new Float32Array(N), q = new Float32Array(N); for (let i = 0; i < N; i++) { p.set([rnd(32), rnd(9), rnd(32)], i * 3); r[i] = Math.random(); q[i] = Math.random() * 6.283; } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('k', new THREE.BufferAttribute(r, 1)); g.setAttribute('q', new THREE.BufferAttribute(q, 1));
      this.au = { c: { value: new THREE.Vector3() }, col: { value: new THREE.Color(1, .92, .78) }, leaf: { value: new THREE.Color(.55, .48, .24) }, s: { value: 1 }, wind: { value: 0 }, drift: wind.drift, t: { value: 0 }, px: { value: 900 } };
      const mat = new THREE.ShaderMaterial({ uniforms: this.au, transparent: true, depthWrite: false, vertexShader: `
        attribute float k,q; uniform vec3 c,col,leaf; uniform float s,wind,drift,t,px;
        varying float vA,vL; varying vec3 vC; varying vec2 vTurn;
        void main(){
          float lf=step(.86,k); vec3 B=vec3(64.,20.,64.); vec3 p=position; vec3 a=vec3(q,q*1.7,q*.6);
          vTurn=vec2(1.,0.);
          if(lf>.5){
            vec2 travel=vec2(t*(1.3+wind*3.),wind*t*.8);
            if(wind==0.){
              travel=vec2(1.,.28)*drift*(1.75+.52*fract(k*9.7));
              float angle=q+.86*sin(t*1.6+q);
              vTurn=vec2(cos(angle),sin(angle));
            }
            p+=vec3(travel.x+sin(t*.7+a.x)*1.3,sin(t*.9+a.y)*.6,sin(t*.5+a.x)*1.1+travel.y);
          } else {
            p+=vec3(sin(t*.33+a.x)*.9,sin(t*.41+a.y)*.4+sin(t*.23+a.z)*.3,sin(t*.27+a.z)*.9);
            p.xz+=vec2(1.,.28)*drift*(.46+.64*k);
          }
          p=mod(p-c+B*.5,B)+c-B*.5; vec4 mv=viewMatrix*vec4(p,1.); gl_Position=projectionMatrix*mv;
          float sz=(lf>.5?mix(.07,.17,fract(k*9.7)):mix(.02,.055,k/.86))*px/max(1.,-mv.z);
          gl_PointSize=clamp(sz,.8,24.); vL=lf; vA=smoothstep(.6,3.,-mv.z)*s*(mix(.62,.95,lf)); vC=lf>.5?leaf:col;
        }`, fragmentShader: `varying float vA,vL; varying vec3 vC; varying vec2 vTurn;
        void main(){ vec2 q=gl_PointCoord-.5; float d=length(q), leaf=vL;
          if(leaf>.5){
            q=mat2(vTurn,vec2(-vTurn.y,vTurn.x))*q;
            if(abs(q.x)*1.9+abs(q.y)*.85>.5) discard;
          } else if(d>.5) discard;
          float a=(leaf>.5?smoothstep(.5,.42,abs(q.x)*1.9+abs(q.y)*.85):smoothstep(.5,.1,d))*vA; vec3 col=vC; if(leaf>.5) col*=mix(.72,1.15,smoothstep(-.25,.25,q.x)); gl_FragColor=vec4(col,a);
#include <tonemapping_fragment>
#include <colorspace_fragment> }` }); const pts = this.amb = new THREE.Points(g, mat); pts.frustumCulled = false; pts.renderOrder = 19; pts.visible = false; scene.add(pts); }
    // casings
    const cg = new THREE.CylinderGeometry(.0048 * K, .0052 * K, .046 * K, 7); this.cas = new THREE.InstancedMesh(cg, new THREE.MeshStandardMaterial({ color: '#d2a24c', metalness: .9, roughness: .3 }), 40); this.cas.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(120).fill(1), 3); this.cas.frustumCulled = false; this.cas.count = 0; scene.add(this.cas); this.cs = [];
    this.light = new THREE.PointLight('#ffb35c', 0, 45 * K, 1.8); scene.add(this.light); this.lt = 0; this.ld = 1; this.li = 0; this.m4 = new THREE.Matrix4(); this.q = new THREE.Quaternion(); this.time = 0;
  }
  env(sky) { this.u.fogC.value.copy(this.S.fog.color); this.u.den.value = this.S.fog.density; const c = this.u.amb.value.copy(sky.sun.color).multiplyScalar(Math.min(1, sky.sun.intensity / 3.5) * .62); c.add(sky.hemi.color.clone().multiplyScalar(.42)); this._sky = sky; this._px(); }
  // px: pixels per world unit at distance 1, for a 1080p-space particle size; vfov in degrees
  size(px, vfov = 34) { this._w = px; this._vf = vfov; this._px(); }
  _px() { const sky = this._sky, a = this.au, rain = !!sky?.m.rain, h = innerHeight || 900; a.px.value = Math.max(200, (this._w || 900) * h / 1080 * Math.tan((this._vf || 34) * Math.PI / 360) / Math.tan(17 * Math.PI / 180)); if (!sky) return; a.col.value.copy(sky.sun.color).multiplyScalar(.55).add(sky.hemi.color.clone().multiplyScalar(.3)); a.leaf.value.setRGB(.62, .54, .26).multiplyScalar(rain ? .5 : 1).lerp(sky.hemi.color, .25); a.s.value = rain ? .5 : 1; a.wind.value = rain ? 2.2 : 0; this.amb.visible = (this._w || 0) > 0; }
  add(p, v, o) { if (this.L.length >= this.N - 80) this.L.shift(); this.L.push({ p: p.clone(), v: v.clone(), t: 0, l: o.l, s0: o.s0, s1: o.s1 ?? o.s0, r: o.r ?? rnd(3.14), vr: o.vr || 0, c: o.c || [1, 1, 1], a: o.a ?? 1, k: o.k, ad: o.ad || 0, g: o.g || 0, d: o.d || 0, len: o.len || 0, fl: o.fl || 0, fi: o.fi || 0, y: o.y }); }
  // drawn for one frame only
  now(p, dir, len, w, c, a, k = 'streak', ad = 1) { this.im.push([p.x, p.y, p.z, dir ? dir.x * len : 0, dir ? dir.y * len : 0, dir ? dir.z * len : 0, w, c, a, T[k], 0, ad, 0]); }
  ring(p, w, c, a) { this.im.push([p.x, p.y, p.z, 0, 0, 0, w, c, a, T.shock, 0, 1, 1]); } // flat on the ground, for one frame
  flash(p, i, d, col = '#ffb35c') { if (i < this.li * (1 - this.lt / this.ld)) return; this.light.color.set(col); this.light.position.copy(p); this.li = i; this.ld = d; this.lt = 0; }
  tracer(a, b, c = [1, .82, .5], w = .022 * K, len = 9 * K, sp = 320 * K) { const d = b.clone().sub(a), L = d.length(); if (L < 2 * K) return; d.divideScalar(L); this.add(a.clone().addScaledVector(d, Math.min(len, L * .5)), d.multiplyScalar(sp), { l: Math.max(.016, (L - Math.min(len, L * .5)) / sp), s0: w, len: Math.min(len, L * .6), k: 'streak', ad: 1, c, a: .85 }); }
  muzzle(p, d, s = 1, sm = true) {
    const hl = Math.hypot(d.x, d.z) || 1, w = V(-d.z / hl, 0, d.x / hl);
    // A long frame can consume a whole muzzle flash; the one-frame star always shows, so the silhouette never vanishes.
    this.now(p.clone().addScaledVector(d, .16 * s * K), V(), 0, .5 * s * K, [1, .86, .58], 1, 'flashstar');
    this.add(p, V(), { l: .05, s0: .62 * s * K, s1: .28 * s * K, k: 'flashstar', ad: 1, c: RR, vr: rnd(2) });
    this.add(p.clone().addScaledVector(d, .14 * s * K), V(), { l: .06, s0: .7 * s * K, s1: .36 * s * K, k: 'soft', ad: 1, c: [1, .58, .22], a: .62 });
    // forward tongue of flame, plus four shorter side lances so the flash reads as a star from the side as well as from behind
    this.add(p.clone().addScaledVector(d, .3 * s * K), V(), { l: .045, s0: .17 * s * K, s1: .06 * s * K, k: 'fire', ad: 1, c: [1, .82, .38], a: .95, vr: rnd(3) });
    const sv = .1 * s * K; for (let i = 0; i < 4; i++) { const q = w.clone().multiplyScalar(i % 2 ? 1 : -1).addScaledVector(d, i < 2 ? .7 : -.35).add(V(rnd(.3), rnd(.3), rnd(.3))).normalize(); this.add(p.clone().addScaledVector(d, .09 * s * K), q.multiplyScalar(1.0 * s * K), { l: .04, s0: sv, s1: sv * .3, k: 'fire', ad: 1, c: [1, .72, .3], a: .9 }); }
    this.add(p.clone().addScaledVector(d, .18 * s * K), V(), { l: .04, s0: .4 * s * K, s1: .14 * s * K, k: 'star', ad: 1, c: [1, .86, .56], a: .8, vr: rnd(3) });
    // sparks and a thin heat trail
    for (let i = 0; i < (sm ? 6 : 3); i++) this.add(p.clone().addScaledVector(d, .14 * s * K), d.clone().multiplyScalar(rnd(5, 13) * s * K).add(V(rnd(2.2 * K), rnd(1.6 * K) + .4 * K, rnd(2.2 * K))), { l: rnd(.1, .28), s0: .014 * s * K, len: rnd(.12, .3) * K, k: 'streak', ad: 1, c: [1, .72, .3], g: 7 * K, d: 1.6 });
    this.add(p.clone().addScaledVector(d, .06 * s * K), V(), { l: rnd(.16, .3), s0: .02 * s * K, s1: .08 * s * K, k: 'soft', ad: 0, c: [.75, .75, .75], a: .16, fl: .25 });
    // gunpowder smoke: a close puff at the muzzle and a slower one carried forward
    if (sm) this.add(p, d.clone().multiplyScalar(1.6 * K).add(V(rnd(.2 * K), .35 * K, rnd(.2 * K))), { l: rnd(.5, .9) * (.65 + s * .35), s0: .06 * s * K, s1: .42 * s * K, k: 'smoke', c: [.8, .8, .78], a: .18, d: 2.2, vr: rnd(1), fi: .06 });
  }
  // A shot fired away from the camera: the same flash, sized up so it reads at distance.
  remoteFlash(p, dir, scale) {
    this.now(p, null, 0, .52 * scale * K, [1, .74, .26], 1, 'star');
    this.muzzle(p, dir, scale * 1.55);
    this.flash(p, 4.5 * scale, .08);
  }
  incoming(start, dir, distance, scale) {
    if (distance < .02) return;
    if (this.rounds.length === 48) this.rounds.shift();
    this.rounds.push({ start, dir, distance, scale, t: 0, near: null });
  }
  _rounds(dt, cam) {
    // Cosmetic only: hitscan damage is already resolved. Keep the near portion
    // visible over several frames, even when the shot continues past the viewer.
    const point = V();
    let count = 0;
    for (const r of this.rounds) {
      const { start, dir, distance, scale } = r;
      if (r.near === null) {
        const closest = point.subVectors(cam.position, start).dot(dir);
        r.near = Math.min(distance, closest > .5 ? closest : 24);
      }
      const near = r.near;
      const travel = Math.max(.088, near / 275);
      const head = r.t <= travel ? near * (.2 + .8 * r.t / travel) : near + (r.t - travel) * 275;
      const length = Math.min(7 * K, distance * .44);
      const tail = Math.max(0, head - length), tip = Math.min(head, distance);
      if (tail >= tip && r.t > travel) continue;
      point.copy(start).addScaledVector(dir, tip);
      if (tip > tail) this.now(point, dir, tip - tail, .052 * K * scale, [1, .55, .12], .96);
      // A streak viewed straight down the barrel projects to zero area. A
      // camera-facing hot tip remains visible and grows as it approaches.
      if (head <= distance) this.now(point, null, 0, .115 * K * scale, [1, .75, .31], 1, 'soft');
      r.t += dt;
      this.rounds[count++] = r;
    }
    this.rounds.length = count;
  }
  impact(p, n, code, soil = [.36, .27, .2]) {
    const q = p.clone().addScaledVector(n, .02 * K), out = (s, k = .6) => n.clone().multiplyScalar(s * K).add(V(rnd(s * k * K), rnd(s * k * K) + .2 * s * K, rnd(s * k * K)));
    if (code === 1) { for (let i = 0; i < 10; i++) this.add(q, out(rnd(2, 7), .8), { l: rnd(.12, .36), s0: .014 * K, len: rnd(.12, .34) * K, k: 'streak', ad: 1, c: [1, .72, .32], g: 9 * K, d: 1 }); this.add(q, V(), { l: .06, s0: .22 * K, k: 'star', ad: 1, c: [1, .8, .5], a: .8 }); this.add(q, out(rnd(.5, 1.2), .7), { l: rnd(.22, .42), s0: .05 * K, s1: .2 * K, k: 'smoke', c: [.62, .62, .62], a: .14, d: 2.4, vr: rnd(1), fi: .12 }); }
    else if (code === 5) { for (let i = 0; i < 12; i++) this.add(q, out(rnd(1, 3.4), .9), { l: rnd(.4, .9), s0: rnd(.014, .036) * K, k: 'chip', c: [.8, .92, .95], a: .85, g: 9.8 * K, vr: rnd(12) }); for (let i = 0; i < 3; i++) this.add(q, out(rnd(.6, 1.4), .8), { l: rnd(.2, .4), s0: .02 * K, len: .12 * K, k: 'streak', ad: 1, c: [.85, .95, 1], a: .7, g: 8 * K, d: 1 }); }
    else { const c = code === 7 ? soil : code === 2 ? [.55, .24, .18] : code === 4 ? [.42, .30, .2] : code === 6 ? [.55, .54, .52] : code === 3 ? [.6, .5, .42] : [.92, .9, .85]; for (let i = 0; i < 4; i++) this.add(q, out(rnd(.6, 1.9), .5), { l: rnd(.45, 1), s0: .07 * K, s1: rnd(.34, .66) * K, k: 'dust', c, a: .42, d: 3.2, g: -.25 * K, vr: rnd(1.5) }); for (let i = 0; i < 2; i++) this.add(q, out(rnd(.25, .8), .6), { l: rnd(.9, 1.6), s0: .12 * K, s1: rnd(.5, .85) * K, k: 'dust', c, a: .2, d: 1.6, g: -.12 * K, vr: rnd(1), fi: .18 }); for (let i = 0; i < 8; i++) this.add(q, out(rnd(1.2, 4.2), .7), { l: rnd(.35, .85), s0: rnd(.012, .04) * K, k: 'chip', c: c.map(v => v * .8), g: 11 * K, vr: rnd(14) }); if (code === 0 || code === 3 || code === 6) for (let i = 0; i < 3; i++) this.add(q, out(rnd(1.5, 3.5), .8), { l: rnd(.14, .3), s0: .012 * K, len: rnd(.1, .24) * K, k: 'streak', ad: 1, c: [1, .7, .34], g: 9 * K, d: 1 }); }
    this.mark(p, n, code === 1 ? 1 : code === 5 ? 2 : code === 7 || code === 4 ? 3 : 0, (code === 5 ? rnd(.2, .34) : code === 1 ? .075 : rnd(.09, .15)) * K);
  }
  mark(p, n, k, s) { const i = this.di; this.di = (i + 1) % this.D; this.dec.count = Math.max(this.dec.count, i + 1); this.q.setFromUnitVectors(V(0, 0, 1), n); const r = new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), rnd(3.14)); this.q.multiply(r); this.m4.compose(p.clone().addScaledVector(n, .006 * K), this.q, V(s, s, s)); this.dec.setMatrixAt(i, this.m4); this.dof.array[i] = k; this.dec.instanceMatrix.needsUpdate = true; this.dof.needsUpdate = true; }
  sparks(p, n, k = 9, c = [1, .74, .34]) { for (let i = 0; i < k; i++) this.add(p, n.clone().multiplyScalar(rnd(1, 4) * K).add(V(rnd(2.6 * K), rnd(2.6 * K) + .8 * K, rnd(2.6 * K))), { l: rnd(.14, .42), s0: .015 * K, len: rnd(.1, .3) * K, k: 'streak', ad: 1, c, g: 10 * K, d: 1 }); this.add(p, V(), { l: .07, s0: .26 * K, k: 'star', ad: 1, c, a: .9 }); }
  zap(p, r = .5 * K, k = 3) { for (let i = 0; i < k; i++) this.add(p.clone().add(V(rnd(r * .5), rnd(r), rnd(r * .5))), V(), { l: rnd(.05, .12), s0: rnd(.25, .6) * r * 1.4, k: 'arc', ad: 1, c: [.45, .82, 1], a: .95 }); }
  lightning(a, b) {
    const segs = [], seg = (p, q, w) => { const d = q.clone().sub(p); if (d.length() < .2) return; const e = [p.x, p.y, p.z, d.x, d.y, d.z, w, [1.0, 1.06, 1.28], 1, T.arc, 0, 1, 0]; segs.push(e); this.im.push(e); };
    let p = a.clone(); const N = 14;
    for (let i = 1; i <= N; i++) { const t = i / N, r = a.clone().lerp(b, t).add(V(rnd(2.6 * (1 - t) + .4), rnd(1.4), rnd(2.6 * (1 - t) + .4)));
      seg(p, r, 2.0 * (1 - t * .5)); if (i % 2 === 0 && i < N - 1) seg(r, r.clone().add(V(rnd(6), -Math.random() * rnd(6, 12), rnd(6))), .85); p = r; }
    this.bolt = { segs, t: 0 };
    this.flash(b, 950, .6, '#cfe0ff');
  }
  explode(p, R = 5 * K, o = {}) {
    const s = R / 5; this.flash(p.clone().add(V(0, 1 * K, 0)), 260 * s, .38); this.add(p, V(), { l: .12, s0: 5 * s, s1: 7 * s, k: 'soft', ad: 1, c: [1, .72, .4], a: .9 }); this.add(p.clone().add(V(0, .12 * K, 0)), V(), { l: .34, s0: 1 * s, s1: 11 * s, k: 'shock', c: [.9, .85, .78], a: .35, fl: 1, r: 0 });
    for (let i = 0; i < 12; i++) this.add(p.clone().add(V(rnd(.4 * K), rnd(0, .7 * K), rnd(.4 * K))), V(rnd(3.4), rnd(1, 5), rnd(3.4)).multiplyScalar(s), { l: rnd(.22, .5), s0: .7 * s, s1: rnd(1.6, 2.6) * s, k: 'fire', ad: .85, c: [1, rnd(.38, .6), .14], a: .8, d: 4, vr: rnd(2) }); for (let i = 0; i < 15; i++) this.add(p.clone().add(V(rnd(.7 * K), rnd(0, .8 * K), rnd(.7 * K))), V(rnd(2.4), rnd(.6, 3.4), rnd(2.4)).multiplyScalar(s), { l: rnd(1.2, 2.9), s0: .8 * s, s1: rnd(2.4, 4.2) * s, k: 'smoke', c: (q => [q, q * .97, q * .94])(rnd(.12, .34)), a: .5, d: 2, g: -.5 * K, vr: rnd(.8), fi: .1 });
    for (let i = 0; i < 26; i++) this.add(p, V(rnd(9), rnd(2, 11), rnd(9)).multiplyScalar(s), { l: rnd(.4, 1.1), s0: .028 * K, len: rnd(.15, .5) * K, k: 'streak', ad: 1, c: [1, .66, .26], g: 14 * K, d: .6 }); for (let i = 0; i < 16; i++) this.add(p, V(rnd(5), rnd(2, 8), rnd(5)).multiplyScalar(s), { l: rnd(.7, 1.5), s0: rnd(.03, .10) * K, k: 'chip', c: [.2, .17, .14], g: 15 * K, vr: rnd(16) }); if (o.n) this.mark(p, o.n, 4, 3.4 * s);
  }
  // fragmentation grenade: white-hot flash, rolling fireball, dark rising smoke, steel splinters, dirt plume, debris and scorch
  frag(p, R = 6 * K, o = {}) {
    const s = R / 5, soil = o.soil || [.36, .27, .2], g = o.at || p;
    this.flash(p.clone().add(V(0, 1 * K, 0)), 210 * s, .32, '#ffc27a');
    this.add(p, V(), { l: .09, s0: 3.0 * s, s1: 6.2 * s, k: 'soft', ad: 1, c: [1, .8, .5], a: .95 });
    this.add(p.clone().add(V(0, .1 * K, 0)), V(), { l: .32, s0: .8 * s, s1: 10.5 * s, k: 'shock', c: [.94, .89, .82], a: .32, fl: 1, r: 0 });
    this.add(p.clone().add(V(0, .18 * K, 0)), V(), { l: .52, s0: .4 * s, s1: 9 * s, k: 'shock', c: [.8, .74, .66], a: .18, fl: 1, r: 0 });
    // fireball: orange puffs thrown out and up, cooling as they rise
    for (let i = 0; i < 20; i++) { const a = rnd(6.283), rr = rnd(.15, .8) * s, y = rnd(.05, .8) * K; this.add(p.clone().add(V(Math.cos(a) * rr, y, Math.sin(a) * rr)), V(Math.cos(a) * rnd(1, 3.2), rnd(1.2, 4.8), Math.sin(a) * rnd(1, 3.2)).multiplyScalar(s), { l: rnd(.34, .74), s0: rnd(.6, .95) * s, s1: rnd(1.5, 2.7) * s, k: 'fire', ad: 1, c: [1, rnd(.34, .58), rnd(.07, .16)], a: .9, d: 3.4, g: -1.8 * K, vr: rnd(2) }); }
    this.add(p.clone().add(V(0, .28 * K, 0)), V(0, 1.4 * s, 0), { l: .24, s0: 1.0 * s, s1: 2.1 * s, k: 'fire', ad: 1, c: [1, .88, .58], a: .95, d: 1.6 });
    // dark rolling smoke that lingers and climbs
    for (let i = 0; i < 26; i++) { const q = rnd(.09, .3), a = rnd(6.283), rr = rnd(.15, .95) * s; this.add(p.clone().add(V(Math.cos(a) * rr, rnd(.05, 1.05) * K, Math.sin(a) * rr)), V(Math.cos(a) * rnd(.8, 2.8), rnd(1.5, 4.6), Math.sin(a) * rnd(.8, 2.8)).multiplyScalar(s), { l: rnd(2.3, 4.4), s0: rnd(.75, 1.05) * s, s1: rnd(2.7, 4.7) * s, k: 'smoke', c: [q, q * .97, q * .93], a: .6, d: 1.25, g: -1.15 * K, vr: rnd(.8), fi: .07 }); }
    // lighter grey wisps inside the cloud
    for (let i = 0; i < 10; i++) { const q = rnd(.34, .52), a = rnd(6.283), rr = rnd(.3, 1.1) * s; this.add(p.clone().add(V(Math.cos(a) * rr, rnd(.2, 1.4) * K, Math.sin(a) * rr)), V(Math.cos(a) * rnd(.6, 2.2), rnd(1.2, 3.6), Math.sin(a) * rnd(.6, 2.2)).multiplyScalar(s), { l: rnd(1.5, 3.1), s0: .6 * s, s1: rnd(1.8, 3.2) * s, k: 'smoke', c: [q, q, q * .98], a: .38, d: 1.3, g: -1.0 * K, vr: rnd(.8), fi: .1 }); }
    // shrapnel: fast grey steel splinters, every fourth one still glowing hot
    for (let i = 0; i < 44; i++) { const a = rnd(6.283), y = rnd(-.35, .95), q = Math.sqrt(Math.max(0, 1 - y * y)), d = V(Math.cos(a) * q, y, Math.sin(a) * q), sp = rnd(15, 28) * s, hot = i % 4 === 0; this.add(p.clone().addScaledVector(d, .25 * K), d.multiplyScalar(sp), { l: rnd(.32, .8), s0: (hot ? .026 : .02) * K, len: rnd(.24, .55) * K, k: 'streak', ad: hot ? 1 : .35, c: hot ? [1, .68, .32] : [.62, .6, .54], g: 9 * K, d: .3 }); }
    // dirt and dust thrown up from the ground under the burst
    for (let i = 0; i < 12; i++) this.add(g.clone().add(V(rnd(.9 * K), rnd(0, .3 * K), rnd(.9 * K))), V(rnd(3.2), rnd(.9, 3.4), rnd(3.2)).multiplyScalar(s), { l: rnd(1.1, 2.5), s0: .45 * s, s1: rnd(1.7, 3.2) * s, k: 'dust', c: soil, a: .48, d: 2.1, g: .45 * K, vr: rnd(1), fi: .05 });
    this.add(g.clone().add(V(0, .07 * K, 0)), V(), { l: .75, s0: .8 * s, s1: 10.5 * s, k: 'dust', c: soil, a: .34, fl: 1, r: 0 });
    for (let i = 0; i < 28; i++) this.add(g.clone().add(V(rnd(.4 * K), rnd(.05, .4) * K, rnd(.4 * K))), V(rnd(7.5), rnd(2.5, 10.5), rnd(7.5)).multiplyScalar(s), { l: rnd(.8, 1.8), s0: rnd(.035, .085) * K, k: 'chip', c: i % 3 ? [.24, .2, .16] : soil.map(v => v * .8), g: 16 * K, vr: rnd(16) });
    for (let i = 0; i < 22; i++) this.add(p, V(rnd(6), rnd(2, 9), rnd(6)).multiplyScalar(s), { l: rnd(.5, 1.4), s0: .026 * K, len: rnd(.12, .32) * K, k: 'streak', ad: 1, c: [1, .64, .24], g: 11 * K, d: .8 });
    if (o.n && o.at) this.mark(o.at, o.n, 4, 2.9 * s);
  }
  emp(p, R) { this.flash(p.clone().add(V(0, 1 * K, 0)), 190, .5, '#6fd0ff'); this.add(p, V(), { l: .16, s0: R, s1: R * 1.5, k: 'soft', ad: 1, c: [.5, .85, 1], a: .8 }); for (const y of [.1, .7]) this.add(p.clone().add(V(0, y * K, 0)), V(), { l: .5, s0: .6 * K, s1: R * 2.3, k: 'shock', ad: 1, c: [.35, .78, 1], a: .9, fl: 1, r: 0 }); for (let i = 0; i < 26; i++) { const a = rnd(3.14), d = Math.random() * R * .9; this.add(p.clone().add(V(Math.cos(a) * d, rnd(.1, 1.6) * K, Math.sin(a) * d)), V(), { l: rnd(.06, .42), s0: rnd(.5, 1.5) * K, k: 'arc', ad: 1, c: [.5, .85, 1], a: .9, fi: .4 }); } for (let i = 0; i < 18; i++) this.add(p, V(rnd(8), rnd(1, 7), rnd(8)).multiplyScalar(K), { l: rnd(.3, .8), s0: .022 * K, len: .3 * K, k: 'streak', ad: 1, c: [.55, .88, 1], g: 9 * K, d: 1 }); }
  smoke(p, s = 1, a = .3, c = .3) { this.add(p, V(rnd(.25 * K), rnd(.5, 1.1) * K, rnd(.25 * K)), { l: rnd(1, 2.1), s0: .16 * s * K, s1: rnd(.7, 1.2) * s * K, k: 'smoke', c: [c, c, c], a, d: .7, vr: rnd(.8), fi: .2 }); }
  dust(p, c, k = 3, s = 1) { for (let i = 0; i < k; i++) this.add(p.clone().add(V(rnd(.15 * K), .04 * K, rnd(.15 * K))), V(rnd(.6 * K), rnd(.15, .5) * K, rnd(.6 * K)), { l: rnd(.5, 1), s0: .12 * s * K, s1: rnd(.4, .8) * s * K, k: 'dust', c, a: .24, d: 2.4, vr: rnd(1) }); }
  casing(p, v, red) { const c = { p: p.clone(), v: v.clone(), t: 0, a: rnd(3), b: rnd(3), wa: rnd(18), wb: rnd(18), red, rest: false }; this.cs.push(c); if (this.cs.length > 38) this.cs.shift(); if (Math.random() < .6) this.add(p, v.clone().multiplyScalar(.12).add(V(rnd(.1 * K), .15 * K, rnd(.1 * K))), { l: rnd(.22, .38), s0: .02 * K, s1: .1 * K, k: 'smoke', c: [.72, .72, .7], a: .12, d: 2.6, vr: rnd(1.6) }); return c; }
  // A boot, a jump landing, a slide: small ground puffs in the colour of the surface.
  foot(p, c = [.55, .5, .42], k = 1, s = 1, v = V()) {
    for (let i = 0; i < k; i++) this.add(p.clone().add(V(rnd(.16 * K), .03 * K, rnd(.16 * K))), V(rnd(.5 * K), rnd(.12, .4) * K, rnd(.5 * K)).addScaledVector(v, .18).multiplyScalar(s), { l: rnd(.4, .8), s0: .07 * s * K, s1: rnd(.24, .44) * s * K, k: 'dust', c, a: .2, d: 2.8, g: -.3 * K, vr: rnd(1.2), fi: .08 });
  }
  // Rounds striking foliage or earth shed leaf fragments and a little green-brown spray.
  grass(p, n, k = 4) { for (let i = 0; i < k; i++) this.add(p, n.clone().multiplyScalar(rnd(.6, 2.2) * K).add(V(rnd(1.2 * K), rnd(1.2 * K) + .4 * K, rnd(1.2 * K))), { l: rnd(.35, .7), s0: rnd(.03, .06) * K, s1: .07 * K, k: 'chip', c: [rnd(.32, .5), rnd(.42, .56), rnd(.12, .2)], a: .9, g: 5 * K, vr: rnd(12) }); }
  leaf(p, n, k = 4) { for (let i = 0; i < k; i++) this.add(p, n.clone().multiplyScalar(rnd(.8, 2.6) * K).add(V(rnd(1.8 * K), rnd(1.8 * K) + .3 * K, rnd(1.8 * K))), { l: rnd(.7, 1.5), s0: rnd(.05, .1) * K, s1: .11 * K, k: 'leaf', c: [rnd(.3, .46), rnd(.42, .56), .18], a: .85, d: 1.8, g: 2.6 * K, vr: rnd(5) }); }
  update(dt, cam, solid) {
    if (this.rounds.length) this._rounds(dt, cam);
    this.time += dt; const au = this.au; au.c.value.copy(cam.position); au.t.value = this.time;
    const L = this.L, [ip, iv, ic, ie] = this.a, P = ip.array, W = iv.array, C = ic.array, E = ie.array; let n = 0; const put = (x, y, z, vx, vy, vz, s, c, a, k, r, ad, fl) => { if (n >= this.N) return; P[n * 3] = x; P[n * 3 + 1] = y; P[n * 3 + 2] = z; W[n * 4] = vx; W[n * 4 + 1] = vy; W[n * 4 + 2] = vz; W[n * 4 + 3] = s; C[n * 4] = c[0]; C[n * 4 + 1] = c[1]; C[n * 4 + 2] = c[2]; C[n * 4 + 3] = a; E[n * 4] = k; E[n * 4 + 1] = r; E[n * 4 + 2] = ad; E[n * 4 + 3] = fl; n++; };
    let w = 0; for (let i = 0; i < L.length; i++) { const q = L[i]; q.t += dt; if (q.t >= q.l) continue; L[w++] = q; const k = Math.max(0, 1 - q.d * dt); q.v.multiplyScalar(k); q.v.y -= q.g * dt; q.p.addScaledVector(q.v, dt); q.r += q.vr * dt; const t = q.t / q.l, s = q.s0 + (q.s1 - q.s0) * Math.pow(t, .55), a = q.a * (t < q.fi ? t / q.fi : 1 - Math.pow(t, q.len ? 3 : 1.4)); let l = 0; if (q.len) { const v = q.v.length() || 1; l = q.len / v; } put(q.p.x, q.p.y, q.p.z, q.v.x * l, q.v.y * l, q.v.z * l, s, q.c, a, T[q.k], q.r, q.ad, q.fl); } L.length = w;
    if (this.bolt) { const B = this.bolt; B.t += dt; if (B.t > .34) this.bolt = null; else { const fk = (Math.random() < .16 ? .3 : .7 + Math.random() * .5) * (1 - B.t / .34 * .55); for (const e of B.segs) put(e[0], e[1], e[2], e[3], e[4], e[5], e[6], e[7], e[8] * fk, e[9], e[10], e[11], e[12]); } }
    for (const q of this.im) put(...q); this.im.length = 0; this.g.instanceCount = n; this.mesh.visible = n > 0; for (const a of this.a) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    if (this.cs.length) { let k = 0; const e = new THREE.Euler(); for (const c of this.cs) { c.t += dt; if (!c.rest) { c.v.y -= 9.8 * K * dt; c.p.addScaledVector(c.v, dt); c.a += c.wa * dt; c.b += c.wb * dt; if (c.f === undefined || c.t % .1 < dt) c.f = solid.floor(c.p.x, c.p.y + .3 * K, c.p.z, 5 * K).y; if (c.p.y < c.f + .006 * K) { c.p.y = c.f + .006 * K; if (Math.abs(c.v.y) > .8 * K) { c.v.y *= -.36; c.v.x *= .5; c.v.z *= .5; c.wa *= .5; if (!c.snd) { c.snd = 1; this.onCase?.(c); } } else { c.rest = true; c.a = Math.PI / 2; } } } this.m4.compose(c.p, this.q.setFromEuler(e.set(c.a, c.b, 0)), c.red ? V(1.5 * K, 1 * K, 1.5 * K) : V(.75 * K, .75 * K, .75 * K)); this.cas.setMatrixAt(k, this.m4); this.cas.instanceColor.setXYZ(k, c.red ? .8 : 1, c.red ? .12 : 1, c.red ? .1 : 1); k++; } this.cas.count = k; this.cas.instanceMatrix.needsUpdate = true; this.cas.instanceColor.needsUpdate = true; }
    this.lt += dt; const f = Math.max(0, 1 - this.lt / this.ld); this.light.intensity = this.li * f * f; if (!f) this.li = 0;
  }
  clear() { this.rounds.length = this.im.length = this.L.length = 0; this.cs.length = 0; this.bolt = null; this.cas.count = 0; this.dec.count = 0; this.di = 0; }
}

// ---------- rain: streaks wrapped around the camera, hidden below roofs with a coarse height map
export class Rain {
  constructor(scene, solid) {
    const w = 170, h = 208, X0 = -118, Z0 = -208, C = 2, d = new Float32Array(w * h), o = V(), dn = V(0, -1, 0); for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { o.set(X0 + (i + .5) * C, 60, Z0 + (j + .5) * C); const q = solid.floor(o.x, o.y, o.z, 90); d[j * w + i] = q.y; } const t = new THREE.DataTexture(d, w, h, THREE.RedFormat, THREE.FloatType); t.needsUpdate = true; this.H = d; this.w = w; this.h = h; this.X0 = X0; this.Z0 = Z0; this.C = C;
    const N = 7000, p = new Float32Array(N * 6), s = new Float32Array(N * 4); for (let i = 0; i < N; i++) { const a = Math.random(), b = Math.random(), c = Math.random(), e = Math.random(); for (const k of [0, 1]) { p.set([a, b, c], (i * 2 + k) * 3); s.set([k, e], (i * 2 + k) * 2); } } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('k', new THREE.BufferAttribute(s, 2));
    this.u = { uT: { value: 0 }, uWind: { value: 0 }, H: { value: t }, o: { value: new THREE.Vector4(X0, Z0, 1 / (w * C), 1 / (h * C)) } }; const m = this.m = new THREE.LineSegments(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, vertexShader: `attribute vec2 k; uniform float uT,uWind; uniform vec4 o; uniform sampler2D H; varying float vA; void main(){ vec3 B=vec3(26.,18.,26.); vec3 p=position*B; float gust=1.+uWind*(.72+.28*sin(uT*.7+position.z*8.)); p.y-=uT*(18.+k.y*7.); p.x+=uT*(1.6+uWind*4.2)*gust; p.z+=sin(uT*.35+position.x*9.)*uWind*1.4; vec3 c=cameraPosition; p=mod(p-c,B)+c-B*.5; vec3 q=p; q.y+=k.x*(.42+uWind*.05); q.x-=k.x*(.04+uWind*.06); float r=texture2D(H,(p.xz-o.xy)*o.zw).r; vA=p.y<r?0.:(.10+.16*k.y)*(1.-k.x*.7); vec4 mv=viewMatrix*vec4(q,1.); vA*=smoothstep(.4,1.6,-mv.z); gl_Position=projectionMatrix*mv; }`, fragmentShader: `varying float vA; void main(){ if(vA<.01) discard; float a=vA*1.5; gl_FragColor=vec4(.86,.9,.93,a);
#include <tonemapping_fragment>
#include <colorspace_fragment> }` })); m.frustumCulled = false; m.renderOrder = 21; m.visible = false; scene.add(m);
  }
  roof(x, z) { const i = Math.floor((x - this.X0) / this.C), j = Math.floor((z - this.Z0) / this.C); return i < 0 || j < 0 || i >= this.w || j >= this.h ? -99 : this.H[j * this.w + i]; }
  update(dt, cam, fx) { this.u.uT.value += dt; const p = cam.position; for (let i = 0; i < 10; i++) { const x = p.x + rnd(9), z = p.z + rnd(9), y = this.roof(x, z); if (y > -90 && y < p.y + 1 && y > p.y - 9) fx.add(V(x, y + .015, z), V(), { l: .22, s0: .03, s1: .17, k: 'drop', c: [.85, .9, .95], a: .4, fl: 1, r: 0 }); } }
}
