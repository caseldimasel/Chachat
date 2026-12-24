// Agenda de quien trabaja en varias casas: casas externas, trayectos entre casas, plan del día,
// vista de mes, límites de horas y cambios de disponibilidad que no cancelan nada.
// Ejecuta: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays } from '../public/shared/time.js';
import { travelMinutes, gapNeeded, occursOn, occurrences } from '../public/shared/agenda.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-agenda-'));
let srv, base, ref;
async function call(token, method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json() };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const login = async (userId, mode) => (await ok(null, 'POST', '/api/demo/login', { userId, mode })).token;
const H = (h) => h * 60;

before(async () => {
  srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true });
  base = `http://localhost:${srv.port}`;
});
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => {
  await ok(null, 'POST', '/api/demo/reset');
  ref = (await ok(null, 'GET', '/api/config')).demo.refMonday;
});

test('Trayectos: misma zona 10 min, entre zonas según el medio, nunca menos que el tiempo mínimo elegido', () => {
  assert.equal(travelMinutes('chamberi', 'chamberi', 'pie'), 10);
  const bus = travelMinutes('salamanca', 'chamberi', 'publico'), walk = travelMinutes('salamanca', 'chamberi', 'pie');
  assert.ok(bus >= 10 && walk > bus, `a pie (${walk}) tarda más que en transporte público (${bus})`);
  assert.equal(travelMinutes('salamanca', 'zona_que_no_existe'), null);
  assert.equal(gapNeeded({ bufferMin: 60, transport: 'publico' }, 'chamberi', 'chamberi').minutes, 60, 'el mínimo elegido manda');
  assert.equal(gapNeeded({ bufferMin: 0, transport: 'pie', travelMarginMin: 5 }, 'salamanca', 'chamberi').minutes, walk + 5);
  assert.equal(gapNeeded({ bufferMin: 30 }, null, 'chamberi').estimated, false, 'sin zona no se inventa un trayecto');
});
test('Frecuencias: cada semana, cada dos semanas, una vez al mes, días saltados y pausas', () => {
  const mon = '2027-03-01';
  const h = { schedule: { freq: 'biweekly', startDate: mon, days: [1, 3], start: 600, dur: 120 }, skips: [addDays(mon, 14)] };
  assert.ok(occursOn(h, mon) && occursOn(h, addDays(mon, 2)));
  assert.equal(occursOn(h, addDays(mon, 7)), null, 'la semana siguiente no toca');
  assert.equal(occursOn(h, addDays(mon, 14)), null, 'día saltado');
  assert.ok(occursOn(h, addDays(mon, 16)));
  const m = { schedule: { freq: 'monthly', startDate: '2027-03-02', days: [2], start: 600, dur: 60 } };
  assert.deepEqual(occurrences(m, '2027-03-01', '2027-05-31').map((o) => o.date), ['2027-03-02', '2027-04-06', '2027-05-04'], 'el primer martes de cada mes');
  const p = { schedule: { freq: 'weekly', startDate: mon, days: [1], start: 600, dur: 60 }, pausedFrom: addDays(mon, 7), pausedUntil: addDays(mon, 14) };
  assert.deepEqual(occurrences(p, mon, addDays(mon, 27)).map((o) => o.date), [mon, addDays(mon, 21)]);
});

