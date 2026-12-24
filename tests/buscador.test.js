// Buscador: frecuencias, fechas, franjas, «cualquiera de estos días», estimador y textos.
// Ejecuta: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays, weekday } from '../public/shared/time.js';
import { expandSpec, candidateSpecs, windowStarts, isFlexible, concreteOf } from '../public/shared/schedule.js';
import { plural, horas, euros, lista, texto, resumenSemanal, resumenUnaVez, personas, visitas } from '../public/shared/textos.js';
import { estimar, ESTIMADOR } from '../public/shared/estimator.js';

const TUE = '2027-06-08'; // martes

test('Semanal martes y jueves durante cuatro semanas → 8 visitas', () => {
  const s = { type: 'weekly', startDate: TUE, weeks: 4, days: [2, 4], start: 600, dur: 120 };
  const v = expandSpec(s);
  assert.equal(v.length, 8);
  assert.ok(v.every((x) => [2, 4].includes(weekday(x.date))));
});
test('Martes o jueves, una vez por semana, cuatro semanas → 4 visitas', () => {
  const s = { type: 'weekly', startDate: TUE, weeks: 4, days: [2, 4], anyOf: 1, start: 600, dur: 120 };
  assert.ok(isFlexible(s));
  assert.equal(expandSpec(s).length, 4);
  const c = candidateSpecs(s);
  assert.deepEqual(c.map((x) => x.days), [[2], [4]], 'dos variantes: siempre martes o siempre jueves');
  assert.ok(c.every((x) => expandSpec(x).length === 4));
});
test('Cada dos semanas con cambio de mes', () => {
  const s = { type: 'weekly', startDate: '2027-06-22', weeks: 6, days: [2], interval: 2, start: 600, dur: 120 };
  assert.deepEqual(expandSpec(s).map((x) => x.date), ['2027-06-22', '2027-07-06', '2027-07-20']);
});
test('Franja 9:00–13:00 con 2 horas: la última hora de inicio es 11:00', () => {
  const st = windowStarts({ from: 540, to: 780 }, 120);
  assert.equal(st[0], 540);
  assert.equal(st[st.length - 1], 660);
  assert.equal(st.length, 5);
});
test('Franja más corta que la duración: ninguna hora posible', () => {
  assert.deepEqual(windowStarts({ from: 600, to: 720 }, 180), []);
});
test('Varias fechas con franja: orden por fecha y luego por hora', () => {
  const s = { type: 'once', dates: ['2027-06-12', '2027-06-13'], window: { from: 480, to: 600 }, dur: 60 };
  const c = candidateSpecs(s);
  assert.equal(c.length, 6);
  assert.deepEqual([c[0].date, c[0].start], ['2027-06-12', 480]);
  assert.deepEqual([c[5].date, c[5].start], ['2027-06-13', 540]);
  assert.equal(concreteOf(s).date, '2027-06-12');
  assert.equal(expandSpec(s).length, 1, 'una sola visita');
});
test('Martes y jueves, cualquiera de ellos con franja: variantes combinadas', () => {
  const s = { type: 'weekly', startDate: TUE, weeks: 4, days: [2, 4], anyOf: 1, window: { from: 540, to: 720 }, dur: 120 };
  assert.equal(candidateSpecs(s).length, 6, '3 horas de inicio × 2 días');
});

test('Plurales y duraciones', () => {
  assert.equal(personas(1), '1 persona');
  assert.equal(personas(2), '2 personas');
  assert.equal(plural(1, 'persona disponible', 'personas disponibles'), '1 persona disponible');
  assert.equal(plural(12, 'profesional disponible', 'profesionales disponibles'), '12 profesionales disponibles');
  assert.equal(visitas(1), '1 visita');
  assert.equal(visitas(8), '8 visitas');
  assert.equal(horas(60), '1 hora');
  assert.equal(horas(90), '1 hora y media');
  assert.equal(horas(150), '2 horas y media');
  assert.equal(horas(180), '3 horas');
  assert.equal(horas(75), '1 hora y 15 minutos');
  assert.equal(horas(30), '30 minutos');
  assert.equal(plural(NaN, 'visita', 'visitas'), '0 visitas', 'NaN nunca llega a la pantalla');
});
test('Importes en euros con formato español', () => {
  assert.equal(euros(125075), '1.250,75 €');
  assert.equal(euros(1890), '18,90 €');
  assert.equal(euros(3200), '32 €');
  assert.equal(euros(3200, { decimals: 'always' }), '32,00 €');
  assert.equal(euros(123456789), '1.234.567,89 €');
  assert.equal(euros(undefined), '0 €');
});
test('Listas, textos seguros y resúmenes', () => {
  assert.equal(lista(['martes', 'jueves']), 'martes y jueves');
  assert.equal(lista(['lunes', 'martes', 'jueves'], 'o'), 'lunes, martes o jueves');
  assert.equal(texto(undefined, '—'), '—');
  assert.equal(texto('Hola undefined', ''), '');
  assert.equal(texto(NaN, 'sin dato'), 'sin dato');
  const r = resumenSemanal({ type: 'weekly', startDate: TUE, weeks: 4, days: [2, 4], start: 600, dur: 120 });
  assert.deepEqual(r, ['Martes y jueves, de 10:00 a 12:00.', '2 visitas por semana.', 'Primera visita el martes 8 de junio.', '8 visitas durante las próximas cuatro semanas.']);
  const r2 = resumenSemanal({ type: 'weekly', startDate: TUE, weeks: 4, days: [2, 4], anyOf: 1, start: 600, dur: 120 });
  assert.equal(r2[0], 'Martes o jueves, de 10:00 a 12:00.');
  assert.equal(r2[1], '1 visita por semana.');
  assert.equal(r2[2], 'Primera visita el martes 8 de junio o el jueves 10 de junio.');
  assert.equal(r2[3], '4 visitas durante las próximas cuatro semanas.');
  assert.equal(resumenUnaVez({ date: '2027-06-25', start: 600 }), 'Viernes 25 de junio · A las 10:00');
});

