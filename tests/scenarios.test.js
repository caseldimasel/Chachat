// Escenarios A–G del encargo, ejecutados contra el servidor real (HTTP) con una base de datos temporal.
// Ejecuta: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays, weekday } from '../public/shared/time.js';
import { expandSpec } from '../public/shared/schedule.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-test-'));
let srv, base, ref;

async function call(token, method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const type = res.headers.get('content-type') || '';
  const data = type.includes('json') ? await res.json() : await res.arrayBuffer();
  return { status: res.status, data };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const login = async (userId, mode) => (await ok(null, 'POST', '/api/demo/login', { userId, mode })).token;
const clock = (body) => ok(null, 'POST', '/api/demo/clock', body);
const search = (body) => ok(null, 'POST', '/api/search', body);
const card = (r, id) => [...r.exact, ...r.flex, ...r.partial].find((c) => c.id === id);

const reset = async () => { await ok(null, 'POST', '/api/demo/reset'); await ok(null, 'POST', '/api/demo/tariff', { scenario: 'anterior' }); };
before(async () => {
  srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true });
  base = `http://localhost:${srv.port}`;
});
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => {
  await reset();
  ref = (await ok(null, 'GET', '/api/config')).demo.refMonday;
});

async function request(token, profileId, spec, extra = {}) {
  return ok(token, 'POST', '/api/requests', { profileId, spec, tasks: ['habitual'], homeId: extra.homeId || 'home_marina', payMethodId: extra.payMethodId || 'pm_marina', idempotencyKey: extra.key, ...extra });
}

test('A · una hora el viernes 17–18 en Chamberí con Ana, de la búsqueda al recibo y una sola opinión', async () => {
  const fri = addDays(ref, 4);
  const spec = { type: 'once', date: fri, start: 17 * 60, dur: 60 };
  const r = await search({ zoneId: 'chamberi', tasks: ['habitual'], spec });
  const ana = r.exact.find((c) => c.id === 'ana');
  assert.ok(ana, 'Ana aparece como coincidencia exacta');
  assert.equal(ana.perVisitCents, 1890, '18 € + 5 % de gastos de gestión (escenario de pruebas)');
  assert.ok(!r.exact.some((c) => c.id === 'diego'), 'Diego (mínimo 2 h) no es coincidencia exacta de una hora');

  const marina = await login('u_marina', 'client');
  await ok(marina, 'POST', '/api/favorites', { ids: ['ana'] });
  assert.deepEqual((await ok(marina, 'GET', '/api/favorites')).ids, ['ana']);
  // Mensaje: el borrador del invitado se envía tras entrar (lo guarda el navegador); aquí se envía directamente.
  const conv = (await ok(marina, 'POST', '/api/conversations', { profileId: 'ana' })).conversation;
  await ok(marina, 'POST', `/api/conversations/${conv.id}/messages`, { text: '¿Podemos empezar por el baño?', clientMsgId: 'm1' });
  await ok(marina, 'POST', `/api/conversations/${conv.id}/messages`, { text: '¿Podemos empezar por el baño?', clientMsgId: 'm1' });
  const msgs = (await ok(marina, 'GET', `/api/conversations/${conv.id}`)).messages.filter((m) => m.text === '¿Podemos empezar por el baño?');
  assert.equal(msgs.length, 1, 'el reintento del mismo mensaje no lo duplica');

  const req = (await request(marina, 'ana', spec, { key: 'a1' })).request;
  assert.equal(req.status, 'enviada');
  assert.equal(req.version.totalCents, 1890);

  const ana_ = await login('u_ana', 'pro');
  const view = await ok(ana_, 'GET', `/api/requests/${req.id}`);
  assert.equal(view.home.address, undefined, 'la profesional no ve la dirección exacta antes de aceptar');
  await ok(ana_, 'POST', `/api/requests/${req.id}/accept`, { version: 1 });
  const mine = await ok(marina, 'GET', `/api/requests/${req.id}`);
  assert.equal(mine.request.status, 'aceptada');
  const visit = mine.request.visits[0];
  assert.equal(visit.status, 'confirmada');

  await clock({ visitId: visit.id, phase: 'before' });
  assert.equal((await ok(marina, 'GET', `/api/visits/${visit.id}`)).payment.status, 'autorizado', 'importe reservado antes de la visita');
  await clock({ visitId: visit.id, phase: 'start' });
  await ok(ana_, 'POST', `/api/visits/${visit.id}/event`, { type: 'empezar' });
  await clock({ visitId: visit.id, phase: 'end' });
  await ok(ana_, 'POST', `/api/visits/${visit.id}/event`, { type: 'terminar', tasksDone: ['Baño'] });
  const conf = await ok(marina, 'POST', `/api/visits/${visit.id}/confirm`, { expectedTotal: 1890, idempotencyKey: 'c1' });
  assert.equal(conf.payment.status, 'cobrado');
  assert.equal(conf.payment.capturedCents, 1890);
  const again = await ok(marina, 'POST', `/api/visits/${visit.id}/confirm`, { expectedTotal: 1890, idempotencyKey: 'c1' });
  assert.equal(again.payment.capturedCents, 1890, 'confirmar dos veces no cobra dos veces');
  const rc = await ok(marina, 'GET', `/api/receipts/${conf.payment.receiptId}`);
  assert.equal(rc.receipt.totalCents, 1890);
  const pdf = await call(marina, 'GET', `/api/receipts/${conf.payment.receiptId}/pdf`);
  assert.equal(pdf.status, 200);
  assert.ok(Buffer.from(pdf.data).toString('latin1').includes('Sin valor fiscal'));

  await ok(marina, 'POST', '/api/reviews', { requestId: req.id, stars: 5, text: 'Puntual y muy cuidadosa con el baño.' });
  const dup = await call(marina, 'POST', '/api/reviews', { requestId: req.id, stars: 4, text: 'Otra' });
  assert.equal(dup.status, 409, 'solo una opinión por visita');
});

