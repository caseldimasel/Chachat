// Qué hacer cada día: el hogar organiza las tareas por día de la semana y prepara una visita concreta;
// quien limpia lo ve en la visita, lo marca y al terminar lo no marcado queda pendiente.
// No cambia el horario ni el precio. Proveedor de pagos simulado: nada es real.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays, weekday } from '../public/shared/time.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-tareas-'));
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

async function twoVisits() {
  const jorge = await login('u_jorge', 'client'), sara = await login('u_sara', 'pro');
  const home = (await ok(jorge, 'POST', '/api/homes', { alias: 'Casa', address: 'Calle de Prueba 1', zoneId: 'salamanca' })).home;
  const pm = (await ok(jorge, 'POST', '/api/paymethods', { last4: '4242' })).method;
  const ids = [];
  for (const d of [1, 3]) {
    const r = (await ok(jorge, 'POST', '/api/requests', { profileId: 'sara', spec: { type: 'once', date: addDays(ref, d), start: 9 * 60, dur: 180 }, tasks: ['habitual', 'plancha'], homeId: home.id, payMethodId: pm.id })).request;
    await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
    ids.push((await ok(jorge, 'GET', `/api/requests/${r.id}`)).request.visits[0].id);
  }
  const rel = (await ok(jorge, 'GET', '/api/relations/with/sara')).relation.id;
  return { jorge, sara, ids, rel: encodeURIComponent(rel) };
}

test('Sin plan, la visita muestra lo reservado (limpieza y plancha)', async () => {
  const { sara, ids } = await twoVisits();
  const v = await ok(sara, 'GET', `/api/visits/${ids[0]}`);
  assert.equal(v.plan.source, 'reserva');
  assert.ok(v.plan.tasks.includes('cocina') && v.plan.tasks.includes('plancha'));
});

test('Plan por día de la semana: cada visita usa el de su día o, si no, el de siempre', async () => {
  const { jorge, sara, ids, rel } = await twoVisits();
  const d1 = String(weekday(addDays(ref, 1)));
  const r = await ok(jorge, 'PUT', `/api/relations/${rel}/plan`, { version: 0, days: {
    0: { tasks: ['banos', 'suelos'], note: 'Productos bajo el fregadero' },
    [d1]: { tasks: ['plancha', 'cocina', 'comida'], first: 'cocina', skip: ['cristales', 'cocina'] },
  } });
  assert.equal(r.version, 1);
  assert.deepEqual(r.days[d1].tasks, ['cocina', 'plancha', 'comida'], '«Empieza por» va primero');
  assert.deepEqual(r.days[d1].skip, ['cristales'], 'no puede estar a la vez en hacer y no hace falta');
  const a = await ok(sara, 'GET', `/api/visits/${ids[0]}`);
  assert.equal(a.plan.source, 'dia'); assert.equal(a.plan.first, 'cocina');
  const b = await ok(sara, 'GET', `/api/visits/${ids[1]}`);
  assert.equal(b.plan.source, 'siempre'); assert.deepEqual(b.plan.tasks, ['banos', 'suelos']);
  // Precio y horario intactos
  assert.equal(a.visit.breakdown.total, (await ok(jorge, 'GET', `/api/visits/${ids[0]}`)).visit.breakdown.total);
  // Aviso por el chat y notificación a quien limpia
  const notes = await ok(sara, 'GET', '/api/notifications');
  assert.ok((notes.notifications || notes.items || []).some((n) => /ha actualizado lo que hay que hacer/.test(n.text)));
  // Versión antigua: no se pisa lo que otra persona acaba de guardar
  const stale = await call(jorge, 'PUT', `/api/relations/${rel}/plan`, { version: 0, days: {} });
  assert.equal(stale.status, 409);
});

test('Solo el hogar organiza; quien limpia lo lee', async () => {
  const { sara, rel } = await twoVisits();
  const r = await call(sara, 'PUT', `/api/relations/${rel}/plan`, { days: { 0: { tasks: ['cocina'] } } });
  assert.equal(r.status, 403);
  const p = await ok(sara, 'GET', `/api/relations/${rel}/plan`);
  assert.equal(p.role, 'pro');
  assert.ok(p.items.length >= 10);
});

test('Preparar una visita concreta solo cambia esa visita y se puede volver a lo de siempre', async () => {
  const { jorge, sara, ids, rel } = await twoVisits();
  await ok(jorge, 'PUT', `/api/relations/${rel}/plan`, { days: { 0: { tasks: ['banos'] } } });
  const r = await ok(jorge, 'PUT', `/api/visits/${ids[0]}/plan`, { tasks: ['nevera', 'cocina'], first: 'nevera', note: 'Hoy la nevera' });
  assert.equal(r.plan.source, 'visita');
  assert.equal((await ok(sara, 'GET', `/api/visits/${ids[0]}`)).plan.first, 'nevera');
  assert.deepEqual((await ok(sara, 'GET', `/api/visits/${ids[1]}`)).plan.tasks, ['banos'], 'la otra visita sigue igual');
  assert.equal((await call(sara, 'PUT', `/api/visits/${ids[0]}/plan`, { tasks: ['cocina'] })).status, 403);
  const back = await ok(jorge, 'PUT', `/api/visits/${ids[0]}/plan`, { reset: true });
  assert.equal(back.plan.source, 'siempre');
});

test('Durante la visita se marca lo hecho; al terminar, lo no marcado queda pendiente', async () => {
  const { jorge, sara, ids } = await twoVisits();
  await ok(jorge, 'PUT', `/api/visits/${ids[0]}/plan`, { tasks: ['cocina', 'banos', 'plancha'] });
  assert.equal((await call(sara, 'POST', `/api/visits/${ids[0]}/checks`, { item: 'cocina', done: true })).status, 409, 'antes de empezar no se marca');
  await clock({ visitId: ids[0], phase: 'start' });
  await ok(sara, 'POST', `/api/visits/${ids[0]}/event`, { type: 'empezar' });
  await ok(sara, 'POST', `/api/visits/${ids[0]}/checks`, { item: 'cocina', done: true });
  await ok(sara, 'POST', `/api/visits/${ids[0]}/checks`, { item: 'banos', done: true });
  assert.equal((await call(jorge, 'POST', `/api/visits/${ids[0]}/checks`, { item: 'plancha', done: true })).status, 403, 'el hogar no marca por ella');
  assert.equal((await call(jorge, 'PUT', `/api/visits/${ids[0]}/plan`, { tasks: ['cocina'] })).status, 409, 'una visita empezada ya no se cambia');
  const v = await ok(sara, 'GET', `/api/visits/${ids[0]}`);
  assert.deepEqual(Object.keys(v.visit.checks).sort(), ['banos', 'cocina']);
  await clock({ visitId: ids[0], phase: 'end' });
  await ok(sara, 'POST', `/api/visits/${ids[0]}/event`, { type: 'terminar', tasksDone: ['Cocina', 'Baños'], tasksPending: ['Plancha'] });
  const after = await ok(jorge, 'GET', `/api/visits/${ids[0]}`);
  assert.deepEqual(after.visit.tasksPending, ['Plancha']);
});
