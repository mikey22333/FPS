// Instanced trees, palms, shrubs and grass. Wind runs in the shared leaf shader.
import * as THREE from 'three';
import { InstanceBatch } from './instances.js';
import { wind } from './wind.js';
import { rng, U } from './textures.js';

const mk = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
const CE = { vein: [0, 0, 1, 1], light: [2, 0, 1, 1], coco: [0, 1, 2, 1], royal: [2, 1, 2, 1], yellow: [0, 2, 1, 1], pink: [1, 2, 1, 1], tuft: [2, 2, 1, 1], banana: [3, 2, 1, 1], creeper: [0, 3, 1, 1], croton: [1, 3, 1, 1], mass: [2, 3, 2, 1] };
function leafAtlas() {
  const S = 1024, q = 256, C = mk(S), c = C.getContext('2d'), rn = rng(11);
  const at = (n, fn) => { const [a, b, w, h] = CE[n]; c.save(); c.beginPath(); c.rect(a * q, b * q, w * q, h * q); c.clip(); c.translate(a * q, b * q); fn(w * q, h * q); c.restore(); };
  const leaf = (x, y, l, w, a, h, s, v) => { c.save(); c.translate(x, y); c.rotate(a); const g = c.createLinearGradient(0, -w, 0, w); g.addColorStop(0, `hsl(${h},${s}%,${v * 1.25}%)`); g.addColorStop(.5, `hsl(${h},${s}%,${v}%)`); g.addColorStop(1, `hsl(${h},${s}%,${v * .72}%)`); c.fillStyle = g; c.beginPath(); c.moveTo(0, 0); c.quadraticCurveTo(l * .4, -w, l, 0); c.quadraticCurveTo(l * .4, w, 0, 0); c.fill(); c.strokeStyle = `hsla(${h},${s}%,${v * 1.5}%,.5)`; c.lineWidth = .8; c.beginPath(); c.moveTo(0, 0); c.lineTo(l * .9, 0); c.stroke(); c.restore(); };
  const cluster = (n, N, L, W, H, Sx, V, o = {}) => at(n, (w, h) => { for (let i = 0; i < N; i++) { const t = i / N, a = rn() * 6.283, r = Math.pow(rn(), .62) * (w * .5 - L * .75), x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r * (o.sq || 1); leaf(x, y, L * (.7 + rn() * .5), W * (.7 + rn() * .5), a + (rn() - .5) * 2.4 + (o.droop || 0), H + (rn() - .5) * 18, Sx + rn() * 12, V * (.55 + .75 * t) * (.85 + rn() * .3)); } o.after?.(w, h); });
  // Opaque surface detail only. The mesh defines each leaf's silhouette and central fold.
  at('vein', (w, h) => {
    const g = c.createLinearGradient(0, 0, 0, h);
    for (const [t, v] of [[0, 180], [.43, 228], [.49, 206], [.5, 255], [.51, 187], [.57, 210], [1, 171]]) g.addColorStop(t, `rgb(${v},${v},${v})`);
    c.fillStyle = g; c.fillRect(0, 0, w, h);
    const veinRng = rng(28);
    for (let i = -2; i < 10; i++) for (const side of [-1, 1]) {
      const x = (i + veinRng() * .34) * w / 9, reach = w * (.22 + veinRng() * .08);
      c.beginPath(); c.moveTo(x, h / 2); c.quadraticCurveTo(x + w * .14, h * (.5 + side * .11), x + reach, h * (.5 + side * .49));
      c.strokeStyle = 'rgba(66,88,44,.22)'; c.lineWidth = 4; c.stroke();
      c.strokeStyle = 'rgba(255,255,210,.78)'; c.lineWidth = 1.8; c.stroke();
    }
    c.fillStyle = '#ffffbc'; c.fillRect(0, h / 2 - 1.5, w, 3);
  });
  cluster('light', 210, 30, 8, 96, 56, 40); cluster('creeper', 260, 24, 12, 94, 62, 28, { after: (w, h) => { for (let i = 0; i < 26; i++) { const a = rn() * 6.28, r = rn() * 95; c.fillStyle = rn() < .5 ? '#f3c21a' : '#ffd84a'; c.beginPath(); c.arc(w / 2 + Math.cos(a) * r, h / 2 + Math.sin(a) * r, 4 + rn() * 4, 0, 7); c.fill(); } } });
  const flower = (n, N, cols) => cluster(n, 230, 24, 8, 105, 52, 19, { after: (w, h) => { for (let i = 0; i < N; i++) { const a = rn() * 6.28, r = Math.sqrt(rn()) * 104, x = w / 2 + Math.cos(a) * r, y = h / 2 + Math.sin(a) * r; c.fillStyle = cols[rn() * cols.length | 0]; for (let k = 0; k < 5; k++) { c.beginPath(); c.ellipse(x + Math.cos(k * 1.257) * 4.5, y + Math.sin(k * 1.257) * 4.5, 4.4, 3.4, k * 1.257, 0, 7); c.fill(); } } } });
  flower('yellow', 34, ['#f6c515', '#ffd63d', '#e9ae0c']); flower('pink', 70, ['#c2255c', '#e0457b', '#a61e4d']);
  cluster('croton', 190, 34, 8, 72, 55, 31);
  at('mass', (w, h) => { for (let i = 0; i < 900; i++) { const t = i / 900, a = rn() * 6.283, r = Math.pow(rn(), .55), x = w / 2 + Math.cos(a) * r * (w * .47 - 14), y = h / 2 + Math.sin(a) * r * (h * .47 - 14); leaf(x, y, 22 + rn() * 12, 6 + rn() * 4, rn() * 6.28, 108 + (rn() - .5) * 26, 48 + rn() * 12, (13 + 16 * t) * (.8 + rn() * .4) * (1.12 - .4 * y / h)); } });
  const frond = (n, N, L, H, V, dr) => at(n, (w, h) => { const y0 = h / 2; for (const s of [-1, 1]) for (let i = 0; i < N; i++) { const t = i / N, x = 14 + t * (w - 52), l = L * Math.sin(Math.PI * (.14 + .8 * t)) * (.88 + rn() * .2), a = s * (.95 - .55 * t + dr * rn()); leaf(x, y0, l, 4.6, a, H + (rn() - .5) * 16, 44, V * (.75 + rn() * .5)); } c.strokeStyle = `hsl(${H - 22},38%,38%)`; c.lineWidth = 5; c.beginPath(); c.moveTo(0, y0); c.lineTo(w - 26, y0); c.stroke(); });
  frond('coco', 60, 124, 82, 34, .2); frond('royal', 72, 112, 96, 31, .5);
  at('tuft', (w, h) => {
    // Leave gaps between tapered blades, even after filtering. The outer blades arch lower.
    const blade = rng(47);
    for (let i = 0; i < 34; i++) {
      const d = blade() * 2 - 1, x = w * (.5 + d * .17 + (blade() - .5) * .23);
      const ex = w * (.5 + d * .46), ey = h * (.05 + blade() * .39 + d * d * .32);
      const bx = x + (ex - x) * .23 + (blade() - .5) * 36, by = ey + (h - ey) * .22, half = 2 + blade() * 2.2;
      const hue = 78 + blade() * 26, light = 22 + blade() * 15, g = c.createLinearGradient(0, h, 0, ey);
      g.addColorStop(0, `hsl(${hue},40%,12%)`); g.addColorStop(.6, `hsl(${hue},48%,${light}%)`);
      g.addColorStop(1, `hsl(${hue - 10},52%,${light + 9}%)`);
      c.fillStyle = g; c.beginPath(); c.moveTo(x - half, h + 2);
      c.quadraticCurveTo(bx - half, by, ex, ey); c.quadraticCurveTo(bx + half, by, x + half, h + 2); c.fill();
    }
  });
  at('banana', (w, h) => { leaf(4, h / 2, w - 10, 62, 0, 90, 48, 31); c.strokeStyle = 'rgba(210,225,140,.8)'; c.lineWidth = 4; c.beginPath(); c.moveTo(0, h / 2); c.lineTo(w - 14, h / 2); c.stroke(); c.globalCompositeOperation = 'destination-out'; for (let i = 0; i < 16; i++) { const x = 40 + rn() * (w - 90), s = rn() < .5 ? -1 : 1; c.beginPath(); c.moveTo(x, h / 2 + s * 12); c.lineTo(x + 8, h / 2 + s * 70); c.lineTo(x + 13, h / 2 + s * 70); c.fill(); } c.globalCompositeOperation = 'source-over'; });
  // bleed the mean leaf colour of each cell into its empty texels, so filtering never mixes in black
  const im = c.getImageData(0, 0, S, S), d = im.data; for (const n in CE) { const [a, b, w, h] = CE[n].map(v => v * q); let r = 0, g = 0, l = 0, k = 0; for (let y = b; y < b + h; y += 2) for (let x = a; x < a + w; x += 2) { const o = (y * S + x) * 4; if (d[o + 3] > 200) { r += d[o]; g += d[o + 1]; l += d[o + 2]; k++; } } if (!k) continue; r /= k; g /= k; l /= k; for (let y = b; y < b + h; y++) for (let x = a; x < a + w; x++) { const o = (y * S + x) * 4; if (d[o + 3] < 160) { d[o] = r; d[o + 1] = g; d[o + 2] = l; } } }
  const flip = new Uint8Array(S * S * 4); for (let y = 0; y < S; y++) flip.set(d.subarray((S - 1 - y) * S * 4, (S - y) * S * 4), y * S * 4); return flip;
}
export const uv = n => { const [a, b, w, h] = CE[n]; const e = .004; return [a / 4 + e, 1 - (b + h) / 4 + e, (a + w) / 4 - e, 1 - b / 4 - e]; };

