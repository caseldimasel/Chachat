// «Lo que hemos acordado»: condiciones de ahora, otros acuerdos con aceptación expresa, historial y horas del mes.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays } from '../public/shared/time.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-acuerdo-'));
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

async function series() {
  const ana = await login('u_ana', 'pro'), marina = await login('u_marina', 'client');
  const r = (await ok(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'weekly', startDate: addDays(ref, 4), weeks: 4, days: [5], start: H(17), dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' })).request;
  await ok(ana, 'POST', `/api/requests/${r.id}/accept`, {});
  const visits = (await ok(marina, 'GET', `/api/requests/${r.id}`)).request.visits;
  return { ana, marina, id: r.id, rel: encodeURIComponent('u_marina~ana'), visits };
}

test('Las dos partes ven las mismas condiciones y el historial recoge pausas y cambios', async () => {
  const { ana, marina, id, rel, visits } = await series();
  const a = await ok(marina, 'GET', `/api/relations/${rel}/agreement`), b = await ok(ana, 'GET', `/api/relations/${rel}/agreement`);
  const s = a.series.find((x) => x.requestId === id);
  assert.deepEqual(s.lines, [{ weekday: 5, start: H(17), dur: 60 }]);
  assert.equal(s.left, 4);
  assert.deepEqual(b.series.find((x) => x.requestId === id).lines, s.lines);
  assert.equal(s.visitCents, visits[3].totalCents, 'el precio de las visitas que siguen, no el de la primera');
  assert.equal(b.series.find((x) => x.requestId === id).homeId, null, 'quien limpia no recibe el identificador de la vivienda');
  assert.ok(a.history.some((h) => h.title === 'Acordadas 4 visitas'));
  await ok(marina, 'POST', `/api/requests/${id}/pause`, { from: visits[1].date, until: visits[1].date, reason: 'Vacaciones' });
  const c = await ok(ana, 'GET', `/api/relations/${rel}/agreement`);
  assert.ok(c.history[0].title === 'En pausa 1 visita' && c.history[0].by === 'client' && /Vacaciones/.test(c.history[0].detail), JSON.stringify(c.history[0]));
  assert.equal(c.series.find((x) => x.requestId === id).paused, 1);
});

test('Un acuerdo solo vale si la otra parte dice que sí; el silencio no cuenta y nadie se acepta a sí mismo', async () => {
  const { ana, marina, rel } = await series();
  const p = `/api/relations/${rel}`;
  const t = (await ok(marina, 'POST', `${p}/terms`, { topic: 'vacaciones', text: 'En agosto no hay visitas' })).term;
  assert.equal(t.status, 'propuesto');
  let A = await ok(ana, 'GET', `${p}/agreement`);
  assert.equal(A.terms.length, 0, 'sin respuesta no hay acuerdo');
  assert.equal((await ok(ana, 'GET', p)).relation.termsToAnswer, 1);
  assert.equal((await ok(marina, 'GET', p)).relation.termsToAnswer, 0);
  assert.equal((await call(marina, 'POST', `${p}/terms/${t.id}/respond`, { accept: true })).status, 409);
  assert.equal((await call(ana, 'POST', `${p}/terms/${t.id}/respond`, {})).status, 400, 'hay que decir sí o no');
  const t0 = (await ok(null, 'GET', '/api/config')).demo.offsetMs;
  await clock({ advanceMin: 60 * 24 * 20 });
  assert.ok((await ok(null, 'GET', '/api/config')).demo.offsetMs - t0 >= 19 * 86400000, 'el reloj ha avanzado');
  A = await ok(ana, 'GET', `${p}/agreement`);
  assert.equal(A.terms.length, 0, 'veinte días de silencio tampoco lo acepta');
  await ok(ana, 'POST', `${p}/terms/${t.id}/respond`, { accept: true });
  // Cambiarlo: el de ahora sigue valiendo hasta que se acepte el nuevo
  const t2 = (await ok(ana, 'POST', `${p}/terms`, { replaces: t.id, text: 'En agosto, solo la última semana' })).term;
  assert.equal((await ok(marina, 'GET', `${p}/agreement`)).terms[0].text, 'En agosto no hay visitas');
  assert.equal((await call(marina, 'POST', `${p}/terms`, { replaces: t.id, remove: true })).status, 409, 'un cambio cada vez');
  await ok(marina, 'POST', `${p}/terms/${t2.id}/respond`, { accept: false });
  assert.equal((await ok(marina, 'GET', `${p}/agreement`)).terms[0].text, 'En agosto no hay visitas');
  const t3 = (await ok(ana, 'POST', `${p}/terms`, { replaces: t.id, remove: true })).term;
  await ok(marina, 'POST', `${p}/terms/${t3.id}/respond`, { accept: true });
  A = await ok(marina, 'GET', `${p}/agreement`);
  assert.equal(A.terms.length, 0);
  assert.ok(A.history.some((h) => /^Ya no se aplica/.test(h.title)) && A.history.some((h) => /^No aceptado/.test(h.title)));
});

test('No se guardan códigos ni claves, y un tercero no puede ver ni tocar los acuerdos', async () => {
  const { marina, rel } = await series();
  const p = `/api/relations/${rel}`;
  for (const text of ['El código del portal es 4821', 'La alarma: 1234 y luego verde']) assert.equal((await call(marina, 'POST', `${p}/terms`, { topic: 'llaves', text })).status, 400, text);
  await ok(marina, 'POST', `${p}/terms`, { topic: 'llaves', text: 'Las llaves se devuelven en mano al terminar' });
  const jorge = await login('u_jorge', 'client');
  assert.equal((await call(jorge, 'GET', `${p}/agreement`)).status, 403);
  assert.equal((await call(jorge, 'GET', `${p}/hours`)).status, 403);
  assert.equal((await call(null, 'GET', `${p}/hours?format=csv`)).status, 401);
});

test('Registro de horas: lo acordado y lo hecho, iguales para las dos partes, y cuadra con el resumen', async () => {
  const { ana, marina, rel, visits } = await series();
  const v = visits[0].id, month = visits[0].date.slice(0, 7);
  await clock({ visitId: v, phase: 'start' });
  await ok(ana, 'POST', `/api/visits/${v}/event`, { type: 'empezar' });
  await clock({ visitId: v, phase: 'end' });
  await ok(ana, 'POST', `/api/visits/${v}/event`, { type: 'terminar', tasksDone: [] });
  await ok(marina, 'POST', `/api/visits/${v}/confirm`, {});
  const h1 = await ok(marina, 'GET', `/api/relations/${rel}/hours?month=${month}`), h2 = await ok(ana, 'GET', `/api/relations/${rel}/hours?month=${month}`);
  const r1 = h1.rows.find((x) => x.id === v), r2 = h2.rows.find((x) => x.id === v);
  for (const k of ['agreedMin', 'doneMin', 'startedAt', 'finishedAt']) assert.equal(r1[k], r2[k], k);
  assert.equal(r1.doneMin, 60); assert.equal(r1.closedBy, 'client'); assert.ok(r1.finishedAt > r1.startedAt);
  assert.equal(h1.total.minutes, h1.rows.reduce((a, x) => a + x.doneMin, 0));
  const S = await ok(marina, 'GET', `/api/summary/month?role=client&month=${month}`);
  assert.equal(S.relations.find((x) => x.id === 'u_marina~ana').minutes, h1.total.minutes, 'la misma cifra que el resumen');
  const csv = await call(marina, 'GET', `/api/relations/${rel}/hours?month=${month}&format=csv`);
  assert.match(csv.type, /text\/csv/); assert.match(csv.text, /Tiempo hecho/); assert.match(csv.text, /ni un registro oficial/);
  const pdf = await call(ana, 'GET', `/api/summary/month?role=pro&month=${month}&format=pdf`);
  assert.match(pdf.type, /application\/pdf/); assert.ok(pdf.text.startsWith('%PDF'));
});

test('El resumen no cuenta lo pausado como gasto previsto y sí lo cobrado por cancelar tarde', async () => {
  const { marina, id, visits } = await series();
  const months = [...new Set(visits.map((v) => v.date.slice(0, 7)))];
  const sum = async () => { const t = { plannedCents: 0, paidCents: 0, paused: 0, cancelFeeCents: 0 }; for (const m of months) { const x = (await ok(marina, 'GET', `/api/summary/month?role=client&month=${m}`)).total; for (const k in t) t[k] += x[k]; } return t; };
  const a = await sum();
  await ok(marina, 'POST', `/api/requests/${id}/pause`, { from: visits[2].date, until: visits[2].date });
  const b = await sum();
  assert.equal(b.paused, a.paused + 1);
  assert.equal(b.plannedCents, a.plannedCents - visits[2].totalCents);
  await clock({ visitId: visits[0].id, phase: 'start' });
  const res = await call(marina, 'POST', `/api/requests/${id}/cancel-dates`, { visitIds: [visits[0].id] });
  assert.equal(res.status, 200, JSON.stringify(res.data));
  const c = await sum();
  assert.ok(res.data.preview.feeCents > 0, 'cancelar encima de la hora tiene coste');
  assert.equal(c.cancelFeeCents - b.cancelFeeCents, res.data.preview.feeCents);
});

test('Las casas de fuera que la profesional apunta como pagadas salen en su resumen, aparte', async () => {
  const ana = await login('u_ana', 'pro');
  const h = (await ok(ana, 'POST', '/api/pro/homes', { kind: 'casa', name: 'Casa de Luisa', zoneId: 'salamanca', priceCents: 3000, schedule: { freq: 'weekly', startDate: ref, days: [6], start: H(8), dur: 120 }, force: true })).home;
  const d = addDays(ref, 5), month = d.slice(0, 7);
  const before0 = (await ok(ana, 'GET', `/api/summary/month?role=pro&month=${month}`)).total.paidCents;
  await ok(ana, 'POST', `/api/pro/homes/${h.id}/payment`, { date: d, status: 'pagado' });
  const R = await ok(ana, 'GET', `/api/summary/month?role=pro&month=${month}`);
  assert.equal(R.outside.items.find((x) => x.id === h.id).paidCents, 3000);
  assert.equal(R.total.paidCents, before0, 'no se mezcla con el dinero de Chachat');
});
