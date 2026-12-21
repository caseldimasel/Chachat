// Modo producción: base vacía, sin cuentas ni atajos de demo y sin códigos universales.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'production';
process.env.CHACHAT_QUIET = '1';
delete process.env.RESEND_API_KEY; delete process.env.TWILIO_ACCOUNT_SID;
const { startServer } = await import('../server/index.js');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-prod-'));
let srv, base;
const call = async (method, p, body) => { const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json().catch(() => ({})) }; };
before(async () => { srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true, backups: false }); base = `http://localhost:${srv.port}`; });
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('producción: base vacía, sin demo y sin enviar códigos si no hay proveedor', async () => {
  const cfg = await call('GET', '/api/config');
  assert.equal(cfg.data.demo, null);
  const feat = await call('GET', '/api/featured?limit=20');
  assert.equal(feat.data.profiles.length, 0, 'sin perfiles de ejemplo');
  for (const p of ['/api/demo/accounts']) assert.equal((await call('GET', p)).status, 404);
  assert.equal((await call('POST', '/api/demo/login', { userId: 'u_marina' })).status, 404);
  const s = await call('POST', '/api/auth/start', { contact: 'alguien@correo.es' });
  assert.equal(s.status, 503, 'sin proveedor de correo no se puede registrar, y lo dice');
  assert.equal(s.data.testCode, undefined, 'nunca se devuelve el código en producción');
  const v = await call('POST', '/api/auth/verify', { contact: 'alguien@correo.es', code: '123456' });
  assert.equal(v.status, 400, 'el antiguo código universal no sirve');
  const h = await fetch(base + '/healthz'); assert.equal(h.status, 200);
});
