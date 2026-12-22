// Primera visita → relación («Con Sara» / «Casa de Jorge») → visitas habituales con pago semanal.
// Comprueba los desplegables de horas, el espacio compartido, aplazar y cancelar desde él y el cobro
// agrupado del periodo sin cobros dobles (proveedor de pagos simulado: nada es real).
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays } from '../public/shared/time.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-rel-'));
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

async function doVisit(client, pro, visitId) {
  await clock({ visitId, phase: 'start' });
  await ok(pro, 'POST', `/api/visits/${visitId}/event`, { type: 'empezar' });
  await clock({ visitId, phase: 'end' });
  await ok(pro, 'POST', `/api/visits/${visitId}/event`, { type: 'terminar', tasksDone: [] });
  return ok(client, 'POST', `/api/visits/${visitId}/confirm`, {});
}
async function firstVisit(last4 = '4242') {
  const jorge = await login('u_jorge', 'client'), sara = await login('u_sara', 'pro');
  const home = (await ok(jorge, 'POST', '/api/homes', { alias: 'Casa', address: 'Calle de Prueba 1', zoneId: 'salamanca' })).home;
  const pm = (await ok(jorge, 'POST', '/api/paymethods', { last4 })).method;
  const r = (await ok(jorge, 'POST', '/api/requests', { profileId: 'sara', spec: { type: 'once', date: addDays(ref, 1), start: 9 * 60, dur: 180 }, tasks: ['habitual'], homeId: home.id, payMethodId: pm.id })).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  return { jorge, sara, r, home, pm };
}

test('Desplegables: cada hora de llegada con hasta qué hora puede quedarse, sin saltar huecos ocupados', async () => {
  const sara = await login('u_sara', 'pro');
  const date = addDays(ref, 8);
  await ok(sara, 'POST', '/api/pro/blocks', { date, start: 11 * 60, end: 12 * 60 });
  const d = await ok(null, 'GET', `/api/profiles/sara/day?date=${date}`);
  const by = Object.fromEntries(d.starts.map((x) => [x.start, x.maxEnd]));
  assert.equal(by[8 * 60], 11 * 60, 'llegando a las 8:00 puede quedarse hasta las 11:00');
  assert.equal(by[9 * 60], 11 * 60, 'llegando a las 9:00, también hasta las 11:00 (mínimo 2 h)');
  assert.equal(by[12 * 60], 14 * 60, 'después del hueco ocupado, de 12:00 a 14:00');
  assert.ok(!(9.5 * 60 in by) && !(10 * 60 in by), 'no ofrece llegadas que no llegan al mínimo de 2 h');
});

test('La primera visita crea el espacio de la relación, igual para las dos personas', async () => {
  const { jorge, sara } = await firstVisit();
  const w = await ok(jorge, 'GET', '/api/relations/with/sara');
  assert.ok(w.relation?.id);
  const a = (await ok(jorge, 'GET', `/api/relations/${encodeURIComponent(w.relation.id)}`)).relation;
  const b = (await ok(sara, 'GET', `/api/relations/${encodeURIComponent(w.relation.id)}`)).relation;
  assert.equal(a.title, 'Con Sara');
  assert.equal(b.title, 'Casa de Jorge');
  assert.equal(a.stage, 'primera');
  assert.equal(a.next.id, b.next.id, 'la misma visita en las dos cuentas');
  assert.ok(a.conversationId && a.conversationId === b.conversationId);
  const marina = await login('u_marina', 'client');
  assert.equal((await call(marina, 'GET', `/api/relations/${encodeURIComponent(w.relation.id)}`)).status, 403, 'nadie más puede verla');
});