function leafMat(map, cutout) {
  const m = new THREE.MeshLambertMaterial({ map, alphaTest: cutout ? .36 : 0, side: THREE.DoubleSide, vertexColors: true });
  m.onBeforeCompile = s => { s.uniforms.uT = wind.time; s.uniforms.windStrength = wind.strength; s.uniforms.uStorm = wind.storm; s.uniforms.uRimC = U.rim; s.uniforms.uRimI = U.rimI; s.uniforms.uSunDir = U.sunDir; s.uniforms.uSunCol = U.sunCol;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float sway; attribute float ao; varying float vAo; varying vec3 vW; varying vec3 vWN; uniform float uT; uniform float windStrength; uniform bool uStorm;')
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      vAo=ao;
      if (uStorm) {
        vec3 ip=vec3(0.);
        #ifdef USE_INSTANCING
          ip=instanceMatrix[3].xyz;
        #endif
        float ph=ip.x*.13+ip.z*.17;
        float gust=1.+windStrength*(.7+.3*sin(uT*.42));
        float g=sin(uT*.9+ph)*.6+sin(uT*.37+ph*.4)*.6;
        transformed.x+=sway*gust*(g*.10+sin(uT*2.6+position.y*1.7+position.x*2.1+ph)*.045);
        transformed.z+=sway*gust*(g*.06+cos(uT*2.2+position.x*1.9+position.z*2.3+ph)*.045);
      } else {
        // Sample the travelling wave in campus coordinates. Turn its push back
        // into local space so randomly rotated plants still bend together.
        vec2 p=position.xz, axis=vec2(1.,0.);
        #ifdef USE_INSTANCING
          p=(instanceMatrix*vec4(position,1.)).xz;
          axis=normalize(instanceMatrix[0].xz);
        #endif
        float wave=sin(uT*1.38-dot(p,vec2(.31,.087)));
        float ripple=sin(uT*2.4-dot(p,vec2(.66,.38))+position.y*.75);
        float flutter=sin(uT*4.1-dot(p,vec2(1.9,-1.3))+position.y*2.4);
        vec2 push=vec2(1.,.28)*(.12+.12*wave+.046*ripple)+vec2(.021*flutter,.027*ripple-.018*flutter);
        transformed.xz+=sway*windStrength*vec2(dot(push,axis),dot(push,vec2(-axis.y,axis.x)));
      }`)
      .replace('#include <defaultnormal_vertex>', '#include <defaultnormal_vertex>\n{ vec3 wn=objectNormal;\n#ifdef USE_INSTANCING\nwn=mat3(instanceMatrix)*wn;\n#endif\nvWN=mat3(modelMatrix)*wn; }').replace('#include <project_vertex>', '{ vec4 wp4=vec4(transformed,1.);\n#ifdef USE_INSTANCING\nwp4=instanceMatrix*wp4;\n#endif\nvW=(modelMatrix*wp4).xyz; }\n#include <project_vertex>');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAo; varying vec3 vW; varying vec3 vWN; uniform vec3 uRimC; uniform float uRimI; uniform vec3 uSunDir, uSunCol;')
      .replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 lc = diffuseColor.rgb; float ll = dot(lc, vec3(.333)); diffuseColor.rgb = mix(vec3(ll), lc, .88);
        float patchTone = .5 + .25*sin(dot(vW.xz,vec2(.47,.29))) + .25*sin(dot(vW.xz,vec2(-.19,.31))+vW.y*.8);
        diffuseColor.rgb *= mix(vec3(.74,.88,.94), vec3(1.12,1.02,.72), smoothstep(.15,.85,patchTone)*mix(.45,1.,vAo)); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*vec3(.74,.92,1.22)+vec3(.006,.010,.036), (1.-clamp(ll*1.6,0.,1.))*.35); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 Vv = normalize(vViewPosition); float fr = pow(1.-abs(dot(normalize(vNormal), Vv)), 2.5);
      // Tint grazing light with the pigment of individual leaves in the top-left atlas tile.
      vec3 rim = (vMapUv.x < .25 && vMapUv.y > .75) ? min(vec3(1.), .14 + diffuseColor.rgb * 2.8) : vec3(1.);
      totalEmissiveRadiance += rim * uRimC * fr * uRimI * .5 * (0.35+0.65*vAo);
      { vec3 Vw=normalize(cameraPosition-vW); float thru=pow(clamp(dot(Vw,-uSunDir),0.,1.),2.5); float f2=clamp(abs(dot(normalize(vWN),uSunDir))*.6+.4,0.,1.); totalEmissiveRadiance += diffuseColor.rgb * uSunCol * thru * f2 * 1.5; } }`)
      .replace('float faceDirection = gl_FrontFacing ? 1.0 : - 1.0;', 'float faceDirection = 1.0;')
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\n reflectedLight.indirectDiffuse*=vAo; reflectedLight.directDiffuse*=mix(.35,1.,vAo);');
    // Modelled leaves have opaque UVs. Only the grass and distant cards need
    // mip coverage compensation and discard, before the pigment and lighting.
    if (cutout) s.fragmentShader = s.fragmentShader.replace('#include <alphatest_fragment>', '')
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec2 tx=vMapUv*1024.; float lod=max(0.,.5*log2(max(dot(dFdx(tx),dFdx(tx)),dot(dFdy(tx),dFdy(tx))))); diffuseColor.a*=1.+lod*.32; }
        #include <alphatest_fragment>`);
    s.fragmentShader = s.fragmentShader.replace('#include <normal_fragment_begin>', 'vec3 normal=normalize(vNormal); vec3 nonPerturbedNormal=normal; float faceDirection=1.;').replace('#include <lights_lambert_pars_fragment>', THREE.ShaderChunk.lights_lambert_pars_fragment.replace('saturate( dot( geometryNormal, directLight.direction ) )', 'saturate( dot( geometryNormal, directLight.direction )*.62+.38 )')); };
  m.customProgramCacheKey = () => cutout ? 'sg-leaf-cutout' : 'sg-leaf'; return m;
}
class G { // geometry accumulator
  constructor() { this.p = []; this.n = []; this.u = []; this.c = []; this.s = []; this.a = []; this.i = []; }
  vertex(p, n, u, v, col, sw, ao, value = 1) {
    this.p.push(...p); this.n.push(...n); this.u.push(u, v);
    this.c.push(col[0] * value, col[1] * value, col[2] * value); this.s.push(sw); this.a.push(ao);
  }
  // Keep the sample footprint inside the opaque vein tile even when a leaf spans just a few pixels.
  blade(p, n, t, side, col, sw, ao, value) {
    this.vertex(p, n, vein[0] + (.10 + t * .80) * (vein[2] - vein[0]), vein[1] + (.5 + side * .40) * (vein[3] - vein[1]), col, sw, ao, value);
  }
  // Grass normals follow the whole clump, so adjoining strips shade continuously.
  bent(ang, radius, hw, h, lean, bow, segs, [u0, v0, u1, v1]) {
    const k0 = this.p.length / 3, dx = Math.cos(ang), dz = Math.sin(ang);
    for (let j = 0; j <= segs; j++) {
      const t = j / segs, out = radius + lean * t + bow * t * t, y = h * t - .06;
      for (const side of [-1, 1]) {
        const x = dx * out - dz * hw * side, z = dz * out + dx * hw * side;
        this.p.push(x, y, z); this.n.push(...norm([x, .32 + y * .4, z]));
        this.u.push(side < 0 ? u0 : u1, v0 + (v1 - v0) * t);
        this.c.push(.86, .9, .78); this.s.push(h * .64 * t * t); this.a.push(.28 + .72 * t);
      }
      if (j < segs) { const a = k0 + j * 2; this.i.push(a, a + 2, a + 3, a, a + 3, a + 1); }
    }
  }
  tube(P, R, sides, col, v = 1) { const k0 = this.p.length / 3; P.forEach((p, i) => { const q = P[Math.min(i + 1, P.length - 1)], o = P[Math.max(i - 1, 0)], d = norm([q[0] - o[0], q[1] - o[1], q[2] - o[2]]), a = norm(cross(d, Math.abs(d[0]) > .9 ? [0, 0, 1] : [1, 0, 0])), b = cross(d, a); for (let j = 0; j <= sides; j++) { const t = j / sides * 6.2832, c = Math.cos(t), s = Math.sin(t), n = [a[0] * c + b[0] * s, a[1] * c + b[1] * s, a[2] * c + b[2] * s]; this.p.push(p[0] + n[0] * R[i], p[1] + n[1] * R[i], p[2] + n[2] * R[i]); this.n.push(...n); this.u.push(j / sides * Math.max(1, Math.round(R[0] * 6.28 / 1)), p[1] * v / 1.6 + i * .3); this.c.push(...col); this.s.push(0); this.a.push(i ? 1 : .55); } }); for (let i = 0; i < P.length - 1; i++) for (let j = 0; j < sides; j++) { const a = k0 + i * (sides + 1) + j, b = a + sides + 1; this.i.push(a, a + 1, b + 1, a, b + 1, b); } }
  geo() { const g = new THREE.BufferGeometry(), f = (n, v, k) => g.setAttribute(n, new THREE.Float32BufferAttribute(v, k)); f('position', this.p, 3); f('normal', this.n, 3); f('uv', this.u, 2); f('color', this.c, 3); f('sway', this.s, 1); f('ao', this.a, 1); g.setIndex(this.i); return g; }
}
const norm = v => { const l = Math.hypot(...v) || 1; return v.map(x => x / l); }, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const vein = uv('vein'), up = [0, 1, 0];
const add = (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s];
const mix = (a, b, t) => add(a, add(b, a, -1), t);
const across = d => norm(cross(d, Math.abs(d[1]) > .95 ? [1, 0, 0] : up));
const radial = (u, v, a) => add(add([0, 0, 0], u, Math.cos(a)), v, Math.sin(a));

