// Recorrido en el navegador del calendario público (pruebas 131–140): perfil de Sara, mes siguiente,
// desplegables de llegada y salida, precio, primera visita; después, el espacio «Con Sara», aplazar y visitas habituales con pago semanal.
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
  await step(`[${width}] 131 · Su semana hora a hora: lo libre y lo ocupado de cada día (Mercedes trabaja los lunes 8:30–12:30 en otra casa)`, async () => {
    await page.goto(base + '/p/mercedes'); await w(1500);
    await page.click('[data-av=week][data-v="1"]'); await w(900);
    const mon = page.locator(`[data-av=wday][data-v="${ref}"]`);
    const t = (await mon.innerText()).replace(/\s+/g, ' ');
    if (!t.includes('Ocupado 08:30–12:30') || !t.includes('Libre')) throw new Error(t);
    if (!(await page.locator('.wk-bar .wk-busy').count())) throw new Error('la barra no marca lo ocupado');
    if (shots) await page.locator('#cuando').screenshot({ path: `${shots}/cal-${width}-semana.png` });
    if (await overflow() > 0) throw new Error(`desborda ${await overflow()} px`);
    await page.goto(base + '/p/sara'); await w(1500);
    if (!(await page.getByText('¿Cuándo puede venir Sara?').count())) throw new Error('falta el subtítulo');
    if ((await page.locator('#avBox .avw-list > li').count()) !== 7) throw new Error('la semana no tiene 7 días');
    return t;
  });
  await step(`[${width}] 132 · Por meses: mes siguiente y volver a hoy`, async () => {
    await page.click('[data-av=view][data-v=month]'); await w(700);
    const days = await page.locator('.avd').count(); if (days < 28) throw new Error(`${days} días`);
    const m1 = await page.locator('.avcal-h b').innerText();
    await page.click('[data-av=month][data-v="1"]'); await w(700);
    const m2 = await page.locator('.avcal-h b').innerText(); if (m1 === m2) throw new Error('no cambia de mes');
    if (!(await page.locator('.avd.free').count())) throw new Error('mes siguiente sin días libres');
    await page.click('[data-av=today]'); await w(500);
    return `${m1} → ${m2}`;
  });
  await step(`[${width}] 133 · Un día completo se ve tachado y explica por qué`, async () => {
    let d = page.locator(`.avd[data-v="${busyTue}"]`);
    if (!(await d.count())) { await page.click('[data-av=month][data-v="1"]'); await w(700); d = page.locator(`.avd[data-v="${busyTue}"]`); }
    if (!(await d.getAttribute('class')).includes('full')) throw new Error(await d.getAttribute('class'));
    await d.evaluate((el) => el.click()); await w(300); // aria-disabled: no se reserva, pero explica por qué
    if (!(await page.getByText('ya tiene todo ocupado').count())) throw new Error('sin explicación: ' + (await page.locator('#avBox').innerText()).replace(/\n+/g, ' | ').slice(-300));
    if (await page.locator('[data-av=today]').count()) { await page.click('[data-av=today]'); await w(500); }
  });
  await step(`[${width}] 135-137 · Desplegables «Llegada» y «Salida», precio real y «Reservar la primera visita»`, async () => {
    const tue = addDays(ref, 8);
    let d = page.locator(`.avd[data-v="${tue}"]`);
    if (!(await d.count())) { await page.click('[data-av=month][data-v="1"]'); await w(700); d = page.locator(`.avd[data-v="${tue}"]`); }
    await d.click(); await w(900);
    const starts = await page.locator('#avStart option').allInnerTexts();
    if (!starts.includes('08:00') || !starts.includes('12:00')) throw new Error(`llegadas: ${starts}`);
    if (starts.includes('12:30') || starts.includes('13:00')) throw new Error(`ofrece llegadas sin el mínimo de 2 h: ${starts}`);
    await page.selectOption('#avStart', '540'); await w(400);
    const ends = await page.locator('#avEnd option').allInnerTexts();
    if (ends[0] !== '11:00' || ends.at(-1) !== '14:00') throw new Error(`salidas: ${ends}`);
    await page.selectOption('#avEnd', '720'); await w(600);
    const sum = await page.locator('.av-sum').innerText();
    if (!sum.includes('Sara puede venir de 09:00 a 12:00') || !/53,55\s€/.test(sum)) throw new Error(sum.replace(/\n+/g, ' | ').slice(0, 260));
    if (!(await page.getByText('Primero, una visita para conoceros').count())) throw new Error('falta la explicación de la primera visita');
    if (await page.locator('[data-av=repeatOpen], [data-av=dur]').count()) throw new Error('quedan chips de duración o repetir');
    if (shots) await page.locator('#cuando').screenshot({ path: `${shots}/cal-${width}-horas.png` });
    if (await overflow() > 0) throw new Error(`desborda ${await overflow()} px`);
    const bar = page.locator('.action-bar');
    if ((await bar.getByText('Reservar la primera visita').count()) !== 1) throw new Error('el botón de reservar no aparece una sola vez');
    if (await page.locator('#avBox .btn').count()) throw new Error('botones repetidos dentro del calendario');
    await page.selectOption('#avEnd', '720'); await w(700); // otra vez: no debe duplicar botones
    if ((await page.getByText('Reservar la primera visita', { exact: true }).count()) !== 1) throw new Error('botón duplicado tras cambiar la hora');
    await bar.locator('[data-avbook]').click(); await w(1200);
    if (!page.url().includes('/reservar/hogar')) throw new Error(page.url());
    const b = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ch.booking') || 'null'));
    if (!b || b.spec.type !== 'once' || b.spec.date !== tue || b.spec.start !== 540 || b.spec.dur !== 180) throw new Error(JSON.stringify(b?.spec));
    return `${starts.length} llegadas · 09:00–12:00 · 53,55 € · una sola visita`;
  });
  if (errs.length) { results.push(['✗', `[${width}] errores de JavaScript`]); console.log('✗', errs); }
  await ctx.close();
}