test('Aplazar y cancelar desde la relación: la visita original se mantiene hasta que la otra parte acepta', async () => {
  const { jorge, sara } = await firstVisit();
  const id = (await ok(jorge, 'GET', '/api/relations/with/sara')).relation.id;
  const R = (await ok(jorge, 'GET', `/api/relations/${encodeURIComponent(id)}`)).relation;
  const v = R.next;
  const ch = (await ok(jorge, 'POST', '/api/changes', { visitIds: [v.id], date: addDays(ref, 2), start: 10 * 60 })).change;
  const R2 = (await ok(sara, 'GET', `/api/relations/${encodeURIComponent(id)}`)).relation;
  assert.equal(R2.next.date, v.date, 'sigue la fecha original mientras está pendiente');
  assert.ok(R2.next.pendingChange);
  await ok(sara, 'POST', `/api/changes/${ch.id}/respond`, { accept: true });
  const R3 = (await ok(jorge, 'GET', `/api/relations/${encodeURIComponent(id)}`)).relation;
  assert.equal(R3.next.date, addDays(ref, 2));
  assert.equal(R3.next.start, 10 * 60);
  await ok(jorge, 'POST', `/api/requests/${v.requestId}/cancel-dates`, { visitIds: [v.id], reason: 'No estaré en casa' });
  const R4 = (await ok(sara, 'GET', `/api/relations/${encodeURIComponent(id)}`)).relation;
  assert.equal(R4.next, null);
  assert.equal(R4.past[0].status, 'cancelada');
});

test('Después de conoceros: visitas habituales con pago semanal, cobradas juntas el viernes y una sola vez', async () => {
  const { jorge, sara, r } = await firstVisit();
  const v1 = (await ok(jorge, 'GET', `/api/requests/${r.id}`)).request.visits[0];
  await doVisit(jorge, sara, v1.id);
  const id = (await ok(jorge, 'GET', '/api/relations/with/sara')).relation.id;
  assert.equal((await ok(jorge, 'GET', `/api/relations/${encodeURIComponent(id)}`)).relation.stage, 'conocidos');
  // Martes y jueves de la semana siguiente, pago semanal.
  const conv = (await ok(jorge, 'GET', `/api/relations/${encodeURIComponent(id)}`)).relation.conversationId;
  const spec = { type: 'weekly', startDate: addDays(ref, 7), weeks: 2, interval: 1, days: [2, 4], start: 9 * 60, dur: 180 };
  const s = (await ok(jorge, 'POST', `/api/conversations/${conv}/proposals`, { spec, tasks: ['habitual'], payPlan: 'semana' })).request;
  assert.equal(s.payPlan, 'semana');
  await ok(sara, 'POST', `/api/requests/${s.id}/accept`, {});
  const R = (await ok(jorge, 'GET', `/api/relations/${encodeURIComponent(id)}`)).relation;
  assert.equal(R.stage, 'habitual');
  assert.equal(R.habitual.payPlan, 'semana');
  const vis = (await ok(jorge, 'GET', `/api/requests/${s.id}`)).request.visits;
  assert.equal(vis.length, 4);
  const paysBefore = (await ok(jorge, 'GET', '/api/account/payments')).payments.length;
  await doVisit(jorge, sara, vis[0].id); // martes
  await doVisit(jorge, sara, vis[1].id); // jueves
  let Rw = (await ok(jorge, 'GET', `/api/relations/${encodeURIComponent(id)}`)).relation;
  assert.equal(Rw.period.owedCount, 2, 'dos visitas hechas pendientes del pago semanal');
  assert.equal(Rw.period.nextCharge, addDays(ref, 11), 'se cobra el viernes de esa semana');
  assert.equal((await ok(jorge, 'GET', '/api/account/payments')).payments.length, paysBefore, 'antes del viernes no se cobra nada');
  const Rp = (await ok(sara, 'GET', `/api/relations/${encodeURIComponent(id)}`)).relation;
  const visPro = (await ok(sara, 'GET', `/api/requests/${s.id}`)).request.visits;
  assert.equal(Rp.period.owedCents, visPro[0].proCents + visPro[1].proCents, 'la profesional ve lo que recibirá, aún sin cobrar');
  // Viernes a las 20:00: se cobran las dos visitas, cada una con su pago y su recibo.
  await clock({ to: { date: addDays(ref, 11), min: 20 * 60 + 1 } });
  await ok(null, 'GET', '/api/config');
  const pays = (await ok(jorge, 'GET', '/api/account/payments')).payments.filter((p) => [vis[0].id, vis[1].id].includes(p.visit?.id));
  assert.equal(pays.length, 2);
  assert.ok(pays.every((p) => p.status === 'cobrado'), JSON.stringify(pays.map((p) => p.status)));
  assert.equal(pays.reduce((a, p) => a + p.capturedCents, 0), vis[0].totalCents + vis[1].totalCents);
  Rw = (await ok(jorge, 'GET', `/api/relations/${encodeURIComponent(id)}`)).relation;
  assert.equal(Rw.period, null, 'no queda nada pendiente');
  // Pasa el tiempo: nada se vuelve a cobrar.
  await clock({ advanceMin: 60 * 24 });
  await ok(null, 'GET', '/api/config');
  const again = (await ok(jorge, 'GET', '/api/account/payments')).payments.filter((p) => [vis[0].id, vis[1].id].includes(p.visit?.id));
  assert.equal(again.length, 2, 'ningún cobro duplicado');
});

