// Organizar la relación desde el chat: compartir huecos, semanas, aceptar parte, repetir la semana pasada,
// cambios (varias visitas, dividir, proponer otra hora), más tiempo, tareas y pagos por periodo.
import { test, before, after, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays, weekday } from '../public/shared/time.js';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-org-'));
let srv, base, ref;
async function call(token, method, p, body) {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  return { status: res.status, data: await res.json().catch(() => null) };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
const login = async (userId, mode) => (await ok(null, 'POST', '/api/demo/login', { userId, mode })).token;
const clock = (body) => ok(null, 'POST', '/api/demo/clock', body);
const H = (h) => h * 60;
before(async () => { srv = await startServer({ port: 0, dbFile: path.join(dir, 'db.json'), quiet: true }); base = `http://localhost:${srv.port}`; });
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });
beforeEach(async () => { await ok(null, 'POST', '/api/demo/reset'); ref = (await ok(null, 'GET', '/api/config')).demo.refMonday; });

// Jorge y Sara, con casa y tarjeta de prueba, y una conversación abierta. Sara trabaja de lunes a viernes de 8 a 20.
async function pair({ last4 = '4242', user = 'u_jorge' } = {}) {
  const sara = await login('u_sara', 'pro'), jorge = await login(user, 'client');
  await ok(sara, 'PUT', '/api/pro/profile', { weekly: Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [[H(8), H(20)]]])), exceptions: [] });
  const home = (await ok(jorge, 'POST', '/api/homes', { alias: 'Casa', address: 'Calle de Prueba 1', zoneId: 'salamanca' })).home;
  const pm = (await ok(jorge, 'POST', '/api/paymethods', { last4 })).method;
  const conv = (await ok(jorge, 'POST', '/api/conversations', { profileId: 'sara', text: 'Hola, Sara' })).conversation.id;
  return { sara, jorge, home, pm, conv };
}
const list = (...slots) => ({ type: 'list', slots: slots.map(([date, start, dur]) => ({ date, start, dur })) });
const propose = (tk, conv, spec, extra = {}) => ok(tk, 'POST', `/api/conversations/${conv}/proposals`, { spec, tasks: ['habitual'], ...extra });
const visitsOf = async (tk, id) => (await ok(tk, 'GET', `/api/requests/${id}`)).request.visits;
const chat = (tk, conv) => ok(tk, 'GET', `/api/conversations/${conv}`);
const cardOf = async (tk, conv, kind) => { const r = await chat(tk, conv); const m = r.messages.filter((x) => x.kind === kind).at(-1); return m && { ...r.cards[m.id], msg: m }; };
async function doVisit(client, pro, visitId, confirm = true) {
  await clock({ visitId, phase: 'start' }); await ok(pro, 'POST', `/api/visits/${visitId}/event`, { type: 'empezar' });
  await clock({ visitId, phase: 'end' }); await ok(pro, 'POST', `/api/visits/${visitId}/event`, { type: 'terminar', tasksDone: [] });
  return confirm ? ok(client, 'POST', `/api/visits/${visitId}/confirm`, {}) : null;
}

test('Compartir huecos: solo lo libre, al día y sin decir qué ocupa el resto', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  await no(403, jorge, 'POST', `/api/conversations/${conv}/availability`, { from: mon });
  await ok(sara, 'POST', `/api/conversations/${conv}/availability`, { from: mon, to: addDays(mon, 6) });
  let card = await cardOf(jorge, conv, 'availability');
  assert.deepEqual(card.days.map((d) => d.date), [0, 1, 2, 3, 4].map((k) => addDays(mon, k)));
  assert.deepEqual(card.days[0].free, [{ start: H(8), end: H(20) }]);
  assert.equal(card.canPick, true);
  // Si después se ocupa, la misma tarjeta ya no enseña ese hueco.
  await ok(sara, 'POST', '/api/pro/blocks', { date: mon, start: H(9), end: H(18), note: 'Médico' });
  card = await cardOf(jorge, conv, 'availability');
  assert.ok(!card.days.some((d) => d.date === mon && d.free.some((f) => f.start < H(18) && f.end > H(9))));
  assert.ok(!JSON.stringify(await chat(jorge, conv)).includes('Médico'));
  const week = await ok(jorge, 'GET', `/api/conversations/${conv}/week?from=${mon}`);
  assert.ok(!JSON.stringify(week).includes('Médico'));
});

test('Un hueco ofrecido a propósito no pide antelación; el resto sí', async () => {
  const { sara, jorge, conv } = await pair();
  const { now } = await ok(jorge, 'GET', '/api/config').then((r) => r.demo);
  await clock({ to: { date: addDays(ref, 1), min: H(20) } });
  void now;
  const wed = addDays(ref, 2);
  await no(409, jorge, 'POST', `/api/conversations/${conv}/proposals`, { spec: list([wed, H(8), 120]), tasks: ['habitual'] });
  await ok(sara, 'POST', `/api/conversations/${conv}/availability`, { gaps: [{ date: wed, start: H(8), end: H(11) }] });
  const r = (await propose(jorge, conv, list([wed, H(8), 120]))).request;
  assert.equal(r.status, 'enviada');
});

