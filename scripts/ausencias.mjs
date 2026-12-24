// Recorrido en el navegador de las ausencias (pruebas 154–158): quien limpia avisa de sus días, el hogar
// decide qué hacer con cada visita, y el hogar pausa las suyas. A 320 y 390 px.
// Uso: node scripts/ausencias.mjs   (AC_SHOTS=carpeta para guardar capturas)
import { startServer } from '../server/index.js';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
import { fmtDateLong } from '../public/shared/time.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-au-'));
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

  page = await open(sara);
  const fillDates = async (form, a, b) => { await page.fill(`${form} [name=from]`, a); await page.fill(`${form} [name=until]`, b); await page.locator(`${form} [name=until]`).dispatchEvent('change'); };
  await step('154 · Sara apunta sus días: ve qué visitas no se harán antes de confirmar', async () => {
    await go('/profesional/agenda', 'text=Vacaciones y ausencias'); await page.click('text=Vacaciones y ausencias'); await page.waitForSelector('#absForm');
    if (!(await page.locator('#absForm button.primary').isDisabled())) throw new Error('no debería poder confirmar sin fechas');
    await fillDates('#absForm', vis[1].date, vis[3].date); await page.waitForSelector('text=3 visitas no se harán'); await has('Casa de Jorge', 'No les decimos el motivo'); await fits(); await shot('154-ausencia');
    await page.click('#absForm button.primary'); await page.waitForSelector('h2:has-text("Apuntadas")'); await has('3 visitas no se hacen');
  });
  page = await open(jorge);
  await step('155 · Jorge las ve en Mis visitas con las tres opciones; dejar una sin hacer solo quita esa', async () => {
    await go('/reservas', 'text=3 visitas se han quedado sin hacer'); await fits(); await shot('155-decidir');
    await page.locator('.unc').first().click(); await page.waitForSelector('text=Decidir más tarde'); await page.waitForTimeout(300); await shot('155b-panel'); await page.locator('button:has-text("Dejarla sin hacer")').first().click(); await page.waitForSelector('text=2 visitas se han quedado sin hacer');
  });
  await step('156 · Buscar a otra persona abre la búsqueda con ese día, hora y zona, sin pedir nada solo', async () => {
    const before = (await api('GET', '/api/bookings', null, jorge)).bookings.length;
    await page.locator('.unc').first().click(); await page.locator('button:has-text("Buscar a otra persona")').first().click(); await page.waitForURL(/resultados/); await page.waitForTimeout(900);
    const d = await page.evaluate(() => JSON.parse(localStorage.getItem('ch.search')));
    if (d.once.date !== vis[2].date || d.once.start !== 540 || d.zoneId !== 'salamanca') throw new Error(JSON.stringify(d.once));
    if ((await api('GET', '/api/bookings', null, jorge)).bookings.length !== before) throw new Error('ha creado una reserva');
    await fits(); await shot('156-otra');
  });
  await step('157 · En «Con Sara» se ve cuándo no está y lo que falta por decidir', async () => {
    await go(`/relacion/${rel}`, '.rel-ph'); await has('Sara no estará del', '2 visitas se han quedado sin hacer'); await fits(); await shot('157-relacion');
  });
  await step('158 · «No vamos a estar» pausa sus visitas de esos días y avisa', async () => {
    await go('/mi-hogar', 'text=No vamos a estar unos días'); await page.click('text=No vamos a estar unos días'); await page.waitForSelector('#awayForm');
    await fillDates('#awayForm', vis[4].date, vis[4].date); await page.waitForSelector('text=Se pausa 1 visita, sin coste'); await fits(); await shot('158-fuera');
    await page.click('#awayForm button.primary'); await page.waitForURL(/mi-hogar$/);
    const s = (await api('GET', `/api/requests/${r.id}`, null, jorge)).request.visits.map((v) => v.status).join();
    if (s !== 'confirmada,cancelada,cancelada,cancelada,pausada,confirmada') throw new Error(s);
  });
  if (errs.length) { results.push(false); console.log('✗ errores JS', errs.slice(0, 3)); }
  await ctx.close(); server.close();
};
for (const w of (process.env.ANCHO ? [Number(process.env.ANCHO)] : [320, 390])) await run(w); // el reloj de pruebas es del proceso: los dos anchos, uno detrás de otro
await browser.close(); fs.rmSync(tmp, { recursive: true, force: true });
const n = results.filter(Boolean).length;
console.log(`\n${n}/${results.length} pasos correctos`);
process.exit(n === results.length ? 0 : 1);
