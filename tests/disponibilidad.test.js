// Fase A: calendario público de disponibilidad (pruebas 131–145 del encargo).
// Usa la API con la que trabaja el calendario del perfil; el recorrido en el navegador está en scripts/calendario.mjs.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays, weekday } from '../public/shared/time.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-disp-'));
let srv, base, ref;
async function call(token, method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const login = async (userId, mode) => (await ok(null, 'POST', '/api/demo/login', { userId, mode })).token;
const av = (q) => ok(null, 'GET', `/api/profiles/sara/availability?${q}`);
before(async () => { srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true }); base = `http://localhost:${srv.port}`; });
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => { await ok(null, 'POST', '/api/demo/reset'); ref = (await ok(null, 'GET', '/api/config')).demo.refMonday; });

async function homeAndCard(token, zoneId) {
  const homes = (await ok(token, 'GET', '/api/homes')).homes;
  const home = homes.find((h) => h.zoneId === zoneId) || (await ok(token, 'POST', '/api/homes', { alias: 'Casa', address: 'Calle de Prueba 1', zoneId })).home;
  const pm = (await ok(token, 'POST', '/api/paymethods', { last4: '4242' })).method;
  return { home, pm };
}

test('131-132 · Calendario público: días que trabaja, fines de semana apagados y mes siguiente', async () => {
  const tue = addDays(ref, 8);
  const r = await av(`dur=180&from=${addDays(ref, 7)}&days=7`);
  assert.equal(r.state[tue], 'free');
  assert.deepEqual(r.days[tue], [480, 510, 540, 570, 600, 630, 660], 'de 8:00 a 11:00, cada media hora, hasta acabar a las 14:00');
  assert.equal(r.state[addDays(ref, 12)], 'off', 'el sábado no trabaja');
  assert.equal(r.state[addDays(ref, 13)], 'off', 'el domingo no trabaja');
  const nextMonth = (() => { const [y, m] = ref.split('-').map(Number); return m === 12 ? `${y + 1}-01-01` : `${y}-${String(m + 1).padStart(2, '0')}-01`; })();
  const r2 = await av(`dur=180&from=${nextMonth}&days=31`);
  assert.equal(r2.from, nextMonth);
  assert.ok(Object.values(r2.state).includes('free'), 'el mes siguiente también se puede consultar');
});

test('133-136 · Día completo, día parcial y huecos que no caben en tres horas seguidas', async () => {
  const sara = await login('u_sara', 'pro');
  const d1 = addDays(ref, 8), d2 = addDays(ref, 9);
  await ok(sara, 'POST', '/api/pro/blocks', { date: d1, start: 8 * 60, end: 14 * 60, note: 'médico' });
  await ok(sara, 'POST', '/api/pro/blocks', { date: d2, start: 11 * 60, end: 12 * 60 });
  const r = await av(`dur=180&from=${d1}&days=2`);
  assert.equal(r.state[d1], 'full', 'día completamente ocupado');
  assert.equal(r.state[d2], 'partial', 'día parcialmente disponible');
  // Trabaja de 8 a 14 con 11-12 ocupado: hay 5 h libres, pero solo cabe una franja de 3 h seguidas.
  assert.deepEqual(r.days[d2], [480], 'solo de 8:00 a 11:00; nunca 12:00 a 15:00 ni horas partidas');
  const r1 = await av(`dur=60&from=${d2}&days=1`);
  assert.ok(r1.days[d2].includes(12 * 60), 'con 1 h sí cabe a las 12:00');
  assert.ok(!r1.days[d2].includes(11 * 60));
});

