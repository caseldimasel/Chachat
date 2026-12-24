// Dirección exacta para quien limpia y pagos en efectivo anotados por las dos partes.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays } from '../public/shared/time.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-efectivo-'));
let srv, base, ref;
async function call(token, method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch {}
  return { status: res.status, data, text };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const login = async (userId, mode) => (await ok(null, 'POST', '/api/demo/login', { userId, mode })).token;
const clock = (body) => ok(null, 'POST', '/api/demo/clock', body);
const H = (h) => h * 60;
before(async () => { srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true }); base = `http://localhost:${srv.port}`; });
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => { await ok(null, 'POST', '/api/demo/reset'); ref = (await ok(null, 'GET', '/api/config')).demo.refMonday; });

async function visit(over = {}) {
  const ana = await login('u_ana', 'pro'), marina = await login('u_marina', 'client');
  const r = (await ok(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: addDays(ref, 11), start: H(17), dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina', ...over })).request;
  return { ana, marina, reqId: r.id, accept: async () => { await ok(ana, 'POST', `/api/requests/${r.id}/accept`, {}); return (await ok(marina, 'GET', `/api/requests/${r.id}`)).request.visits[0].id; } };
}
async function done() {
  const v = await visit(); const id = await v.accept();
  await clock({ visitId: id, phase: 'start' });
  await ok(v.ana, 'POST', `/api/visits/${id}/event`, { type: 'empezar' });
  await clock({ visitId: id, phase: 'end' });
  await ok(v.ana, 'POST', `/api/visits/${id}/event`, { type: 'terminar', tasksDone: ['Limpieza'] });
  return { ...v, id };
}
const cash = (t, id, body) => call(t, 'POST', `/api/visits/${id}/cash`, body);
const month = (t, role) => ok(t, 'GET', `/api/summary/month?role=${role}&month=${addDays(ref, 11).slice(0, 7)}`);

test('Quien limpia ve la dirección al confirmar; cómo entrar, solo desde el día antes', async () => {
  const v = await visit();
  await ok(v.marina, 'PUT', '/api/homes/home_marina', { access: 'Portero, 3B' });
  let h = (await ok(v.ana, 'GET', `/api/requests/${v.reqId}`)).home;
  assert.equal(h.address, undefined, 'antes de aceptar, solo la zona');
  const id = await v.accept();
  h = (await ok(v.ana, 'GET', `/api/visits/${id}`)).home;
  assert.ok(h.address.length > 5 && h.addressVisible); assert.equal(h.access, undefined); assert.equal(h.accessLater, true);
  await clock({ visitId: id, phase: 'before' });
  assert.equal((await ok(v.ana, 'GET', `/api/visits/${id}`)).home.access, 'Portero, 3B');
  await clock({ advanceMin: 60 * 15 });
  assert.equal((await ok(v.ana, 'GET', `/api/visits/${id}`)).home.address, undefined, 'deja de verse 12 h después');
});

test('El hogar corrige la dirección y avisa a quien va; otro barrio es otra casa', async () => {
  const v = await visit(); await v.accept();
  const put = (body) => call(v.marina, 'PUT', '/api/homes/home_marina', body);
  assert.equal((await put({ address: 'x' })).status, 400);
  assert.equal((await put({ cp: '280' })).status, 400);
  assert.equal((await put({ zoneId: 'retiro' })).status, 409);
  assert.equal((await put({ address: 'Calle Nueva 9, 2.º B', kind: 'local', cp: '28010' })).status, 200);
  const n = (await ok(v.ana, 'GET', '/api/notifications')).notifications.find((x) => /ha cambiado la dirección/.test(x.text));
  assert.ok(n); assert.ok(!n.text.includes('Nueva 9'), 'el aviso no lleva la dirección');
  const other = (await ok(v.marina, 'POST', '/api/homes', { alias: 'Local', kind: 'local', address: 'Calle Otra 1', cp: '28004', zoneId: 'chamberi' })).home;
  assert.equal(other.kind, 'local');
  assert.equal((await call(v.marina, 'PUT', `/api/homes/${other.id}`, { zoneId: 'retiro' })).status, 200);
});

test('Efectivo dicho por el hogar: no cuenta ni se cobra la tarjeta hasta que lo confirma quien lo recibe', async () => {
  const v = await done();
  assert.equal((await cash(v.marina, v.id, { action: 'pagado', cents: 0 })).status, 400);
  await ok(v.marina, 'POST', `/api/visits/${v.id}/cash`, { action: 'pagado', cents: 1600 });
  assert.equal((await cash(v.marina, v.id, { action: 'recibido' })).status, 403, 'quien paga no puede confirmarlo');
  await clock({ advanceMin: 60 * 100 });
  let s = await ok(v.marina, 'GET', `/api/visits/${v.id}`);
  assert.equal(s.visit.status, 'pendiente_cierre'); assert.equal(s.payment.capturedCents || 0, 0);
  assert.equal((await call(v.marina, 'POST', `/api/visits/${v.id}/confirm`, { expectedTotal: s.visit.breakdown.total })).status, 409);
  assert.equal((await month(v.marina, 'client')).total.cashCents, 0);
  assert.equal((await ok(v.ana, 'GET', '/api/notifications')).notifications.filter((n) => /en efectivo de/.test(n.text)).length, 1, 'un solo recordatorio');
  const before = (await ok(v.ana, 'GET', '/api/pro/balance')).balances;
  await ok(v.ana, 'POST', `/api/visits/${v.id}/cash`, { action: 'recibido', cents: 1600 });
  s = await ok(v.marina, 'GET', `/api/visits/${v.id}`);
  assert.equal(s.visit.status, 'completada'); assert.equal(s.payment.status, 'anulado'); assert.ok(!s.payment.receiptId, 'sin recibo de tarjeta');
  assert.deepEqual((await ok(v.ana, 'GET', '/api/pro/balance')).balances, before, 'el efectivo no es saldo');
  assert.equal((await ok(v.ana, 'GET', '/api/pro/earnings')).totals.efectivo, 1600);
  for (const [t, r] of [[v.marina, 'client'], [v.ana, 'pro']]) { const m = await month(t, r); assert.equal(m.total.cashCents, 1600); assert.ok(m.total.paidCents >= 1600); }
  assert.equal((await cash(v.ana, v.id, { action: 'pagado', cents: 1600 })).status, 409, 'no se anota dos veces');
  await clock({ advanceMin: 60 * 200 });
  assert.equal((await ok(v.marina, 'GET', `/api/visits/${v.id}`)).payment.capturedCents || 0, 0);
});

test('Si no lo ha recibido, vuelve el pago normal; y se puede deshacer', async () => {
  const v = await done();
  await ok(v.marina, 'POST', `/api/visits/${v.id}/cash`, { action: 'pagado', cents: 1600 });
  await ok(v.marina, 'POST', `/api/visits/${v.id}/cash`, { action: 'deshacer' });
  await ok(v.marina, 'POST', `/api/visits/${v.id}/cash`, { action: 'pagado', cents: 1600 });
  await ok(v.ana, 'POST', `/api/visits/${v.id}/cash`, { action: 'no_recibido' });
  const s = await ok(v.marina, 'GET', `/api/visits/${v.id}`);
  assert.equal(s.visit.cash.status, 'rechazado');
  assert.equal((await ok(v.marina, 'POST', `/api/visits/${v.id}/confirm`, { expectedTotal: s.visit.breakdown.total })).payment.status, 'cobrado');
  assert.equal((await cash(v.ana, v.id, { action: 'pagado', cents: 1600 })).status, 409, 'ya está cobrado con tarjeta');
});

test('Si lo anota quien lo recibe, queda hecho y el hogar se entera; terceros no pueden, ni antes de la visita', async () => {
  const x = await visit(); const early = await x.accept();
  assert.equal((await cash(x.ana, early, { action: 'pagado', cents: 1600 })).status, 409);
  await ok(null, 'POST', '/api/demo/reset');
  const v = await done();
  assert.ok((await cash(await login('u_jorge', 'client'), v.id, { action: 'pagado', cents: 1600 })).status >= 403);
  await ok(v.ana, 'POST', `/api/visits/${v.id}/cash`, { action: 'pagado', cents: 1700 });
  assert.equal((await ok(v.marina, 'GET', `/api/visits/${v.id}`)).visit.status, 'completada');
  assert.ok((await ok(v.marina, 'GET', '/api/notifications')).notifications.some((n) => /ha anotado 17(,00)?\s€ en efectivo/.test(n.text)));
  const csv = await call(v.marina, 'GET', `/api/summary/month?role=client&month=${addDays(ref, 11).slice(0, 7)}&format=csv`);
  assert.match(csv.text, /Pagada en efectivo;17,00/);
});
