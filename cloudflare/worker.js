// Chachat en Cloudflare: la interfaz son archivos y los datos viven en un único objeto con su propia base de datos
// SQLite, en la Unión Europea. Es la misma aplicación que server/index.js: solo cambia dónde se guarda.
// Cómo activarlo: CONFIGURACION.md → «Compartir entre teléfonos».
import { DurableObject } from 'cloudflare:workers';
import { createHandler } from '../server/api.js';
import { createRowStore } from '../server/filas.js';
import { hashKey } from '../server/hash.js';
import { SECURITY } from '../server/http.js';

const MAX = 8e6;
const json = (status, body) => new Response(JSON.stringify(body), { status, headers: { ...SECURITY, 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });

export class Chachat extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    const sql = ctx.storage.sql;
    this.store = createRowStore({ run: (q, ...v) => sql.exec(q, ...v).toArray(), tx: (f) => ctx.storage.transactionSync(f) });
    this.handle = createHandler(this.store, { seed: false, hashKey, codes: false, group: true, rescue: env.CHACHAT_RECUPERAR || '' });
  }

  async fetch(req) {
    const url = new URL(req.url);
    if (url.pathname === '/healthz') return json(200, { ok: true, schema: this.store.db?.meta?.schema });
    if (Number(req.headers.get('content-length')) > MAX) return json(413, { error: 'Pesa demasiado' });
    const raw = req.method === 'GET' || req.method === 'HEAD' ? '' : await req.text();
    if (raw.length > MAX) return json(413, { error: 'Pesa demasiado' });
    let body = {};
    try { body = raw ? JSON.parse(raw) : {}; } catch { return json(400, { error: 'JSON no válido' }); }
    const out = await this.handle(req.method, url.pathname + url.search, Object.fromEntries(req.headers), body, { ip: req.headers.get('cf-connecting-ip') || '' });
    if (out.raw) return new Response(out.raw, { status: out.status, headers: { ...SECURITY, 'content-type': out.type, 'content-disposition': `attachment; filename="${out.filename}"`, 'cache-control': 'no-store' } });
    return json(out.status, out.json);
  }
}

export default {
  async fetch(req, env) {
    const { pathname } = new URL(req.url);
    if (!pathname.startsWith('/api/') && pathname !== '/healthz') return env.ASSETS.fetch(req);
    try {
      // ZONA «eu»: los datos no salen de la Unión Europea. Cambiarla después abriría otra base de datos, vacía.
      const ns = env.ZONA ? env.DATOS.jurisdiction(env.ZONA) : env.DATOS;
      return await ns.get(ns.idFromName('chachat')).fetch(req);
    } catch (e) { console.error(e); return json(503, { error: 'El servidor no responde ahora mismo. Prueba dentro de un momento.' }); }
  },
};
