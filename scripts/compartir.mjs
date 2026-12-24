// Dos teléfonos distintos (dos navegadores aislados) contra el mismo servidor, tal como se usaría de verdad:
// crear la cuenta, invitar con un enlace, unirse, organizar la semana, hacer la visita, pagar y reiniciar el servidor.
// Uso: node scripts/compartir.mjs [carpeta-capturas]   ·   ANCHO=320 para un teléfono pequeño.
// SERVIDOR=http://localhost:8791 lo prueba contra otro servidor recién creado y vacío (el de Cloudflare en local). Ahí no se puede
// adelantar el reloj ni reiniciar, así que se saltan el día de la visita, el pago y el reinicio.
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const shots = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (!process.env.ANCHO) {
  const res = await Promise.all([[390, 1], [320, 1], [390, 2], [320, 2]].filter(([, e]) => e === 1 || !process.env.SERVIDOR).slice(0, process.env.SERVIDOR ? 1 : 4).map(([w, escena]) => new Promise((ok) => { const c = spawn(process.execPath, [fileURLToPath(import.meta.url), ...(shots ? [shots] : [])], { env: { ...process.env, ANCHO: String(w), ESCENA: String(escena) } }); let t = ''; c.stdout.on('data', (d) => { t += d; }); c.stderr.on('data', (d) => { t += d; }); c.on('close', (code) => { console.log(t.trim()); ok(code); }); })));
  process.exit(res.some(Boolean) ? 1 : 0);
}
process.env.NODE_ENV = 'production';
for (const k of ['RESEND_API_KEY', 'TWILIO_ACCOUNT_SID', 'CHACHAT_RECUPERAR']) delete process.env[k];
const { startServer } = await import('../server/index.js');
const { addDays, mondayOf, localParts, localToMs, weekday } = await import('../public/shared/time.js');
const { chromium } = createRequire(import.meta.url)('playwright');
const width = Number(process.env.ANCHO), tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-dos-')), dbFile = path.join(tmp, 'db.json');
if (shots) fs.mkdirSync(shots, { recursive: true });
const OTRO = process.env.SERVIDOR || '';
let srv = OTRO ? null : await startServer({ port: 0, dbFile, quiet: true, backups: false });
const base = OTRO || `http://localhost:${srv.port}`;
const nb = (s) => String(s).replace(/[\u00a0\u202f]/g, ' ');
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const browser = await chromium.launch();
const people = []; let bad = 0, n = 0;
// Un teléfono: su propio navegador, sin compartir nada con el otro.
async function phone(who) {
  const ctx = await browser.newContext({ viewport: { width, height: 760 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
  await ctx.route('**/fonts.g*', (r) => r.abort());
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const P = { who, ctx, page, errs: [] };
  let going = 0, last = Date.now(); // peticiones en marcha: se espera a que no quede ninguna, sin pausas fijas
  page.on('request', () => { going++; last = Date.now(); });
  for (const ev of ['requestfinished', 'requestfailed']) page.on(ev, () => { going--; last = Date.now(); });
  page.on('pageerror', (e) => P.errs.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/fonts\.g|Failed to load resource/.test(m.text())) P.errs.push(m.text().slice(0, 200)); });
  P.settle = async (ms = 120) => { const t = Date.now(); await page.waitForTimeout(40); while ((going > 0 || Date.now() - last < 90) && Date.now() - t < 6000) await page.waitForTimeout(25); await page.waitForTimeout(ms); };
  P.go = async (p) => { await page.goto(p.startsWith('http') ? p : base + p); await P.settle(); };
  P.click = async (s, o = {}) => { await page.locator(s).first().click(o); await P.settle(); };
  P.tap = async (t, scope = '') => { await page.locator(`${scope} :is(button,a,label,summary):visible`).filter({ hasText: t }).first().click(); await P.settle(); };
  P.fill = (name, v, scope = '') => page.locator(`${scope} [name="${name}"]`).first().fill(v);
  P.text = async (s = 'body') => nb(await page.locator(s).first().innerText());
  P.see = async (...l) => { for (const x of l) { try { await page.waitForFunction((v) => document.body.innerText.replace(/[\u00a0\u202f]/g, ' ').toLowerCase().includes(v), x.toLowerCase(), { timeout: 9000 }); } catch { throw new Error(`${who} no ve «${x}» en ${page.url().replace(base, '')}: ${(await P.text()).replace(/\s*\n\s*/g, ' / ').slice(0, 500)}`); } } };
  P.never = async (...l) => { const t = await P.text(); for (const x of l) if (t.toLowerCase().includes(x.toLowerCase())) throw new Error(`${who} ve «${x}» y no debería, en ${page.url().replace(base, '')}`); };
  P.fits = async () => { const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (o > 0) throw new Error(`se sale ${o} px en ${page.url().replace(base, '')}`); };
  P.small = async () => { const l = await page.evaluate(() => [...document.querySelectorAll('main button, main a.btn, main input:not([type=hidden]):not([type=file]), .panel button, .panel a.btn, nav a')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.height < 39 && !e.closest('label') && !e.closest('p') && e.type !== 'checkbox' && e.type !== 'radio'; }).map((e) => `${e.textContent.trim().slice(0, 30)} ${Math.round(e.getBoundingClientRect().height)}px`)); if (l.length) throw new Error(`difícil de tocar en ${page.url().replace(base, '')}: ${l.join(', ')}`); };
  P.shot = async (name) => { await P.fits(); await P.small(); if (shots) { await page.waitForTimeout(300); await page.screenshot({ path: path.join(shots, `${width}-${ESCENA === '1' ? '' : 'b'}${String(++n).padStart(2, '0')}-${name}.png`) }); } };
  people.push(P);
  return P;
}
const step = async (t, f, { aqui = false } = {}) => { if (aqui && OTRO) return console.log(`– [${width}] ${t} (no se puede en otro servidor)`); try { await f(); console.log(`✓ [${width}] ${t}`); } catch (e) { bad++; console.log(`✗ [${width}] ${t}\n    ${String(e.message).split('\n').filter((x) => x.trim() && !/Call log/.test(x)).slice(0, 2).join(' ').slice(0, 3200)}`); if (shots) for (const p of people) await p.page.screenshot({ path: path.join(shots, `${width}-fallo-${p.who}.png`) }).catch(() => {}); } };
// El reloj de las dos personas y el del servidor se mueven a la vez.
const goTo = async (date, min) => { const t = localToMs(date, min); srv.store.db.demo.offsetMs = t - Date.now(); for (const p of people) await p.page.clock.setFixedTime(t); };

