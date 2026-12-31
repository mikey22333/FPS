// Canvas-drawn façade atlas (windows, doors, signs, vehicles), alpha-tested sheet (balusters, fences) and PBR materials
import * as THREE from 'three';
import { CELL, CUT } from './kit.js';

const mk = (w, h = w) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
export const assetURL = n => (globalThis.__ASSETS && globalThis.__ASSETS[n]) || 'assets/' + n;
const FR = '#4b2d20', FRL = '#6a4330', FRD = '#2c1a12';

export function buildAtlas() {
  const S = 2048, A = mk(S), B = mk(S), c = A.getContext('2d'), r = B.getContext('2d'), rn = rng(7);
  c.fillStyle = '#e9e6de'; c.fillRect(0, 0, S, S); r.fillStyle = 'rgb(0,210,0)'; r.fillRect(0, 0, S, S);
  const R = (x, y, w, h, col, ro = .85, me = 0) => { c.fillStyle = col; c.fillRect(x, y, w, h); r.fillStyle = `rgb(0,${ro * 255 | 0},${me * 255 | 0})`; r.fillRect(x, y, w, h); };
  const at = (n, fn) => { const [x, y, w, h] = CELL[n]; c.save(); r.save(); for (const k of [c, r]) { k.beginPath(); k.rect(x, y, w, h); k.clip(); k.translate(x, y); } fn(w, h); c.restore(); r.restore(); };
  const pane = (x, y, w, h, o = {}) => { // dark glass with a soft sky reflection, curtain hints and a grille
    const g = c.createLinearGradient(x, y, x + w * .4, y + h), t = rn(); g.addColorStop(0, t > .5 ? '#7099b2' : '#557e97'); g.addColorStop(.45, '#416781'); g.addColorStop(1, '#293e55'); R(x, y, w, h, '#222', .12); c.fillStyle = g; c.fillRect(x, y, w, h);
    if (o.cur && rn() < o.cur) { c.fillStyle = `rgba(${240 + rn() * 15 | 0},${185 + rn() * 30 | 0},${110 + rn() * 30 | 0},.82)`; c.fillRect(x, y, w * (.3 + rn() * .5), h); }
    c.fillStyle = 'rgba(150,210,240,.16)'; c.beginPath(); c.moveTo(x, y + h * .55); c.lineTo(x + w, y + h * .1); c.lineTo(x + w, y + h * .35); c.lineTo(x, y + h * .85); c.fill();
    const n = o.bars ?? 5; c.fillStyle = 'rgba(205,205,198,.42)'; for (let i = 1; i <= n; i++) c.fillRect(x, y + h * i / (n + 1) - 1, w, 2);
    c.fillStyle = 'rgba(0,0,0,.45)'; c.fillRect(x, y, w, 3); c.fillRect(x, y, 3, h);
  };
  const win = (n, cols, o = {}) => at(n, (w, h) => { const f = o.f ?? 12, m = o.m ?? 9, th = o.vent === 0 ? 0 : h * (o.vent ?? .24); R(0, 0, w, h, FR, .6); c.fillStyle = FRL; c.fillRect(2, 2, w - 4, 3); c.fillRect(2, 2, 3, h - 4); c.fillStyle = FRD; c.fillRect(0, h - 5, w, 5); c.fillRect(w - 4, 0, 4, h);
    const cw = (w - 2 * f - (cols - 1) * m) / cols; for (let i = 0; i < cols; i++) { const x = f + i * (cw + m), e = 6; if (th) pane(x, f, cw, th - f - 4, { bars: 1 }); const y0 = th ? th + 4 : f; R(x, y0, cw, h - f - y0, '#573626', .55); c.strokeStyle = FRD; c.lineWidth = 2; c.strokeRect(x + 1, y0 + 1, cw - 2, h - f - y0 - 2); pane(x + e, y0 + e, cw - 2 * e, h - f - y0 - 2 * e, { cur: .13, bars: o.bars ?? 5 }); } });
  win('win2', 2); win('win3', 3); win('win4', 4); win('strip', 5, { vent: 0, bars: 3 }); win('winS', 2, { vent: .3 });
  at('louv', (w, h) => { R(0, 0, w, h, FR); for (let y = 12; y < h - 10; y += 15) { R(12, y, w - 24, 12, '#6b4836'); c.fillStyle = 'rgba(0,0,0,.55)'; c.fillRect(12, y + 9, w - 24, 5); } });
  at('gable', (w, h) => { R(0, 0, w, h, '#3a251b'); for (let y = 0; y < h; y += 13) { c.fillStyle = y % 26 ? '#4b3124' : '#543829'; c.fillRect(0, y, w, 9); c.fillStyle = 'rgba(0,0,0,.6)'; c.fillRect(0, y + 9, w, 4); } for (let x = 32; x < w; x += 56) { c.fillStyle = '#2f1d14'; c.fillRect(x, 0, 6, h); } });
  at('ventw', (w, h) => { R(0, 0, w, h, '#e8e5dc'); for (let y = 14; y < h - 10; y += 34) for (let x = 14; x < w - 10; x += 34) R(x, y, 22, 22, '#1b1c1c'); });
  const door = (n, k) => at(n, (w, h) => { R(0, 0, w, h, FR, .6); const f = 12, th = h * .17; const cw = (w - 2 * f - (k - 1) * 6) / k; for (let i = 0; i < k; i++) pane(f + i * (cw + 6), f, cw, th - f, { bars: 1 }); for (let i = 0; i < k; i++) { const x = f + i * (cw + 6), y = th + 6; R(x, y, cw, h - y, '#5b3626', .5); const g = c.createLinearGradient(x, 0, x + cw, 0); g.addColorStop(0, 'rgba(255,220,190,.10)'); g.addColorStop(1, 'rgba(0,0,0,.22)'); c.fillStyle = g; c.fillRect(x, y, cw, h - y);
      for (const [a, b] of [[.05, .30], [.38, .30], [.72, .24]]) { const py = y + (h - y) * a, ph = (h - y) * b; c.strokeStyle = 'rgba(0,0,0,.5)'; c.lineWidth = 3; c.strokeRect(x + cw * .14, py, cw * .72, ph); c.strokeStyle = 'rgba(255,210,170,.16)'; c.lineWidth = 2; c.strokeRect(x + cw * .14 + 3, py + 3, cw * .72 - 6, ph - 6); } R(x + (i ? 6 : cw - 14), y + (h - y) * .5, 8, 22, '#b9a16a', .3, .9); } });
  door('door', 1); door('door2', 2);
  at('grille', (w, h) => { R(0, 0, w, h, '#2a211d', .7); const n = 6, f = 8, cw = (w - f * (n + 1)) / n, ch = (h - f * 5) / 4; for (let i = 0; i < n; i++) for (let j = 0; j < 4; j++) { const x = f + i * (cw + f), y = f + j * (ch + f); pane(x, y, cw, ch, { bars: 0 }); c.strokeStyle = 'rgba(190,175,160,.55)'; c.lineWidth = 2; for (let k = 1; k < 5; k++) { c.beginPath(); c.moveTo(x + cw * k / 5, y); c.lineTo(x + cw * k / 5, y + ch); c.moveTo(x, y + ch * k / 5); c.lineTo(x + cw, y + ch * k / 5); c.stroke(); } } });
  at('glass', (w, h) => { R(0, 0, w, h, '#cfd2d2', .4); for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) pane(8 + i * 124, 8 + j * 124, 116, 116, { bars: 0 }); });
  at('darkw', (w, h) => R(0, 0, w, h, '#191a1b', .9));
  at('clock', (w, h) => { R(0, 0, w, h, '#f3f1ea', .7); c.strokeStyle = '#a9a69d'; c.lineWidth = 3; c.strokeRect(6, 6, w - 12, h - 12); c.translate(w / 2, h / 2); c.fillStyle = '#1b1b1b'; for (let i = 0; i < 60; i++) { c.save(); c.rotate(i * Math.PI / 30); i % 5 ? c.fillRect(-1.5, -168, 3, 10) : c.fillRect(-4, -170, 8, 20); c.restore(); } const N = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI']; c.font = 'bold 30px Georgia, serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; N.forEach((t, i) => { const a = i * Math.PI / 6; c.fillText(t, Math.sin(a) * 128, -Math.cos(a) * 128); }); });
  const sign = (n, t, o = {}) => at(n, (w, h) => { R(0, 0, w, h, o.bg || '#efece4', .7); let L = Array.isArray(t) ? t : [t]; c.fillStyle = o.fg || '#7a1f1c'; c.textAlign = 'center'; c.textBaseline = 'middle'; L.forEach((q, i) => { let s = (h / L.length) * (o.k || .62); c.font = `${o.w || 'bold'} ${s}px ${o.font || 'Georgia, serif'}`; const m = c.measureText(q).width; if (m > w * .93) { s *= w * .93 / m; c.font = `${o.w || 'bold'} ${s}px ${o.font || 'Georgia, serif'}`; } c.fillText(q, w / 2, h * (i + .5) / L.length + 2); }); });
  sign('sAdmin', 'ADMINISTRATIVE BLOCK', { fg: '#3c2418' }); sign('sGits', ['SAINTGITS', 'COLLEGE OF ENGINEERING'], { fg: '#b3201d', k: .74 }); sign('sClc', 'CLC', { fg: '#30302e' }); sign('sNorth', 'NORTH BLOCK', { fg: '#4a4a48' }); sign('sLab', 'MECHANICAL', { fg: '#3a3a3a' });
  sign('sArts', 'SAINTGITS COLLEGE OF APPLIED SCIENCES', { fg: '#7a1f1c' }); sign('sBank', 'SOUTH INDIAN BANK  ATM', { bg: '#c4161c', fg: '#fff', font: 'Arial, sans-serif' }); sign('sRB', 'RB BLOCK', { fg: '#30302e' }); sign('sVB', 'VB BLOCK', { fg: '#30302e' }); sign('sAK', 'AK BLOCK', { fg: '#30302e' });
  sign('sWelcome', 'SAINTGITS COLLEGE OF ENGINEERING · PATHAMUTTOM', { bg: '#8a1c1c', fg: '#fff' }); sign('sCant', 'CANTEEN', { bg: '#7d1c22', fg: '#f6e9d8' }); sign('sGround', 'COLLEGE GROUND', { bg: '#24523a', fg: '#fff' }); sign('sLH', 'SAINT TERESA INTERNATIONAL HOSTEL', { fg: '#5b2a22' }); sign('sAmphi', 'AMPHITHEATRE', { bg: '#23465a', fg: '#fff' }); sign('sFlag', 'SAINTGITS', { bg: '#1d3f86', fg: '#fff' });
  at('sGate', (w, h) => { R(0, 0, w, h, '#8c3a2d', .8); c.fillStyle = '#f2eee6'; c.textAlign = 'center'; c.textBaseline = 'middle'; const T = (t, y, px, sp) => { c.font = `bold ${px}px Georgia, serif`; c.letterSpacing = sp + 'px'; c.fillText(t, w / 2 + sp / 2, y, w * .95); }; T('SAINTGITS', h * .34, 78, 15); T('COLLEGE OF ENGINEERING', h * .78, 42, 1); });
  at('notice', (w, h) => { R(0, 0, w, h, FR); R(8, 8, w - 16, h - 16, '#2f5a45', .95); for (let i = 0; i < 12; i++) R(14 + rn() * (w - 70), 12 + rn() * (h - 64), 28 + rn() * 22, 34 + rn() * 14, ['#f4f1e8', '#f8e9a8', '#dfe9f4', '#f3d9d3'][i & 3], .9); });
  at('hoop', (w, h) => { R(0, 0, w, h, '#f4f4f1', .5); c.strokeStyle = '#c0392b'; c.lineWidth = 8; c.strokeRect(6, 6, w - 12, h - 12); c.strokeRect(w * .34, h * .4, w * .32, h * .42); });
  // college bus, 11 m
  at('busSide', (w, h) => { R(0, 0, w, h, '#e79a1f', .42); const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,240,200,.18)'); g.addColorStop(1, 'rgba(90,40,0,.28)'); c.fillStyle = g; c.fillRect(0, 0, w, h); R(0, 118, w, 10, '#5b2c0c'); R(0, 176, w, 5, '#5b2c0c'); for (let i = 0; i < 8; i++) { const x = 118 + i * 106; R(x - 5, 30, 104, 80, '#2a2a2a', .5); pane(x, 35, 45, 70, { bars: 2 }); pane(x + 49, 35, 45, 70, { bars: 2 }); } R(24, 34, 72, 196, '#3a2a16', .5); pane(30, 40, 60, 92, { bars: 0 }); pane(30, 140, 60, 84, { bars: 0 });
    c.fillStyle = '#6b1410'; c.font = 'bold 40px Arial, sans-serif'; c.textAlign = 'center'; c.fillText('SAINTGITS COLLEGE OF ENGINEERING', w * .57, 164); c.fillStyle = 'rgba(40,20,0,.35)'; c.fillRect(0, h - 16, w, 16); });
  at('busFront', (w, h) => { R(0, 0, w, h, '#e79a1f', .42); R(18, 14, w - 36, 28, '#23201c'); c.fillStyle = '#ffd35a'; c.font = 'bold 20px Arial'; c.textAlign = 'center'; c.fillText('SAINTGITS', w / 2, 35); R(14, 48, w - 28, 92, '#17191a', .1); pane(18, 52, w / 2 - 22, 84, { bars: 0 }); pane(w / 2 + 4, 52, w / 2 - 22, 84, { bars: 0 }); R(60, 156, w - 120, 40, '#2b2420'); for (let i = 0; i < 5; i++) R(64, 160 + i * 7, w - 128, 3, '#6e6a62'); for (const x of [30, w - 62]) { R(x, 166, 32, 32, '#fff6da', .15); c.strokeStyle = '#444'; c.lineWidth = 3; c.strokeRect(x, 166, 32, 32); } R(0, 214, w, 42, '#46403a'); R(88, 220, 80, 20, '#f1f1ea'); });
  at('busBack', (w, h) => { R(0, 0, w, h, '#e79a1f', .42); pane(26, 34, w - 52, 66, { bars: 1 }); R(0, 118, w, 8, '#5b2c0c'); c.fillStyle = '#6b1410'; c.font = 'bold 26px Arial'; c.textAlign = 'center'; c.fillText('SAINTGITS', w / 2, 158); for (const x of [14, w - 38]) { R(x, 176, 24, 16, '#c31d14', .3); R(x, 194, 24, 12, '#f0a020', .3); } R(88, 200, 80, 20, '#f1f1ea'); R(0, 226, w, 30, '#46403a'); });
  at('carFront', (w, h) => { R(0, 0, w, h, '#ffffff', .3); R(54, 34, w - 108, 40, '#141516', .4); for (let i = 0; i < 4; i++) R(58, 38 + i * 9, w - 116, 3, '#8d9092', .2, .9); for (const x of [10, w - 52]) { R(x, 30, 42, 26, '#dfe7ea', .08); R(x + 10, 34, 18, 18, '#7f8b90', .08); } R(20, 92, w - 40, 24, '#1a1b1c', .7); R(90, 78, 76, 16, '#f7f7f3', .6); });
  at('carBack', (w, h) => { R(0, 0, w, h, '#ffffff', .3); for (const x of [6, w - 46]) R(x, 24, 40, 36, '#a5161a', .15); R(86, 44, 84, 18, '#f7f7f3', .6); R(10, 92, w - 20, 26, '#1a1b1c', .7); });
  // faint grime so tiled façades do not look printed
  const im = c.getImageData(0, 0, S, S), d = im.data; for (let i = 0; i < d.length; i += 4) { const n = (rn() - .5) * 9; d[i] += n; d[i + 1] += n; d[i + 2] += n; } c.putImageData(im, 0, 0);
  return [A, B];
}