// Tapered triangular stems use the same wind weights as their attached leaves.
function stem(g, a, b, r, end, col, wa, wb) {
  const d = norm(add(b, a, -1)), u = across(d), v = cross(u, d), k = g.s.length;
  if (!end) g.blade(b, up, .9, 0, col, wb, .78, 1);
  for (let j = 0; j < 3; j++) {
    const n = radial(u, v, j * Math.PI * 2 / 3), light = norm(add(up, n, .85));
    g.blade(add(a, n, r), light, .1, 0, col, wa, .54, .75);
    if (!end) {
      g.i.push(k + 1 + j, k, k + 1 + (j + 1) % 3);
      continue;
    }
    g.blade(add(b, n, end), light, .9, 0, col, wb, .78, 1);
    const l = k + 2 * j, m = k + 2 * ((j + 1) % 3);
    g.i.push(l, l + 1, m, m, l + 1, m + 1);
  }
}

// A raised midrib, rolled margins and a drooping point. Lighting blends leaf and crown normals.
const oval = [[0, 0], [.27, -.96], [.66, -.88], [1, 0], [.61, .94], [.24, .84]];
const rounded = [[0, 0], [.18, -.76], [.47, -1], [.76, -.62], [1, 0], [.73, .74], [.44, 1], [.14, .68]];
function blade(g, root, d, side, length, width, curl, color, light, wind, ao, outline) {
  const normal = cross(side, d), k = g.s.length;
  // At middle distance the two halves hinge along the root-to-tip axis.
  if (!outline) {
    const fold = add(add(root, d, length * .43), normal, -curl * .7);
    g.blade(root, light, .2, 0, color, wind, ao, .72);
    g.blade(add(root, d, length), light, .8, 0, color, wind, ao, 1.19);
    for (const s of [-1, 1]) g.blade(add(fold, side, s * width), norm(add(light, side, s * .35)), .45, s * .6, color, wind, ao, .94 + s * .1);
    g.i.push(k, k + 2, k + 1, k, k + 1, k + 3);
    return;
  }
  const ridge = add(add(root, d, length * .43), normal, curl);
  g.blade(ridge, light, .43, 0, color, wind, ao, 1.06);
  for (let j = 0; j < outline.length; j++) {
    const [t, s] = outline[j];
    let p = add(add(root, d, t * length), side, s * width);
    p = add(p, normal, curl * (s ? Math.sin(t * Math.PI) * .59 - t * .32 : -t * .43));
    const n = norm(add(add(light, side, s * .36), d, (t - .45) * .54));
    g.blade(p, n, t, s, color, wind, ao, .69 + t * .46 + s * .08);
    g.i.push(k, k + 1 + j, k + 1 + (j + 1) % outline.length);
  }
}