test('137 y 144 · Reserva directa desde el perfil y ninguna doble reserva del mismo hueco', async () => {
  // Una solicitud pendiente no oculta la hora a otros hogares (aún puede rechazarse), pero el servidor
  // vuelve a comprobarlo todo al aceptar: nunca se confirman dos visitas en el mismo hueco.
  const jorge = await login('u_jorge', 'client');
  const marina = await login('u_marina', 'client');
  const sara = await login('u_sara', 'pro');
  const date = addDays(ref, 8);
  const spec = { type: 'once', date, start: 9 * 60, dur: 180 };
  const a = await homeAndCard(jorge, 'salamanca');
  const r1 = (await ok(jorge, 'POST', '/api/requests', { profileId: 'sara', spec, tasks: ['habitual'], homeId: a.home.id, payMethodId: a.pm.id })).request;
  const b = await homeAndCard(marina, 'retiro');
  const r2 = (await ok(marina, 'POST', '/api/requests', { profileId: 'sara', spec, tasks: ['habitual'], homeId: b.home.id, payMethodId: b.pm.id })).request;
  await ok(sara, 'POST', `/api/requests/${r1.id}/accept`, {});
  const after1 = await av(`dur=180&from=${date}&days=1`);
  assert.ok(!after1.days[date].includes(9 * 60), 'la hora aceptada deja de ofrecerse');
  assert.ok(!after1.days[date].includes(10 * 60), 'ni las que se solapan con ella');
  const dup = await call(sara, 'POST', `/api/requests/${r2.id}/accept`, {});
  assert.equal(dup.status, 409, 'la segunda solicitud del mismo hueco no se puede confirmar');
  const visits = (await ok(sara, 'GET', `/api/pro/agenda?from=${date}&to=${date}`));
  assert.ok(JSON.stringify(visits).split(`"date":"${date}"`).length >= 2);
});

test('138-140 · Martes y jueves durante 4 semanas: 7 de 8 y la fecha ocupada se resuelve sin perder las demás', async () => {
  const sara = await login('u_sara', 'pro');
  const busy = addDays(ref, 14 + 1); // martes de la tercera semana
  await ok(sara, 'POST', '/api/pro/blocks', { date: busy, start: 8 * 60, end: 14 * 60 });
  const spec = { type: 'weekly', startDate: addDays(ref, 1), weeks: 4, interval: 1, days: [2, 4], start: 9 * 60, dur: 180 };
  const m = await ok(null, 'POST', '/api/profiles/sara/match', { spec, tasks: ['habitual'], zoneId: 'retiro' });
  assert.equal(m.per.length, 8);
  assert.equal(m.per.filter((x) => x.ok).length, 7, 'Sara tiene disponibles 7 de las 8 visitas');
  assert.equal(m.per.find((x) => !x.ok).date, busy);
  const jorge = await login('u_jorge', 'client');
  const a = await homeAndCard(jorge, 'salamanca');
  const r = (await ok(jorge, 'POST', '/api/requests', { profileId: 'sara', spec: { ...spec, removed: [busy] }, tasks: ['habitual'], homeId: a.home.id, payMethodId: a.pm.id })).request;
  const full = await ok(jorge, 'GET', `/api/requests/${r.id}`);
  assert.equal(full.request.version.slots.length, 7, "se solicitan las 7 fechas posibles");
  assert.ok(!full.request.version.slots.some((s) => s.date === busy), "sin la fecha ocupada");
  // Cambiar solo esa visita a otra hora también es posible si ese día tiene hueco.
  await ok(sara, 'POST', '/api/pro/blocks', { date: addDays(ref, 17), start: 9 * 60, end: 10 * 60 });
  const m2 = await ok(null, 'POST', '/api/profiles/sara/match', { spec: { ...spec, startDate: addDays(ref, 15), weeks: 1, overrides: { [addDays(ref, 17)]: { start: 10 * 60, dur: 180 } } }, tasks: ['habitual'], zoneId: 'retiro' });
  assert.ok(m2.per.find((x) => x.date === addDays(ref, 17)).ok, 'el jueves a las 10:00 sí encaja');
});

