// Servicios del hogar: catálogo, búsqueda con varias tareas, estimador por tareas, generador de mensajes
// y validación de solicitudes. Ejecuta: npm test
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays } from '../public/shared/time.js';
import { TASKS, SEARCH_TASKS, OTRAS, taskById, tasksText, tasksPhrase } from '../public/shared/catalog.js';
import { estimarTareas, preguntasPara, ESTIMADOR_TAREAS } from '../public/shared/estimator.js';
import { mensajeInicial, sugerencias, cuandoTexto } from '../public/shared/mensajes.js';

const TECH = /undefined|null|NaN|Invalid Date|\[object Object\]/;

test('Catálogo: 7 tareas en el buscador + «Otras tareas del hogar»; cristales solo como tarea antigua', () => {
  assert.deepEqual(SEARCH_TASKS.map((t) => t.id), ['habitual', 'fondo', 'orden', 'colada', 'plancha', 'camas', 'especiales']);
  assert.equal(OTRAS.name, 'Otras tareas del hogar');
  assert.equal(taskById('cristales').search, false, 'se conserva para reservas y perfiles antiguos, pero no se ofrece en el buscador');
  for (const t of TASKS) assert.ok(t.name && t.short && t.label && t.icon && t.desc, `tarea ${t.id} completa`);
});
test('Resumen de tareas: «Limpieza, colada y plancha» y «… y 2 tareas más»', () => {
  assert.equal(tasksText(['habitual', 'colada', 'plancha']), 'Limpieza, colada y plancha');
  assert.equal(tasksText(['habitual', 'colada', 'plancha', 'camas']), 'Limpieza, colada y 2 tareas más');
  assert.equal(tasksText(['plancha']), 'Plancha');
  assert.equal(tasksPhrase(['habitual', 'colada', 'plancha']), 'la limpieza, la colada y la plancha');
  assert.equal(tasksText([]), '');
});

test('Estimador: solo plancha no pregunta por metros ni baños', () => {
  const q = preguntasPara(['plancha']);
  assert.equal(q.casa, false);
  assert.equal(q.plancha, true);
  const e = estimarTareas({ tasks: ['plancha'], plancha: 'mucha' });
  assert.equal(e.recomendado, ESTIMADOR_TAREAS.plancha.mucha);
  assert.ok(!e.motivos.some((m) => /tamaño|dormitorios|baños/.test(m)));
});
test('Estimador: solo colada no pregunta por baños y cuenta trabajo, no el ciclo de la máquina', () => {
  assert.equal(preguntasPara(['colada']).casa, false);
  const e = estimarTareas({ tasks: ['colada'], lavadoras: 2 });
  assert.equal(e.recomendado, 60, '2 lavadoras × 20 min = 40 min → mínimo de visita 1 h');
  assert.ok(e.recomendado < ESTIMADOR_TAREAS.colada.cicloTipico);
  assert.ok(e.avisos.some((a) => /no recogerla seca|quizá no/.test(a)), 'avisa de que el ciclo puede no terminar dentro de la visita');
});
test('Estimador: limpieza + colada + plancha suma cada parte una vez', () => {
  const e = estimarTareas({ tasks: ['habitual', 'colada', 'plancha'], tamano: '50-80', dorm: 2, banos: 1, estado: 'normal', plancha: 'normal', lavadoras: 1 });
  assert.equal(e.recomendado, 210, '120 + 60 + 20 = 200 min, redondeado a la media hora superior');
});
test('Estimador: limpiezas especiales u otras tareas → sin cifra inventada', () => {
  const e = estimarTareas({ tasks: ['especiales', 'otras'] });
  assert.equal(e.recomendado, null);
  assert.deepEqual(e.sinModelo, ['especiales', 'otras']);
});

test('Generador: martes y jueves de 10:00 a 13:00 con limpieza, colada y plancha', () => {
  const m = mensajeInicial({ nombre: 'Ana', spec: { type: 'weekly', startDate: '2027-06-08', weeks: 4, days: [2, 4], start: 600, dur: 180 }, mode: { timeMode: 'misma' }, tasks: ['habitual', 'colada', 'plancha'] });
  assert.equal(m, 'Hola, Ana. Estoy buscando a alguien que pueda venir los martes y jueves de 10:00 a 13:00 para ayudarme con la limpieza, la colada y la plancha. ¿Te vendría bien ese horario?');
});
test('Generador: sin fecha, sin tareas, franjas y cada dos semanas sin textos técnicos', () => {
  const casos = [
    { nombre: 'Ana', spec: { type: 'none' }, tasks: [] },
    { nombre: 'Ana', spec: null, tasks: ['plancha'] },
    { nombre: 'Ana', spec: { type: 'once', date: '2027-06-11', start: 480, dur: 120, window: { from: 480, to: 840 } }, mode: { dayMode: 'manana', timeMode: 'manana' }, tasks: ['habitual'] },
    { nombre: 'Ana', spec: { type: 'weekly', days: [1, 3], anyOf: 1, interval: 2, start: 540, dur: 120 }, tasks: ['colada'], otras: 'regar las plantas' },
  ];
  for (const c of casos) { const m = mensajeInicial(c); assert.ok(m.startsWith('Hola, Ana.'), m); assert.ok(!TECH.test(m), m); assert.ok(!/calle|portal|piso \d/i.test(m)); }
  assert.equal(mensajeInicial({ nombre: '' }), '', 'sin nombre no se genera nada');
  assert.equal(cuandoTexto({ type: 'weekly', days: [6, 7], start: 600, dur: 120 }), 'los sábados y domingos de 10:00 a 12:00');
});
test('Sugerencias: como mucho 3 y ninguna sobre el orden de las habitaciones', () => {
  for (const o of [{}, { pro: true }, { spec: { type: 'weekly' }, tasks: ['colada'], pets: true }]) {
    const s = sugerencias(o);
    assert.ok(s.length <= 3 && s.length > 0);
    assert.ok(!s.some((x) => /baño|cocina|empezar por/i.test(x)), s.join(' | '));
  }
});