test('B · martes y jueves 10–12 durante 4 semanas: Elena 8/8 y Lucía 7/8 con alternativa', async () => {
  const spec = { type: 'weekly', startDate: ref, weeks: 4, days: [2, 4], start: 600, dur: 120 };
  const r = await search({ zoneId: 'chamberi', tasks: ['habitual'], spec });
  const elena = card(r, 'elena');
  assert.deepEqual([elena.coverage.ok, elena.coverage.total], [8, 8]);
  assert.equal(elena.perVisitCents, 3360, '32 € + 1,60 € de gestión');
  assert.equal(elena.perVisitCents * 2, 6720, '67,20 € por semana');
  assert.equal(elena.totalCents, 26880, '268,80 € por cuatro semanas');
  const lucia = card(r, 'lucia');
  assert.deepEqual([lucia.coverage.ok, lucia.coverage.total], [7, 8]);
  const secondThu = addDays(ref, 10);
  assert.match(lucia.sentence, /7 de 8 fechas/);
  assert.match(lucia.sentence, /11:00/);

  const marina = await login('u_marina', 'client');
  // Con la alternativa: el segundo jueves de 11:00 a 13:00.
  const withAlt = { ...spec, overrides: { [secondThu]: { start: 660, dur: 120 } } };
  const slots = expandSpec(withAlt);
  assert.equal(slots.length, 8);
  const req = (await request(marina, 'lucia', withAlt)).request;
  assert.equal(req.version.totalCents, 25200, '8 visitas · 240 € + 5 %');
  const lu = await login('u_lucia', 'pro');
  await ok(lu, 'POST', `/api/requests/${req.id}/accept`, { version: 1 });
  const ag = await ok(lu, 'GET', `/api/pro/agenda?from=${ref}&days=28`);
  const vis = ag.days.flatMap((d) => d.visits.map((v) => ({ ...v, date: d.date })));
  assert.equal(vis.length, 8, 'la agenda de Lucía muestra las 8 visitas');
  assert.equal(vis.find((v) => v.date === secondThu).start, 660);
  const bk = await ok(marina, 'GET', '/api/bookings');
  const mineB = bk.bookings.find((b) => b.id === req.id);
  assert.equal(mineB.tab, 'proximas', 'aparece en Próximas de la clienta');
  assert.equal(mineB.visits.length, 8);
  // Lucía ya no está libre esas fechas para otra persona.
  const r2 = await search({ zoneId: 'chamberi', tasks: ['habitual'], spec });
  const l2 = card(r2, 'lucia');
  assert.ok(!l2 || l2.coverage.ok === 0, 'sin huecos duplicados');
});

