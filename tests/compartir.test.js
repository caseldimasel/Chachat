// Compartir la aplicación entre dos personas de verdad: servidor real (sin datos de ejemplo), entrar con clave,
// invitar con un enlace, organizarse, anotar pagos y que nadie más vea nada.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.NODE_ENV = 'production';
process.env.CHACHAT_QUIET = '1';
process.env.CHACHAT_RECUPERAR = 'llave-de-rescate-muy-larga';
for (const k of ['RESEND_API_KEY', 'TWILIO_ACCOUNT_SID']) delete process.env[k];
const { startServer } = await import('../server/index.js');
const { addDays, mondayOf, localParts, localToMs } = await import('../public/shared/time.js');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-dos-')), dbFile = path.join(dir, 'db.json');
let srv, base;
const start = async () => { srv = await startServer({ port: 0, dbFile, quiet: true, backups: false }); base = `http://localhost:${srv.port}`; };
const stop = () => new Promise((r) => { srv.server.close(r); srv.server.closeAllConnections?.(); });
before(start);
after(async () => { await stop(); fs.rmSync(dir, { recursive: true, force: true }); });

const call = async (token, method, p, body) => { const r = await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); return { status: r.status, data: await r.json().catch(() => ({})) }; };
const ok = async (...a) => { const r = await call(...a); assert.equal(r.status, 200, `${a[1]} ${a[2]} → ${r.status} ${r.data.error || ''}`); return r.data; };
const no = async (status, ...a) => { const r = await call(...a); assert.equal(r.status, status, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data).slice(0, 200)}`); return r.data; };
const H = (h) => h * 60;
const now = () => Date.now() + (srv.store.db.demo.offsetMs || 0);
const goTo = (date, min) => { srv.store.db.demo.offsetMs = localToMs(date, min) - Date.now(); };
const tokenOf = (p) => p.split('/').pop();
const S = {}; // lo que pasa de una prueba a la siguiente

test('La primera cuenta pone en marcha el grupo; después solo se entra con invitación', async () => {
  let cfg = await ok(null, 'GET', '/api/config');
  assert.deepEqual(cfg.caps, { cards: false, group: true, codes: false, clave: true, shared: true, setup: true });
  assert.match((await no(400, null, 'POST', '/api/auth/crear', { name: 'Carmen Ruiz', contact: '600111222', clave: 'corta' })).error, /8 letras/);
  assert.match((await no(400, null, 'POST', '/api/auth/crear', { name: 'Carmen Ruiz', contact: '600111222', clave: '600111222' })).error, /fácil/);
  await no(400, null, 'POST', '/api/auth/crear', { name: 'C', contact: '600111222', clave: 'sol y mar 25' });
  const a = await ok(null, 'POST', '/api/auth/crear', { name: 'Carmen Ruiz', contact: '600111222', clave: 'sol y mar 25' });
  S.carmen = a.token;
  assert.equal(a.user.owner, true);
  assert.ok(!JSON.stringify(a).includes('salt') && !JSON.stringify(await ok(S.carmen, 'GET', '/api/me')).includes('salt'), 'la huella de la clave no sale nunca');
  cfg = await ok(null, 'GET', '/api/config');
  assert.equal(cfg.caps.setup, false);
  assert.equal((await no(403, null, 'POST', '/api/auth/crear', { name: 'Otra Persona', contact: '600999888', clave: 'otra clave 1' })).code, 'invite');
  const disk = fs.readFileSync(dbFile, 'utf8');
  assert.ok(!disk.includes('sol y mar 25') && !disk.includes(S.carmen), 'ni la clave ni la sesión se guardan en claro');
});

test('Entrar: mensaje igual exista o no la cuenta, y freno tras cinco fallos', async () => {
  const a = await no(401, null, 'POST', '/api/auth/entrar', { contact: '600111222', clave: 'no es esta' });
  const b = await no(401, null, 'POST', '/api/auth/entrar', { contact: '600000000', clave: 'no es esta' });
  assert.equal(a.error, b.error);
  assert.ok((await ok(null, 'POST', '/api/auth/entrar', { contact: '+34 600 111 222', clave: 'sol y mar 25' })).token);
  for (let i = 0; i < 5; i++) await no(401, null, 'POST', '/api/auth/entrar', { contact: '611000111', clave: 'x' });
  await no(429, null, 'POST', '/api/auth/entrar', { contact: '611000111', clave: 'x' });
});

test('Invitar: precio obligatorio, el enlace enseña lo justo y nunca la dirección', async () => {
  await no(400, S.carmen, 'POST', '/api/homes', { alias: 'Peluquería Sol', kind: 'local', address: 'Calle Mayor 3', zoneId: 'otro' });
  S.home = (await ok(S.carmen, 'POST', '/api/homes', { alias: 'Peluquería Sol', kind: 'local', address: 'Calle Mayor 3, bajo', cp: '28901', zoneId: 'otro', town: 'Getafe', access: 'La llave está en el bar' })).home;
  assert.equal(S.home.zoneId, null); assert.equal(S.home.town, 'Getafe');
  await no(400, S.carmen, 'POST', '/api/invites', { homeId: S.home.id, name: 'Rosa' });
  await no(400, S.carmen, 'POST', '/api/invites', { name: 'Rosa', rateCents: 1400 });
  const i = await ok(S.carmen, 'POST', '/api/invites', { homeId: S.home.id, name: 'Rosa', rateCents: 1400 });
  S.invite = tokenOf(i.path);
  assert.match(i.text, /^Hola Rosa, soy Carmen\./);
  assert.ok(!fs.readFileSync(dbFile, 'utf8').includes(S.invite), 'el enlace no se guarda, solo su huella');
  const v = await ok(null, 'GET', `/api/invitation/${S.invite}`);
  assert.equal(v.from, 'Carmen'); assert.equal(v.place.name, 'Peluquería Sol'); assert.equal(v.rateCents, 1400);
  assert.ok(!/Mayor|28901|llave/.test(JSON.stringify(v)), 'sin dirección ni instrucciones de acceso');
  await no(410, null, 'GET', '/api/invitation/0000000000000000000000000000000000000000');
  assert.equal((await ok(S.carmen, 'GET', `/api/invitation/${S.invite}`)).mine, true);
  assert.equal((await no(409, S.carmen, 'POST', `/api/invitation/${S.invite}/join`, {})).code, 'mine');
  // Otro enlace para la misma invitación: el anterior deja de valer.
  const list = (await ok(S.carmen, 'GET', '/api/invites')).invites;
  assert.equal(list.length, 1);
  const again = await ok(S.carmen, 'POST', `/api/invites/${list[0].id}/link`);
  await no(410, null, 'GET', `/api/invitation/${S.invite}`);
  S.invite = tokenOf(again.path);
});

test('Quien limpia se une: dice sus horas y quedan conectadas, con perfil privado', async () => {
  const a = await ok(null, 'POST', '/api/auth/crear', { name: 'Rosa Gil', contact: 'rosa@correo.es', clave: 'girasol 2026', invite: S.invite });
  S.rosa = a.token;
  assert.equal(a.user.owner, false);
  assert.equal((await ok(S.rosa, 'GET', `/api/invitation/${S.invite}`)).needs.hours, true);
  await no(400, S.rosa, 'POST', `/api/invitation/${S.invite}/join`, {});
  const j = await ok(S.rosa, 'POST', `/api/invitation/${S.invite}/join`, { weekly: { days: [1, 2, 3, 4, 5], start: H(8), end: H(20) } });
  S.conv = j.conversationId; S.rel = j.relationId;
  assert.equal(j.user.activeMode, 'pro');
  await no(410, S.rosa, 'POST', `/api/invitation/${S.invite}/join`, {});
  const cv = await ok(S.carmen, 'GET', `/api/conversations/${S.conv}`);
  assert.equal(cv.now.linked, true); assert.equal(cv.now.direct, true); assert.equal(cv.now.relationId, S.rel); assert.equal(cv.now.published, true);
  assert.match(cv.messages[0].text, /podéis organizaros aquí/);
  S.profile = cv.profile.id;
  assert.equal((await ok(null, 'GET', '/api/featured?limit=20')).profiles.length, 0, 'un perfil privado no sale en ningún sitio');
  await no(404, null, 'GET', `/api/profiles/${S.profile}`);
  await ok(S.carmen, 'GET', `/api/profiles/${S.profile}`);
  await no(409, S.rosa, 'POST', '/api/pro/publish', {});
  // Desde el primer día se pueden pasar el teléfono.
  await ok(S.rosa, 'POST', `/api/conversations/${S.conv}/messages`, { text: 'Mi teléfono es 622 333 444' });
});

test('Semana propuesta desde el chat y aceptada sin tarjeta, al precio acordado', async () => {
  const mon = mondayOf(addDays(localParts(now()).date, 7)); S.mon = mon;
  const wk = await ok(S.rosa, 'GET', `/api/conversations/${S.conv}/week?from=${mon}`);
  assert.equal(wk.direct, true); assert.equal(wk.rateCents, 1400); assert.equal(wk.place, 'Peluquería Sol');
  assert.deepEqual(wk.days[0].free, [{ start: H(8), end: H(20) }]);
  const slots = [0, 2, 4].map((k) => ({ date: addDays(mon, k), start: H(9), dur: 150 }));
  await ok(S.rosa, 'POST', `/api/conversations/${S.conv}/proposals`, { spec: { type: 'list', slots }, tasks: ['habitual'] });
  const cv = await ok(S.carmen, 'GET', `/api/conversations/${S.conv}`), r = Object.values(cv.requests)[0];
  assert.equal(r.direct, true); assert.equal(r.version.totalCents, 3 * 3500); assert.equal(r.version.feeCents, 0);
  await ok(S.carmen, 'POST', `/api/requests/${r.id}/accept`, { version: r.version.v, expectedTotal: 10500 });
  S.req = r.id;
  const db = srv.store.db;
  S.visits = db.visits.map((v) => v.id);
  assert.equal(S.visits.length, 3); assert.ok(db.visits.every((v) => v.direct && v.status === 'confirmada'));
  assert.equal(db.payments.length, 0, 'no hay ningún cobro'); assert.equal(db.payouts.length, 0);
  const v = await ok(S.rosa, 'GET', `/api/visits/${S.visits[0]}`);
  assert.equal(v.home.address, 'Calle Mayor 3, bajo', 'quien va a limpiar ve la dirección exacta'); assert.equal(v.home.zone, 'Getafe'); assert.equal(v.place, 'Peluquería Sol');
  await no(409, S.carmen, 'POST', '/api/paymethods', { number: '4242424242424242' });
});

test('En un local, las tareas son las de un local y no se ofrece el alta de empleada de hogar', async () => {
  const P = await ok(S.carmen, 'GET', `/api/relations/${S.rel}/plan`), ids = P.items.map((x) => x.id);
  assert.ok(ids.includes('mesas') && ids.includes('papeleras') && !ids.includes('dormitorios') && !ids.includes('plancha'));
  const v = await ok(S.rosa, 'GET', `/api/visits/${S.visits[0]}`);
  assert.deepEqual(v.plan.tasks, ['banos', 'suelos', 'polvo', 'papeleras']);
  assert.deepEqual((await ok(S.carmen, 'GET', `/api/relations/${S.rel}`)).relation.places, { home: false, other: true });
});

test('Hecha la visita, se paga por Bizum: lo dice una y lo confirma la otra', async () => {
  goTo(S.mon, H(9)); await ok(S.rosa, 'POST', `/api/visits/${S.visits[0]}/event`, { type: 'empezar' });
  goTo(S.mon, H(11) + 30); await ok(S.rosa, 'POST', `/api/visits/${S.visits[0]}/event`, { type: 'terminar' });
  const mine = async () => { const e = (await ok(S.carmen, 'GET', '/api/client/overview')).regular[0]; return [e.todo?.visitId || null, e.dueCents]; };
  assert.deepEqual(await mine(), [S.visits[0], 0], 'primero, confirmar que todo ha ido bien');
  const c = await ok(S.carmen, 'POST', `/api/visits/${S.visits[0]}/confirm`, { expectedTotal: 3500 });
  assert.deepEqual(await mine(), [null, 3500], 'y después, pagarla');
  assert.equal(c.direct, true); assert.equal(c.due, true); assert.equal(c.cents, 3500);
  let e = await ok(S.rosa, 'GET', '/api/pro/earnings');
  assert.equal(e.totals.por_cobrar, 3500); assert.equal(e.totals.disponible, 0, 'lo que se paga entre ellas no es saldo de Chachat');
  await no(400, S.carmen, 'POST', `/api/relations/${S.rel}/pay`, { visitIds: [S.visits[0]], cents: 3500 });
  await ok(S.carmen, 'POST', `/api/relations/${S.rel}/pay`, { visitIds: [S.visits[0]], cents: 3500, how: 'bizum' });
  await no(409, S.carmen, 'POST', `/api/relations/${S.rel}/pay`, { visitIds: [S.visits[0]], cents: 3500, how: 'bizum' });
  const cv = await ok(S.rosa, 'GET', `/api/conversations/${S.conv}`), m = cv.messages.find((x) => x.kind === 'paid'), card = cv.cards[m.id];
  assert.equal(card.cents, 3500); assert.equal(card.canAnswer, true); assert.equal(card.how, 'bizum');
  await no(403, S.carmen, 'POST', `/api/relations/${S.rel}/pay/${card.batch}`, { action: 'recibido' });
  assert.equal((await ok(S.rosa, 'GET', '/api/pro/earnings')).totals.por_cobrar, 3500, 'decirlo no basta: falta que lo confirme quien cobra');
  await ok(S.rosa, 'POST', `/api/relations/${S.rel}/pay/${card.batch}`, { action: 'recibido', cents: 3500 });
  e = await ok(S.rosa, 'GET', '/api/pro/earnings');
  assert.equal(e.totals.por_cobrar, 0); assert.equal(e.totals.directo, 3500); assert.equal(e.totals.efectivo, 0, 'un Bizum no es efectivo');
  assert.equal(srv.store.db.payments.length + srv.store.db.payouts.length + srv.store.db.receipts.length, 0);
});

test('Dos visitas en un solo pago: el reparto suma exactamente lo dicho', async () => {
  for (const k of [2, 4]) {
    const id = S.visits[k / 2], d = addDays(S.mon, k);
    goTo(d, H(9)); await ok(S.rosa, 'POST', `/api/visits/${id}/event`, { type: 'empezar' });
    goTo(d, H(11) + 30); await ok(S.rosa, 'POST', `/api/visits/${id}/event`, { type: 'terminar' });
  }
  const due = await ok(S.carmen, 'GET', `/api/relations/${S.rel}/due`);
  assert.equal(due.totalCents, 7000); assert.equal(due.visits.length, 2);
  await ok(S.carmen, 'POST', `/api/relations/${S.rel}/pay`, { visitIds: due.visits.map((v) => v.id), cents: 7001, how: 'efectivo' });
  const wait = (await ok(S.rosa, 'GET', `/api/relations/${S.rel}/due`)).waiting;
  assert.equal(wait.length, 1); assert.equal(wait[0].cents, 7001);
  await ok(S.rosa, 'POST', `/api/relations/${S.rel}/pay/${wait[0].batch}`, { action: 'no_recibido' });
  assert.equal((await ok(S.carmen, 'GET', `/api/relations/${S.rel}/due`)).totalCents, 7000, 'si no lo ha recibido, sigue por pagar');
  await ok(S.rosa, 'POST', `/api/relations/${S.rel}/pay`, { visitIds: due.visits.map((v) => v.id), cents: 7001, how: 'efectivo' });
  assert.deepEqual(srv.store.db.visits.map((v) => v.cash.cents), [3500, 3500, 3501]);
  const month = await ok(S.carmen, 'GET', `/api/relations/${S.rel}/payments`);
  assert.equal(month.direct, true);
  assert.equal(month.periods.reduce((a, p) => a + p.paidCents, 0), 10501);
});

test('Sin confirmar, la visita se cierra sola pero nunca se cobra ni abre incidencias', async () => {
  const d = addDays(S.mon, 7);
  await ok(S.carmen, 'POST', `/api/conversations/${S.conv}/proposals`, { spec: { type: 'list', slots: [{ date: d, start: H(9), dur: 120 }, { date: addDays(d, 1), start: H(9), dur: 120 }] }, tasks: ['habitual'], homeId: S.home.id });
  const r = srv.store.db.requests.at(-1);
  assert.equal(r.homeId, S.home.id);
  await ok(S.rosa, 'POST', `/api/requests/${r.id}/accept`, {});
  const [a, b] = srv.store.db.visits.filter((v) => v.requestId === r.id).map((v) => v.id);
  const pre = await ok(S.carmen, 'POST', `/api/requests/${r.id}/cancel-dates`, { visitIds: [b], preview: true });
  assert.equal(pre.preview.feeCents, 0, 'cancelar no cuesta nada, ni con poco tiempo');
  await ok(S.carmen, 'POST', `/api/requests/${r.id}/cancel-dates`, { visitIds: [b], expectedFee: 0 });
  goTo(d, H(9)); await ok(S.rosa, 'POST', `/api/visits/${a}/event`, { type: 'empezar' });
  goTo(d, H(11)); await ok(S.rosa, 'POST', `/api/visits/${a}/event`, { type: 'terminar' });
  await no(409, S.carmen, 'POST', `/api/visits/${a}/help`, { reason: 'desacuerdo' });
  goTo(addDays(d, 6), H(12)); await ok(S.carmen, 'GET', '/api/me');
  const v = srv.store.db.visits.find((x) => x.id === a);
  assert.equal(v.status, 'completada'); assert.equal(v.billing, 'directo');
  assert.equal(srv.store.db.payments.length, 0); assert.equal(srv.store.db.incidents.length, 0);
  S.last = a;
});

test('Nadie más del grupo ve lo suyo', async () => {
  const i = await ok(S.rosa, 'POST', '/api/invites', { side: 'pro', name: 'Luis', rateCents: 1600 });
  const t = tokenOf(i.path);
  const l = await ok(null, 'POST', '/api/auth/crear', { name: 'Luis Mora', contact: '633444555', clave: 'mesa de roble', invite: t });
  S.luis = l.token;
  await no(400, S.luis, 'POST', `/api/invitation/${t}/join`, { home: { address: 'x' } });
  const j = await ok(S.luis, 'POST', `/api/invitation/${t}/join`, { home: { alias: 'Casa', address: 'Calle Luna 8, 2.º A', zoneId: 'chamberi' } });
  assert.notEqual(j.conversationId, S.conv); assert.equal(j.user.activeMode, 'client');
  for (const p of [`/api/conversations/${S.conv}`, `/api/conversations/${S.conv}/week`, `/api/visits/${S.last}`, `/api/requests/${S.req}`]) await no(403, S.luis, 'GET', p);
  for (const p of [`/api/relations/${S.rel}`, `/api/relations/${S.rel}/payments`, `/api/relations/${S.rel}/due`]) assert.ok([403, 404].includes((await call(S.luis, 'GET', p)).status), p);
  await no(403, S.luis, 'GET', '/api/grupo');
  const seen = JSON.stringify([await ok(S.luis, 'GET', '/api/me'), await ok(S.luis, 'GET', '/api/conversations'), await ok(S.luis, 'GET', '/api/relations'), await ok(S.luis, 'GET', `/api/profiles/${S.profile}`), await ok(S.luis, 'GET', `/api/conversations/${j.conversationId}/week`)]);
  assert.ok(!/Carmen|Peluquer|Mayor/.test(seen), 'Luis no puede saber que Rosa va a la peluquería');
  // Rosa trabaja con los dos y ve cada sitio con su nombre.
  const names = (await ok(S.rosa, 'GET', '/api/relations')).relations.map((r) => r.title).sort();
  assert.deepEqual(names, ['Casa de Luis', 'Peluquería Sol']);
});

test('Fotos del chat: la conversación llega ligera y la foto solo la abren las dos', async () => {
  const image = `data:image/png;base64,${'A'.repeat(4000)}`;
  const sent = await ok(S.rosa, 'POST', `/api/conversations/${S.conv}/messages`, { image, text: '' });
  assert.equal(sent.message.image, null);
  const cv = await ok(S.carmen, 'GET', `/api/conversations/${S.conv}`);
  assert.ok(!JSON.stringify(cv).includes('AAAAAAAA'));
  assert.equal((await ok(S.carmen, 'GET', `/api/messages/${sent.message.id}/media`)).src, image);
  await no(403, S.luis, 'GET', `/api/messages/${sent.message.id}/media`);
});

test('Los datos siguen ahí al reiniciar el servidor, y las sesiones también', async () => {
  const before = await ok(S.carmen, 'GET', `/api/relations/${S.rel}/payments`);
  await stop(); await start();
  assert.deepEqual((await ok(S.carmen, 'GET', `/api/relations/${S.rel}/payments`)).periods, before.periods);
  await ok(S.rosa, 'GET', '/api/me');
});

test('Dejarlo: no con visitas pendientes; los pagos se conservan y otra invitación lo reabre', async () => {
  const d = addDays(mondayOf(localParts(now()).date), 14);
  await ok(S.carmen, 'POST', `/api/conversations/${S.conv}/proposals`, { spec: { type: 'list', slots: [{ date: d, start: H(9), dur: 120 }] }, tasks: ['habitual'] });
  const r = srv.store.db.requests.at(-1);
  await ok(S.rosa, 'POST', `/api/requests/${r.id}/accept`, {});
  await no(409, S.carmen, 'POST', `/api/relations/${S.rel}/end`, {});
  await ok(S.carmen, 'POST', `/api/requests/${r.id}/cancel-dates`, { visitIds: srv.store.db.visits.filter((v) => v.requestId === r.id).map((v) => v.id) });
  await ok(S.carmen, 'POST', `/api/relations/${S.rel}/end`, {});
  await no(409, S.carmen, 'POST', `/api/conversations/${S.conv}/proposals`, { spec: { type: 'list', slots: [{ date: addDays(d, 1), start: H(9), dur: 120 }] }, tasks: ['habitual'] });
  assert.equal((await ok(S.carmen, 'GET', `/api/relations/${S.rel}/payments`)).periods.reduce((a, p) => a + p.paidCents, 0), 10501);
  const i = await ok(S.carmen, 'POST', '/api/invites', { homeId: S.home.id, name: 'Rosa', rateCents: 1500 });
  assert.equal((await ok(S.rosa, 'GET', `/api/invitation/${tokenOf(i.path)}`)).needs.hours, false, 'sus horas ya están puestas');
  assert.equal((await ok(S.rosa, 'POST', `/api/invitation/${tokenOf(i.path)}/join`, {})).conversationId, S.conv, 'vuelven a la misma conversación');
  assert.equal((await ok(S.carmen, 'GET', `/api/conversations/${S.conv}/week`)).rateCents, 1500);
});

test('La casa que ella ya llevaba en su agenda: se pasa aquí sin duplicarse', async () => {
  const mon = mondayOf(addDays(localParts(now()).date, 7));
  const h = (await ok(S.rosa, 'POST', '/api/pro/homes', { name: 'Casa de Pilar', zoneId: 'chamberi', priceCents: 4500, schedule: { freq: 'weekly', startDate: mon, days: [2, 5], start: H(16), dur: 180 } })).home;
  const i = await ok(S.rosa, 'POST', '/api/invites', { proHomeId: h.id, name: 'Pilar', rateCents: 1500 }), t = tokenOf(i.path);
  assert.ok(!JSON.stringify(await ok(null, 'GET', `/api/invitation/${t}`)).includes('Casa de Pilar'), 'el nombre de su agenda es solo suyo');
  const p = await ok(null, 'POST', '/api/auth/crear', { name: 'Pilar Vega', contact: '655000111', clave: 'jarron azul', invite: t });
  const j = await ok(p.token, 'POST', `/api/invitation/${t}/join`, { home: { alias: 'Casa', address: 'Calle Sol 1, 1.º', zoneId: 'chamberi' } });
  const wk = await ok(S.rosa, 'GET', `/api/conversations/${j.conversationId}/week?from=${mon}`);
  assert.deepEqual(wk.usual, [{ date: addDays(mon, 1), start: H(16), dur: 180 }, { date: addDays(mon, 4), start: H(16), dur: 180 }]);
  assert.equal(wk.usualDur, 180);
  const cv = await ok(S.rosa, 'GET', `/api/conversations/${j.conversationId}`);
  assert.equal(cv.now.usual.length, 2, 'se ofrece pasarlas, no se propone nada solo');
  assert.equal(srv.store.db.requests.filter((r) => r.conversationId === j.conversationId).length, 0);
  // Para otra casa esa hora sigue ocupada; para la suya, no.
  await no(409, S.rosa, 'POST', `/api/conversations/${S.conv}/proposals`, { spec: { type: 'list', slots: [wk.usual[0]] }, tasks: ['habitual'] });
  await ok(S.rosa, 'POST', `/api/conversations/${j.conversationId}/proposals`, { spec: { type: 'list', slots: wk.usual }, tasks: ['habitual'] });
  await ok(p.token, 'POST', `/api/requests/${srv.store.db.requests.at(-1).id}/accept`, {});
  const day = await ok(S.rosa, 'GET', `/api/pro/agenda?from=${addDays(mon, 1)}&days=8`);
  const items = (k) => day.days[k].items.map((x) => [x.kind, x.place || x.name]);
  assert.deepEqual(items(0), [['chachat', 'Casa de Pilar']], 'la semana organizada sale una sola vez');
  assert.deepEqual(items(7), [['externa', 'Casa de Pilar']], 'la siguiente sigue apuntada hasta que se organice');
});

test('Claves olvidadas: enlace de un solo uso, y la llave de rescate solo para la primera cuenta', async () => {
  const people = (await ok(S.carmen, 'GET', '/api/grupo')).people, rosa = people.find((p) => p.name === 'Rosa Gil');
  assert.ok(!JSON.stringify(people).includes('correo'), 'la lista no enseña contactos');
  await no(403, S.rosa, 'POST', `/api/grupo/${rosa.id}/clave`);
  const p = tokenOf((await ok(S.carmen, 'POST', `/api/grupo/${rosa.id}/clave`)).path);
  assert.deepEqual(await ok(null, 'GET', `/api/clave/${p}`), { ok: true, name: 'Rosa' });
  const n = await ok(null, 'POST', `/api/clave/${p}`, { clave: 'amapola 2027' });
  await no(401, S.rosa, 'GET', '/api/conversations'); // la sesión de antes se cierra
  S.rosa = n.token;
  await no(410, null, 'POST', `/api/clave/${p}`, { clave: 'otra vez 2027' });
  await no(401, null, 'POST', '/api/auth/entrar', { contact: 'rosa@correo.es', clave: 'girasol 2026' });
  await ok(null, 'POST', '/api/auth/entrar', { contact: 'rosa@correo.es', clave: 'amapola 2027' });
  await no(400, S.rosa, 'POST', '/api/me/clave', { actual: 'no es', nueva: 'nueva clave 1' });
  await ok(S.rosa, 'POST', '/api/me/clave', { actual: 'amapola 2027', nueva: 'nueva clave 1' });
  await ok(S.rosa, 'GET', '/api/me');
  const g = await ok(null, 'POST', '/api/clave/llave-de-rescate-muy-larga', { clave: 'carmen vuelve 1' });
  assert.equal(g.user.owner, true); S.carmen = g.token;
  await no(410, null, 'POST', '/api/clave/llave-de-rescate-muy-larga', { clave: 'carmen vuelve 2' });
  // Quitar el acceso cierra sus sesiones y no borra nada.
  await ok(S.carmen, 'POST', `/api/grupo/${people.find((x) => x.name === 'Luis Mora').id}/acceso`, { on: false });
  await no(401, S.luis, 'GET', '/api/conversations');
  await no(401, null, 'POST', '/api/auth/entrar', { contact: '633444555', clave: 'mesa de roble' });
});

test('Cabeceras: nada de otras webs, sin referencia y sin incrustarse', async () => {
  const r = await fetch(`${base}/unirse/abc`);
  assert.equal(r.status, 200);
  assert.equal(r.headers.get('referrer-policy'), 'no-referrer');
  assert.match(r.headers.get('content-security-policy'), /script-src 'self';/);
  assert.ok(!/<script>/.test(await r.text()), 'sin código en línea: la política no rompe la página');
  assert.equal((await fetch(`${base}/%E0%A4%A`)).status, 400);
});

test('Quien limpia tiene su lado de la app desde que crea la cuenta, sin publicarse', async () => {
  const i = await ok(S.carmen, 'POST', '/api/invites', { homeId: S.home.id, name: 'Luz', rateCents: 1300 });
  const luz = (await ok(null, 'POST', '/api/auth/crear', { name: 'Luz Mora', contact: 'luz@correo.es', clave: 'nubes de abril', invite: tokenOf(i.path) })).token;
  const e = await ok(luz, 'POST', '/api/pro/enable');
  assert.equal(e.profile.status, 'privado'); assert.equal(e.user.activeMode, 'pro');
  assert.equal((await ok(luz, 'GET', '/api/invites')).rateCents, null, 'el precio no se inventa');
  await ok(luz, 'GET', '/api/pro/homes');
  await ok(luz, 'POST', `/api/invitation/${tokenOf(i.path)}/join`, { weekly: { days: [1], start: H(9), end: H(14) } });
  const p = srv.store.db.profiles.find((x) => x.id === e.profile.id);
  assert.equal(p.rateCents, 1300); assert.ok(p.services.length > 3); assert.equal(p.status, 'privado');
});