// ───────── Servidor ─────────
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-serv-'));
let srv, base, ref, token;
const call = async (p, body, auth) => { const r = await fetch(base + p, { method: 'POST', headers: { 'content-type': 'application/json', ...(auth ? { authorization: `Bearer ${auth}` } : {}) }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json() }; };
before(async () => {
  srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true });
  base = `http://localhost:${srv.port}`;
  await call('/api/demo/reset', {});
  ref = (await (await fetch(base + '/api/config')).json()).demo.refMonday;
  token = (await call('/api/demo/login', { userId: 'u_marina' })).data.token;
});
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

test('Búsqueda con tres tareas: completos ofrecen las tres; parciales aparte y diciendo qué falta', async () => {
  const tasks = ['habitual', 'colada', 'plancha'];
  const { status, data: r } = await call('/api/search', { zoneId: 'madrid', tasks, spec: { type: 'none' } });
  assert.equal(status, 200);
  assert.ok(r.exact.length > 0);
  for (const c of r.exact) assert.ok(tasks.every((t) => c.offers.includes(t)), `${c.id} ofrece todo`);
  assert.ok(r.byTasks.length > 0, 'hay alguien que ofrece solo una parte');
  const exactIds = new Set(r.exact.map((c) => c.id));
  for (const c of r.byTasks) {
    assert.ok(!exactIds.has(c.id), 'una coincidencia parcial nunca aparece como completa');
    assert.ok(c.missing.length > 0);
    assert.deepEqual([...c.offered, ...c.missing].sort(), [...tasks].sort());
    assert.ok(c.missing.every((t) => !c.offers.includes(t)));
  }
});
test('Presupuesto: «Hay N personas más si amplías hasta X €/hora» sin cambiar el filtro', async () => {
  const { data: r } = await call('/api/search', { zoneId: 'madrid', tasks: ['habitual'], spec: { type: 'none' }, filters: { maxRate: 1500 } });
  assert.ok(r.budget && r.budget.count > 0 && r.budget.upToCents > 1500);
  assert.ok(r.exact.every((c) => c.rateCents <= 1500), 'el filtro sigue aplicado');
});
test('Varias tareas en la misma hora: se cobra la tarifa más alta, no la suma', async () => {
  const { data: r } = await call('/api/search', { zoneId: 'chamberi', tasks: ['habitual', 'cristales'], spec: { type: 'none' } });
  const ana = r.exact.find((c) => c.id === 'ana');
  assert.ok(ana);
  assert.equal(ana.rateCents, 1800);
});
test('Solicitud con una tarea que la persona no ofrece → 409 explicado, sin crear nada', async () => {
  const spec = { type: 'once', date: addDays(ref, 4), start: 1020, dur: 60 };
  const r = await call('/api/requests', { profileId: 'ana', spec, tasks: ['habitual', 'orden'], homeId: 'home_marina', payMethodId: 'pm_marina', idempotencyKey: 'serv-orden' }, token);
  assert.equal(r.status, 409);
  assert.match(r.data.error, /Ana no ofrece el orden/);
  const bad = await call('/api/requests', { profileId: 'ana', spec, tasks: ['reparaciones'], homeId: 'home_marina', payMethodId: 'pm_marina', idempotencyKey: 'serv-bad' }, token);
  assert.equal(bad.status, 400);
});
test('Filtros nuevos: experiencia mínima y «que acepte venir cada semana»', async () => {
  const { data: all } = await call('/api/search', { zoneId: 'madrid', tasks: ['habitual'], spec: { type: 'none' } });
  const { data: exp } = await call('/api/search', { zoneId: 'madrid', tasks: ['habitual'], spec: { type: 'none' }, filters: { minExp: 10 } });
  assert.ok(exp.exact.length < all.exact.length);
  assert.ok(exp.exact.every((c) => c.experienceYears >= 10));
  const { data: ser } = await call('/api/search', { zoneId: 'madrid', tasks: ['habitual'], spec: { type: 'none' }, filters: { series: true } });
  assert.ok(ser.exact.every((c) => c.acceptsSeries));
});