test('C · Elena L–V 9–10 durante 4 semanas: 20 visitas, quitar un miércoles, cambio rechazado', async () => {
  const spec = { type: 'weekly', startDate: ref, weeks: 4, days: [1, 2, 3, 4, 5], start: 540, dur: 60 };
  const r = await search({ zoneId: 'chamberi', tasks: ['habitual'], spec });
  const el = card(r, 'elena');
  assert.equal(el.coverage.total, 20);
  assert.equal(el.coverage.ok, 20);
  assert.equal(el.perVisitCents * 5, 8400, '80 € por semana + 5 %');
  assert.equal(el.totalCents, 33600);
  const wed = addDays(ref, 2);
  const spec2 = { ...spec, removed: [wed] };
  const slots = expandSpec(spec2);
  assert.equal(slots.length, 19);
  const marina = await login('u_marina', 'client');
  const req = (await request(marina, 'elena', spec2)).request;
  assert.equal(req.version.totalCents, 31920, '19 visitas · 304 € + 5 %');
  const el_ = await login('u_elena', 'pro');
  await ok(el_, 'POST', `/api/requests/${req.id}/accept`, { version: 1 });
  const full = await ok(marina, 'GET', `/api/requests/${req.id}`);
  assert.equal(full.request.visits.length, 19);
  const fri = full.request.visits.find((v) => weekday(v.date) === 5);
  const ch = (await ok(marina, 'POST', '/api/changes', { visitIds: [fri.id], start: 720 })).change;
  await ok(el_, 'POST', `/api/changes/${ch.id}/respond`, { accept: false });
  const after_ = await ok(marina, 'GET', `/api/visits/${fri.id}`);
  assert.equal(after_.visit.start, 540, 'se mantiene la cita original');
  assert.equal(after_.visit.status, 'confirmada');
});

async function runningVisit({ profile = 'elena', pro = 'u_elena', date, start, dur }) {
  const marina = await login('u_marina', 'client');
  const req = (await request(marina, profile, { type: 'once', date, start, dur })).request;
  const p = await login(pro, 'pro');
  await ok(p, 'POST', `/api/requests/${req.id}/accept`, {});
  const v = (await ok(marina, 'GET', `/api/requests/${req.id}`)).request.visits[0];
  await clock({ visitId: v.id, phase: 'start' });
  await ok(p, 'POST', `/api/visits/${v.id}/event`, { type: 'empezar' });
  return { marina, p, v, req };
}

test('D · ampliación de 30 min: 32 → 40 € si se acepta y cabe; 32 € si se rechaza; no se ofrece si choca', async () => {
  const day = addDays(ref, 1);
  // Aceptada
  let { marina, p, v } = await runningVisit({ date: day, start: 540, dur: 120 });
  const vv = await ok(p, 'GET', `/api/visits/${v.id}`);
  assert.equal(vv.extendCheck.ok, true);
  const e = (await ok(p, 'POST', `/api/visits/${v.id}/extension`, { minutes: 30 })).extension;
  assert.equal(e.priceDelta, 840, '8 € + 0,40 € de gestión');
  assert.equal(e.newTotal, 4200);
  await ok(marina, 'POST', `/api/visits/${v.id}/extension/respond`, { accept: true, expectedTotal: 4200 });
  assert.equal((await ok(marina, 'GET', `/api/visits/${v.id}`)).visit.breakdown.total, 4200);

  // Rechazada
  await reset();
  ({ marina, p, v } = await runningVisit({ date: day, start: 540, dur: 120 }));
  await ok(p, 'POST', `/api/visits/${v.id}/extension`, { minutes: 30 });
  await ok(marina, 'POST', `/api/visits/${v.id}/extension/respond`, { accept: false });
  assert.equal((await ok(marina, 'GET', `/api/visits/${v.id}`)).visit.breakdown.total, 3360);

  // Caducada: se mantiene la hora de fin
  await reset();
  ({ marina, p, v } = await runningVisit({ date: day, start: 540, dur: 120 }));
  await ok(p, 'POST', `/api/visits/${v.id}/extension`, { minutes: 30 });
  await clock({ advanceMin: 20 });
  const late = await call(marina, 'POST', `/api/visits/${v.id}/extension/respond`, { accept: true, expectedTotal: 4200 });
  assert.equal(late.status, 409);
  assert.equal((await ok(marina, 'GET', `/api/visits/${v.id}`)).visit.breakdown.total, 3360);

  // Conflicto: otra visita justo después impide ampliar
  await reset();
  const jorge = await login('u_jorge', 'client');
  await ok(jorge, 'POST', '/api/paymethods', { last4: '4242' });
  const pmJ = (await ok(jorge, 'GET', '/api/paymethods')).methods[0].id;
  const rj = (await ok(jorge, 'POST', '/api/requests', { profileId: 'elena', spec: { type: 'once', date: day, start: 690, dur: 60 }, tasks: ['habitual'], homeId: 'home_jorge', payMethodId: pmJ })).request;
  await ok(await login('u_elena', 'pro'), 'POST', `/api/requests/${rj.id}/accept`, {});
  ({ marina, p, v } = await runningVisit({ date: day, start: 540, dur: 120 }));
  const chk = await ok(p, 'GET', `/api/visits/${v.id}`);
  assert.equal(chk.extendCheck.ok, false, 'no se ofrece si no cabe con el desplazamiento');
  assert.equal((await call(p, 'POST', `/api/visits/${v.id}/extension`, { minutes: 30 })).status, 409);
});

