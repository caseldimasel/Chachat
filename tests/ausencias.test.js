// Vacaciones y ausencias de las dos partes, y qué pasa con las visitas que se quedan sin hacer.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays } from '../public/shared/time.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-ausencias-'));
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

async function series({ start = H(17), profileId = 'ana', pro = 'u_ana', days = [5], homeId = 'home_marina', token = null } = {}) {
  const proT = await login(pro, 'pro'), marina = token || await login('u_marina', 'client');
  const r = (await ok(marina, 'POST', '/api/requests', { profileId, spec: { type: 'weekly', startDate: addDays(ref, 7), weeks: 4, days, start, dur: 60 }, tasks: ['habitual'], homeId, payMethodId: 'pm_marina' })).request;
  await ok(proT, 'POST', `/api/requests/${r.id}/accept`, {});
  return { pro: proT, marina, id: r.id, visits: (await ok(marina, 'GET', `/api/requests/${r.id}`)).request.visits };
}
const st = async (t, id) => (await ok(t, 'GET', `/api/requests/${id}`)).request.visits.map((v) => v.status);

test('Quien limpia no puede unos días: sin cobro, el hogar decide y nadie manda a otra persona', async () => {
  const { pro, marina, id, visits } = await series();
  const body = { from: visits[0].date, until: visits[1].date, note: 'Motivo muy privado' };
  const pv = (await ok(pro, 'POST', '/api/pro/absences', { ...body, preview: true })).preview;
  assert.equal(pv.visits.filter((v) => visits.some((x) => x.id === v.id)).length, 2);
  assert.deepEqual(await st(marina, id), Array(4).fill('confirmada'), 'mirar no cambia nada');
  assert.equal((await call(pro, 'POST', '/api/pro/absences', { ...body, expected: 99 })).status, 409, 'si han cambiado las visitas, hay que verlas');
  const requests = (await ok(marina, 'GET', '/api/bookings')).bookings.length;
  await ok(pro, 'POST', '/api/pro/absences', { ...body, expected: pv.visits.length });
  assert.deepEqual(await st(marina, id), ['cancelada', 'cancelada', 'confirmada', 'confirmada']);
  const R = await ok(marina, 'GET', `/api/requests/${id}`);
  assert.ok(R.payments.every((p) => p.capturedCents - p.refundedCents === 0), 'no se cobra nada');
  assert.equal((await ok(marina, 'GET', '/api/bookings')).bookings.length, requests, 'no se crea ninguna reserva sola');
  const mine = (await ok(marina, 'GET', '/api/client/uncovered')).visits;
  assert.deepEqual(mine.map((v) => v.id), [visits[0].id, visits[1].id]);
  const rel = await call(marina, 'GET', '/api/relations/u_marina~ana'), agr = await call(marina, 'GET', '/api/relations/u_marina~ana/agreement'), nt = await call(marina, 'GET', '/api/notifications'), ms = await call(marina, 'GET', `/api/conversations/${R.request.conversationId}`);
  for (const x of [rel, agr, nt, ms]) { assert.equal(x.status, 200); assert.ok(!x.text.includes('Motivo muy privado'), 'el motivo no sale de su agenda'); }
  assert.ok(nt.text.includes('¿Qué prefieres hacer?'));
  // Nadie puede reservarla esos días
  assert.equal((await call(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: visits[0].date, start: H(17), dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' })).status, 409);
  // Dejarla sin hacer resuelve solo esa
  await ok(marina, 'POST', `/api/visits/${visits[0].id}/cover`, { choice: 'sin' });
  assert.deepEqual((await ok(marina, 'GET', '/api/client/uncovered')).visits.map((v) => v.id), [visits[1].id]);
  assert.equal((await call(pro, 'POST', `/api/visits/${visits[1].id}/cover`, { choice: 'sin' })).status, 403, 'lo decide el hogar');
});

test('Otro día con la misma persona resuelve una sola visita, y volver antes abre la agenda sin recuperar visitas', async () => {
  const { pro, marina, id, visits } = await series();
  await ok(pro, 'POST', '/api/pro/absences', { from: visits[0].date, until: visits[1].date });
  await ok(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: addDays(visits[3].date, 7), start: H(17), dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' });
  assert.equal((await ok(marina, 'GET', '/api/client/uncovered')).visits.length, 1);
  assert.equal((await call(pro, 'POST', '/api/pro/absences', { from: visits[1].date, until: visits[1].date })).status, 409, 'no se apunta dos veces');
  const a = (await ok(pro, 'GET', '/api/pro/absences')).list[0];
  await ok(pro, 'POST', `/api/pro/absences/${a.id}/end`, {});
  assert.equal((await ok(pro, 'GET', '/api/pro/absences')).list.length, 0);
  assert.deepEqual(await st(marina, id), ['cancelada', 'cancelada', 'confirmada', 'confirmada']);
  assert.equal((await call(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: visits[1].date, start: H(17), dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' })).status, 200, 'ese día vuelve a poder reservarse');
});

test('Al volver antes se recupera el horario especial que tenía y sus casas de fuera', async () => {
  const ana = await login('u_ana', 'pro');
  const d = addDays(ref, 10);
  const prof = (await ok(ana, 'GET', '/api/pro/me')).profile;
  await ok(ana, 'PUT', '/api/pro/profile', { exceptions: [...prof.exceptions.filter((e) => e.date !== d), { date: d, windows: [[H(10), H(12)]], note: '' }], keepAffected: true });
  const h = (await ok(ana, 'POST', '/api/pro/homes', { kind: 'casa', name: 'Casa de Luisa', zoneId: 'salamanca', schedule: { freq: 'once', startDate: d, start: H(8), dur: 60 }, force: true })).home;
  const pv = (await ok(ana, 'POST', '/api/pro/absences', { from: d, until: d, preview: true })).preview;
  assert.ok(pv.outside.some((o) => o.homeId === h.id));
  const a = (await ok(ana, 'POST', '/api/pro/absences', { from: d, until: d })).absence;
  const day = async () => (await ok(ana, 'GET', `/api/pro/agenda?from=${d}&days=1`)).days[0];
  assert.deepEqual((await day()).windows, []); assert.ok(!(await day()).items.some((i) => i.id === h.id));
  await ok(ana, 'POST', `/api/pro/absences/${a.id}/end`, {});
  assert.deepEqual((await day()).windows, [[H(10), H(12)]]); assert.ok((await day()).items.some((i) => i.id === h.id));
});

test('El hogar no va a estar: se pausan sus visitas de esos días y las demás siguen', async () => {
  const { pro, marina, id, visits } = await series();
  const pv = (await ok(marina, 'POST', '/api/client/away', { from: visits[1].date, until: visits[2].date, preview: true })).preview;
  const mine = pv.pause.filter((x) => x.requestId === id);
  assert.equal(mine.length, 2);
  await ok(marina, 'POST', '/api/client/away', { from: visits[1].date, until: visits[2].date, reason: 'Vacaciones', expected: pv.pause.length });
  assert.deepEqual(await st(marina, id), ['confirmada', 'pausada', 'pausada', 'confirmada']);
  assert.ok((await call(pro, 'GET', '/api/notifications')).text.includes('ha pausado 2 visitas'));
  assert.equal((await ok(marina, 'GET', '/api/client/uncovered')).visits.length, 0, 'lo que pausa el hogar no es una visita sin hacer');
  assert.equal((await call(marina, 'POST', '/api/client/away', { from: visits[1].date, until: visits[2].date })).status, 400, 'no hay nada más que pausar');
});

test('Fechas mal puestas y cuentas ajenas', async () => {
  const { pro, marina } = await series();
  for (const b of [{}, { from: ref }, { from: '2020-01-01', until: '2020-01-02' }, { from: addDays(ref, 5), until: ref }, { from: ref, until: addDays(ref, 400) }, { from: '2027-99-99', until: '2027-99-99' }]) {
    if (b.from && !b.until) continue; // sin último día vale un solo día
    assert.equal((await call(pro, 'POST', '/api/pro/absences', b)).status, 400, JSON.stringify(b));
    assert.equal((await call(marina, 'POST', '/api/client/away', b)).status, 400, JSON.stringify(b));
  }
  const elena = await login('u_elena', 'pro');
  const a = (await ok(pro, 'POST', '/api/pro/absences', { from: addDays(ref, 30), until: addDays(ref, 31) })).absence;
  assert.equal((await call(elena, 'POST', `/api/pro/absences/${a.id}/end`, {})).status, 404);
  assert.equal((await call(marina, 'POST', '/api/client/away', { from: ref, until: ref, homeId: 'home_de_otra_persona' })).status, 404);
});
