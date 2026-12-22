// Pruebas económicas obligatorias (1–30) y recorrido completo de 35 pasos, contra el servidor real
// (HTTP) con el proveedor de pagos SIMULADO. Cada prueba usa cuentas nuevas creadas por registro con
// código. Importes en céntimos. Escenario de tarifas: el ANTERIOR de pruebas (5 % gestión, 8 %
// comisión, 7 % captación en Bronce), activado a propósito para probar niveles y captación.
// La hipótesis vigente (0 % profesional, 5 %/3 % hogar, máx. 3,99 €) se prueba en tests/economia.test.js.
// Ejecuta: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays, localParts } from '../public/shared/time.js';

process.env.CHACHAT_QUIET = '1';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-fin-'));
const dbFile = path.join(dir, 'db.json');
let srv, base, today, n = 0;
const EVIDENCE = [];

async function call(token, method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const type = res.headers.get('content-type') || '';
  return { status: res.status, data: type.includes('json') ? await res.json() : await res.text() };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const clock = (body) => ok(null, 'POST', '/api/demo/clock', body);
const db = () => JSON.parse(fs.readFileSync(dbFile, 'utf8'));
const evidence = (id, data) => EVIDENCE.push({ prueba: id, ...data });

async function signup(name) {
  const contact = `fin${++n}.${Date.now()}@correo.test`;
  const s = await ok(null, 'POST', '/api/auth/start', { contact });
  const v = await ok(null, 'POST', '/api/auth/verify', { contact, code: s.testCode });
  if (v.needsName) await ok(v.token, 'PUT', '/api/me', { name });
  return { token: v.token, userId: v.user?.id || (await ok(v.token, 'GET', '/api/me')).user.id, contact };
}
async function newPro({ rate = 1500, iban = 'ES91 2100 0418 4502 0005 1332' } = {}) {
  const u = await signup('Ana Prueba Bronce');
  await ok(u.token, 'POST', '/api/pro/enable');
  const week = Object.fromEntries([1, 2, 3, 4, 5, 6, 7].map((d) => [d, [[7 * 60, 21 * 60]]]));
  await ok(u.token, 'PUT', '/api/pro/profile', { firstName: 'Ana', lastInitial: 'P', bio: 'Limpio casas con calma y orden desde hace años.', services: [{ taskId: 'habitual', rateCents: rate, minDurationMin: 0, supplementCents: 0, materials: 'cliente', limits: '' }], areas: ['chamberi'], radiusKm: 2, minDurationMin: 60, acceptsOneHour: true, acceptsSeries: true, minNoticeHours: 1, bufferMin: 30, weekly: week });
  await ok(u.token, 'POST', '/api/pro/payout-account', { holderName: 'Ana Prueba Bronce', iban, ownAccount: true });
  const pub = await ok(u.token, 'POST', '/api/pro/publish');
  return { ...u, profileId: pub.profile.id };
}
async function newClient(last4 = '4242') {
  const u = await signup('Marta Cliente');
  const h = await ok(u.token, 'POST', '/api/homes', { alias: 'Casa', address: 'Calle de Prueba 1, 2.º A', zoneId: 'chamberi', cp: '28010', lift: true, pets: '', products: 'cliente', access: '', notes: '' });
  const pm = await ok(u.token, 'POST', '/api/paymethods', { last4 });
  return { ...u, homeId: h.home.id, pmId: pm.method.id };
}
const addCard = async (cl, last4) => (await ok(cl.token, 'POST', '/api/paymethods', { last4 })).method.id;
const once = (date, start = 600, dur = 180) => ({ type: 'once', date, start, dur });
async function book(cl, pro, spec, extra = {}) {
  return ok(cl.token, 'POST', '/api/requests', { profileId: pro.profileId, spec, tasks: ['habitual'], homeId: cl.homeId, payMethodId: extra.pmId || cl.pmId, idempotencyKey: extra.key, ...extra });
}
async function bookAndAccept(cl, pro, spec, extra) {
  const r = (await book(cl, pro, spec, extra)).request;
  await ok(pro.token, 'POST', `/api/requests/${r.id}/accept`, { version: 1 });
  return (await ok(cl.token, 'GET', `/api/requests/${r.id}`)).request;
}
// Hace la visita: empieza, termina y el cliente confirma (cobro). Devuelve el pago.
async function doVisit(cl, pro, visitId, { confirm = true } = {}) {
  await clock({ visitId, phase: 'start' });
  await ok(pro.token, 'POST', `/api/visits/${visitId}/event`, { type: 'empezar' });
  await clock({ visitId, phase: 'end' });
  await ok(pro.token, 'POST', `/api/visits/${visitId}/event`, { type: 'terminar' });
  if (!confirm) return null;
  return (await ok(cl.token, 'POST', `/api/visits/${visitId}/confirm`, { idempotencyKey: `c-${visitId}` })).payment;
}
const staff = async (id) => (await ok(null, 'POST', '/api/demo/login', { userId: id })).token;
const balance = async (pro) => (await ok(pro.token, 'GET', '/api/pro/balance')).balances;
const reconcileOk = async () => { const r = await ok(await staff('u_finanzas'), 'GET', '/api/admin/reconcile'); assert.equal(r.ok, true, JSON.stringify(r.issues)); return r; };
const sim = (payId) => { const d = db(); const p = d.payments.find((x) => x.id === payId); return d.sim.intents[p.providerRef]; };

before(async () => {
  srv = await startServer({ port: 0, dbFile, quiet: true, backups: false });
  base = `http://localhost:${srv.port}`;
});
after(() => {
  srv.server.close();
  fs.mkdirSync('docs/evidencias', { recursive: true });
  fs.writeFileSync('docs/evidencias/pruebas-financieras.json', JSON.stringify(EVIDENCE, null, 2));
  fs.rmSync(dir, { recursive: true, force: true });
});
beforeEach(async () => {
  await ok(null, 'POST', '/api/demo/reset');
  // Estas pruebas comprueban la mecánica de niveles y captación: usan el escenario anterior.
  await ok(null, 'POST', '/api/demo/tariff', { scenario: 'anterior' });
  const cfg = await ok(null, 'GET', '/api/config');
  today = localParts(cfg.demo.now).date;
});

test('Prueba 1 · primera contratación de 45 €: paga 47,25 €, recibe 38,25 €, Chachat 9 €', async () => {
  const pro = await newPro(); const cl = await newClient();
  const res = await book(cl, pro, once(addDays(today, 2)));
  assert.equal(res.request.status, 'enviada');
  assert.equal(res.request.version.totalCents, 4725);
  assert.equal(res.request.preauth.status, 'autorizado', 'preautorización al solicitar');
  assert.equal(res.request.preauth.authorizedCents, 4725);
  assert.equal(res.request.version.slots[0].breakdown.commission, undefined, 'el cliente no ve las comisiones internas');
  const proView = (await ok(pro.token, 'GET', `/api/requests/${res.request.id}`)).request;
  const b = proView.version.slots[0].breakdown;
  assert.deepEqual([b.service, b.fee, b.commission, b.acquisition, b.proReceives], [4500, 225, 360, 315, 3825], 'la profesional ve 45 − 3,60 − 3,15 = 38,25');
  await ok(pro.token, 'POST', `/api/requests/${res.request.id}/accept`, { version: 1 });
  const r = (await ok(cl.token, 'GET', `/api/requests/${res.request.id}`)).request;
  const pay = await doVisit(cl, pro, r.visits[0].id);
  assert.equal(pay.capturedCents, 4725);
  const earn = (await ok(pro.token, 'GET', '/api/pro/earnings')).rows.find((x) => x.visitId === r.visits[0].id);
  assert.deepEqual([earn.gross, earn.commission, earn.acquisition, earn.amount], [4500, 360, 315, 3825]);
  const fin = (await ok(await staff('u_finanzas'), 'GET', `/api/admin/finance?proUserId=${pro.userId}`)).report;
  assert.equal(fin.revenue.grossCents, 900, 'ingresos brutos de Chachat: 9 €');
  assert.equal(fin.volume.processedCents, 4725, 'dinero procesado 47,25 € (no son ingresos)');
  evidence(1, { cliente: 4725, profesional: earn.amount, chachat: fin.revenue.grossCents });
  await reconcileOk();
});

test('Prueba 2 · segunda contratación con la misma persona: 47,25 €, recibe 41,40 €, Chachat 5,85 €', async () => {
  const pro = await newPro(); const cl = await newClient();
  const r1 = await bookAndAccept(cl, pro, once(addDays(today, 2)));
  await doVisit(cl, pro, r1.visits[0].id);
  const r2 = await bookAndAccept(cl, pro, once(addDays(today, 4)));
  const pv = (await ok(pro.token, 'GET', `/api/requests/${r2.id}`)).request;
  assert.equal(pv.version.slots[0].breakdown.acquisition, 0, 'sin captación: ya hubo una visita cobrada');
  const pay = await doVisit(cl, pro, r2.visits[0].id);
  assert.equal(pay.capturedCents, 4725);
  const earn = (await ok(pro.token, 'GET', '/api/pro/earnings')).rows.find((x) => x.visitId === r2.visits[0].id);
  assert.equal(earn.amount, 4140);
  const fin = (await ok(await staff('u_finanzas'), 'GET', `/api/admin/finance?proUserId=${pro.userId}`)).report;
  assert.equal(fin.revenue.grossCents, 900 + 585);
  evidence(2, { cliente: pay.capturedCents, profesional: earn.amount, chachat: 585 });
});

test('Prueba 3 · la profesional rechaza: la preautorización se anula', async () => {
  const pro = await newPro(); const cl = await newClient();
  const r = (await book(cl, pro, once(addDays(today, 2)))).request;
  await ok(pro.token, 'POST', `/api/requests/${r.id}/reject`, { reason: 'No puedo ese día' });
  const pre = (await ok(cl.token, 'GET', `/api/requests/${r.id}`)).request.preauth;
  assert.equal(pre.status, 'anulado');
  assert.equal(sim(pre.id).status, 'canceled', 'anulada también en el proveedor');
  assert.equal(pre.capturedCents, 0);
  evidence(3, { estado: pre.status, proveedor: 'canceled' });
});

test('Prueba 4 · el cliente retira la solicitud antes de la aceptación: ningún cobro', async () => {
  const pro = await newPro(); const cl = await newClient();
  const r = (await book(cl, pro, once(addDays(today, 2)))).request;
  await ok(cl.token, 'POST', `/api/requests/${r.id}/withdraw`);
  const d = db();
  const pays = d.payments.filter((p) => p.requestId === r.id);
  assert.ok(pays.every((p) => p.capturedCents === 0 && p.status === 'anulado'));
  assert.equal(d.ledger.filter((e) => e.refs.requestId === r.id).length, 0, 'sin movimientos contables');
  evidence(4, { pagos: pays.map((p) => p.status) });
});

async function cancelAt(hoursBefore) {
  const pro = await newPro(); const cl = await newClient();
  const date = addDays(today, 3);
  const r = await bookAndAccept(cl, pro, once(date, 600, 180));
  const v = r.visits[0];
  const startMs = (await ok(cl.token, 'GET', `/api/visits/${v.id}`)).startMs;
  const now = (await ok(null, 'GET', '/api/config')).demo.now;
  await clock({ advanceMin: Math.round((startMs - now) / 60000 - hoursBefore * 60) });
  const pv = (await ok(cl.token, 'POST', `/api/requests/${r.id}/cancel-dates`, { visitIds: [v.id], preview: true })).preview;
  const done = await ok(cl.token, 'POST', `/api/requests/${r.id}/cancel-dates`, { visitIds: [v.id], expectedFee: pv.feeCents });
  return { pro, cl, r, v, pv, done };
}
test('Prueba 5 · cancelación con 30 h: sin coste, se libera la retención', async () => {
  const { pv, v, pro } = await cancelAt(30);
  assert.equal(pv.feeCents, 0);
  assert.equal(pv.lines[0].releaseCents, 4725);
  const pay = db().payments.find((p) => p.visitId === v.id);
  assert.equal(pay.status, 'anulado');
  assert.equal((await balance(pro)).pending, 0);
  evidence(5, { coste: 0, liberado: pv.lines[0].releaseCents });
});
test('Prueba 6 · cancelación con 18 h: 25 % del servicio (11,25 €) a la profesional, gestión devuelta', async () => {
  const { pv, v, pro } = await cancelAt(18);
  assert.equal(pv.lines[0].pct, 25);
  assert.equal(pv.feeCents, 1125, '25 % de 45 €, sin cobrar los gastos de gestión');
  assert.equal(pv.lines[0].releaseCents, 4725 - 1125);
  const pay = db().payments.find((p) => p.visitId === v.id);
  assert.equal(pay.capturedCents, 1125);
  assert.equal((await balance(pro)).pending, 1125, 'la compensación va íntegra a la profesional');
  evidence(6, { coste: pv.feeCents, profesional: 1125 });
  await reconcileOk();
});
test('Prueba 7 · cancelación con 6 h: 50 % (22,50 €)', async () => {
  const { pv } = await cancelAt(6);
  assert.equal(pv.feeCents, 2250);
  evidence(7, { coste: pv.feeCents });
});
test('Prueba 8 · cancelación con menos de 2 h: 75 % (33,75 €)', async () => {
  const { pv } = await cancelAt(1);
  assert.equal(pv.lines[0].pct, 75);
  assert.equal(pv.feeCents, 3375);
  evidence(8, { coste: pv.feeCents });
});

test('Prueba 9 · cancela la profesional: el cliente recupera todo y se le ofrece buscar otra persona', async () => {
  const pro = await newPro(); const cl = await newClient();
  const r = await bookAndAccept(cl, pro, once(addDays(today, 2)));
  const out = await ok(pro.token, 'POST', `/api/requests/${r.id}/cancel-dates`, { visitIds: [r.visits[0].id], reason: 'enfermedad' });
  assert.equal(out.preview.feeCents, 0);
  assert.ok(out.replacement, 'se ofrece buscar sustituta, sin asignarla automáticamente');
  const pay = db().payments.find((p) => p.visitId === r.visits[0].id);
  assert.equal(pay.status, 'anulado');
  evidence(9, { estado: pay.status, coste: 0 });
});

test('Prueba 10 · reserva recurrente de ocho visitas: cada visita con su propio pago', async () => {
  const pro = await newPro(); const cl = await newClient();
  const start = addDays(today, 1);
  const spec = { type: 'weekly', days: [2, 4], start: 600, dur: 120, startDate: start, weeks: 4 };
  const q = await ok(cl.token, 'POST', '/api/quote', { profileId: pro.profileId, spec, tasks: ['habitual'] });
  const res = await book(cl, pro, spec);
  const nVisits = res.request.version.slots.length;
  assert.equal(nVisits, 8);
  assert.equal(q.perVisit.total, 3150, '2 h × 15 € + 5 %');
  await ok(pro.token, 'POST', `/api/requests/${res.request.id}/accept`, { version: 1 });
  const d = db();
  const visits = d.visits.filter((v) => v.requestId === res.request.id);
  const pays = d.payments.filter((p) => p.requestId === res.request.id && p.visitId);
  assert.ok(pays.length >= 1 && pays.length < 8, 'no se retienen las 8 visitas por adelantado');
  assert.ok(pays.every((p) => p.amountCents === 3150), 'cada retención es de una sola visita');
  // Avanzar hasta 48 h antes de la quinta visita: se retiene esa y no las posteriores.
  const v5 = visits.sort((a, b) => a.date.localeCompare(b.date))[4];
  await clock({ to: { date: addDays(v5.date, -2), min: v5.start + 5 } });
  await ok(cl.token, 'GET', '/api/bookings');
  const d2 = db();
  assert.ok(d2.payments.some((p) => p.visitId === v5.id), 'la quinta visita se preautoriza 48 h antes');
  assert.ok(!d2.payments.some((p) => p.visitId === visits[7].id), 'la octava todavía no');
  evidence(10, { visitas: 8, retenidasAlAceptar: pays.length });
});

test('Prueba 11 · se cancela una de las ocho: las siete restantes siguen bien', async () => {
  const pro = await newPro(); const cl = await newClient();
  const spec = { type: 'weekly', days: [2, 4], start: 600, dur: 120, startDate: addDays(today, 1), weeks: 4 };
  const r = (await book(cl, pro, spec)).request;
  await ok(pro.token, 'POST', `/api/requests/${r.id}/accept`, { version: 1 });
  const full = (await ok(cl.token, 'GET', `/api/requests/${r.id}`)).request;
  const target = full.visits[6];
  await ok(cl.token, 'POST', `/api/requests/${r.id}/cancel-dates`, { visitIds: [target.id] });
  const after = (await ok(cl.token, 'GET', `/api/requests/${r.id}`)).request;
  assert.equal(after.visits.filter((v) => v.status === 'confirmada').length, 7);
  assert.equal(after.visits.find((v) => v.id === target.id).status, 'cancelada');
  const pay = await doVisit(cl, pro, after.visits[0].id);
  assert.equal(pay.status, 'cobrado', 'las demás se cobran con normalidad');
  evidence(11, { confirmadas: 7 });
});

test('Prueba 12 · preautorización rechazada por fondos insuficientes: se corrige el método', async () => {
  const pro = await newPro(); const cl = await newClient('9995');
  const res = await book(cl, pro, once(addDays(today, 2)));
  assert.equal(res.paymentFailed, true);
  assert.match(res.message, /fondos insuficientes/);
  assert.equal(res.request.status, 'pago_fallido');
  assert.equal((await call(pro.token, 'GET', `/api/requests/${res.request.id}`)).status, 404, 'la profesional no la recibe');
  const pm2 = await addCard(cl, '4242');
  const fixed = await ok(cl.token, 'POST', `/api/requests/${res.request.id}/payment`, { payMethodId: pm2 });
  assert.equal(fixed.request.status, 'enviada');
  assert.equal(fixed.payment.status, 'autorizado');
  evidence(12, { primero: 'rechazado_fondos', despues: fixed.payment.status });
});

test('Prueba 13 · autenticación bancaria adicional: la solicitud continúa tras completarla', async () => {
  const pro = await newPro(); const cl = await newClient('3155');
  const res = await book(cl, pro, once(addDays(today, 2)));
  assert.equal(res.needsAction, true);
  assert.equal(res.request.status, 'pendiente_pago');
  const done = await ok(cl.token, 'POST', `/api/payments/${res.request.preauth.id}/complete-check`);
  assert.equal(done.payment.status, 'autorizado');
  const r = (await ok(cl.token, 'GET', `/api/requests/${res.request.id}`)).request;
  assert.equal(r.status, 'enviada', 'se envía a la profesional en cuanto el banco confirma');
  evidence(13, { estado: r.status });
});

test('Prueba 14 · doble pulsación en pagar: una sola operación', async () => {
  const pro = await newPro(); const cl = await newClient();
  const [a, b] = await Promise.all([book(cl, pro, once(addDays(today, 2)), { key: 'doble' }), book(cl, pro, once(addDays(today, 2)), { key: 'doble' })]);
  assert.equal(a.request.id, b.request.id);
  const d = db();
  assert.equal(d.requests.filter((r) => r.clientId === cl.userId).length, 1);
  assert.equal(d.payments.filter((p) => p.userId === cl.userId).length, 1);
  evidence(14, { solicitudes: 1, pagos: 1 });
});

test('Prueba 15 · se pierde la conexión durante el cobro: se recupera sin duplicar', async () => {
  const pro = await newPro(); const cl = await newClient();
  const r = await bookAndAccept(cl, pro, once(addDays(today, 2)));
  const vid = r.visits[0].id;
  await doVisit(cl, pro, vid, { confirm: false });
  // El cliente pulsa, la respuesta no llega y la app reintenta varias veces a la vez.
  const tries = await Promise.all([1, 2, 3].map(() => call(cl.token, 'POST', `/api/visits/${vid}/confirm`, { idempotencyKey: 'perdida' })));
  assert.ok(tries.every((t) => t.status === 200));
  // Además pasa el plazo de cobro automático: tampoco vuelve a cobrar.
  await clock({ advanceMin: 180 });
  await ok(cl.token, 'GET', '/api/bookings');
  const d = db();
  const pay = d.payments.find((p) => p.visitId === vid);
  assert.equal(pay.capturedCents, 4725);
  assert.equal(d.ledger.filter((e) => e.refs.paymentId === pay.id && e.kind === 'cobro' && e.account === 'cash:provider').length, 1);
  assert.equal(d.providerLedger.filter((m) => m.ref === pay.providerRef && m.kind === 'cobro').length, 1, 'el proveedor solo cobra una vez');
  evidence(15, { cobros: 1 });
});

test('Prueba 16 · el proveedor envía varias veces el mismo evento (y en desorden): se contabiliza una vez', async () => {
  const pro = await newPro(); const cl = await newClient('1117');
  const res = await book(cl, pro, once(addDays(today, 2)));
  assert.equal(res.request.status, 'pendiente_pago', 'respuesta asíncrona del banco');
  // El banco responde al cabo de un minuto: el proveedor envía el evento por su cuenta.
  await clock({ advanceMin: 2 });
  await ok(cl.token, 'GET', '/api/bookings');
  const ev = db().simEvents.find((e) => e.type === 'payment_intent.amount_capturable_updated' && e.delivered);
  assert.ok(ev, 'el evento del proveedor se ha entregado');
  // Y luego lo reenvía dos veces más (reintentos del proveedor).
  const r2 = await ok(null, 'POST', '/api/payments/webhook', { id: ev.id, type: ev.type, data: ev.data });
  const r3 = await ok(null, 'POST', '/api/payments/webhook', { id: ev.id, type: ev.type, data: ev.data });
  assert.equal(r2.duplicate, true); assert.equal(r3.duplicate, true);
  const req = (await ok(cl.token, 'GET', `/api/requests/${res.request.id}`)).request;
  assert.equal(req.status, 'enviada');
  // Un evento antiguo que llega tarde no hace retroceder el estado.
  await ok(pro.token, 'POST', `/api/requests/${res.request.id}/accept`, { version: 1 });
  const vid = (await ok(cl.token, 'GET', `/api/requests/${res.request.id}`)).request.visits[0].id;
  await doVisit(cl, pro, vid);
  await ok(null, 'POST', '/api/payments/webhook', { id: 'evt_old_fail', type: 'payment_intent.payment_failed', data: { id: db().payments.find((p) => p.visitId === vid).providerRef } });
  const pay = db().payments.find((p) => p.visitId === vid);
  assert.equal(pay.status, 'cobrado', 'el evento desordenado se ignora');
  assert.equal(db().ledger.filter((e) => e.refs.paymentId === pay.id && e.kind === 'cobro' && e.account === 'cash:provider').length, 1);
  evidence(16, { duplicados: 2, desordenado: 'ignorado' });
  await reconcileOk();
});

async function runningVisit() {
  const pro = await newPro(); const cl = await newClient();
  const r = await bookAndAccept(cl, pro, once(addDays(today, 2), 600, 180));
  const vid = r.visits[0].id;
  await clock({ visitId: vid, phase: 'start' });
  await ok(pro.token, 'POST', `/api/visits/${vid}/event`, { type: 'empezar' });
  return { pro, cl, vid };
}
test('Prueba 17 · el cliente acepta 30 minutos más: se actualizan precio, gestión y comisiones', async () => {
  const { pro, cl, vid } = await runningVisit();
  const e = (await ok(pro.token, 'POST', `/api/visits/${vid}/extension`, { minutes: 30, reason: 'Falta la cocina' })).extension;
  assert.equal(e.serviceDelta, 750, '30 min × 15 €/h');
  assert.equal(e.newTotal, 5513, '52,50 € + 2,63 € de gestión');
  await ok(cl.token, 'POST', `/api/visits/${vid}/extension/respond`, { accept: true, expectedTotal: e.newTotal });
  await clock({ advanceMin: 210 });
  await ok(pro.token, 'POST', `/api/visits/${vid}/event`, { type: 'terminar' });
  const pay = (await ok(cl.token, 'POST', `/api/visits/${vid}/confirm`, {})).payment;
  assert.equal(pay.capturedCents, 5513);
  const earn = (await ok(pro.token, 'GET', '/api/pro/earnings')).rows.find((x) => x.visitId === vid);
  assert.deepEqual([earn.gross, earn.commission, earn.acquisition, earn.amount], [5250, 420, 368, 4462]);
  evidence(17, { total: 5513, profesional: earn.amount });
});
test('Prueba 18 · el cliente rechaza la ampliación: se conserva el importe original', async () => {
  const { pro, cl, vid } = await runningVisit();
  await ok(pro.token, 'POST', `/api/visits/${vid}/extension`, { minutes: 30 });
  await ok(cl.token, 'POST', `/api/visits/${vid}/extension/respond`, { accept: false });
  const v = (await ok(cl.token, 'GET', `/api/visits/${vid}`)).visit;
  assert.equal(v.breakdown.total, 4725);
  assert.equal(db().payments.find((p) => p.visitId === vid).authorizedCents, 4725);
  evidence(18, { total: v.breakdown.total });
});

test('Pruebas 19–21 · finaliza, queda pendiente, pasa a disponible tras 24 h y se retira', async () => {
  const pro = await newPro(); const cl = await newClient();
  const r = await bookAndAccept(cl, pro, once(addDays(today, 2)));
  const vid = r.visits[0].id;
  await doVisit(cl, pro, vid);
  let bal = await balance(pro);
  assert.equal(bal.pending, 3825, 'Prueba 19 · ve su dinero pendiente');
  assert.equal(bal.available, 0);
  evidence(19, { pendiente: bal.pending });
  await clock({ advanceMin: 23 * 60 });
  assert.equal((await balance(pro)).available, 0, 'antes de 24 h no está disponible');
  await clock({ advanceMin: 90 });
  bal = await balance(pro);
  assert.equal(bal.available, 3825, 'Prueba 20 · pasa a disponible');
  assert.equal(bal.pending, 0);
  evidence(20, { disponible: bal.available });
  const too = await call(pro.token, 'POST', '/api/pro/withdrawals', { amountCents: 5000, method: 'standard', confirm: true });
  assert.equal(too.status, 409, 'no se puede retirar más de lo disponible');
  const pv = await ok(pro.token, 'POST', '/api/pro/withdrawals', { amountCents: 3825, method: 'instant', preview: true });
  assert.equal(pv.quote.feeCents, 57, 'instantánea: 1,5 % en el escenario de pruebas');
  const [w1, w2] = await Promise.all([1, 2].map(() => ok(pro.token, 'POST', '/api/pro/withdrawals', { amountCents: 3825, method: 'standard', confirm: true, idempotencyKey: 'ret-1' })));
  assert.equal(w1.withdrawal.id, w2.withdrawal.id, 'doble pulsación: una sola retirada');
  bal = await balance(pro);
  assert.equal(bal.available, 0, 'Prueba 21 · el saldo disponible baja');
  const again = await call(pro.token, 'POST', '/api/pro/withdrawals', { amountCents: 3825, method: 'standard', confirm: true, idempotencyKey: 'ret-2' });
  assert.equal(again.status, 409, 'no se retira dos veces el mismo dinero');
  await clock({ advanceMin: 3 * 24 * 60 + 10 });
  const list = (await ok(pro.token, 'GET', '/api/pro/balance')).withdrawals;
  assert.equal(list[0].status, 'confirmada');
  evidence(21, { retirada: w1.withdrawal.netCents, estado: list[0].status });
  await reconcileOk();
});

test('Prueba 22 · la transferencia falla: el dinero vuelve al saldo sin duplicarse', async () => {
  const pro = await newPro({ iban: 'ES57 2100 0418 4012 3456 0002' }); const cl = await newClient();
  const r = await bookAndAccept(cl, pro, once(addDays(today, 2)));
  await doVisit(cl, pro, r.visits[0].id);
  await clock({ advanceMin: 25 * 60 });
  const w = (await ok(pro.token, 'POST', '/api/pro/withdrawals', { amountCents: 3825, method: 'instant', confirm: true, idempotencyKey: 'f1' })).withdrawal;
  assert.equal((await balance(pro)).available, 0);
  await clock({ advanceMin: 45 });
  const out = await ok(pro.token, 'GET', '/api/pro/balance');
  assert.equal(out.withdrawals.find((x) => x.id === w.id).status, 'devuelta');
  assert.equal(out.balances.available, 3825, 'el importe completo (con la comisión de instantánea) vuelve una sola vez');
  // El evento de fallo repetido no vuelve a sumar.
  const evId = db().simEvents.find((e) => e.type === 'payout.failed').id;
  await ok(null, 'POST', '/api/payments/webhook', { id: evId, type: 'payout.failed', data: { id: w.providerRef } });
  assert.equal((await balance(pro)).available, 3825);
  evidence(22, { estado: 'devuelta', disponible: 3825 });
  await reconcileOk();
});

test('Prueba 23 · reclamación abierta: el importe queda retenido y no se cobra ni se libera', async () => {
  const pro = await newPro(); const cl = await newClient();
  const r = await bookAndAccept(cl, pro, once(addDays(today, 2)));
  const vid = r.visits[0].id;
  await doVisit(cl, pro, vid, { confirm: false });
  await ok(cl.token, 'POST', '/api/incidents', { visitId: vid, reason: 'incompleto', description: 'Faltó limpiar el baño.', refundRequested: true });
  await clock({ advanceMin: 3 * 60 });
  await ok(cl.token, 'GET', '/api/bookings');
  let pay = db().payments.find((p) => p.visitId === vid);
  assert.equal(pay.status, 'autorizado', 'con incidencia no se cobra automáticamente');
  const blocked = await call(cl.token, 'POST', `/api/visits/${vid}/confirm`, {});
  assert.equal(blocked.status, 409);
  // Con el cobro ya hecho, una reclamación retiene el dinero de la profesional.
  const pro2 = await newPro(); const cl2 = await newClient();
  const r2 = await bookAndAccept(cl2, pro2, once(addDays(today, 3)));
  await doVisit(cl2, pro2, r2.visits[0].id);
  await ok(cl2.token, 'POST', '/api/incidents', { visitId: r2.visits[0].id, reason: 'danos', description: 'Se rompió un jarrón.' });
  let b2 = await balance(pro2);
  assert.equal(b2.held, 3825);
  await clock({ advanceMin: 30 * 60 });
  b2 = await balance(pro2);
  assert.equal(b2.available, 0, 'no se libera mientras se revisa');
  assert.equal(b2.held, 3825);
  evidence(23, { retenido: b2.held });
});

test('Prueba 24 · devolución parcial aprobada: se recalculan todas las cantidades', async () => {
  const pro = await newPro(); const cl = await newClient();
  const r = await bookAndAccept(cl, pro, once(addDays(today, 2)));
  const vid = r.visits[0].id;
  await doVisit(cl, pro, vid);
  const inc = (await ok(cl.token, 'POST', '/api/incidents', { visitId: vid, reason: 'incompleto', description: 'No dio tiempo a los cristales.' })).incident;
  const fin = await staff('u_finanzas');
  const sup = await staff('u_soporte');
  await ok(sup, 'POST', `/api/admin/incidents/${inc.id}/resolve`, { outcome: 'refund_partial', amountCents: 945, reason: 'Una parte no realizada', confirm: true });
  const pay = db().payments.find((p) => p.visitId === vid);
  assert.equal(pay.refundedCents, 945);
  assert.equal(pay.status, 'reembolsado_parcial');
  const b = await balance(pro);
  // 945 = 20 % de 47,25 €: la profesional asume el 20 % de lo suyo (765) y Chachat el resto (180).
  assert.equal(b.pending, 3825 - 765);
  const rep = (await ok(fin, 'GET', `/api/admin/finance?proUserId=${pro.userId}`)).report;
  assert.equal(rep.revenue.grossCents, 900 - 180);
  assert.equal(rep.volume.refundsCents, 945);
  evidence(24, { devuelto: 945, profesional: b.pending, chachat: rep.revenue.grossCents });
  await reconcileOk();
});

test('Prueba 25 · devolución completa después de transferir a la profesional: queda saldo negativo conciliado', async () => {
  const pro = await newPro(); const cl = await newClient();
  const r = await bookAndAccept(cl, pro, once(addDays(today, 2)));
  const vid = r.visits[0].id;
  await doVisit(cl, pro, vid);
  await clock({ advanceMin: 25 * 60 });
  await ok(pro.token, 'POST', '/api/pro/withdrawals', { amountCents: 3825, method: 'standard', confirm: true, idempotencyKey: 'x' });
  const payId = db().payments.find((p) => p.visitId === vid).id;
  await ok(await staff('u_finanzas'), 'POST', `/api/admin/payments/${payId}/refund`, { amountCents: 4725, reason: 'Servicio no realizado (comprobado)', confirm: true });
  const b = await balance(pro);
  assert.equal(b.receivable, 3825, 'la profesional debe lo ya transferido');
  assert.equal(b.withdrawable, 0);
  // Un nuevo servicio compensa primero ese saldo negativo.
  const r2 = await bookAndAccept(cl, pro, once(addDays(today, 5)));
  await doVisit(cl, pro, r2.visits[0].id);
  await clock({ advanceMin: 25 * 60 });
  const b2 = await balance(pro);
  assert.equal(b2.receivable, 0);
  assert.equal(b2.available, 4140 - 3825, 'segunda visita (sin captación: 41,40 €) − deuda 38,25 €');
  evidence(25, { deuda: 3825, disponibleTrasCompensar: b2.available });
  await reconcileOk();
});

test('Prueba 26 · se cambia la comisión: las reservas anteriores conservan sus condiciones', async () => {
  const pro = await newPro(); const cl = await newClient();
  const r = await bookAndAccept(cl, pro, once(addDays(today, 3)));
  const admin = await staff('u_soporte');
  const t = await ok(admin, 'GET', '/api/admin/tariffs');
  const params = JSON.parse(JSON.stringify(t.defaults));
  params.levels.bronce.commissionPct = 12; params.clientFee.pct = 6;
  const tv = (await ok(admin, 'POST', '/api/admin/tariffs', { params, name: 'Más comisión', reason: 'prueba 26' })).tariff;
  await ok(admin, 'POST', `/api/admin/tariffs/${tv.id}/activate`, { reason: 'prueba 26', confirm: true });
  await doVisit(cl, pro, r.visits[0].id);
  const earn = (await ok(pro.token, 'GET', '/api/pro/earnings')).rows.find((x) => x.visitId === r.visits[0].id);
  assert.equal(earn.amount, 3825, 'la reserva anterior mantiene el 8 % + 7 %');
  assert.equal(db().payments.find((p) => p.visitId === r.visits[0].id).capturedCents, 4725);
  const cl2 = await newClient();
  const nr = (await book(cl2, pro, once(addDays(today, 5)))).request;
  assert.equal(nr.version.totalCents, 4770, 'la nueva usa la tarifa nueva (6 % de gestión)');
  assert.equal(nr.tariff.version, tv.version);
  evidence(26, { anterior: 3825, nuevaTotal: 4770 });
});

test('Prueba 27 · la profesional sube de nivel: las nuevas contrataciones usan sus nuevas condiciones', async () => {
  const pro = await newPro(); const cl = await newClient();
  const before = await ok(pro.token, 'GET', '/api/pro/level');
  assert.equal(before.level, 'bronce');
  assert.ok(before.pending.length > 0, 'muestra requisitos pendientes');
  const old = (await book(cl, pro, once(addDays(today, 3)))).request;
  await ok(await staff('u_soporte'), 'POST', `/api/admin/profiles/${pro.profileId}/level`, { level: 'oro', reason: 'Trayectoria acreditada (prueba 27)' });
  const lv = await ok(pro.token, 'GET', '/api/pro/level');
  assert.deepEqual([lv.level, lv.commissionPct, lv.acquisitionPct], ['oro', 7, 3]);
  const cl2 = await newClient();
  const nr = (await book(cl2, pro, once(addDays(today, 4)))).request;
  const pv = (await ok(pro.token, 'GET', `/api/requests/${nr.id}`)).request;
  assert.deepEqual([pv.version.slots[0].breakdown.commission, pv.version.slots[0].breakdown.acquisition], [315, 135], '7 % y 3 % de 45 €');
  const pvOld = (await ok(pro.token, 'GET', `/api/requests/${old.id}`)).request;
  assert.equal(pvOld.version.slots[0].breakdown.commission, 360, 'la solicitud anterior conserva Bronce');
  evidence(27, { nivel: 'oro', comision: 315, captacion: 135 });
});

test('Prueba 28 · descuento financiado por Chachat: la profesional cobra lo mismo', async () => {
  const admin = await staff('u_soporte');
  const t = await ok(admin, 'GET', '/api/admin/tariffs');
  const params = JSON.parse(JSON.stringify(t.defaults)); params.promotionsEnabled = true;
  const tv = (await ok(admin, 'POST', '/api/admin/tariffs', { params, name: 'Con promociones', reason: 'prueba 28' })).tariff;
  await ok(admin, 'POST', `/api/admin/tariffs/${tv.id}/activate`, { reason: 'prueba 28', confirm: true });
  const pr = (await ok(admin, 'POST', '/api/admin/promotions', { code: 'BIENVENIDA5', type: 'fixed', value: 500, fundedBy: 'platform', perClient: 1, reason: 'prueba' })).promotion;
  const pro = await newPro(); const cl = await newClient();
  const blocked = await call(cl.token, 'POST', '/api/quote', { profileId: pro.profileId, spec: once(addDays(today, 2)), promoCode: 'BIENVENIDA5' });
  assert.equal(blocked.status, 409, 'una promoción en borrador no se aplica');
  await ok(admin, 'POST', `/api/admin/promotions/${pr.id}/status`, { status: 'activa', approve: true, reason: 'aprobada' });
  const r = (await book(cl, pro, once(addDays(today, 2)), { promoCode: 'BIENVENIDA5' })).request;
  assert.equal(r.version.totalCents, 4225, '47,25 € − 5 €');
  await ok(pro.token, 'POST', `/api/requests/${r.id}/accept`, { version: 1 });
  const vid = (await ok(cl.token, 'GET', `/api/requests/${r.id}`)).request.visits[0].id;
  const pay = await doVisit(cl, pro, vid);
  assert.equal(pay.capturedCents, 4225);
  const earn = (await ok(pro.token, 'GET', '/api/pro/earnings')).rows.find((x) => x.visitId === vid);
  assert.equal(earn.amount, 3825, 'la promoción no reduce lo que recibe la profesional');
  const rep = (await ok(admin, 'GET', `/api/admin/finance?proUserId=${pro.userId}`)).report;
  assert.equal(rep.revenue.promotionsCents, 500, 'Chachat registra el coste de la promoción');
  assert.equal(rep.revenue.netCents, 900 - 500);
  evidence(28, { pagado: 4225, profesional: 3825, costePromocion: 500 });
  await reconcileOk();
});

test('Prueba 29 · dos solicitudes simultáneas: la captación se aplica una sola vez', async () => {
  const pro = await newPro(); const cl = await newClient();
  const r1 = await bookAndAccept(cl, pro, once(addDays(today, 2), 600, 180));
  const r2 = await bookAndAccept(cl, pro, once(addDays(today, 2), 15 * 60, 180));
  const pv = (await ok(pro.token, 'GET', `/api/requests/${r2.id}`)).request;
  assert.equal(pv.economics.acquisitionEstimated, false, 'la segunda ya no estima captación: hay otra reserva activa con el mismo cliente');
  const [v1, v2] = [r1.visits[0].id, r2.visits[0].id];
  await clock({ visitId: v1, phase: 'start' });
  await ok(pro.token, 'POST', `/api/visits/${v1}/event`, { type: 'empezar' });
  await ok(pro.token, 'POST', `/api/visits/${v1}/event`, { type: 'terminar' });
  await clock({ visitId: v2, phase: 'start' });
  await ok(pro.token, 'POST', `/api/visits/${v2}/event`, { type: 'empezar' });
  await ok(pro.token, 'POST', `/api/visits/${v2}/event`, { type: 'terminar' });
  await Promise.all([call(cl.token, 'POST', `/api/visits/${v1}/confirm`, {}), call(cl.token, 'POST', `/api/visits/${v2}/confirm`, {})]);
  const rows = (await ok(pro.token, 'GET', '/api/pro/earnings')).rows.filter((x) => [v1, v2].includes(x.visitId));
  assert.equal(rows.reduce((a, x) => a + x.acquisition, 0), 315, 'una sola captación');
  assert.equal(db().ledger.filter((e) => e.account === 'rev:acquisition' && e.refs.proUserId === pro.userId).length, 1);
  evidence(29, { captaciones: 1 });
});

test('Prueba 30 · conciliación completa: proveedor y libro de Chachat sin diferencias', async () => {
  const pro = await newPro(); const cl = await newClient();
  const r = await bookAndAccept(cl, pro, { type: 'weekly', days: [1, 2, 3, 4, 5, 6, 0], start: 600, dur: 120, startDate: addDays(today, 1), weeks: 1 });
  const vs = r.visits;
  await doVisit(cl, pro, vs[0].id);
  await doVisit(cl, pro, vs[1].id);
  await ok(cl.token, 'POST', `/api/requests/${r.id}/cancel-dates`, { visitIds: [vs[vs.length - 1].id] });
  const p1 = db().payments.find((p) => p.visitId === vs[1].id);
  await ok(await staff('u_finanzas'), 'POST', `/api/admin/payments/${p1.id}/refund`, { amountCents: 500, reason: 'ajuste', confirm: true });
  await clock({ advanceMin: 26 * 60 });
  const bal = await balance(pro);
  await ok(pro.token, 'POST', '/api/pro/withdrawals', { amountCents: bal.withdrawable, method: 'instant', confirm: true, idempotencyKey: 'rec' });
  await clock({ advanceMin: 60 });
  const rec = await reconcileOk();
  assert.equal(rec.providerNet, rec.cash, 'movimientos del proveedor = caja del libro');
  const d = db();
  const txs = {};
  for (const e of d.ledger) txs[e.txId] = (txs[e.txId] || 0) + e.cents;
  assert.ok(Object.values(txs).every((s) => s === 0), 'todas las transacciones cuadran');
  evidence(30, { caja: rec.cash, proveedor: rec.providerNet, diferencias: rec.issues.length });
});

// Recorrido completo de 35 pasos (criterio de finalización): de la alta de la profesional a la
// conciliación del equipo. Cada paso se ejecuta contra el servidor y queda en las evidencias.
test('Recorrido de 35 pasos: alta, reserva, cobro, saldo, retirada, incidencia y conciliación', async () => {
  const steps = [];
  const S = (n, what, data = {}) => steps.push({ paso: n, que: what, ...data });
  // 1–6 · Profesional
  const pro = await signup('Lola Recorrido');
  S(1, 'La profesional se registra con código');
  await ok(pro.token, 'POST', '/api/pro/enable');
  const week = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map((d) => [d, [[7 * 60, 21 * 60]]]));
  await ok(pro.token, 'PUT', '/api/pro/profile', { firstName: 'Lola', lastInitial: 'R', bio: 'Limpio casas con calma y orden desde hace años.', services: [{ taskId: 'habitual', rateCents: 1500, minDurationMin: 0, supplementCents: 0, materials: 'cliente', limits: '' }], areas: ['chamberi'], radiusKm: 2, minDurationMin: 60, acceptsOneHour: true, acceptsSeries: true, minNoticeHours: 1, bufferMin: 30, weekly: week });
  S(2, 'Completa servicios, tarifa (15 €/h), zona y disponibilidad');
  const calc = await ok(pro.token, 'POST', '/api/pro/calculator', { rateCents: 1500, durMin: 180 });
  assert.equal(calc.firstVisit.proReceives, 3825); assert.equal(calc.repeatVisit.proReceives, 4140);
  S(3, 'Consulta la calculadora: 38,25 € el primer servicio y 41,40 € los siguientes');
  const blocked = await call(pro.token, 'POST', '/api/pro/withdrawals', { amountCents: 1000, method: 'standard', confirm: true });
  assert.equal(blocked.status, 409);
  await ok(pro.token, 'POST', '/api/pro/payout-account', { holderName: 'Lola Recorrido', iban: 'ES91 2100 0418 4502 0005 1332', ownAccount: true });
  S(4, 'Configura la cuenta de cobro (simulada) a su nombre');
  const pub = await ok(pro.token, 'POST', '/api/pro/publish');
  const proRef = { ...pro, profileId: pub.profile.id };
  S(5, 'Publica el perfil');
  const lv = await ok(pro.token, 'GET', '/api/pro/level');
  assert.equal(lv.level, 'bronce');
  S(6, 'Ve «Mi nivel»: Bronce, 8 % + 7 % de captación', { pendientes: lv.pending.length });
  // 7–14 · Cliente reserva
  const cl = await newClient();
  S(7, 'El cliente se registra, guarda su vivienda y una tarjeta de prueba');
  const found = await ok(cl.token, 'POST', '/api/search', { zoneId: 'chamberi', tasks: ['habitual'], spec: once(addDays(today, 2)) });
  const card = [...found.exact, ...(found.partial || [])].find((x) => x.id === proRef.profileId);
  assert.ok(card, 'aparece en la búsqueda');
  S(8, 'La encuentra en la búsqueda con el total estimado', { porVisita: card.perVisitCents });
  const q = await ok(cl.token, 'POST', '/api/quote', { profileId: proRef.profileId, spec: once(addDays(today, 2)), tasks: ['habitual'] });
  assert.equal(q.totals.total, 4725); assert.equal(q.perVisit.fee, 225); assert.equal(q.authorize.cents, 4725);
  assert.equal(q.perVisit.commission, undefined, 'el cliente no ve comisiones internas');
  S(9, 'Ve el resumen económico: 45 € + 2,25 € de gestión = 47,25 €, cuánto se autoriza y cuándo se cobra');
  assert.equal(q.cancellation.length, 4);
  S(10, 'Ve las condiciones de cancelación por tramos antes de pagar');
  const sent = await book(cl, proRef, once(addDays(today, 2)), { expectedTotal: 4725, key: 'recorrido' });
  assert.equal(sent.request.preauth.status, 'autorizado');
  S(11, 'Autoriza 47,25 € y envía la solicitud (preautorización, no cobro)');
  assert.equal(sim(sent.request.preauth.id).captured, 0);
  S(12, 'El proveedor registra la retención sin captura');
  const pv = (await ok(pro.token, 'GET', `/api/requests/${sent.request.id}`)).request;
  assert.deepEqual([pv.version.slots[0].breakdown.commission, pv.version.slots[0].breakdown.acquisition, pv.version.slots[0].breakdown.proReceives], [360, 315, 3825]);
  S(13, 'La profesional ve 45,00 − 3,60 − 3,15 = RECIBIRÁS 38,25 y por qué');
  await ok(pro.token, 'POST', `/api/requests/${sent.request.id}/accept`, { version: 1 });
  const r = (await ok(cl.token, 'GET', `/api/requests/${sent.request.id}`)).request;
  assert.equal(r.status, 'aceptada');
  S(14, 'Acepta; la reserva queda confirmada y la retención pasa a la visita');
  // 15–21 · Día del servicio y cobro
  const vid = r.visits[0].id;
  await clock({ visitId: vid, phase: 'start' });
  await ok(pro.token, 'POST', `/api/visits/${vid}/event`, { type: 'de_camino' });
  await ok(pro.token, 'POST', `/api/visits/${vid}/event`, { type: 'he_llegado' });
  S(15, 'Día del servicio: «Voy de camino» y «He llegado» (sin seguimiento de ubicación)');
  await ok(pro.token, 'POST', `/api/visits/${vid}/event`, { type: 'empezar' });
  S(16, 'Empieza la visita');
  await clock({ visitId: vid, phase: 'end' });
  await ok(pro.token, 'POST', `/api/visits/${vid}/event`, { type: 'terminar' });
  S(17, 'La termina');
  assert.equal(db().payments.find((p) => p.visitId === vid).status, 'autorizado', 'todavía no se ha cobrado');
  S(18, 'Hasta que pasa el plazo (o el cliente confirma) no se cobra');
  await clock({ advanceMin: 130 });
  await ok(cl.token, 'GET', '/api/bookings');
  const pay = db().payments.find((p) => p.visitId === vid);
  assert.equal(pay.status, 'cobrado'); assert.equal(pay.capturedCents, 4725);
  S(19, 'Cobro automático 2 h después de terminar: 47,25 €');
  const rc = db().receipts.find((x) => x.paymentId === pay.id);
  assert.ok(rc && /No es una factura/.test(rc.notice));
  S(20, 'El cliente recibe un justificante (no es una factura)');
  let bal = await balance(proRef);
  assert.equal(bal.pending, 3825);
  S(21, 'La profesional ve 38,25 € pendientes (periodo de seguridad)');
  // 22–26 · Saldo y retirada
  await clock({ advanceMin: 24 * 60 });
  bal = await balance(proRef);
  assert.equal(bal.available, 3825);
  S(22, 'A las 24 h pasa a disponible');
  const wq = await ok(pro.token, 'POST', '/api/pro/withdrawals', { amountCents: 3825, method: 'instant', preview: true });
  assert.equal(wq.quote.netCents, 3825 - 57);
  S(23, 'Compara transferencia estándar (gratis) e instantánea (1,5 %: 0,57 €)');
  const w = (await ok(pro.token, 'POST', '/api/pro/withdrawals', { amountCents: 3825, method: 'standard', confirm: true, idempotencyKey: 'rec-w' })).withdrawal;
  assert.equal(w.status, 'enviada');
  S(24, 'Solicita la retirada estándar de 38,25 €');
  assert.equal((await balance(proRef)).withdrawable, 0);
  S(25, 'No puede retirar dos veces el mismo dinero');
  await clock({ advanceMin: 3 * 24 * 60 + 5 });
  assert.equal((await ok(pro.token, 'GET', `/api/pro/withdrawals/${w.id}`)).withdrawal.status, 'confirmada');
  S(26, 'La transferencia llega (confirmada por evento del proveedor)');
  // 27–29 · Segunda reserva: sin captación
  const r2 = await bookAndAccept(cl, proRef, once(addDays(today, 7)));
  const p2 = await doVisit(cl, proRef, r2.visits[0].id);
  assert.equal(p2.capturedCents, 4725);
  S(27, 'Segunda reserva con el mismo cliente: paga 47,25 €');
  const e2 = (await ok(pro.token, 'GET', '/api/pro/earnings')).rows.find((x) => x.visitId === r2.visits[0].id);
  assert.equal(e2.amount, 4140);
  S(28, 'La profesional recibe 41,40 € (sin captación)');
  // 29–31 · Incidencia
  const inc = (await ok(cl.token, 'POST', '/api/incidents', { visitId: r2.visits[0].id, reason: 'incompleto', description: 'No dio tiempo a la terraza.' })).incident;
  assert.equal((await balance(proRef)).held, 4140);
  S(29, 'El cliente abre una incidencia: el dinero queda retenido');
  await ok(await staff('u_soporte'), 'POST', `/api/admin/incidents/${inc.id}/resolve`, { outcome: 'refund_partial', amountCents: 945, reason: 'Parte no realizada, ambas partes de acuerdo', confirm: true });
  const p2b = db().payments.find((p) => p.visitId === r2.visits[0].id);
  assert.equal(p2b.refundedCents, 945);
  S(30, 'Soporte resuelve con devolución parcial de 9,45 €');
  bal = await balance(proRef);
  assert.equal(bal.held, 0); assert.equal(bal.pending, 4140 - 828);
  S(31, 'Se recalculan las cantidades: la profesional asume su parte proporcional (8,28 €)');
  // 32–35 · Equipo
  const fin = await staff('u_finanzas');
  const rep = (await ok(fin, 'GET', `/api/admin/finance?proUserId=${pro.userId}`)).report;
  assert.equal(rep.volume.processedCents, 9450); assert.equal(rep.volume.refundsCents, 945);
  assert.equal(rep.revenue.grossCents, 900 + 585 - (945 - 828));
  S(32, 'Finanzas ve dinero procesado (94,50 €) separado de los ingresos de Chachat', { ingresosBrutos: rep.revenue.grossCents });
  const csv = await call(fin, 'GET', '/api/admin/finance?format=csv');
  assert.equal(csv.status, 200); assert.match(csv.data, /Ingresos brutos/);
  S(33, 'Exporta el informe en CSV (y Excel)');
  const audit = db().audit.find((a) => a.action === 'exportar_finanzas');
  assert.ok(audit);
  S(34, 'La exportación queda en el registro de actuaciones');
  const rec = await reconcileOk();
  assert.equal(rec.providerNet, rec.cash);
  S(35, 'Conciliación sin diferencias entre el proveedor y el libro contable', { caja: rec.cash });
  assert.equal(steps.length, 35);
  evidence('recorrido-35', { pasos: steps });
});