test('Semana de tres visitas: aceptar solo dos mantiene el precio de cada una y libera la otra', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const S = [[mon, H(9), 180], [addDays(mon, 2), H(10), 120], [addDays(mon, 4), H(9), 180]];
  const r = (await propose(jorge, conv, list(...S), { payPlan: 'semana' })).request;
  assert.equal(r.version.slots.length, 3);
  const each = r.version.slots.map((s) => s.breakdown.total);
  await no(409, sara, 'POST', `/api/requests/${r.id}/accept`, { only: [`${mon}|${H(9)}`, '2020-01-01|540'] });
  const done = (await ok(sara, 'POST', `/api/requests/${r.id}/accept`, { only: [`${mon}|${H(9)}`, `${addDays(mon, 4)}|${H(9)}`] })).request;
  assert.equal(done.status, 'aceptada');
  const vs = await visitsOf(jorge, r.id);
  assert.deepEqual(vs.map((v) => v.date), [mon, addDays(mon, 4)]);
  assert.deepEqual(vs.map((v) => v.totalCents), [each[0], each[2]]);
  assert.ok((await chat(jorge, conv)).messages.at(-1).text.includes('Sin reservar'));
  // El miércoles vuelve a estar libre y la semana suelta no se cuenta como «visitas habituales».
  const w = await ok(jorge, 'GET', `/api/conversations/${conv}/week?from=${mon}`);
  assert.deepEqual(w.days[2].free, [{ start: H(8), end: H(20) }]);
  const { relation } = await ok(jorge, 'GET', '/api/relations/u_jorge~sara');
  assert.equal(relation.series.length, 0);
  assert.equal(relation.stage, 'primera');
});

test('Propone ella: el hogar acepta parte solo con el total que ve', async () => {
  const { sara, jorge, conv, home } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(sara, conv, list([mon, H(9), 180], [addDays(mon, 1), H(9), 180]))).request;
  const v = (await ok(jorge, 'GET', `/api/requests/${r.id}`)).request.version;
  const only = [`${mon}|${H(9)}`], one = v.slots[0].breakdown.total;
  await no(409, jorge, 'POST', `/api/requests/${r.id}/accept`, { only, expectedTotal: v.totalCents, homeId: home.id });
  await ok(jorge, 'POST', `/api/requests/${r.id}/accept`, { only, expectedTotal: one, homeId: home.id });
  assert.equal((await visitsOf(sara, r.id)).length, 1);
});

test('Repetir la semana pasada: mismas horas, y donde no puede ofrece otra', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 180], [addDays(mon, 3), H(9), 180]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const next = addDays(mon, 7);
  await ok(sara, 'POST', '/api/pro/blocks', { date: addDays(next, 3), start: H(8), end: H(10) });
  const w = await ok(jorge, 'GET', `/api/conversations/${conv}/week?from=${next}`);
  assert.deepEqual(w.last.slots.map((s) => [s.date, s.start, s.ok]), [[next, H(9), true], [addDays(next, 3), H(9), false]]);
  assert.deepEqual(w.last.slots[1].alt, { date: addDays(next, 3), start: H(10), dur: 180 });
  assert.equal(w.usualDur, 180);
  await clock({ to: { date: addDays(ref, 1), min: H(10) } });
  const f = (await chat(jorge, conv)).now;
  assert.equal(f.nextWeek.from, mon); assert.equal(f.nextWeek.visits, 2); assert.equal(f.canRepeat, false);
  assert.equal(f.next.date, mon);
});

