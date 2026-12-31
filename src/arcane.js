// Arcane-style picture pipeline: the world is drawn into a linear HDR target, then one painterly pass turns it into
// the final frame - a Kuwahara brush-smear, soft posterised tone bands, inked luminance/depth edges, a warm-gold /
// indigo-teal split-tone grade, a touch of chromatic fringe and glow, painted aerial perspective, vignette and grain.
// Strength scales with the graphics quality level; level 4 renders direct like the old build.
import * as THREE from 'three';

const VS = 'varying vec2 vU; void main(){ vU=uv; gl_Position=vec4(position.xy,0.,1.); }';
const FS = `
varying vec2 vU;
uniform sampler2D tC, tD, tB;
uniform vec2 px, nf;
uniform float uPaint, uPoster, uInk, uCA, uBloom, uExp, uSat, uTime, uVig, uFogK, uAO;
uniform vec3 uFogCol, uSunDirW, uSunColW, uCamPos, uCamR, uCamU, uCamB, uTintA, uTintB;
uniform vec3 uTurn; // xy: directional offset in UV space, z: strength
uniform vec4 pj;
vec3 tex(vec2 u){ return texture2D(tC, clamp(u, vec2(0.), vec2(1.))).rgb; }
vec3 turnTap(vec2 u, vec3 centre){
  // Reject taps on the view model so it cannot streak into the background.
  return textureLod(tD, u, 0.).r < .041 ? centre : textureLod(tC, u, 0.).rgb;
}
float lum(vec3 c){ return dot(c, vec3(.2126,.7152,.0722)); }
vec3 curve(vec3 c){ c *= uExp; return clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14), 0., 1.); }
vec3 enc(vec3 c){ vec3 lo = c*12.92, hi = 1.055*pow(max(c, vec3(1e-5)), vec3(1./2.4))-.055; return mix(lo, hi, step(vec3(.0031308), c)); }
float lz(vec2 u){ float d = textureLod(tD, u, 0.).r; return nf.x*nf.y/max(nf.y-d*(nf.y-nf.x), .0001); }
vec3 vpos(vec2 u, float z){ return vec3(((u*2.-1.)*pj.xy+pj.zw)*z, -z); }
vec3 wpos(vec2 u, float z){ vec3 v = vpos(u, z); return uCamPos + uCamR*v.x + uCamU*v.y + uCamB*v.z; }
float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1,311.7)))*43758.5453); }
// All active presets select the same four offsets per quadrant: r² + .8
// is in [2,4). Reuse the centre and shared edges, keeping tie order intact.
void quadrant(vec3 a, vec3 b, vec3 c, vec3 d, inout vec3 best, inout float bv){
  vec3 m = (a+b+c+d)*.25;
  vec3 v = (a*a+b*b+c*c+d*d)*.25 - m*m;
  float va = v.r+v.g+v.b;
  if(va < bv){ bv = va; best = m; }
}
vec3 kuw(vec2 uv, vec3 raw, vec3 right, vec3 up){
  vec3 left = tex(uv-vec2(px.x,0.)), down = tex(uv-vec2(0.,px.y));
  vec3 best = raw; float bv = 1e9;
  quadrant(raw,down,left,tex(uv-px),best,bv);
  quadrant(raw,down,right,tex(uv+vec2(px.x,-px.y)),best,bv);
  quadrant(raw,up,right,tex(uv+px),best,bv);
  quadrant(raw,up,left,tex(uv+vec2(-px.x,px.y)),best,bv);
  return best;
}
void main(){
  vec2 uv = vU;
  float d = texture2D(tD, uv).r;
  bool own = d < .041; // the weapon in hand (squeezed into the nearest depth by weapons.draw): keep it crisp
  vec3 raw = tex(uv);
  vec3 right = tex(uv+vec2(px.x,0.)), up = tex(uv+vec2(0.,px.y));
  vec3 c = mix(raw, kuw(uv,raw,right,up), uPaint*(own ? .12 : 1.));
  vec3 glow = uBloom > 0. && !own ? texture2D(tB, uv).rgb * uBloom : vec3(0.);
  c += glow;
  float z = d < .9999 ? nf.x*nf.y/max(nf.y-d*(nf.y-nf.x), .0001) : 4000.;
  vec3 disp = enc(curve(c));
  // Chromatic fringe grows toward the corners, like the show's lensing (taps the raw frame, so it runs before AO/fog).
  // Skipped on the weapon in hand (own): the taps mix bloom from the bright scene behind into the gun's red/blue
  // channels, which turned the weapon purple whenever the sun, muzzle flash or lightning brightened the frame.
  if(uCA > 0. && !own){
    vec2 off = (uv-.5)*.0042*uCA;
    vec3 ra = tex(uv+off) + (uBloom > 0. ? texture2D(tB, uv+off).rgb*uBloom : vec3(0.)), rb = tex(uv-off) + (uBloom > 0. ? texture2D(tB, uv-off).rgb*uBloom : vec3(0.));
    vec3 cr = enc(curve(ra)), cb = enc(curve(rb)); // bloom included: sampling the raw frame alone would erase the halo's R/B and leave a green fringe
    disp = mix(disp, vec3(cr.r, disp.g, cb.b), .18+.5*uPaint);
  }
  // Only sample this frame, along the turn. Leave the reticle area and weapon sharp.
  if(uTurn.z > 0. && !own){
    vec2 r = uv-.5;
    float weight = uTurn.z * smoothstep(.0144, .21, dot(r,r));
    if(weight > 0.){
      vec2 o = uTurn.xy;
      vec3 trail = (turnTap(uv+o*.4, raw) + turnTap(uv-o*.4, raw))*.31
                 + (turnTap(uv+o, raw) + turnTap(uv-o, raw))*.19;
      disp = mix(disp, enc(curve(trail + glow)), weight);
    }
  }
  float aoF = 1., fogMix = 0.; vec3 fogLin = vec3(0.);
  // The ink and AO passes use the same right and upper depth samples.
  float zr = z, zu = z;
  if(!own && d < .9999){
    zr = lz(uv+vec2(px.x,0.)); zu = lz(uv+vec2(0.,px.y));
  }
  if(uAO > 0. && !own && d < .9999 && z < 140.){ // ambient occlusion from depth: six hemisphere taps in view space
    vec3 pv = vpos(uv, z);
    float zl = lz(uv-vec2(px.x,0.)), zd = lz(uv-vec2(0.,px.y));
    vec3 dxv = abs(zl-z) < abs(zr-z) ? pv-vpos(uv-vec2(px.x,0.), zl) : vpos(uv+vec2(px.x,0.), zr)-pv;
    vec3 dyv = abs(zd-z) < abs(zu-z) ? pv-vpos(uv-vec2(0.,px.y), zd) : vpos(uv+vec2(0.,px.y), zu)-pv;
    vec3 nn = normalize(cross(dxv, dyv)); if(dot(nn, pv) > 0.) nn = -nn; /* face the eye, not the view plane: nn.z turns negative on ground seen from a raised pitch and would invert the hemisphere */ if(nn.x != nn.x || nn.y != nn.y || nn.z != nn.z) nn = vec3(0., 0., 1.);
    vec3 tv = normalize(cross(nn, abs(nn.y) > .9 ? vec3(1.,0.,0.) : vec3(0.,1.,0.)));
    vec3 bv = cross(nn, tv);
    float rad = clamp(z*.04, .03, .45), occ = 0.;
    // Fixed sample angles: let the shader compiler fold the trigonometry
    // and issue the six independent depth reads without a dynamic loop.
    #pragma unroll_loop_start
    for(int i = 0; i < 6; i++){
      {
        const float tt = (float(UNROLLED_LOOP_INDEX)+.5)/6.;
        const float aa = float(UNROLLED_LOOP_INDEX)*2.39996;
        const float hh = sqrt(1.-tt*tt);
        vec3 dir = tv*cos(aa)*hh + bv*sin(aa)*hh + nn*tt;
        vec3 sp = pv + dir*rad*(.35+.65*tt);
        vec2 su = (sp.xy/max(-sp.z,.001) - pj.zw)/pj.xy*.5+.5;
        float q = lz(su);
        // Compare surface positions, retaining the grazing-angle correction.
        vec3 delta = vpos(su, q)-pv;
        float dist = length(delta), height = dot(delta, nn);
        bool valid = sp.z <= -.01 && all(greaterThanEqual(su,vec2(0.))) && all(lessThanEqual(su,vec2(1.)));
        if(valid && q > .001 && q < -sp.z && dist < rad) {
          occ += (1.-smoothstep(rad*.5, rad, dist))*smoothstep(.012+z*.0005, .035+z*.0005, height);
        }
      }
    }
    #pragma unroll_loop_end
    aoF = clamp(1. - (occ/6.)*uAO*mix(1., .3, smoothstep(25., 140., z)), .55, 1.);
  }
  if(!own && uFogK > 0.){ // volumetric height fog: six steps along the view ray, density falls with height, sun forward-scatter (Mie)
    vec3 ro = uCamPos;
    vec3 Pp = wpos(uv, d < .9999 ? min(z, 600.) : 600.);
    float maxD = max(length(Pp-ro), .001);
    vec3 rd = (Pp-ro)/maxD;
    // Constant fog colour: the six transmittances multiply, so add optical
    // depths and exponentiate once. Retain all six original height samples.
    float stepL = maxD/6., density = 0.;
    for(int i = 0; i < 6; i++){
      float y = ro.y + rd.y*(stepL*(float(i)+.5));
      density += exp(-max(y-1., 0.)*.05);
    }
    float fogF = 1.-exp(-density*uFogK*stepL);
    float sd2 = max(dot(rd, uSunDirW), 0.);
    float mie = pow(sd2, 5.)*.30 + pow(sd2, 48.)*1.15;
    fogLin = uFogCol*fogF + uSunColW*mie*fogF*1.5; fogMix = fogF;
  }
  if(aoF < 1.) disp *= aoF; // AO + fog land in display space, after the fringe taps (which sample the raw frame)
  if(fogMix > 0.) disp = mix(disp, enc(curve(fogLin)), fogMix);
  float l = lum(disp);
  // Mood split-tone, its indigo shadow lift and the saturation boost belong to the world: on the weapon and arms
  // in hand they turned neutral gunmetal/skin blue-violet whenever the sun, muzzle flash or lightning lit them.
  if(!own){
    disp *= mix(uTintA, uTintB, smoothstep(.02,.78,l)); // mood split-tone: indigo-teal shadows/gold highlights by default, warm-warm at golden hour
    disp += vec3(.006,.010,.030)*(1.-smoothstep(0.,.45,l));
    disp = mix(vec3(l), disp, uSat);
    disp = clamp(disp*1.07-.025, 0., 1.);
  } else disp = clamp(disp, 0., 1.);
  if(uPoster > 0.){ float lv = 13.; float dn = (hash(gl_FragCoord.xy)-.5)/lv*.12; vec3 p = floor((disp+dn)*lv+.5)/lv; disp = mix(disp, p, uPoster*(own ? .35 : 1.)); } // painted tone bands
  if(uInk > 0. && !own && d < .9999){ // inked edges from luminance steps and silhouettes in depth (never on the sky)
    float e = max(abs(lum(right)-lum(raw)), abs(lum(up)-lum(raw)));
    float dz = abs(zr-z) + abs(zu-z);
    float ink = clamp(e*1.15 + clamp(dz*.045, 0., 1.)*.6, 0., 1.)*uInk;
    disp *= 1. - ink*.3*(.5+.5*exp(-z*.008));
  }
  vec2 e2 = uv-.5; disp *= 1.-dot(e2,e2)*uVig;
  disp += (hash(gl_FragCoord.xy+fract(uTime)*371.)-.5)*(.0025+.003*(1.-l)); // canvas grain (barely-there texture)
  gl_FragColor = vec4(clamp(disp, 0., 1.), 1.);
}`;

