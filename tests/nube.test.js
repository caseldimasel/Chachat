// El almacén por filas (el que usa el servidor en Cloudflare), probado con el SQLite de Node:
// guarda exactamente lo mismo que hay en memoria, escribe solo lo que cambia y nunca deja nada a medias.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHandler } from '../server/api.js';
import { createRowStore } from '../server/filas.js';
import { SECURITY } from '../server/http.js';
import { uid } from '../server/uid.js';

const { DatabaseSync } = await import('node:sqlite');
const open = (sq, broken = {}) => createRowStore({
  run: (q, ...v) => { if (broken.on && /^INSERT/.test(q)) throw new Error('disco lleno'); const s = sq.prepare(q); return /^SELECT/.test(q) ? s.all(...v) : (s.run(...v), []); },
  tx: (f) => { sq.exec('BEGIN'); try { const r = f(); sq.exec('COMMIT'); return r; } catch (e) { sq.exec('ROLLBACK'); throw e; } },
});
const copy = (x) => JSON.parse(JSON.stringify(x));
const PNG = 'data:image/png;base64,' + 'iVBORw0KGgo'.repeat(60000).slice(0, 640000);

test('Lista, mapa y valor vuelven igual y en el mismo orden, también al insertar, borrar y mover', () => {
  const sq = new DatabaseSync(':memory:'), a = open(sq);
  assert.equal(a.load(), null);
  a.db = { meta: { schema: 5 }, visits: [], sessions: {}, plain: ['a', 'b'], none: null, n: 3 };
  a.save();
  const same = (why) => { a.save(); assert.deepEqual(open(sq).load(), copy(a.db), why); };
  same('vacío');
  for (let i = 0; i < 6; i++) a.db.visits.push({ id: `v${i}`, i });
  same('añadir al final');
  a.db.visits.unshift({ id: 'x' }); same('al principio');
  a.db.visits.splice(3, 0, { id: 'y' }); same('en medio');
  a.db.visits.splice(1, 2); same('borrar');
  a.db.visits.reverse(); same('dar la vuelta');
  for (let i = 0; i < 80; i++) a.db.visits.splice(1, 0, { id: `z${i}` });
  same('muchas veces en el mismo hueco');
  a.db.visits.push({ sinId: true }); same('un elemento sin id no rompe nada');
  a.db.visits.pop(); same('y vuelve a ir por filas');
  a.db.sessions.k1 = { userId: 'u' }; a.db.sessions.k2 = { userId: 'w' }; same('mapa'); delete a.db.sessions.k1; same('mapa sin una clave');
  a.db.big = 'ñ'.repeat(1_300_000); same('un texto más grande que una fila'); a.db.big = 'corto'; same('y otra vez corto');
  delete a.db.plain; same('colección que desaparece');
});

test('Solo se escribe lo que cambia', () => {
  const s = open(new DatabaseSync(':memory:')); s.load();
  s.db = { visits: Array.from({ length: 500 }, (_, i) => ({ id: `v${i}`, i })) }; s.save();
  let w = s.stats.writes; s.save(); assert.equal(s.stats.writes, w, 'sin cambios no se escribe nada');
  s.db.visits[250].i = 'otro'; s.save(); assert.equal(s.stats.writes, w + 1);
  w = s.stats.writes; s.db.visits.push({ id: 'n' }); s.save(); assert.equal(s.stats.writes, w + 1);
});

test('Si no se puede guardar, se vuelve a lo último guardado y se avisa', () => {
  const sq = new DatabaseSync(':memory:'), broken = {}, s = open(sq, broken); s.load();
  s.db = { visits: [{ id: 'v1', ok: 1 }] }; s.save();
  broken.on = true; s.db.visits[0].ok = 2; s.db.visits.push({ id: 'v2' });
  assert.throws(() => s.save(), /disco lleno/);
  assert.deepEqual(s.db, { visits: [{ id: 'v1', ok: 1 }] });
  broken.on = false; s.db.visits.push({ id: 'v3' }); s.save();
  assert.deepEqual(open(sq).load(), { visits: [{ id: 'v1', ok: 1 }, { id: 'v3' }] });
});

