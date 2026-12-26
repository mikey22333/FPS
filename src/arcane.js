// Arcane-style picture pipeline: the world is drawn into a linear HDR target, then one painterly pass turns it into
// the final frame - a Kuwahara brush-smear, soft posterised tone bands, inked luminance/depth edges, a warm-gold /
// indigo-teal split-tone grade, a touch of chromatic fringe and glow, painted aerial perspective, vignette and grain.
// Strength scales with the graphics quality level; level 4 renders direct like the old build.
import * as THREE from 'three';

const VS = 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }';
const FS = `
varying vec2 vU;
uniform sampler2D tC, tD, tB, tK;
uniform vec2 px, nf;
uniform float uPaint, uPoster, uInk, uCA, uBloom, uExp, uSat, uTime, uVig, uFogK, uAO;
uniform int uAOTaps, uFogSteps;
uniform vec3 uFogCol, uSunDirW, uSunColW, uCamPos, uCamR, uCamU, uCamB, uTintA, uTintB;
uniform vec4 pj;
vec3 tex(vec2 u){ return texture2D(tC, clamp(u, vec2(0.), vec2(1.))).rgb; }
float lum(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
vec3 curve(vec3 c){ c *= uExp; return clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14), 0., 1.); }
vec3 enc(vec3 c){ vec3 lo = c*12.92, hi = 1.055*pow(max(c, vec3(1e-5)), vec3(1./2.4))-.055; return mix(lo, hi, step(vec3(.0031308), c)); }
float lz(vec2 u){ float d = texture2D(tD, u).r; return nf.x*nf.y/max(nf.y-d*(nf.y-nf.x), .0001); }
vec3 vpos(vec2 u, float z){ return vec3(((u*2.-1.)*pj.xy+pj.zw)*z, -z); }
vec3 wpos(vec2 u, float z){ vec3 v = vpos(u, z); return uCamPos + uCamR*v.x + uCamU*v.y + uCamB*v.z; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
void main(){
  vec2 uv = vU;
  float d = texture2D(tD, uv).r;
  bool own = d < .041; // the weapon in hand (squeezed into the nearest depth by weapons.draw): keep it crisp
  vec3 raw = tex(uv);
  vec3 c = mix(raw, texture2D(tK, uv).rgb, uPaint*(own ? .12 : 1.)); // half-res Kuwahara pre-pass (tK), bilinear upsampled
  if(uBloom > 0. && !own) c += texture2D(tB, uv).rgb * uBloom; // quarter-res bright-pass bloom: lamps, sun disc and lightning bleed into the dark
  float z = d < .9999 ? lz(uv) : 4000.;
  if(uCA > 0.){ // chromatic fringe in linear HDR, blended before the single tone-map/encode below (offset R/B taps of raw+bloom; in display space this erased bloom R/B and left a green fringe)
    vec2 off = (uv-.5)*.0042*uCA;
    vec3 ra = tex(uv+off) + (uBloom > 0. ? texture2D(tB, uv+off).rgb*uBloom : vec3(0.)), rb = tex(uv-off) + (uBloom > 0. ? texture2D(tB, uv-off).rgb*uBloom : vec3(0.));
    c = mix(c, vec3(ra.r, c.g, rb.b), .18+.5*uPaint);
  }
  vec3 disp = enc(curve(c));
  float aoF = 1., fogMix = 0.; vec3 fogLin = vec3(0.);
  if(uAO > 0. && !own && d < .9999 && z < 140.){ // ambient occlusion from depth: six hemisphere taps in view space
    vec3 pv = vpos(uv, z);
    float zl = lz(uv-vec2(px.x,0.)), zr = lz(uv+vec2(px.x,0.)), zd = lz(uv-vec2(0.,px.y)), zu = lz(uv+vec2(0.,px.y));
    vec3 dxv = abs(zl-z) < abs(zr-z) ? pv-vpos(uv-vec2(px.x,0.), zl) : vpos(uv+vec2(px.x,0.), zr)-pv;
    vec3 dyv = abs(zd-z) < abs(zu-z) ? pv-vpos(uv-vec2(0.,px.y), zd) : vpos(uv+vec2(0.,px.y), zu)-pv;
    vec3 nn = normalize(cross(dxv, dyv)); if(dot(nn, pv) > 0.) nn = -nn; /* face the eye, not the view plane: nn.z turns negative on ground seen from a raised pitch and would invert the hemisphere */ if(nn.x != nn.x || nn.y != nn.y || nn.z != nn.z) nn = vec3(0., 0., 1.);
    vec3 tv = normalize(cross(nn, abs(nn.y) > .9 ? vec3(1.,0.,0.) : vec3(0.,1.,0.)));
    vec3 bv = cross(nn, tv);
    float rad = clamp(z*.04, .03, .45), occ = 0.;
    for(int i = 0; i < uAOTaps; i++){ float tt = (float(i)+.5)/float(uAOTaps); float aa = float(i)*2.39996; float hh = sqrt(max(0., 1.-tt*tt));
      vec3 dir = tv*cos(aa)*hh + bv*sin(aa)*hh + nn*tt;
      vec3 sp = pv + dir*rad*(.35+.65*tt);
      if(sp.z > -.01) continue;
      vec2 su = (sp.xy/max(-sp.z,.001) - pj.zw)/pj.xy*.5+.5;
      if(su.x != su.x || su.y != su.y || su.x < 0. || su.x > 1. || su.y < 0. || su.y > 1.) continue;
      float q = lz(su), dd2 = -sp.z;
      // Compare actual nearby surface positions. A depth-only comparison
      // incorrectly shades grazing surfaces such as the road as the view moves.
      vec3 delta = vpos(su, q)-pv;
      float dist = length(delta), height = dot(delta, nn);
      if(q > .001 && q < dd2 && dist < rad) {
        occ += (1.-smoothstep(rad*.5, rad, dist))*smoothstep(.012+z*.0005, .035+z*.0005, height);
      }
    }
    aoF = clamp(1. - (occ/float(uAOTaps))*uAO*mix(1., .3, smoothstep(25., 140., z)), .55, 1.);
  }
  if(!own && uFogK > 0.){ // volumetric height fog: six steps along the view ray, density falls with height, sun forward-scatter (Mie)
    vec3 ro = uCamPos;
    vec3 Pp = wpos(uv, d < .9999 ? min(z, 600.) : 600.);
    float maxD = max(length(Pp-ro), .001);
    vec3 rd = (Pp-ro)/maxD;
    float stepL = maxD/float(uFogSteps), tr = 1.; vec3 fogAcc = vec3(0.);
    for(int i = 0; i < uFogSteps; i++){ vec3 pp = ro + rd*(stepL*(float(i)+.5));
      float dens = uFogK*exp(-max(pp.y-1., 0.)*.05);
      float aa = 1.-exp(-dens*stepL);
      fogAcc += tr*aa*uFogCol; tr *= 1.-aa; }
    float fogF = 1.-tr;
    float sd2 = max(dot(rd, uSunDirW), 0.);
    float mie = pow(sd2, 5.)*.30 + pow(sd2, 48.)*1.15;
    fogLin = fogAcc + uSunColW*mie*fogF*1.5; fogMix = fogF;
  }
  if(aoF < 1.) disp *= aoF; // AO + fog land in display space, after the fringe taps (which sample the raw frame)
  if(fogMix > 0.) disp = mix(disp, enc(curve(fogLin)), fogMix);
  float l = lum(disp);
  disp *= mix(uTintA, uTintB, smoothstep(.02,.78,l)); // mood split-tone: indigo-teal shadows/gold highlights by default, warm-warm at golden hour
  disp += vec3(.006,.010,.030)*(1.-smoothstep(0.,.45,l));
  disp = mix(vec3(l), disp, uSat);
  disp = clamp(disp*1.07-.025, 0., 1.);
  if(uPoster > 0.){ float lv = 13.; float dn = (hash(gl_FragCoord.xy)-.5)/lv*.12; vec3 p = floor((disp+dn)*lv+.5)/lv; disp = mix(disp, p, uPoster*(own ? .35 : 1.)); } // painted tone bands
  if(uInk > 0. && !own && d < .9999){ // inked edges from luminance steps and silhouettes in depth (never on the sky)
    float e = max(abs(lum(tex(uv+vec2(px.x,0.)))-lum(raw)), abs(lum(tex(uv+vec2(0.,px.y)))-lum(raw)));
    float dz = abs(lz(uv+vec2(px.x,0.))-z) + abs(lz(uv+vec2(0.,px.y))-z);
    float ink = clamp(e*1.15 + clamp(dz*.045, 0., 1.)*.6, 0., 1.)*uInk;
    disp *= 1. - ink*.3*(.5+.5*exp(-z*.008));
  }
  vec2 e2 = uv-.5; disp *= 1.-dot(e2,e2)*uVig;
  disp += (hash(gl_FragCoord.xy+fract(uTime)*371.)-.5)*(.0025+.003*(1.-l)); // canvas grain (barely-there texture)
  gl_FragColor = vec4(clamp(disp, 0., 1.), 1.);
}`;

