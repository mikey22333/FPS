// Sky dome, sun, ambient light and fog in three moods. The sun's shadow map is rendered once per mood: the campus is static.
import * as THREE from 'three';
export const MOODS = {
  morning: { name: 'Morning', az: 116, el: 37, sun: '#ffeccb', si: 3.5, top: '#2f78c4', mid: '#83b7e2', hor: '#d9e6ea', ground: '#8f9c7c', hemiS: '#cfe4f7', hemiG: '#8d8264', hi: .75, env: .62, fog: '#c3d3da', fd: .00125, cover: .44, cl: '#ffffff', cd: '#a9b8c6', exp: 1.0 },
  evening: { name: 'Golden evening', az: 262, el: 15, sun: '#ffb469', si: 3.6, top: '#3c62a0', mid: '#c79a8c', hor: '#ffc98a', ground: '#7d6a55', hemiS: '#c9b8c8', hemiG: '#80664c', hi: .62, env: .60, fog: '#d8b08e', fd: .0017, cover: .52, cl: '#ffd9ae', cd: '#94708a', exp: 1.02 },
  monsoon: { name: 'Monsoon', az: 200, el: 55, sun: '#c9d6dd', si: .5, top: '#4a5560', mid: '#6b777f', hor: '#8b979b', ground: '#4d5747', hemiS: '#aebcc4', hemiG: '#5d5c4b', hi: 1.2, env: .70, fog: '#7e8a8d', fd: .0052, cover: 1, cl: '#87929a', cd: '#4c5760', exp: .98, rain: 1 },
};
const VS = `varying vec3 vD; void main(){ vD=position; vec4 p=projectionMatrix*mat4(mat3(modelViewMatrix))*vec4(position,1.); gl_Position=p.xyww; }`;
const FS = `varying vec3 vD; uniform vec3 top,mid,hor,ground,sun,sd,cl,cd; uniform float cover,uT,env,flash;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);} float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
float fbm(vec2 p){float a=.5,s=0.;mat2 m=mat2(1.6,1.2,-1.2,1.6);for(int i=0;i<6;i++){s+=a*n(p);p=m*p+7.3;a*=.5;}return s;}
void main(){ vec3 d=normalize(vD); float y=max(d.y,0.); vec3 c=mix(hor,mid,smoothstep(0.,.20,y)); c=mix(c,top,smoothstep(.12,.75,y)); float s=max(dot(d,sd),0.);
 c+=sun*(pow(s,6.)*.10+pow(s,48.)*.22); if(env<.5) c+=sun*smoothstep(.99955,.9998,s)*5.*(1.-cover*cover);
 if(d.y>.015){ vec2 p=d.xz/(d.y+.12)*1.15+vec2(uT*.004,uT*.0016); float w=fbm(p*.9+fbm(p*2.1)*.35); float k=smoothstep(1.-cover*.98,1.-cover*.98+.30,w+.12); float w2=fbm(p*.9+vec2(sd.x,sd.z)*.11+fbm(p*2.1)*.35); float lit=clamp(.62+(w-w2)*3.2,0.,1.); vec3 cc=mix(cd,cl,lit)+sun*pow(s,10.)*.35*(1.-k*.6); c=mix(c,cc,k*smoothstep(.015,.14,d.y)*.93); }
 c+=vec3(.52,.58,.68)*flash*(.35+.65*max(d.y,0.)); c=mix(c,ground,smoothstep(0.,-.10,d.y)); gl_FragColor=vec4(c,1.);
 #include <tonemapping_fragment>
 #include <colorspace_fragment>
}`;
export class Sky {
  constructor(R, S, o = {}) {
    this.R = R; this.S = S; this.T = { value: 0 }; const C = () => ({ value: new THREE.Color() });
    this.u = { top: C(), mid: C(), hor: C(), ground: C(), sun: C(), cl: C(), cd: C(), sd: { value: new THREE.Vector3(0, 1, 0) }, cover: { value: .4 }, uT: this.T, env: { value: 0 }, flash: { value: 0 } };
    this.mat = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FS, uniforms: this.u, side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false });
    const g = new THREE.SphereGeometry(10, 48, 32); this.dome = new THREE.Mesh(g, this.mat); this.dome.frustumCulled = false; this.dome.renderOrder = 10; S.add(this.dome); // after opaque geometry: only visible sky pixels are shaded
    this.hemi = new THREE.HemisphereLight(); this.sun = new THREE.DirectionalLight(); this.sun.castShadow = true; const s = this.sun.shadow; this.res = o.shadow || 4096; s.mapSize.set(this.res, this.res); s.bias = -.00035; s.normalBias = .07; s.radius = 1.6; S.add(this.hemi, this.sun, this.sun.target); S.fog = new THREE.FogExp2('#fff', .001); this.dir = new THREE.Vector3();
  }
  set(name) {
    const m = MOODS[name] || MOODS.morning, u = this.u, D = Math.PI / 180, R = this.R; this.name = name; this.m = m; this.dir.set(Math.sin(m.az * D) * Math.cos(m.el * D), Math.sin(m.el * D), -Math.cos(m.az * D) * Math.cos(m.el * D));
    for (const k of ['top', 'mid', 'hor', 'ground', 'sun', 'cl', 'cd']) u[k].value.set(m[k]); u.sd.value.copy(this.dir); u.cover.value = m.cover; u.flash.value = 0; this.fl = 0;
    this.hemi.color.set(m.hemiS); this.hemi.groundColor.set(m.hemiG); this.hemi.intensity = m.hi; this.sun.color.set(m.sun); this.sun.intensity = m.si; this.S.fog.color.set(m.fog); this.S.fog.density = m.fd; R.toneMappingExposure = m.exp;
    // reflections and soft light from the sky itself
    const E = new THREE.Scene(), d = new THREE.Mesh(this.dome.geometry, this.mat); d.frustumCulled = false; E.add(d); u.env.value = 1; const tm = R.toneMapping; R.toneMapping = THREE.NoToneMapping; const P = new THREE.PMREMGenerator(R); this.rt?.dispose(); this.rt = P.fromScene(E, 0, .1, 100); P.dispose(); R.toneMapping = tm; u.env.value = 0; this.S.environment = this.rt.texture; this.S.environmentIntensity = m.env;
    // light frustum fitted to the campus
    const c = this.sun.shadow.camera, ctr = new THREE.Vector3(48, 0, 8); this.sun.position.copy(ctr).addScaledVector(this.dir, 420); this.sun.target.position.copy(ctr); this.sun.updateMatrixWorld(); this.sun.target.updateMatrixWorld(); c.position.copy(this.sun.position); c.lookAt(ctr); c.updateMatrixWorld(); const v = new THREE.Vector3(), inv = c.matrixWorldInverse; let a = [1e9, 1e9, 1e9], b = [-1e9, -1e9, -1e9];
    for (const x of [-112, 212]) for (const y of [-200, 200]) for (const z of [-14, 34]) { v.set(x, z, -y).applyMatrix4(inv); [v.x, v.y, v.z].forEach((q, i) => { a[i] = Math.min(a[i], q); b[i] = Math.max(b[i], q); }); } c.left = a[0]; c.right = b[0]; c.bottom = a[1]; c.top = b[1]; c.near = Math.max(1, -b[2] - 60); c.far = -a[2] + 90; c.updateProjectionMatrix();
  }
  // one shadow pass with every tree present, then the map is kept
  bakeShadow(flora, scene, cam, hide = []) { const R = this.R; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFShadowMap; R.shadowMap.autoUpdate = false; flora?.shadowMode(true); hide.forEach(o => o.visible = false); R.shadowMap.needsUpdate = true; /* straight to the canvas: an off-screen target would compile a second variant of every material */ R.render(scene, cam); hide.forEach(o => o.visible = true); flora?.shadowMode(false); flora?.update(cam, true); }
  strike() { this.fl = 1; }
  tick(t) { this.T.value = t; const dt = Math.min(.1, t - (this.lt ?? t)); this.lt = t; this.fl = Math.max(0, (this.fl || 0) - dt * 2.6); this.u.flash.value = this.fl * this.fl * (this.fl > .45 ? 1 : .55); }
}