// Linear RGB for mature leaves and fresh growth.
const greens = {
  broad: [[.036, .19, .024], [.19, .44, .047]], dark: [[.018, .125, .026], [.09, .30, .045]],
  light: [[.065, .24, .032], [.23, .47, .05]], bush: [[.021, .15, .026], [.115, .36, .032]],
  croton: [[.085, .135, .018], [.35, .39, .055]], creeper: [[.05, .13, .012], [.14, .28, .026]],
  pink: [[.018, .078, .022], [.08, .20, .028]], yellow: [[.022, .10, .025], [.085, .22, .03]],
};
const blossoms = { pink: [.96, .032, .23], yellow: [1, .58, .012], creeper: [1, .65, .025] };

function spray(g, o, rn, c, out, support, size, inner, mid, ncl, shade) {
  const u = across(out), v = cross(u, out), base = add(c, out, -size * .60);
  const [old, fresh] = greens[o.cell], bloom = blossoms[o.cell], phase = rn() * 6.28;
  const outline = mid ? null : o.trunk === false ? rounded : oval;
  const wood = [.094, .061, .020], stalk = [.092, .135, .022];
  const wind = Math.min(1, o.h * .14) * (inner ? .25 : .58 + .34 * c[1] / o.h);
  stem(g, support, base, size * .033, mid ? 0 : size * .015, wood, 0, wind * .5);
  // The same shoots and leaf anchors survive the first LOD transition.
  for (let j = 0; j < 4; j++) {
    const ray = radial(u, v, phase + j * Math.PI / 2 + rn() * .45);
    const tip = add(add(c, ray, size * (.38 + rn() * .29)), out, size * (.06 + rn() * .38));
    const axis = norm(add(tip, base, -1)), left = across(axis), top = cross(left, axis), roll = rn() * 6.28;
    const tone = rn() * .55, flash = rn();
    stem(g, base, tip, size * .016, mid ? 0 : size * .004, stalk, wind * .5, wind);
    for (let i = 0; i < 8; i++) {
      const t = .18 + .115 * i, root = mix(base, tip, t);
      const a = roll + (i >> 1) * 1.28 + (i % 2) * Math.PI + rn() * .5;
      const d = norm(add(add(radial(left, top, a), axis, .38 + rn() * .65), up, rn() * .54 - .24));
      const side = norm(cross(d, add(add(up, out, .38), ray, rn() - .5)));
      const length = size * (.30 + rn() * .255) * (mid ? 1.22 : 1), width = length * (.195 + .105 * rn()) * (mid ? 1.43 : 1);
      const tint = mix(old, fresh, Math.min(1, tone * t + rn() * .44));
      if (mid && (i % 4 === 1 || i % 4 === 2)) continue;
      const light = norm(add(ncl(root), cross(side, d), .62)), occlusion = shade(add(root, d, length * .55));
      blade(g, root, d, side, length, width, length * .092, tint, light, wind * (.5 + t * .5), occlusion, outline);
    }
    if (!inner && bloom && flash < (o.cell === 'pink' ? .8 : .48)) {
      const radius = size * (mid ? .18 : .15);
      for (let i = 0; i < 5; i++) {
        const d = norm(add(radial(left, top, roll + i * 1.257), axis, .43));
        blade(g, tip, d, norm(cross(d, axis)), radius, radius * .45, radius * .17, bloom, ncl(tip), wind, .95, mid ? null : oval);
      }
    }
  }
}

