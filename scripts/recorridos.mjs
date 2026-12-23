// Recorridos de navegador que no cubre scripts/e2e.mjs (PRUEBAS-UX.md, recorridos 12, 15, 20–23, 32–35).
// Cada persona usa una cuenta NUEVA creada por la pantalla de acceso (código del buzón de pruebas) y su propio
// navegador independiente. Servidor real con base temporal; nada sale de esta máquina.
// Ejecuta: node scripts/recorridos.mjs
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { startServer } from '../server/index.js';
import { addDays, localParts, nextMonday } from '../public/shared/time.js';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-rec-'));
const { server, port } = await startServer({ port: 0, dbFile: path.join(tmp, 'db.json'), quiet: true, backups: false });
const base = `http://localhost:${port}`;
const browser = await chromium.launch();
const TECH = /\bundefined\b|\bnull\b|\bNaN\b|Invalid Date|\[object Object\]/;
const monday = nextMonday(addDays(localParts(Date.now()).date, 1));
const results = [];
const problems = [];

async function person(width = 390, height = 844) {
  const ctx = await browser.newContext({ viewport: { width, height }, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => problems.push(`${page.url()}: ${e.message}`));
  page.on('dialog', (d) => d.accept());
  const P = {
    ctx, page,
    wait: (ms = 450) => page.waitForTimeout(ms),
    text: async () => (await page.evaluate(() => document.body.innerText)).replace(/[\u00a0\u202f]/g, ' '),
    go: async (p) => { await page.goto(base + p); await page.waitForTimeout(800); },
    click: async (sel) => { await page.locator(sel).first().click({ timeout: 6000 }); await page.waitForTimeout(450); },
    overflow: () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth),
    token: () => page.evaluate(() => JSON.parse(localStorage.getItem('ch.token'))),
    api: async (method, p, body) => {
      const token = await P.token();
      const r = await fetch(base + '/api' + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
      const data = await r.json();
      if (r.status >= 300) throw Object.assign(new Error(`${method} ${p} → ${r.status} ${data.error || ''}`), { status: r.status, data });
      return data;
    },
    expect: async (s) => { const t = await P.text(); if (!t.includes(s)) throw new Error(`No aparece «${s}» en ${page.url().replace(base, '')}`); },
    clean: async () => { const t = await P.text(); const m = t.match(TECH); if (m) throw new Error(`Texto técnico «${m[0]}» en ${page.url().replace(base, '')}`); },
  };
  return P;
}
// Alta real por la pantalla de acceso: correo → código que muestra el modo de prueba → nombre.
async function signup(P, contact, name, intent = '') {
  await P.go(`/acceso${intent ? `?quiero=${intent}` : ''}`);
  await P.page.fill('#contact', contact);
  await P.click('form[data-submit=authStart] button');
  const code = (await P.page.textContent('#test-code')).trim();
  await P.page.fill('#code', code);
  await P.click('form[data-submit=authVerify] button');
  await P.page.fill('#name', name);
  await P.click('form[data-submit=authName] button');
  await P.wait(600);
}
// Profesional nueva: los datos generales por la API con su propia sesión; las tareas y la publicación por la pantalla.
async function newPro(P, { contact, name, firstName, tasks, rates = {} }) {
  await signup(P, contact, name, 'pro');
  await P.go('/profesional');
  await P.click('[data-act=startPro]');
  await P.api('PUT', '/pro/profile', {
    firstName, lastInitial: 'R', bio: 'Trabajo en casas de Tetuán desde hace años. Me gusta dejarlo todo como si fuera mi propia casa.', experienceYears: 6, languages: ['es'],
    areas: ['tetuan'], radiusKm: 2, minDurationMin: 60, acceptsOneHour: true, acceptsSeries: true, minNoticeHours: 12,
    weekly: Object.fromEntries([1, 2, 3, 4, 5].map((d) => [d, [[9 * 60, 14 * 60]]])),
    services: [{ taskId: 'habitual', rateCents: 1600, minDurationMin: 0, supplementCents: 0, materials: 'cliente', limits: '' }],
  });
  // «¿En qué puedes ayudar?»: marca exactamente las tareas indicadas y sus tarifas.
  await P.go('/profesional/tarifas');
  await P.expect('¿En qué puedes ayudar?');
  await P.expect('Nunca se suman las tarifas');
  for (const box of await P.page.$$('input[name=svc]')) {
    const v = await box.getAttribute('value');
    if ((await box.isChecked()) !== tasks.includes(v)) await box.click();
  }
  for (const [t, eur] of Object.entries(rates)) await P.page.fill(`input[name=rate_${t}]`, String(eur));
  await P.click('[data-act=submitForm]');
  await P.wait(700);
  await P.api('POST', '/pro/verify', { type: 'identity' }).catch(() => {});
  await P.api('POST', '/pro/payout-account', { holderName: name, iban: 'ES91 2100 0418 4502 0005 1332', ownAccount: true });
  await P.go('/profesional/publicar');
  await P.click('[data-act=publishPro]');
  await P.wait(800);
  return (await P.api('GET', '/pro/me')).profile;
}
async function run(name, fn) {
  try { const note = await fn(); results.push(['✓', name, note || '']); console.log('✓', name, note ? `· ${note}` : ''); }
  catch (e) {
    results.push(['✗', name, e.message.split('\n')[0]]); console.log('✗', name, '—', e.message.split('\n')[0]);
    if (process.env.REC_DEBUG) for (const [i, ctx] of browser.contexts().entries()) for (const pg of ctx.pages()) await pg.screenshot({ path: `${process.env.REC_DEBUG}/${name.slice(0, 2)}-${i}.png` }).catch(() => {});
  }
}

const S = {};
// Personas
const rosa = await person();
const lola = await person();
const clara = await person();

await run('21 · Profesional que publica únicamente limpieza', async () => {
  const p = await newPro(rosa, { contact: 'rosa.rec@correo.es', name: 'Rosa Recorrido', firstName: 'Rosa', tasks: ['habitual'] });
  S.rosa = p;
  if (p.status !== 'published') throw new Error(`estado ${p.status}`);
  if (p.services.map((s) => s.taskId).join() !== 'habitual') throw new Error(`tareas ${p.services.map((s) => s.taskId)}`);
  return `publicada con ${p.services.length} tarea`;
});
await run('22 · Profesional con limpieza, colada y plancha (plancha más cara)', async () => {
  // Nombre largo y sin fotografía: también sirve para el recorrido 34.
  const p = await newPro(lola, { contact: 'lola.rec@correo.es', name: 'María de los Dolores Recorrido', firstName: 'María de los Dolores', tasks: ['habitual', 'colada', 'plancha'], rates: { habitual: 16, colada: 16, plancha: 19 } });
  S.lola = p;
  const got = Object.fromEntries(p.services.map((s) => [s.taskId, s.rateCents]));
  if (p.status !== 'published' || got.habitual !== 1600 || got.colada !== 1600 || got.plancha !== 1900 || Object.keys(got).length !== 3) throw new Error(JSON.stringify(got));
  return 'publicada: limpieza 16 €, colada 16 €, plancha 19 €';
});

await signup(clara, 'clara.rec@correo.es', 'Clara Recorrido');
await clara.api('POST', '/homes', { alias: 'Casa', address: 'Calle de Bravo Murillo 100, 3º B', cp: '28020', zoneId: 'tetuan' });
await clara.api('POST', '/paymethods', { last4: '4242' });

await run('23 · Quien no ofrece una tarea no aparece como completa y no puede recibirla', async () => {
  const r = await clara.api('POST', '/search', { zoneId: 'tetuan', tasks: ['habitual', 'colada'], spec: { type: 'none' } });
  if (r.exact.some((c) => c.id === S.rosa.id)) throw new Error('Rosa aparece como completa');
  if (!r.exact.some((c) => c.id === S.lola.id)) throw new Error('María no aparece como completa');
  const part = r.byTasks.find((c) => c.id === S.rosa.id);
  if (!part || part.missing.join() !== 'colada') throw new Error('Rosa no aparece como parcial con «colada» pendiente');
  const homes = await clara.api('GET', '/homes'); const pms = await clara.api('GET', '/paymethods');
  try {
    await clara.api('POST', '/requests', { profileId: S.rosa.id, spec: { type: 'once', date: addDays(monday, 1), start: 600, dur: 120 }, tasks: ['habitual', 'colada'], homeId: homes.homes[0].id, payMethodId: pms.methods[0].id, idempotencyKey: 'r23' });
    throw new Error('la solicitud se aceptó');
  } catch (e) { if (e.status !== 409) throw e; }
  await clara.go(`/p/${S.rosa.id}`);
  return 'parcial con «colada» pendiente y solicitud rechazada con 409';
});

await run('24–25 · Tarifas distintas: limpieza + plancha se cobra a 19 €/h, no 35 €/h', async () => {
  const r = await clara.api('POST', '/search', { zoneId: 'tetuan', tasks: ['habitual', 'plancha'], spec: { type: 'once', date: addDays(monday, 1), start: 600, dur: 120 } });
  const c = r.exact.find((x) => x.id === S.lola.id);
  if (!c) throw new Error('María no aparece');
  if (c.rateCents !== 1900) throw new Error(`tarifa ${c.rateCents}`);
  return `2 h → ${(c.perVisitCents / 100).toFixed(2).replace('.', ',')} € por visita`;
});

await run('34 · Nombre largo y sin fotografía (320 px): tarjeta, perfil y chat sin desbordar', async () => {
  const P = await person(320, 640);
  await P.go('/buscar');
  await P.page.evaluate(() => localStorage.setItem('ch.search', JSON.stringify({ zoneId: 'tetuan', freq: 'none', tasks: ['habitual'], tasksSet: true, filters: {} })));
  await P.go('/resultados');
  await P.expect('María de los Dolores');
  await P.clean();
  const broken = await P.page.evaluate(() => [...document.images].filter((i) => i.complete && i.naturalWidth === 0).length);
  if (broken) throw new Error(`${broken} imágenes rotas`);
  const ov1 = await P.overflow();
  if (process.env.REC_DEBUG) await P.page.screenshot({ path: path.join(process.env.REC_DEBUG, '34-resultados.png') });
  await P.go(`/p/${S.lola.id}`); await P.clean(); const ov2 = await P.overflow();
  await P.go(`/mensajes/nuevo?p=${S.lola.id}`); await P.clean(); const ov3 = await P.overflow();
  if (process.env.REC_DEBUG) await P.page.screenshot({ path: path.join(process.env.REC_DEBUG, '34-chat.png') });
  await P.ctx.close();
  if (ov1 || ov2 || ov3) throw new Error(`desbordamiento ${ov1}/${ov2}/${ov3}`);
  return 'resultados, perfil y primer mensaje: 0 px';
});

await run('20 · La clienta recibe una propuesta personalizada y la revisa', async () => {
  await clara.go(`/mensajes/nuevo?p=${S.lola.id}`);
  await clara.click('[data-act=genUse]');
  await clara.click('.cmp-send');
  await clara.wait(800);
  if (!/\/mensajes\/[^n]/.test(clara.page.url())) throw new Error('no se abrió la conversación');
  S.conv = clara.page.url().split('/mensajes/')[1];
  await lola.api('POST', `/conversations/${S.conv}/proposals`, { spec: { type: 'once', date: addDays(monday, 2), start: 600, dur: 120 }, tasks: ['habitual', 'plancha'] });
  await clara.page.reload(); await clara.wait(900);
  await clara.clean();
  const t = await clara.text();
  if (!/maría de los dolores propone/i.test(t)) throw new Error('no aparece la tarjeta «María de los Dolores propone»');
  S.req = (await clara.api('GET', `/conversations/${S.conv}`)).messages.findLast((m) => m.kind === 'proposal').requestId;
  const euros = `${((await clara.api('GET', `/requests/${S.req}`)).request.version.totalCents / 100).toFixed(2).replace('.', ',')} €`;
  if (!t.replace(/\u00a0/g, ' ').includes(`Aceptar · ${euros}`) || !/de gestión/.test(t)) throw new Error(`el botón no dice el total (${euros})`);
  // Aceptar sin haber dado dirección ni tarjeta no confirma nada: lleva a completarlo.
  await clara.click('[data-act=propYes]');
  await clara.wait(900);
  const st = (await clara.api('GET', `/requests/${S.req}`)).request.status;
  if (!clara.page.url().includes(`/solicitudes/${S.req}`) && st !== 'aceptada') throw new Error(`aceptar no lleva a ningún sitio: ${clara.page.url()} (${st})`);
  await clara.expect('María de los Dolores');
  return `tarjeta con el total (${euros}) → ${clara.page.url().replace(base, '')} · ${st}`;
});

await run('32 · Chat con la conexión interrumpida: se conserva, se reintenta y no se duplica', async () => {
  await clara.go(`/mensajes/${S.conv}`);
  const before = (await clara.api('GET', `/conversations/${S.conv}`)).messages.length;
  await clara.ctx.setOffline(true);
  try {
    await clara.page.fill('#msg', '¿Traes tú los productos o los pongo yo?');
    await clara.click('.cmp-send');
    await clara.wait(600);
    await clara.expect('No enviado');
    await clara.expect('Reintentar');
    await clara.expect('Hola, María de los Dolores'); // la conversación sigue a la vista
    if (process.env.REC_DEBUG) await clara.page.screenshot({ path: path.join(process.env.REC_DEBUG, '32-sin-conexion.png') });
    await clara.click('[data-act=retryMsg]'); // sin conexión todavía: se queda guardado
    await clara.expect('No enviado');
  } finally { await clara.ctx.setOffline(false); }
  await clara.wait(600);
  await clara.click('[data-act=retryMsg]');
  await clara.wait(900);
  await clara.click('[data-act=retryMsg]').catch(() => {}); // un segundo toque no debe duplicar
  const after = (await clara.api('GET', `/conversations/${S.conv}`)).messages.filter((m) => m.text === '¿Traes tú los productos o los pongo yo?').length;
  const t = await clara.text();
  if (after !== 1) throw new Error(`${after} copias en el servidor (antes había ${before} mensajes)`);
  if (t.includes('No enviado')) throw new Error('sigue marcado como no enviado');
  return 'una sola copia tras reconectar';
});

await run('33 · Mensaje largo con el teclado abierto (emulado: la ventana pasa de 844 a 420 px)', async () => {
  await clara.go(`/mensajes/${S.conv}`);
  await clara.page.setViewportSize({ width: 390, height: 420 });
  const long = 'Te cuento un poco la casa: '.concat('son dos dormitorios, un baño y la cocina, y me gustaría que la plancha quedara para el final. '.repeat(12));
  await clara.page.click('#msg');
  await clara.page.fill('#msg', long);
  await clara.page.dispatchEvent('#msg', 'input');
  await clara.wait(300);
  const box = await clara.page.evaluate(() => { const ta = document.getElementById('msg').getBoundingClientRect(); const send = document.querySelector('.cmp-send').getBoundingClientRect(); return { taTop: ta.top, taBottom: ta.bottom, taH: ta.height, sendBottom: send.bottom, vh: innerHeight }; });
  if (box.taBottom > box.vh || box.sendBottom > box.vh) throw new Error(`el compositor queda fuera de la vista ${JSON.stringify(box)}`);
  if (box.taH > 150) throw new Error(`el cuadro crece sin límite (${box.taH} px)`);
  await clara.click('.cmp-send'); await clara.wait(900);
  const ov = await clara.overflow();
  const bubble = await clara.page.evaluate(() => { const b = [...document.querySelectorAll('.bubble.mine')].pop().getBoundingClientRect(); return { right: b.right, vw: innerWidth }; });
  await clara.page.setViewportSize({ width: 390, height: 844 });
  if (ov || bubble.right > bubble.vw) throw new Error(`desbordamiento ${ov} / burbuja ${bubble.right}`);
  return `cuadro ${Math.round(box.taH)} px, envío visible, burbuja dentro de la pantalla`;
});

await run('35 · La reserva cambia de estado mientras la clienta mira su solicitud', async () => {
  if (!S.req) throw new Error('no hay solicitud del recorrido 20');
  // La clienta acepta la propuesta (preautorización simulada) y se queda mirando la reserva/solicitud.
  const q = (await clara.api('GET', `/requests/${S.req}`)).request;
  const homes = await clara.api('GET', '/homes'); const pms = await clara.api('GET', '/paymethods');
  // Una solicitud nueva de la clienta, que queda «enviada» esperando a María.
  const req = (await clara.api('POST', '/requests', { profileId: S.lola.id, spec: { type: 'once', date: addDays(monday, 3), start: 600, dur: 120 }, tasks: ['habitual', 'colada'], homeId: homes.homes[0].id, payMethodId: pms.methods[0].id, idempotencyKey: 'r35' })).request;
  await clara.go(`/solicitudes/${req.id}`);
  await clara.expect('Has enviado tu solicitud a María de los Dolores');
  await lola.api('POST', `/requests/${req.id}/accept`, { version: 1 });
  // Sin recargar ni tocar nada.
  for (let i = 0; i < 24; i++) { await clara.wait(1000); if (/confirmad/i.test(await clara.text())) break; }
  const t = await clara.text();
  if (!/confirmad/i.test(t)) throw new Error(`tras 24 s sigue: «${t.split('\n').find((l) => /solicitud|Esperando/i.test(l))}»`);
  await clara.clean();
  return `se actualiza sola en ${clara.page.url().replace(base, '')} (propuesta del 20 en estado «${q.status}»)`;
});

await run('12 · Cada dos semanas desde el buscador', async () => {
  const P = await person();
  await P.go('/buscar');
  await P.click('.hs-pill-main');
  await P.page.fill('#hsq', 'tetu'); await P.wait(250); await P.click('[data-act=hsPick]');
  await P.click('[data-act=hsFreq][data-v=biweekly]');
  await P.click('[data-act=hsWd][data-v="2"]');
  await P.click('[data-act=hsWTime][data-v=manana]');
  await P.click('[data-act=hsStartW][data-v=next]');
  await P.wait(300);
  const panel = await P.text();
  if (!/Próximas visitas/.test(panel)) throw new Error('no muestra las próximas visitas');
  await P.click('#hsGo'); await P.wait(1200);
  const t = await P.text();
  await P.clean();
  const d = await P.page.evaluate(() => JSON.parse(localStorage.getItem('ch.search')));
  const okInterval = d.weekly?.interval === 2;
  await P.ctx.close();
  if (!okInterval) throw new Error(`interval ${d.weekly?.interval}`);
  if (!/cada dos semanas/i.test(t)) throw new Error('los resultados no dicen «cada dos semanas»');
  return 'resumen y resultados «cada dos semanas»';
});

await run('15 · Vuelve desde el mapa sin perder la búsqueda', async () => {
  const P = await person();
  await P.go('/buscar');
  await P.page.evaluate(() => localStorage.setItem('ch.search', JSON.stringify({ zoneId: 'chamberi', freq: 'none', tasks: ['habitual'], tasksSet: true, filters: {} })));
  await P.go('/resultados');
  const h1 = await P.page.textContent('h1');
  await P.click('a[href="/resultados/mapa"]'); await P.wait(800);
  await P.page.goBack(); await P.wait(1000);
  const back1 = P.page.url().endsWith('/resultados') && (await P.page.textContent('h1')) === h1;
  await P.click('a[href="/resultados/mapa"]'); await P.wait(800);
  await P.click('a[href="/resultados"]'); await P.wait(1000);
  const back2 = (await P.page.textContent('h1')) === h1;
  await P.ctx.close();
  if (!back1 || !back2) throw new Error(`atrás del navegador ${back1}, enlace «Lista» ${back2}`);
  return `«${h1}» con el botón Atrás y con «Lista»`;
});

console.log(`\n${results.filter((r) => r[0] === '✓').length}/${results.length} recorridos correctos`);
if (problems.length) console.log('Errores de página:', problems);
await browser.close();
server.close();
fs.rmSync(tmp, { recursive: true, force: true });
process.exit(results.every((r) => r[0] === '✓') && !problems.length ? 0 : 1);
