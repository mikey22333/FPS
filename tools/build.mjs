// builds public/ (index.html, game.js, assets) for the server and saintgits-fps.html, one file that runs offline
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import { buildSync } from 'esbuild';
const R = path.join(fileURLToPath(new URL('..', import.meta.url)), path.sep), P = R + 'public/', F = R + 'node_modules/@fontsource/'; fs.mkdirSync(P, { recursive: true });
const r = buildSync({ entryPoints: [R + 'src/game.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'none', logLevel: 'warning' }), js = r.outputFiles[0].text;
const exportJs = buildSync({ entryPoints: [R + 'src/export-campus.js'], bundle: true, minify: true, format: 'esm', target: 'es2022', write: false, legalComments: 'none', logLevel: 'warning' }).outputFiles[0].text;
const font = (f, w, fam) => `@font-face{font-family:"${fam}";font-weight:${w};font-display:block;src:url(data:font/woff2;base64,${fs.readFileSync(`${F}${f}/files/${f}-latin-${w}-normal.woff2`).toString('base64')}) format("woff2")}`;
const css = [[500, 'barlow-condensed'], [600, 'barlow-condensed'], [700, 'barlow-condensed'], [400, 'barlow'], [600, 'barlow']].map(([w, f]) => font(f, w, f === 'barlow' ? 'Barlow' : 'Barlow Condensed')).join('\n');
let h = fs.readFileSync(R + 'src/page.html', 'utf8'); if (!h.includes('/*FONTS*/') || !h.includes('/*ASSETS*/') || !h.includes('/*BUILD*/')) throw new Error('markers missing'); h = h.replace('/*FONTS*/', () => css);
h = h.replaceAll('/*BUILD*/', () => new Date().toLocaleString('en-GB', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }));
fs.writeFileSync(P + 'game.js', js); fs.writeFileSync(P + 'index.html', h.replace('<script>/*ASSETS*/</script>\n', '').replace('src="game.js"', `src="game.js?v=${Date.now().toString(36)}"`)); fs.cpSync(R + 'assets', P + 'assets', { recursive: true });
fs.writeFileSync(P + 'export-campus.js', exportJs); fs.copyFileSync(R + 'src/export-campus.html', P + 'export-campus.html');
const A = {}, mime = { jpg: 'image/jpeg', png: 'image/png', webp: 'image/webp', mp3: 'audio/mpeg' }; const walk = (d, p = '') => { for (const f of fs.readdirSync(d)) { const q = path.join(d, f); if (fs.statSync(q).isDirectory()) walk(q, p + f + '/'); else if (!f.endsWith('.md')) A[p + f] = `data:${mime[f.split('.').pop()] || 'application/octet-stream'};base64,` + fs.readFileSync(q).toString('base64'); } }; walk(R + 'assets');
// Show the opening scene before the large offline game asset table is parsed.
if (!A['loading.webp'] || !h.includes('assets/loading.webp')) throw new Error('Missing loading artwork');
h = h.replace('assets/loading.webp', () => A['loading.webp']);
delete A['loading.webp'];
const one = h.replace('/*ASSETS*/', () => 'window.__ASSETS=' + JSON.stringify(A)).replace('<script type="module" src="game.js"></script>', () => `<script type="module">${js.replace(/<\/script/g, '<\\/script')}</script>`); if (one.includes('src="game.js"')) throw new Error('not inlined'); fs.writeFileSync(R + 'saintgits-fps.html', one);
console.log('game.js', (js.length / 1024 | 0) + ' kB', '| single file', (one.length / 1048576).toFixed(2) + ' MB');