test('La aplicación entera funciona sobre filas: lo guardado es siempre igual que lo que hay en memoria', async () => {
  const sq = new DatabaseSync(':memory:'), s = open(sq), h = createHandler(s, { seed: true });
  const call = async (t, m, p, b) => { const r = await h(m, p, t ? { authorization: `Bearer ${t}` } : {}, b, {}); assert.deepEqual(open(sq).load(), copy(s.db), `${m} ${p}`); return r; };
  const enter = async (id) => { const contact = s.db.users.find((u) => u.id === id).contact, r = await call(null, 'POST', '/api/auth/start', { contact }); return (await call(null, 'POST', '/api/auth/verify', { contact, code: r.json.testCode })).json.token; };
  const client = await enter('u_marina'), pro = await enter('u_ana');
  await call(client, 'POST', '/api/conversations', { profileId: 'ana' });
  const conv = s.db.conversations.find((x) => x.clientId === 'u_marina' && x.profileId === 'ana');
  assert.ok(client && pro);
  for (const p of ['/api/me', '/api/conversations', `/api/conversations/${conv.id}`, '/api/client/overview', '/api/bookings']) assert.equal((await call(client, 'GET', p)).status, 200, p);
  for (const p of ['/api/pro/today', '/api/pro/homes', '/api/pro/earnings']) assert.equal((await call(pro, 'GET', p)).status, 200, p);
  // Una foto no se queda en memoria ni en la fila del mensaje, y se ve igual al pedirla, también tras reiniciar.
  const sent = await call(client, 'POST', `/api/conversations/${conv.id}/messages`, { text: '', image: PNG });
  assert.equal(sent.status, 200);
  assert.ok(JSON.stringify(s.db).length < 5e6 && !JSON.stringify(s.db.messages).includes('iVBORw0KGgoiVBOR'));
  const h2 = createHandler(open(sq), { seed: true });
  assert.equal((await h2('GET', `/api/messages/${sent.json.message.id}/media`, { authorization: `Bearer ${pro}` }, null, {})).json.src, PNG);
  const other = s.db.users.find((u) => !['u_marina', 'u_ana'].includes(u.id) && u.contact && !u.roles.includes('support')), t3 = await enter(other.id);
  assert.notEqual((await call(t3, 'GET', `/api/messages/${sent.json.message.id}/media`)).status, 200, 'nadie más la ve');
});

test('Un fallo inesperado no deja nada a medias', async () => {
  const s = open(new DatabaseSync(':memory:')), h = createHandler(s, { seed: true }), users = s.db.users.length, visits = s.db.visits.length;
  s.db.users.push({ id: 'a-medias' }); s.db.visits = null; // como si algo se hubiera roto por el camino
  const err = console.error; console.error = () => {};
  const r = await h('GET', '/api/config', {}, null, {}); console.error = err;
  assert.equal(r.status, 500);
  assert.equal(s.db.users.length, users); assert.equal(s.db.visits.length, visits);
  assert.equal((await h('GET', '/api/config', {}, null, {})).status, 200, 'y sigue funcionando');
});

test('Los identificadores no se repiten aunque el servidor se reinicie', () => {
  const l = Array.from({ length: 20000 }, () => uid('x'));
  assert.equal(new Set(l).size, l.length); assert.ok(l.every((x) => /^x_[0-9a-z]{14}$/.test(x)), l[0]);
});

test('Las cabeceras de seguridad de los archivos en Cloudflare son las mismas que en Node', () => {
  const t = fs.readFileSync(new URL('../public/_headers', import.meta.url), 'utf8');
  for (const [k, v] of Object.entries(SECURITY)) assert.ok(t.includes(`  ${k}: ${v}\n`), k);
});