const FSX = `varying vec2 vU; uniform sampler2D tC; uniform float uThr, uKnee;
void main(){ vec3 c = texture2D(tC, vU).rgb; float l = dot(c, vec3(.2126,.7152,.0722)); float k = smoothstep(uThr-uKnee*.5, uThr+uKnee*.5, l); gl_FragColor = vec4(c*k, 1.); }`;
const FSB = `varying vec2 vU; uniform sampler2D tC; uniform vec2 uDir;
void main(){ vec3 c = texture2D(tC, vU).rgb*.227027;
  c += (texture2D(tC, vU+uDir).rgb + texture2D(tC, vU-uDir).rgb)*.194594;
  c += (texture2D(tC, vU+uDir*2.).rgb + texture2D(tC, vU-uDir*2.).rgb)*.121621;
  c += (texture2D(tC, vU+uDir*3.).rgb + texture2D(tC, vU-uDir*3.).rgb)*.054054;
  c += (texture2D(tC, vU+uDir*4.).rgb + texture2D(tC, vU-uDir*4.).rgb)*.016216;
  gl_FragColor = vec4(c, 1.); }`;
// The four active presets use the same 3x3 footprint (original radii 1.1–1.5 px).
const LV = [
  { paint: .80, poster: .60, ink: .70, ca: 1.0, glow: .5, ao: .8, fog: 1.0 },
  { paint: .75, poster: .55, ink: .65, ca: .8, glow: .45, ao: .8, fog: 1.0 },
  { paint: .68, poster: .48, ink: .55, ca: .6, glow: .35, ao: .5, fog: .85 },
  { paint: .55, poster: .40, ink: .5, ca: .4, glow: .25, ao: .3, fog: .55 },
  { fog: 0 }, { fog: 0 }, { fog: 0 },
];