test('Pago semanal rechazado: no se cobra nada, se avisa a las dos personas y se cobra al cambiar la tarjeta', async () => {
  const { jorge, sara, r } = await firstVisit();
  const v1 = (await ok(jorge, 'GET', `/api/requests/${r.id}`)).request.visits[0];
  await doVisit(jorge, sara, v1.id);
  const id = (await ok(jorge, 'GET', '/api/relations/with/sara')).relation.id;
  const R0 = (await ok(jorge, 'GET', `/api/relations/${encodeURIComponent(id)}`)).relation;
  const bad = (await ok(jorge, 'POST', '/api/paymethods', { last4: '0002' })).method;
  const s = (await ok(jorge, 'POST', `/api/conversations/${R0.conversationId}/proposals`, { spec: { type: 'weekly', startDate: addDays(ref, 7), weeks: 1, interval: 1, days: [2], start: 9 * 60, dur: 180 }, tasks: ['habitual'], payPlan: 'semana', payMethodId: bad.id })).request;
  await ok(sara, 'POST', `/api/requests/${s.id}/accept`, {});
  // La tarjeta guardada para esta serie pasa a ser una que el banco rechaza.
  const vis = (await ok(jorge, 'GET', `/api/requests/${s.id}`)).request.visits;
  await doVisit(jorge, sara, vis[0].id);
  await clock({ to: { date: addDays(ref, 11), min: 20 * 60 + 1 } });
  await ok(null, 'GET', '/api/config');
  const R = (await ok(jorge, 'GET', `/api/relations/${encodeURIComponent(id)}`)).relation;
  const pays = (await ok(jorge, 'GET', '/api/account/payments')).payments.filter((p) => p.visit?.id === vis[0].id);
  assert.equal(R.period.failedCount, 1);
  assert.equal(pays[0].capturedCents, 0, 'no se ha cobrado nada');
  const good = (await ok(jorge, 'POST', '/api/paymethods', { last4: '4242' })).method;
  await ok(jorge, 'POST', `/api/payments/${pays[0].id}/retry`, { methodId: good.id });
  const after = (await ok(jorge, 'GET', '/api/account/payments')).payments.filter((p) => p.visit?.id === vis[0].id);
  assert.equal(after.length, 1);
  assert.equal(after[0].status, 'cobrado');
});

test('Semana pública: muestra lo libre y lo ocupado de cada día sin decir dónde trabaja', async () => {
  const w = await ok(null, 'GET', `/api/profiles/mercedes/week?from=${ref}`);
  assert.equal(w.days.length, 7);
  const mon = w.days[0];
  assert.deepEqual(mon.busy, [{ start: 8 * 60 + 30, end: 12 * 60 + 30 }], 'el lunes de 8:30 a 12:30 está ocupado (otra casa)');
  assert.ok(mon.free.some((x) => x.start === 15 * 60 && x.end === 20 * 60), 'la tarde del lunes está libre');
  assert.ok(!mon.free.some((x) => x.start < 12 * 60 + 30 && x.end > 8 * 60 + 30), 'nada libre se solapa con lo ocupado');
  assert.equal(w.days[5].windows.length, 0, 'el sábado no trabaja');
  const txt = JSON.stringify(w);
  assert.ok(!txt.includes('Pilar') && !txt.includes('pozuelo') && !txt.includes('ph_'), 'no revela casas, zonas ni identificadores');
  // Lo libre de la semana coincide con las horas reservables del día.
  const d = await ok(null, 'GET', `/api/profiles/mercedes/day?date=${ref}`);
  assert.ok(d.starts.every((s) => mon.free.some((f) => s.start >= f.start && s.maxEnd <= f.end)));
});