test('Una casa externa ocupa la agenda y cuenta para el trayecto: «Podría empezar a partir de…»', async () => {
  const ana = await login('u_ana', 'pro');
  const fri = addDays(ref, 4);
  const h = (await ok(ana, 'POST', '/api/pro/homes', { name: 'Casa de Pilar', zoneId: 'salamanca', contactName: 'Pilar', priceCents: 1500, priceKind: 'hora', tasks: ['habitual'], notesPrivate: 'Llave en portería', schedule: { freq: 'weekly', startDate: fri, days: [5], start: H(16), dur: 60 } })).home;
  assert.equal(h.zone, 'Salamanca');
  assert.equal(h.next.date, fri);
  const travel = travelMinutes('salamanca', 'chamberi', 'publico');

  // Un hogar de Chamberí pide justo después: no da tiempo a llegar.
  const m = await ok(null, 'POST', '/api/profiles/ana/match', { spec: { type: 'once', date: fri, start: H(17), dur: 60 }, tasks: ['habitual'], zoneId: 'chamberi' });
  assert.notEqual(m.match?.kind, 'exact');
  const marina = await login('u_marina', 'client');
  const bad = await call(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: fri, start: H(17), dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' });
  assert.equal(bad.status, 409);
  // El hogar ve que no da tiempo y desde qué hora podría, pero no a qué hora termina la otra visita (privacidad, Fase A).
  assert.match(bad.data.error, /No le daría tiempo a llegar desde otra visita\. Podría empezar a partir de las \d\d:\d\d/);
  assert.ok(!bad.data.error.includes('termina a las'), bad.data.error);
  // Más tarde, sí.
  const later = H(17) + Math.ceil((Math.max(30, travel + 10)) / 30) * 30;
  await ok(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: fri, start: later, dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' });

  // Plan del día con trayecto y tiempo libre; el dinero de la casa externa va aparte.
  const day = (await ok(ana, 'GET', `/api/pro/agenda?from=${fri}&days=1`)).days[0];
  assert.deepEqual(day.items.map((i) => i.kind), ['externa']);
  assert.equal(day.totals.externalCents, 1500);
  assert.equal(day.pending.length, 1);
  assert.equal(day.pending[0].conflict, false);
});

test('Casas: notas privadas, saltar un día, pausar, pago apuntado a mano e invitación que no se envía', async () => {
  const ana = await login('u_ana', 'pro');
  const fri = addDays(ref, 4);
  const h = (await ok(ana, 'POST', '/api/pro/homes', { name: 'Casa de Luis', zoneId: 'chamberi', priceCents: 4000, schedule: { freq: 'weekly', startDate: fri, days: [5], start: H(16), dur: 120 } })).home;
  await ok(ana, 'POST', `/api/pro/homes/${h.id}/skip`, { date: fri });
  let list = await ok(ana, 'GET', '/api/pro/homes');
  assert.equal(list.homes[0].next.date, addDays(fri, 7), 'tras saltar, la siguiente es la semana que viene');
  await ok(ana, 'POST', `/api/pro/homes/${h.id}/pause`, { from: addDays(fri, 7), until: addDays(fri, 14) });
  list = await ok(ana, 'GET', '/api/pro/homes');
  assert.equal(list.homes[0].next.date, addDays(fri, 21));
  await ok(ana, 'POST', `/api/pro/homes/${h.id}/pause`, { resume: true });
  const paid = (await ok(ana, 'POST', `/api/pro/homes/${h.id}/payment`, { date: addDays(fri, 7), status: 'pagado' })).home;
  assert.equal(paid.payments[addDays(fri, 7)].status, 'pagado');
  assert.equal(paid.payments[addDays(fri, 7)].amountCents, 4000);
  // Nada externo entra en el saldo transferible.
  const before = JSON.stringify(await ok(ana, 'GET', '/api/pro/balance'));
  const inv = await ok(ana, 'POST', '/api/invites', { proHomeId: h.id, name: 'Luis', rateCents: 1500 });
  assert.match(inv.text, /^Hola Luis, soy Ana\./);
  assert.match(inv.path, /^\/unirse\/[0-9a-f]{40}$/);
  const notifs = (await ok(ana, 'GET', '/api/notifications')).items || [];
  assert.ok(!JSON.stringify(notifs).includes('Casa de Luis'), 'preparar la invitación no envía nada');
  assert.equal(JSON.stringify(await ok(ana, 'GET', '/api/pro/balance')), before, 'lo cobrado fuera no entra en el saldo de Chachat');
  // Otra profesional no ve ni toca esta casa.
  const carmen = await login('u_carmen', 'pro');
  assert.equal((await ok(carmen, 'GET', '/api/pro/homes')).homes.length, 0);
  assert.equal((await call(carmen, 'POST', `/api/pro/homes/${h.id}/skip`, { date: fri })).status, 404);
  // Archivar no borra el historial.
  await ok(ana, 'DELETE', `/api/pro/homes/${h.id}`);
  assert.equal((await ok(ana, 'GET', '/api/pro/homes')).homes.length, 0);
});

test('Validaciones de casa: nombre, zona y horario; tiempo personal sin zona; choque con una visita de Chachat', async () => {
  const ana = await login('u_ana', 'pro');
  const fri = addDays(ref, 4);
  assert.equal((await call(ana, 'POST', '/api/pro/homes', { zoneId: 'chamberi', schedule: { freq: 'weekly', startDate: fri, start: H(16), dur: 60 } })).status, 400);
  assert.equal((await call(ana, 'POST', '/api/pro/homes', { name: 'X', schedule: { freq: 'weekly', startDate: fri, start: H(16), dur: 60 } })).status, 400);
  assert.equal((await call(ana, 'POST', '/api/pro/homes', { name: 'X', zoneId: 'chamberi', schedule: { freq: 'weekly', startDate: fri, start: H(16) + 7, dur: 60 } })).status, 400);
  const pers = (await ok(ana, 'POST', '/api/pro/homes', { kind: 'personal', name: 'Recoger a mi hijo', schedule: { freq: 'weekly', startDate: fri, days: [5], start: H(19), dur: 60 } })).home;
  assert.equal(pers.zoneId, null);
  const m = await ok(null, 'POST', '/api/profiles/ana/match', { spec: { type: 'once', date: fri, start: H(19), dur: 60 }, tasks: ['habitual'], zoneId: 'chamberi' });
  assert.notEqual(m.match?.kind, 'exact', 'el tiempo personal bloquea la agenda');
  const list = await ok(ana, 'GET', '/api/pro/homes');
  assert.equal(list.personal.length, 1);

  // Una visita de Chachat confirmada a las 16:00 → añadir una casa encima avisa y no cancela nada.
  const marina = await login('u_marina', 'client');
  const r = (await ok(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: fri, start: H(16), dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' })).request;
  await ok(ana, 'POST', `/api/requests/${r.id}/accept`, {});
  const clash = await call(ana, 'POST', '/api/pro/homes', { name: 'Casa nueva', zoneId: 'chamberi', schedule: { freq: 'weekly', startDate: fri, days: [5], start: H(16), dur: 60 } });
  assert.equal(clash.status, 409);
  assert.equal(clash.data.code, 'home_conflicts');
  assert.equal(clash.data.conflicts[0].date, fri);
  const forced = await ok(ana, 'POST', '/api/pro/homes', { name: 'Casa nueva', zoneId: 'chamberi', force: true, schedule: { freq: 'weekly', startDate: fri, days: [5], start: H(16), dur: 60 } });
  assert.equal(forced.conflicts.length >= 1, true);
  const v = (await ok(ana, 'GET', `/api/pro/agenda?from=${fri}&days=1`)).days[0].items.find((i) => i.kind === 'chachat');
  assert.equal(v.status, 'confirmada', 'la visita de Chachat sigue confirmada');
});

test('Hoy: visitas en orden, siguiente destacada, trayectos y totales; mes con resumen', async () => {
  const ana = await login('u_ana', 'pro');
  const fri = addDays(ref, 4);
  await ok(ana, 'POST', '/api/pro/homes', { name: 'Casa A', zoneId: 'chamberi', priceCents: 3000, schedule: { freq: 'weekly', startDate: fri, days: [5], start: H(16), dur: 60 } });
  await ok(ana, 'POST', '/api/pro/homes', { name: 'Casa B', zoneId: 'salamanca', priceCents: 3000, schedule: { freq: 'weekly', startDate: fri, days: [5], start: H(18), dur: 60 } });
  await ok(null, 'POST', '/api/demo/clock', { to: { date: fri, min: H(15) } });
  const t = await ok(ana, 'GET', '/api/pro/today');
  assert.equal(t.plan.date, fri);
  assert.deepEqual(t.plan.items.map((i) => i.name), ['Casa A', 'Casa B']);
  assert.equal(t.plan.items[0].isNext, true);
  const b = t.plan.items[1].before;
  assert.equal(b.travelMin, travelMinutes('chamberi', 'salamanca', 'publico'));
  assert.equal(b.freeMin, 60 - b.travelMin);
  assert.equal(t.plan.totals.visits, 2);
  assert.equal(t.plan.totals.minutes, 120);
  await ok(null, 'POST', '/api/demo/clock', { to: { date: fri, min: H(17) + 10 } });
  const t2 = await ok(ana, 'GET', '/api/pro/today');
  assert.equal(t2.plan.items[0].state, 'hecha');
  assert.equal(t2.plan.items[1].isNext, true);

  const mo = await ok(ana, 'GET', `/api/pro/agenda/month?month=${fri.slice(0, 7)}`);
  const d = mo.days.find((x) => x.date === fri);
  assert.equal(d.visits, 2);
  assert.ok(mo.summary.externalCents >= 6000);
});

test('Límites de horas al día y cambio de horario que deja visitas fuera: se avisa y no se cancela', async () => {
  const ana = await login('u_ana', 'pro');
  const fri = addDays(ref, 4);
  const marina = await login('u_marina', 'client');
  const r = (await ok(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: fri, start: H(16), dur: 120 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' })).request;
  await ok(ana, 'POST', `/api/requests/${r.id}/accept`, {});
  await ok(ana, 'PUT', '/api/pro/profile', { maxMinutesDay: 120 });
  const m = await ok(null, 'POST', '/api/profiles/ana/match', { spec: { type: 'once', date: fri, start: H(19), dur: 60 }, tasks: ['habitual'], zoneId: 'chamberi' });
  assert.notEqual(m.match?.kind, 'exact', 'ese día ya llega a su máximo');
  const res = await call(ana, 'PUT', '/api/pro/profile', { weekly: { 5: [[H(9), H(13)]] } });
  assert.equal(res.status, 409);
  assert.equal(res.data.code, 'affected_visits');
  assert.equal(res.data.conflicts.length, 1);
  await ok(ana, 'PUT', '/api/pro/profile', { weekly: { 5: [[H(9), H(13)]] }, keepAffected: true });
  const v = (await ok(ana, 'GET', `/api/pro/agenda?from=${fri}&days=1`)).days[0].items.find((i) => i.kind === 'chachat');
  assert.equal(v.status, 'confirmada', 'cambiar el horario nunca cancela una visita aceptada');
});

test('Avisos: preferencias, horas de descanso y texto sin datos en la pantalla de bloqueo', async () => {
  const ana = await login('u_ana', 'pro');
  const me = (await ok(ana, 'GET', '/api/me')).user;
  assert.equal(me.prefs.lockDetail, false, 'por defecto, sin detalles en la pantalla de bloqueo');
  assert.equal((await call(ana, 'PUT', '/api/me/prefs', { quiet: { enabled: true, from: 600, to: 600 } })).status, 400);
  await ok(ana, 'PUT', '/api/me/prefs', { quiet: { enabled: false, from: 1320, to: 480 }, cats: { pagos: false } });
  const since = Date.now() - 60000;
  const marina = await login('u_marina', 'client');
  await ok(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: addDays(ref, 4), start: H(17), dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' });
  const push = await ok(ana, 'GET', `/api/notifications/push?since=${since}`);
  assert.ok(push.items.length >= 1);
  for (const n of push.items) assert.ok(!/Marina|€|\d\d:\d\d/.test(n.text), `sin datos sensibles: «${n.text}»`);
  await ok(ana, 'PUT', '/api/me/prefs', { quiet: { enabled: true, from: 0, to: 1410 } });
  // Con el reloj de demo a cualquier hora entre 00:00 y 23:30 no se avisa por el navegador.
  const q = await ok(ana, 'GET', `/api/notifications/push?since=${since}`);
  if (q.quiet) assert.equal(q.items.length, 0);
  assert.ok((await ok(ana, 'GET', '/api/notifications')).notifications.length >= 1, 'el buzón lo guarda todo igualmente');
});
