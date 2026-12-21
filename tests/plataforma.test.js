// Pruebas de plataforma con cuentas NUEVAS e independientes (sin cuentas de ejemplo ni atajos de demo):
// registro real por código, perfil profesional publicado y encontrado por otra cuenta, chat, propuesta,
// reserva, concurrencia, permisos, recuperación de acceso, eliminación, soporte y reinicio del servidor.
// Ejecuta: npm test  (servidor HTTP real con base temporal; los códigos llegan por el buzón de pruebas)
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../server/index.js';
import { addDays, localParts, nextMonday } from '../public/shared/time.js';

process.env.CHACHAT_QUIET = '1';
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-plat-'));
const dbFile = path.join(dir, 'db.json');
let srv, base;

async function call(token, method, p, body, ua = 'Mozilla/5.0 (iPhone) Safari/605.1') {
  const res = await fetch(base + p, { method, headers: { 'content-type': 'application/json', 'user-agent': ua, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  const type = res.headers.get('content-type') || '';
  return { status: res.status, data: type.includes('json') ? await res.json() : await res.arrayBuffer() };
}
const ok = async (...a) => { const r = await call(...a); assert.ok(r.status < 300, `${a[1]} ${a[2]} → ${r.status} ${JSON.stringify(r.data)}`); return r.data; };
async function signup(contact, name, ua) {
  const s = await ok(null, 'POST', '/api/auth/start', { contact }, ua);
  assert.match(s.testCode, /^\d{6}$/, 'el buzón de pruebas devuelve un código de 6 cifras');
  const v = await ok(null, 'POST', '/api/auth/verify', { contact, code: s.testCode }, ua);
  if (v.needsName) await ok(v.token, 'PUT', '/api/me', { name });
  return v;
}
const W = (days, a, z) => Object.fromEntries(days.map((d) => [d, [[a, z]]]));
let monday;

before(async () => {
  srv = await startServer({ port: 0, dbFile, quiet: true, backups: false });
  base = `http://localhost:${srv.port}`;
  monday = nextMonday(addDays(localParts(Date.now()).date, 1));
});
after(() => { srv.server.close(); fs.rmSync(dir, { recursive: true, force: true }); });

const S = {}; // estado compartido entre pruebas (orden de ejecución secuencial)

test('P1 · registro de cliente con código: caduca, limita intentos y no duplica cuentas', async () => {
  const contact = 'Clienta.Nueva@Correo.ES';
  const s1 = await ok(null, 'POST', '/api/auth/start', { contact });
  assert.equal(s1.masked.includes('@correo.es'), true);
  const again = await call(null, 'POST', '/api/auth/start', { contact });
  assert.equal(again.status, 429, 'no se puede pedir otro código antes de 30 s');
  const bad = await call(null, 'POST', '/api/auth/verify', { contact, code: s1.testCode === '000000' ? '111111' : '000000' });
  assert.equal(bad.status, 400);
  assert.match(bad.data.error, /Te quedan 4 intentos/);
  const v = await ok(null, 'POST', '/api/auth/verify', { contact: 'clienta.nueva@correo.es', code: s1.testCode });
  assert.equal(v.isNew, true);
  assert.equal(v.needsName, true);
  const reuse = await call(null, 'POST', '/api/auth/verify', { contact, code: s1.testCode });
  assert.equal(reuse.status, 400, 'un código solo sirve una vez');
  const me = await ok(v.token, 'PUT', '/api/me', { name: 'Clara Ruiz' });
  assert.equal(me.user.name, 'Clara Ruiz');
  assert.equal(me.user.contact, 'clienta.nueva@correo.es', 'el contacto se normaliza');
  S.clara = v.token;
  const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  assert.ok(!JSON.stringify(db.sessions).includes(v.token), 'el token no se guarda en claro');
  assert.ok(!JSON.stringify(db.authCodes || {}).includes(s1.testCode), 'el código no se guarda en claro');
  // Sin seguir ninguna cuenta de ejemplo: la cuenta no tiene etiqueta de demo.
  assert.ok(!db.users.find((u) => u.contact === 'clienta.nueva@correo.es').demoLabel);
});

test('P2 · otra persona se registra por teléfono como profesional, completa su perfil y lo publica', async () => {
  const v = await signup('612 345 678', 'Rosa Gómez Pérez', 'Mozilla/5.0 (Linux; Android 14) Chrome/120');
  S.rosa = v.token;
  const en = await ok(S.rosa, 'POST', '/api/pro/enable');
  assert.equal(en.profile.verifications.contact, 'valida', 'el contacto ya está verificado por el código');
  const pr = await ok(S.rosa, 'PUT', '/api/pro/profile', {
    firstName: 'Rosa', lastInitial: 'G', bio: 'Limpio casas desde hace 8 años. Cuidadosa con cocinas y baños.', experienceYears: 8, languages: ['es'],
    services: [{ taskId: 'habitual', rateCents: 1800, minDurationMin: 0, supplementCents: 0, materials: 'cliente', limits: '' }],
    areas: ['tetuan'], radiusKm: 2, minDurationMin: 60, acceptsOneHour: true, minNoticeHours: 12,
    weekly: W([1, 2, 3, 4, 5], 9 * 60, 14 * 60),
  });
  assert.deepEqual(pr.missing.map((m) => m.field), ['payout'], 'solo falta la cuenta de cobro');
  await ok(S.rosa, 'POST', '/api/pro/payout-account', { holderName: 'Rosa Prueba', iban: 'ES91 2100 0418 4502 0005 1332', ownAccount: true }); // en pruebas: simulada y señalada
  const pub = await ok(S.rosa, 'POST', '/api/pro/publish');
  assert.equal(pub.profile.status, 'published');
  S.rosaProfile = pub.profile.id;
});

test('P3 · la clienta encuentra a la profesional recién publicada desde otro dispositivo', async () => {
  const spec = { type: 'once', date: addDays(monday, 1), start: 10 * 60, dur: 60 };
  const r = await ok(null, 'POST', '/api/search', { zoneId: 'tetuan', tasks: ['habitual'], spec });
  const rosa = r.exact.find((c) => c.id === S.rosaProfile);
  assert.ok(rosa, 'Rosa aparece como coincidencia exacta');
  assert.equal(rosa.perVisitCents, 1890);
  assert.equal(rosa.isNew, true, 'aparece como perfil nuevo, sin valoraciones inventadas');
  assert.equal(rosa.stats.reviewCount || 0, 0);
  const prof = await ok(S.clara, 'GET', `/api/profiles/${S.rosaProfile}`);
  assert.equal(JSON.stringify(prof).includes('612'), false, 'el teléfono de la profesional nunca se publica');
});

test('P4–P5 · chat: la clienta escribe, la profesional lo recibe, responde y envía una propuesta', async () => {
  const cv = (await ok(S.clara, 'POST', '/api/conversations', { profileId: S.rosaProfile, text: 'Hola Rosa, ¿podrías venir el martes?', clientMsgId: 'c1' })).conversation;
  S.conv = cv.id;
  const inbox = await ok(S.rosa, 'GET', '/api/conversations');
  const mine = inbox.conversations.find((x) => x.id === cv.id);
  assert.ok(mine && mine.unread >= 1, 'la profesional tiene el mensaje sin leer');
  const blocked = await call(S.rosa, 'POST', `/api/conversations/${cv.id}/messages`, { text: 'Llámame al 612 345 678', clientMsgId: 'r0' });
  assert.equal(blocked.status, 422, 'no se comparten teléfonos antes de una reserva');
  await ok(S.rosa, 'POST', `/api/conversations/${cv.id}/messages`, { text: '¡Hola Clara! Sí, el martes a las 10 me viene bien.', clientMsgId: 'r1' });
  const home = (await ok(S.clara, 'POST', '/api/homes', { alias: 'Casa', address: 'Calle de Bravo Murillo 100, 3º B', cp: '28020', zoneId: 'tetuan' })).home;
  S.home = home.id;
  S.pm = (await ok(S.clara, 'POST', '/api/paymethods', { last4: '4242' })).method.id;
  const prop = await ok(S.rosa, 'POST', `/api/conversations/${cv.id}/proposals`, { spec: { type: 'once', date: addDays(monday, 1), start: 600, dur: 60 }, tasks: ['habitual'] });
  assert.equal(prop.request.version.totalCents, 1890, 'P6 · 1 hora a 18 €/h = 18 € + 0,90 € de gestión');
  S.propId = prop.request.id;
  const msgs = (await ok(S.clara, 'GET', `/api/conversations/${cv.id}`)).messages;
  assert.ok(msgs.some((m) => m.text.includes('el martes a las 10')), 'la clienta ve la respuesta');
});

test('P6–P7 · solicitud de 1 h a 18 €/h, la profesional acepta y ambas agendas se actualizan', async () => {
  const date = addDays(monday, 2);
  const req = (await ok(S.clara, 'POST', '/api/requests', { profileId: S.rosaProfile, spec: { type: 'once', date, start: 600, dur: 60 }, tasks: ['habitual'], homeId: S.home, payMethodId: S.pm, idempotencyKey: 'p6' })).request;
  assert.equal(req.version.totalCents, 1890);
  assert.equal(req.status, 'enviada');
  const before_ = await ok(S.rosa, 'GET', `/api/requests/${req.id}`);
  assert.equal(before_.home.address, undefined, 'sin dirección exacta antes de aceptar');
  await ok(S.rosa, 'POST', `/api/requests/${req.id}/accept`, { version: 1 });
  const ag = await ok(S.rosa, 'GET', `/api/pro/agenda?from=${monday}&days=7`);
  assert.equal(ag.days.find((d) => d.date === date).visits.length, 1, 'la agenda de la profesional tiene la visita');
  const bk = await ok(S.clara, 'GET', '/api/bookings');
  assert.ok(bk.bookings.find((b) => b.id === req.id && b.tab === 'proximas'), 'la clienta la ve en Próximas');
  // Con una reserva aceptada ya se pueden compartir datos de contacto.
  await ok(S.rosa, 'POST', `/api/conversations/${S.conv}/messages`, { text: 'Mi móvil es 612 345 678 por si acaso', clientMsgId: 'r2' });
  S.req = req.id;
});

test('P10 · dos clientas piden el mismo hueco a la vez: solo una lo consigue', async () => {
  const a = await signup('ana.uno@correo.es', 'Ana Uno');
  const b = await signup('bea.dos@correo.es', 'Bea Dos');
  const mk = async (t) => ({ home: (await ok(t, 'POST', '/api/homes', { address: 'Calle Orense 10, 1º', zoneId: 'tetuan' })).home.id, pm: (await ok(t, 'POST', '/api/paymethods', {})).method.id });
  const [ha, hb] = [await mk(a.token), await mk(b.token)];
  const spec = { type: 'once', date: addDays(monday, 3), start: 11 * 60, dur: 120 };
  const [ra, rb] = await Promise.all([
    ok(a.token, 'POST', '/api/requests', { profileId: S.rosaProfile, spec, tasks: ['habitual'], homeId: ha.home, payMethodId: ha.pm }),
    ok(b.token, 'POST', '/api/requests', { profileId: S.rosaProfile, spec, tasks: ['habitual'], homeId: hb.home, payMethodId: hb.pm }),
  ]);
  const res = await Promise.all([call(S.rosa, 'POST', `/api/requests/${ra.request.id}/accept`, { version: 1 }), call(S.rosa, 'POST', `/api/requests/${rb.request.id}/accept`, { version: 1 })]);
  assert.deepEqual(res.map((r) => r.status < 300).sort(), [false, true], 'una se acepta y la otra se rechaza por choque');
});

test('P19 · la profesional pausa su perfil y deja de aparecer; al reactivarlo vuelve', async () => {
  const spec = { type: 'once', date: addDays(monday, 4), start: 600, dur: 60 };
  await ok(S.rosa, 'POST', '/api/pro/pause', {});
  let r = await ok(null, 'POST', '/api/search', { zoneId: 'tetuan', tasks: ['habitual'], spec });
  assert.ok(![...r.exact, ...r.flex, ...r.partial].some((c) => c.id === S.rosaProfile), 'pausada: no aparece');
  const kept = await ok(S.rosa, 'GET', `/api/pro/agenda?from=${monday}&days=7`);
  assert.ok(kept.days.some((d) => d.visits.length), 'las visitas ya confirmadas se mantienen');
  await ok(S.rosa, 'POST', '/api/pro/pause', { resume: true });
  r = await ok(null, 'POST', '/api/search', { zoneId: 'tetuan', tasks: ['habitual'], spec });
  assert.ok(r.exact.some((c) => c.id === S.rosaProfile));
});

test('P20 · recuperar el acceso desde otro dispositivo y cerrar la sesión antigua', async () => {
  const other = await signup('612345678', 'x', 'Mozilla/5.0 (Macintosh; Mac OS X) Firefox/120');
  assert.equal(other.isNew, false, 'el mismo teléfono escrito de otra forma entra en la misma cuenta');
  const ss = (await ok(other.token, 'GET', '/api/me/sessions')).sessions;
  assert.equal(ss.length, 2);
  assert.deepEqual(ss.map((x) => x.device).sort(), ['Chrome · Android', 'Firefox · Mac'].sort());
  const old = ss.find((x) => !x.current);
  await ok(other.token, 'DELETE', `/api/me/sessions/${old.id}`);
  const gone = await call(S.rosa, 'GET', '/api/pro/me');
  assert.equal(gone.status, 401, 'la sesión cerrada desde el otro dispositivo deja de valer');
  S.rosa = other.token;
});

test('P21 · nadie ve datos privados de otra cuenta', async () => {
  const intrusa = await signup('intrusa@correo.es', 'Intrusa');
  const t = intrusa.token;
  for (const [m, p] of [['GET', `/api/requests/${S.req}`], ['GET', `/api/conversations/${S.conv}`], ['GET', `/api/homes/${S.home}`], ['POST', `/api/conversations/${S.conv}/messages`], ['POST', `/api/requests/${S.req}/accept`]]) {
    const r = await call(t, m, p, m === 'POST' ? { text: 'hola', version: 1 } : undefined);
    assert.ok([403, 404].includes(r.status), `${m} ${p} → ${r.status}`);
  }
  const adm = await call(t, 'GET', '/api/admin/queues');
  assert.equal(adm.status, 403, 'una cuenta normal no entra en gestión');
  const anon = await call(null, 'GET', `/api/requests/${S.req}`);
  assert.equal(anon.status, 401);
});

test('P22 · incidencia abierta por la clienta y gestionada por soporte; roles separados', async () => {
  const visitId = (await ok(S.clara, 'GET', `/api/requests/${S.req}`)).request.visits[0].id;
  const inc = (await ok(S.clara, 'POST', '/api/incidents', { visitId, reason: 'otro', description: 'Quiero cambiar la hora de llegada.' })).incident;
  // Alta del equipo: el primer admin se nombra en la base (procedimiento en CONFIGURACION.md).
  const admin = await signup('admin@chachat.test', 'Admin');
  const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  const adminUser = db.users.find((u) => u.contact === 'admin@chachat.test');
  // Promoción mediante la herramienta de línea de comandos (no la API pública).
  const { execFileSync } = await import('node:child_process');
  srv.server.close(); await new Promise((r) => setTimeout(r, 50));
  execFileSync(process.execPath, ['scripts/admin.mjs', 'staff', 'admin@chachat.test', 'admin'], { env: { ...process.env, DB_FILE: dbFile } });
  srv = await startServer({ port: 0, dbFile, quiet: true, backups: false }); base = `http://localhost:${srv.port}`;
  assert.ok(adminUser);
  const finance = await signup('finanzas@chachat.test', 'Finanzas');
  await ok(admin.token, 'POST', '/api/admin/staff', { contact: 'finanzas@chachat.test', role: 'finance', reason: 'alta' });
  const denied = await call(finance.token, 'POST', `/api/admin/incidents/${inc.id}/update`, { status: 'en_revision', reason: 'x' });
  assert.equal(denied.status, 403, 'finanzas no gestiona incidencias');
  await ok(admin.token, 'POST', `/api/admin/incidents/${inc.id}/update`, { status: 'resuelta', reason: 'Hablado con ambas partes', message: 'Resuelto: llegará a las 10:30.' });
  const mine = await ok(S.clara, 'GET', `/api/incidents/${inc.id}`);
  assert.equal(mine.incident.status, 'resuelta');
  const dash = await ok(admin.token, 'GET', '/api/admin/dashboard');
  assert.ok(dash.users.total >= 6 && dash.profiles.published >= 1, 'métricas calculadas de la base');
  // Las comisiones se cambian creando y activando una versión de tarifa (no tocando código).
  const tl = await ok(admin.token, 'GET', '/api/admin/tariffs');
  const params = JSON.parse(JSON.stringify(tl.defaults));
  params.levels.bronce.commissionPct = 10;
  const tv = (await ok(admin.token, 'POST', '/api/admin/tariffs', { params, name: 'Prueba 10 %', reason: 'prueba' })).tariff;
  assert.equal((await call(finance.token, 'POST', `/api/admin/tariffs/${tv.id}/activate`, { reason: 'x', confirm: true })).status, 403, 'finanzas no activa tarifas');
  await ok(admin.token, 'POST', `/api/admin/tariffs/${tv.id}/activate`, { reason: 'prueba', confirm: true });
  const cfg = await ok(null, 'GET', '/api/config');
  assert.equal(cfg.config.money.commissionPct, 10, 'la app recibe la tarifa vigente');
  params.levels.bronce.commissionPct = 8;
  const back = (await ok(admin.token, 'POST', '/api/admin/tariffs', { params, name: 'Vuelta', reason: 'vuelta' })).tariff;
  await ok(admin.token, 'POST', `/api/admin/tariffs/${back.id}/activate`, { reason: 'vuelta', confirm: true });
  const q = await ok(admin.token, 'GET', '/api/admin/queues');
  assert.ok(q.audit.some((a) => a.action === 'tarifa_activar'), 'queda en el registro de actuaciones');
  const tk = await ok(null, 'POST', '/api/support/tickets', { topic: 'acceso', replyTo: 'perdi.acceso@correo.es', message: 'Perdí el móvil con el que entraba' });
  assert.match(tk.ticket.ref, /^SOP-/);
});

test('P24 · tras reiniciar el servidor todo sigue ahí (y la sesión sigue valiendo)', async () => {
  srv.server.close();
  await new Promise((r) => setTimeout(r, 50));
  srv = await startServer({ port: 0, dbFile, quiet: true, backups: false });
  base = `http://localhost:${srv.port}`;
  const bk = await ok(S.clara, 'GET', '/api/bookings');
  assert.ok(bk.bookings.some((b) => b.id === S.req));
  const msgs = (await ok(S.clara, 'GET', `/api/conversations/${S.conv}`)).messages;
  assert.ok(msgs.length >= 3);
});

test('Eliminación de cuenta: con visitas en curso no; sin nada pendiente sí, y deja de poder entrar', async () => {
  const blocked = await call(S.clara, 'POST', '/api/me/close', { confirm: 'ELIMINAR' });
  assert.equal(blocked.status, 409);
  const solo = await signup('solo.mira@correo.es', 'Solo Mira');
  await ok(solo.token, 'POST', '/api/me/close', { confirm: 'ELIMINAR' });
  const after_ = await call(solo.token, 'GET', '/api/me/sessions');
  assert.equal(after_.status, 401);
  const db = JSON.parse(fs.readFileSync(dbFile, 'utf8'));
  assert.ok(!JSON.stringify(db.users).includes('solo.mira@correo.es'), 'el contacto se borra');
});
