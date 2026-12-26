// Monsoon storm systems: a wandering tornado (lit funnel, wall cloud, dust skirt, orbiting+tumbling debris, vortex wind field) and wind-blown debris around the camera.
import * as THREE from 'three';
import { gz } from './terrain.js';

export const gustAt = t => Math.max(1.1, 2.3 + Math.sin(t * .9) * 1.05 + Math.sin(t * 2.63 + 1.7) * .65);
const sq = v => v * v;

const NOISE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*n2(p);p=p*1.9+7.3;a*=.5;}return s;}`;

// funnel: rotating band noise + vertical streaks (seam-free cos/sin coords), sun-lit cylindrical shading, silhouette erosion, dusty base
const FVERT = `varying vec2 vUv; varying vec3 vN; varying vec3 vW; uniform float uT;
void main(){ vUv=uv; float hh=uv.y;
float puls=1.+.05*sin(uT*2.3+hh*9.)+.03*sin(uT*5.1-hh*17.);
vec3 tp=position; tp.xz*=puls;
float turb=sin(uv.x*43.98-uT*5.2+hh*16.)*.10+sin(uv.x*18.85+uT*3.1+hh*7.)*.07;
tp+=normal*turb*smoothstep(.02,.35,hh);
vec4 wp=modelMatrix*vec4(tp,1.); vW=wp.xyz; vN=normalize(mat3(modelMatrix)*normal);
gl_Position=projectionMatrix*viewMatrix*wp; }`;
const FFRAG = `varying vec2 vUv; varying vec3 vN; varying vec3 vW;
uniform float uT,uK,uSeed,uSpin,uAlpha; uniform vec3 uDark,uLight,uDust,uSun;
${NOISE}
void main(){ float hh=vUv.y;
float aB=vUv.x*6.28318+uSeed-uT*uSpin*1.25+hh*1.6;
float aS=vUv.x*6.28318+uSeed-uT*uSpin*2.0;
float nB=fbm(vec2(cos(aB),sin(aB))*1.35+vec2(hh*4.5-uT*2.2,hh*2.5));
float nS=fbm(vec2(cos(aS),sin(aS))*2.2+vec2(hh*1.2,hh*.8-uT*.45));
float nF=fbm(vec2(cos(aS*1.7),sin(aS*1.7))*3.4+vec2(hh*7.-uT*1.3,hh*2.));
float n=nB*.58+nS*.5+nF*.3;
float bands=.5+.5*sin(hh*30.-uT*10.+n*8.);
vec3 N=normalize(vN); vec3 V=normalize(cameraPosition-vW);
float dif=max(dot(N,uSun),0.); float fres=abs(dot(N,V));
float erode=smoothstep(.02,.5,fres+(n-.45)*.55);
float a=uAlpha*uK*smoothstep(.16,.52,n*.75+bands*.38);
a*=mix(.32,1.,erode)*mix(1.,.12,smoothstep(.55,1.,hh));
vec3 col=mix(uDark,uLight,clamp((n-.22)*1.7+bands*.26,0.,1.));
col*=.62+.48*dif;
col=mix(uDust,col,smoothstep(.0,.16,hh));
col*=mix(1.08,.88,hh);
gl_FragColor=vec4(col,a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;

// dust skirt cone at the base
const SVERT = `varying vec2 vUv; varying float vY; void main(){ vUv=uv; vY=position.y; gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.); }`;
const SFRAG = `varying vec2 vUv; varying float vY; uniform float uT,uK;
${NOISE}
void main(){ float hh=clamp(vY/5.5+.5,0.,1.);
float ang=vUv.x*6.28318-uT*6.5;
float n=fbm(vec2(cos(ang),sin(ang))*1.5+vec2(hh*2.-uT*1.6,hh*3.5-uT*2.6));
float a=.34*uK*smoothstep(.36,.72,n)*(1.-hh*.85)*(.35+.65*smoothstep(0.,.3,hh));
vec3 col=mix(vec3(.26,.23,.20),vec3(.42,.38,.32),n)*(1.05-hh*.3);
gl_FragColor=vec4(col,a);
#include <tonemapping_fragment>
#include <colorspace_fragment>
}`;



const SUN = new THREE.Vector3(-0.196, 0.819, 0.539).normalize(); // monsoon sun (az 200, el 55)
const PROFILE = [[2.0, 0], [2.3, 2], [2.8, 5], [3.6, 10], [4.8, 16], [6.4, 24], [8.6, 33], [11.5, 42], [15, 50], [21, 55], [27, 59]];
const radiusAt = y => { for (let i = 1; i < PROFILE.length; i++) { const [r0, y0] = PROFILE[i - 1], [r1, y1] = PROFILE[i]; if (y <= y1) return r0 + (r1 - r0) * (y - y0) / (y1 - y0); } return 27; };
const WAYPOINTS = [[30, 40], [70, 35], [110, 10], [60, -10], [20, -30], [-20, 10], [100, 50], [140, -10], [0, -70], [60, -90], [120, -50], [-50, -40], [150, 40], [40, 90]];
const CHUNK_COLS = ['#6e6252', '#8a7a63', '#4c4f45', '#7d6a4f', '#5b5e55', '#937f66'].map(c => new THREE.Color(c));

function funnelMat(dark, light, alpha, spin, seed) {
  return new THREE.ShaderMaterial({ vertexShader: FVERT, fragmentShader: FFRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { uT: { value: 0 }, uK: { value: 0 }, uSeed: { value: seed }, uSpin: { value: spin }, uAlpha: { value: alpha },
      uDark: { value: new THREE.Color(dark) }, uLight: { value: new THREE.Color(light) }, uDust: { value: new THREE.Color('#6b6053') }, uSun: { value: SUN } } });
}

export class Tornado {
  constructor(scene) {
    this.active = false; this.k = 0; this.t = Math.random() * 100;
    this.p = new THREE.Vector3(50, 0, -35); this.vel = new THREE.Vector3(4, 0, 2); this.tgt = new THREE.Vector2(90, 10);
    this.g = new THREE.Group(); scene.add(this.g); this.g.visible = false;
    this.mats = []; this.kMats = [];
    const reg = m => { this.kMats.push(m); return m; };
    const pts = PROFILE.map(([r, y]) => new THREE.Vector2(r, y)), geo = new THREE.LatheGeometry(pts, 48);
    const mk = (dark, light, alpha, spin, seed, s, y, ro) => { const m = reg(funnelMat(dark, light, alpha, spin, seed)); this.mats.push(m);
      const f = new THREE.Mesh(geo, m); f.scale.set(s, s, s); f.position.y = y; f.rotation.y = seed; f.frustumCulled = false; f.renderOrder = ro; this.g.add(f); return f; };
    const hz = mk('#55606c', '#9aa4ae', .14, 1.1, 9.1, 1.5, .4, 29); hz.scale.set(1.5, 1.02, 1.5); // outer haze
    mk('#39424e', '#8b95a0', .85, 2.2, 0, 1, 0, 30);               // main funnel
    mk('#232a33', '#5d6873', .6, 1.35, 4.7, .68, .6, 31);        // inner core
    // dust skirt
    const skirtM = reg(new THREE.ShaderMaterial({ vertexShader: SVERT, fragmentShader: SFRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uT: { value: 0 }, uK: { value: 0 } } }));
    const skirt = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 12, 5.5, 40, 1, true), skirtM); skirt.position.y = 2.6; skirt.frustumCulled = false; skirt.renderOrder = 32; this.g.add(skirt);
    // wall cloud: two ragged rotating bands + lowering disc
    // orbiting fine debris + base dust points
    const mkPoints = (n, size, col, op) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
      const m = new THREE.PointsMaterial({ size, color: col, transparent: true, opacity: op, depthWrite: false, sizeAttenuation: true });
      const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = 33; this.g.add(p); return p; };
    this.fly = mkPoints(260, .3, '#776c5c', .85); this.flySeeds = Array.from({ length: 260 }, () => [Math.random(), .72 + Math.random() * .55, .8 + Math.random() * .5]);
    this.dust = mkPoints(240, .38, '#6b6154', .42); this.dustSeeds = Array.from({ length: 240 }, () => [Math.random() * 6.283, .6 + Math.random() * 4.8, Math.random()]);
    // larger tumbling debris chunks (planks, sheet chunks) orbiting the funnel
    const NC = 44; this.chunks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshLambertMaterial({ flatShading: true, emissive: '#211d1a' }), NC);
    this.chunks.frustumCulled = false; this.chunks.renderOrder = 33; this.g.add(this.chunks);
    this.chunkSeeds = [];
    for (let i = 0; i < NC; i++) {
      const plank = Math.random() < .55, s = .2 + Math.random() * .45;
      this.chunkSeeds.push({ ph: Math.random(), rf: .8 + Math.random() * .9, sp: .8 + Math.random() * .6, ax: Math.random() * 9, ay: Math.random() * 9, az: Math.random() * 9, sx: plank ? s * 2.4 : s, sy: plank ? s * .18 : s * .7, sz: plank ? s * .5 : s });
      this.chunks.setColorAt(i, CHUNK_COLS[Math.random() * CHUNK_COLS.length | 0]);
    }
    if (this.chunks.instanceColor) this.chunks.instanceColor.needsUpdate = true;
    this._dummy = new THREE.Object3D();
    this.placeMap(50, 35);
  }
  placeMap(x, y) { this.p.set(x, gz(x, y), -y); this.g.position.copy(this.p); }
  pickTarget() { const w = WAYPOINTS[Math.random() * WAYPOINTS.length | 0]; this.tgt.set(w[0], -w[1]); }
  prox(p3) { if (this.k <= .01) return 0; const d = Math.hypot(p3.x - this.p.x, p3.z - this.p.z); return this.k * Math.pow(Math.max(0, 1 - d / 75), 1.5); }
  // vortex wind field at a point -> [vx,vy,vz, grip, r, lift] or null. Tangential sign matches the debris orbit (angle decreases with time).
  flowAt(x, y, z) {
    if (this.k <= .01) return null;
    const dx = x - this.p.x, dz = z - this.p.z, h = y - this.p.y, r = Math.hypot(dx, dz);
    if (r > 62 || h > 52 || h < -6) return null;
    const il = 1 / Math.max(r, .001), tx = dz * il, tz = -dx * il, rx = dx * il, rz = dz * il;
    const coreR = Math.max(2.6, radiusAt(Math.min(56, Math.max(0, h))) * .52);
    let vt = r < coreR ? 37 * this.k * (r / coreR) : 37 * this.k * Math.pow(coreR / r, .6) * Math.exp(-(r - coreR) / 30);
    const hF = h < 14 ? 1 : Math.max(0, 1 - (h - 14) / 22);
    let vr = -11 * this.k * Math.exp(-sq((r - 5) / 13)) * hF;
    const inCore = Math.exp(-sq(r / (coreR * 1.5)));
    let vy = 22 * this.k * inCore * (h < 16 ? 1 : Math.max(-.3, 1 - (h - 16) / 20));
    if (h > 30) vr += 7 * this.k * Math.exp(-sq(r / 16)); // ejection outflow aloft
    const grip = Math.min(1, this.k * Math.pow(Math.max(0, 1 - r / 58), 1.4) * 1.7 * (.35 + .65 * Math.max(inCore, Math.min(1, vt / 20))));
    return [tx * vt + rx * vr, vy, tz * vt + rz * vr, grip, r, Math.max(0, vy)];
  }
  update(dt, cam) {
    this.t += dt;
    this.k = Math.max(0, Math.min(1, this.k + (this.active ? dt / 5 : -dt / 3.5)));
    if (this.k <= .01) { this.g.visible = false; return; }
    this.g.visible = true;
    const dx = this.tgt.x - this.p.x, dz = this.tgt.y - this.p.z, dist = Math.hypot(dx, dz);
    if (dist < 9) this.pickTarget();
    const spd = 5.5 + Math.sin(this.t * .23) * 1.8 + this.k * 2;
    const want = dist > .1 ? [dx / dist * spd, dz / dist * spd] : [0, 0];
    this.vel.x += (want[0] - this.vel.x) * Math.min(1, dt * .5); this.vel.z += (want[1] - this.vel.z) * Math.min(1, dt * .5);
    this.p.x = Math.max(-95, Math.min(185, this.p.x + this.vel.x * dt)); this.p.z = Math.max(-155, Math.min(115, this.p.z + this.vel.z * dt));
    const gy = gz(this.p.x, -this.p.z); this.p.y += (gy - this.p.y) * Math.min(1, dt * 2 + .02);
    this.g.position.copy(this.p);
    const vl = Math.hypot(this.vel.x, this.vel.z) || 1;
    this.g.rotation.z += ((-this.vel.z / vl * .09) - this.g.rotation.z) * Math.min(1, dt * 1.5);
    this.g.rotation.x += ((this.vel.x / vl * .09) - this.g.rotation.x) * Math.min(1, dt * 1.5);
    this.g.scale.setScalar(.55 + .45 * this.k);
    for (const m of this.kMats) { m.uniforms.uT.value = this.t; m.uniforms.uK.value = this.k; }
    this.fly.material.opacity = .85 * this.k; this.dust.material.opacity = .42 * this.k;
    { const a = this.fly.geometry.attributes.position.array;
      this.flySeeds.forEach(([off, rj, sp], i) => { const y = ((off * 52 + this.t * 4.5 * sp) % 52), r = radiusAt(y) * rj, an = off * 6.283 - this.t * (26 / (r + 3)) * sp;
        a[i * 3] = Math.cos(an) * r; a[i * 3 + 1] = y; a[i * 3 + 2] = Math.sin(an) * r; });
      this.fly.geometry.attributes.position.needsUpdate = true; }
    { const a = this.dust.geometry.attributes.position.array;
      this.dustSeeds.forEach(([an0, r, fr], i) => { const an = an0 - this.t * (7 / (r + .7)), y = ((fr * 3 + this.t * (1.1 + fr)) % 3.2);
        a[i * 3] = Math.cos(an) * r; a[i * 3 + 1] = y; a[i * 3 + 2] = Math.sin(an) * r; });
      this.dust.geometry.attributes.position.needsUpdate = true; }
    { const d = this._dummy;
      this.chunkSeeds.forEach((s, i) => { const y = ((s.ph * 48 + this.t * 3.6 * s.sp) % 48), r = radiusAt(y) * s.rf, an = s.ph * 6.283 - this.t * (26 / (r + 3)) * s.sp;
        d.position.set(Math.cos(an) * r, y, Math.sin(an) * r);
        d.rotation.set(this.t * s.ax + s.ph * 9, this.t * s.ay, this.t * s.az);
        d.scale.set(s.sx, s.sy, s.sz); d.updateMatrix(); this.chunks.setMatrixAt(i, d.matrix); });
      this.chunks.instanceMatrix.needsUpdate = true; this.chunks.material.opacity = 1; this.chunks.visible = this.k > .15; }
  }
}