export function buildCut() {
  const S = 1024, A = mk(S), c = A.getContext('2d'); const at = (n, fn) => { const [x, y, w, h] = CUT[n]; c.save(); c.beginPath(); c.rect(x, y, w, h); c.clip(); c.translate(x, y); fn(w, h); c.restore(); };
  const R = (x, y, w, h, col) => { c.fillStyle = col; c.fillRect(x, y, w, h); };
  at('balus', (w, h) => { R(0, 0, w, 20, '#efece4'); R(0, 18, w, 4, '#b9b5ab'); R(0, h - 18, w, 18, '#e6e2d9'); const n = 12; for (let i = 0; i < n; i++) { const x = (i + .5) * w / n; c.fillStyle = '#ece9e0'; c.beginPath(); c.moveTo(x - 6, 20); c.bezierCurveTo(x - 6, 40, x - 15, 60, x - 14, 82); c.bezierCurveTo(x - 13, 98, x - 7, 100, x - 9, h - 16); c.lineTo(x + 9, h - 16); c.bezierCurveTo(x + 7, 100, x + 13, 98, x + 14, 82); c.bezierCurveTo(x + 15, 60, x + 6, 40, x + 6, 20); c.fill(); c.fillStyle = 'rgba(80,75,65,.28)'; c.fillRect(x + 5, 30, 6, 76); } });
  at('rail', (w, h) => { for (const y of [4, 36, 68, 100]) { R(0, y, w, 9, '#d6d6d2'); R(0, y + 7, w, 3, '#8e8e8a'); } for (let i = 0; i < 4; i++) { const x = i * w / 4 + 4; R(x, 0, 10, h, '#cfcfca'); R(x + 8, 0, 3, h, '#8e8e8a'); } });
  at('conc', (w, h) => { R(0, 0, w, h, '#efece5'); const n = 7; for (let i = 0; i < n; i++) { const x = 14 + i * (w - 20) / n, ww = (w - 20) / n - 14; for (const y of [30, 60, 90]) { c.clearRect(x, y, ww, 14); R(x, y - 2, ww, 2, '#a9a59b'); } } R(0, 14, w, 3, '#c9c5bb'); });
  at('fence', (w, h) => { for (const y of [22, h - 40]) R(0, y, w, 10, '#23272a'); for (let i = 0; i < 20; i++) { const x = (i + .5) * w / 20; R(x - 3, 14, 6, h - 14, '#2a2f33'); c.fillStyle = '#2a2f33'; c.beginPath(); c.moveTo(x - 7, 18); c.lineTo(x, 0); c.lineTo(x + 7, 18); c.fill(); } });
  at('gate', (w, h) => { c.strokeStyle = '#1f2326'; for (const y of [8, h * .5, h - 14]) R(0, y, w, 14, '#1f2326'); R(0, 0, 14, h, '#1f2326'); R(w - 14, 0, 14, h, '#1f2326'); for (let i = 1; i < 16; i++) R(i * w / 16 - 3, 0, 7, h, '#262b2f'); c.lineWidth = 7; for (let i = 0; i < 4; i++) { const x = (i + .5) * w / 4; for (const y of [h * .27, h * .76]) { c.beginPath(); c.arc(x, y, 42, 0, 7); c.stroke(); } } });
  at('net', (w, h) => { c.strokeStyle = 'rgba(235,235,230,1)'; c.lineWidth = 3; for (let i = 0; i <= 8; i++) { c.beginPath(); c.moveTo(i * w / 8, 0); c.lineTo(i * w / 8, h); c.moveTo(0, i * h / 8); c.lineTo(w, i * h / 8); c.stroke(); } });
  at('net2', (w, h) => { c.strokeStyle = 'rgba(150,158,150,1)'; c.lineWidth = 3; for (let i = -8; i <= 16; i++) { c.beginPath(); c.moveTo(i * w / 8, 0); c.lineTo(i * w / 8 + h, h); c.moveTo(i * w / 8, 0); c.lineTo(i * w / 8 - h, h); c.stroke(); } });
  at('lattice', (w, h) => { c.lineWidth = 8; c.strokeStyle = '#2c2420'; const n = 6, q = w / n; for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) { c.beginPath(); c.arc((i + .5) * q, (j + .5) * q, q * .46, 0, 7); c.stroke(); } R(0, 0, w, 6, '#2c2420'); R(0, h - 6, w, 6, '#2c2420'); });
  at('brack', (w, h) => { c.strokeStyle = '#4a2c20'; c.lineWidth = 14; c.beginPath(); c.moveTo(6, h); c.quadraticCurveTo(20, 30, w, 14); c.stroke(); });
  return A;
}

