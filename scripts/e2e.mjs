// Recorrido de interfaz (390×844): Prueba A completa y Prueba B hasta la agenda,
// con capturas para revisión y comprobaciones de maquetación.
// Uso: npm run e2e        (arranca su propio servidor con una base temporal)
//      npm run capturas   (igual, y guarda las capturas en docs/capturas)
//      npm run e2e:web    (la versión sin servidor de web/index.html, con los datos en el navegador)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../server/index.js';
import { addDays } from '../public/shared/time.js';

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require('playwright')); } catch { console.error('Necesitas Playwright para el recorrido de interfaz (npm i -D playwright).'); process.exit(1); }

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = process.argv.includes('--capturas');
const outDir = path.join(root, 'docs', 'capturas');
if (SHOTS) fs.mkdirSync(outDir, { recursive: true });
const LOCAL = process.argv.includes('--web');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'chachat-e2e-'));
const { server, port } = LOCAL ? await staticWeb() : await startServer({ port: 0, dbFile: path.join(tmp, 'db.json'), quiet: true });
// En la versión web la ruta va en el fragmento: /index.html#/buscar
const base = LOCAL ? `http://localhost:${port}/index.html#` : `http://localhost:${port}`;
// La versión web se prueba sobre dist/, exactamente lo que se publica (construido en el momento).
async function staticWeb() {
  const http = await import('node:http');
  const { execFileSync } = await import('node:child_process');
  execFileSync(process.execPath, [path.join(root, 'scripts', 'build-web.mjs')], { stdio: 'ignore' });
  const dist = path.join(root, 'dist');
  const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml' };
  const srv = http.createServer((req, res) => {
    const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    const file = p === '/' || p === '/index.html' ? path.join(dist, 'index.html') : /^\/(public|server)\//.test(p) && !p.includes('..') ? path.join(dist, p) : null;
    if (!file || !fs.existsSync(file)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'content-type': types[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((r) => srv.listen(0, r));
  return { server: srv, port: srv.address().port };
}
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: SHOTS ? 2 : 1, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
const page = await ctx.newPage();
const problems = [];
page.on('pageerror', (e) => problems.push(`Error de página en ${page.url()}: ${e.message}`));
page.on('dialog', (d) => d.accept());
const results = [];
const step = async (name, fn) => {
  try { await fn(); results.push(['ok', name]); console.log('✓', name); }
  catch (e) { results.push(['FALLO', name, e.message.split('\n')[0]]); console.log('✗', name, '—', e.message.split('\n')[0]); throw e; }
};
const wait = (ms = 500) => page.waitForTimeout(ms);
const text = async () => (await page.evaluate(() => document.body.innerText)).replace(/[\u00a0\u202f]/g, ' ');
const expectText = async (s) => { const t = await text(); if (!t.includes(s)) throw new Error(`No aparece «${s}»${process.env.E2E_DEBUG ? ' · ' + t.slice(-600) : ''}`); };
const shot = async (name) => { if (SHOTS) { await page.evaluate(() => document.querySelector('.toast')?.remove()); await wait(300); await page.screenshot({ path: path.join(outDir, `${name}.png`) }); } };
const click = async (sel) => { try { await page.locator(sel).first().click({ timeout: 5000 }); } catch (e) { throw new Error(`No se pudo pulsar ${sel} en ${page.url().replace(base, "")}`); } await wait(); };
const demoLogin = async (userId, mode) => { await page.goto(base + '/cuenta'); await wait(700); await click('[data-act=openDemo]'); await click(mode ? `[data-login=${userId}][data-mode=${mode}]` : `[data-login=${userId}]`); await wait(700); };
const overflow = () => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

let ref;
if (LOCAL) { await page.goto(base + '/'); await wait(800); ref = await page.evaluate(async () => (await (await import('./public/core.js')).api('/config')).demo.refMonday); }
else ref = (await (await fetch(`${base}/api/config`)).json()).demo.refMonday;
const fri = addDays(ref, 4);

try {
  await step('A1 · Portada compacta: una sola barra de búsqueda y perfiles debajo', async () => {
    await page.goto(base + '/'); await wait(800);
    await expectText('¿Dónde necesitas ayuda?');
    await expectText('Cualquier día · Cualquier horario');
    await expectText('Ofrecer mis servicios');
    const t = await text();
    if (/undefined|NaN|\bnull\b|\[object Object\]|Invalid Date/.test(t)) throw new Error('Texto técnico visible en la portada');
    if (/empezar por el baño/i.test(t)) throw new Error('Sigue el ejemplo de orden de habitaciones');
    if (await page.$('#hso')) throw new Error('El buscador no debería abrirse solo');
    if ((await overflow()) > 0) throw new Error('Desbordamiento horizontal en la portada');
    await shot('01-inicio');
  });
  await step('A2 · Buscador a pantalla completa: Chamberí · el viernes a las 17:00 · limpieza de casa, 1 hora', async () => {
    await click('.hs-pill-main'); await wait(300);
    if (!(await page.$('#hso'))) throw new Error('No se abre el buscador');
    await expectText('¿Dónde necesitas ayuda?'); await expectText('Borrar todo');
    await page.fill('#hsq', 'chamberi'); await wait(200);
    await click('[data-act=hsPick][data-zone=chamberi]'); await wait(200);
    await expectText('¿Para cuándo necesitas ayuda?');
    await expectText('Chamberí');
    await click('[data-act=hsFreq][data-v=once]');
    if (!(await page.$(`[data-act=hsDate][data-date="${fri}"]`))) await click('[data-act=hsMonth]:not([disabled]) >> nth=-1');
    await click(`[data-act=hsDate][data-date="${fri}"]`);
    await click('[data-act=hsTime][data-v=hora]');
    await click('[data-act=hsStart][data-v="1020"]');
    await expectText('A las 17:00');
    await click('[data-act=hsDone][data-k=when]');
    await expectText('¿Con qué necesitas ayuda?'); await expectText('Puedes elegir varias opciones.');
    await click('[data-act=hsTask][data-v=habitual]');
    await click('[data-act=hsDur][data-v="-30"]'); await click('[data-act=hsDur][data-v="-30"]');
    await expectText('1 hora'); await expectText('De 17:00 a 18:00');
    await wait(900);
    const go = await page.textContent('#hsGo');
    if (!/^Ver \d+ profesional(es)?$/.test(go.trim())) throw new Error(`Botón sin recuento real: «${go}»`);
    if ((await overflow()) > 0) throw new Error('Desbordamiento horizontal en el buscador');
    await shot('01b-buscador');
    // Cerrar conserva la búsqueda y la barra la resume
    await click('[data-act=hsClose]'); await wait(200);
    const pill = await page.textContent('#hsPill');
    if (!pill.includes('Chamberí') || !pill.includes('17:00')) throw new Error(`La barra no resume la búsqueda: «${pill}»`);
    await click('.hs-pill-main'); await wait(300);
    await click('#hsGo');
  });
  await step('A3 · Resultados: Ana a 18,90 € por visita (con gastos de gestión)', async () => {
    await wait(1000);
    await expectText('libre tu horario');
    await expectText('Ana P.');
    await expectText('18,90 € por visita');
    if ((await overflow()) > 0) throw new Error('Desbordamiento horizontal en resultados');
    await shot('02-resultados');
  });
  await step('A4 · Mapa con precios y tarjeta inferior', async () => {
    await click('a[href="/resultados/mapa"]'); await wait(800);
    await expectText('Ana P.');
    await shot('03-mapa');
    await click('a[href="/resultados"]');
  });
  await step('A5 · Guardar a Ana como invitada (corazón + Deshacer)', async () => {
    await click('[data-act=toggleFav][data-id=ana]');
    await expectText('Deshacer');
  });
  await step('A6 · Perfil de Ana', async () => {
    await click('.name a[href="/p/ana"]'); await wait(900);
    await expectText('Así trabajo');
    await shot('04-perfil');
  });
  await step('A7 · Mensaje como invitada se recupera tras entrar', async () => {
    await click('.action-bar a[href^="/mensajes/nuevo"]'); await wait(800);
    await page.fill('#msg', 'Hola, Ana. ¿Te vendría bien el viernes a las 17:00?');
    await click('button[aria-label=Enviar]');
    await page.fill('main input', 'marina@ejemplo.test'); await page.keyboard.press('Enter'); await wait(800);
    // Código real de un solo uso: en el modo de pruebas se muestra en pantalla (no se envía nada).
    const code = (await page.textContent('#test-code')).trim();
    await page.fill('#code', code); await page.keyboard.press('Enter'); await wait(1200);
    const v = await page.inputValue('#msg');
    if (v !== 'Hola, Ana. ¿Te vendría bien el viernes a las 17:00?') throw new Error(`Texto recuperado: «${v}»`);
    // Teclado abierto: simulamos una ventana baja y comprobamos que «Enviar» sigue visible.
    await page.setViewportSize({ width: 390, height: 480 });
    await page.focus('#msg'); await wait(300);
    const box = await page.locator('button[aria-label=Enviar]').boundingBox();
    if (!box || box.y + box.height > 480) throw new Error('El teclado tapa el botón Enviar');
    await page.setViewportSize({ width: 390, height: 844 });
    await click('button[aria-label=Enviar]'); await wait(800);
    await expectText('Enviado');
  });
  await step('A8 · Solicitud: resumen económico, cuánto se autoriza y envío', async () => {
    await page.goto(base + '/p/ana'); await wait(900);
    await click('[data-act=startBooking]'); await wait(800);
    await click('.action-bar .btn.primary'); await wait(1000);
    await expectText('Resumen económico'); await expectText('Gastos de gestión de Chachat'); await expectText('Cuánto se autoriza ahora');
    // Si la visita es dentro del plazo de preautorización se retiene al enviar; si no, se retiene más tarde.
    const bar = (await page.evaluate(() => document.querySelector('.action-bar')?.innerText || '')).replace(/[\u00a0\u202f]/g, ' ');
    if (!bar.includes('Autorizar 18,90 € y solicitar') && !bar.includes('Solicitar · hoy no se retiene nada')) throw new Error(`Botón inesperado: ${bar}`);
    await shot('06-resumen');
    await click('.action-bar .btn.primary'); await wait(1000);
    await expectText('Has enviado tu solicitud a Ana');
  });
  await step('A9 · Ana ve el desglose de comisiones y acepta', async () => {
    await demoLogin('u_ana', 'pro');
    await page.goto(base + '/profesional/solicitudes'); await wait(900);
    await click('main a[href^="/profesional/solicitudes/req"]'); await wait(900);
    await expectText('RECIBIRÁS'); await expectText('Comisión ordinaria Chachat');
    await shot('07-solicitud-profesional');
    await click('[data-act=proAccept]'); await wait(1000);
    await expectText('Reserva con Marina');
  });
  await step('A10 · Marina ve la reserva confirmada', async () => {
    await demoLogin('u_marina');
    await page.goto(base + '/reservas'); await wait(900);
    await expectText('Confirmada');
  });
  await step('A11 · Reloj de pruebas, Ana empieza y termina', async () => {
    await demoLogin('u_ana', 'pro');
    await page.getByText('Ver visita').first().click(); await wait(900);
    await click('[data-act=demoClock][data-phase=start]'); await wait(800);
    await click('[data-act=visitEvent][data-t=empezar]'); await wait(800);
    await click('[data-act=demoClock][data-phase=end]'); await wait(800);
    await click('a[href$="/cierre"]'); await wait(800);
    await click('form[data-submit=finishVisit] button.btn.primary, .action-bar .btn.primary'); await wait(1000);
  });
  await step('A12 · Marina confirma y paga 18,90 €, recibo de prueba', async () => {
    await demoLogin('u_marina');
    await page.goto(base + '/'); await wait(900);
    await page.getByText('Confirmar y pagar').first().click(); await wait(900);
    await click('[data-act=confirmPay]'); await wait(1200);
    await expectText('Cobrado 18,90 €');
    await page.getByText('Ver recibo').first().click(); await wait(900);
    await expectText('Recibo de prueba · Sin valor fiscal');
    await shot('08-recibo');
    if (LOCAL) {
      // Sin servidor no hay descarga: el PDF se abre dentro de la página
      await click('a[href*="/pdf"]'); await wait(900);
      const ok = await page.evaluate(async () => { const fr = document.querySelector('.panel iframe'); if (!fr) return 'sin panel'; const b = await (await fetch(fr.src)).text(); return b.startsWith('%PDF') ? 'ok' : 'no es PDF'; });
      if (ok !== 'ok') throw new Error(`PDF del recibo: ${ok}`);
      await page.screenshot({ path: path.join(tmp, 'pdf.png') }); console.log('  captura del PDF:', path.join(tmp, 'pdf.png'));
      await click('.panel [data-close]');
    }
    await page.goBack(); await wait(900);
  });
  await step('A13 · Una única opinión vinculada a la visita', async () => {
    await page.check('input[name=stars][value="5"]');
    await page.fill('textarea[name=text]', 'Puntual y muy cuidadosa con todo.');
    await click('form[data-submit=reviewPreview] button.btn.primary');
    await click('[data-pub]'); await wait(1000);
    await expectText('Ya has publicado una opinión');
  });
  await step('A14 · Sobrevive a una recarga (datos guardados)', async () => {
    await page.reload(); await wait(1200);
    await expectText('Ya has publicado una opinión');
  });

  // ── Prueba B por la interfaz (calendario semanal, alternativa de Lucía, agenda)
  await step('B1 · Martes y jueves 10:00–12:00 durante 4 semanas', async () => {
    if (LOCAL) { await page.evaluate(async () => { await (await import('./public/core.js')).api('/demo/reset', { method: 'POST' }); localStorage.removeItem('ch.token'); }); await page.goto(base + '/buscar'); await page.reload(); }
    else { await fetch(`${base}/api/demo/reset`, { method: 'POST' }); await page.goto(base + '/buscar'); }
    await wait(600);
    await demoLogin('u_marina');
    await page.goto(base + '/buscar/frecuencia?next=%2Fbuscar%2Fcuando%3Fnext%3D%252Fresultados'); await wait(700);
    await click('[data-act=setFreq][data-v=weekly]');
    for (const d of await page.locator('[data-act=toggleDay][aria-pressed=true]').all()) { await d.click(); await wait(200); }
    await click('[data-act=toggleDay][data-d="2"]');
    await click('[data-act=toggleDay][data-d="4"]');
    await click('[data-act=stepNext]');
    await click(`[data-act=pickStartDate][data-date="${ref}"]`);
    await page.selectOption('[data-change=weeklyStart]', '600'); await wait(500);
    // La portada usa una sola duración por visita: aquí llega la de 1 hora de A2 y se amplía a 2.
    await click('[data-act=durStep][data-scope=weekly][data-d="30"]'); await click('[data-act=durStep][data-scope=weekly][data-d="30"]'); await wait(300);
    await expectText('8 visitas · 2 horas cada una');
    await shot('05-calendario-semanal');
    await click('[data-act=stepNext]'); await wait(1000);
    await expectText('33,60 € la primera · 32,96 € las siguientes'); await expectText('8 visitas · 264,32 €');
  });
  await step('B2 · «Ver con este cambio» y solicitud de 8 visitas · 247,80 € (5 % la primera, 3 % las siguientes)', async () => {
    // La alternativa parcial se ve en la misma lista: 7 de 8 frente a 8 de 8
    await expectText('Si puedes cambiar la hora');
    await expectText('Puede 7 de 8 fechas');
    await page.getByText('Ver con este cambio').first().click(); await wait(1000);
    await click('[data-act=startBooking]'); await wait(800);
    await click('.action-bar .btn.primary'); await wait(1000);
    await expectText('Primera semana (2 visitas)'); await expectText('Total de las 8 visitas');
    await expectText('247,80 €');
    await click('.action-bar .btn.primary'); await wait(1000);
  });
  await step('B3 · Lucía acepta y su agenda muestra el jueves a las 11:00', async () => {
    await demoLogin('u_lucia', 'pro');
    await page.goto(base + '/profesional/solicitudes'); await wait(900);
    await click('main a[href^="/profesional/solicitudes/req"]'); await wait(900);
    await click('[data-act=proAccept]'); await wait(1000);
    await page.goto(base + '/profesional/agenda?vista=lista'); await wait(900);
    await expectText('11:00\n13:00');
    await page.goto(base + `/profesional/agenda?vista=semana&dia=${addDays(ref, 7)}`); await wait(900);
    await shot('09-agenda-profesional');
  });

  // ── Dinero: profesional y equipo
  await step('C1 · Marina abre la cancelación y ve el desglose completo antes de confirmar', async () => {
    await demoLogin('u_marina');
    await page.goto(base + '/reservas'); await wait(900);
    await click('main a[href^="/reservas/req"]'); await wait(900);
    const btn = page.locator('[data-act=cancelDates]').first();
    if (!(await btn.count())) throw new Error('No hay botón de cancelar en la reserva');
    await btn.click(); await wait(1200);
    await expectText('Importe de la visita'); await expectText('Mantener reserva'); await expectText('Confirmar cancelación');
    await shot('10-cancelacion-desglose');
    await click('[data-x=keep]'); await wait(400);
  });
  await step('C2 · Ana: Mi saldo, cuenta de cobro y calculadora (sin niveles)', async () => {
    await demoLogin('u_ana', 'pro');
    await page.goto(base + '/profesional/saldo'); await wait(900);
    await expectText('Disponible'); await expectText('Pendiente'); await expectText('Movimientos');
    await shot('11-mi-saldo');
    // Los niveles se han retirado: la dirección antigua lleva a la calculadora.
    await page.goto(base + '/profesional/nivel'); await wait(900);
    if (!page.url().endsWith('/profesional/calculadora')) throw new Error(`/profesional/nivel lleva a ${page.url()}`);
    if (await page.getByText('Tu nivel').count()) throw new Error('Sigue apareciendo «Tu nivel»');
    await page.goto(base + '/profesional/cobros'); await wait(900);
    await expectText('Tu cuenta de cobro');
    await page.goto(base + '/profesional/calculadora'); await wait(900);
    await expectText('Primer servicio con un cliente nuevo'); await expectText('Siguientes servicios con ese cliente');
    await shot('13-calculadora');
  });
  await step('C3 · Equipo: finanzas, tarifas, promociones y simulador', async () => {
    await demoLogin('u_soporte');
    await page.goto(base + '/gestion/finanzas'); await wait(1200);
    await expectText('Dinero procesado'); await expectText('Ingresos brutos'); await expectText('Conciliación');
    await shot('14-finanzas');
    await page.goto(base + '/gestion/tarifas'); await wait(900);
    await expectText('Nueva versión'); await expectText('Aprobación comercial');
    await page.goto(base + '/gestion/promociones'); await wait(900);
    await expectText('Nueva promoción');
    await page.goto(base + '/gestion/simulador'); await wait(900);
    await expectText('Estimación, no datos reales'); await expectText('50.000');
    await shot('15-simulador');
  });

  // ── Anchuras
  await step('Sin desbordamiento horizontal a 320, 360, 390 y 430 px', async () => {
    const paths = ['/buscar', '/resultados', '/p/elena', '/reservar/resumen', '/profesional/hoy', '/profesional/agenda?vista=semana', '/reservas', '/cuenta', '/profesional/saldo', '/profesional/nivel', '/profesional/calculadora'];
    const bad = [];
    for (const w of [320, 360, 390, 430]) {
      await page.setViewportSize({ width: w, height: 800 });
      for (const p of paths) { await page.goto(base + p); await wait(600); const o = await overflow(); if (o > 1) bad.push(`${p} a ${w}px (+${o}px)`); }
    }
    await page.setViewportSize({ width: 390, height: 844 });
    if (bad.length) throw new Error(bad.join('; '));
  });
} catch {
  // ya registrado
} finally {
  await browser.close();
  server.close();
  fs.rmSync(tmp, { recursive: true, force: true });
  const failed = results.filter((r) => r[0] !== 'ok');
  if (problems.length) console.log('\nErrores de página:\n' + problems.join('\n'));
  console.log(`\n${results.length - failed.length}/${results.length} pasos correctos${SHOTS ? ` · capturas en ${path.relative(root, outDir)}` : ''}`);
  process.exitCode = failed.length || problems.length ? 1 : 0;
}
