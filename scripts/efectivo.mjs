// Recorrido en el navegador de la dirección exacta y el pago en efectivo (pruebas 166–171). A 320 y 390 px.
// Uso: node scripts/efectivo.mjs   (AC_SHOTS=carpeta para guardar capturas)
import { startServer } from '../server/index.js';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
import { addDays } from '../public/shared/time.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-ef-'));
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
  const home = (await api('POST', '/api/homes', { alias: 'Casa', address: 'Calle de Prueba 1', floor: '2.º A', cp: '28001', access: 'Portero, 2A', zoneId: 'salamanca' }, jorge)).home;
  const pm = (await api('POST', '/api/paymethods', { last4: '4242' }, jorge)).method;
  const r = (await api('POST', '/api/requests', { profileId: 'sara', spec: { type: 'weekly', startDate: ref, days: [2], start: 540, dur: 180, weeks: 2 }, tasks: ['habitual'], homeId: home.id, payMethodId: pm.id }, jorge)).request;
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

  const clock = (phase, visitId = vis[0].id) => api('POST', '/api/demo/clock', { visitId, phase });
  page = await open(jorge);
  await step('166 · Se añade un local con su dirección completa y se puede corregir', async () => {
    await go('/mi-hogar', 'text=Añadir casa o local'); await page.click('text=Añadir casa o local'); await page.waitForSelector('[name=floor]');
    await page.click('.chip-opt:has-text("Local")'); await page.fill('[name=alias]', 'Tienda'); await page.fill('[name=address]', 'Calle Serrano, 20'); await page.fill('[name=floor]', 'Bajo'); await page.fill('[name=cp]', '280'); await page.selectOption('[name=zoneId]', 'salamanca'); await fits(); await shot('166-local');
    await page.click('button:has-text("Guardar")'); await page.waitForSelector('text=El código postal tiene 5 números'); await page.fill('[name=cp]', '28001'); await page.click('button:has-text("Guardar")');
    await page.waitForSelector('text=Quién viene'); await has('Tienda', 'Calle Serrano, 20, Bajo', 'Local'); await fits(); await shot('166-mi-hogar');
  });
  await step('167 · Todos los desplegables llevan la misma flecha, sin tocar el borde', async () => {
    const seen = [];
    for (const p of ['/mi-hogar?nueva=1', '/avisos/preferencias', `/relacion/${rel}/tareas`, '/contacto']) {
      await go(p, 'select').catch(() => { throw new Error(`${p}: sin desplegables a la vista`); });
      const bad = await page.evaluate(() => [...document.querySelectorAll('select')].filter((x) => { const c = getComputedStyle(x); return c.appearance !== 'none' || !c.backgroundImage.includes('svg') || parseFloat(c.paddingRight) < 32; }).length);
      if (bad) throw new Error(`${p}: ${bad} con otra flecha`); seen.push(await page.locator('select').count());
    }
    return `${seen.reduce((a, b) => a + b, 0)} desplegables`;
  });
  page = await open(sara);
  await step('168 · Sara ve la dirección exacta y el mapa desde que acepta; cómo entrar, el día antes', async () => {
    await go(`/visitas/${vis[0].id}`, '.addr'); await has('Calle de Prueba 1, 2.º A', '28001', 'Verás cómo entrar el día antes');
    const href = decodeURIComponent(await page.getAttribute('.addr a', 'href')); if (!href.includes('Calle de Prueba 1, 28001, Madrid')) throw new Error(href);
    if ((await text()).includes('Portero')) throw new Error('enseña el acceso antes de tiempo');
    if (await page.locator('[data-act=visitEvent]').count()) throw new Error('ofrece empezar días antes'); await fits(); await shot('168-sara-antes');
    await clock('before'); await go(`/visitas/${vis[0].id}`, '.addr'); await has('Portero, 2A', 'Voy de camino'); await fits(); await shot('168-sara-dia');
  });
  await step('169 · El mismo día: un paso cada vez, y los problemas en un solo botón', async () => {
    await page.click('[data-act=visitEvent][data-t=de_camino]'); await page.waitForSelector('[data-t=he_llegado]'); await page.click('text=Tengo un problema'); await page.waitForSelector('text=Voy con retraso'); await shot('169-problema'); await page.keyboard.press('Escape');
    await clock('start'); await page.reload(); await page.click('[data-t=empezar]'); await page.waitForSelector('text=He terminado');
    await clock('end'); await api('POST', `/api/visits/${vis[0].id}/event`, { type: 'terminar', tasksDone: ['Limpieza de casa'] }, sara);
  });
  page = await open(jorge);
  await step('170 · Jorge anota que pagó en efectivo: queda pendiente y ya no se ofrece la tarjeta', async () => {
    await go(`/visitas/${vis[0].id}`, '[data-act=cashOpen]'); await shot('170-antes'); await page.click('[data-act=cashOpen]'); await page.waitForSelector('[name=eur]');
    await page.fill('[name=eur]', 'cincuenta'); await page.click('.panel .btn.primary'); await page.waitForSelector('text=Escribe el importe'); await page.fill('[name=eur]', '51'); await shot('170-panel'); await page.click('.panel .btn.primary');
    await page.waitForSelector('text=Falta que Sara lo confirme'); if ((await text()).includes('Confirmar y pagar')) throw new Error('sigue ofreciendo la tarjeta'); await fits(); await shot('170-pendiente');
  });
  page = await open(sara); // las pestañas comparten sesión: se vuelve a entrar como Sara
  await step('171 · Sara lo confirma desde Hoy: sale en efectivo en ingresos y en el resumen, y no en su saldo', async () => {
    await go('/profesional/hoy', 'text=en efectivo?'); await fits(); await shot('171-hoy'); await page.click('text=en efectivo?'); await page.click('[data-a=recibido]'); await page.waitForSelector('text=51 € en efectivo'); await fits(); await shot('171-confirmado');
    const mes = vis[0].date.slice(0, 7);
    await go(`/resumen?como=pro&mes=${mes}`, '.res-grid'); await has('51 € en efectivo'); await shot('171-resumen');
    await go('/profesional/ingresos', 'text=Movimientos'); await has('En efectivo'); await fits(); await shot('171-ingresos');
    const b = (await api('GET', '/api/pro/balance', null, sara)).balances; if (b.pending || b.withdrawable) throw new Error('el efectivo está en el saldo');
    const s = await api('GET', `/api/visits/${vis[0].id}`, null, jorge); if (s.payment?.capturedCents) throw new Error('también se ha cobrado la tarjeta');
  });
  if (errs.length) { results.push(false); console.log('✗ errores JS', errs.slice(0, 3)); }
  await ctx.close(); server.close();
};
for (const w of (process.env.ANCHO ? [Number(process.env.ANCHO)] : [320, 390])) await run(w); // el reloj de pruebas es del proceso: los dos anchos, uno detrás de otro
await browser.close(); fs.rmSync(tmp, { recursive: true, force: true });
const n = results.filter(Boolean).length;
console.log(`\n${n}/${results.length} pasos correctos`);
process.exit(n === results.length ? 0 : 1);
