// Hipótesis económica 2026 (solo desarrollo y simulación; en producción no se activa sin aprobación):
// 0 % a la profesional · el hogar paga 5 % en la primera visita entre las dos personas y 3 % en las
// siguientes · máximo 3,99 € por visita · mínimo 0 · sin suscripción.
// Ejecuta: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays } from '../public/shared/time.js';
import { quote, HYPOTHESIS_2026 } from '../public/shared/pricing.js';

const q = (rateCents, durMin, first) => quote(HYPOTHESIS_2026, { rateCents, durMin, first });

test('Ejemplos: 60 € → 63,00 € la primera vez y 61,80 € las siguientes; la profesional recibe 60 €', () => {
  const a = q(1500, 240, true), b = q(1500, 240, false);
  assert.equal(a.service, 6000);
  assert.equal(a.fee, 300); assert.equal(a.total, 6300); assert.equal(a.feePct, 5);
  assert.equal(b.fee, 180); assert.equal(b.total, 6180); assert.equal(b.feePct, 3);
  for (const x of [a, b]) { assert.equal(x.proReceives, 6000, '0 % para la profesional'); assert.equal(x.commission, 0); assert.equal(x.acquisition, 0); }
});
test('Tope de 3,99 € por visita y mínimo 0', () => {
  assert.equal(q(3000, 240, true).fee, 399, '120 € × 5 % = 6 € → 3,99 €');
  assert.equal(q(4000, 300, false).fee, 399, '200 € × 3 % = 6 € → 3,99 €');
  assert.equal(q(1500, 60, true).fee, 75, '15 € → 0,75 €');
  assert.equal(q(1500, 60, false).fee, 45, '15 € → 0,45 €');
  assert.equal(q(0, 0, true).fee, 0);
  assert.equal(q(0, 0, true).total, 0);
});
test('Redondeo en céntimos enteros, sin decimales flotantes', () => {
  for (const [r, d] of [[1333, 90], [1717, 150], [999, 45], [2550, 210]]) for (const f of [true, false]) {
    const x = q(r, d, f);
    for (const k of ['service', 'fee', 'total', 'proReceives']) assert.ok(Number.isInteger(x[k]), `${k} entero`);
    assert.equal(x.total, x.service + x.fee);
  }
});

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-eco-'));
let srv, base, ref;
async function call(token, method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const type = res.headers.get('content-type') || '';
  return { status: res.status, data: type.includes('json') ? await res.json() : null };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const login = async (userId, mode) => (await ok(null, 'POST', '/api/demo/login', { userId, mode })).token;
const clock = (body) => ok(null, 'POST', '/api/demo/clock', body);
before(async () => { srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true }); base = `http://localhost:${srv.port}`; });
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => { await ok(null, 'POST', '/api/demo/reset'); ref = (await ok(null, 'GET', '/api/config')).demo.refMonday; });

const book = (tok, date, extra = {}) => ok(tok, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date, start: 17 * 60, dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina', ...extra });
async function complete(marina, ana, reqId, total) {
  const v = (await ok(marina, 'GET', `/api/requests/${reqId}`)).request.visits[0];
  await clock({ visitId: v.id, phase: 'start' });
  await ok(ana, 'POST', `/api/visits/${v.id}/event`, { type: 'empezar' });
  await clock({ visitId: v.id, phase: 'end' });
  await ok(ana, 'POST', `/api/visits/${v.id}/event`, { type: 'terminar', tasksDone: [] });
  return ok(marina, 'POST', `/api/visits/${v.id}/confirm`, { expectedTotal: total, idempotencyKey: `c-${reqId}` });
}

test('Por la API: la primera visita cobrada fija el 5 %; las siguientes con la misma persona pagan el 3 %', async () => {
  const marina = await login('u_marina', 'client'), ana = await login('u_ana', 'pro');
  const tariff = (await ok(null, 'GET', '/api/config')).tariff;
  assert.equal(tariff?.clientFee?.repeatPct ?? 3, 3);
  const r1 = (await book(marina, addDays(ref, 4))).request;
  assert.equal(r1.version.totalCents, 1890, '18 € + 5 %');
  await ok(ana, 'POST', `/api/requests/${r1.id}/accept`, {});
  const conf = await complete(marina, ana, r1.id, 1890);
  assert.equal(conf.payment.capturedCents, 1890);
  const r2 = (await book(marina, addDays(ref, 11))).request;
  assert.equal(r2.version.totalCents, 1854, '18 € + 3 % = 18,54 €');
  // La reserva ya aceptada no cambia aunque cambie la relación.
  assert.equal((await ok(marina, 'GET', `/api/requests/${r1.id}`)).request.version.totalCents, 1890);
});

test('Una cancelación previa no hace perder la condición de primera visita', async () => {
  const marina = await login('u_marina', 'client'), ana = await login('u_ana', 'pro');
  const r1 = (await book(marina, addDays(ref, 4))).request;
  await ok(ana, 'POST', `/api/requests/${r1.id}/accept`, {});
  const v = (await ok(marina, 'GET', `/api/requests/${r1.id}`)).request.visits[0];
  const pv = await ok(marina, 'POST', `/api/requests/${r1.id}/cancel-dates`, { visitIds: [v.id], preview: true });
  const res = await call(marina, 'POST', `/api/requests/${r1.id}/cancel-dates`, { visitIds: [v.id], expectedFee: pv.feeCents });
  assert.ok(res.status < 300, `cancelación: ${JSON.stringify(res.data)}`);
  const r2 = (await book(marina, addDays(ref, 11))).request;
  assert.equal(r2.version.totalCents, 1890, 'sigue siendo la primera visita entre las dos: 5 %');
});

test('Visitas que se repiten: 5 % solo en la primera fecha y 3 % en el resto', async () => {
  const marina = await login('u_marina', 'client');
  const r = (await ok(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'weekly', startDate: ref, weeks: 3, days: [5], start: 17 * 60, dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' })).request;
  assert.deepEqual(r.version.slots.map((s) => s.breakdown?.total ?? s.totalCents), [1890, 1854, 1854]);
  assert.equal(r.version.totalCents, 1890 + 1854 * 2);
});

test('Métricas de negocio: solo agregados y solo para el equipo', async () => {
  const marina = await login('u_marina', 'client'), ana = await login('u_ana', 'pro');
  assert.equal((await call(marina, 'GET', '/api/admin/metrics')).status, 403);
  const r1 = (await book(marina, addDays(ref, 4))).request;
  await ok(ana, 'POST', `/api/requests/${r1.id}/accept`, {});
  await complete(marina, ana, r1.id, 1890);
  const sop = await login('u_soporte', 'support');
  const m = await ok(sop, 'GET', `/api/admin/metrics?month=${addDays(ref, 4).slice(0, 7)}`);
  assert.equal(m.visits.completed, 1);
  assert.equal(m.visits.firstVisits, 1);
  assert.equal(m.money.clientFeesCents, 90);
  assert.ok(!JSON.stringify(m).includes('Marina'), 'sin nombres');
});