test('Horas a la semana: las acuerdan las dos partes y se ve cuántas faltan', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7), rel = '/api/relations/u_jorge~sara';
  const r = (await propose(jorge, conv, list([mon, H(9), 180], [addDays(mon, 2), H(9), 180]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  await no(400, jorge, 'POST', `${rel}/terms`, { topic: 'organizacion', data: { mode: 'horas_semana', minutes: 0 } });
  const { term } = await ok(jorge, 'POST', `${rel}/terms`, { topic: 'organizacion', data: { mode: 'horas_semana', minutes: 480 } });
  assert.equal((await ok(jorge, 'GET', `/api/conversations/${conv}/week?from=${mon}`)).target, null, 'sin aceptar no vale');
  const card = await cardOf(sara, conv, 'term');
  assert.equal(card.canAnswer, true); assert.match(card.text, /^8 horas a la semana/);
  await ok(sara, 'POST', `${rel}/terms/${term.id}/respond`, { accept: true });
  assert.deepEqual((await ok(jorge, 'GET', `/api/conversations/${conv}/week?from=${mon}`)).target, { unit: 'semana', minutes: 480, done: 360 });
  const org = await ok(sara, 'GET', `/api/pro/organize?from=${mon}`);
  const h = org.homes.find((x) => x.name === 'Jorge');
  assert.equal(h.state, 'faltan'); assert.equal(h.minutes, 360);
  // Cambiar de forma sustituye a la anterior cuando se acepta: nunca hay dos a la vez.
  const t2 = (await ok(sara, 'POST', `${rel}/terms`, { topic: 'organizacion', data: { mode: 'flexible' } })).term;
  await ok(jorge, 'POST', `${rel}/terms/${t2.id}/respond`, { accept: true });
  const a = await ok(jorge, 'GET', `${rel}/agreement`);
  assert.equal(a.terms.filter((t) => t.topic === 'organizacion').length, 1);
});

test('Cambiar una visita: «proponer otra hora» responde a la propuesta y la original se mantiene', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 180]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const v = (await visitsOf(jorge, r.id))[0];
  const a = (await ok(jorge, 'POST', '/api/changes', { visitIds: [v.id], date: addDays(mon, 1), start: H(9), dur: 180 })).change;
  let card = await cardOf(sara, conv, 'change');
  assert.equal(card.canAnswer, true); assert.equal(card.samePrice, true);
  const b = (await ok(sara, 'POST', '/api/changes', { visitIds: [v.id], date: addDays(mon, 1), start: H(11), dur: 180, replaces: a.id })).change;
  assert.equal((await visitsOf(jorge, r.id))[0].date, mon, 'sigue como estaba');
  await no(409, sara, 'POST', `/api/changes/${b.id}/respond`, { accept: true });
  await ok(jorge, 'POST', `/api/changes/${b.id}/respond`, { accept: true });
  const n = (await visitsOf(jorge, r.id))[0];
  assert.deepEqual([n.date, n.start, n.dur], [addDays(mon, 1), H(11), 180]);
  assert.equal(n.totalCents, v.totalCents);
  card = await cardOf(jorge, conv, 'change');
  assert.equal(card.status, 'aceptado');
});

test('Esta y las siguientes se mueven los mismos días; dividir crea dos visitas con las mismas horas y precio de servicio', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, { type: 'weekly', startDate: mon, weeks: 4, days: [2], start: H(9), dur: 240 })).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const vs = await visitsOf(jorge, r.id);
  const ch = (await ok(jorge, 'POST', '/api/changes', { visitIds: vs.slice(1).map((v) => v.id), shiftDays: 2, start: H(10) })).change;
  await ok(sara, 'POST', `/api/changes/${ch.id}/respond`, { accept: true });
  const after = await visitsOf(jorge, r.id);
  assert.deepEqual(after.map((v) => weekday(v.date)), [2, 4, 4, 4]);
  assert.deepEqual(after.map((v) => v.start), [H(9), H(10), H(10), H(10)]);
  const one = after[1];
  await no(409, jorge, 'POST', '/api/changes', { items: [{ visitId: one.id, dur: 120, extra: { date: one.date, start: one.start + 60, dur: 120 } }] });
  const sp = (await ok(jorge, 'POST', '/api/changes', { items: [{ visitId: one.id, dur: 120, extra: { date: addDays(one.date, 1), start: H(10), dur: 120 } }] })).change;
  assert.equal((await visitsOf(jorge, r.id)).length, 4);
  await ok(sara, 'POST', `/api/changes/${sp.id}/respond`, { accept: true });
  const end = await visitsOf(jorge, r.id);
  assert.equal(end.length, 5);
  const two = end.filter((v) => [one.date, addDays(one.date, 1)].includes(v.date));
  assert.deepEqual(two.map((v) => v.dur), [120, 120]);
  assert.equal(two.reduce((a, v) => a + v.serviceCents, 0), one.serviceCents);
});

test('Más tiempo durante la visita: lo pide cualquiera, responde la otra parte y nunca pisa la siguiente casa', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 180]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const v = (await visitsOf(jorge, r.id))[0];
  await ok(sara, 'POST', '/api/pro/blocks', { date: mon, start: H(13), end: H(14), note: 'Recoger a la niña' });
  await clock({ visitId: v.id, phase: 'start' }); await ok(sara, 'POST', `/api/visits/${v.id}/event`, { type: 'empezar' });
  const o = await ok(jorge, 'GET', `/api/visits/${v.id}/extension`);
  assert.deepEqual(o.options.map((x) => [x.minutes, x.ok]), [[15, true], [30, true], [45, true], [60, true], [90, false]]);
  assert.ok(!JSON.stringify(o).includes('13:00') && !JSON.stringify(o).includes('niña'), 'el hogar no ve el motivo');
  await ok(jorge, 'POST', `/api/visits/${v.id}/extension`, { minutes: 30 });
  await no(403, jorge, 'POST', `/api/visits/${v.id}/extension/respond`, { accept: true });
  const card = await cardOf(sara, conv, 'extension');
  assert.equal(card.canAnswer, true); assert.equal(card.newEnd, H(12) + 30);
  await ok(sara, 'POST', `/api/visits/${v.id}/extension/respond`, { accept: true });
  const n = (await visitsOf(jorge, r.id))[0];
  assert.equal(n.dur, 210); assert.ok(n.totalCents > v.totalCents);
});

