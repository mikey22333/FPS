// Terrain: height field (1 m grid), adaptive RTIN mesh, splat material painted from ground polygons traced from the satellite image, distant hills
import * as THREE from 'three';
import { ADMIN_CEMENT, ADMIN_SAND, GROUND, D2R } from './layout.js';
import { assetURL, patch, rng } from './textures.js';

export const T = { x0: -160, y0: -240, w: 421, h: 451, z: null };
export function setHeights(i16) { T.z = new Float32Array(i16.length); for (let i = 0; i < i16.length; i++) T.z[i] = i16[i] / 100; }
export function gz(x, y) { const i = Math.min(Math.max(x - T.x0, 0), T.w - 1.001), j = Math.min(Math.max(y - T.y0, 0), T.h - 1.001), a = i | 0, b = j | 0, s = i - a, t = j - b, k = b * T.w + a, z = T.z; return (z[k] * (1 - s) + z[k + 1] * s) * (1 - t) + (z[k + T.w] * (1 - s) + z[k + T.w + 1] * s) * t; }
export function gnorm(x, y) { const e = .6, a = gz(x + e, y) - gz(x - e, y), b = gz(x, y + e) - gz(x, y - e), l = Math.hypot(a, b, 2 * e); return [-a / l, -b / l, 2 * e / l]; }

// right-triangulated irregular network (after Evans/Agafonkin) on a 513 grid
export function rtin(maxErr) {
  const G = 513, H = (x, y) => T.z[Math.min(y, T.h - 1) * T.w + Math.min(x, T.w - 1)], N = G - 1, nT = N * N * 2 - 2, nP = nT - N * N, err = new Float32Array(G * G), co = new Uint16Array(nT * 4);
  for (let i = 0; i < nT; i++) { let id = i + 2, ax = 0, ay = 0, bx = 0, by = 0, cx = 0, cy = 0; if (id & 1) bx = by = cx = N; else ax = ay = cy = N; while ((id >>= 1) > 1) { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (id & 1) { bx = ax; by = ay; ax = cx; ay = cy; } else { ax = bx; ay = by; bx = cx; by = cy; } cx = mx; cy = my; } co.set([ax, ay, bx, by], i * 4); }
  for (let i = nT - 1; i >= 0; i--) { const ax = co[i * 4], ay = co[i * 4 + 1], bx = co[i * 4 + 2], by = co[i * 4 + 3], mx = (ax + bx) >> 1, my = (ay + by) >> 1, cx = mx + my - ay, cy = my + ax - mx, e = Math.abs((H(ax, ay) + H(bx, by)) / 2 - H(mx, my)), m = my * G + mx; err[m] = Math.max(err[m], e); if (i < nP) { const l = ((ay + cy) >> 1) * G + ((ax + cx) >> 1), r = ((by + cy) >> 1) * G + ((bx + cx) >> 1); err[m] = Math.max(err[m], err[l], err[r]); } }
  const id = new Int32Array(G * G).fill(-1), V = [], I = [], v = (x, y) => { const k = y * G + x; if (id[k] < 0) { id[k] = V.length / 2; V.push(x, y); } return id[k]; };
  const go = (ax, ay, bx, by, cx, cy) => { const mx = (ax + bx) >> 1, my = (ay + by) >> 1; if (Math.min(ax, bx, cx) >= T.w - 1 || Math.min(ay, by, cy) >= T.h - 1) return; const big = Math.abs(ax - cx) + Math.abs(ay - cy), out = Math.max(ax, bx, cx) > T.w - 1 || Math.max(ay, by, cy) > T.h - 1; if (big > 1 && (out || big > 16 || err[my * G + mx] > maxErr)) { go(cx, cy, ax, ay, mx, my); go(bx, by, cx, cy, mx, my); } else if (!out) { const A = v(ax, ay), B = v(bx, by), D = v(cx, cy); (bx - ax) * (cy - ay) - (by - ay) * (cx - ax) > 0 ? I.push(A, B, D) : I.push(A, D, B); } };
  go(0, 0, N, N, N, 0); go(N, N, 0, 0, 0, N);
  return { V, I };
}
export const KIND = { lawn: 0, dry: 1, soil: 2, asphalt: 3, paver: 4, tilec: 7, court: 7, grassp: 5, rough: 6, conc: 7, sand: 8 };
const LAYERS = ['g_lawn', 'g_dry', 'g_soil', 'g_asphalt', 'g_paver', 'g_grassp', 'g_forest', 'g_conc', 'g_sand'], REP = [2.6, 3.4, 3.6, 3.2, 2.4, 2.2, 3.4, 3.2, 2.4];
export const ELL = g => { if (g.p !== 'ellipse') return g.p; const c = Math.cos(g.a * D2R), s = Math.sin(g.a * D2R); return Array.from({ length: 40 }, (_, i) => { const t = i / 40 * Math.PI * 2, a = g.rx * Math.cos(t), b = g.ry * Math.sin(t); return [g.c[0] + a * c - b * s, g.c[1] + a * s + b * c]; }); };
export const smooth = (P, n = 2) => { for (let k = 0; k < n; k++) P = P.flatMap((p, i) => { const q = P[(i + 1) % P.length]; return [[p[0] * .75 + q[0] * .25, p[1] * .75 + q[1] * .25], [p[0] * .25 + q[0] * .75, p[1] * .25 + q[1] * .75]]; }); return P; };