test('E · concurrencia, reintentos, pagos y permisos', async () => {
  const day = addDays(ref, 2);
  const spec = { type: 'once', date: day, start: 600, dur: 120 };
  const marina = await login('u_marina', 'client');
  const jorge = await login('u_jorge', 'client');
  await ok(jorge, 'POST', '/api/paymethods', { last4: '4242' });
  const pmJ = (await ok(jorge, 'GET', '/api/paymethods')).methods[0].id;
  const r1 = (await request(marina, 'elena', spec)).request;
  const r2 = (await ok(jorge, 'POST', '/api/requests', { profileId: 'elena', spec, tasks: ['habitual'], homeId: 'home_jorge', payMethodId: pmJ })).request;
  const el = await login('u_elena', 'pro');
  // Dos aceptaciones simultáneas del mismo hueco: solo una gana.
  const [a1, a2] = await Promise.all([call(el, 'POST', `/api/requests/${r1.id}/accept`, {}), call(el, 'POST', `/api/requests/${r2.id}/accept`, {})]);
  assert.deepEqual([a1.status, a2.status].sort(), [200, 409]);

  // Doble toque al enviar: misma clave de idempotencia → una sola solicitud.
  const spec2 = { type: 'once', date: addDays(ref, 3), start: 600, dur: 60 };
  const [d1, d2] = await Promise.all([request(marina, 'elena', spec2, { key: 'tap' }), request(marina, 'elena', spec2, { key: 'tap' })]);
  assert.equal(d1.request.id, d2.request.id);

  // Pago con evento duplicado del proveedor: un único cargo.
  const winner = a1.status === 200 ? { tok: marina, req: r1 } : { tok: jorge, req: r2 };
  const v = (await ok(winner.tok, 'GET', `/api/requests/${winner.req.id}`)).request.visits[0];
  await clock({ visitId: v.id, phase: 'start' });
  await ok(el, 'POST', `/api/visits/${v.id}/event`, { type: 'empezar' });
  await clock({ visitId: v.id, phase: 'end' });
  await ok(el, 'POST', `/api/visits/${v.id}/event`, { type: 'terminar' });
  const conf = await ok(winner.tok, 'POST', `/api/visits/${v.id}/confirm`, { expectedTotal: 3360 });
  const payId = conf.payment.id;
  const ev = { eventId: 'evt_1', paymentId: payId, type: 'captured' };
  await ok(null, 'POST', '/api/payments/webhook', ev);
  await ok(null, 'POST', '/api/payments/webhook', ev);
  const pay = (await ok(winner.tok, 'GET', `/api/payments/${payId}`)).payment;
  assert.equal(pay.capturedCents, 3360, 'el evento duplicado no cobra dos veces');

  // Devolución parcial por soporte.
  const sup = await login('u_soporte');
  const noConfirm = await call(sup, 'POST', `/api/admin/payments/${payId}/refund`, { amountCents: 800, reason: 'Terminó antes' });
  assert.equal(noConfirm.status, 400, 'la devolución exige confirmación');
  const ref1 = await ok(sup, 'POST', `/api/admin/payments/${payId}/refund`, { amountCents: 800, reason: 'Terminó antes', confirm: true });
  assert.equal(ref1.payment.status, 'reembolsado_parcial');
  const rc = await ok(winner.tok, 'GET', `/api/receipts/${conf.payment.receiptId}`);
  assert.equal(rc.receipt.refunds[0].amountCents, 800);
  const earn = await ok(el, 'GET', '/api/pro/earnings');
  const row = earn.rows.find((x) => x.visitId === v.id);
  assert.equal(row.adjustments.length, 1, 'el ajuste llega a los ingresos');
  assert.ok(row.amount > 0 && row.amount < 3200 && -row.adjustments[0].amountCents < 800, 'la profesional asume su parte proporcional, no la devolución entera');
  const rec = await ok(sup, 'GET', '/api/admin/reconcile');
  assert.equal(rec.ok, true, JSON.stringify(rec.issues));

  // Accesos cruzados denegados.
  const other = winner.tok === marina ? jorge : marina;
  const nora = await login('u_nora', 'client');
  const homeId = winner.tok === marina ? 'home_marina' : 'home_jorge';
  assert.equal((await call(nora, 'GET', `/api/homes/${homeId}`)).status, 403, 'dirección');
  const convId = (await ok(winner.tok, 'GET', `/api/requests/${winner.req.id}`)).request.conversationId;
  assert.equal((await call(nora, 'GET', `/api/conversations/${convId}`)).status, 403, 'conversación');
  assert.equal((await call(nora, 'GET', `/api/receipts/${conf.payment.receiptId}`)).status, 403, 'recibo');
  const inc = (await ok(winner.tok, 'POST', `/api/visits/${v.id}/help`, { reason: 'desacuerdo', description: 'Prueba de acceso' })).incident;
  assert.equal((await call(other, 'GET', `/api/incidents/${inc.id}`)).status, 403, 'expediente de incidencia');
  assert.equal((await call(nora, 'GET', '/api/admin/queues')).status, 403, 'gestión');
  // Datos privados fuera de las respuestas públicas.
  const pub = JSON.stringify(await ok(null, 'GET', '/api/profiles/elena'));
  assert.ok(!pub.includes('@ejemplo.test') && !pub.includes('u_elena'), 'sin contacto ni id de usuario en el perfil público');

  // Búsqueda sin ubicación y sin mapa: funciona eligiendo barrio, y sin zona responde con un error claro.
  const noZone = await call(null, 'POST', '/api/search', { tasks: ['habitual'], spec: { type: 'none' } });
  assert.equal(noZone.status, 400);
  const byZone = await search({ zoneId: 'retiro', tasks: ['habitual'], spec: { type: 'none' } });
  assert.ok(byZone.total > 0);
});