const ESCENA = process.env.ESCENA || '1';
const dueña = await phone('dueña'), rosa = await phone('rosa');
const today = localParts(Date.now()).date, mon = mondayOf(addDays(today, 7)), H = (h) => h * 60;
let link = '';

if (ESCENA === '1') {
await step('La dueña pone en marcha Chachat y crea su cuenta', async () => {
  await dueña.go('/');
  await dueña.see('Pon en marcha tu Chachat', 'Organizar mi casa o local', 'Organizar las casas que limpio');
  await dueña.never('Buscar', 'tarjeta', 'código');
  await dueña.shot('empezar');
  await dueña.fill('name', 'Carmen Ruiz'); await dueña.fill('contact', '600 111 222'); await dueña.fill('clave', 'corta');
  await dueña.tap('Crear mi cuenta'); await dueña.see('Mínimo 8');
  await dueña.fill('clave', 'sol y mar 25'); await dueña.tap('Crear mi cuenta');
  await dueña.see('Invitar a quien limpia');
});
await step('Invita a Rosa: dónde, cómo se llama y el precio', async () => {
  await dueña.fill('alias', 'Peluquería Sol');
  await dueña.click('label.chip-opt:has-text("Local")');
  await dueña.fill('address', 'Calle Mayor, 12'); await dueña.fill('town', 'Getafe'); await dueña.fill('name', 'Rosa', 'form'); await dueña.fill('eur', '14');
  await dueña.shot('invitar');
  await dueña.tap('Crear enlace');
  await dueña.see('Envía el enlace a Rosa', 'WhatsApp', 'Copiar');
  link = (await dueña.text('.msg-prev .link-t')).trim();
  if (!link.startsWith(`${base}/unirse/`)) throw new Error(`enlace raro: ${link}`);
  const wa = await dueña.page.locator('.panel a[href^="https://wa.me"]').getAttribute('href');
  if (!decodeURIComponent(wa).includes(link)) throw new Error('WhatsApp no lleva el enlace');
  await dueña.shot('enlace');
  await dueña.page.keyboard.press('Escape'); await dueña.settle();
  await dueña.see('Esperando a Rosa', 'Peluquería Sol'); await dueña.shot('inicio-esperando');
});
await step('Rosa abre el enlace en su teléfono: ve lo justo, nunca la dirección', async () => {
  await rosa.go(link);
  await rosa.see('Carmen te invita', 'Peluquería Sol', '14 € por hora', 'Crea una clave');
  await rosa.never('Calle Mayor', '600 111');
  await rosa.shot('unirse');
  await rosa.fill('name', 'Rosa Gil'); await rosa.fill('contact', 'rosa@correo.es'); await rosa.fill('clave', 'mi perro Toby');
  await rosa.tap('Crear cuenta');
  await rosa.see('¿Cuándo puedes trabajar?', '08:00', '20:00'); await rosa.shot('unirse-horas');
  await rosa.click('[data-act=wkMove][data-k=end][data-d="-30"]'); await rosa.see('19:30');
  await rosa.click('[data-act=wkMove][data-k=end][data-d="30"]');
  await rosa.click('form[data-submit=joinInvite] .btn.primary');
  await rosa.see('Carmen'); if (!/\/mensajes\//.test(rosa.page.url())) throw new Error('no llega al chat');
  await rosa.see('Organizar la próxima semana'); await rosa.shot('chat-rosa');
});
await step('La dueña la ve conectada sin tocar nada raro y le propone la semana', async () => {
  await dueña.go('/'); await dueña.see('Rosa', 'Peluquería Sol'); await dueña.never('Esperando a Rosa', 'Buscar a alguien', 'tarjeta'); await dueña.shot('inicio-conectada');
  await dueña.tap('Mensajes', 'nav'); await dueña.tap('Rosa', 'main');
  await dueña.never('Pagar', 'Denunciar');
  await dueña.click('[data-act=weekOpen]');
  const go = async (d) => { const has = () => dueña.page.locator(`[data-w=add][data-d="${d}"]`).count(); for (let k = 0; k < 3 && !(await has()); k++) { await dueña.click('[data-w=week][data-v="7"]'); } await dueña.click(`[data-w=add][data-d="${d}"]`); };
  await go(addDays(mon, 1)); await go(addDays(mon, 3));
  await dueña.never('gestión', 'cobra', 'Pago:');
  await dueña.see('2 visitas', '14 € la hora'); await dueña.shot('semana');
  await dueña.click('[data-w=send]'); await dueña.see('Esperando a Rosa');
});
await step('A Rosa le llega sin recargar y la acepta', async () => {
  await rosa.see('Carmen propone', 'Aceptar todo'); await rosa.shot('propuesta');
  await rosa.click('[data-act=propYes]'); await rosa.see('Visitas confirmadas', 'Próxima');
  await rosa.never('cuenta bancaria', 'gestión');
  await dueña.see('Visitas confirmadas'); await dueña.shot('confirmadas');
  await rosa.go('/profesional/agenda?vista=dia&dia=' + addDays(mon, 1)); await rosa.see('Peluquería Sol', 'Calle Mayor'); await rosa.shot('agenda-rosa');
});
await step('La dueña dice qué hay que hacer y Rosa lo ve', async () => {
  await dueña.click('[data-act=chatPlus]'); await dueña.shot('mas'); await dueña.tap('Tareas', '.plus-g');
  await dueña.settle(400);
  const box = dueña.page.locator('.panel'); await box.waitFor();
  await dueña.shot('tareas');
  const send = box.locator('.btn.primary').last(); await box.locator('button[aria-checked], .hr-chip, .tk-i, label').first().click().catch(() => {}); await send.click(); await dueña.settle();
  await rosa.go('/mensajes'); await rosa.tap('Carmen', 'main'); await rosa.see('Tareas ·'); await rosa.shot('tareas-rosa');
});
await step('El día de la visita: Rosa empieza, termina y la dueña confirma', async () => {
  const v = srv.store.db.visits.filter((x) => x.status === 'confirmada').sort((a, b) => a.date.localeCompare(b.date))[0];
  await goTo(v.date, v.start - 5);
  await rosa.go('/profesional/hoy'); await rosa.see('Peluquería Sol', 'Cómo llegar'); await rosa.shot('hoy');
  await rosa.tap('Ver visita'); await rosa.never('Ayuda', 'soporte'); await rosa.tap('Empezar visita'); await rosa.see('Hasta las'); await rosa.shot('visita-en-curso');
  await goTo(v.date, v.start + v.dur);
  await rosa.go(`/visitas/${v.id}`); await rosa.tap('He terminado'); await rosa.click('form[data-submit=finishVisit] .btn.primary'); await rosa.see('Falta que Carmen confirme');
  await dueña.go('/'); await dueña.tap('Mensajes', 'nav'); await dueña.tap('Rosa', 'main');
  await dueña.tap('Confirmar la visita'); await dueña.see('¿Todo bien con la visita?'); await dueña.never('cobra', 'tarjeta'); await dueña.shot('cierre');
  await dueña.tap('Sí, todo bien'); await dueña.see('Falta pagarla'); await dueña.shot('falta-pagar');
}, { aqui: true });
await step('Paga por Bizum, lo anota y Rosa confirma que le ha llegado', async () => {
  await dueña.tap('Volver al chat'); await dueña.tap('Falta pagar'); await dueña.see('Pagar a Rosa', 'Efectivo', 'Transferencia');
  await dueña.click('.panel label:has-text("Bizum")'); await dueña.shot('pagar');
  await dueña.tap('Ya lo he pagado', '.panel'); await dueña.see('por Bizum', 'Falta que Rosa lo confirme'); await dueña.shot('pago-dicho');
  await rosa.go('/profesional/hoy'); await rosa.see('¿Has recibido', 'por Bizum'); await rosa.shot('hoy-pago');
  await rosa.go('/mensajes'); await rosa.tap('Carmen', 'main'); await rosa.see('Carmen te ha pagado'); await rosa.shot('pago-rosa');
  await rosa.tap('Sí, lo he recibido'); await rosa.see('Recibido');
  await dueña.see('Pago confirmado'); await dueña.tap('Pagos', '.chat-links'); await dueña.see('Pagada por Bizum'); await dueña.never('Recibos y método', 'gestión'); await dueña.shot('pagos');
  await rosa.tap('Ingresos', 'nav').catch(() => rosa.go('/profesional/ingresos')); await rosa.go('/profesional/ingresos'); await rosa.see('Cobrado', 'Cobrada por Bizum'); await rosa.never('Disponible', 'cuenta bancaria', 'comisi'); await rosa.shot('ingresos');
}, { aqui: true });
await step('Una foto desde un teléfono se ve en el otro', async () => {
  await rosa.go('/mensajes'); await rosa.tap('Carmen', 'main');
  await rosa.page.setInputFiles('#chatFile', path.resolve('public/marca/avatar.png')); await rosa.settle(900);
  await dueña.go('/mensajes'); await dueña.tap('Rosa', 'main');
  await dueña.page.waitForFunction(() => { const i = document.querySelector('.bubble.photo img'); return i && i.complete && i.naturalWidth > 0; }, null, { timeout: 8000 });
  await dueña.shot('foto');
});
await step('Cambiar una visita: propuesta desde un teléfono, respuesta en el otro', async () => {
  await rosa.click('[data-act=chatPlus]'); await rosa.tap('Cambiar una visita', '.plus-g'); await rosa.click('.panel [data-act=visitManage]'); await rosa.tap('Cambiar día u hora', '.panel');
  await rosa.click('[data-w=step][data-v="s+"]'); await rosa.never('Antes 0'); await rosa.click('[data-w=send]'); await rosa.see('Tu cambio');
  await dueña.see('Rosa propone un cambio'); await dueña.shot('cambio'); await dueña.tap('Aceptar cambio'); await rosa.see('Aceptado');
});
await step('Se reinicia el servidor: siguen dentro y con todo', async () => {
  await new Promise((r) => { srv.server.close(r); srv.server.closeAllConnections?.(); });
  const off = srv.store.db.demo.offsetMs;
  srv = await startServer({ port: Number(new URL(base).port), dbFile, quiet: true, backups: false });
  if (srv.store.db.demo.offsetMs !== off) throw new Error('no ha guardado el estado');
  await dueña.go('/mensajes'); await dueña.tap('Rosa', 'main'); await dueña.see('Recibido', 'Aceptado');
  await rosa.go('/profesional/casas'); await rosa.see('Peluquería Sol'); await rosa.shot('mis-casas');
}, { aqui: true });
await step('Cuenta: sencilla, con cambiar la clave y quién tiene cuenta', async () => {
  await dueña.go('/cuenta'); await dueña.see('Cambiar la clave', 'Personas con cuenta', 'Cerrar sesión'); await dueña.never('tarifas', 'Novedades', 'opiniones', 'guardados'); await dueña.shot('cuenta');
  await dueña.tap('Personas con cuenta'); await dueña.see('Rosa Gil', 'Tú'); await dueña.shot('personas');
  await dueña.tap('Clave nueva'); const l = (await dueña.text('.msg-prev .link-t')).trim(); await dueña.page.keyboard.press('Escape');
  await rosa.go('/cuenta'); await rosa.never('Personas con cuenta', 'cuenta bancaria', 'publicación'); await rosa.shot('cuenta-rosa');
  await rosa.go(l); await rosa.see('Hola, Rosa', 'Elige una clave nueva'); await rosa.fill('clave', 'otra clave larga'); await rosa.tap('Guardar y entrar'); await rosa.see('Hoy');
});
// Todas las pantallas a las que se llega tocando: sin errores, sin nada del buscador ni de tarjetas y sin salirse de la pantalla.
const NOT_HERE = /tarjeta|comisi[oó]n|gastos de gesti|\+ gesti|soporte|simulad|m[eé]todo de pago|perfil p[uú]blic|publicar (mi )?perfil|cuenta bancaria|no encontramos|algo no ha ido bien$|undefined|NaN|\[object/i;
async function crawl(P, starts) {
  const seen = new Set(), q = [...starts], bads = [], key = (h) => h.replace(/=[^&]*/g, '=').replace(/\/(vis|v|cv|req|r|h|ph|home)_[a-z0-9]+/gi, '/*');
  while (q.length && seen.size < 60) {
    const h = q.shift(), k = key(h); if (seen.has(k)) continue; seen.add(k);
    await P.page.goto(base + h); await P.settle(20);
    const r = await P.page.evaluate(() => ({ t: document.querySelector('#app').innerText, o: document.documentElement.scrollWidth - document.documentElement.clientWidth, l: [...document.querySelectorAll('#app a[href]')].map((a) => a.getAttribute('href')), u: location.pathname + location.search }));
    const m = !/\/alta$/.test(r.u) && nb(r.t).match(NOT_HERE); if (m) bads.push(`${r.u}: «${nb(r.t).slice(Math.max(0, m.index - 30), m.index + 40).replace(/\s+/g, ' ')}»`);
    if (r.o > 0) bads.push(`${r.u}: se sale ${r.o} px`);
    if (r.t.trim().length < 20) bads.push(`${r.u}: vacía`);
    for (const x of r.l) { if (!x || /^(https?:|mailto:|tel:|#|\/api\/)/.test(x)) continue; const a = new URL(x, base + r.u); q.push(a.pathname + a.search); }
  }
  return { n: seen.size, bads, seen: [...seen] };
}
await step('Todas las pantallas de las dos, tocando cada enlace', async () => {
  const [a, b] = await Promise.all([crawl(dueña, ['/mi-hogar', '/reservas', '/mensajes', '/cuenta', '/buscar', '/']), crawl(rosa, ['/profesional/hoy', '/profesional/agenda', '/profesional/ingresos', '/mensajes', '/cuenta', '/profesional'])]);
  if (process.env.VER) console.log(a.seen.join('\n'), '\n--\n', b.seen.join('\n'));
  const l = [...a.bads.map((x) => `dueña ${x}`), ...b.bads.map((x) => `rosa ${x}`)];
  if (l.length) throw new Error(`${l.length} fallos: ${l.join(' · ').slice(0, 3000)}`);
  if (a.n < 15 || b.n < 15) throw new Error(`pocas pantallas: ${a.n} y ${b.n}`);
  console.log(`    ${a.n} pantallas de la dueña y ${b.n} de Rosa`);
});
await step('Rosa sale y vuelve a entrar con su clave nueva', async () => {
  await rosa.go('/cuenta'); await rosa.tap('Cerrar sesión'); await rosa.see('Entrar', '¿Es tu primera vez?'); await rosa.shot('entrar');
  await rosa.fill('contact', 'rosa@correo.es'); await rosa.fill('clave', 'mi perro Toby'); await rosa.click('form .btn.primary'); await rosa.see('no coincide');
  await rosa.fill('clave', 'otra clave larga'); await rosa.click('form .btn.primary'); await rosa.see('Hoy');
});
await step('El enlace usado ya no vale para nadie más', async () => {
  const otro = await phone('otro'); await otro.go(link); await otro.see('Este enlace ya no vale'); await otro.never('Carmen', 'Peluquería'); await otro.shot('enlace-usado');
  await otro.go('/buscar'); await otro.see('Entrar'); await otro.go('/mensajes'); await otro.never('Rosa', 'Carmen');
});
} else {
// Al revés: empieza quien limpia, que ya tiene una casa apuntada en su agenda, e invita a la dueña.
await step('Rosa empieza, apunta una casa a la que ya va e invita a la dueña desde ahí', async () => {
  await rosa.go('/'); await rosa.click('label:has-text("Organizar las casas que limpio")');
  await rosa.fill('name', 'Rosa Gil'); await rosa.fill('contact', '622 333 444'); await rosa.fill('clave', 'mi perro Toby'); await rosa.tap('Crear mi cuenta');
  await rosa.see('Invitar a una casa o local');
  await rosa.go('/profesional/casas'); await rosa.tap('Apuntar otra casa'); await rosa.tap('Una casa en la que ya trabajo');
  await rosa.fill('name', 'Casa de Pilar'); await rosa.page.selectOption('[name=zoneId]', { index: 3 });
  for (const d of [2, 5]) await rosa.click(`label.chip-opt:has(input[name=days][value="${d}"])`).catch(() => {});
  const on = await rosa.page.$$eval('input[name=days]:checked', (l) => l.map((x) => Number(x.value)));
  for (const d of on.filter((x) => ![2, 5].includes(x))) await rosa.click(`label.chip-opt:has(input[name=days][value="${d}"])`);
  for (const d of [2, 5].filter((x) => !on.includes(x))) await rosa.click(`label.chip-opt:has(input[name=days][value="${d}"])`);
  await rosa.page.selectOption('[name=start]', '600'); await rosa.page.selectOption('[name=dur]', '180'); await rosa.fill('price', '39');
  await rosa.tap('Añadir casa'); await rosa.see('Organizarla juntos en Chachat', 'Casa de Pilar'); await rosa.shot('suya');
  await rosa.tap('Organizarla juntos'); await rosa.see('Precio por hora', '¿Cuándo puedes trabajar?');
  if (await rosa.page.inputValue('[name=eur]') !== '13') throw new Error(`39 € por 3 horas son 13 € la hora, y pone ${await rosa.page.inputValue('[name=eur]')}`);
  await rosa.fill('name', 'Pilar'); await rosa.shot('suya-invitar'); await rosa.tap('Crear enlace'); await rosa.see('Envía el enlace a Pilar');
  link = (await rosa.text('.msg-prev .link-t')).trim(); await rosa.page.keyboard.press('Escape');
});
await step('La dueña se une diciendo dónde es, y ya están sus visitas de siempre', async () => {
  await dueña.go(link); await dueña.see('Rosa te invita', '13 € por hora'); await dueña.never('Casa de Pilar', '39');
  await dueña.fill('name', 'Pilar Soto'); await dueña.fill('contact', 'pilar@correo.es'); await dueña.fill('clave', 'geranios rojos'); await dueña.tap('Crear cuenta');
  await dueña.see('¿Qué es?', 'Calle y número'); await dueña.fill('address', 'Calle Luna, 8'); await dueña.fill('town', 'Leganés'); await dueña.shot('dueña-une');
  await dueña.tap('Unirme'); await dueña.see('Ya podéis organizaros aquí');
  await rosa.go('/mensajes'); await rosa.tap('Pilar', 'main'); await rosa.see('Poner las visitas de siempre'); await rosa.shot('siempre');
});
await step('Rosa las propone de una vez y la dueña las acepta: no queda la casa repetida en su agenda', async () => {
  await rosa.tap('Poner las visitas de siempre'); await rosa.settle(300); await rosa.see('visitas'); await rosa.never('gestión', 'cobra'); await rosa.shot('siempre-semana');
  await rosa.click('[data-w=send]'); await dueña.go('/mensajes'); await dueña.tap('Rosa', 'main'); await dueña.see('Rosa propone', '10:00–13:00'); await dueña.never('tarjeta', 'gestión', 'pagar'); await dueña.shot('siempre-dueña');
  await dueña.click('[data-act=propYes]'); await dueña.see('Visitas confirmadas');
  const v = srv.store.db.visits; if (!v.length || v.some((x) => x.start !== 600 || x.dur !== 180 || ![2, 5].includes(weekday(x.date)))) throw new Error('las visitas no son las de siempre');
  await rosa.go(`/profesional/agenda?vista=dia&dia=${v[0].date}`); await rosa.see('10:00', 'Calle Luna'); const t = await rosa.text('main'); if ((t.match(/39 €/g) || []).length > 2) throw new Error('la misma visita sale dos veces');
  await rosa.shot('siempre-agenda');
});
await step('Con visitas pendientes no se puede dejar de organizarse, y dice por qué', async () => {
  const pend = srv.store.db.visits.filter((v) => v.status === 'confirmada').length; if (!pend) throw new Error('no hay visitas pendientes: la prueba no probaría nada');
  await dueña.go(`/relacion/${srv.store.db.links[0].clientId}~${srv.store.db.links[0].profileId}`); await dueña.tap('Dejar de organizarnos');
  await dueña.click('.panel .btn.primary, .panel .btn.danger'); await dueña.settle(400); await dueña.shot('no-dejar');
  if (srv.store.db.links[0].endedAt) throw new Error('se ha cerrado con visitas pendientes');
  if (srv.store.db.visits.filter((v) => v.status === 'confirmada').length !== pend) throw new Error('ha tocado las visitas');
});
await step('Dos visitas en un pago: Rosa dice que no le ha llegado y luego que sí', async () => {
  const [a, b] = srv.store.db.visits.sort((x, y) => x.date.localeCompare(y.date));
  for (const x of [a, b]) { await goTo(x.date, x.start); await rosa.go(`/visitas/${x.id}`); await rosa.tap('Empezar visita'); await goTo(x.date, x.start + x.dur); await rosa.go(`/visitas/${x.id}`); await rosa.tap('He terminado'); await rosa.click('form[data-submit=finishVisit] .btn.primary'); await dueña.go(`/visitas/${x.id}/cierre`); await dueña.tap('Sí, todo bien'); }
  await dueña.go('/'); await dueña.see('Falta pagar 78 €'); await dueña.shot('debe'); await dueña.tap('Falta pagar 78 €'); await dueña.tap('Pagar', '.card'); await dueña.see('Pagar a Rosa', '78');
  await dueña.click('.panel label:has-text("Efectivo")'); await dueña.shot('pagar-dos'); await dueña.tap('Ya lo he pagado', '.panel'); await dueña.see('78 € en efectivo');
  await rosa.go('/profesional/hoy'); await rosa.see('¿Has recibido 78 € en efectivo?', '2 visitas'); await rosa.tap('¿Has recibido 78 €'); await rosa.shot('recibir'); await rosa.tap('No me ha llegado'); await rosa.see('TE DEBE');
  await dueña.go('/'); await dueña.see('Falta pagar 78 €');
  await rosa.tap('Me ha pagado', '.card'); await rosa.tap('Ya me ha pagado', '.panel'); await rosa.never('TE DEBE'); await rosa.see('Pagada en efectivo'); await rosa.shot('cobrado');
  await dueña.go('/'); await dueña.never('Falta pagar');
});
await step('Dejar de organizarse, ya sin nada pendiente: se cierra y no se borra nada', async () => {
  const rel = `/relacion/${srv.store.db.links[0].clientId}~${srv.store.db.links[0].profileId}`;
  await dueña.go(rel); await dueña.shot('resumen'); await dueña.tap('Dejar de organizarnos'); await dueña.click('.panel .btn.primary, .panel .btn.danger'); await dueña.settle(400);
  if (!srv.store.db.links[0].endedAt) throw new Error('no se ha cerrado');
  await dueña.go('/mensajes'); await dueña.tap('Rosa', 'main'); await dueña.see('Ya no os organizáis juntos'); await dueña.shot('cerrado');
});
}
await step('Ninguna pantalla ha dado errores', async () => { const e = people.flatMap((p) => p.errs.map((x) => `${p.who}: ${x}`)); if (e.length) throw new Error([...new Set(e)].join(' | ')); });
await browser.close(); srv?.server.close(); srv?.server.closeAllConnections?.();
fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? `\n[${width}] ${bad} pasos con fallo` : `\n[${width}] todo correcto`);
process.exit(bad ? 1 : 0);
void hhmm; void weekday; void H;