// A low-cost, peaked lobe for the skyline and baked shadows. Its centre projects out of the rim plane.
function lobe(g, c, out, size, rect, col, sw, ncl, shade) {
  const x = across(out), y = cross(x, out), k = g.s.length;
  const [u0, v0, u1, v1] = rect, peak = add(c, out, size * .51);
  g.vertex(peak, ncl(peak), (u0 + u1) / 2, (v0 + v1) / 2, col, sw, shade(peak));
  for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    const p = add(add(c, x, a * size), y, b * size);
    g.vertex(p, ncl(p), a < 0 ? u0 : u1, b < 0 ? v0 : v1, col, sw, shade(p));
  }
  for (let i = 0; i < 4; i++) g.i.push(k, k + i + 1, k + (i + 1) % 4 + 1);
}

function broad(seed, o, mid = false) {
  const rn = rng(seed), L = new G(), W = new G(), H = o.h, cy = o.cy ?? H * .68, R = o.r, Ry = o.ry, cc = [0, cy - Ry * .35, 0];
  const supports = [], shoots = rng(139 * seed);
  if (o.trunk !== false) {
    const top = cy - Ry * .35, bx = (rn() - .5) * .5, bz = (rn() - .5) * .5;
    const apex = [bx * 1.3, top + Ry * .5, bz * 1.3]; supports.push(apex);
    W.tube([[0, -.6, 0], [bx * .3, top * .35, bz * .3], [bx, top * .75, bz], apex], [o.tr * 1.35, o.tr, o.tr * .8, o.tr * .3], o.far ? 4 : 7, [1, 1, 1]);
    if (!o.far) for (let i = 0; i < (o.br ?? 5); i++) {
      const a = i / (o.br ?? 5) * 6.28 + rn(), y0 = top * (.55 + rn() * .35), e = R * (.55 + rn() * .3);
      const joint = [Math.cos(a) * e * .5, y0 + (cy - y0) * .65, Math.sin(a) * e * .5];
      const tip = [Math.cos(a) * e, cy + (rn() - .3) * Ry * .5, Math.sin(a) * e];
      supports.push(joint, tip);
      W.tube([[bx * .8, y0, bz * .8], joint, tip], [o.tr * .5, o.tr * .33, o.tr * .1], 4, [1, 1, 1]);
    }
  } else supports.push([0, 0, 0]);
  const N = o.n, cs = o.cs, ncl = q => norm([(q[0] - cc[0]) / R, (q[1] - cc[1]) / Ry * .9 + .25, (q[2] - cc[2]) / R]), ao = q => { const d = Math.hypot(q[0] / R, (q[1] - cy) / Ry, q[2] / R); return Math.min(1, .28 + .55 * Math.min(1, d * d) + .22 * (q[1] - cy) / Ry); };
  // A smaller shell of darker, less wind-exposed clusters shows through gaps in the outer leaves.
  function layer(count, inner) {
    const rect = o.far && uv(inner ? 'mass' : o.cell), tint = o.tint ?? [1, 1, 1];
    const shade = inner ? q => Math.min(.6, ao(q) * .82) : ao;
    for (let i = 0; i < count; i++) {
      const t = (i + .5) / count, ph = i * 2.39996 + rn() * (inner ? .9 : .5) + (inner ? seed * .7 : 0);
      const y = inner ? .72 - 1.44 * t : 1 - 1.72 * t, r = Math.sqrt(Math.max(0, 1 - y * y));
      const k = inner ? .3 + rn() * .15 : o.far ? .74 : .62 + rn() * .36;
      const lump = 1 + (inner ? .1 : .16) * Math.sin(ph * 2 + seed) * r;
      const c = [Math.cos(ph) * r * R * k * lump, cy + y * Ry * k, Math.sin(ph) * r * R * k * lump];
      const out = norm([c[0], (c[1] - cy) * 1.2 + (inner ? .3 : .5), c[2]]);
      if (o.far) {
        const s = cs * (inner ? 1.22 : .87 + rn() * .25), value = inner ? .5 : .83 + rn() * .32;
        lobe(L, c, out, s, rect, tint.map(x => x * value), inner ? .12 : .5 + .5 * c[1] / H, ncl, shade);
      } else {
        let support, best = Infinity;
        for (const p of supports) {
          const dist = Math.hypot(...add(c, p, -1));
          if (dist < best) { support = p; best = dist; }
        }
        spray(L, o, shoots, c, out, support, cs * (.84 + rn() * .28), inner, mid, ncl, shade);
      }
    }
  }
  layer(N, false);
  layer(o.far ? 3 : (o.inner ?? Math.max(4, Math.round(N * .09))), true);
  return { leaf: L.geo(), wood: o.trunk === false ? null : W.geo(), bark: 'bark' };
}
// Upright centre and a shorter ring of arcing blades. Both LODs share height and orientation.
function tuftGeo(seed, far) {
  const rn = rng(seed * 31 + 7), g = new G(), rect = uv('tuft'), h = .36 + rn() * .07;
  if (far) {
    for (let i = 0; i < 4; i++) g.bent(seed + i * 2.4, .02, .32, h * (1 - i * .05), .08 + .025 * i, 0, 1, rect);
  } else {
    for (let i = 0; i < 3; i++) g.bent(seed + i * 2.094 + rn() * .4, .015, .2, h * (.87 + rn() * .18), .025, .025 + .04 * rn(), 2, rect);
    for (let i = 0; i < 6; i++) g.bent(seed + i * 1.047 + rn() * .45, .035, .2 + .055 * rn(), h * (.6 + rn() * .26), .04 + rn() * .05, .1 + rn() * .09, 2, rect);
  }
  return g.geo();
}
// Each frond follows a circular arc. Its rib, leaflets and simplified distant mesh
// share the same centreline, including the twist and the weight of the trailing end.
function frond(g, o, rn, origin, a, elevation, length, bend, roll, value, mid) {
  const banana = o.cell === 'banana', seg = o.far ? 2 : mid ? 5 : banana ? 16 : 10;
  const dir = [Math.cos(a), 0, Math.sin(a)], lateral = [-dir[2], 0, dir[0]], width = o.w;
  const ribs = [], wind = Math.min(1, length * .32), sway = t => wind * t * 1.45;
  const pigment = banana ? [.095, .34, .034] : o.cell === 'coco' ? [.12, .26, .029] : [.056, .225, .031];
  const col = pigment.map((v, i) => v * value[i]), stemCol = [.21, .245, .053];
  const [u0, v0, u1, v1] = uv(o.cell);
  for (let j = 0; j <= seg; j++) {
    const t = j / seg, e = elevation - bend * t, twist = roll * (.5 + t);
    const p = add(add(origin, dir, length * (Math.sin(elevation) - Math.sin(e)) / bend), up, length * (Math.cos(e) - Math.cos(elevation)) / bend);
    const side = radial(lateral, radial(up, dir, -e), twist), forward = radial(dir, up, e), n = cross(side, forward);
    ribs.push({ p, side, forward, n });
    if (o.far || banana) {
      // Fold down both sides of the midrib. Occasional tears break the edges of mature banana leaves.
      const k = g.s.length;
      for (const s of [-1, 0, 1]) {
        const split = !o.far && !mid && s && t > .28 && t < .9 && rn() < .13;
        const w = o.far ? width : width * (.04 + .78 * Math.sin(Math.PI * t) ** .68) * (split ? .37 : .9 + .18 * rn());
        const q = add(add(p, side, s * w), n, -Math.abs(s) * w * (.22 + .13 * t));
        const normal = norm(add(add(n, side, s * .45), up, .42));
        if (o.far) g.vertex(q, normal, u0 + t * (u1 - u0), v0 + (.5 + .5 * s) * (v1 - v0), value, sway(t), .56 + .44 * t);
        else g.blade(q, normal, t, s, col, sway(t), .65 + .35 * t, s ? .87 : 1.32);
      }
      if (j) for (let h = 0; h < 2; h++) {
        const b = k + h;
        g.i.push(b - 3, b, b - 2, b - 2, b, b + 1);
      }
    }
  }
  if (o.far) return;
  // Connect successive rings into a single tapered rib so there are no gaps as it bends.
  for (let j = 0; j <= seg; j++) {
    const { p, side, n } = ribs[j], k = g.s.length, t = j / seg, r = width * (banana ? .073 : .046) * (1.13 - t);
    for (let h = 0; h < 3; h++) {
      const offset = radial(n, side, h * Math.PI * 2 / 3);
      g.blade(add(p, offset, r), norm(add(n, offset, .7)), t, 0, stemCol, sway(t), .55 + .45 * t, 1);
      if (j) {
        const a = k + h, b = k + (h + 1) % 3;
        g.i.push(a - 3, a, b - 3, b - 3, a, b);
      }
    }
  }
  if (banana) return;
  const pairs = mid ? 11 : o.h < 1 ? 21 : o.royal ? 28 : 34;
  for (let j = 0; j < pairs; j++) for (const s of [-1, 1]) {
    const t = .085 + .87 * (j + .5 + s * .15 + (rn() - .5) * .35) / pairs;
    const i = Math.floor(t * seg), a = ribs[i], b = ribs[i + 1], f = t * seg - i;
    const root = mix(a.p, b.p, f), side = mix(a.side, b.side, f), n = mix(a.n, b.n, f);
    const reach = width * (.84 + rn() * .32) * Math.sin(Math.PI * (.06 + t * .9)) ** .63;
    const d = norm(add(add(add([0, 0, 0], side, s), mix(a.forward, b.forward, f), .24 + .62 * t + .3 * rn()), up, -.18 - .52 * rn()));
    const light = norm(add(add(n, side, s * .42), up, .44));
    const half = length / pairs * (.31 + rn() * .16) * (mid ? 1.35 : 1), shade = .69 + rn() * .52;
    blade(g, root, d, norm(cross(d, n)), reach, half, reach * .135, col.map(v => v * shade), light, sway(t), .57 + t * .43, mid ? null : oval);
  }
}