test('E2 · pago que requiere acción, rechazado y en comprobación', async () => {
  const marina = await login('u_marina', 'client');
  // Más allá de la validez de una retención (6 días), sea cual sea el día en que se pasa la prueba:
  // así la solicitud se entrega primero y el banco responde cuando toca retener.
  const day = addDays(ref, 8);
  for (const [last4, expect] of [['3155', 'requiere_accion'], ['0002', 'fallido']]) {
    await reset();
    const m = await login('u_marina', 'client');
    const pm = (await ok(m, 'POST', '/api/paymethods', { last4 })).method;
    const req = (await request(m, 'elena', { type: 'once', date: day, start: 540, dur: 60 }, { payMethodId: pm.id })).request;
    await ok(await login('u_elena', 'pro'), 'POST', `/api/requests/${req.id}/accept`, {});
    const v = (await ok(m, 'GET', `/api/requests/${req.id}`)).request.visits[0];
    await clock({ visitId: v.id, phase: 'before' });
    const pv = await ok(m, 'GET', `/api/visits/${v.id}`);
    assert.equal(pv.payment.status, expect, `tarjeta ${last4}`);
  }
  await reset();
  const m = await login('u_marina', 'client');
  const pm = (await ok(m, 'POST', '/api/paymethods', { last4: '1117' })).method;
  const req = (await request(m, 'elena', { type: 'once', date: day, start: 540, dur: 60 }, { payMethodId: pm.id })).request;
  await ok(await login('u_elena', 'pro'), 'POST', `/api/requests/${req.id}/accept`, {});
  const v = (await ok(m, 'GET', `/api/requests/${req.id}`)).request.visits[0];
  await clock({ visitId: v.id, phase: 'before' });
  const pv = await ok(m, 'GET', `/api/visits/${v.id}`);
  assert.equal(pv.payment.checking, true, 'muestra «Estamos comprobando el pago»');
  void marina;
});