// wind-blown leaves/debris streaming past the camera during the storm
export class WindDebris {
  constructor(scene) {
    const N = this.N = 240; this.pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) this.pos.set([(Math.random() - .5) * 70, Math.random() * 20, (Math.random() - .5) * 70], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.m = new THREE.Points(g, new THREE.PointsMaterial({ size: .24, color: '#565a3d', transparent: true, opacity: .8, depthWrite: false }));
    this.m.frustumCulled = false; this.m.renderOrder = 22; this.m.visible = false; scene.add(this.m);
    this.dir = new THREE.Vector3(-.82, -.06, .34).normalize();
  }
  update(dt, cam, t) {
    const g = gustAt(t), a = this.pos, sp = 7 + g * 4.5;
    for (let i = 0; i < this.N; i++) { const j = i * 3;
      a[j] += (this.dir.x * sp + Math.sin(t * 2.1 + i) * 2.2) * dt;
      a[j + 1] += (this.dir.y * sp + Math.sin(t * 3.3 + i * 1.7) * 1.6) * dt;
      a[j + 2] += (this.dir.z * sp + Math.cos(t * 1.7 + i * .6) * 2.2) * dt;
      for (const [k, c, r] of [[0, cam.position.x, 36], [2, cam.position.z, 36]]) if (a[j + k] < c - r) a[j + k] += r * 2; else if (a[j + k] > c + r) a[j + k] -= r * 2;
      if (a[j + 1] < cam.position.y - 3) a[j + 1] += 20; else if (a[j + 1] > cam.position.y + 18) a[j + 1] -= 20;
    }
    this.m.geometry.attributes.position.needsUpdate = true;
  }
}
