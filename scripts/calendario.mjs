// Recorrido en el navegador del calendario público (pruebas 131–140): perfil de Sara, mes siguiente,
// horas libres del día, empieza y termina, precio y solicitar visita; después, el espacio «Con Sara», aplazar y visitas habituales con pago semanal.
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
  const goDay = async (d) => { let el = page.locator(`.avd[data-v="${d}"]`); for (let k = 0; k < 3 && !(await el.count()); k++) { await page.click('[data-av=month][data-v="1"]'); await w(700); } await el.evaluate((x) => x.click()); await w(900); return el; };
  const ranges = async () => (await page.locator('.av-hours-box .hr-list > *').allInnerTexts()).map((x) => x.trim());
  await step(`[${width}] 131 · Al tocar un día salen sus horas libres; lo ocupado no se enseña (Mercedes trabaja los lunes 8:30–12:30 en otra casa)`, async () => {
    await page.goto(base + '/p/mercedes'); await w(1500);
    await goDay(ref); // lunes
    const r = await ranges(), t = await page.locator('#cuando').innerText();
    if (!r.length) throw new Error('sin horas libres');
    for (const x of r) { const [a, b] = x.split(' – '); if (a < '12:30' && b > '08:30') throw new Error(`ofrece una hora ocupada: ${x}`); }
    if (/Ocupado|otra casa/i.test(t)) throw new Error('enseña lo que ocupa su agenda');
    if (shots) await page.locator('#cuando').screenshot({ path: `${shots}/cal-${width}-franjas.png` });
    if (await overflow() > 0) throw new Error(`desborda ${await overflow()} px`);
    return r.join(' · ');
  });
  await step(`[${width}] 132 · Por meses: mes siguiente y volver a hoy`, async () => {
    await page.goto(base + '/p/sara'); await w(1500);
    const days = await page.locator('.avd').count(); if (days < 28) throw new Error(`${days} días`);
    const m1 = await page.locator('.avcal-h b').innerText();
    await page.click('[data-av=month][data-v="1"]'); await w(700);
    const m2 = await page.locator('.avcal-h b').innerText(); if (m1 === m2) throw new Error('no cambia de mes');
    if (!(await page.locator('.avd.free').count())) throw new Error('mes siguiente sin días libres');
    await page.click('[data-av=today]'); await w(500);
    return `${m1} → ${m2}`;
  });
  await step(`[${width}] 133 · Un día completo se ve tachado y se dice al tocarlo`, async () => {
    const d = await goDay(busyTue);
    if (!(await d.getAttribute('class')).includes('full')) throw new Error(await d.getAttribute('class'));
    if (!/line-through/.test(await d.locator('span').evaluate((x) => getComputedStyle(x).textDecorationLine + getComputedStyle(x.parentElement).textDecorationLine))) throw new Error('no está tachado');
    if (!(await page.getByText('Completo. Prueba con otro día.').count())) throw new Error('sin explicación: ' + (await page.locator('#avBox').innerText()).replace(/\n+/g, ' | ').slice(-300));
    if (await page.locator('[data-av=today]').count()) { await page.click('[data-av=today]'); await w(500); }
  });
  await step(`[${width}] 135-137 · Empieza y termina con − y +, precio real y «Solicitar visita»`, async () => {
    const tue = addDays(ref, 8), B = (k) => page.locator(`[data-av=step][data-v="${k}"]`), at = async () => (await page.locator('.hs-c b').allInnerTexts()).join('–');
    await goDay(tue);
    if ((await ranges()).join() !== '08:00 – 14:00') throw new Error(`horas: ${await ranges()}`);
    const tap = async (k, n) => { for (let i = 0; i < n && !(await B(k).isDisabled()); i++) { await B(k).click(); await w(120); } };
    await tap('e-', 20); await tap('s-', 20); await tap('e-', 20);
    if ((await at()) !== '08:00–10:00' || !(await B('e-').isDisabled())) throw new Error(`deja menos del mínimo de 2 h: ${await at()}`);
    await tap('e+', 20); if (!(await at()).endsWith('14:00')) throw new Error(`pasa de su horario: ${await at()}`);
    await tap('s+', 20); const last = await at(); if (!last.startsWith('12:00')) throw new Error(`última hora de llegada: ${last}`);
    await tap('s-', 6); while ((await at()).split('–')[0] < '09:00') await tap('s+', 1); while ((await at()).split('–')[0] > '09:00') await tap('s-', 1);
    while ((await at()).split('–')[1] > '12:00') await tap('e-', 1); while ((await at()).split('–')[1] < '12:00') await tap('e+', 1);
    await w(700);
    const sum = await page.locator('.av-line').innerText(), bar = page.locator('.action-bar');
    if (!sum.includes('De 09:00 a 12:00') || !/3 horas · 51\s€/.test(sum) || !/2,55\s€ de gestión/.test(sum) || !/53,55\s€/.test(await bar.innerText())) throw new Error(sum + (await bar.innerText()));
    if (shots) await page.locator('#cuando').screenshot({ path: `${shots}/cal-${width}-horas.png` });
    if (await overflow() > 0) throw new Error(`desborda ${await overflow()} px`);
    if ((await bar.getByText('Solicitar visita', { exact: true }).count()) !== 1) throw new Error('el botón no aparece una sola vez');
    if (await page.locator('#avBox .btn').count()) throw new Error('botones repetidos dentro del calendario');
    await bar.locator('[data-avbook]').click(); await w(1200);
    if (!page.url().includes('/reservar/hogar')) throw new Error(page.url());
    const b = await page.evaluate(() => JSON.parse(sessionStorage.getItem('ch.booking') || 'null'));
    if (!b || b.spec.type !== 'once' || b.spec.date !== tue || b.spec.start !== 540 || b.spec.dur !== 180) throw new Error(JSON.stringify(b?.spec));
    return '09:00–12:00 · 51 € + 2,55 € · una sola visita';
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
    await step(`[${width}] Organizar visitas habituales: días, horas, pago semanal y envío`, async () => {
      await page.locator('.rel-cta [data-act=fixedOpen]').click(); await w(1500);
      const P = page.locator('.panel');
      await P.locator('[data-k=day][data-v="4"]').click(); await w(1200);
      await P.locator('[data-k=weeks][data-v="4"]').click(); await w(1200);
      await P.locator('[data-k=pay][data-v=semana]').click(); await w(300);
      if (await P.locator('select').count()) throw new Error('vuelven los desplegables');
      const t = await P.innerText();
      if (!/Sara puede \d+ de \d+ fechas/.test(t)) throw new Error(t.replace(/\n+/g, ' | ').slice(0, 300));
      if (!t.includes('cada viernes')) throw new Error('no explica cuándo se cobra');
      if (shots) await P.screenshot({ path: `${shots}/rel-habitual-${width}.png` });
      if (await overflow() > 0) throw new Error(`desborda ${await overflow()} px`);
      if (width === 390) {
        const send = P.locator('[data-k=send]');
        if (await send.isDisabled()) { while (await P.locator('[data-k=skip]').count()) await P.locator('[data-k=skip]').first().click(); await w(200); }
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
