// Recorrido en el navegador del calendario público (pruebas 131–140): perfil de Sara, mes siguiente,
// duración de 3 h, hora, precio, repetir martes y jueves, fecha ocupada resuelta y reserva hasta la vivienda.
// Uso: node scripts/calendario.mjs   (CAL_SHOTS=carpeta para guardar capturas)
import { startServer } from '../server/index.js';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
import { addDays, weekday } from '../public/shared/time.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-cal-'));
const { server, port } = await startServer({ port: 0, dbFile: path.join(tmp, 'db.json'), quiet: true });
const base = `http://localhost:${port}`;
const shots = process.env.CAL_SHOTS; if (shots) fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
const results = [];
const step = async (name, fn) => { try { const n = await fn(); results.push(['✓', name]); console.log('✓', name, n ? `· ${n}` : ''); } catch (e) { results.push(['✗', name]); console.log('✗', name, '—', e.message.split('\n')[0]); } };
const api = async (method, p, body, token) => (await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })).json();

await api('POST', '/api/demo/reset');
const ref = (await api('GET', '/api/config')).demo.refMonday;
// Sara bloquea el martes de la tercera semana: será la fecha que hay que resolver.
const sara = (await api('POST', '/api/demo/login', { userId: 'u_sara', mode: 'pro' })).token;
const busyTue = addDays(ref, 15);
await api('POST', '/api/pro/blocks', { date: busyTue, start: 8 * 60, end: 14 * 60 }, sara);

for (const width of [320, 390]) {
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, locale: 'es-ES' });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const w = (ms = 500) => page.waitForTimeout(ms);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  // Jaime (Jorge en la demo) con sesión, para llegar hasta la vivienda.
  await page.goto(base + '/cuenta'); await w(600); await page.click('[data-act=openDemo]'); await page.click('[data-login=u_jorge]'); await w(700);
  await page.goto(base + '/p/sara'); await w(1500);
  await step(`[${width}] 131 · El perfil muestra «Disponibilidad» con el calendario del mes`, async () => {
    await page.locator('#h-when').waitFor();
    if (!(await page.getByText('¿Cuándo puede venir Sara?').count())) throw new Error('falta el subtítulo');
    const days = await page.locator('.avd').count(); if (days < 28) throw new Error(`${days} días`);
    if (await overflow() > 0) throw new Error(`desborda ${await overflow()} px`);
    return `${days} días`;
  });
  await step(`[${width}] 132 · Mes siguiente y volver a hoy`, async () => {
    const m1 = await page.locator('.avcal-h b').innerText();
    await page.click('[data-av=month][data-v="1"]'); await w(700);
    const m2 = await page.locator('.avcal-h b').innerText(); if (m1 === m2) throw new Error('no cambia de mes');
    if (!(await page.locator('.avd.free').count())) throw new Error('mes siguiente sin días libres');
    await page.click('[data-av=today]'); await w(500);
    return `${m1} → ${m2}`;
  });
  await step(`[${width}] 133 · Un día completo se ve tachado y explica por qué`, async () => {
    await page.click('[data-av=dur][data-v="180"]'); await w(800);
    let d = page.locator(`.avd[data-v="${busyTue}"]`);
    if (!(await d.count())) { await page.click('[data-av=month][data-v="1"]'); await w(700); d = page.locator(`.avd[data-v="${busyTue}"]`); }
    if (!(await d.getAttribute('class')).includes('full')) throw new Error(await d.getAttribute('class'));
    await d.evaluate((el) => el.click()); await w(300); // aria-disabled: no se reserva, pero explica por qué
    if (!(await page.getByText('ya tiene todo ocupado').count())) throw new Error('sin explicación: ' + (await page.locator('#avBox').innerText()).replace(/\n+/g, ' | ').slice(-300));
    if (await page.locator('[data-av=today]').count()) { await page.click('[data-av=today]'); await w(500); }
  });
  await step(`[${width}] 135-137 · 3 horas, hora de llegada, precio real y «Solicitar esta visita»`, async () => {
    const tue = addDays(ref, 8);
    let d = page.locator(`.avd[data-v="${tue}"]`);
    if (!(await d.count())) { await page.click('[data-av=month][data-v="1"]'); await w(700); d = page.locator(`.avd[data-v="${tue}"]`); }
    await d.click(); await w(400);
    if (!(await page.getByText('¿A qué hora te viene bien?').count())) throw new Error('no aparecen las horas');
    const hours = await page.locator('[data-av=start]').allInnerTexts();
    if (hours.includes('11:30') || hours.includes('12:00')) throw new Error(`ofrece horas que no caben: ${hours}`);
    await page.click('[data-av=start][data-v="540"]'); await w(900);
    const sum = await page.locator('.av-sum').innerText();
    if (!sum.includes('Sara puede venir de 09:00 a 12:00') || !/53,55\s€/.test(sum)) throw new Error(sum.replace(/\n+/g, ' | ').slice(0, 260));
    if (shots) await page.locator('#cuando').screenshot({ path: `${shots}/cal-${width}-hora.png` });
    return hours.join(' ');
  });
  await step(`[${width}] 138-140 · Repetir martes y jueves: 7 de 8 y la fecha ocupada se resuelve`, async () => {
    await page.click('[data-av=repeatOpen]'); await w(1200);
    await page.click('[data-av=repMode][data-v=multi]'); await w(300);
    await page.click('[data-av=repDay][data-v="4"]'); await w(1500);
    await page.click('[data-av=repWeeks][data-v="4"]'); await w(1500);
    const t = await page.locator('.av-rep').innerText();
    if (!t.includes('Sara tiene disponibles 7 de las 8 visitas')) throw new Error(t.slice(0, 200));
    if (!(await page.locator('[data-av=bookSeries]').isDisabled())) throw new Error('deja enviar sin decidir la fecha ocupada');
    await page.click('[data-av=skip]'); await w(300);
    const btn = page.locator('[data-av=bookSeries]');
    if ((await btn.innerText()) !== 'Solicitar 7 visitas') throw new Error(await btn.innerText());
    if (shots) await page.locator('#cuando').screenshot({ path: `${shots}/cal-${width}-repetir.png` });
    if (await overflow() > 0) throw new Error(`desborda ${await overflow()} px`);
    await btn.click(); await w(1200);
    if (!page.url().includes('/reservar/hogar')) throw new Error(page.url());
    const b = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ch.booking') || 'null'));
    if (!b || b.spec.days.join() !== '2,4' || b.spec.removed[0] == null || b.spec.start !== 540 || b.spec.dur !== 180) throw new Error(JSON.stringify(b?.spec));
    return 'llega a la vivienda con martes y jueves, 9:00, 3 h y la fecha ocupada fuera';
  });
  if (errs.length) { results.push(['✗', `[${width}] errores de JavaScript`]); console.log('✗', errs); }
  await ctx.close();
}
await browser.close(); server.close();
const bad = results.filter((r) => r[0] === '✗').length;
console.log(`${results.length - bad}/${results.length} pasos correctos`);
process.exit(bad ? 1 : 0);
