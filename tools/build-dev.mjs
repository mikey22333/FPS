// bundles the three browser test harnesses into dist/ for dev.html, bottest.html and guntest.html
import fs from 'fs'; import path from 'path'; import { fileURLToPath } from 'url'; import { buildSync } from 'esbuild';
const R = path.join(fileURLToPath(new URL('..', import.meta.url)), path.sep), D = R + 'dist/'; fs.mkdirSync(D, { recursive: true });
buildSync({ entryPoints: ['dev', 'bottest', 'guntest'].map(n => R + 'src/' + n + '.js'), bundle: true, minify: false, format: 'esm', target: 'es2022', outdir: D, legalComments: 'none', logLevel: 'warning' });
console.log('dev harnesses written to dist/: dev.js, bottest.js, guntest.js');
