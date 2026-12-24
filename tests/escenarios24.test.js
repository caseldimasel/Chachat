// Escenarios del encargo «después de encontrar a alguien» que no cubrían otras pruebas.
// La tabla completa de los 24 escenarios y qué prueba cubre cada uno está en SEGUIMIENTO-POSTRESERVA.md.
// Ejecuta: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays, weekday, localToMs, localParts } from '../public/shared/time.js';
import { expandSpec } from '../public/shared/schedule.js';
import { occurrences } from '../public/shared/agenda.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-e24-'));
let srv, base, ref;
async function call(token, method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const type = res.headers.get('content-type') || '';
  return { status: res.status, data: type.includes('json') ? await res.json() : null };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const login = async (userId, mode) => (await ok(null, 'POST', '/api/demo/login', { userId, mode })).token;
const H = (h) => h * 60;
before(async () => { srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true }); base = `http://localhost:${srv.port}`; });
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => { await ok(null, 'POST', '/api/demo/reset'); ref = (await ok(null, 'GET', '/api/config')).demo.refMonday; });
const book = (tok, spec, extra = {}) => call(tok, 'POST', '/api/requests', { profileId: 'ana', spec, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina', ...extra });

test('Escenario 4 · cuatro casas el mismo día y una solicitud que no deja llegar', async () => {
  const ana = await login('u_ana', 'pro');
  const fri = addDays(ref, 4);
  await ok(ana, 'PUT', '/api/pro/profile', { weekly: { 5: [[H(8), H(20)]] } });
  await ok(ana, 'POST', '/api/pro/homes', { name: 'Casa 1', zoneId: 'salamanca', schedule: { freq: 'weekly', startDate: fri, days: [5], start: H(8), dur: 120 } });
  await ok(ana, 'POST', '/api/pro/homes', { name: 'Casa 2', zoneId: 'retiro', schedule: { freq: 'weekly', startDate: fri, days: [5], start: H(11), dur: 120 } });
  await ok(ana, 'POST', '/api/pro/homes', { name: 'Casa 3', zoneId: 'salamanca', schedule: { freq: 'weekly', startDate: fri, days: [5], start: H(14), dur: 120 } });
  const marina = await login('u_marina', 'client');
  const okReq = await book(marina, { type: 'once', date: fri, start: H(18), dur: 60 });
  assert.equal(okReq.status, 200, JSON.stringify(okReq.data));
  await ok(ana, 'POST', `/api/requests/${okReq.data.request.id}/accept`, {});
  const day = (await ok(ana, 'GET', `/api/pro/agenda?from=${fri}&days=1`)).days[0];
  assert.equal(day.totals.visits, 4, 'cuatro casas ese día');
  assert.ok(day.items.slice(1).every((i) => i.before), 'cada casa muestra el trayecto desde la anterior');
  // Otra solicitud justo al terminar la Casa 3 (16:00) en Chamberí: no da tiempo a llegar desde Salamanca.
  const carmenHome = await ok(await login('u_jorge', 'client'), 'GET', '/api/homes');
  const jorge = await login('u_jorge', 'client');
  const h = carmenHome.homes.find((x) => x.zoneId === 'chamberi') || (await ok(jorge, 'POST', '/api/homes', { alias: 'Casa', address: 'Calle de Prueba 1', zoneId: 'chamberi' })).home;
  const pm = (await ok(jorge, 'POST', '/api/paymethods', { last4: '4242' })).method;
  const bad = await call(jorge, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: fri, start: H(16), dur: 60 }, tasks: ['habitual'], homeId: h.id, payMethodId: pm.id });
  assert.equal(bad.status, 409);
  assert.match(bad.data.error, /No le daría tiempo a llegar (desde otra visita|a su siguiente visita)/);
});

test('Escenario 5 · dos semanas de vacaciones con una visita confirmada: se avisa, no se cancela y no entran solicitudes nuevas', async () => {
  const ana = await login('u_ana', 'pro');
  const marina = await login('u_marina', 'client');
  const fri = addDays(ref, 4);
  const r = (await book(marina, { type: 'once', date: fri, start: H(17), dur: 60 })).data.request;
  await ok(ana, 'POST', `/api/requests/${r.id}/accept`, {});
  const exceptions = Array.from({ length: 14 }, (_, i) => ({ date: addDays(ref, i), windows: [] }));
  const res = await call(ana, 'PUT', '/api/pro/profile', { exceptions });
  assert.equal(res.status, 409);
  assert.equal(res.data.code, 'affected_visits');
  assert.equal(res.data.conflicts.length, 1);
  await ok(ana, 'PUT', '/api/pro/profile', { exceptions, keepAffected: true });
  const v = (await ok(marina, 'GET', `/api/requests/${r.id}`)).request.visits[0];
  assert.equal(v.status, 'confirmada', 'la visita sigue; Ana decide si la cambia o la cancela');
  const nuevo = await book(marina, { type: 'once', date: addDays(fri, 7), start: H(17), dur: 60 });
  assert.equal(nuevo.status, 409, 'durante las vacaciones no entran solicitudes nuevas');
  const mo = await ok(ana, 'GET', `/api/pro/agenda/month?month=${fri.slice(0, 7)}`);
  assert.ok(mo.days.some((d) => d.off), 'el mes muestra los días no disponibles');
});

