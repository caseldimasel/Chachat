// Rastreador de rutas en las mismas condiciones que GitHub Pages: la web estática servida bajo
// /Chachat/ y la navegación por almohadilla (#/ruta). Entra con varias cuentas de demostración,
// abre cada enlace interno visible (como acceso directo, igual que al recargar o abrir en otra
// pestaña) y falla si alguno lleva a «Esta página no existe», a un error o a una ruta con /Chachat/.
// Uso: node scripts/build-web.mjs && node scripts/rutas-pages.mjs
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const DIST = path.resolve(process.env.CHACHAT_DIST || 'dist');
if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error('Falta dist/: ejecuta node scripts/build-web.mjs'); process.exit(1); }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.jpg': 'image/jpeg', '.webmanifest': 'application/manifest+json', '.json': 'application/json' };
const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x');
  if (!u.pathname.startsWith('/Chachat/')) { res.writeHead(404); return res.end('fuera de /Chachat/'); }
  let f = path.join(DIST, decodeURIComponent(u.pathname.slice('/Chachat/'.length)) || 'index.html');
  if (!f.startsWith(DIST) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(DIST, 'index.html');
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const BASE = `http://localhost:${srv.address().port}/Chachat/`;
const ACCOUNTS = [['u_marina', 'client'], ['u_jorge', 'client'], ['u_ana', 'pro'], ['u_soporte', 'staff']];
const LIMIT = Number(process.env.RUTAS_MAX || 140);
const b = await chromium.launch();
let bad = 0, total = 0;
const norm = (r) => r.replace(/\/(req|vis|conv|rc|inc|tk|home|ph|po|wd|pay|cont)_[a-z0-9]+/g, '/:id').replace(/\d{4}-\d{2}-\d{2}/g, 'FECHA');
await Promise.all(ACCOUNTS.map(async ([user, mode]) => { // cada cuenta en su propio navegador, a la vez
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
  const p = await ctx.newPage();
  let errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE + '#/cuenta'); await p.waitForTimeout(1200);
  await p.click('[data-act=openDemo]'); await p.waitForTimeout(300);
  const sel = mode === 'pro' ? `[data-login=${user}][data-mode=pro]` : `[data-login=${user}]`;
  if (!(await p.$(sel))) { console.log('✗ no encuentro la cuenta', user); bad++; return; }
  await p.click(sel); await p.waitForTimeout(900);
  const queue = ['/'], seen = new Set(), seenShape = new Set();
  let n = 0;
  while (queue.length && n < LIMIT) {
    const to = queue.shift();
    if (seen.has(to)) continue; seen.add(to);
    const shape = norm(to);
    if (seenShape.has(shape) && /:id|FECHA/.test(shape)) continue; seenShape.add(shape);
    if (/\/salir|logout|\/acceso/.test(to)) continue;
    n++; total++; errs = [];
    await p.goto(BASE + '#' + to); await p.waitForTimeout(450);
    const info = await p.evaluate(() => ({ text: document.querySelector('main')?.innerText || '', url: location.href, links: [...document.querySelectorAll('a[href]')].map((a) => ({ route: a.dataset.route || null, href: a.getAttribute('href') })) }));
    const problems = [];
    if (/Esta página no existe/.test(info.text)) problems.push('404');
    if (/Algo no ha ido bien/.test(info.text)) problems.push('error: ' + info.text.slice(0, 80).replace(/\n/g, ' '));
    if (info.url.includes('#/Chachat')) problems.push('ruta con /Chachat/');
    if (errs.length) problems.push('js: ' + errs[0]);
    for (const l of info.links) {
      if (l.href.startsWith('/') && !l.href.startsWith('/api/') && !l.href.startsWith('//')) problems.push('enlace sin preparar: ' + l.href);
      if (l.href.startsWith('?')) problems.push('enlace relativo: ' + l.href);
      if (l.route && !seen.has(l.route)) queue.push(l.route);
    }
    if (problems.length) { bad++; console.log(`✗ ${user} ${to} → ${[...new Set(problems)].slice(0, 3).join(' · ')}`); }
  }
  console.log(`  ${user}: ${n} pantallas recorridas`);
  if (mode === 'pro') {
    // Regresión de los errores 02-05: pulsar de verdad los enlaces de la agenda y de Mis casas.
    const clicks = [
      ['/profesional/agenda', 'a:has-text("Semana")', /#\/profesional\/agenda\?vista=semana/],
      ['/profesional/agenda?vista=semana', 'a:has-text("Lista")', /#\/profesional\/agenda\?vista=lista/],
      ['/profesional/agenda?vista=dia', 'a[aria-label="Siguiente"]', /#\/profesional\/agenda\?vista=dia&dia=\d{4}-\d{2}-\d{2}/],
      ['/profesional/agenda?vista=mes', 'a[aria-label="Anterior"]', /#\/profesional\/agenda\?vista=mes&dia=/],
      ['/profesional/casas/nueva', 'a:has-text("Una casa en la que ya trabajo")', /#\/profesional\/casas\/nueva\?tipo=casa/],
      ['/profesional/casas/nueva', 'a:has-text("Bloquear tiempo personal")', /#\/profesional\/casas\/nueva\?tipo=personal/],
    ];
    for (const [from, sel, want] of clicks) {
      total++;
      await p.goto(BASE + '#' + from); await p.waitForTimeout(500);
      await p.click(sel); await p.waitForTimeout(500);
      const t = await p.locator('main').innerText();
      if (!want.test(p.url()) || /Esta página no existe/.test(t)) { bad++; console.log(`✗ clic ${from} → ${sel}: ${p.url()}`); }
      // y al recargar la misma dirección sigue funcionando
      await p.reload(); await p.waitForTimeout(600);
      if (/Esta página no existe/.test(await p.locator('main').innerText())) { bad++; console.log(`✗ recarga ${p.url()}`); }
    }
  }
  await ctx.close();
}));
await b.close(); srv.close();
console.log(bad ? `${bad} rutas con problemas de ${total}` : `Todas las rutas funcionan (${total} pantallas)`);
process.exit(bad ? 1 : 0);
