// Escenario 24: pantallas de visitas, ingresos y recibos en un móvil de 320 px.
// Comprueba que nada se sale de la pantalla y que no hay botones de menos de 32 px de alto.
// Uso: node scripts/movil-320.mjs [carpeta-capturas]   (por defecto, una carpeta temporal)
import { startServer } from '../server/index.js';
import { addDays } from '../public/shared/time.js';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const out = process.argv[2] || fs.mkdtempSync(path.join(os.tmpdir(), 'ch320-')); fs.mkdirSync(out, { recursive: true });
const ROUTES = { u_ana: ['/profesional/hoy', '/profesional/agenda?vista=semana&dia=FRI', '/profesional/agenda?vista=mes&dia=FRI', '/profesional/agenda?vista=lista', '/profesional/casas', '/profesional/ingresos', '/profesional/solicitudes', '/cuenta'], u_marina: ['/reservas', '/mi-hogar', '/cuenta/pagos', '/avisos/preferencias', '/cuenta'] };
let failures = 0;
const width = 320;
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-'));
const { server, port } = await startServer({ port: 0, dbFile: path.join(tmp, 'db.json'), quiet: true });
const base = `http://localhost:${port}`;
const call = async (tok, m, p, body) => { const r = await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined }); const d = await r.json(); if (r.status >= 300) console.log('ERR', p, d.error); return d; };
const ref = (await call(null, 'GET', '/api/config')).demo.refMonday;
const fri = addDays(ref, 4);
const ana = (await call(null, 'POST', '/api/demo/login', { userId: 'u_ana', mode: 'pro' })).token;
const marina = (await call(null, 'POST', '/api/demo/login', { userId: 'u_marina', mode: 'client' })).token;
await call(ana, 'POST', '/api/pro/homes', { name: 'Casa de Pilar', zoneId: 'salamanca', contactName: 'Pilar', priceCents: 1500, priceKind: 'hora', tasks: ['habitual', 'plancha'], notesPrivate: 'Llave en portería', schedule: { freq: 'weekly', startDate: ref, days: [5], start: 16 * 60, dur: 60 } });
await call(ana, 'POST', '/api/pro/homes', { kind: 'personal', name: 'Recoger a Leo', schedule: { freq: 'weekly', startDate: ref, days: [5], start: 20 * 60, dur: 30 } });
const r1 = (await call(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: fri, start: 18 * 60, dur: 120 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' })).request;
await call(ana, 'POST', `/api/requests/${r1.id}/accept`, {});
await call(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: addDays(fri, 7), start: 18 * 60, dur: 60 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' });
await call(null, 'POST', '/api/demo/clock', { to: { date: fri, min: 16 * 60 + 30 } });
const conv = (await call(marina, 'GET', '/api/conversations')).conversations[0].id, rel = encodeURIComponent('u_marina~ana');
// Las mismas pantallas de la relación, vistas por cada parte.
const shared = [`/mensajes/${conv}`, `/relacion/${rel}`, `/relacion/${rel}/calendario`, `/relacion/${rel}/tareas`, `/relacion/${rel}/pagos`, `/relacion/${rel}/contratacion`, `/relacion/${rel}/acuerdo`];
ROUTES.u_ana.push('/profesional/agenda?vista=dia&dia=FRI', `/profesional/organizar?semana=${addDays(ref, 7)}`, ...shared);
ROUTES.u_marina.push('/p/ana', ...shared);
const b = await chromium.launch();
await Promise.all(Object.entries(ROUTES).map(async ([who, routes]) => {
  const p = await (await b.newContext({ viewport: { width, height: 700 }, locale: 'es-ES', timezoneId: 'Europe/Madrid' })).newPage();
  const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(base + '/cuenta'); await p.waitForTimeout(600);
  await p.click('[data-act=openDemo]'); await p.waitForTimeout(300);
  await p.click(who === 'u_ana' ? '[data-login=u_ana][data-mode=pro]' : `[data-login=${who}]`); await p.waitForTimeout(800);
  for (let r of routes) {
    r = r.replace('FRI', fri);
    await p.goto(base + r); await p.waitForTimeout(900);
    await p.screenshot({ path: `${out}/320_${who}${r.replace(/[/?=&]/g, '_')}.png`, fullPage: true });
    const chk = await p.evaluate(() => {
      const W = innerWidth;
      const over = [...document.querySelectorAll('main *')].filter((e) => { const x = e.getBoundingClientRect(); return x.width > 0 && (x.right > W + 1 || x.left < -1) && getComputedStyle(e).position !== 'fixed' && !e.closest('.hscroll,.suggest,[style*=overflow]'); }).map((e) => `${e.tagName}: ${(e.textContent || '').trim().slice(0, 30)}`);
      const small = [...document.querySelectorAll('main a.btn, main button')].filter((e) => { const x = e.getBoundingClientRect(); return x.height > 0 && x.height < 32; }).map((e) => (e.textContent || '').trim().slice(0, 25));
      const cut = [...document.querySelectorAll('main .btn')].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => (e.textContent || '').trim().slice(0, 25));
      return { pageScroll: document.documentElement.scrollWidth > W, over: over.slice(0, 5), small: small.slice(0, 5), cut: cut.slice(0, 5) };
    });
    const bad = chk.pageScroll || chk.over.length || chk.small.length || chk.cut.length;
    if (bad) failures++;
    console.log(`${bad ? '✗' : '✓'} ${who} ${r}${bad ? ` ${JSON.stringify(chk)}` : ''}`);
  }
  if (errs.length) { failures++; console.log('✗ errores de página', errs); }
}));
await b.close(); server.close();
console.log(failures ? `\n${failures} pantallas con problemas` : '\nTodas las pantallas caben en 320 px');
process.exit(failures ? 1 : 0);