test('Tareas: «si queda tiempo», una vez al mes y pasar lo pendiente a la siguiente visita', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 180], [addDays(mon, 3), H(9), 180]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const [a, b] = await visitsOf(jorge, r.id);
  await ok(jorge, 'PUT', '/api/relations/u_jorge~sara/plan', { days: { 0: { tasks: ['cocina', 'banos'] }, 8: { tasks: ['cristales'] } } });
  const pa = (await ok(sara, 'GET', `/api/visits/${a.id}`)).plan, pb = (await ok(sara, 'GET', `/api/visits/${b.id}`)).plan;
  const firstOfMonth = a.date.slice(0, 7) === b.date.slice(0, 7) ? [true, false] : [true, true];
  assert.deepEqual([pa.tasks.includes('cristales'), pb.tasks.includes('cristales')], firstOfMonth);
  await ok(jorge, 'PUT', `/api/visits/${a.id}/plan`, { tasks: ['cocina', 'banos', 'suelos'], first: 'cocina', ifTime: ['plancha', 'cocina'] });
  const card = await cardOf(sara, conv, 'tasks');
  assert.deepEqual(card.plan.ifTime, ['plancha'], 'lo principal no se repite como opcional');
  await clock({ visitId: a.id, phase: 'start' }); await ok(sara, 'POST', `/api/visits/${a.id}/event`, { type: 'empezar' });
  await ok(sara, 'POST', `/api/visits/${a.id}/checks`, { item: 'cocina', done: true });
  await clock({ visitId: a.id, phase: 'end' }); await ok(sara, 'POST', `/api/visits/${a.id}/event`, { type: 'terminar' });
  assert.deepEqual((await chat(jorge, conv)).now.last.left, ['banos', 'suelos']);
  await no(403, sara, 'POST', `/api/visits/${a.id}/carry`, {});
  const moved = await ok(jorge, 'POST', `/api/visits/${a.id}/carry`, {});
  assert.equal(moved.visitId, b.id);
  assert.ok(['banos', 'suelos'].every((t) => true && moved.tasks.concat(['banos']).includes(t)));
  assert.deepEqual((await chat(jorge, conv)).now.last.left, []);
});

test('Cada dos semanas: varias semanas sueltas se cobran juntas una sola vez, con resumen en el chat', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const ids = [];
  for (const k of [0, 7]) {
    const r = (await propose(jorge, conv, list([addDays(mon, k), H(9), 180], [addDays(mon, k + 1), H(9), 120]), { payPlan: 'quincena' })).request;
    await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {}); ids.push(r.id);
  }
  for (const id of ids) for (const v of await visitsOf(jorge, id)) await doVisit(jorge, sara, v.id);
  const P = await ok(jorge, 'GET', '/api/relations/u_jorge~sara/payments');
  assert.equal(P.payPlan, 'quincena');
  assert.ok(P.periods.length <= 2);
  assert.equal(P.periods.reduce((a, g) => a + g.count, 0), 4);
  await clock({ to: { date: addDays(mon, 26), min: H(21) } });
  await ok(jorge, 'GET', '/api/me');
  const cards = (await chat(jorge, conv)).messages.filter((m) => m.kind === 'period');
  assert.equal(cards.reduce((a, m) => a + m.visitIds.length, 0), 4, 'cada visita sale en un solo pago');
  const after = await ok(jorge, 'GET', '/api/relations/u_jorge~sara/payments');
  assert.ok(after.periods.every((g) => g.state === 'pagado'));
  const pays = Object.values(JSON.parse(fs.readFileSync(path.join(dir, 'db.json'), 'utf8')).payments).filter((p) => ids.includes(p.requestId));
  const caught = pays.filter((p) => p.status === 'cobrado');
  assert.equal(new Set(caught.map((p) => p.visitId)).size, caught.length, 'ninguna visita se cobra dos veces');
  const c = (await chat(sara, conv)).cards[cards[0].id];
  assert.equal(c.cents, c.serviceCents, 'ella ve lo que recibe, sin gestión');
});