test('Estimador: piso de 50–80 m², habitual, estado normal → 2 horas', () => {
  const e = estimar({ vivienda: 'piso', tamano: '50-80', dorm: 2, banos: 1, tipo: 'habitual', estado: 'normal' });
  assert.equal(e.recomendado, 120);
  assert.ok(e.exacto);
});
test('Estimador: no cuenta dos veces dormitorios y baños típicos', () => {
  const a = estimar({ tamano: '80-120', tipo: 'habitual' });
  const b = estimar({ tamano: '80-120', dorm: 3, banos: 2, tipo: 'habitual' });
  assert.equal(a.recomendado, b.recomendado);
  const c = estimar({ tamano: '80-120', dorm: 4, banos: 3, tipo: 'habitual' });
  assert.ok(c.recomendado > b.recomendado);
});
test('Estimador: a fondo, extras y estado suben; sin tamaño da un rango', () => {
  const base = estimar({ tamano: '50-80', tipo: 'habitual' }).recomendado;
  assert.ok(estimar({ tamano: '50-80', tipo: 'fondo' }).recomendado > base);
  assert.ok(estimar({ tamano: '50-80', tipo: 'habitual', extras: ['plancha'] }).recomendado > base);
  assert.ok(estimar({ tamano: '50-80', tipo: 'habitual', estado: 'mucho' }).recomendado > base);
  const r = estimar({ tamano: 'nose', tipo: 'habitual' });
  assert.equal(r.exacto, false);
  assert.ok(r.max > r.min);
  const big = estimar({ tamano: '>180', tipo: 'mudanza', extras: Object.keys(ESTIMADOR.extras), estado: 'mucho' });
  assert.equal(big.recomendado, ESTIMADOR.max, 'nunca pasa del máximo por visita');
  assert.equal(estimar({ tamano: '50-80', tipo: 'habitual' }).recomendado % 30, 0);
});

// ───────── Servidor: cada perfil con la variante que le encaja ─────────
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-busc-'));
let srv, base, ref;
const post = async (p, body) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); assert.ok(r.status < 300, `${p} → ${r.status}`); return r.json(); };
before(async () => {
  srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true });
  base = `http://localhost:${srv.port}`;
  await post('/api/demo/reset', {});
  ref = (await (await fetch(base + '/api/config')).json()).demo.refMonday;
});
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('Servidor: «miércoles o viernes, por la tarde» encuentra a Ana el viernes a las 16:00', async () => {
  const spec = { type: 'once', dates: [addDays(ref, 2), addDays(ref, 4)], window: { from: 14 * 60, to: 20 * 60 }, dur: 60 };
  const r = await post('/api/search', { zoneId: 'chamberi', tasks: ['habitual'], spec });
  const ana = r.exact.find((c) => c.id === 'ana');
  assert.ok(ana, 'Ana aparece');
  assert.equal(ana.spec.date, addDays(ref, 4));
  assert.equal(ana.spec.start, 16 * 60);
  assert.equal(ana.spec.window, undefined, 'la variante es concreta');
  const m = await post('/api/profiles/ana/match', { spec, tasks: ['habitual'], zoneId: 'chamberi' });
  assert.equal(m.spec.start, 16 * 60);
  assert.equal(m.coverage.ok, 1);
});
test('Servidor: por la mañana del viernes Ana no tiene hueco', async () => {
  const spec = { type: 'once', dates: [addDays(ref, 4)], window: { from: 8 * 60, to: 14 * 60 }, dur: 60 };
  const r = await post('/api/search', { zoneId: 'chamberi', tasks: ['habitual'], spec });
  assert.ok(!r.exact.some((c) => c.id === 'ana'));
});
test('Servidor: martes o jueves una vez por semana → 4 visitas por perfil', async () => {
  const spec = { type: 'weekly', startDate: ref, weeks: 4, days: [2, 4], anyOf: 1, start: 9 * 60, dur: 120 };
  const r = await post('/api/search', { zoneId: 'retiro', tasks: ['habitual'], spec });
  assert.ok(r.exact.length > 0, 'hay alguien');
  for (const c of r.exact) {
    assert.equal(c.spec.days.length, 1);
    assert.equal(c.coverage.total, 4);
  }
});
test('Servidor: una solicitud con margen se concreta con la variante del perfil', async () => {
  const login = await (await fetch(base + '/api/demo/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId: 'u_marina' }) })).json();
  const spec = { type: 'once', dates: [addDays(ref, 2), addDays(ref, 4)], window: { from: 14 * 60, to: 20 * 60 }, dur: 60 };
  const r = await fetch(base + '/api/requests', { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${login.token}` }, body: JSON.stringify({ profileId: 'ana', spec, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina', idempotencyKey: 'flex1' }) });
  const data = await r.json();
  assert.ok(r.status < 300, JSON.stringify(data));
  const slots = data.request.slots || data.request.visits || [];
  const txt = JSON.stringify(data.request);
  assert.ok(txt.includes(addDays(ref, 4)), 'la visita es el viernes');
  assert.ok(!txt.includes('"window"'), 'la solicitud guarda una hora concreta');
  void slots;
});
