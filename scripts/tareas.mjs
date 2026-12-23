// Recorrido en el navegador de «Qué hacer cada día» (pruebas 141–148): el hogar organiza las tareas de cada día,
// prepara una visita concreta, y quien limpia lo ve, lo marca durante la visita y al terminar sale lo pendiente.
// Uso: node scripts/tareas.mjs   (TAR_SHOTS=carpeta para guardar capturas)
import { startServer } from '../server/index.js';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
import { addDays, weekday } from '../public/shared/time.js';
const { chromium } = createRequire(import.meta.url)('playwright');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-tar-'));
const { server, port } = await startServer({ port: 0, dbFile: path.join(tmp, 'db.json'), quiet: true });
const base = `http://localhost:${port}`;
const shots = process.env.TAR_SHOTS; if (shots) fs.mkdirSync(shots, { recursive: true });
const browser = await chromium.launch();
const results = [];
const step = async (name, fn) => { try { const n = await fn(); results.push(['✓', name]); console.log('✓', name, n ? `· ${n}` : ''); } catch (e) { results.push(['✗', name]); console.log('✗', name, '—', e.message.split('\n')[0]); } };
const api = async (method, p, body, token) => (await fetch(base + p, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined })).json();

for (const width of [320, 390]) {
  await api('POST', '/api/demo/reset');
  const ref = (await api('GET', '/api/config')).demo.refMonday;
  const jorge = (await api('POST', '/api/demo/login', { userId: 'u_jorge', mode: 'client' })).token;
  const sara = (await api('POST', '/api/demo/login', { userId: 'u_sara', mode: 'pro' })).token;
  const home = (await api('POST', '/api/homes', { alias: 'Casa', address: 'Calle de Prueba 1', zoneId: 'salamanca' }, jorge)).home;
  const pm = (await api('POST', '/api/paymethods', { last4: '4242' }, jorge)).method;
  const visits = [];
  for (const d of [1, 3]) {
    const r = (await api('POST', '/api/requests', { profileId: 'sara', spec: { type: 'once', date: addDays(ref, d), start: 9 * 60, dur: 180 }, tasks: ['habitual', 'plancha'], homeId: home.id, payMethodId: pm.id }, jorge)).request;
    await api('POST', `/api/requests/${r.id}/accept`, {}, sara);
    visits.push((await api('GET', `/api/requests/${r.id}`, null, jorge)).request.visits[0].id);
  }
  const rel = (await api('GET', '/api/relations/with/sara', null, jorge)).relation.id;
  const wd = weekday(addDays(ref, 1));
  const ctx = await browser.newContext({ viewport: { width, height: 800 }, locale: 'es-ES' });
  const page = await ctx.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(e.message));
  const w = (ms = 500) => page.waitForTimeout(ms);
  const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  const as = async (token) => { await page.goto(base + '/'); await page.evaluate((t) => localStorage.setItem('ch.token', JSON.stringify(t)), token); };
  const shot = (n) => shots && page.screenshot({ path: path.join(shots, `${width}-${n}.png`), fullPage: true });

  await as(jorge);
  await step(`[${width}] 141 · Desde «Con Sara» se llega a «Lo que hay que hacer cada día»`, async () => {
    await page.goto(base + `/relacion/${encodeURIComponent(rel)}`); await w(1200);
    await page.click(`a[href="/relacion/${encodeURIComponent(rel)}/tareas"]`); await w(1000);
    if (!(await page.locator('.pad h1').innerText()).includes('Lo que hay que hacer')) throw new Error('no se abre');
    const tabs = await page.locator('.plan-tab').allInnerTexts();
    if (!tabs.includes('Siempre') || tabs.length < 3) throw new Error(tabs.join('|'));
    if (await overflow() > 0) throw new Error('se sale de la pantalla');
    return tabs.join(' · ');
  });
  await step(`[${width}] 142 · Elegir las tareas de un día y por dónde empezar; el desplegable se rehace al marcar`, async () => {
    await page.click(`.plan-tab[data-k="${wd}"]`); await w(300);
    for (const n of ['Cocina', 'Baños', 'Plancha']) await page.locator('#planForm .chip-opt', { hasText: new RegExp(`^\\s*${n}\\s*$`) }).first().click();
    await w(200);
    const opts = (await page.locator('#planForm .chip-opt:has(input[name=first])').allInnerTexts()).map((x) => x.trim());
    if (!opts.includes('Plancha') || opts.includes('Salón')) throw new Error(opts.join('|'));
    await page.locator('#planForm .chip-opt:has(input[name=first][value=cocina])').click();
    await page.locator('#planForm summary', { hasText: 'Que no haga' }).click(); await w(200); await page.locator('#planForm .chip-opt:has(input[name=skip])', { hasText: 'Cristales por dentro' }).click();
    await page.fill('#planForm textarea[name=note]', 'Los productos están bajo el fregadero');
    await shot('141-plan');
    // Pasar a «Siempre» y volver no pierde lo marcado
    await page.click('.plan-tab[data-k="0"]'); await w(300);
    await page.click(`.plan-tab[data-k="${wd}"]`); await w(300);
    if (!(await page.locator('#planForm textarea[name=note]').inputValue()).includes('fregadero')) throw new Error('se ha perdido al cambiar de día');
    if (await page.locator('.btns .btn.primary').count() !== 1) throw new Error('debe haber un solo botón principal');
  });
  await step(`[${width}] 143 · «Guardar y avisar a Sara» guarda y vuelve a la relación`, async () => {
    await page.click('.btns .btn.primary'); await w(1200);
    if (!page.url().endsWith(`/relacion/${encodeURIComponent(rel)}`)) throw new Error(page.url());
    const p = await api('GET', `/api/relations/${encodeURIComponent(rel)}/plan`, null, sara);
    const d = p.days[String(wd)];
    if (!d || d.first !== 'cocina' || d.tasks[0] !== 'cocina' || !d.skip.includes('cristales')) throw new Error(JSON.stringify(d));
  });
  await step(`[${width}] 144 · En la visita: «Lo que hay que hacer» y «Preparar esta visita» solo para esa`, async () => {
    await page.goto(base + `/visitas/${visits[0]}`); await w(1200);
    const card = (await page.locator('.plan-card').innerText()).replace(/\s+/g, ' ');
    if (!card.includes('Empieza por: Cocina') || !card.includes('No hace falta: Cristales')) throw new Error(card);
    await page.click('[data-act=prepVisit]'); await w(600);
    await page.locator('#prepForm .chip-opt', { hasText: 'Nevera por dentro' }).first().click(); await w(200);
    await page.locator('#prepForm .chip-opt:has(input[name=first][value=nevera])').click();
    await shot('144-preparar');
    await page.click('#prepForm button.btn.primary'); await w(1000);
    const c2 = (await page.locator('.plan-card').innerText()).replace(/\s+/g, ' ');
    if (!c2.includes('Preparado para esta visita') || !c2.includes('Empieza por: Nevera')) throw new Error(c2);
    const other = await api('GET', `/api/visits/${visits[1]}`, null, sara);
    if (other.plan.source === 'visita') throw new Error('ha cambiado la otra visita');
    if (await overflow() > 0) throw new Error('se sale de la pantalla');
  });
  await as(sara);
  await step(`[${width}] 145 · Sara lo ve en la visita y lo marca mientras trabaja`, async () => {
    await api('POST', '/api/demo/clock', { visitId: visits[0], phase: 'start' });
    await api('POST', `/api/visits/${visits[0]}/event`, { type: 'empezar' }, sara);
    await page.goto(base + `/visitas/${visits[0]}`); await w(1300);
    const boxes = page.locator('input[data-plancheck]');
    if (await boxes.count() < 3) throw new Error('faltan casillas');
    await page.locator('.plan-check', { hasText: 'Nevera por dentro' }).click(); await w(500);
    await page.locator('.plan-check', { hasText: 'Cocina' }).click(); await w(500);
    await shot('145-marcar');
    const v = await api('GET', `/api/visits/${visits[0]}`, null, sara);
    if (!v.visit.checks?.nevera || !v.visit.checks?.cocina) throw new Error(JSON.stringify(v.visit.checks));
    await page.reload(); await w(1200);
    if (!(await page.locator('.plan-check', { hasText: 'Nevera por dentro' }).locator('input').isChecked())) throw new Error('no se mantiene al recargar');
  });
  await step(`[${width}] 146 · Al terminar, lo marcado sale hecho y lo demás queda pendiente`, async () => {
    await api('POST', '/api/demo/clock', { visitId: visits[0], phase: 'end' });
    await page.goto(base + `/visitas/${visits[0]}/cierre`); await w(1200);
    const checked = await page.locator('input[name=done]:checked').evaluateAll((l) => l.map((x) => x.value));
    const unchecked = await page.locator('input[name=done]:not(:checked)').evaluateAll((l) => l.map((x) => x.value));
    if (!checked.includes('Nevera por dentro') || !checked.includes('Cocina') || !unchecked.length) throw new Error(`${checked} / ${unchecked}`);
    await shot('146-cierre');
    await page.click('form[data-submit=finishVisit] button.btn.primary'); await w(1200);
    const v = await api('GET', `/api/visits/${visits[0]}`, null, jorge);
    if (!unchecked.every((u) => v.visit.tasksPending.includes(u))) throw new Error(JSON.stringify(v.visit.tasksPending));
    return `pendiente: ${v.visit.tasksPending.join(', ')}`;
  });
  await as(jorge);
  await step(`[${width}] 147 · Resumen del mes: pagado, pendiente y programado, por persona`, async () => {
    await page.goto(base + '/mi-hogar'); await w(1200);
    await page.click('a[href="/resumen?como=hogar"] >> nth=0'); await w(1200);
    const t = (await page.locator('.res-grid').innerText()).replace(/\s+/g, ' ');
    if (!/PAGADO/.test(t) || !/PENDIENTE DE PAGO/.test(t) || !/PROGRAMADO/.test(t)) throw new Error(t);
    if (!(await page.locator('.res-row', { hasText: 'Sara' }).count())) throw new Error('falta Sara');
    if (await overflow() > 0) throw new Error('se sale de la pantalla');
    await shot('147-resumen');
  });
  await step(`[${width}] 148 · Guía de alta: informa, prepara el mensaje y enlaza a la web oficial, sin marcar nada como hecho`, async () => {
    const r = (await api('POST', '/api/requests', { profileId: 'sara', spec: { type: 'weekly', startDate: addDays(ref, 14), days: [2], start: 9 * 60, dur: 180, weeks: 4 }, tasks: ['habitual'], homeId: home.id, payMethodId: pm.id }, jorge)).request;
    await api('POST', `/api/requests/${r.id}/accept`, {}, sara);
    await page.goto(base + `/relacion/${encodeURIComponent(rel)}`); await w(1200);
    await page.click(`a[href="/relacion/${encodeURIComponent(rel)}/contratacion"]`); await w(1000);
    if (!(await page.locator('main').innerText()).includes('En Chachat todavía no se puede') && !(await page.locator('details', { hasText: 'Una empresa' }).count())) throw new Error('falta la opción de empresa');
    await page.locator('summary', { hasText: 'Yo, directamente' }).click(); await page.click(`a[href="/relacion/${encodeURIComponent(rel)}/alta"]`); await w(1000);
    const t = await page.locator('main').innerText();
    if (!t.includes('no hace el alta ni la marca como hecha') || !t.includes('pendiente de revisión jurídica')) throw new Error('faltan los avisos');
    if ((await page.locator('a[href="https://www.seg-social.es"]').count()) !== 1) throw new Error('falta el enlace oficial');
    if (await page.locator('input[type=checkbox]').count()) throw new Error('no debe haber casillas de «hecho»');
    if (await overflow() > 0) throw new Error('se sale de la pantalla');
    await shot('148-alta');
  });
  if (errs.length) { results.push(['✗', 'errores JS']); console.log('✗ errores JS', errs.slice(0, 3)); }
  await ctx.close();
}
await browser.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true });
const okN = results.filter((r) => r[0] === '✓').length;
console.log(`\n${okN}/${results.length} pasos correctos`);
process.exit(okN === results.length ? 0 : 1);
