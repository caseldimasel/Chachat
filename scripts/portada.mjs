// La portada y la entrada con el logo, como las ve una persona: se escribe, se recoge, se puede saltar y no estorba.
// Uso: node scripts/portada.mjs [carpeta-capturas]
import { startServer } from '../server/index.js';
import { addDays } from '../public/shared/time.js';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path'; import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const out = process.argv[2]; if (out) fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-portada-'));
const { server, port } = await startServer({ port: 0, dbFile: path.join(tmp, 'db.json'), quiet: true, backups: false });
const base = `http://localhost:${port}`, b = await chromium.launch();
const call = async (tok, m, p, body) => (await fetch(base + p, { method: m, headers: { 'content-type': 'application/json', ...(tok ? { authorization: `Bearer ${tok}` } : {}) }, body: body ? JSON.stringify(body) : undefined })).json();
const errs = []; let bad = 0, n = 0;
async function open({ width = 390, height = 844, calm = false, token = null, extra } = {}) {
  const c = await b.newContext({ viewport: { width, height }, deviceScaleFactor: out ? 2 : 1, locale: 'es-ES', timezoneId: 'Europe/Madrid', serviceWorkers: 'block', reducedMotion: calm ? 'reduce' : 'no-preference' });
  c.setDefaultTimeout(8000); const p = await c.newPage(); p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => m.type() === 'error' && errs.push(m.text()));
  if (token) await p.addInitScript((t) => localStorage.setItem('ch.token', JSON.stringify(t)), token);
  if (extra) await extra(p); return p;
}
const shot = (p, name, full) => out && p.screenshot({ path: path.join(out, `${name}.png`), fullPage: !!full });
const gone = (p) => p.waitForSelector('#intro', { state: 'detached' });
async function step(name, fn) { n++; try { await fn(); console.log(`✓ ${name}`); } catch (e) { bad++; console.log(`✗ ${name}\n   ${String(e.message).split('\n').slice(0, 4).join(' ')}`); } }

