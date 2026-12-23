// Varias viviendas a fondo, recordatorios y continuidad de las visitas habituales.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays } from '../public/shared/time.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-recordatorios-'));
let srv, base, ref;
async function call(token, method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text(); let data = null; try { data = JSON.parse(text); } catch {}
  return { status: res.status, data, text, type: res.headers.get('content-type') };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const login = async (userId, mode) => (await ok(null, 'POST', '/api/demo/login', { userId, mode })).token;
const clock = (body) => ok(null, 'POST', '/api/demo/clock', body);
const H = (h) => h * 60;
before(async () => { srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true }); base = `http://localhost:${srv.port}`; });
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => { await ok(null, 'POST', '/api/demo/reset'); ref = (await ok(null, 'GET', '/api/config')).demo.refMonday; });

const REL = 'u_marina~ana';
const notes = async (t) => (await ok(t, 'GET', '/api/notifications')).notifications;
const second = async (marina, extra = {}) => (await ok(marina, 'POST', '/api/homes', { alias: 'Piso turístico', address: 'Calle Inventada 8, 1.º A', zoneId: 'chamberi', ...extra })).home;
async function series(homeId = 'home_marina', days = [5], start = H(17), over = {}) {
  const ana = await login('u_ana', 'pro'), marina = await login('u_marina', 'client');
  const r = (await ok(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'weekly', startDate: addDays(ref, 7), weeks: 4, days, start, dur: 60, ...over }, tasks: ['habitual'], homeId, payMethodId: 'pm_marina' })).request;
  await ok(ana, 'POST', `/api/requests/${r.id}/accept`, {});
  return { ana, marina, id: r.id, visits: (await ok(marina, 'GET', `/api/requests/${r.id}`)).request.visits };
}

test('Cada vivienda tiene sus tareas; lo que no dice sale de «Todas las casas»', async () => {
  const marina = await login('u_marina', 'client');
  const h2 = await second(marina);
  const a = await series(), b = await series(h2.id, [5], H(18.5));
  const day = (tasks, note) => ({ tasks, first: null, skip: [], note });
  const P = await ok(marina, 'GET', `/api/relations/${REL}/plan`);
  assert.equal(P.homes.length, 2);
  const [t1, t2] = Object.keys(P.items);
  await ok(marina, 'PUT', `/api/relations/${REL}/plan`, { days: { 0: day([t1], 'General') }, version: P.version });
  await ok(marina, 'PUT', `/api/relations/${REL}/plan`, { days: { 0: day([t2], 'Solo el piso') }, version: 0, homeId: h2.id });
  const note = async (id) => (await ok(marina, 'GET', `/api/visits/${id}`)).plan.note;
  assert.equal(await note(a.visits[0].id), 'General');
  assert.equal(await note(b.visits[0].id), 'Solo el piso');
  assert.equal((await call(marina, 'PUT', `/api/relations/${REL}/plan`, { days: {}, version: 0, homeId: 'home_ajena' })).status, 404);
  // Quien limpia distingue las casas por el barrio, sin ver el nombre ni la dirección que puso el hogar.
  const pro = await call(a.ana, 'GET', `/api/relations/${REL}/plan`);
  assert.equal(pro.data.homes.length, 2); assert.notEqual(pro.data.homes[0].name, pro.data.homes[1].name);
  assert.ok(!pro.text.includes('Piso turístico') && !pro.text.includes('Inventada'));
});

test('Una propuesta va a la casa elegida, y no a una ajena ni a una zona donde no trabaja', async () => {
  const { marina } = await series();
  const h2 = await second(marina);
  const conv = (await ok(marina, 'GET', `/api/relations/${REL}`)).relation.conversationId;
  const body = { spec: { type: 'weekly', startDate: addDays(ref, 7), weeks: 4, days: [5], start: H(18.5), dur: 60 }, tasks: ['habitual'] };
  const lejos = await second(marina, { alias: 'Local', zoneId: 'salamanca' });
  assert.equal((await call(marina, 'POST', `/api/conversations/${conv}/proposals`, { ...body, homeId: lejos.id })).status, 409, 'Ana no trabaja en esa zona');
  const id = (await ok(marina, 'POST', `/api/conversations/${conv}/proposals`, { ...body, homeId: h2.id })).request.id;
  const list = (await ok(marina, 'GET', '/api/bookings')).bookings;
  assert.equal(list.find((x) => x.id === id).homeId, h2.id);
  assert.equal((await call(marina, 'POST', `/api/conversations/${conv}/proposals`, { ...body, homeId: 'home_ajena' })).status, 404);
});

