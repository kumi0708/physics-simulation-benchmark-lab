// 依存なしの開発用サーバー。--save を付けたときだけ、撮影画像を docs/images に書き込める
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), port = +(process.env.PORT ?? 8123), save = process.argv.includes('--save');
const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.png': 'image/png', '.json': 'application/json' };
http.createServer((q, r) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (save && q.method === 'POST' && u.startsWith('/__save/')) { const n = path.basename(u); if (!/^[\w.-]+\.webp$/.test(n)) { r.writeHead(400).end(); return; } const b = []; q.on('data', (c) => b.push(c)).on('end', () => { fs.mkdirSync(path.join(root, 'docs/images'), { recursive: true }); fs.writeFileSync(path.join(root, 'docs/images', n), Buffer.concat(b)); r.writeHead(200).end('ok'); }); return; }
  const f = path.join(root, u.endsWith('/') ? u + 'index.html' : u); if (!f.startsWith(root + path.sep) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404).end('not found'); return; }
  r.writeHead(200, { 'content-type': types[path.extname(f)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(r);
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`));