function palm(seed, o, mid = false) {
  const rn = rng(seed), L = new G(), W = new G(), H = o.h, lean = o.lean || 0, P = [], R = []; const ns = o.far ? 3 : 7; for (let i = 0; i <= ns; i++) { const t = i / ns; P.push([lean * t * t, -.5 + (H + .5) * t, 0]); R.push(o.r0 * (1.25 - t) * (o.royal ? (t < .25 ? .95 : t < .6 ? 1.1 : .75) / (1.25 - t) : 1) + (o.royal ? 0 : .05)); } W.tube(P, R, o.far ? 5 : 8, o.royal ? [1.25, 1.22, 1.15] : [.85, .8, .72]);
  const top = [lean, H, 0]; if (o.royal) { W.tube([[top[0], H - .05, 0], [top[0], H + .5, 0], [top[0], H + 1.25, 0]], [o.r0 * .8, o.r0 * .72, .05], o.far ? 5 : 8, [.42, .72, .30]); top[1] += 1.05; }
  const details = rng(seed * 17);
  for (let i = 0; i < o.n; i++) {
    const a = i * 2.39996 + rn() * .3, t = i / o.n;
    const elevation = o.royal ? 1.15 - 1.35 * t : o.h < 2 ? 1.42 - 1.36 * t : 1.25 - 2.0 * t;
    const l = o.l * (.78 + rn() * .38), v = .8 + rn() * .35, col = !o.royal && t > .86 ? [1.5 * v, 1.02 * v, .55 * v] : [v, v, v];
    const roll = (rn() - .5) * .95, bend = o.droop * (.82 + rn() * .36);
    frond(L, o, details, top, a, elevation, l, bend, roll, col, mid);
  }
  return { leaf: L.geo(), wood: W.geo(), bark: 'palmbark' };
}
function species(build, collision, shape, distant) {
  const far = { ...shape, ...distant, far: true };
  return { ...collision, near: s => build(s, shape), mid: s => build(s, shape, true), far: s => build(s, far) };
}
// Only tree trunks have a nonzero collision radius. The separate shape.r sizes the canopy.
export const FLORA = {
  broad: species(broad, { r: .34 }, { h: 10.5, r: 4.7, ry: 3.3, tr: .3, n: 86, cs: 1.45, cell: 'broad' }, { r: 4.9, ry: 3.4, n: 15, cs: 2.6, cell: 'mass' }),
  tall: species(broad, { r: .3 }, { h: 14, r: 3.7, ry: 4.6, tr: .27, n: 88, cs: 1.42, cell: 'dark', cy: 9.2 }, { r: 3.9, ry: 4.7, n: 15, cs: 2.5, cell: 'mass', tint: [.8, .9, .8] }),
  coco: species(palm, { r: .2 }, { h: 11, r0: .17, lean: 1.6, n: 20, l: 4.6, w: .85, cell: 'coco', droop: 1.7 }, { n: 13, w: 1 }),
  shrub: species(broad, { r: 0 }, { h: 2, cy: .8, r: 1.5, ry: 1.0, n: 26, cs: .75, cell: 'bush', trunk: false, inner: 6 }, { n: 7, cs: 1.25, cell: 'mass' }),
  royal: species(palm, { r: .24 }, { h: 6.4, r0: .23, n: 15, l: 3.3, w: .62, cell: 'royal', droop: 1.55, royal: 1 }, { n: 11, w: .75 }),
  young: species(broad, { r: .13 }, { h: 9, cy: 5.4, r: 1.85, ry: 3.5, tr: .11, n: 60, cs: .78, cell: 'light', br: 6 }, { r: 1.9, n: 14, cs: 1.4 }),
  topiary: species(broad, { r: 0 }, { h: 1.1, cy: .55, r: .62, ry: .6, n: 26, cs: .34, cell: 'croton', trunk: false }, { n: 8, cs: .55, tint: [.95, 1.05, .8] }),
  hedgeY: species(broad, { r: 0 }, { h: 1.3, cy: .5, r: .95, ry: .75, n: 24, cs: .5, cell: 'yellow', trunk: false }, { n: 7, cs: .85 }),
  bougain: species(broad, { r: 0 }, { h: 1.6, cy: .7, r: 1.05, ry: .85, n: 26, cs: .55, cell: 'pink', trunk: false }, { n: 7, cs: .9 }),
  creeper: species(broad, { r: 0 }, { h: 1.4, cy: .35, r: 1.45, ry: .75, n: 42, cs: .55, cell: 'creeper', trunk: false }, { n: 10, cs: .95 }),
  areca: species(palm, { r: 0 }, { h: .5, r0: .06, n: 13, l: 1.7, w: .32, cell: 'royal', droop: 1.3 }, { n: 8, w: .4 }),
  banana: species(palm, { r: 0 }, { h: 1.7, r0: .13, n: 9, l: 2.3, w: .42, cell: 'banana', droop: 1.5 }, { n: 6, w: .5 }),
  tuft: { r: 0, near: s => ({ leaf: tuftGeo(s, 0), wood: null }), far: s => ({ leaf: tuftGeo(s, 1), wood: null }) },
};
const RANGE = { broad: 62, tall: 62, coco: 58, shrub: 34, royal: 60, young: 60, topiary: 40, hedgeY: 34, bougain: 34, creeper: 45, areca: 30, banana: 40, tuft: 46 };
// Modelled leaves give way to simpler leaves at NEAR, then textured lobes at RANGE.
// Grass keeps its two tiers and disappears at RANGE.
const NEAR = { broad: 19, tall: 19, coco: 22, shrub: 12, royal: 22, young: 16, topiary: 12, hedgeY: 12, bougain: 12, creeper: 13, areca: 14, banana: 16, tuft: 20 };