// The same angular speed gives the same blur at 30 or 120 fps. Ramp from
// 90 to 270 degrees/sec and cap the reach of the four filtered samples.
export function turnBlur(out, turn, dt, width, height) {
  const angle = turn?.length() || 0;
  if (dt <= 0 || angle <= dt * Math.PI / 2) return out.set(0, 0, 0);
  const k = THREE.MathUtils.smoothstep(angle / dt, Math.PI / 2, 1.5 * Math.PI);
  const radius = Math.min(4, (1.5 + 2 * k) * height / 1080);
  return out.set(turn.x / angle * radius / width, turn.y / angle * radius / height, .68 * k);
}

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
        u('uTurn', new THREE.Vector3()),
        { tC: { value: null }, tD: { value: null }, tB: { value: null }, px: { value: new THREE.Vector2() }, nf: { value: new THREE.Vector2(.08, 4200) }, uFogCol: { value: new THREE.Color('#d9a06b') }, uSunDirW: { value: new THREE.Vector3(0, 1, 0) }, uSunColW: { value: new THREE.Color(0) }, uCamPos: { value: new THREE.Vector3() }, uCamR: { value: new THREE.Vector3(1, 0, 0) }, uCamU: { value: new THREE.Vector3(0, 1, 0) }, uCamB: { value: new THREE.Vector3(0, 0, 1) }, uTintA: { value: new THREE.Vector3(.90, 1.03, 1.24) }, uTintB: { value: new THREE.Vector3(1.09, 1.0, .85) }, pj: { value: new THREE.Vector4(1, 1, 0, 0) } },
        u('uPaint', .92), u('uPoster', .66), u('uInk', .9), u('uCA', .8), u('uBloom', .9), u('uExp', 1.15), u('uSat', 1.28), u('uTime', 0), u('uVig', .9), u('uFogK', .0009), u('uAO', .7)),
    });
    this.q.material = this.mF;
    this.mX = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FSX, uniforms: { tC: { value: null }, uThr: { value: 1.0 }, uKnee: { value: .55 } }, depthTest: false, depthWrite: false, toneMapped: false });
    this.mB = new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: FSB, uniforms: { tC: { value: null }, uDir: { value: new THREE.Vector2() } }, depthTest: false, depthWrite: false, toneMapped: false });
    this.rtB = null; this.bloomLv = .9; this.bm = 1;
  }
  get on() { return this.ok && this.lv < 4; }
  size(lv = this.lv) {
    if (!this.ok) return;
    const s = this.R.getDrawingBufferSize(this.sz), w = Math.max(8, s.x), h = Math.max(8, s.y);
    if (this.rt && this.rt.width === w && this.rt.height === h && lv === this.lv) return;
    this.rt?.depthTexture?.dispose(); this.rt?.dispose(); this.rtB?.forEach(t => t.dispose()); this.rtB = null;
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
      this.rtB = [new THREE.WebGLRenderTarget(bw, bh, bo), new THREE.WebGLRenderTarget(bw, bh, bo)]; }
    const f = this.mF.uniforms;
    f.tC.value = this.rt.texture; f.tD.value = this.rt.depthTexture;
    f.px.value.set(1 / w, 1 / h);
    f.uPaint.value = L.paint; this.posterLv = L.poster; f.uPoster.value = L.poster * (this.mp ?? 1); f.uInk.value = L.ink; f.uCA.value = L.ca; this.bloomLv = L.glow * 3.4; f.uBloom.value = this.bloomLv * (this.bm ?? 1); f.uAO.value = L.ao; f.uFogK.value = (this.fogBase ?? .0009) * L.fog;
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
  end(dt, t, C, turn) {
    const f = this.mF.uniforms;
    turnBlur(f.uTurn.value, turn, dt, this.rt.width, this.rt.height);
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
    }
    this.q.material = this.mF;
    R.setRenderTarget(null);
    R.render(this.sc, this.cam);
  }
}
const clampLv = v => Math.min(LV.length - 1, Math.max(0, v | 0));
