// Recorrido en el navegador de varias viviendas, recordatorios y continuidad (pruebas 159–165). A 320 y 390 px.
// Uso: node scripts/casas.mjs   (AC_SHOTS=carpeta para guardar capturas)
import { startServer } from '../server/index.js';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
import { addDays } from '../public/shared/time.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-ca-'));
const shots = process.env.AC_SHOTS; if (shots) fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
const results = [];
const run = async (width) => {
  const { server, port } = await startServer({ port: 0, dbFile: path.join(tmp, `db${width}.json`), quiet: true });
  const base = `http://localhost:${port}`;
  const step = async (name, fn) => { try { const n = await fn(); results.push(true); console.log('✓', `[${width}]`, name, n ? `· ${n}` : ''); } catch (e) { results.push(false); console.log('✗', `[${width}]`, name, '—', e.message.split('\n')[0]); } };
  const api = async (method, p, body, token) => { const r = await (await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })).json(); if (r.error) throw new Error(`${p}: ${r.error}`); return r; };
  await api('POST', '/api/demo/reset');
  const ref = (await api('GET', '/api/config')).demo.refMonday;
  const jorge = (await api('POST', '/api/demo/login', { userId: 'u_jorge', mode: 'client' })).token;
  const sara = (await api('POST', '/api/demo/login', { userId: 'u_sara', mode: 'pro' })).token;
  const home = (await api('POST', '/api/homes', { alias: 'Casa', address: 'Calle de Prueba 1', zoneId: 'salamanca' }, jorge)).home;
  const pm = (await api('POST', '/api/paymethods', { last4: '4242' }, jorge)).method;
  const r = (await api('POST', '/api/requests', { profileId: 'sara', spec: { type: 'weekly', startDate: ref, days: [2], start: 540, dur: 180, weeks: 6 }, tasks: ['habitual'], homeId: home.id, payMethodId: pm.id }, jorge)).request;
  await api('POST', `/api/requests/${r.id}/accept`, {}, sara);
  const vis = (await api('GET', `/api/requests/${r.id}`, null, jorge)).request.visits;
  const rel = encodeURIComponent((await api('GET', '/api/relations/with/sara', null, jorge)).relation.id);
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, locale: 'es-ES' }); ctx.setDefaultTimeout(8000);
  const errs = [];
  const open = async (token) => { const page = await ctx.newPage(); page.on('pageerror', (e) => errs.push(e.message)); await page.goto(base + '/'); await page.evaluate((t) => localStorage.setItem('ch.token', JSON.stringify(t)), token); return page; };
  let page;
  const go = async (p, sel) => { await page.goto(base + p); await page.waitForSelector(sel, { timeout: 6000 }); await page.waitForTimeout(150); };
  const fits = async () => { const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (o > 0) throw new Error(`se sale ${o} px`); };
  const text = async () => (await page.locator('main').innerText()).replace(/\s+/g, ' ');
  const shot = (n) => shots && page.screenshot({ path: path.join(shots, `${width}-${n}.png`), fullPage: true });
  const has = async (...l) => { const t = await text(); for (const x of l) if (!t.includes(x)) throw new Error(`falta «${x}» en: ${t.slice(0, 400)}`); };

  const piso = (await api('POST', '/api/homes', { alias: 'Piso turístico', address: 'Calle de Prueba 2', zoneId: 'salamanca' }, jorge)).home;
  page = await open(jorge);
  let second;
  await step('159 · Organizar visitas en otra casa: se elige la casa y la solicitud va a esa', async () => {
    await go(`/relacion/${rel}`, 'text=Días fijos en otra casa'); await page.click('text=Días fijos en otra casa'); await page.waitForSelector('[data-k=home]');
    if (!(await page.locator('[data-k=home][data-v=home_jorge]').isDisabled())) throw new Error('deja elegir una casa donde Sara no trabaja');
    await page.click(`[data-k=home][data-v="${piso.id}"]`); await page.waitForTimeout(700); if (!(await page.locator(`[data-k=home][data-v="${piso.id}"].on`).count())) throw new Error('no queda elegida la casa');
    for (const b of await page.locator('[data-k=day].on').all()) await b.click();
    await page.locator('[data-k=day][data-v="4"]').click(); await page.waitForTimeout(900); while (await page.locator('[data-k=skip]').count()) await page.locator('[data-k=skip]').first().click(); await fits(); await shot('159-otra-casa');
    await page.click('[data-k=send]'); await page.waitForSelector('text=Enviado a Sara');
    second = (await api('GET', '/api/bookings', null, jorge)).bookings.find((b) => b.id !== r.id);
    if (second?.homeId !== piso.id) throw new Error(`fue a ${second?.homeId}`);
    await api('POST', `/api/requests/${second.id}/accept`, {}, sara);
  });
  await step('160 · Mis visitas se puede mirar por casa', async () => {
    await go('/reservas', 'nav[aria-label=Vivienda]'); await has('Próximas (2)'); await fits(); await shot('160-reservas');
    await page.locator('nav[aria-label=Vivienda] >> text=Piso turístico').click(); await page.waitForSelector('text=Próximas (1)');
  });
  await step('161 · Cada casa tiene sus tareas y las demás siguen con las generales', async () => {
    await go(`/relacion/${rel}/tareas`, '#planForm'); await has('Vale para todas');
    await page.locator('nav[aria-label=Vivienda] >> text=Piso turístico').click(); await page.waitForSelector('text=Solo para esta casa');
    await page.locator('#planForm textarea').first().fill('Cambiar sábanas entre huéspedes'); await fits(); await shot('161-tareas');
    await page.click('[data-act=planSave]'); await page.waitForURL(/relacion\/[^/]+$/);
    const note = async (id) => { const v = (await api('GET', `/api/requests/${id}`, null, jorge)).request.visits.find((x) => (x.date > addDays(ref, 7))); return (await api('GET', `/api/visits/${v.id}`, null, jorge)).plan?.note || ''; };
    if ((await note(r.id)).includes('huéspedes')) throw new Error('ha llegado a la otra casa');
  });
  await step('162 · El resumen del mes de una sola casa', async () => {
    await go(`/resumen?como=hogar&mes=${vis[2].date.slice(0, 7)}`, 'text=Por vivienda'); await page.locator('text=Ver solo esta').first().click(); await page.waitForSelector('text=Ver todas'); await has('Solo '); await fits(); await shot('162-resumen');
  });
  await step('163 · La víspera, cada parte tiene su recordatorio y se puede apagar', async () => {
    await api('POST', '/api/demo/clock', { to: { date: addDays(vis[0].date, -1), min: 18 * 60 } });
    await go('/avisos', 'text=Mañana viene Sara'); await has('(Casa)'); await fits(); await shot('163-avisos');
    if (!(await api('GET', '/api/notifications', null, sara)).notifications.some((n) => n.text.startsWith('Mañana vas a casa de Jorge'))) throw new Error('Sara no lo tiene');
  });
  await step('164 · Cuando se acaban, se ofrece seguir y se ve todo antes de enviar', async () => {
    await api('POST', '/api/demo/clock', { to: { date: addDays(vis[5].date, -8), min: 12 * 60 } });
    await go(`/relacion/${rel}`, '[data-act=relRenew]'); await shot('164-seguir');
    const before = (await api('GET', '/api/bookings', null, jorge)).bookings.length;
    await page.locator(`[data-act=relRenew][data-req="${r.id}"]`).click(); await page.waitForSelector('h2:has-text("Seguir cuatro semanas más")'); await page.waitForTimeout(300); await fits(); await shot('164b-panel');
    if ((await api('GET', '/api/bookings', null, jorge)).bookings.length !== before) throw new Error('ha creado algo sin enviar');
    await page.click('[data-x=ok]'); await page.waitForSelector('text=Te avisamos cuando responda');
    const nx = (await api('GET', '/api/bookings', null, jorge)).bookings;
    if (nx.length !== before + 1) throw new Error('no se ha enviado');
  });
  page = await open(sara);
  await step('165 · Sara distingue las casas de Jorge por el barrio', async () => {
    await go(`/relacion/${rel}`, '.rel-ph'); const t = await text(); if (!t.includes('Salamanca (1)') || !t.includes('Salamanca (2)')) throw new Error(t.slice(0, 500)); if (/Piso/.test(t)) throw new Error('ve el nombre privado'); await fits(); await shot('165-sara');
  });
  if (errs.length) { results.push(false); console.log('✗ errores JS', errs.slice(0, 3)); }
  await ctx.close(); server.close();
};
for (const w of (process.env.ANCHO ? [Number(process.env.ANCHO)] : [320, 390])) await run(w); // el reloj de pruebas es del proceso: los dos anchos, uno detrás de otro
await browser.close(); fs.rmSync(tmp, { recursive: true, force: true });
const n = results.filter(Boolean).length;
console.log(`\n${n}/${results.length} pasos correctos`);
process.exit(n === results.length ? 0 : 1);