export class Flora {
  constructor(mats, items) { // items: {k,x,y,z,r,s}
    const map = new THREE.DataTexture(leafAtlas(), 1024, 1024, THREE.RGBAFormat); map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.needsUpdate = true; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 4; this.map = map;
    const modeled = leafMat(map, false), cards = leafMat(map, true);
    this.LM = cards; this.group = new THREE.Group(); this.sets = []; this.items = items; this.q = 1; const by = {}; items.forEach(t => (by[t.k] = by[t.k] || []).push(t)); const m4 = new THREE.Matrix4(), e = new THREE.Quaternion(), Y = new THREE.Vector3(0, 1, 0);
    for (const k in by) {
      const F = FLORA[k], vs = ['broad', 'tall', 'coco', 'tuft'].includes(k) ? 3 : 1;
      for (let v = 0; v < vs; v++) {
        const L = by[k].filter((_, i) => i % vs === v); if (!L.length) continue;
        const mats4 = new Float32Array(L.length * 16), tint = new Float32Array(L.length * 3), rn = rng(77 + v);
        L.forEach((t, i) => {
          e.setFromAxisAngle(Y, t.r * Math.PI / 180);
          m4.compose(new THREE.Vector3(t.x, t.z, -t.y), e, new THREE.Vector3(t.s, t.s * (t.sy || 1), t.s));
          m4.toArray(mats4, i * 16);
          const q = .8 + rn() * .4;
          tint.set(k === 'tuft' ? [q * (.86 + rn() * .34), q * (1 + rn() * .05), q * (.68 + rn() * .28)]
            : [q * (.92 + rn() * .3), q, q * (.8 + rn() * .3)], i * 3);
        });
        const S = { k, L, mats4, tint, range: RANGE[k] };
        for (const lod of ['near', 'mid', 'far']) {
          if (!F[lod]) continue;
          const g = F[lod](v * 7 + 3), parts = [[g.leaf, k === 'tuft' || lod === 'far' ? cards : modeled]];
          if (g.wood) parts.push([g.wood, mats[g.bark]]);
          S[lod] = parts.map(([geo, mat]) => {
            const im = new THREE.InstancedMesh(geo, mat, L.length);
            im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
            im.frustumCulled = false; im.castShadow = true; im.receiveShadow = lod !== 'far'; im.count = 0;
            if (geo === g.leaf) im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(L.length * 3), 3);
            this.group.add(im); return im;
          });
        }
        this.sets.push(S);
      }
    }
    this.last = null; this.fr = new THREE.Frustum(); this.pm = new THREE.Matrix4(); this.direction = new THREE.Vector3();
    for (const s of this.sets) {
      s.close = new InstanceBatch(s.near, s.mats4, s.tint);
      if (s.mid) s.middle = new InstanceBatch(s.mid, s.mats4, s.tint);
      if (s.far) s.distant = new InstanceBatch(s.far, s.mats4, s.tint);
    }
  }
  // every plant inside the campus as its far version, for the one-off shadow pass
  shadowMode(on) {
    this.last = null;
    if (!on) return;
    for (const s of this.sets) {
      s.close.candidates.length = 0;
      if (s.middle) s.middle.candidates.length = 0;
      if (s.distant) s.distant.candidates.length = 0;
      const list = (s.distant || s.close).candidates;
      if (s.k !== 'tuft') for (let i = 0; i < s.L.length; i++) {
        const t = s.L[i];
        if (t.x >= -130 && t.x <= 232 && t.y >= -222 && t.y <= 208) list.push(i);
      }
      s.close.update(null); s.middle?.update(null); s.distant?.update(null);
    }
  }
  // re-bucket by distance and view cone; margin keeps shadow casters just outside the view
  update(cam, force) {
    const p = cam.position, d = cam.getWorldDirection(this.direction);
    const rebuild = force || !this.last || this.last.p.distanceToSquared(p) >= 2.2 || this.last.d.dot(d) <= .992 || this.last.fov !== cam.fov;
    if (rebuild) this.last = { p: p.clone(), d: d.clone(), fov: cam.fov };
    const wide = Math.cos(Math.min(3.1, cam.fov * Math.PI / 180 * cam.aspect * .5 + .42)) * Math.hypot(d.x, d.z) - .02;
    this.fr.setFromProjectionMatrix(this.pm.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    for (const s of this.sets) {
      if (rebuild) {
        const M = s.mats4, near2 = (NEAR[s.k] * this.q) ** 2, range2 = (s.range * this.q) ** 2;
        const small = s.k === 'shrub' || s.k === 'hedgeY' || s.k === 'bougain';
        const max = s.k === 'tuft' ? s.range * this.q : small ? 170 * this.q : 900;
        s.close.candidates.length = 0;
        if (s.middle) s.middle.candidates.length = 0;
        if (s.distant) s.distant.candidates.length = 0;
        for (let i = 0; i < s.L.length; i++) {
          const dx = M[i*16+12] - p.x, dz = M[i*16+14] - p.z, D = dx*dx + dz*dz;
          if (D > max*max || (D > 900 && (dx*d.x + dz*d.z) / Math.sqrt(D) < wide)) continue;
          const batch = D < near2 || !s.distant ? s.close : s.middle && D < range2 ? s.middle : s.distant;
          batch.candidates.push(i);
        }
      }
      // Test the current projection even between LOD updates (ADS, head bob, roll).
      s.close.update(this.fr); s.middle?.update(this.fr); s.distant?.update(this.fr);
    }
    return this.fr;
  }
}
