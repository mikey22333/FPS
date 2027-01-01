// tiny static server for public/ so the game can be played at http://localhost:8080
import fs from 'fs'; import http from 'http'; import path from 'path'; import { fileURLToPath } from 'url';
const P = path.join(fileURLToPath(new URL('..', import.meta.url)), 'public'), port = +(process.env.PORT || 8080);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp', '.bin': 'application/octet-stream', '.gz': 'application/gzip', '.mp3': 'audio/mpeg' };
http.createServer((q, s) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), f = path.join(P, u === '/' ? 'index.html' : u);
  if (!f.startsWith(P)) { s.writeHead(403).end(); return; }
  fs.readFile(f, (e, b) => { if (e) { s.writeHead(404).end('not found'); return; } s.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }).end(b); });
}).listen(port, () => console.log(`Saintgits FPS on http://localhost:${port}`));