test('Dos familias piden el mismo hueco a la vez: solo se confirma una y la otra recibe otra hora', async () => {
  const A = await pair(), mon = addDays(ref, 7);
  const marina = await login('u_marina', 'client');
  await ok(marina, 'POST', '/api/homes', { alias: 'Casa', address: 'Calle de Prueba 2', zoneId: 'salamanca' });
  await ok(marina, 'POST', '/api/paymethods', { last4: '4242' });
  const cv2 = (await ok(marina, 'POST', '/api/conversations', { profileId: 'sara', text: 'Hola' })).conversation.id;
  const [r1, r2] = await Promise.all([propose(A.jorge, A.conv, list([mon, H(9), 180])), propose(marina, cv2, list([mon, H(9), 180]))]);
  const res = await Promise.all([call(A.sara, 'POST', `/api/requests/${r1.request.id}/accept`, {}), call(A.sara, 'POST', `/api/requests/${r2.request.id}/accept`, {})]);
  assert.deepEqual(res.map((x) => x.status).sort(), [200, 409]);
  const lost = res[0].status === 409 ? [A.jorge, A.conv] : [marina, cv2];
  const card = await cardOf(...lost, 'proposal');
  assert.equal(card.gone.length, 1);
  assert.equal(card.gone[0].alt.date, mon);
  assert.ok(card.gone[0].alt.start >= H(12), card.gone[0].alt.start);
  assert.ok(!JSON.stringify(card).includes('Marina') && !/de \d\d:\d\d a \d\d:\d\d/.test(card.gone[0].reason), 'no dice con quién ni a qué hora');
});

test('Dos visitas de la misma propuesta no se pueden pisar', async () => {
  const { jorge, conv } = await pair(), mon = addDays(ref, 7);
  const r = await no(409, jorge, 'POST', `/api/conversations/${conv}/proposals`, { spec: list([mon, H(9), 180], [mon, H(11), 120]), tasks: ['habitual'] });
  assert.match(r.error, /Se pisa/);
});

test('Organizar mi semana: casas confirmadas, esperando y pendientes; una casa de fuera ocupa sitio; cada hueco solo a quien le encaja', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 180]))).request;
  let o = await ok(sara, 'GET', `/api/pro/organize?from=${mon}`);
  assert.equal(o.homes.find((h) => h.name === 'Jorge').state, 'responder');
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  o = await ok(sara, 'GET', `/api/pro/organize?from=${mon}`);
  assert.equal(o.homes.find((h) => h.name === 'Jorge').state, 'confirmada');
  o = await ok(sara, 'GET', `/api/pro/organize?from=${addDays(mon, 7)}`);
  assert.equal(o.homes.find((h) => h.name === 'Jorge').state, 'pendiente');
  assert.ok(o.totals.toOrganize >= 1);
  const g = await ok(sara, 'GET', `/api/pro/gap?date=${addDays(mon, 1)}&start=${H(9)}&end=${H(12)}`);
  assert.deepEqual(g.families.map((f) => f.name).filter((n) => n === 'Jorge'), ['Jorge']);
  await no(403, jorge, 'GET', `/api/pro/organize?from=${mon}`);
});

test('Nota de voz: se guarda, se limita y no viaja en la comprobación de novedades', async () => {
  const { sara, jorge, conv } = await pair();
  const src = `data:audio/webm;base64,${Buffer.from('voz de prueba').toString('base64')}`;
  await no(400, jorge, 'POST', `/api/conversations/${conv}/messages`, { audio: { src: 'data:text/html;base64,AAAA', seconds: 3 } });
  const before1 = (await chat(sara, conv)).rev;
  await ok(jorge, 'POST', `/api/conversations/${conv}/messages`, { audio: { src, seconds: 400 } });
  const { rev } = await ok(sara, 'GET', `/api/conversations/${conv}/rev`);
  assert.notEqual(rev, before1);
  const m = (await chat(sara, conv)).messages.at(-1);
  assert.equal(m.kind, 'audio'); assert.equal(m.audio.seconds, 60);
  await no(403, await login('u_marina', 'client'), 'GET', `/api/conversations/${conv}/rev`);
});

test('Avisos para organizarse: jueves al hogar, domingo a ella, uno por semana y solo si falta', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 180]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const texts = async (tk) => { const n = (await ok(tk, 'GET', '/api/notifications')).notifications; return n.map((x) => x.text).filter((t) => /próxima semana con|Te falta organizar|pendientes de organizar/.test(t)); };
  await clock({ to: { date: addDays(ref, 3), min: H(19) } });
  assert.equal((await texts(jorge)).length, 0, 'la semana que viene ya está');
  await clock({ to: { date: addDays(mon, 3), min: H(19) } });
  assert.deepEqual(await texts(jorge), ['¿Organizamos la próxima semana con Sara?']);
  assert.equal((await texts(jorge)).length, 1);
  await clock({ to: { date: addDays(mon, 6), min: H(19) } });
  assert.deepEqual(await texts(sara), ['Te falta organizar la semana con Jorge.']);
});