test('F · perfil nuevo: sin fotos, 17 €/h, mínimo 2 h, martes por la mañana salvo el segundo', async () => {
  const nora = await login('u_nora', 'client');
  await ok(nora, 'POST', '/api/pro/enable');
  const secondTue = addDays(ref, 8);
  await ok(nora, 'PUT', '/api/pro/profile', { firstName: 'Nora', lastInitial: 'V', bio: 'Llevo años limpiando casas con calma y orden.', services: [{ taskId: 'habitual', rateCents: 1700, minDurationMin: 0, materials: 'cliente', supplementCents: 0, limits: '' }], minDurationMin: 120, acceptsOneHour: false, areas: ['chamberi'], radiusKm: 2, weekly: { 2: [[540, 780]] }, exceptions: [{ date: secondTue, windows: [] }], minNoticeHours: 12 });
  const bad = await call(nora, 'PUT', '/api/pro/profile', { acceptsOneHour: true });
  assert.equal(bad.status, 400, 'incoherencia «una hora» con mínimo de 2 h');
  const miss = await call(nora, 'POST', '/api/pro/publish');
  assert.equal(miss.status, 400, 'no publica sin método de cobro');
  await ok(nora, 'POST', '/api/pro/payout-account', { holderName: 'Nora Vidal', iban: 'ES91 2100 0418 4502 0005 1332', ownAccount: true });
  const pub = await ok(nora, 'POST', '/api/pro/publish');
  const id = pub.profile.id;
  const spec = { type: 'weekly', startDate: ref, weeks: 4, days: [2], start: 540, dur: 120 };
  const r = await search({ zoneId: 'chamberi', tasks: ['habitual'], spec });
  const n = card(r, id);
  assert.ok(n, 'aparece en resultados');
  assert.equal(n.isNew, true, 'marcada como nueva');
  assert.equal(n.stats.reviewCount, 0);
  assert.equal(n.photos, 0);
  assert.deepEqual([n.coverage.ok, n.coverage.total], [3, 4], 'cubre 3 de 4 martes');
  const one = await search({ zoneId: 'chamberi', tasks: ['habitual'], spec: { ...spec, dur: 60 } });
  assert.ok(!one.exact.some((c) => c.id === id), 'rechaza visitas de una hora');
  const marina = await login('u_marina', 'client');
  const oneReq = await call(marina, 'POST', '/api/requests', { profileId: id, spec: { type: 'once', date: addDays(ref, 1), start: 540, dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' });
  assert.equal(oneReq.status, 409);
  await ok(nora, 'POST', '/api/pro/pause');
  const r2 = await search({ zoneId: 'chamberi', tasks: ['habitual'], spec });
  assert.ok(!card(r2, id), 'al pausar desaparece de búsquedas nuevas');
});

test('G · relación estable en Retiro L–V 9–13 con Sara: 20 h → 19 h, acuerdo pendiente de formalización', async () => {
  const marina = await login('u_marina', 'client');
  const days = Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, { start: 540, end: 780 }]));
  const c1 = (await ok(marina, 'POST', '/api/continuity', { profileId: 'sara', terms: { startDate: ref, days, tasks: ['habitual'], durationMonths: 12, payCents: 1700, payUnit: 'hora', zoneId: 'retiro' } })).continuity;
  assert.equal(c1.versions[0].weeklyMinutes, 20 * 60);
  const sara = await login('u_sara', 'pro');
  const days2 = { ...days, 5: { start: 540, end: 720 } };
  const c2 = (await ok(sara, 'POST', `/api/continuity/${c1.id}/versions`, { terms: { ...c1.versions[0].terms, days: days2 }, comment: 'El viernes termino a las 12:00' })).continuity;
  assert.equal(c2.versions.at(-1).weeklyMinutes, 19 * 60);
  const stale = await call(marina, 'POST', `/api/continuity/${c1.id}/agree`, { version: 1 });
  assert.equal(stale.status, 409, 'no se puede aceptar una versión antigua');
  await ok(marina, 'POST', `/api/continuity/${c1.id}/agree`, { version: 2 });
  const fin = (await ok(sara, 'POST', `/api/continuity/${c1.id}/agree`, { version: 2 })).continuity;
  assert.equal(fin.status, 'pendiente_formalizacion');
  assert.equal(fin.charges, 0, 'sin cargos');
  const pays = await ok(marina, 'GET', '/api/account/payments');
  assert.equal(pays.payments.length, 0, 'ningún pago generado');
  const html = Buffer.from((await call(marina, 'GET', `/api/continuity/${c1.id}/summary`)).data).toString();
  assert.ok(html.includes('BORRADOR'));
  // Sin acceso para terceros.
  assert.equal((await call(await login('u_jorge', 'client'), 'GET', `/api/continuity/${c1.id}`)).status, 403);
});