const FSK = `varying vec2 vU; uniform sampler2D tC; uniform vec2 px; uniform float uRad;
vec3 tex(vec2 u){ return texture2D(tC, clamp(u, vec2(0.), vec2(1.))).rgb; }
vec3 kuw(vec2 uv){
  if(uRad < .35) return tex(uv);
  vec3 best = tex(uv); float bv = 1e9;
  for(int q = 0; q < 4; q++){
    vec2 s = vec2((q==0 || q==3) ? -1. : 1., (q<2) ? -1. : 1.);
    vec3 m = vec3(0.), m2 = vec3(0.); float n = 0.;
    for(int i = 0; i <= 3; i++) for(int j = 0; j <= 3; j++){
      vec2 o = s*vec2(float(i), float(j));
      if(dot(o,o) > uRad*uRad+.8) continue;
      vec3 c = tex(uv+o*px); m += c; m2 += c*c; n += 1.;
    }
    if(n < 1.) continue;
    m /= n; vec3 v = m2/n - m*m; float va = v.r+v.g+v.b;
    if(va < bv){ bv = va; best = m; }
  }
  return best;
}
void main(){ gl_FragColor = vec4(kuw(vU), 1.); }`;
const FSX = `varying vec2 vU; uniform sampler2D tC; uniform float uThr, uKnee;
void main(){ vec3 c = texture2D(tC, vU).rgb; float l = dot(c, vec3(.2126,.7152,.0722)); float k = smoothstep(uThr-uKnee*.5, uThr+uKnee*.5, l); gl_FragColor = vec4(c*k, 1.); }`;
const FSB = `varying vec2 vU; uniform sampler2D tC; uniform vec2 uDir;
void main(){ vec3 c = texture2D(tC, vU).rgb*.227027;
  c += (texture2D(tC, vU+uDir).rgb + texture2D(tC, vU-uDir).rgb)*.194594;
  c += (texture2D(tC, vU+uDir*2.).rgb + texture2D(tC, vU-uDir*2.).rgb)*.121621;
  c += (texture2D(tC, vU+uDir*3.).rgb + texture2D(tC, vU-uDir*3.).rgb)*.054054;
  c += (texture2D(tC, vU+uDir*4.).rgb + texture2D(tC, vU-uDir*4.).rgb)*.016216;
  gl_FragColor = vec4(c, 1.); }`;