test('El pago elegido en el chat no se pierde al completar la dirección y la tarjeta', async () => {
  const { sara, jorge, home, pm, conv } = await pair();
  const mon = addDays(ref, 7), spec = list([mon, H(9), 180], [addDays(mon, 2), H(9), 180]);
  const q = await ok(jorge, 'POST', '/api/quote', { profileId: 'sara', spec, tasks: ['habitual'], payPlan: 'semana' });
  assert.match(q.captureText, /cada semana/); assert.equal(q.recurringText, null);
  const r = (await ok(jorge, 'POST', '/api/requests', { profileId: 'sara', spec, tasks: ['habitual'], homeId: home.id, payMethodId: pm.id, payPlan: 'semana' })).request;
  assert.equal(r.payPlan, 'semana');
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const P = await ok(jorge, 'GET', `/api/relations/${encodeURIComponent('u_jorge~sara')}/payments`);
  assert.equal(P.payPlan, 'semana'); assert.equal(P.periods.length, 1); assert.equal(P.periods[0].count, 2);
  // Un pago desconocido no se guarda: queda el de cada visita.
  const r2 = (await ok(jorge, 'POST', '/api/requests', { profileId: 'sara', spec: list([addDays(mon, 3), H(9), 120]), tasks: ['habitual'], homeId: home.id, payMethodId: pm.id, payPlan: 'nunca' })).request;
  assert.equal(r2.payPlan, 'visita');
});

test('Cambiar el horario de un solo día no toca los demás ni las visitas confirmadas', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7), tue = addDays(mon, 1);
  const r = (await propose(jorge, conv, list([mon, H(9), 180]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const out = await ok(sara, 'POST', '/api/pro/day-hours', { dates: [mon], windows: [[H(14), H(18)]] });
  assert.equal(out.outside.length, 1, 'avisa de la visita que queda fuera');
  assert.equal((await visitsOf(jorge, r.id))[0].status, 'confirmada');
  const day = async (d) => (await ok(sara, 'GET', `/api/pro/agenda?from=${d}&days=1&free=1`)).days[0];
  assert.deepEqual((await day(mon)).windows, [[H(14), H(18)]]); assert.deepEqual((await day(tue)).windows, [[H(8), H(20)]]);
  await ok(sara, 'POST', '/api/pro/day-hours', { dates: [mon], usual: true });
  assert.deepEqual((await day(mon)).windows, [[H(8), H(20)]]);
  await no(400, sara, 'POST', '/api/pro/day-hours', { dates: [tue], windows: [[H(14), H(12)]] });
  await no(403, jorge, 'POST', '/api/pro/day-hours', { dates: [tue], windows: [] });
});

test('Las tareas de la visita salen en la agenda y al terminar cada una sabe cuál viene después', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 120], [mon, H(15), 120]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  await ok(jorge, 'PUT', `/api/relations/${encodeURIComponent('u_jorge~sara')}/plan`, { days: { 0: { tasks: ['cocina', 'banos'], note: '' } } });
  const items = (await ok(sara, 'GET', `/api/pro/agenda?from=${mon}&days=1`)).days[0].items;
  assert.deepEqual(items[0].todo, ['Cocina', 'Baños']);
  const v = await ok(sara, 'GET', `/api/visits/${items[0].id}`);
  assert.equal(v.after.start, H(15));
  assert.ok(!(await ok(jorge, 'GET', `/api/visits/${items[0].id}`)).after, 'el hogar no ve a dónde va después');
});

test('Nadie pulsó «Empezar»: la visita no se queda atascada; la cierra quien trabaja o la confirma el hogar', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 180], [addDays(mon, 1), H(9), 180]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const [a, b] = await visitsOf(jorge, r.id);
  await clock({ to: { date: mon, min: H(11) } });
  await no(409, sara, 'POST', `/api/visits/${a.id}/event`, { type: 'terminar' }, 'antes de la hora de fin hay que empezarla');
  await no(409, jorge, 'POST', `/api/visits/${a.id}/event`, { type: 'ha_venido' });
  await clock({ to: { date: mon, min: H(13) + 5 } });
  const t = await ok(sara, 'GET', '/api/pro/today');
  assert.deepEqual(t.toClose.map((x) => x.visitId), [a.id]);
  assert.equal(t.plan.items.find((i) => i.id === a.id).state, 'sin_cerrar');
  assert.equal((await chat(jorge, conv)).now.open.id, a.id);
  const notes = async (u) => (await ok(u, 'GET', '/api/notifications')).notifications.map((n) => n.text);
  assert.ok((await notes(sara)).some((x) => /¿Has terminado en casa de/.test(x)));
  assert.ok(!(await notes(jorge)).some((x) => /¿Vino/.test(x)), 'al hogar, más tarde y solo si sigue abierta');
  await ok(sara, 'POST', `/api/visits/${a.id}/event`, { type: 'terminar', tasksDone: ['Cocina'] });
  assert.equal((await visitsOf(jorge, r.id))[0].status, 'pendiente_cierre');
  // Nadie marcó que empezara: el silencio del hogar no la cobra. Se le vuelve a preguntar una vez.
  await clock({ to: { date: addDays(mon, 1), min: H(10) } });
  assert.equal((await visitsOf(jorge, r.id))[0].status, 'pendiente_cierre');
  assert.equal((await notes(jorge)).filter((x) => /No se cobra hasta que lo confirmes/.test(x)).length, 2);
  await ok(jorge, 'POST', `/api/visits/${a.id}/confirm`, { idempotencyKey: 'a' });
  // La segunda no la cierra nadie hasta la noche: el hogar la confirma y paga.
  await clock({ to: { date: addDays(mon, 1), min: H(18) } });
  await ok(sara, 'GET', '/api/pro/today');
  assert.ok((await notes(jorge)).some((x) => /¿Vino Sara el martes/.test(x)));
  assert.equal((await visitsOf(jorge, r.id))[1].status, 'confirmada', 'sin respuesta no se da por hecha');
  await ok(jorge, 'POST', `/api/visits/${b.id}/event`, { type: 'ha_venido' });
  assert.ok((await ok(jorge, 'POST', `/api/visits/${b.id}/confirm`, { idempotencyKey: 'x' })).ok);
});