test('Horario de verano: misma hora de reloj antes y después del cambio', async () => {
  const { localToMs, localParts } = await import('../public/shared/time.js');
  const a = localParts(localToMs('2027-03-26', 600));
  const b = localParts(localToMs('2027-04-02', 600));
  assert.equal(a.min, 600); assert.equal(b.min, 600);
  assert.equal(localToMs('2027-04-02', 600) - localToMs('2027-03-26', 600), 7 * 86400000 - 3600000);
});

test('H · cambiar una sola visita de una serie (aceptado), cancelar con la política y volver a contratar', async () => {
  const spec = { type: 'weekly', startDate: ref, weeks: 4, days: [2, 4], start: 600, dur: 120 };
  const marina = await login('u_marina', 'client');
  const req = (await request(marina, 'elena', spec)).request;
  const el = await login('u_elena', 'pro');
  await ok(el, 'POST', `/api/requests/${req.id}/accept`, { version: 1 });
  let full = (await ok(marina, 'GET', `/api/requests/${req.id}`)).request;
  assert.equal(full.visits.length, 8);
  const [first, second, , , , , , last] = full.visits;
  // Prueba 11: mover solo la segunda visita a las 11:00.
  const ch = (await ok(marina, 'POST', '/api/changes', { visitIds: [second.id], start: 660 })).change;
  await ok(el, 'POST', `/api/changes/${ch.id}/respond`, { accept: true });
  full = (await ok(marina, 'GET', `/api/requests/${req.id}`)).request;
  const moved = full.visits.find((v) => v.date === second.date);
  assert.equal(moved.start, 660, 'la visita elegida cambia');
  assert.ok(full.visits.filter((v) => v.date !== second.date).every((v) => v.start === 600), 'las demás no cambian');
  // Prueba 12: cancelar la última con antelación (sin cargo) y la primera con menos de 24 h (50 %).
  const early = await ok(marina, 'POST', `/api/requests/${req.id}/cancel-dates`, { visitIds: [last.id], reason: 'viaje' });
  assert.equal(early.preview.feeCents, 0);
  await clock({ visitId: first.id, phase: 'before' });
  const late = await ok(marina, 'POST', `/api/requests/${req.id}/cancel-dates`, { visitIds: [first.id], preview: true });
  assert.equal(late.preview.feeCents, 2400, '75 % de 32 € al cancelar con menos de 2 h (escenario de pruebas)');
  // Prueba 18: volver a contratar a la misma persona (nueva solicitud con el mismo perfil).
  const again = (await request(marina, 'elena', { type: 'once', date: addDays(ref, 21), start: 600, dur: 120 }, { key: 'repetir' })).request;
  assert.equal(again.version.totalCents, 3360);
  await ok(el, 'POST', `/api/requests/${again.id}/accept`, { version: 1 });
});