// per quality level: brush radius (px), paint mix, posterise, ink, fringe, glow(=bloom base)
const LV = [
  { rad: 1.5, paint: .80, poster: .60, ink: .70, ca: 1.0, glow: .5, ao: .8, aoTaps: 6, fogS: 6, fog: 1.0 },
  { rad: 1.3, paint: .75, poster: .55, ink: .65, ca: .8, glow: .45, ao: .8, aoTaps: 6, fogS: 6, fog: 1.0 },
  { rad: 1.15, paint: .68, poster: .48, ink: .55, ca: .6, glow: .35, ao: .5, aoTaps: 4, fogS: 4, fog: .85 },
  { rad: 1.1, paint: .55, poster: .40, ink: .5, ca: .4, glow: .25, ao: .3, aoTaps: 4, fogS: 3, fog: .55 },
  { rad: 0, paint: 0, poster: 0, ink: 0, ca: 0, glow: 0, ao: 0, fog: 0 },
  { rad: 0, paint: 0, poster: 0, ink: 0, ca: 0, glow: 0, ao: 0, fog: 0 },
  { rad: 0, paint: 0, poster: 0, ink: 0, ca: 0, glow: 0, ao: 0, fog: 0 },
];

export class Arcane {
  constructor(R) {
    this.R = R;
    this.ok = !!(R.extensions.has('EXT_color_buffer_float') || R.extensions.has('EXT_color_buffer_half_float'));
    this.lv = 1; this.rt = null; this.snap = 3; this.sz = new THREE.Vector2();
    if (!this.ok) return;
    this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.q = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.q.frustumCulled = false;
    this.sc = new THREE.Scene(); this.sc.add(this.q);
    const u = (k, v) => ({ [k]: { value: v } });
    this.mF = new THREE.ShaderMaterial({
      vertexShader: VS, fragmentShader: FS, depthTest: false, depthWrite: false, toneMapped: false,
      uniforms: Object.assign(
        { tC: { value: null }, tD: { value: null }, tB: { value: null }, tK: { value: null }, uAOTaps: { value: 4 }, uFogSteps: { value: 6 }, px: { value: new THREE.Vector2() }, nf: { value: new THREE.Vector2(.08, 4200) }, uFogCol: { value: new THREE.Color('#d9a06b') }, uSunDirW: { value: new THREE.Vector3(0, 1, 0) }, uSunColW: { value: new THREE.Color(0) }, uCamPos: { value: new THREE.Vector3() }, uCamR: { value: new THREE.Vector3(1, 0, 0) }, uCamU: { value: new THREE.Vector3(0, 1, 0) }, uCamB: { value: new THREE.Vector3(0, 0, 1) }, uTintA: { value: new THREE.Vector3(.90, 1.03, 1.24) }, uTintB: { value: new THREE.Vector3(1.09, 1.0, .85) }, pj: { value: new THREE.Vector4(1, 1, 0, 0) } },
        u('uPaint', .92), u('uPoster', .66), u('uInk', .9), u('uCA', .8), u('uBloom', .9), u('uExp', 1.15), u('uSat', 1.28), u('uTime', 0), u('uVig', .9), u('uFogK', .0009), u('uAO', .7)),
    });
    this.q.material = this.mF;
    this.mX = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FSX, uniforms: { tC: { value: null }, uThr: { value: 1.0 }, uKnee: { value: .55 } }, depthTest: false, depthWrite: false, toneMapped: false });
    this.mB = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FSB, uniforms: { tC: { value: null }, uDir: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false, toneMapped: false });
    this.mK = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FSK, uniforms: { tC: { value: null }, px: { value: new THREE.Vector2() }, uRad: { value: 1.25 } }, depthTest: false, depthWrite: false, toneMapped: false });
    this.rtK = null;
    this.rtB = null; this.bloomLv = .9; this.bm = 1;
  }
  get on() { return this.ok && this.lv < 4; }
  size(lv = this.lv) {
    if (!this.ok) return;
    const s = this.R.getDrawingBufferSize(this.sz), w = Math.max(8, s.x), h = Math.max(8, s.y);
    if (this.rt && this.rt.width === w && this.rt.height === h && lv === this.lv) return;
    this.rt?.depthTexture?.dispose(); this.rt?.dispose(); this.rtB?.forEach(t => t.dispose()); this.rtB = null; this.rtK?.dispose(); this.rtK = null;
    this.lv = clampLv(lv);
    if (this.lv >= 4) { this.rt = null; return; } // straight to the canvas: no HDR target needed
    const L = LV[this.lv];
    this.rt = new THREE.WebGLRenderTarget(w, h, {
      // no MSAA: 4x/2x multisampled half-float targets cost 2-3x the whole frame on integrated GPUs.
      // The painterly pass (brush + ink + grain) hides aliasing on its own.
      type: THREE.HalfFloatType, stencilBuffer: true,
      depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedInt248Type, undefined, undefined, undefined, THREE.NearestFilter, THREE.NearestFilter, undefined, THREE.DepthStencilFormat),
    });
    { const bw = Math.max(8, w >> 2), bh = Math.max(8, h >> 2), bo = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false };
      this.rtB = [new THREE.WebGLRenderTarget(bw, bh, bo), new THREE.WebGLRenderTarget(bw, bh, bo)]; this.rtK = new THREE.WebGLRenderTarget(Math.max(8, w >> 1), Math.max(8, h >> 1), bo); }
    const f = this.mF.uniforms;
    f.tC.value = this.rt.texture; f.tD.value = this.rt.depthTexture;
    f.px.value.set(1 / w, 1 / h);
    f.uPaint.value = L.paint; this.posterLv = L.poster; f.uPoster.value = L.poster * (this.mp ?? 1); f.uAOTaps.value = L.aoTaps ?? 4; f.uFogSteps.value = L.fogS ?? 4; f.uInk.value = L.ink; f.uCA.value = L.ca; this.bloomLv = L.glow * 3.4; f.uBloom.value = this.bloomLv * (this.bm ?? 1); f.uAO.value = L.ao; f.uFogK.value = (this.fogBase ?? .0009) * L.fog;
    this.mK.uniforms.uRad.value = L.rad * .5; this.mK.uniforms.px.value.set(1 / Math.max(8, w >> 1), 1 / Math.max(8, h >> 1));
  }
  mood(m, dir) {
    if (!this.ok) return;
    const f = this.mF.uniforms;
    f.uExp.value = (m.exp ?? 1) * 1.0;
    f.uSat.value = m.sat ?? 1.28;
    f.uVig.value = m.vig ?? .9;
    this.bm = m.bloom ?? 1; f.uBloom.value = (this.bloomLv ?? .9) * this.bm;
    this.mp = m.post ?? 1; f.uPoster.value = (this.posterLv ?? f.uPoster.value) * this.mp; // per-mood posterise boost (flatter cel bands)
    if (m.tintA) f.uTintA.value.set(m.tintA[0], m.tintA[1], m.tintA[2]); else f.uTintA.value.set(.90, 1.03, 1.24);
    if (m.tintB) f.uTintB.value.set(m.tintB[0], m.tintB[1], m.tintB[2]); else f.uTintB.value.set(1.09, 1.0, .85);
    f.uFogCol.value.set(m.fog);
    this.fogBase = (m.fd ?? .0015) * .55; f.uFogK.value = this.fogBase * (LV[this.lv]?.fog ?? 1);
    if (dir) f.uSunDirW.value.copy(dir);
    f.uSunColW.value.set(m.sun).multiplyScalar((m.si ?? 3) * .22);
  }
  begin() { this.R.setRenderTarget(this.rt); this.R.clear(); }
  end(dt, t, C) {
    const f = this.mF.uniforms;
    f.uTime.value = t % 60;
    if (C) { f.nf.value.set(C.near, C.far); C.updateMatrixWorld(); const e = C.matrixWorld.elements, p = C.projectionMatrix.elements; f.uCamPos.value.set(e[12], e[13], e[14]); f.uCamR.value.set(e[0], e[1], e[2]); f.uCamU.value.set(e[4], e[5], e[6]); f.uCamB.value.set(e[8], e[9], e[10]); f.pj.value.set(1 / p[0], 1 / p[5], p[8] / p[0], p[9] / p[5]); }
    const R = this.R;
    if (this.rtB && this.rt) { // bright-pass + separable blur at quarter res, then composite in the main pass
      const [b0, b1] = this.rtB;
      this.q.material = this.mX; this.mX.uniforms.tC.value = this.rt.texture;
      R.setRenderTarget(b0); R.render(this.sc, this.cam);
      const blur = (src, dst, dx, dy) => { this.q.material = this.mB; this.mB.uniforms.tC.value = src.texture; this.mB.uniforms.uDir.value.set(dx, dy); R.setRenderTarget(dst); R.render(this.sc, this.cam); };
      const tx = 1 / b0.width, ty = 1 / b0.height;
      blur(b0, b1, tx, 0); blur(b1, b0, 0, ty);
      blur(b0, b1, tx * 2.2, 0); blur(b1, b0, 0, ty * 2.2);
      f.tB.value = b0.texture;
      this.q.material = this.mK; this.mK.uniforms.tC.value = this.rt.texture;
      R.setRenderTarget(this.rtK); R.render(this.sc, this.cam);
      f.tK.value = this.rtK.texture;
    }
    this.q.material = this.mF;
    R.setRenderTarget(null);
    R.render(this.sc, this.cam);
  }
}
const clampLv = v => Math.min(LV.length - 1, Math.max(0, v | 0));