test('Escenario 6 · tres casas externas: la agenda las refleja y no se crea ningún cobro', async () => {
  const ana = await login('u_ana', 'pro');
  const sop = await login('u_soporte', 'support');
  const fri = addDays(ref, 4);
  const before = await ok(ana, 'GET', '/api/pro/balance');
  const metricsBefore = await ok(sop, 'GET', `/api/admin/metrics?month=${fri.slice(0, 7)}`);
  for (const [i, z] of ['chamberi', 'salamanca', 'retiro'].entries()) await ok(ana, 'POST', '/api/pro/homes', { name: `Casa ${i + 1}`, zoneId: z, priceCents: 4000, schedule: { freq: 'weekly', startDate: fri, days: [5], start: H(8 + i * 3), dur: 120 } });
  const list = await ok(ana, 'GET', '/api/pro/homes');
  assert.equal(list.homes.length, 3);
  const day = (await ok(ana, 'GET', `/api/pro/agenda?from=${fri}&days=1`)).days[0];
  assert.deepEqual(day.items.map((i) => i.kind), ['externa', 'externa', 'externa']);
  assert.equal(day.totals.chachatCents, 0);
  assert.equal(day.totals.externalCents, 12000);
  assert.deepEqual(await ok(ana, 'GET', '/api/pro/balance'), before, 'ni saldo ni movimientos');
  const m = await ok(sop, 'GET', `/api/admin/metrics?month=${fri.slice(0, 7)}`);
  assert.equal(m.money.gmvCents, metricsBefore.money.gmvCents, 'ningún cobro');
});

test('Escenario 14 · un mes con cinco martes da cinco visitas', () => {
  // Marzo de 2027: martes 2, 9, 16, 23 y 30.
  const spec = { type: 'weekly', startDate: '2027-03-01', endDate: '2027-03-31', weeks: 5, days: [2], start: H(10), dur: 120 };
  const slots = expandSpec(spec).filter((s) => s.date.startsWith('2027-03'));
  assert.deepEqual(slots.map((s) => s.date), ['2027-03-02', '2027-03-09', '2027-03-16', '2027-03-23', '2027-03-30']);
  const ext = occurrences({ schedule: { freq: 'weekly', startDate: '2027-03-01', days: [2], start: H(10), dur: 120 } }, '2027-03-01', '2027-03-31');
  assert.equal(ext.length, 5);
});

test('Escenario 16 · dos personas cambian el horario a la vez: la segunda recibe un aviso, no sobrescribe', async () => {
  const ana = await login('u_ana', 'pro');
  const marina = await login('u_marina', 'client');
  const fri = addDays(ref, 4);
  await ok(ana, 'PUT', '/api/pro/profile', { weekly: { 5: [[H(9), H(20)]] } });
  const r = (await book(marina, { type: 'once', date: fri, start: H(17), dur: 60 })).data.request;
  await ok(ana, 'POST', `/api/requests/${r.id}/accept`, {});
  const v = (await ok(marina, 'GET', `/api/requests/${r.id}`)).request.visits[0];
  const [a, b] = await Promise.all([
    call(marina, 'POST', '/api/changes', { visitIds: [v.id], start: H(10) }),
    call(ana, 'POST', '/api/changes', { visitIds: [v.id], start: H(12) }),
  ]);
  assert.deepEqual([a.status, b.status].sort(), [200, 409]);
  const loser = a.status === 409 ? a : b;
  assert.match(loser.data.error, /Ya hay un cambio pendiente/);
  const again = (await ok(marina, 'GET', `/api/requests/${r.id}`)).request.visits[0];
  assert.equal(again.start, H(17), 'la cita original se mantiene hasta que la otra parte acepte');
});

test('Escenario 17 · la misma cuenta ofrece servicios y busca ayuda en su casa', async () => {
  const ana = await login('u_ana', 'client');
  const me = (await ok(ana, 'POST', '/api/me/mode', { mode: 'client' })).user;
  assert.equal(me.activeMode, 'client');
  const home = (await ok(ana, 'POST', '/api/homes', { alias: 'Mi casa', address: 'Calle de Ana 3, 2º', zoneId: 'salamanca' })).home;
  const pm = (await ok(ana, 'POST', '/api/paymethods', { last4: '4242' })).method;
  const wed = addDays(ref, 2);
  const r = await call(ana, 'POST', '/api/requests', { profileId: 'carmen', spec: { type: 'once', date: wed, start: H(10), dur: 120 }, tasks: ['habitual'], homeId: home.id, payMethodId: pm.id });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await call(ana, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: addDays(ref, 4), start: H(17), dur: 60 }, tasks: ['habitual'], homeId: home.id, payMethodId: pm.id })).status, 400, 'no puede reservarse a sí misma');
  const pro = (await ok(ana, 'POST', '/api/me/mode', { mode: 'pro' })).user;
  assert.equal(pro.activeMode, 'pro');
  const today = await ok(ana, 'GET', '/api/pro/today');
  assert.ok(today.plan, 'el modo profesional sigue funcionando con la misma cuenta');
  // Su propia casa nunca aparece en su agenda profesional.
  assert.ok(!JSON.stringify(await ok(ana, 'GET', `/api/pro/agenda?from=${wed}&days=1`)).includes('Calle de Ana'));
});

test('Escenario 23 · una visita semanal que cruza el cambio de hora mantiene su hora local', () => {
  // Domingo 28-03-2027: cambio al horario de verano en Madrid.
  const before = '2027-03-23', after_ = '2027-03-30';
  for (const d of [before, after_]) assert.equal(localParts(localToMs(d, H(10))).min, H(10), `${d} sigue a las 10:00`);
  assert.equal(localToMs(after_, H(10)) - localToMs(before, H(10)), 7 * 24 * 3600000 - 3600000, 'una semana menos una hora real');
  assert.equal(weekday(after_), 2);
});
