// Resumen del mes: mismas cifras para el hogar y para quien limpia, por persona y por vivienda,
// con lo pagado, lo pendiente y lo programado separados. Proveedor de pagos simulado.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays } from '../public/shared/time.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-resumen-'));
let srv, base, ref;
async function call(token, method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const login = async (userId, mode) => (await ok(null, 'POST', '/api/demo/login', { userId, mode })).token;
const clock = (body) => ok(null, 'POST', '/api/demo/clock', body);
before(async () => { srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true }); base = `http://localhost:${srv.port}`; });
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => { await ok(null, 'POST', '/api/demo/reset'); ref = (await ok(null, 'GET', '/api/config')).demo.refMonday; });

test('Una visita pagada, una pendiente de confirmar y una programada, en dos viviendas', async () => {
  const jorge = await login('u_jorge', 'client'), sara = await login('u_sara', 'pro');
  const h1 = (await ok(jorge, 'POST', '/api/homes', { alias: 'Piso centro', address: 'Calle A 1', zoneId: 'salamanca' })).home;
  const h2 = (await ok(jorge, 'POST', '/api/homes', { alias: 'Apartamento turístico', address: 'Calle B 2', zoneId: 'salamanca' })).home;
  const pm = (await ok(jorge, 'POST', '/api/paymethods', { last4: '4242' })).method;
  const ids = [];
  for (const [d, h] of [[1, h1], [2, h2], [3, h1]]) {
    const r = (await ok(jorge, 'POST', '/api/requests', { profileId: 'sara', spec: { type: 'once', date: addDays(ref, d), start: 9 * 60, dur: 180 }, tasks: ['habitual'], homeId: h.id, payMethodId: pm.id })).request;
    await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
    ids.push((await ok(jorge, 'GET', `/api/requests/${r.id}`)).request.visits[0].id);
  }
  for (const [i, confirm] of [[0, true], [1, false]]) {
    await clock({ visitId: ids[i], phase: 'start' });
    await ok(sara, 'POST', `/api/visits/${ids[i]}/event`, { type: 'empezar' });
    await clock({ visitId: ids[i], phase: 'end' });
    await ok(sara, 'POST', `/api/visits/${ids[i]}/event`, { type: 'terminar', tasksDone: [] });
    if (confirm) await ok(jorge, 'POST', `/api/visits/${ids[i]}/confirm`, {});
  }
  const v = await Promise.all(ids.map(async (id) => (await ok(sara, 'GET', `/api/visits/${id}`)).visit.breakdown));
  const months = [...new Set(ids.map((_, i) => addDays(ref, i + 1).slice(0, 7)))];
  const sum = async (token, role) => { const t = { paidCents: 0, pendingCents: 0, plannedCents: 0, minutes: 0, visits: 0 }; let homes = []; let rels = []; for (const m of months) { const s = await ok(token, 'GET', `/api/summary/month?role=${role}&month=${m}`); for (const k in t) t[k] += s.total[k]; homes = homes.concat(s.homes); rels = rels.concat(s.relations); } return { t, homes, rels }; };
  const c = await sum(jorge, 'client');
  const jv = await Promise.all(ids.map(async (id) => (await ok(jorge, 'GET', `/api/visits/${id}`)).visit.breakdown.total));
  assert.equal(c.t.visits, 3);
  assert.equal(c.t.paidCents, jv[0], 'lo pagado es el total de la visita confirmada');
  assert.equal(c.t.pendingCents, jv[1], 'la terminada sin confirmar está pendiente');
  assert.equal(c.t.plannedCents, jv[2], 'la futura está programada');
  assert.equal(c.t.minutes, 360);
  assert.ok(c.homes.some((h) => h.name === 'Apartamento turístico') && c.homes.some((h) => h.name === 'Piso centro'), 'separa por vivienda');
  assert.ok(c.rels.every((r) => r.name === 'Sara'));
  const p = await sum(sara, 'pro');
  assert.equal(p.t.paidCents, v[0].proReceives, 'quien limpia ve lo que recibe');
  assert.equal(p.t.pendingCents, v[1].proReceives);
  assert.equal(p.t.plannedCents, v[2].proReceives);
  assert.ok(p.rels.every((r) => r.name === 'Casa de Jorge'));
  // La tarjeta de «Mi hogar» sale del mismo cálculo
  const o = await ok(jorge, 'GET', '/api/client/overview');
  const cur = await ok(jorge, 'GET', `/api/summary/month?role=client&month=${o.spend.month}`);
  assert.equal(o.spend.paidCents, cur.total.paidCents);
  assert.equal(o.spend.remainingCents, cur.total.pendingCents + cur.total.plannedCents);
});

test('Un hogar no puede pedir el resumen de profesional, y el mes tiene que ser válido', async () => {
  const jorge = await login('u_jorge', 'client');
  assert.equal((await call(jorge, 'GET', '/api/summary/month?role=pro')).status, 403);
  assert.equal((await call(jorge, 'GET', '/api/summary/month?role=client&month=2026-13x')).status, 400);
  assert.equal((await call(null, 'GET', '/api/summary/month')).status, 401);
});
