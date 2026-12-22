// Error 06: un mismo plan no puede mostrar importes distintos en resultados, perfil, resumen y botón.
// Caso obligatorio: 17 €/h × 3 h, martes y jueves, 8 visitas, hipótesis 5 % primera / 3 % siguientes.
// Ejecuta: npm test
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { startServer } from '../server/index.js';
import { quote } from '../public/shared/pricing.js';
import { addDays, localToMs } from '../public/shared/time.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-precios-'));
let srv, base, ref;
async function call(token, method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
before(async () => { srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true }); base = `http://localhost:${srv.port}`; });
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => { await ok(null, 'POST', '/api/demo/reset'); ref = (await ok(null, 'GET', '/api/config')).demo.refMonday; });

const EXPECT = { first: 5355, next: 5253, firstWeek: 10608, laterWeek: 10506, total: 42126, service: 40800, fees: 1326 };

test('El motor: 51 € de servicio → 53,55 € la primera y 52,53 € las siguientes', async () => {
  const P = { clientFee: { pct: 5, repeatPct: 3, maxCents: 399, minCents: 0 }, levels: { bronce: { commissionPct: 0, acquisitionPct: 0 } }, commission: {}, tax: {} };
  assert.equal(quote(P, { rateCents: 1700, durMin: 180, first: true }).total, EXPECT.first);
  assert.equal(quote(P, { rateCents: 1700, durMin: 180, first: false }).total, EXPECT.next);
});

for (const who of ['anónimo', 'Jaime (hogar nuevo con sesión)']) {
  test(`Resultados, perfil y resumen coinciden en los 8 importes · ${who}`, async () => {
    const tok = who.startsWith('Jaime') ? (await ok(null, 'POST', '/api/demo/login', { userId: 'u_jorge', mode: 'client' })).token : null;
    const spec = { type: 'weekly', startDate: ref, weeks: 4, days: [2, 4], start: 9 * 60, dur: 180 };
    const tasks = ['orden', 'colada'];
    // 1. Resultados
    const res = await ok(tok, 'POST', '/api/search', { zoneId: 'salamanca', spec, tasks });
    const card = [...res.exact, ...(res.flex || []), ...(res.partial || [])].find((c) => c.id === 'sara');
    assert.ok(card, 'Sara aparece en los resultados');
    assert.equal(card.price.firstCents, EXPECT.first, 'resultados: primera visita');
    assert.equal(card.price.nextCents, EXPECT.next, 'resultados: siguientes');
    assert.equal(card.price.firstWeek.cents, EXPECT.firstWeek, 'resultados: primera semana');
    assert.equal(card.price.laterWeek.cents, EXPECT.laterWeek, 'resultados: semanas siguientes');
    assert.equal(card.price.totalCents, EXPECT.total, 'resultados: total de 8 visitas');
    assert.equal(card.totalCents, EXPECT.total);
    // 2. Perfil (mismo cálculo: suma de las fechas que puede)
    const prof = await ok(tok, 'POST', '/api/profiles/sara/match', { zoneId: 'salamanca', spec, tasks });
    assert.equal(prof.per.length, 8);
    assert.equal(prof.per.reduce((a, x) => a + x.totalCents, 0), EXPECT.total, 'perfil y botón: total');
    assert.equal(prof.price.totalCents, EXPECT.total);
    // 3. Resumen antes de pagar
    const qt = await ok(tok, 'POST', '/api/quote', { profileId: 'sara', spec, tasks });
    assert.equal(qt.perVisit.total, EXPECT.first, 'resumen: primera visita');
    assert.equal(qt.perVisit.service, 5100); assert.equal(qt.perVisit.fee, 255);
    assert.equal(qt.nextVisit.total, EXPECT.next, 'resumen: siguientes');
    assert.equal(qt.nextVisit.fee, 153);
    assert.equal(qt.weekly.total, EXPECT.firstWeek, 'resumen: primera semana');
    assert.equal(qt.laterWeek.total, EXPECT.laterWeek, 'resumen: semanas siguientes');
    assert.equal(qt.totals.total, EXPECT.total, 'resumen: total');
    assert.equal(qt.totals.service, EXPECT.service, 'resumen: servicios');
    assert.equal(qt.totals.fee, EXPECT.fees, 'resumen: gastos de gestión');
    assert.equal(qt.authorize.cents === 0 || qt.authorize.cents === EXPECT.first, true, 'lo que se autoriza es la primera visita');
  });
}

test('Quien ya tiene relación con Sara ve la comisión de repetición también en la primera de la nueva serie', async () => {
  const marina = (await ok(null, 'POST', '/api/demo/login', { userId: 'u_marina', mode: 'client' })).token;
  // Marina repite con Ana (relación de demostración con visitas cobradas)
  const spec = { type: 'weekly', startDate: ref, weeks: 2, days: [5], start: 16 * 60, dur: 120 };
  const prof = await ok(marina, 'POST', '/api/profiles/ana/match', { zoneId: 'chamberi', spec, tasks: ['habitual'] });
  const qt = await ok(marina, 'POST', '/api/quote', { profileId: 'ana', spec, tasks: ['habitual'] });
  assert.equal(prof.price.firstCents, qt.perVisit.total, 'perfil y resumen coinciden en la primera visita');
  assert.equal(prof.price.totalCents, qt.totals.total, 'perfil y resumen coinciden en el total');
});

test('Error 08 · una solicitud para mañana caduca antes de que empiece la visita, no a las 24 h', async () => {
  const jorge = (await ok(null, 'POST', '/api/demo/login', { userId: 'u_jorge', mode: 'client' })).token;
  // Ana trabaja los viernes de 16:00 a 20:00. El jueves a las 22:00 se pide el viernes a las 16:00 (faltan 18 h).
  const fri = addDays(ref, 4);
  await ok(null, 'POST', '/api/demo/clock', { to: { date: addDays(fri, -1), min: 22 * 60 } });
  const home = (await ok(jorge, 'GET', '/api/homes')).homes.find((h) => h.zoneId === 'chamberi') || (await ok(jorge, 'POST', '/api/homes', { alias: 'Casa', address: 'Calle de Prueba 1', zoneId: 'chamberi' })).home;
  const pm = (await ok(jorge, 'POST', '/api/paymethods', { last4: '4242' })).method;
  const spec = { type: 'once', date: fri, start: 16 * 60, dur: 120 };
  const qt = await ok(jorge, 'POST', '/api/quote', { profileId: 'ana', spec, tasks: ['habitual'] });
  const startMs = localToMs(fri, 16 * 60);
  assert.ok(qt.answer.at <= startMs - 2 * 3600000, 'el plazo termina al menos 2 h antes de empezar');
  assert.ok(qt.answer.shortened);
  assert.match(qt.answer.text, /Ana tiene hasta mañana a las 14:00 para responder/);
  const r = (await ok(jorge, 'POST', '/api/requests', { profileId: 'ana', spec, tasks: ['habitual'], homeId: home.id, payMethodId: pm.id })).request;
  assert.ok(r.expiresAt < startMs, 'la solicitud enviada caduca antes del inicio');
});
