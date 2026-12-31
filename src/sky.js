// Sky dome, sun, ambient light and fog in three moods, painted like the show: banded gradient sky, graphic sun
// with halo rings, clouds quantised into flat lit/shadow shapes, teal-violet ambient against a warm key light.
// The sun's shadow map is rendered once per mood: the campus is static.
import * as THREE from 'three';
import { U } from './textures.js';
import { wind } from './wind.js';
export const MOODS = {
  morning: { name: 'Morning', az: 116, el: 37, sun: '#ffd9a0', si: 3.6, top: '#28556e', mid: '#70a9aa', hor: '#e9c99c', ground: '#5f6d4a', hemiS: '#a2c9d4', hemiG: '#777560', hi: 1.0, env: .62, fog: '#d9b58d', fd: .0028, cover: .32, cl: '#ffe9c4', cd: '#7d84c0', exp: 1.0, rim: '#ffcf9e', rimI: .45, sat: 1.06, vig: .85, bloom: .55 },
  evening: { name: 'Blue-hour sunset', az: 262, el: 10, sun: '#ffd0a0', si: 2.85, top: '#344866', mid: '#827188', hor: '#e7a078', ground: '#5d595b', hemiS: '#aebbd0', hemiG: '#77717a', hi: .91, env: .60, fog: '#b1a0a0', fd: .00135, cover: .36, cl: '#f3d5c0', cd: '#665c70', exp: 1.02, rim: '#ffd1a1', rimI: .48, sat: 1.08, vig: .88, bloom: .60, post: 1.0, tintA: [.87, .93, 1.08], tintB: [1.09, 1.01, .92] },
  monsoon: { name: 'Monsoon', az: 200, el: 55, sun: '#cfd8dc', si: .5, top: '#121a25', mid: '#26364a', hor: '#4e5f61', ground: '#2e3a2f', hemiS: '#7d99a8', hemiG: '#3d4034', hi: .82, env: .5, fog: '#4a585c', fd: .0048, cover: .97, cl: '#6d7c89', cd: '#18222e', exp: .86, rim: '#9fc4d4', rimI: .3, sat: 1.12, vig: 1.05, bloom: 1.2, rain: true },
};
const VS = `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`;
const FS = `varying vec3 vD; uniform vec3 top,mid,hor,ground,sun,sd,cl,cd; uniform float cover,uT,env,flash;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<6;i++){s+=a*n(p);p=m*p+7.3;a*=.5;}return s;}
void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); vec3 c=mix(hor,mid,smoothstep(0.,.20,y)); c=mix(c,top,smoothstep(.12,.75,y));
 float yb=floor(y*8.+.5)/8.; vec3 cb=mix(hor,mid,smoothstep(0.,.20,yb)); cb=mix(cb,top,smoothstep(.12,.75,yb)); c=mix(c,cb,.22); // painted sky bands
 float s=max(dot(d,sd),0.);
 c+=sun*(pow(s,6.)*.10+pow(s,48.)*.22+smoothstep(.78,.84,s)*.05+smoothstep(.92,.96,s)*.09); // stepped halo rings round the sun
 if(env<.5) c+=sun*smoothstep(.99955,.9998,s)*5.*(1.-cover*cover);
 if(d.y>.015){ vec2 p=d.xz/(d.y+.12)*1.7+vec2(uT*(.004+cover*.011),uT*(.0016+cover*.004)); p.x+=uT*(.010+cover*.020); float w=fbm(p*.9+fbm(p*2.1)*.35); float wq=mix(w,floor(w*4.999)/4.999+.08,.45); float k=smoothstep(1.-cover*.98-.035,1.-cover*.98+.20,wq+.12); k*=mix(.74,1.,smoothstep(.25,.75,w)); float w2=fbm(p*.9+vec2(sd.x,sd.z)*.11+fbm(p*2.1)*.35); float lit0=clamp(.16+(w-.42)*3.4+(w-w2)*1.4,0.,1.); float lit=clamp(mix(lit0,floor(lit0*3.99)/3.+.17,.45),0.,1.); vec3 cc=mix(cd,cl,lit)+sun*pow(s,10.)*.35*(1.-k*.6); c=mix(c,cc,k*smoothstep(.015,.14,d.y)*.93); }
 c+=vec3(1.05,1.18,1.4)*flash*(.3+.7*max(d.y,0.)); c+=vec3(.34,.38,.48)*flash*(1.-smoothstep(.04,.5,d.y)); c=mix(c,ground,smoothstep(0.,-.10,d.y)); gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export class Sky {
  constructor(R, S, o = {}) {
    this.R = R; this.S = S; this.T = { value: 0 }; const C = () => ({ value: new THREE.Color() });
    this.u = { top: C(), mid: C(), hor: C(), ground: C(), sun: C(), cl: C(), cd: C(), sd: { value: new THREE.Vector3(0, 1, 0) }, cover: { value: .4 }, uT: this.T, env: { value: 0 }, flash: { value: 0 } };
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: this.u, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false });
    const g = new THREE.SphereGeometry(10, 24, 16); this.dome = new THREE.Mesh(g, this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = 10; S.add(this.dome); // after opaque geometry: only visible sky pixels are shaded
    this.hemi = new THREE.HemisphereLight(); this.sun = new THREE.DirectionalLight(); this.sun.castShadow = true; const s = this.sun.shadow; this.res = o.shadow || 2048; s.mapSize.set(this.res, this.res); s.bias = -.00035; s.normalBias = .05; s.radius = 2.5; S.add(this.hemi, this.sun, this.sun.target); S.fog = new THREE.FogExp2('#fff', .001); this.dir = new THREE.Vector3();
  }
  set(name) {
    const m = MOODS[name] || MOODS.morning, u = this.u, D = Math.PI / 180, R = this.R; this.name = name; this.m = m; this.dir.set(Math.sin(m.az * D) * Math.cos(m.el * D), Math.sin(m.el * D), -Math.cos(m.az * D) * Math.cos(m.el * D));
    wind.update(this.T.value, m.rain);
    for (const k of ['top', 'mid', 'hor', 'ground', 'sun', 'cl', 'cd']) u[k].value.set(m[k]); u.sd.value.copy(this.dir); u.cover.value = m.cover; u.flash.value = 0; this.fl = 0;
    this.hemi.color.set(m.hemiS); this.hemi.groundColor.set(m.hemiG); this.hemi.intensity = m.hi; this.sun.color.set(m.sun); this.sun.intensity = m.si; this.S.fog.color.set(m.fog); this.S.fog.density = m.fd; R.toneMappingExposure = m.exp;
    U.rim.value.set(m.rim || '#ffcf9e'); U.rimI.value = m.rimI ?? .5; U.sunDir.value.copy(this.dir); U.sunCol.value.set(m.sun).multiplyScalar(m.si * .16);
    // reflections and soft light from the sky itself
    const E = new THREE.Scene(), d = new THREE.Mesh(this.dome.geometry, this.mat); d.frustumCulled = false; E.add(d); u.env.value = 1; const tm = R.toneMapping; R.toneMapping = THREE.NoToneMapping; const P = new THREE.PMREMGenerator(R); this.rt?.dispose(); this.rt = P.fromScene(E, 0, .1, 100); P.dispose(); R.toneMapping = tm; u.env.value = 0; this.S.environment = this.rt.texture; this.S.environmentIntensity = m.env;
    // light frustum fitted to the campus
    const c = this.sun.shadow.camera, ctr = new THREE.Vector3(48, 0, 8); this.sun.position.copy(ctr).addScaledVector(this.dir, 420); this.sun.target.position.copy(ctr); this.sun.updateMatrixWorld(); this.sun.target.updateMatrixWorld(); c.position.copy(this.sun.position); c.lookAt(ctr); c.updateMatrixWorld(); const v = new THREE.Vector3(), inv = c.matrixWorldInverse; let a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
    for (const x of [-112, 212]) for (const y of [-200, 200]) for (const z of [-14, 34]) { v.set(x, z, -y).applyMatrix4(inv); [v.x, v.y, v.z].forEach((q, i) => { a[i] = Math.min(a[i], q); b[i] = Math.max(b[i], q); }); } c.left = a[0]; c.right = b[0]; c.bottom = a[1]; c.top = b[1]; c.near = Math.max(1, -b[2] - 60); c.far = -a[2] + 90; c.updateProjectionMatrix();

  }
  // one shadow pass with every tree present, then the map is kept (PCFSoft was removed in three r188; the wider shadow radius gives the soft edge)
  bakeShadow(flora, scene, cam, hide = []) { const R = this.R; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.shadowMap.autoUpdate = false; flora?.shadowMode(true); hide.forEach(o => o.visible = false); R.shadowMap.needsUpdate = true; /* straight to the canvas: an off-screen target would compile a second variant of every material */ R.render(scene, cam); hide.forEach(o => o.visible = true); flora?.shadowMode(false); flora?.update(cam, true); }
  strike() { this.fl = 1; }
  tick(t) {
    const dt = Math.max(0, Math.min(.1, t - this.T.value));
    this.T.value = t;
    wind.update(t, this.m?.rain, dt);
    this.fl = Math.max(0, (this.fl || 0) - dt * 1.5); this.u.flash.value = this.fl * this.fl * (this.fl > .45 ? 1 : .55); if (this.m) { this.hemi.intensity = this.m.hi * (1 + this.fl * 1.7); this.sun.intensity = this.m.si * (1 + this.fl * 2.4); }
  }
}