function paintMask(extra) {
  const S = 2048, sx = S / (T.w - 1), sy = S / (T.h - 1), cv = [0, 1, 2].map(() => { const c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#000'; x.fillRect(0, 0, S, S); return x; });
  const X = x => (x - T.x0) * sx, Y = y => (T.y0 + T.h - 1 - y) * sy, path = (c, P) => { c.beginPath(); P.forEach((p, i) => i ? c.lineTo(X(p[0]), Y(p[1])) : c.moveTo(X(p[0]), Y(p[1]))); };
  const layer = (k, fn, a = 1) => cv.forEach((c, i) => { const v = [0, 0, 0]; if ((k / 3 | 0) === i) v[k % 3] = 255; c.fillStyle = c.strokeStyle = `rgba(${v},${a})`; fn(c); });
  layer(6, c => c.fillRect(0, 0, S, S)); const rn = rng(5);
  for (let i = 0; i < 2600; i++) { const x = T.x0 + rn() * T.w, y = T.y0 + rn() * T.h, q = .8 + rn() * 3.2, k = rn() < .5 ? 0 : 2; layer(k, c => { c.beginPath(); c.ellipse(X(x), Y(y), q * sx, q * .6 * sy, rn() * 3, 0, 7); c.fill(); }, .16); }
  layer(0, c => { c.fillRect(X(206), 0, S, S); }, .9); // paddy edge
  const fill = (k, P) => layer(k, c => { path(c, P); c.closePath(); c.fill(); });
  for (const g of GROUND) { const P = ELL(g); fill(KIND[g.k], g.k === 'lawn' && g.p !== 'ellipse' ? smooth(P) : g.k === 'soil' || g.k === 'dry' || g.k === 'rough' ? smooth(P) : g.k === 'asphalt' && g.p[0][0] < 0 ? smooth(P, 1) : P); }
  extra?.({ fill, stroke: (k, P, w) => layer(k, c => { path(c, P); c.lineWidth = w * sx; c.lineCap = 'round'; c.lineJoin = 'round'; c.stroke(); }), KIND });
  const D = cv.map(c => c.getImageData(0, 0, S, S).data), a = new Uint8Array(S * S * 4), b = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const s = ((S - 1 - y) * S + x) * 4, d = (y * S + x) * 4; a[d] = D[0][s]; a[d + 1] = D[0][s + 1]; a[d + 2] = D[0][s + 2]; a[d + 3] = D[1][s]; b[d] = D[1][s + 1]; b[d + 1] = D[1][s + 2]; b[d + 2] = D[2][s]; b[d + 3] = D[2][s + 1]; }
  const mk = u => { const t = new THREE.DataTexture(u, S, S, THREE.RGBAFormat); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t; };
  // Reuse a canvas after packing the eight base layers. Keep just the local
  // coverage, with a clear border so clamp-to-edge reads zero outside the overlay.
  const cover = Ps => {
    const xs = Ps.flatMap(P => P.map(p => X(p[0]))), ys = Ps.flatMap(P => P.map(p => Y(p[1])));
    const left = Math.floor(Math.min(...xs)) - 1, top = Math.floor(Math.min(...ys)) - 1;
    const w = Math.ceil(Math.max(...xs)) + 1 - left, h = Math.ceil(Math.max(...ys)) + 1 - top;
    const c = cv[0]; c.clearRect(left, top, w, h); c.fillStyle = '#fff'; c.beginPath();
    for (const P of Ps) P.forEach((p, i) => i ? c.lineTo(X(p[0]), Y(p[1])) : c.moveTo(X(p[0]), Y(p[1])));
    c.closePath(); c.fill();
    const rgba = c.getImageData(left, top, w, h).data, data = new Uint8Array(w * h);
    for (let i = 0; i < data.length; i++) data[i] = rgba[i * 4 + 3];
    const tex = new THREE.DataTexture(data, w, h, THREE.RedFormat);
    tex.magFilter = tex.minFilter = THREE.LinearFilter; tex.needsUpdate = true;
    return { tex, uv: new THREE.Vector4(S / w, -S / h, -left / w, (S - top) / h), data, left, top, w, h };
  };
  const sand = cover([ADMIN_SAND]), conc = cover(ADMIN_CEMENT);
  const inside = (P, x, y) => { let r = false; for (let i = 0, j = P.length - 1; i < P.length; j = i++) { const [ax, ay] = P[i], [bx, by] = P[j]; if ((ay > y) !== (by > y) && x < (bx - ax) * (y - ay) / (by - ay) + ax) r = !r; } return r; };
  return { A: mk(a), B: mk(b), sand: sand.tex, sandUV: sand.uv, conc: conc.tex, concUV: conc.uv, at: (x, y, raw) => {
    const px = Math.min(S - 1, Math.max(0, (x - T.x0) * sx | 0)), py = Math.min(S - 1, Math.max(0, (y - T.y0) * sy | 0)), d = (py * S + px) * 4;
    let m = 0, k = KIND.rough;
    for (let i = 0; i < 8; i++) { const v = i < 4 ? a[d + i] : b[d + i - 4]; if (v > m) { m = v; k = i; } }
    if (raw) return k;
    if (k === KIND.paver) {
      const u = px - sand.left, v = S - 1 - py - sand.top;
      if (u >= 0 && u < sand.w && v >= 0 && v < sand.h && sand.data[v * sand.w + u] >= 128) return KIND.sand;
    }
    if (k === KIND.rough && ADMIN_CEMENT.some(P => inside(P, x, y))) return KIND.conc;
    return k;
  } };
}
async function texArray(suffix, srgb) {
  const S = 512, d = new Uint8Array(S * S * 4 * LAYERS.length), c = document.createElement('canvas'); c.width = c.height = S; const x = c.getContext('2d', { willReadFrequently: true });
  const im = await Promise.all(LAYERS.map(n => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = assetURL('tex/' + n + suffix + '.jpg'); })));
  im.forEach((m, k) => { x.drawImage(m, 0, 0, S, S); d.set(x.getImageData(0, 0, S, S).data, k * S * S * 4); });
  const t = new THREE.DataArrayTexture(d, S, S, LAYERS.length); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 8; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t;
}
export async function buildTerrain(aoArr, extra, field) {
  const { V, I } = rtin(.035), n = V.length / 2, p = new Float32Array(n * 3), nn = new Float32Array(n * 3), ao = new Uint8Array(n).fill(255);
  for (let i = 0; i < n; i++) { const x = V[i * 2] + T.x0, y = V[i * 2 + 1] + T.y0, z = T.z[V[i * 2 + 1] * T.w + V[i * 2]], g = gnorm(x, y); p.set([x, z, -y], i * 3); nn.set([g[0], g[2], -g[1]], i * 3); }
  if (aoArr && aoArr.length === n) { ao.set(aoArr); // blur the baked vertex AO over neighbours: RTIN triangles are huge on flat roads, and per-vertex steps posterise into facet patches
    const cell = 3, bk = new Map();
    for (let i = 0; i < n; i++) { const k = (p[i * 3] / cell | 0) + ':' + (-p[i * 3 + 2] / cell | 0); let a = bk.get(k); if (!a) bk.set(k, a = []); a.push(i); }
    for (let pass = 0; pass < 2; pass++) { const src = Uint8Array.from(ao);
      for (let i = 0; i < n; i++) { const x = p[i * 3], y = -p[i * 3 + 2], cx = x / cell | 0, cy = y / cell | 0; let sw = 0, sv = 0;
        for (let gx = cx - 1; gx <= cx + 1; gx++) for (let gy = cy - 1; gy <= cy + 1; gy++) { const a = bk.get(gx + ':' + gy); if (!a) continue;
          for (const j of a) { const d2 = (p[j * 3] - x) ** 2 + (-p[j * 3 + 2] - y) ** 2; if (d2 > 12.25) continue; const w = 1 / (1 + d2); sw += w; sv += w * src[j]; } }
        if (sw > 0) ao[i] = Math.round(sv / sw); } }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nn, 3)); g.setAttribute('ao', new THREE.BufferAttribute(ao, 1, true)); g.setIndex(I);
  const mask = paintMask(extra), [ta, tn, tg] = await Promise.all([texArray('_d', 1), texArray('_n'), new Promise(ok => new THREE.TextureLoader().load(assetURL('gao.jpg'), ok, undefined, () => ok(null)))]);
  const fh = field && new Int16Array(field.buffer, field.byteOffset, 4), tf = fh && (() => { const [, , w, h] = fh, d = new Uint8Array(w * h * 2); for (let i = 0; i < w * h; i++) { d[i * 2] = field[8 + i]; d[i * 2 + 1] = field[8 + w * h + i]; } const t = new THREE.DataTexture(d, w, h, THREE.RGFormat); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t; })(); // College Ground: grass and pale soil as measured in the drone photo
  const m = new THREE.MeshStandardMaterial({ roughness: .95, metalness: 0 });
  patch(m, 'terrain'); const pre = m.onBeforeCompile; m.onBeforeCompile = s => {
    pre(s); Object.assign(s.uniforms, { mA: { value: mask.A }, mB: { value: mask.B }, mSand: { value: mask.sand }, sandUV: { value: mask.sandUV }, mConc: { value: mask.conc }, concUV: { value: mask.concUV }, tA: { value: ta }, tN: { value: tn }, tG: { value: tg }, tF: { value: tf } });
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      uniform sampler2D mA,mB,mSand,mConc,tG,tF; uniform vec4 sandUV,concUV; uniform mediump sampler2DArray tA,tN; float gR; vec3 gN; float gAO;
      const float RP[9]=float[9](${REP.map(v => (1 / v).toFixed(4)).join(',')}); const vec3 TI[9]=vec3[9](vec3(.52,1.02,.62),vec3(1.10,1.0,.74),vec3(.92,.98,1.08),vec3(.72,.78,.95),vec3(1.04,1.0,.93),vec3(.70,1.06,.76),vec3(.64,1.0,.74),vec3(1.02,1.0,.95),vec3(1.34,1.0,1.14)); const float RF[9]=float[9](.95,.96,.93,.90,.86,.90,.97,.80,.98);`)
      .replace('#include <map_fragment>', `
      { vec2 xy=vec2(vW.x,-vW.z); vec2 mu=(xy-vec2(${T.x0}.,${T.y0}.))/vec2(${T.w - 1}.,${T.h - 1}.); float n1=vn(xy*1.7),n2=vn(xy*.16+3.),n3=vn(xy*.045+9.),n4=vn(xy*6.3);
        vec2 jitter=vec2(n1,vn(xy*1.7+31.))-.5;
        vec2 ju=mu+jitter*vec2(.0011,.001)+(vec2(n4,vn(xy*6.3+17.))-.5)*.0004;
        vec4 a=texture2D(mA,ju),b=texture2D(mB,ju);
        vec2 fu=${fh ? `(xy-vec2(${fh[0]}.,${fh[1]}.))/vec2(${fh[2]}.,${fh[3]}.)` : 'vec2(-1.)'};
        float fz=step(0.,fu.x)*step(fu.x,1.)*step(0.,fu.y)*step(fu.y,1.);
        float dirt=smoothstep(.62,.9,n2*.6+n1*.4); a.b+=a.r*dirt*.22;
        if(a.g>0. && fz==0.){
          float gp=smoothstep(.50,.66,vn(xy*.085+21.)*.55+n2*.25+n1*.20);
          a.r+=a.g*gp*.85; a.g*=1.-gp*.62;
        }
        a=smoothstep(.12,.88,a); b=smoothstep(.12,.88,b);
        float sum=max(a.r+a.g+a.b+a.a+b.r+b.g+b.b+b.a,.001);
        // Split the existing paving and rough weights so the total and every other surface stay intact.
        float sand=b.r*texture2D(mSand,ju*sandUV.xy+sandUV.zw).r;
        b.r-=sand;
        float conc=b.b*texture2D(mConc,ju*concUV.xy+concUV.zw).r;
        b.b-=conc; b.a+=conc;
        float w[9]=float[9](a.r,a.g,a.b,a.a,b.r,b.g,b.b,b.a,sand);
        vec2 dx=dFdx(xy),dy=dFdy(xy); vec3 col=vec3(0.); vec3 nm=vec3(0.); gR=0.;
        // Keep layer indices constant so each inactive layer skips both anisotropic reads.
        #pragma unroll_loop_start
        for(int i=0;i<9;i++){
          { float k=w[i]/sum;
            if(k>.02){ float r=RP[i]; vec3 uv=vec3(xy*r,float(UNROLLED_LOOP_INDEX));
              col+=k*TI[i]*textureGrad(tA,uv,dx*r,dy*r).rgb;
              nm+=k*(textureGrad(tN,uv,dx*r,dy*r).rgb*2.-1.); gR+=k*RF[i]; }
          }
        }
        #pragma unroll_loop_end
        float hard=(a.a+b.r+b.a)/sum; col*=mix(mix(.72,1.28,n3*.55+n2*.45),mix(.86,1.12,n2),hard); col=mix(col,col*vec3(1.22,1.02,.70),a.r/sum*smoothstep(.45,.8,n3)*.6); col=mix(col,vec3(.30,.155,.09),hard*smoothstep(.58,.9,n2*.7+n1*.3)*.30);
        float fk=fz*a.g/sum; if(fk>.01){ vec2 f=texture2D(tF,fu+jitter*vec2(.014,.007)).rg; float q=smoothstep(.22,.80,f.r+(n1-.5)*.38+(n4-.5)*.42), p=smoothstep(.18,.85,f.g+(n4-.5)*.45+(n2-.5)*.25)*(1.-q*.7); vec3 e=textureGrad(tA,vec3(xy*RP[2],2.),dx*RP[2],dy*RP[2]).rgb*vec3(.91,1.38,1.39), h=textureGrad(tA,vec3(xy*RP[1],1.),dx*RP[1],dy*RP[1]).rgb*vec3(.25,.54,.35); vec3 c=mix(e,h,q); float tx=dot(e,vec3(.333))/.25; c=mix(c,vec3(.53,.365,.315)*(.55+.45*tx),p*.85); c*=.90+.20*n2; col=mix(col,c,fk); }
        if(a.g>0. && fz==0.){
          float dk=a.g/sum;
          col=mix(col,vec3(.62,.50,.44),dk*smoothstep(.50,.80,vn(xy*vec2(.06,.10)+5.)*.6+n1*.4)*.60);
          col=mix(col,vec3(.33,.155,.095),dk*smoothstep(.60,.85,vn(xy*.12+40.)*.7+n1*.3)*.55);
        }
        diffuseColor.rgb=col; gN=normalize(nm); gAO=${tg ? 'texture2D(tG,mu).r' : '1.'}; }`)
      .replace('reflectedLight.indirectDiffuse*=vAo; reflectedLight.indirectSpecular*=vAo*vAo; reflectedLight.directDiffuse*=mix(.72,1.,vAo);', 'reflectedLight.indirectDiffuse*=gAO; reflectedLight.indirectSpecular*=gAO*gAO; reflectedLight.directDiffuse*=mix(.70,1.,gAO);')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
      .replace('#include <normal_fragment_maps>', '{ vec3 tx=normalize((viewMatrix*vec4(1.,0.,0.,0.)).xyz), ty=normalize((viewMatrix*vec4(0.,0.,-1.,0.)).xyz); normal=normalize(normal*gN.z+tx*gN.x*.9+ty*gN.y*.9); }');
  }; m.customProgramCacheKey = () => 'sg-terrain';
  const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.name = 'terrain';
  // Let opaque props and parked vehicles fill depth before the multi-layer ground shader.
  mesh.renderOrder = 1;
  return { mesh, mask, tris: I.length / 3 };
}
// distant hills: canopy surface from the elevation model
export function buildFar(i16, n = 65, step = 50, f0 = -1600) {
  const R = 4, N = (n - 1) * R + 1, P = [], C = [], I = [], rn = rng(3), z = (i, j) => i16[Math.min(n - 1, Math.max(0, j)) * n + Math.min(n - 1, Math.max(0, i))] / 100, id = [];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) { const u = i / R, v = j / R, a = Math.min(u | 0, n - 2), b = Math.min(v | 0, n - 2), s = u - a, t = v - b; let h = (z(a, b) * (1 - s) + z(a + 1, b) * s) * (1 - t) + (z(a, b + 1) * (1 - s) + z(a + 1, b + 1) * s) * t; const x = f0 + u * step, y = f0 + v * step, paddy = h < -10.5; h += paddy ? -.8 : (rn() - .5) * 5 - 1; const inn = x > T.x0 - 4 && x < T.x0 + T.w + 3 && y > T.y0 - 4 && y < T.y0 + T.h + 3; P.push(x, inn ? h - 45 : h, -y); const k = .75 + rn() * .5, ridge = Math.min(1, Math.max(0, (h + 12) / 30)); C.push(...(paddy ? [.09 * k, .30 * k, .15 * k] : [.045 * k + ridge * .02, .13 * k, .15 * k + ridge * .05])); }
  for (let j = 0; j < N - 1; j++) for (let i = 0; i < N - 1; i++) { const k = j * N + i; I.push(k, k + 1, k + N + 1, k, k + N + 1, k + N); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(C, 3)); g.setIndex(I); g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true })); m.name = 'far'; m.renderOrder = 3; return m;
}