await step('La primera vez el logo se escribe y después deja la portada a la vista', async () => {
  const p = await open(); const t0 = Date.now(); await p.goto(base + '/', { waitUntil: 'commit' });
  await p.waitForSelector('#intro .tr', { state: 'attached' });
  assert.ok(await p.evaluate(() => [...document.querySelectorAll('#intro .tr')].every((x) => x.getAnimations().length === 1)), 'cada trazo se dibuja');
  await gone(p); const ms = Date.now() - t0;
  assert.ok(ms > 1500 && ms < 4500, `tarda ${ms} ms`); console.log(`   ${ms} ms en total`);
  assert.equal(await p.evaluate(() => document.elementFromPoint(195, 270).closest('#hsPill') != null), true, 'el buscador se puede tocar');
});
await step('Al terminar, el logo cae justo donde está el de la cabecera', async () => {
  const p = await open(); await p.goto(base + '/', { waitUntil: 'commit' });
  const d = await p.evaluate(() => new Promise((ok) => { let last = null; const f = () => { const i = document.querySelector('#intro svg'), k = document.querySelector('.lp-hero .brand-img'); if (i && k) { const a = i.getBoundingClientRect(), z = k.getBoundingClientRect(); last = [a.left - z.left, a.top - z.top, a.width - z.width].map((x) => Math.round(Math.abs(x) * 10) / 10); } if (!i && last) ok(last); else requestAnimationFrame(f); }; f(); }));
  assert.ok(d.every((x) => x <= 1.5), `diferencia ${d} px`);
});
await step('En la misma sesión no se repite: entra enseguida', async () => {
  const p = await open(); await p.goto(base + '/'); await gone(p); await p.goto(base + '/zonas', { waitUntil: 'commit' });
  await p.waitForSelector('#intro', { state: 'attached' }); assert.equal(await p.evaluate(() => document.querySelectorAll('#intro .tr').length && [...document.querySelectorAll('#intro .tr')].flatMap((x) => x.getAnimations()).length), 0);
  const t = Date.now(); await gone(p); assert.ok(Date.now() - t < 1200, `${Date.now() - t} ms`);
});
await step('Un toque la salta', async () => {
  const p = await open(); await p.goto(base + '/'); await p.waitForSelector('.lp-hero'); await p.waitForTimeout(250); const t = Date.now(); await p.mouse.click(200, 400); await gone(p); assert.ok(Date.now() - t < 1000, `${Date.now() - t} ms`);
});
await step('Con «reducir movimiento» no hay entrada ni cambios solos', async () => {
  const p = await open({ calm: true }); await p.goto(base + '/'); await gone(p); await p.waitForTimeout(2700);
  assert.match(await p.textContent('#lpFrase'), /friegas/);
});
// Lo que no mide tiempos va a la vez: así tarda la mitad.
await Promise.all([step('También sale en las demás pantallas y con la app en Inicio de sesión', async () => {
  for (const r of ['/acceso', '/p/ana', '/ayuda']) { const p = await open(); await p.goto(base + r); await gone(p); assert.ok((await p.textContent('#app')).length > 60); await p.context().close(); }
}), step('El titular cambia solo unas pocas veces y se queda quieto', async () => {
  const p = await open(); await p.goto(base + '/'); await gone(p); const seen = new Set();
  for (let i = 0; i < 22; i++) { seen.add((await p.textContent('#lpFrase')).trim()); await p.waitForTimeout(500); }
  assert.ok(seen.size >= 4, [...seen].join(' / ')); const end = await p.innerHTML('#lpObj'); await p.waitForTimeout(2800); assert.equal(await p.innerHTML('#lpObj'), end, 'sigue moviéndose');
}), step('Cada categoría cambia el titular, el objeto, el buscador y las personas; otro toque la quita', async () => {
  const p = await open(); await p.goto(base + '/'); await gone(p); const lemas = new Set();
  for (const v of await p.$$eval('.lp-cat', (x) => x.map((e) => e.dataset.v))) {
    await Promise.all([p.waitForResponse((r) => r.url().includes(`task=${v}`)), p.click(`.lp-cat[data-v=${v}]`)]); await p.waitForTimeout(900);
    assert.deepEqual(await p.$$eval('.lp-cat[aria-pressed=true]', (x) => x.map((e) => e.dataset.v)), [v]); lemas.add(await p.textContent('#lpFrase'));
    const shown = await p.$$eval('.lp-face > a', (x) => x.map((e) => e.getAttribute('href').slice(3))), real = (await call(null, 'GET', `/api/featured?limit=8&task=${v}`)).profiles;
    assert.deepEqual(shown, real.map((x) => x.id)); for (const x of real) { const sv = (await call(null, 'GET', `/api/profiles/${x.id}`)).profile.services.find((y) => y.taskId === v); assert.ok(sv, `${x.id} no hace ${v}`); assert.equal(x.taskRateCents, sv.rateCents, 'el precio es el de esa tarea'); }
    assert.equal(await p.getAttribute('#lpObj', 'data-v'), v);
  }
  assert.equal(lemas.size, 7); await p.click('.lp-cat[data-v=especiales]'); await p.waitForTimeout(500);
  assert.equal(await p.$$eval('.lp-cat[aria-pressed=true]', (x) => x.length), 0); assert.match(await p.textContent('#hsPill'), /Cualquier día y hora/);
}), step('Lo elegido llega al buscador y a los resultados', async () => {
  const p = await open(); await p.goto(base + '/'); await gone(p); await p.click('.lp-cat[data-v=plancha]'); await p.click('.hs-pill-main'); await p.waitForSelector('#hso');
  assert.match(await p.textContent('#hso'), /Plancha/);
}), step('El corazón guarda; la charla de ejemplo se escribe al llegar', async () => {
  const p = await open(); await p.goto(base + '/'); await gone(p); await p.click('.lp-fav >> nth=0'); assert.equal(await p.getAttribute('.lp-fav >> nth=0', 'aria-pressed'), 'true');
  assert.ok(await p.$('#lpCharla.espera')); await p.evaluate(() => document.getElementById('lpCharla').scrollIntoView({ block: 'center' })); await p.waitForSelector('#lpCharla.habla'); await p.waitForTimeout(4600);
  assert.ok(await p.evaluate(() => [...document.querySelectorAll('#lpCharla p, #lpCharla .ok')].every((e) => getComputedStyle(e).opacity === '1')));
  assert.ok(await p.$('.lp-find.pegada'), 'el buscador acompaña al bajar');
}), step('«Libre…» coincide con la agenda de cada persona', async () => {
  const { profiles } = await call(null, 'GET', '/api/featured?limit=8'); assert.ok(profiles.length);
  for (const x of profiles) assert.equal(x.freeDate, (await call(null, 'GET', `/api/profiles/${x.id}/availability?dur=${x.minDurationMin}`)).nextFree?.date, x.id);
})]);
await step('320, 360, 390, 430, 768 y 1280 px: nada se sale, nada se corta, todo mide 44 px', async () => {
  const ref = (await call(null, 'GET', '/api/config')).demo.refMonday; const ana = (await call(null, 'POST', '/api/demo/login', { userId: 'u_ana', mode: 'pro' })).token, marina = (await call(null, 'POST', '/api/demo/login', { userId: 'u_marina', mode: 'client' })).token;
  const r = (await call(marina, 'POST', '/api/requests', { profileId: 'ana', spec: { type: 'once', date: addDays(ref, 4), start: 18 * 60, dur: 120 }, tasks: ['habitual'], homeId: 'home_marina', payMethodId: 'pm_marina' })).request; await call(ana, 'POST', `/api/requests/${r.id}/accept`, {});
  for (const token of [null, marina]) await Promise.all([320, 360, 390, 430, 768, 1280].map(async (width) => {
    const p = await open({ width, calm: true, token }); await p.goto(base + '/'); await p.waitForSelector('.lp-face');
    if (token) assert.ok(await p.$('#h-next'), 'falta la próxima visita');
    for (const v of ['habitual', 'especiales', 'camas']) {
      await p.click(`.lp-cat[data-v=${v}]`); await p.waitForTimeout(150);
      const o = await p.evaluate(() => { const R = (e) => e.getBoundingClientRect(), T = (e) => (e.textContent.trim() || e.getAttribute('aria-label') || '').slice(0, 24); return {
        sale: document.documentElement.scrollWidth - innerWidth, chico: [...document.querySelectorAll('main a, main button')].filter((e) => e.offsetParent && (R(e).width < 43.5 || R(e).height < 43.5)).map(T),
        corta: [...document.querySelectorAll('.hs-pill b, .lp-cat span, .lp-n > b, .lp-pro-b, main h2, #h-next')].filter((e) => { if (!e.offsetParent) return false; const r = document.createRange(); r.selectNodeContents(e); const w = r.getBoundingClientRect(); return w.right > R(e).right + .3 || w.width > R(e).width + .3; }).map(T), pisa: Math.round(R(document.querySelector('.lp-frase .l2')).right - R(document.querySelector('.lp-obj')).left) }; });
      assert.ok(o.sale <= 0 && !o.chico.length && !o.corta.length && o.pisa <= 0, `${width} px ${v}: ${JSON.stringify(o)}`);
    }
    if (token) await p.click('.lp-cat[data-v=camas]'); await p.waitForTimeout(150); await shot(p, `portada-${width}${token ? '-con-visita' : ''}`, width < 700); await p.context().close();
  }));
});
await step('Sin errores en la página', async () => assert.deepEqual(errs, []));
await b.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true });
console.log(bad ? `\n${bad} de ${n} con problemas` : `\n${n}/${n} correctos`); process.exit(bad ? 1 : 0);