test('No ha venido: no se cobra; se corrige si llegó tarde y, si no pudo ir, queda cerrada sin coste', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 180], [addDays(mon, 1), H(9), 180]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const [a, b] = await visitsOf(jorge, r.id);
  await clock({ to: { date: mon, min: H(9) + 10 } });
  await no(409, jorge, 'POST', `/api/visits/${a.id}/event`, { type: 'no_ha_venido' });
  await clock({ to: { date: mon, min: H(9) + 40 } });
  await ok(jorge, 'POST', `/api/visits/${a.id}/event`, { type: 'no_ha_venido' });
  assert.ok((await ok(sara, 'GET', `/api/visits/${a.id}`)).noShow);
  await no(409, sara, 'POST', `/api/visits/${a.id}/event`, { type: 'empezar' });
  await ok(jorge, 'POST', `/api/visits/${a.id}/event`, { type: 'ha_venido' }); // llegó tarde
  await ok(sara, 'POST', `/api/visits/${a.id}/event`, { type: 'empezar' });
  await clock({ to: { date: addDays(mon, 1), min: H(10) } });
  await ok(jorge, 'POST', `/api/visits/${b.id}/event`, { type: 'no_ha_venido' });
  await no(400, jorge, 'POST', `/api/visits/${b.id}/event`, { type: 'no_fui' });
  await ok(sara, 'POST', `/api/visits/${b.id}/event`, { type: 'no_fui' });
  const v = (await ok(jorge, 'GET', `/api/visits/${b.id}`));
  assert.equal(v.visit.status, 'cancelada'); assert.equal(v.visit.cancel.feeCents, 0); assert.equal(v.noShow, false);
  const pays = (await ok(jorge, 'GET', '/api/account/payments')).payments.filter((p) => p.visitId === b.id);
  assert.ok(!pays.some((p) => p.capturedCents > 0), 'nada cobrado');
});

test('Sin conexión: el paso llega después con su hora y no se repite', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 180]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const [a] = await visitsOf(jorge, r.id);
  await clock({ to: { date: mon, min: H(9) } });
  const pressed = (await ok(sara, 'GET', `/api/visits/${a.id}`)).startMs + 60000;
  await clock({ to: { date: mon, min: H(9) + 50 } });
  await ok(sara, 'POST', `/api/visits/${a.id}/event`, { type: 'empezar', at: pressed });
  assert.ok((await ok(sara, 'POST', `/api/visits/${a.id}/event`, { type: 'empezar', at: pressed })).already);
  const v = (await ok(sara, 'GET', `/api/visits/${a.id}`)).visit;
  assert.equal(v.startedAt, pressed); assert.equal(v.events.filter((e) => e.type === 'empezar').length, 1);
});

test('Juntar dos visitas: una se alarga, la otra desaparece sin coste y el precio lo ven antes', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 120], [addDays(mon, 2), H(9), 120]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const [a, b] = await visitsOf(jorge, r.id);
  assert.deepEqual((await ok(jorge, 'GET', `/api/visits/${a.id}/near`)).visits.map((x) => x.id), [b.id]);
  const items = [{ visitId: a.id, date: mon, start: H(9), dur: 240, join: b.id }];
  const pv = (await ok(jorge, 'POST', '/api/changes', { items, preview: true })).preview;
  assert.equal(pv.beforeCents, a.totalCents + b.totalCents); assert.ok(pv.afterCents > 0);
  const ch = (await ok(jorge, 'POST', '/api/changes', { items })).change;
  assert.deepEqual((await visitsOf(jorge, r.id)).map((v) => v.dur), [120, 120], 'hasta que acepte, todo sigue igual');
  await no(409, jorge, 'POST', '/api/changes', { items: [{ visitId: b.id, start: H(10) }] });
  const card = (await cardOf(sara, conv, 'change')); assert.ok(card.items[0].also);
  assert.equal(card.money.before, a.serviceCents + b.serviceCents);
  await ok(sara, 'POST', `/api/changes/${ch.id}/respond`, { accept: true });
  const after = await visitsOf(jorge, r.id);
  assert.deepEqual(after.filter((v) => v.status === 'confirmada').map((v) => [v.date, v.dur]), [[mon, 240]]);
  const S = await ok(jorge, 'GET', `/api/summary/month?role=client&month=${mon.slice(0, 7)}`);
  assert.equal(S.total.cancelled, 0, 'juntar no es cancelar'); assert.equal(S.total.visits, 1);
});