test('141 · Primer hueco libre', async () => {
  const r = await av('dur=180');
  assert.ok(r.nextFree && r.nextFree.date >= r.today);
  assert.ok(r.days[r.nextFree.date]?.includes(r.nextFree.start) || weekday(r.nextFree.date) <= 5);
});

test('142-143 · La profesional marca un día libre y el hogar lo ve al momento; los festivos solo si los marca', async () => {
  const sara = await login('u_sara', 'pro');
  const date = addDays(ref, 10);
  assert.equal((await av(`dur=120&from=${date}&days=1`)).state[date], 'free');
  const me = (await ok(sara, 'GET', '/api/pro/me')).profile;
  await ok(sara, 'PUT', '/api/pro/profile', { exceptions: [...(me.exceptions || []), { date, windows: [] }] });
  assert.equal((await av(`dur=120&from=${date}&days=1`)).state[date], 'off');
  const cfg = await ok(null, 'GET', '/api/config');
  const hol = (cfg.holidays || []).find((h) => h > cfg.demo.today && weekday(h) <= 5);
  if (hol) {
    assert.notEqual((await av(`dur=120&from=${hol}&days=1`)).state[hol], 'off', 'por defecto trabaja los festivos');
    await ok(sara, 'PUT', '/api/pro/profile', { worksHolidays: false });
    assert.equal((await av(`dur=120&from=${hol}&days=1`)).state[hol], 'off', 'si marca que no trabaja festivos, el día se apaga');
  }
});

test('145 · El calendario público no revela datos de otras reservas', async () => {
  const jorge = await login('u_jorge', 'client');
  const date = addDays(ref, 8);
  const a = await homeAndCard(jorge, 'salamanca');
  await ok(jorge, 'POST', '/api/requests', { profileId: 'sara', spec: { type: 'once', date, start: 9 * 60, dur: 180 }, tasks: ['habitual'], homeId: a.home.id, payMethodId: a.pm.id });
  const sara = await login('u_sara', 'pro');
  await ok(sara, 'POST', '/api/pro/blocks', { date: addDays(ref, 9), start: 8 * 60, end: 14 * 60, note: 'Cita médica' });
  const pub = JSON.stringify(await av(`dur=120&from=${ref}&days=14`));
  for (const s of ['Jorge', 'u_jorge', 'Calle de Prueba', 'salamanca', 'Cita médica', 'req_', 'home_']) assert.ok(!pub.includes(s), `no aparece «${s}»`);
  const m = await ok(null, 'POST', '/api/profiles/sara/match', { spec: { type: 'once', date, start: 10 * 60, dur: 120 }, tasks: ['habitual'], zoneId: 'retiro' });
  const txt = JSON.stringify(m.per);
  assert.ok(!/9:00|09:00|12:00/.test(txt.replace(/"start":\d+/g, '')), `los motivos no dicen a qué hora es la otra visita: ${txt}`);
});

test('Portada · Las categorías traen solo a quien hace esa tarea, con su precio y su primer día libre real', async () => {
  const all = (await ok(null, 'GET', '/api/featured?limit=20')).profiles;
  assert.ok(all.length && all.every((p) => p.taskRateCents === null), 'sin categoría, el precio es el habitual');
  for (const task of ['habitual', 'plancha', 'especiales']) {
    const list = (await ok(null, 'GET', `/api/featured?limit=20&task=${task}`)).profiles;
    assert.ok(list.length);
    for (const p of list) {
      const s = (await ok(null, 'GET', `/api/profiles/${p.id}`)).profile.services.find((x) => x.taskId === task);
      assert.ok(s, `${p.id} no hace ${task}`);
      assert.equal(p.taskRateCents, s.rateCents);
      assert.equal(p.freeDate, (await ok(null, 'GET', `/api/profiles/${p.id}/availability?dur=${p.minDurationMin}`)).nextFree?.date ?? null);
    }
  }
  assert.equal((await ok(null, 'GET', '/api/featured?limit=20&task=inventada')).profiles.length, all.length, 'una tarea que no existe no filtra');
});
