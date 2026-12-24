// Pausar y reanudar una serie: sin coste, sin perder la serie ni el precio, y sin pisar la agenda.
// Ejecuta: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays } from '../public/shared/time.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-pausa-'));
let srv, base, ref;
async function call(token, method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const login = async (userId, mode) => (await ok(null, 'POST', '/api/demo/login', { userId, mode })).token;
const H = (h) => h * 60;
before(async () => { srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true }); base = `http://localhost:${srv.port}`; });
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => { await ok(null, 'POST', '/api/demo/reset'); ref = (await ok(null, 'GET', '/api/config')).demo.refMonday; });

async function series() {
  const ana = await login('u_ana', 'pro');
  const marina = await login('u_marina', 'client');
  const fri = addDays(ref, 4);
  const r = (await ok(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'weekly', startDate: fri, weeks: 4, days: [5], start: H(17), dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' })).request;
  await ok(ana, 'POST', `/api/requests/${r.id}/accept`, {});
  return { ana, marina, fri, id: r.id };
}
const visits = async (tok, id) => (await ok(tok, 'GET', `/api/requests/${id}`)).request.visits;

test('Pausar una serie: sin coste, se libera la retención y el hueco, y las demás fechas siguen', async () => {
  const { ana, marina, fri, id } = await series();
  const before = await visits(marina, id);
  assert.equal(before.length, 4);
  const balBefore = await ok(ana, 'GET', '/api/pro/balance');
  const pv = (await ok(marina, 'POST', `/api/requests/${id}/pause`, { from: fri, until: addDays(fri, 7), preview: true })).preview;
  assert.equal(pv.pause.length, 2, 'dos fechas dentro del periodo');
  assert.equal(pv.keep.length, 0);
  const res = await ok(marina, 'POST', `/api/requests/${id}/pause`, { from: fri, until: addDays(fri, 7), reason: 'Vacaciones' });
  assert.equal(res.paused.length, 2);
  const after = await visits(marina, id);
  assert.deepEqual(after.map((v) => v.status), ['pausada', 'pausada', 'confirmada', 'confirmada']);
  assert.deepEqual(after.map((v) => v.totalCents), before.map((v) => v.totalCents), 'el precio de cada fecha no cambia');
  const detail = await ok(marina, 'GET', `/api/requests/${id}`);
  const p0 = detail.payments.find((p) => p.visitId === before[0].id);
  if (p0) assert.equal(p0.status, 'anulado', 'la retención de la primera visita se anula');
  assert.ok(!detail.payments.some((p) => p.capturedCents > 0), 'no se cobra nada');
  const balAfter = await ok(ana, 'GET', '/api/pro/balance');
  assert.deepEqual(balAfter.balances, balBefore.balances, 'el dinero real de la profesional no cambia');
  assert.equal(balAfter.totals.previsto, balBefore.totals.previsto - 2 * balBefore.rows[0].amount, 'lo previsto deja de contar las fechas pausadas');
  const day = (await ok(ana, 'GET', `/api/pro/agenda?from=${fri}&days=1`)).days[0];
  assert.equal(day.totals.visits, 0, 'el hueco queda libre en la agenda');
  const notifs = (await ok(ana, 'GET', '/api/notifications')).items || (await ok(ana, 'GET', '/api/notifications')).notifications;
  assert.ok(notifs.some((n) => /ha pausado 2 visitas/.test(n.text)), 'se avisa a la profesional');
  const list = (await ok(marina, 'GET', '/api/bookings')).bookings.find((b) => b.id === id);
  assert.equal(list.tab, 'proximas'); assert.equal(list.pausedAhead, 2);
});

test('Una fecha que ya tendría coste no se pausa: sigue en pie y se explica', async () => {
  const { marina, fri, id } = await series();
  await ok(null, 'POST', '/api/demo/clock', { to: { date: addDays(fri, -1), min: H(20) } });
  const pv = (await ok(marina, 'POST', `/api/requests/${id}/pause`, { from: fri, preview: true })).preview;
  assert.equal(pv.keep.length, 1, 'la del día siguiente se queda');
  assert.match(pv.keep[0].reason, /tendría coste/);
  assert.equal(pv.pause.length, 3);
  await ok(marina, 'POST', `/api/requests/${id}/pause`, { from: fri });
  assert.deepEqual((await visits(marina, id)).map((v) => v.status), ['confirmada', 'pausada', 'pausada', 'pausada']);
});

test('Reanudar: vuelven las fechas libres y las ocupadas siguen en pausa, sin cancelarse solas', async () => {
  const { ana, marina, fri, id } = await series();
  await ok(ana, 'POST', `/api/requests/${id}/pause`, { from: fri });
  assert.ok((await visits(marina, id)).every((v) => v.status === 'pausada'), 'la profesional también puede pausar');
  // Mientras tanto, la profesional apunta una casa externa el tercer viernes a la misma hora.
  await ok(ana, 'POST', '/api/pro/homes', { name: 'Casa fuera', zoneId: 'chamberi', schedule: { freq: 'once', startDate: addDays(fri, 14), start: H(17), dur: 60 } });
  const pv = (await ok(marina, 'POST', `/api/requests/${id}/resume`, { preview: true })).preview;
  assert.equal(pv.resume.length, 3);
  assert.equal(pv.conflicts.length, 1);
  assert.equal(pv.conflicts[0].date, addDays(fri, 14));
  const res = await ok(marina, 'POST', `/api/requests/${id}/resume`, {});
  assert.equal(res.resumed.length, 3);
  assert.deepEqual((await visits(marina, id)).map((v) => v.status), ['confirmada', 'confirmada', 'pausada', 'confirmada']);
  const day = (await ok(ana, 'GET', `/api/pro/agenda?from=${fri}&days=1`)).days[0];
  assert.equal(day.totals.visits, 1, 'vuelve a ocupar la agenda');
});

test('Solo las series confirmadas se pausan, y solo quien forma parte de ellas', async () => {
  const { id, fri } = await series();
  const jorge = await login('u_jorge', 'client');
  assert.equal((await call(jorge, 'POST', `/api/requests/${id}/pause`, { from: fri })).status, 403);
  const marina = await login('u_marina', 'client');
  const once = (await ok(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: addDays(fri, 28), start: H(17), dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' })).request;
  assert.equal((await call(marina, 'POST', `/api/requests/${once.id}/pause`, { from: fri })).status, 400);
  assert.equal((await call(marina, 'POST', `/api/requests/${id}/pause`, { from: addDays(fri, 7), until: fri })).status, 400);
});