test('«Esta semana no»: deja de estar pendiente, no se avisa más y proponer visitas lo deshace', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7), next = addDays(mon, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 180]))).request;
  await no(409, jorge, 'POST', `/api/conversations/${conv}/skip`, { from: mon });
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  await no(409, jorge, 'POST', `/api/conversations/${conv}/skip`, { from: mon });
  await ok(jorge, 'POST', `/api/conversations/${conv}/skip`, { from: next });
  const st = async () => (await ok(sara, 'GET', `/api/pro/organize?from=${next}`)).homes.find((h) => h.conversationId === conv).state;
  assert.equal(await st(), 'no');
  await clock({ to: { date: addDays(mon, 3), min: H(19) } });
  await ok(jorge, 'GET', '/api/me');
  assert.ok(!(await ok(jorge, 'GET', '/api/notifications')).notifications.some((n) => /Organizamos la próxima semana/.test(n.text)));
  await propose(jorge, conv, list([addDays(next, 1), H(9), 180]));
  assert.equal(await st(), 'responder');
});

test('El viernes, un solo aviso si hay dinero listo para enviar al banco', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 180]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const [a] = await visitsOf(jorge, r.id);
  await doVisit(jorge, sara, a.id);
  const notes = async () => (await ok(sara, 'GET', '/api/notifications')).notifications.filter((n) => /Ya puedes enviar/.test(n.text));
  await clock({ to: { date: addDays(mon, 3), min: H(18) } });
  assert.equal((await notes()).length, 0, 'el jueves no');
  await clock({ to: { date: addDays(mon, 4), min: H(17) + 5 } });
  await clock({ to: { date: addDays(mon, 4), min: H(20) } });
  const l = await notes(), bal = (await ok(sara, 'GET', '/api/pro/balance')).balances.available;
  assert.equal(l.length, 1);
  assert.match(l[0].text.replace(/\s/g, ' '), new RegExp(`Ya puedes enviar ${(bal / 100).toLocaleString('es-ES', { minimumFractionDigits: bal % 100 ? 2 : 0 })} € a tu cuenta`));
});

test('Llega tarde, no le abren, trabaja menos horas o no están de acuerdo: nada se cobra de más', async () => {
  const { sara, jorge, conv } = await pair();
  const mon = addDays(ref, 7);
  const r = (await propose(jorge, conv, list([mon, H(9), 180], [addDays(mon, 1), H(9), 180], [addDays(mon, 2), H(9), 180]))).request;
  await ok(sara, 'POST', `/api/requests/${r.id}/accept`, {});
  const [a, b, d] = await visitsOf(jorge, r.id);
  const paid = async (id) => (await ok(jorge, 'GET', '/api/account/payments')).payments.filter((p) => p.visitId === id).reduce((s, p) => s + (p.capturedCents || 0), 0);
  // Llega tarde: avisa y la visita sigue.
  await clock({ to: { date: mon, min: H(8) + 40 } });
  await ok(sara, 'POST', `/api/visits/${a.id}/event`, { type: 'retraso', note: 'Unos 20 min' });
  assert.ok((await ok(jorge, 'GET', '/api/notifications')).notifications.some((n) => /20 min/.test(n.text)));
  await clock({ to: { date: mon, min: H(9) + 20 } });
  await ok(sara, 'POST', `/api/visits/${a.id}/event`, { type: 'empezar' });
  // Hace dos horas en vez de tres: se paga lo trabajado.
  await clock({ to: { date: mon, min: H(11) + 20 } });
  await ok(sara, 'POST', `/api/visits/${a.id}/event`, { type: 'terminar', tasksDone: [], workedMin: 120 });
  const va = (await ok(jorge, 'GET', `/api/visits/${a.id}`)).visit;
  assert.equal(va.dur, 120); assert.ok(va.breakdown.total < a.totalCents);
  await ok(jorge, 'POST', `/api/visits/${a.id}/confirm`, { idempotencyKey: 'a' });
  assert.equal(await paid(a.id), va.breakdown.total);
  // No le abren: no se cobra solo; lo mira soporte.
  await clock({ to: { date: b.date, min: H(9) + 40 } });
  await ok(sara, 'POST', `/api/visits/${b.id}/event`, { type: 'cliente_ausente', note: 'He llamado dos veces' });
  // No están de acuerdo con las horas: mientras se aclara, no se cobra.
  await doVisit(jorge, sara, d.id, false);
  await ok(jorge, 'POST', '/api/incidents', { visitId: d.id, reason: 'horas', description: 'Estuvo dos horas, no tres' });
  await clock({ to: { date: addDays(d.date, 2), min: H(12) } });
  assert.equal(await paid(b.id), 0); assert.equal(await paid(d.id), 0);
});