// Después de la primera visita: el espacio «Con Sara», aplazar, y organizar las visitas habituales con pago semanal.
{
  const jorge = (await api('POST', '/api/demo/login', { userId: 'u_jorge', mode: 'client' })).token;
  const home = (await api('POST', '/api/homes', { alias: 'Casa', address: 'Calle de Prueba 1', zoneId: 'salamanca' }, jorge)).home;
  const pm = (await api('POST', '/api/paymethods', { last4: '4242' }, jorge)).method;
  const r = (await api('POST', '/api/requests', { profileId: 'sara', spec: { type: 'once', date: addDays(ref, 1), start: 540, dur: 180 }, tasks: ['habitual'], homeId: home.id, payMethodId: pm.id }, jorge)).request;
  await api('POST', `/api/requests/${r.id}/accept`, {}, sara);
  const v = (await api('GET', `/api/requests/${r.id}`, null, jorge)).request.visits[0];
  await api('POST', '/api/demo/clock', { visitId: v.id, phase: 'start' });
  await api('POST', `/api/visits/${v.id}/event`, { type: 'empezar' }, sara);
  await api('POST', '/api/demo/clock', { visitId: v.id, phase: 'end' });
  await api('POST', `/api/visits/${v.id}/event`, { type: 'terminar', tasksDone: [] }, sara);
  await api('POST', `/api/visits/${v.id}/confirm`, {}, jorge);
  const r2 = (await api('POST', '/api/requests', { profileId: 'sara', spec: { type: 'once', date: addDays(ref, 9), start: 540, dur: 180 }, tasks: ['habitual'], homeId: home.id, payMethodId: pm.id }, jorge)).request;
  await api('POST', `/api/requests/${r2.id}/accept`, {}, sara);
  for (const width of [320, 390]) {
    const ctx = await browser.newContext({ viewport: { width, height: 800 }, locale: 'es-ES' });
    const page = await ctx.newPage();
    const errs = []; page.on('pageerror', (e) => errs.push(e.message));
    const w = (ms = 500) => page.waitForTimeout(ms);
    const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    await page.goto(base + '/cuenta'); await w(600); await page.click('[data-act=openDemo]'); await page.click('[data-login=u_jorge]'); await w(700);
    await step(`[${width}] Mi hogar lleva al espacio «Con Sara»`, async () => {
      await page.goto(base + '/mi-hogar'); await w(1000);
      await page.locator('a[href^="/relacion/"]').first().click(); await w(1200);
      if (!(await page.locator('.pad h1').innerText()).includes('Con Sara')) throw new Error(await page.locator('.pad h1').innerText());
      if (!(await page.getByText('PRÓXIMA VISITA').count())) throw new Error('sin próxima visita');
      if (await overflow() > 0) throw new Error(`desborda ${await overflow()} px`);
      if (shots) await page.screenshot({ path: `${shots}/rel-${width}.png`, fullPage: true });
    });
    await step(`[${width}] Aplazar una visita desde la relación abre el cambio de solo esa visita`, async () => {
      await page.locator('[data-act=visitManage]').first().click(); await w(300); await page.locator('.panel [data-act=relMove]').click(); await w(800);
      const t = await page.locator('.panel').innerText();
      if (!/hora|día|fecha/i.test(t)) throw new Error(t.slice(0, 200));
      await page.keyboard.press('Escape'); await w(300);
      if (await page.locator('.panel').count()) await page.locator('.panel [data-close]').first().click().catch(() => {});
      await w(300);
    });
    await step(`[${width}] Organizar visitas habituales: días, desplegables, pago semanal y envío`, async () => {
      await page.locator('[data-act=relOrganize]').click(); await w(1500);
      const P = page.locator('.panel');
      await P.locator('[data-k=day][data-v="4"]').click(); await w(1200);
      await P.locator('select[data-s=weeks]').selectOption('4'); await w(1200);
      await P.locator('input[value=semana]').check(); await w(300);
      const t = await P.innerText();
      if (!/Sara puede \d+ de \d+ fechas/.test(t)) throw new Error(t.replace(/\n+/g, ' | ').slice(0, 300));
      if (!t.includes('cada viernes')) throw new Error('no explica cuándo se cobra');
      if (shots) await P.screenshot({ path: `${shots}/rel-habitual-${width}.png` });
      if (await overflow() > 0) throw new Error(`desborda ${await overflow()} px`);
      if (width === 390) {
        const send = P.locator('[data-k=send]');
        if (await send.isDisabled()) { for (const b of await P.locator('[data-k=skip]').all()) await b.click(); await w(200); }
        await send.click(); await w(1500);
        if (!(await page.getByText('Pendiente').count())) throw new Error('no aparece la propuesta pendiente');
        return 'enviada; queda pendiente de Sara';
      }
      await P.locator('[data-close]').last().click(); await w(300);
    });
    if (errs.length) { results.push(['✗', `[${width}] errores de JavaScript`]); console.log('✗', errs); }
    await ctx.close();
  }
}
await browser.close(); server.close();
const bad = results.filter((r) => r[0] === '✗').length;
console.log(`${results.length - bad}/${results.length} pasos correctos`);
process.exit(bad ? 1 : 0);
