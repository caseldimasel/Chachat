// Servidor HTTP sin dependencias: API JSON + archivos estáticos + SPA.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from './db.js';
import { createHandler } from './api.js';
import { buildSeed } from './seed.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pub = path.join(root, 'public');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' };

export function startServer({ port = 3000, dbFile = path.join(root, 'data', 'db.json'), quiet = false } = {}) {
  const store = createStore(dbFile);
  const handle = createHandler(store);
  const server = http.createServer(async (req, res) => {
    const url = req.url || '/';
    if (url.startsWith('/api/')) {
      let raw = '';
      req.setEncoding('utf8');
      for await (const chunk of req) { raw += chunk; if (raw.length > 8e6) { res.writeHead(413); return res.end(); } }
      let body = {};
      try { body = raw ? JSON.parse(raw) : {}; } catch { res.writeHead(400, { 'content-type': 'application/json' }); return res.end('{"error":"JSON no válido"}'); }
      const out = await handle(req.method, url, req.headers, body);
      if (out.raw) {
        res.writeHead(out.status, { 'content-type': out.type, 'content-disposition': `attachment; filename="${out.filename}"`, 'cache-control': 'no-store' });
        return res.end(out.raw);
      }
      res.writeHead(out.status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      return res.end(JSON.stringify(out.json));
    }
    let p = decodeURIComponent(new URL(url, 'http://x').pathname);
    let file = path.join(pub, p);
    if (!file.startsWith(pub)) { res.writeHead(403); return res.end(); }
    if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) file = path.join(pub, 'index.html');
    res.writeHead(200, { 'content-type': MIME[path.extname(file)] || 'application/octet-stream', 'cache-control': 'no-cache' });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((resolve) => server.listen(port, () => { if (!quiet) console.log(`Chachat · http://localhost:${server.address().port}`); resolve({ server, store, port: server.address().port }); }));
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const dbFile = process.env.DB_FILE || path.join(root, 'data', 'db.json');
  if (process.argv.includes('--reset-only')) {
    const store = createStore(dbFile);
    store.db = buildSeed(Date.now());
    store.save();
    console.log('Demo reiniciada:', dbFile);
  } else {
    startServer({ port: Number(process.env.PORT) || 3000, dbFile });
  }
}