// ---------------------------------------------------------------- materials
export const U = { time: { value: 0 }, dirt: { value: 1 }, rim: { value: new THREE.Color('#ffcf9e') }, rimI: { value: .5 }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color('#ffcf9e') } };
const LD = new THREE.TextureLoader();
export function loadTex(n, o = {}) { return new Promise((ok, no) => LD.load(assetURL('tex/' + n + '.jpg'), t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; if (o.srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = o.an || 8; if (o.rep) t.repeat.set(1 / o.rep, 1 / o.rep); ok(t); }, undefined, no)); }
// Each noise cell has only two distinct x and y inputs. Share their products
// across the four corner hashes, then interpolate in the original order.
export const VALUE_NOISE = `
float vn(vec2 p){
  vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  vec4 grid=fract(vec4(i,i+1.)*vec2(123.34,456.21).xyxy);
  vec4 terms=grid*(grid+45.32);
  vec4 d=terms.xzxz+terms.yyww;
  vec4 h=fract((grid.xzxz+d)*(grid.yyww+d));
  return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y);
}`;
const NOISE = `float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}` + VALUE_NOISE;
// vertex AO on the indirect term, plus rain streaks / patchy grime on painted walls
export function patch(m, kind, finish = "soft") {
  const strength = finish === "rich" ? 1.55 : finish === "cinematic" ? .72 : 1;
  m.onBeforeCompile = s => {
    s.uniforms.uDirt = U.dirt; s.uniforms.uRimC = U.rim; s.uniforms.uRimI = U.rimI; s.uniforms.uSunDir = U.sunDir; s.uniforms.uSunCol = U.sunCol;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float ao; varying float vAo; varying vec3 vW; varying vec3 vWN;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vAo=ao; vec4 wpp=vec4(position,1.); vec3 wnn=normal;\n#ifdef USE_INSTANCING\n wpp=instanceMatrix*wpp; wnn=mat3(instanceMatrix)*wnn;\n#endif\n vW=(modelMatrix*wpp).xyz; vWN=mat3(modelMatrix)*wnn;');
    let f = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vAo; varying vec3 vW; varying vec3 vWN; uniform float uDirt; uniform vec3 uRimC, uSunDir, uSunCol; uniform float uRimI;' + NOISE);
    // Arcane broken colour: large warm/cool paint patches and elongated brush streaks over the map/photo albedo
    f = f.replace('#include <map_fragment>', `#include <map_fragment>
      { float bp = vn(vW.xz*1.3 + vW.y*.85)*.55 + vn(vW.xz*.17 + 7. + vW.y*.22)*.45;
        float bk = smoothstep(.34,.78,bp);
        diffuseColor.rgb = mix(mix(diffuseColor.rgb*vec3(.89,.97,1.09), diffuseColor.rgb*vec3(1.07,1.0,.91), bk), diffuseColor.rgb, ${kind === 'wall' ? '.84' : '.5'});
        float bs = vn(vec2((vW.x+vW.z)*2.7, vW.y*.32 + vW.x*.05));
        diffuseColor.rgb *= .97 + .06*bs; float dn=vn(vW.xz*13.+vW.y*7.)*.6+vn(vW.xz*47.+3.)*.4; diffuseColor.rgb*=.985+.03*dn; }`);
    // Pigment strokes stay attached to the surface as the camera moves.
    // Blend the projections by surface orientation to keep corners continuous.
    if (kind === 'roof' || kind === 'terrain') {
      f = f.replace('#include <color_fragment>', `#include <color_fragment>
        { vec3 wn = abs(normalize(vWN));
          vec3 w = pow(wn, vec3(4.)); w /= max(w.x+w.y+w.z, .001);
          vec2 a = vW.zy, b = vW.xz, c = vW.xy;
          float sa = vn(vec2(a.x*1.4+a.y*.55, a.y*5.5-a.x*.8));
          float sb = vn(vec2(b.x*1.4+b.y*.55, b.y*5.5-b.x*.8));
          float sc = vn(vec2(c.x*1.4+c.y*.55, c.y*5.5-c.x*.8));
          float stroke = dot(w, vec3(sa, sb, sc));
          float wash = vn(vW.xz*.19+vW.y*.13+vec2(8., 3.));
          float broad = vn(vec2(dot(vW.xz,vec2(.63,.77))*.65 + vW.y*.22, vW.y*1.8))*.65 + wash*.35;
          float dab = smoothstep(.38,.65,broad);
          diffuseColor.rgb *= mix(vec3(.91,.94,.97),vec3(1.06,1.025,.96),dab);
          float pigment = smoothstep(.28, .72, stroke);
          vec3 tint = mix(vec3(.83,.88,.96), vec3(1.08,1.01,.91), pigment);
          diffuseColor.rgb *= mix(vec3(1.), tint, ${(kind === 'terrain' ? .32 : .48) * strength});
          diffuseColor.rgb *= mix(vec3(.95,.97,1.02), vec3(1.04,1.01,.97), wash);
        }`);
    }
    if (kind === 'wall') f = f.replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 wn = normalize(vWN);
        vec2 p = vec2(dot(vW.xz, vec2(-wn.z,wn.x)), vW.y);
        if(abs(wn.y) > .8) p = vW.xz;
        float warp = vn(p*.37+vec2(8.,2.));
        vec2 q = vec2(p.x + p.y*.28, p.y - p.x*.12);
        float block = vn(q*vec2(.32,.65)+warp*.28);
        float brush = vn(q*vec2(1.0,5.8)+vec2(warp*.45,block*1.2));
        float vertical = vn(vec2(p.x*7.+warp, p.y*.75));
        float aa = 1.-smoothstep(.035,.18,length(fwidth(p)));
        float mark = smoothstep(.36,.62,brush);
        float broad = smoothstep(.34,.69,block);
        float sunFace = clamp(dot(wn,uSunDir)*.8+.18,0.,1.);
        vec3 cool = vec3(.80,.93,.97);
        vec3 warm = vec3(1.13,1.035,.86);
        vec3 pigment = mix(cool,warm,clamp(broad*.6+sunFace*.4,0.,1.));
        diffuseColor.rgb *= mix(vec3(1.),pigment,.48);
        diffuseColor.rgb *= 1. + (mark-.5)*.095 + (vertical-.5)*.035*aa;
      }`);
    f = f.replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor=clamp(roughnessFactor*(0.88+0.24*vn(vW.xz*9.+vW.y*5.)),.05,1.);');
    // Arcane rim light: a sun-tinted fresnel edge, stronger where the surface turns toward the key light
    const rimK = kind === 'terrain' ? .05 : kind === 'roof' ? .18 : kind === 'wall' ? (finish === 'cinematic' ? .50 : finish === 'rich' ? .40 : .30) : .42;
    f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { vec3 Vv = normalize(vViewPosition); float fr = pow(1.-abs(dot(normalize(normal), Vv)), 3.);
        float sf = .45 + .55*clamp(dot(normalize(vWN), uSunDir), 0., 1.);
        totalEmissiveRadiance += uRimC * fr * uRimI * ${rimK.toFixed(2)} * sf * 2.2;
        float sssK = ${kind === 'terrain' || kind === 'roof' ? '0.' : kind === 'wall' ? '.05' : '.08'};
        if(sssK > 0.){ vec3 Vw = normalize(cameraPosition - vW); float thru = pow(clamp(dot(Vw, -uSunDir), 0., 1.), 3.); float f2 = clamp(abs(dot(normalize(vWN), uSunDir))*.5+.5, 0., 1.); totalEmissiveRadiance += diffuseColor.rgb * uSunCol * thru * f2 * sssK * 3.0; } }`);
    if (kind === 'atlas') f = f.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      { float windowCell = step(.875, vMapUv.y) * (1.-step(.5625, vMapUv.x));
        float warmPane = smoothstep(.22,.55,diffuseColor.r) * smoothstep(.02,.15,diffuseColor.r-diffuseColor.b);
        totalEmissiveRadiance += diffuseColor.rgb * windowCell * warmPane * .55;
      }`);
    if (kind === 'wall') f = f.replace('#include <color_fragment>', `#include <color_fragment>
      { vec3 wn=normalize(vWN); float al=dot(vW.xz,vec2(-wn.z,wn.x)); float pt=vn(vW.xz*.23+vW.y*.17)*.6+vn(vec2(al,vW.y)*.9)*.4; float st=vn(vec2(al*3.1,vW.y*.22+7.))*vn(vec2(al*.45+3.,vW.y*.12)); float up=abs(wn.y);
        float foot = (1.-smoothstep(.6, 2.4, vW.y))*smoothstep(.32,.78,pt);
        diffuseColor.rgb *= mix(vec3(1.),vec3(.80,.83,.79),foot*.24);
        float k=smoothstep(.42,.86,pt)*.035+smoothstep(.34,.72,st)*.10*(1.-up); k+=up*smoothstep(.4,.9,vn(vW.xz*.7))*.09*step(0.,wn.y); diffuseColor.rgb*=mix(vec3(1.),vec3(.62,.63,.58),clamp(k*uDirt,0.,.7)); }`);
    if (kind === 'roof') f = f.replace('#include <color_fragment>', `#include <color_fragment>
      { float a=vn(vW.xz*.35+vW.y*.3),b=vn(vW.xz*1.9+11.); float c2=h21(floor(vW.xz*vec2(3.3)+floor(vW.y*3.3)*7.)); diffuseColor.rgb*=mix(.88,1.08,a)*mix(.93,1.07,c2);
        diffuseColor.rgb*=mix(vec3(.92,.95,1.03),vec3(1.10,1.02,.89),c2); diffuseColor.rgb=mix(diffuseColor.rgb,diffuseColor.rgb*vec3(.55,.58,.50),smoothstep(.55,.9,b)*.3); }`);
    f = f.replace('#include <aomap_fragment>', '#include <aomap_fragment>\n reflectedLight.indirectDiffuse*=vAo; reflectedLight.indirectSpecular*=vAo*vAo; reflectedLight.directDiffuse*=mix(.72,1.,vAo);');
    s.fragmentShader = f;
  };
  m.customProgramCacheKey = () => 'sg-' + (kind || 'std') + '-' + finish; return m;
}
export async function buildMaterials(an = 8) {
  const [A, B] = buildAtlas(), T = (cv, srgb) => { const t = new THREE.CanvasTexture(cv); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = an; return t; };
  const M = {}, pbr = async (n, rep, o = {}) => { const [d, nn, r] = await Promise.all([loadTex((o.src || n) + '_d', { srgb: 1, rep, an }), loadTex((o.src || n) + '_n', { rep, an }), loadTex((o.src || n) + '_r', { rep, an })]); M[n] = patch(new THREE.MeshStandardMaterial({ map: d, normalMap: nn, roughnessMap: r, vertexColors: true, metalness: o.me || 0, normalScale: new THREE.Vector2(o.ns ?? 1, o.ns ?? 1), envMapIntensity: o.env ?? 1, side: o.side ?? THREE.FrontSide }), o.k); };
  const DS = THREE.DoubleSide;
  await Promise.all([pbr('plaster', 3.2, { k: 'wall', ns: .45, side: DS }), pbr('tile', 2.3, { k: 'roof', side: DS }), pbr('metal', 2.2, { me: .15, k: 'roof', ns: 1.2, side: DS }), pbr('asbestos', 2.4, { k: 'roof', side: DS }), pbr('concrete', 3, { ns: .8, side: DS, k: 'terrain' }), pbr('stone', 2.6, { k: 'wall', side: DS }), pbr('brick', 2.4, { side: DS }), pbr('grass', 2.6, { src: 'g_lawn', k: 'terrain' }), pbr('paver', 2.4, { src: 'g_paver', k: 'terrain' }), pbr('asphalt', 3.2, { src: 'g_asphalt', k: 'terrain' }), pbr('soil', 3.6, { src: 'g_soil', k: 'terrain' })]);
  await Promise.all([pbr('bark', 1), pbr('palmbark', 1)]); for (const k of ['bark', 'palmbark']) for (const t of ['map', 'normalMap', 'roughnessMap']) M[k][t].repeat.set(1, 1);
  M.paint = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .62, side: DS }));
  M.gloss = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .22, metalness: .25, side: DS }));
  M.glassd = patch(new THREE.MeshStandardMaterial({ color: '#344957', vertexColors: true, roughness: .16, metalness: .3, side: DS }));
  M.atlas = patch(new THREE.MeshStandardMaterial({ map: T(A, 1), roughnessMap: T(B), metalnessMap: null, vertexColors: true, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, side: DS }), 'atlas');
  M.atlas.metalnessMap = M.atlas.roughnessMap; M.atlas.metalness = 1;
  M.mark = patch(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, side: DS }));
  M.court = patch(new THREE.MeshStandardMaterial({ map: T(courtTex(), 1), vertexColors: true, roughness: .75, side: DS }));
  M.water = patch(new THREE.MeshStandardMaterial({ color: '#2f3f2c', vertexColors: true, roughness: .08, metalness: .1, envMapIntensity: 1.4, side: DS }));
  M.cut = patch(new THREE.MeshStandardMaterial({ map: T(buildCut(), 1), alphaTest: .42, vertexColors: true, roughness: .7, side: THREE.DoubleSide }));
  return M;
}

function courtTex() { // 19 x 32.5 m court: grey slab, green three-point areas, maroon keys
  const W = 768, H = 1312, k = W / 19, C = mk(W, H), c = C.getContext('2d'), cx = W / 2, X = 7.5 * k, Y = 14 * k, cy = H / 2, rn = rng(9); c.fillStyle = '#a9adab'; c.fillRect(0, 0, W, H);
  c.lineWidth = 3.2; c.strokeStyle = '#eef0ec'; for (const s of [-1, 1]) { const b = cy + s * Y, y = b - s * 1.575 * k; c.save(); c.beginPath(); c.rect(cx - X, Math.min(b, cy), 2 * X, Y); c.clip(); c.fillStyle = '#2f7d62'; c.beginPath(); c.arc(cx, y, 6.6 * k, 0, 7); c.fill(); c.fillRect(cx - 6.6 * k, Math.min(b, y), 13.2 * k, Math.abs(b - y)); c.stroke(); c.restore(); c.fillStyle = '#7d3230'; c.fillRect(cx - 2.45 * k, Math.min(b, b - s * 5.8 * k), 4.9 * k, 5.8 * k); c.strokeRect(cx - 2.45 * k, Math.min(b, b - s * 5.8 * k), 4.9 * k, 5.8 * k); c.beginPath(); c.arc(cx, b - s * 5.8 * k, 1.8 * k, 0, 7); c.stroke(); }
  c.fillStyle = '#7d3230'; c.beginPath(); c.arc(cx, cy, 1.8 * k, 0, 7); c.fill(); c.stroke(); c.strokeRect(cx - X, cy - Y, 2 * X, 2 * Y); c.beginPath(); c.moveTo(cx - X, cy); c.lineTo(cx + X, cy); c.stroke();
  for (let i = 0; i < 2600; i++) { c.fillStyle = `rgba(${rn() < .5 ? '40,35,30' : '230,230,220'},${.03 + rn() * .05})`; const r = 2 + rn() * 14; c.beginPath(); c.ellipse(rn() * W, rn() * H, r, r * .5, rn() * 3, 0, 7); c.fill(); } return C;
}
