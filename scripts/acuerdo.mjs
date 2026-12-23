// Recorrido en el navegador de «Lo que habéis acordado» (pruebas 149–153): condiciones, acuerdos con
// aceptación, historial y horas del mes, para el hogar y para quien limpia. A 320 y 390 px.
// Uso: node scripts/acuerdo.mjs   (AC_SHOTS=carpeta para guardar capturas)
import { startServer } from '../server/index.js';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
import { fmtDateLong } from '../public/shared/time.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-ac-'));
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
  await api('POST', `/api/requests/${r.id}/pause`, { from: vis[2].date, until: vis[2].date, reason: 'Viaje' }, jorge);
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

  page = await open(jorge);
  await step('149 · Desde «Con Sara» se llega a lo acordado, con horario, pago e historial', async () => {
    await go(`/relacion/${rel}`, '.rel-ph'); await shot('149a-relacion'); await fits();
    await page.click(`a[href="/relacion/${rel}/acuerdo"]`); await page.waitForSelector('text=Cambios hasta hoy');
    await has('Martes · 09:00–12:00', '52,53 € cada visita', 'Quedan 6 visitas', `El ${fmtDateLong(vis[2].date)}`, '1 en pausa', 'Acordadas 6 visitas', 'En pausa 1 visita', 'Viaje'); await fits(); await shot('149b-acuerdo');
  });
  await step('150 · Proponer un acuerdo: una clave no se guarda; el texto bueno queda esperando respuesta', async () => {
    await page.click('button:has-text("Proponer un acuerdo")'); await page.waitForSelector('#termForm');
    await page.selectOption('#termForm select', 'llaves'); await page.fill('#termForm textarea', 'El código del portal es 4821'); await page.click('#termForm button.primary');
    await page.waitForSelector('#termForm .note.bad'); await shot('150a-clave');
    await page.fill('#termForm textarea', 'Las llaves se devuelven en mano'); await page.click('#termForm button.primary');
    await page.waitForSelector('text=Esperando a Sara'); await has('No vale hasta que responda', 'Todavía no hay ninguno'); await shot('150b-esperando');
  });
  page = await open(sara);
  await step('151 · Sara lo ve pendiente en la relación, lo acepta y pasa a «Otros acuerdos»', async () => {
    await go(`/relacion/${rel}`, 'text=Te toca responder'); await page.click('text=Te toca responder'); await page.waitForSelector('text=Jorge propone este acuerdo'); await shot('151-responder');
    await page.click('button:has-text("Acepto")'); await page.waitForSelector('text=Aceptado por los dos'); await has('Aceptado: Llaves y entrada'); await fits();
  });
  await step('152 · Horas del mes: acordado, empezó y terminó, iguales para los dos', async () => {
    await api('POST', '/api/demo/clock', { visitId: vis[0].id, phase: 'start' });
    await api('POST', `/api/visits/${vis[0].id}/event`, { type: 'empezar' }, sara);
    await api('POST', '/api/demo/clock', { visitId: vis[0].id, phase: 'end' });
    await api('POST', `/api/visits/${vis[0].id}/event`, { type: 'terminar', tasksDone: [] }, sara);
    const line = 'Empezó a las 09:00 y terminó a las 12:00', m = vis[0].date.slice(0, 7);
    await go(`/relacion/${rel}/horas?mes=${m}`, '.res-grid'); await has('Acordado: 09:00–12:00', line); await fits(); await shot('152-horas');
    page = await open(jorge); await go(`/relacion/${rel}/horas?mes=${m}`, '.res-grid'); await has(line);
  });
  await step('153 · Descargar las horas (PDF y CSV) y el resumen del mes', async () => {
    for (const [sel, sign] of [['a[download$=".pdf"]', '%PDF'], ['a[download$=".csv"]', 'Fecha']]) {
      const [d] = await Promise.all([page.waitForEvent('download'), page.click(sel)]); const f = await d.path();
      if (!fs.readFileSync(f, 'latin1').includes(sign)) throw new Error(`${sel} no es lo que dice`);
      if (shots && sign === '%PDF') fs.copyFileSync(f, path.join(shots, 'horas.pdf'));
    }
    await go(`/resumen?como=hogar&mes=${vis[2].date.slice(0, 7)}`, '.res-grid'); await fits(); await shot('153-resumen');
  });
  if (errs.length) { results.push(false); console.log('✗ errores JS', errs.slice(0, 3)); }
  await ctx.close(); server.close();
};
for (const w of (process.env.ANCHO ? [Number(process.env.ANCHO)] : [320, 390])) await run(w); // el reloj de pruebas es del proceso: los dos anchos, uno detrás de otro
await browser.close(); fs.rmSync(tmp, { recursive: true, force: true });
const n = results.filter(Boolean).length;
console.log(`\n${n}/${results.length} pasos correctos`);
process.exit(n === results.length ? 0 : 1);