test('Si propone quien limpia, el hogar elige la casa al aceptar', async () => {
  const { ana, marina } = await series();
  const h2 = await second(marina), lejos = await second(marina, { alias: 'Local', zoneId: 'salamanca' });
  const conv = (await ok(marina, 'GET', `/api/relations/${REL}`)).relation.conversationId;
  const r = (await ok(ana, 'POST', `/api/conversations/${conv}/proposals`, { spec: { type: 'once', date: addDays(ref, 11), start: H(18.5), dur: 60 }, tasks: ['habitual'] })).request;
  const accept = (homeId) => call(marina, 'POST', `/api/requests/${r.id}/accept`, { homeId, payMethodId: 'pm_marina' });
  assert.equal((await accept('home_ajena')).status, 404);
  assert.equal((await accept(lejos.id)).status, 409);
  assert.equal((await accept(h2.id)).status, 200);
  const got = (await ok(marina, 'GET', `/api/requests/${r.id}`)).request;
  assert.equal(got.homeId, h2.id); assert.equal(got.status, 'aceptada');
});

test('Recordatorio de mañana: uno para cada parte, una sola vez, y se puede apagar', async () => {
  const { ana, marina, visits } = await series();
  await clock({ to: { date: addDays(visits[0].date, -1), min: H(18) } });
  const mine = async (t, re) => (await notes(t)).filter((n) => re.test(n.text));
  for (let i = 0; i < 3; i++) { await notes(marina); await notes(ana); }
  assert.equal((await mine(marina, /^Mañana viene Ana/)).length, 1);
  assert.equal((await mine(ana, /^Mañana (vas a casa de|tienes)/)).length, 1);
  await clock({ advanceMin: 60 });
  assert.equal((await mine(marina, /^Mañana viene Ana/)).length, 1);
  assert.equal((await mine(marina, /^Mañana viene Ana/))[0].cat, 'recordatorios');
});

test('Lo que espera respuesta se recuerda una vez y sigue esperando', async () => {
  const ana = await login('u_ana', 'pro'), marina = await login('u_marina', 'client');
  const r = (await ok(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: addDays(ref, 11), start: H(17), dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' })).request;
  const mine = async () => (await notes(ana)).filter((n) => /espera tu respuesta\. Tienes hasta/.test(n.text) && n.link.includes(r.id));
  assert.equal((await mine()).length, 0);
  const now = (await clock({ advanceMin: 1 })).now;
  await clock({ advanceMin: Math.ceil((r.expiresAt - now) / 60000) - 20 });
  assert.equal((await mine()).length, 1); assert.equal((await mine()).length, 1);
  assert.equal((await ok(marina, 'GET', `/api/requests/${r.id}`)).request.status, 'enviada', 'recordar no responde por nadie');
});

test('Las visitas habituales se acaban: se pregunta, se enseña lo que hay y tiene que aceptarlo', async () => {
  const { ana, marina, id, visits } = await series('home_marina', [5], H(17), { continuous: true });
  const R = async () => (await ok(marina, 'GET', `/api/relations/${REL}`)).relation.series.find((s) => s.requestId === id);
  const count = async () => (await ok(marina, 'GET', '/api/bookings')).bookings.length;
  assert.equal((await R()).renewable, false);
  assert.equal((await call(marina, 'POST', `/api/relations/${REL}/renew`, { requestId: id, preview: true })).status, 409);
  await clock({ to: { date: addDays(visits[3].date, -8), min: H(12) } });
  const before = await count();
  assert.equal((await notes(marina)).filter((n) => /terminan el/.test(n.text)).length, 1);
  assert.equal((await R()).renewable, true);
  assert.equal((await call(ana, 'POST', `/api/relations/${REL}/renew`, { requestId: id, preview: true })).status, 403);
  // Una de las cuatro semanas Ana no puede
  await ok(ana, 'POST', '/api/pro/absences', { from: addDays(visits[3].date, 14), until: addDays(visits[3].date, 14) });
  const P = (await ok(marina, 'POST', `/api/relations/${REL}/renew`, { requestId: id, preview: true })).preview;
  assert.deepEqual(P.dates.map((d) => d.date), [7, 21, 28].map((n) => addDays(visits[3].date, n)));
  assert.equal(P.busy.length, 1);
  assert.equal(await count(), before, 'mirar no crea nada, y el silencio tampoco');
  assert.equal((await call(marina, 'POST', `/api/relations/${REL}/renew`, { requestId: id, expectedTotal: P.totalCents + 1 })).status, 409);
  assert.equal(await count(), before, 'un importe distinto no deja nada a medias');
  const next = (await ok(marina, 'POST', `/api/relations/${REL}/renew`, { requestId: id, expectedTotal: P.totalCents })).request;
  assert.equal(next.status, 'enviada', 'falta que Ana acepte');
  assert.equal((await R()).renewable, false);
  assert.equal((await call(marina, 'POST', `/api/relations/${REL}/renew`, { requestId: id, expectedTotal: P.totalCents })).status, 409, 'no se envía dos veces');
  await ok(ana, 'POST', `/api/requests/${next.id}/accept`, {});
  assert.deepEqual((await ok(marina, 'GET', `/api/requests/${next.id}`)).request.visits.map((v) => v.date), P.dates.map((d) => d.date));
});
