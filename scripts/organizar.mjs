// Los 15 casos de «chat y calendario» y 5 imprevistos (i1–i5) con dos cuentas (o más), cada una en su navegador, a 390 y 320 px.
// Uso: node scripts/organizar.mjs [carpeta-capturas]   ·   GRUPO=A ANCHO=390 para una parte sola.
// El reloj de pruebas es de cada proceso: cada grupo de casos corre en el suyo, varios a la vez.
import { spawn } from 'node:child_process';
import os from 'node:os'; import fs from 'node:fs'; import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const GROUPS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'];
const shots = process.argv[2] ? path.resolve(process.argv[2]) : null;
if (!process.env.GRUPO) {
  const jobs = [390, 320].flatMap((w) => GROUPS.map((g) => [g, w])), out = [];
  const one = ([g, w]) => new Promise((ok) => {
    const c = spawn(process.execPath, [fileURLToPath(import.meta.url), ...(shots ? [shots] : [])], { env: { ...process.env, GRUPO: g, ANCHO: String(w) } });
    let t = ''; c.stdout.on('data', (d) => { t += d; }); c.stderr.on('data', (d) => { t += d; });
    c.on('close', (code) => { const l = t.split('\n').filter((x) => /^[✓✗]/.test(x)); if (code && !l.some((x) => x[0] === '✗')) l.push(`✗ [${w}] grupo ${g}: ${t.slice(-400)}`); out.push(...l); console.log(l.join('\n')); ok(); });
  });
  await Promise.all(Array.from({ length: 4 }, async () => { while (jobs.length) await one(jobs.shift()); }));
  const bad = out.filter((x) => x[0] === '✗').length;
  console.log(`\n${out.length - bad}/${out.length} pasos correctos`);
  process.exit(bad ? 1 : 0);
}

const { startServer } = await import('../server/index.js');
const { addDays, weekday } = await import('../public/shared/time.js');
const { domingo, hogar, JORNADA, semana } = await import('../public/shared/ejemplo.js');
const { chromium } = createRequire(import.meta.url)('playwright');
const G = process.env.GRUPO, width = Number(process.env.ANCHO || 390);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-org-'));
if (shots) fs.mkdirSync(shots, { recursive: true });
const { server, port } = await startServer({ port: 0, dbFile: path.join(tmp, 'db.json'), quiet: true });
const base = `http://localhost:${port}`;
const raw = async (m, p, b, t) => { const r = await fetch(`${base}/api${p}`, { method: m, headers: { 'content-type': 'application/json', ...(t ? { authorization: `Bearer ${t}` } : {}) }, body: b ? JSON.stringify(b) : undefined }); return { ok: r.ok, status: r.status, d: await r.json() }; };
const api = async (...a) => { const r = await raw(...a); if (!r.ok) throw new Error(`${a[0]} ${a[1]} ${r.status} ${r.d.error}`); return r.d; };
const browser = await chromium.launch();
let bad = 0;
const nb = (s) => String(s).replace(/[\u00a0\u202f]/g, ' ');
const T = (s) => Number(s.slice(0, 2)) * 60 + Number(s.slice(3));
const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
const people = [];
async function open(who, token) {
  const ctx = await browser.newContext({ viewport: { width, height: 760 }, deviceScaleFactor: 2, locale: 'es-ES', timezoneId: 'Europe/Madrid' });
  await ctx.addInitScript((t) => { localStorage.setItem('ch.token', JSON.stringify(t)); }, token);
  const page = await ctx.newPage(); page.setDefaultTimeout(8000);
  const P = { who, token, page, errs: [], api: (m, p, b) => api(m, p, b, token) };
  page.on('pageerror', (e) => P.errs.push(e.message));
  P.settle = async (ms = 250) => { await page.waitForLoadState('networkidle').catch(() => {}); await page.waitForTimeout(ms); };
  P.go = async (p) => { await page.goto(base + p); await P.settle(); };
  P.click = async (s, o = {}) => { await page.locator(s).first().click(o); await P.settle(); };
  P.text = async (s = 'body') => nb(await page.locator(s).first().innerText());
  P.see = async (...l) => { for (const x of l) { try { await page.waitForFunction((v) => document.body.innerText.replace(/[\u00a0\u202f]/g, ' ').toLowerCase().includes(v), x.toLowerCase(), { timeout: 8000 }); } catch { throw new Error(`${who} no ve «${x}» en ${page.url().replace(base, '')}: ${(await P.text()).replace(/\s+/g, ' ').slice(-420)}`); } } };
  P.never = async (...l) => { const t = await P.text(); for (const x of l) if (t.includes(x)) throw new Error(`${who} ve «${x}» y no debería`); };
  P.fits = async () => { const o = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth); if (o > 0) throw new Error(`se sale ${o} px en ${page.url().replace(base, '')}`); };
  P.day = async (d) => { await page.locator('.avd').first().waitFor(); for (let k = 0; k < 4 && !(await page.locator(`.avd[data-v="${d}"]`).count()); k++) { await page.click('[data-av=month][data-v="1"]'); await P.settle(500); } return page.locator(`.avd[data-v="${d}"]`); };
  // «Cambiar» en el calendario de la relación → otro día y otra hora.
  P.moveFrom = async (rel, v, d, s, dur) => { await P.go(`/relacion/${rel}/calendario?mes=${v.date.slice(0, 7)}&dia=${v.date}`); await P.click('.rc-l [data-act=visitManage]'); await P.click('.panel [data-act=relMove], .panel [data-act=weekMove]'); await P.pick(d, s, dur); };
  P.shot = async (n) => { await P.fits(); if (shots) { await page.waitForTimeout(250); await page.screenshot({ path: path.join(shots, `${width}-${n}.png`) }); } };
  P.plus = async (label) => { await P.click('[data-act=chatPlus]'); const more = page.locator('[data-more]'), it = page.locator('.plus-i', { hasText: label }); if (!(await it.isVisible()) && await more.count()) await more.click(); await it.click(); await P.settle(); };
  // Panel de la semana: ir al día, coger una franja libre y ajustarla con − y + como se haría con el dedo.
  P.pick = async (date, start, dur) => {
    for (let k = 0; k < 14 && !(await page.locator(`[data-w=add][data-d="${date}"]`).count()); k++) await P.click('[data-w=week][data-v="7"]');
    const free = page.locator(`[data-w=add][data-d="${date}"]`), n = await free.count(); let hit = -1;
    for (let i = 0; i < n; i++) { const [a, b] = nb(await free.nth(i).innerText()).split(' – ').map(T); if (a <= start && b >= start + dur) hit = i; }
    if (hit < 0) throw new Error(`${date} no tiene libre ${hhmm(start)} + ${dur} min: ${(await free.allInnerTexts()).join(' · ')}`);
    await free.nth(hit).click(); await P.settle(); await P.setHours(start, dur);
  };
  P.setHours = async (start, dur) => {
    const at = async () => (await page.locator('.wk-edit .hs-c b').allInnerTexts()).map(T), step = async (k) => { const b = page.locator(`[data-w=step][data-v="${k}"]`); if (await b.isDisabled()) return false; await b.click(); await page.waitForTimeout(40); return true; };
    for (let i = 0; i < 80; i++) {
      const [a, b] = await at(); if (a === start && b === start + dur) return P.settle();
      const moved = b < start + dur && await step('e+') || a > start && await step('s-') || a < start && await step('s+') || b > start + dur && await step('e-'); if (!moved) break;
    }
    throw new Error(`no se puede poner ${hhmm(start)} + ${dur}: ${(await at()).map(hhmm).join('–')}`);
  };
  P.send = async () => { await page.locator('[data-w=send]:not([disabled])').waitFor(); await page.locator('[data-w=send]').click(); await page.locator('.panel').waitFor({ state: 'detached' }); await P.settle(); };
  people.push(P); return P;
}
const step = async (n, name, fn) => { try { const r = await fn(); console.log(`✓ [${width}] ${n} · ${name}${r ? ` — ${r}` : ''}`); } catch (e) { bad++; if (shots) for (const P of people) await P.page.screenshot({ path: path.join(shots, `fallo-${width}-${n}-${P.who}.png`) }).catch(() => {}); console.log(`✗ [${width}] ${n} · ${name} — ${String(e.message).split('\n')[0]}`); } };
const same = (a, b, what) => { const x = JSON.stringify(a), y = JSON.stringify(b); if (x !== y) throw new Error(`${what}: ${x} ≠ ${y}`); };
const ref = (await api('GET', '/config')).demo.refMonday, next = addDays(ref, 7);
const carmenIn = async (weekly = semana(JORNADA)) => { const token = (await api('POST', '/demo/login', { userId: 'u_carmen', mode: 'pro' })).token; await api('PUT', '/pro/profile', { weekly }, token); return token; };
const chat = async (t) => (await api('POST', '/conversations', { profileId: 'carmen' }, t)).conversation.id;
const visitsOf = async (t) => (await api('GET', '/bookings', null, t)).bookings.flatMap((b) => (b.visits || []).map((v) => ({ ...v, requestId: b.id }))).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
const slot = (v) => `${v.date} ${hhmm(v.start)}+${v.dur}`;
const live = (l) => l.filter((v) => ['confirmada', 'en_curso', 'terminada', 'completada', 'reservada'].includes(v.status));
const book = async (cl, pro, slots, extra = {}) => { const r = await api('POST', `/conversations/${cl.conv}/proposals`, { spec: { type: 'list', slots: slots.map(([date, start, dur]) => ({ date, start, dur })) }, payPlan: 'semana', ...extra }, cl.token); return (await api('POST', `/requests/${r.request.id}/accept`, {}, pro)).request.visits; };
const doVisit = async (v, cl, pro, mid) => { await api('POST', '/demo/clock', { visitId: v.id, phase: 'start' }); await api('POST', `/visits/${v.id}/event`, { type: 'empezar' }, pro); if (mid) await mid(); await api('POST', '/demo/clock', { visitId: v.id, phase: 'end' }); await api('POST', `/visits/${v.id}/event`, { type: 'terminar', tasksDone: [] }, pro); return api('POST', `/visits/${v.id}/confirm`, {}, cl); };
const drop = async (t, req, id) => { const pv = await api('POST', `/requests/${req}/cancel-dates`, { visitIds: [id], preview: true }, t); return api('POST', `/requests/${req}/cancel-dates`, { visitIds: [id], expectedFee: (pv.preview || pv).feeCents }, t); };
// Ninguna visita puede pisar a otra, ni sin tiempo para llegar.
const noClash = async (pro, from, days = 7) => { const l = (await api('GET', `/pro/agenda?from=${from}&days=${days}`, null, pro)).days; for (const d of l) for (let i = 1; i < d.items.length; i++) if (d.items[i].start < d.items[i - 1].end) throw new Error(`se pisan el ${d.date}: ${hhmm(d.items[i - 1].end)} y ${hhmm(d.items[i].start)}`); return l; };

const RUN = {
  // ── 1 y 2 · Encontrarse, hablar, primera visita y compartir horas
  async A() {
    const pro = await carmenIn(), cl = await hogar(api, 'Jaime Soler', '', { solo: true });
    const J = await open('Jaime', cl.token), C = await open('Carmen', pro);
    const wed = addDays(next, 2); let conv;
    await step(1, 'Jaime encuentra a Carmen, mira su calendario, le escribe, elige 3 horas y queda la primera visita', async () => {
      await J.go('/'); await J.click('.hs-pill-main'); await J.page.fill('#hsq', 'salamanca'); await J.page.waitForTimeout(250); await J.click('[data-act=hsPick][data-zone=salamanca]');
      await J.click('#hsGo, [data-act=hsClose]'); if (!J.page.url().includes('/resultados')) await J.go('/resultados');
      await J.see('Carmen L.'); await J.page.locator('a[href="/p/carmen"]:not([aria-hidden])').first().click(); await J.settle(); await J.see('Carmen');
      await (await J.day(wed)).click(); await J.settle(400); await J.page.locator('.av-hours-box').scrollIntoViewIfNeeded(); await J.see('08:00 – 14:00', '15:00 – 19:00'); await J.shot('01a-calendario');
      await J.click('.action-bar a[href^="/mensajes/nuevo"]'); await J.page.fill('#msg', 'Hola, Carmen. ¿Podrías venir el miércoles tres horas?'); await J.click('.cmp-send');
      conv = J.page.url().split('/mensajes/')[1]; if (!conv || conv.startsWith('nuevo')) throw new Error('no se abre la conversación');
      await C.go('/mensajes'); await C.click(`a[href="/mensajes/${conv}"]`); await C.see('¿Podrías venir el miércoles tres horas?');
      await C.page.fill('#msg', 'Sí, el miércoles me va bien.'); await C.click('.cmp-send'); await J.see('el miércoles me va bien');
      await J.click('[data-act=weekOpen]'); await J.pick(wed, 540, 180); await J.shot('01b-elegir'); await J.page.locator('[data-w=send]:not([disabled])').click(); await J.settle(500);
      // Aún no ha dado la dirección ni la tarjeta: se piden aquí, sin perder lo elegido.
      await J.see('direcci'); await J.page.fill('[name=address]', 'Calle Inventada 8'); if (await J.page.locator('[name=floor]').count()) await J.page.fill('[name=floor]', '2.º B'); if (await J.page.locator('[name=cp]').count()) await J.page.fill('[name=cp]', '28001');
      await J.shot('01c-direccion'); await J.click('.action-bar .btn.primary'); await J.settle(400);
      await J.see('Total', '50,40 €'); await J.click('.action-bar a[href="/reservar/pago"]'); await J.see('Funciona normalmente'); await J.shot('01d-pago'); await J.click('.action-bar .btn.primary'); await J.settle(400);
      await J.see('Revisa tu solicitud'); await J.shot('01d-resumen'); await J.click('.action-bar [data-act=sendRequest]'); await J.settle(600);
      const q = (await J.api('GET', '/bookings')).bookings[0]; if (!q) throw new Error(`no se ha enviado: ${(await J.text()).replace(/\s+/g, ' ').slice(-300)}`);
      await C.go(`/mensajes/${conv}`); await C.see('Jaime propone', '48 €'); await C.shot('01e-carmen-recibe'); await C.click('[data-act=propYes]'); await C.see('Visita confirmada');
      await J.go(`/mensajes/${conv}`); await J.see('Visita confirmada', '09:00'); await J.shot('01f-confirmada');
      const v = live(await visitsOf(cl.token)); same(v.map(slot), [`${wed} 09:00+180`], 'la visita');
      if (!v[0].first && !(await J.api('GET', `/requests/${q.id}`)).request.visits[0]) throw new Error('sin visita');
      return '48,00 € para Carmen · 50,40 € para Jaime (5 % la primera)';
    });
    await step(2, 'Carmen comparte sus horas en el chat y Jaime elige dos días', async () => {
      const w2 = addDays(next, 7);
      await C.go(`/mensajes/${conv}`); await C.plus('Compartir horas libres'); await C.click('[data-o="3"]');
      await C.page.fill('[name=from]', w2); await C.page.locator('[name=from]').dispatchEvent('change'); await C.settle(); await C.page.fill('[name=to]', addDays(w2, 4)); await C.page.locator('[name=to]').dispatchEvent('change'); await C.settle(500);
      await C.see('Solo ve las horas libres'); await C.shot('02a-compartir'); await C.click('.panel [data-go]'); await C.see('Tus horas libres');
      await J.go(`/mensajes/${conv}`); await J.see('Horas libres de Carmen'); await J.shot('02b-tarjeta');
      await J.click(`[data-act=weekPick][data-d="${w2}"]`); await J.setHours(540, 180); await J.pick(addDays(w2, 3), 600, 180); await J.shot('02c-dos-dias'); await J.send();
      await C.see('Jaime propone', 'Aceptar todo'); await C.shot('02d-aceptar'); await C.click('[data-act=propYes]'); await C.see('Visitas confirmadas');
      same(live(await visitsOf(cl.token)).slice(1).map(slot), [`${w2} 09:00+180`, `${addDays(w2, 3)} 10:00+180`], 'las dos visitas');
    });
  },
  // ── 3, 6, 14 y 12 · Días fijos, repetir, propuesta que se queda antigua y vacaciones
  async B() {
    const pro = await carmenIn(), cl = await hogar(api, 'Jaime Soler', 'Calle Inventada 8'), o = await hogar(api, 'Rosa Mir', 'Calle Inventada 3');
    cl.conv = await chat(cl.token); o.conv = await chat(o.token);
    const J = await open('Jaime', cl.token), C = await open('Carmen', pro);
    // Una semana ya hecha: lunes y miércoles.
    const past = await book(cl, pro, [[ref, 540, 180], [addDays(ref, 2), 600, 120]]);
    for (const v of past) await doVisit(v, cl.token, pro);
    await api('POST', '/demo/clock', { to: { date: addDays(ref, 6), min: 18 * 60 } });
    await step(6, 'Repetir la semana pasada cambiando solo una hora y un día', async () => {
      await J.go(`/mensajes/${cl.conv}`); await J.plus('Repetir semana'); await J.see('2 visitas'); await J.shot('06a-repetir');
      await J.click('[data-w=edit][data-v="1"]'); await J.click('[data-w=del]'); await J.pick(addDays(next, 3), 600, 180); await J.shot('06b-cambiar'); await J.send();
      await C.go(`/mensajes/${cl.conv}`); await C.click('[data-act=propYes]'); await C.see('Visitas confirmadas');
      same(live(await visitsOf(cl.token)).filter((v) => v.date >= next).map(slot), [`${next} 09:00+180`, `${addDays(next, 3)} 10:00+180`], 'la semana');
      return 'el lunes igual; el miércoles pasa a jueves con una hora más';
    });
    await step(3, 'Martes y jueves fijos cuatro semanas; una semana, el jueves pasa a miércoles', async () => {
      const w = addDays(next, 7);
      await J.go(`/mensajes/${cl.conv}`); await J.plus('Días fijos');
      for (const d of [1, 2, 3, 4, 5]) { const b = J.page.locator(`[data-k=day][data-v="${d}"]`), on = (await b.getAttribute('class')).includes('on'); if (on !== [2, 4].includes(d)) { await b.click(); await J.settle(); } }
      const from = J.page.locator(`[data-k=from][data-v="${w}"]`); if (await from.count()) { await from.click(); await J.settle(); }
      await J.click('[data-k=weeks][data-v="4"]'); await J.settle(400);
      while (await J.page.locator('[data-k=skip]').count()) await J.click('[data-k=skip]');
      await J.shot('03a-fijos'); await J.click('[data-k=send]'); await J.settle(500);
      await C.go(`/mensajes/${cl.conv}`); await C.click('[data-act=propYes]'); await C.see('Visitas confirmadas');
      const before = live(await visitsOf(cl.token)).filter((v) => v.date > addDays(next, 6)); if (before.length < 7) throw new Error(`${before.length} visitas`);
      const thu = before.filter((v) => weekday(v.date) === 4)[1];
      const rel = encodeURIComponent(await relOf(cl.token)); await J.go(`/relacion/${rel}/calendario?mes=${thu.date.slice(0, 7)}&dia=${thu.date}`); await J.shot('03b-calendario');
      await J.moveFrom(rel, thu, addDays(thu.date, -1), thu.start, thu.dur); await J.shot('03c-mover'); await J.page.locator('[data-w=send]:not([disabled])').click(); await J.settle(400); await J.see('Solo esta'); await J.shot('03d-alcance'); await J.click('[data-sc=one]');
      same(slot(live(await visitsOf(cl.token)).find((v) => v.id === thu.id)), slot(thu), 'mientras no se acepta, sigue como estaba');
      await C.go(`/mensajes/${cl.conv}`); await C.see('propone un cambio'); await C.shot('03e-cambio'); await C.click('[data-act=chgYes]'); await C.see('Aceptado');
      const after = live(await visitsOf(cl.token)).filter((v) => v.date > addDays(next, 6)), moved = after.filter((v) => { const b = before.find((x) => x.id === v.id); return slot(b) !== slot(v); });
      same(moved.map((v) => [v.id, v.date]), [[thu.id, addDays(thu.date, -1)]], 'solo cambia una'); same(after.length, before.length, 'mismas visitas');
      return `${after.length} visitas; solo cambia una`;
    });
    await step(14, 'Una propuesta antigua que ya no cabe: se ve y se ofrecen otras horas', async () => {
      const mon = addDays(next, 7);
      await api('POST', `/conversations/${cl.conv}/proposals`, { spec: { type: 'list', slots: [{ date: mon, start: 540, dur: 180 }] } }, cl.token);
      await book(o, pro, [[mon, 540, 180]]);
      await C.go(`/mensajes/${cl.conv}`); await C.see('Lun'); if (await C.page.locator('[data-act=propYes]').count()) throw new Error('deja aceptar una hora ocupada');
      await C.shot('14a-ya-no'); await C.click('[data-act=propAlt]'); await C.see('Cambiar la propuesta'); await C.send(); await C.see('Tu propuesta');
      await J.go(`/mensajes/${cl.conv}`); await J.see('Carmen propone'); await J.never('Rosa'); await J.shot('14b-otra'); await J.click('[data-act=propYes]'); await J.see('Visita confirmada'); await noClash(pro, mon);
      const v = live(await visitsOf(cl.token)).find((x) => x.date === mon); return `Jaime acaba con ${v ? slot(v) : 'otro día'}`;
    });
    await step(12, 'Carmen se va unos días: ve qué visitas afecta y Jaime decide qué hacer', async () => {
      const w = addDays(next, 14), hit = live(await visitsOf(cl.token)).filter((v) => v.date >= w && v.date <= addDays(w, 4));
      await C.go('/profesional/ausencias'); await C.page.fill('#absForm [name=from]', w); await C.page.fill('#absForm [name=until]', addDays(w, 4)); await C.page.locator('#absForm [name=until]').dispatchEvent('change');
      await C.see(`${hit.length} visitas no se harán`); await C.shot('12a-ausencia'); await C.click('#absForm button.primary'); await C.see('Apuntadas');
      await J.go('/reservas'); await J.see(`${hit.length} visitas se han quedado sin hacer`); await J.shot('12b-decidir');
      await J.go('/p/carmen');
      if (/free|partial/.test(await (await J.day(w)).getAttribute('class'))) throw new Error('el día de vacaciones sale libre');
      return `${hit.length} visitas afectadas`;
    });
  },
  // ── La tarde del domingo: 5, 13, 7, 8 y 9 en una sola historia
  async C() {
    const D = await domingo(api), pro = D.carmen, cl = D.people['Jaime Soler'], lu = D.people['Lucía Prat'];
    const J = await open('Jaime', cl.token), L = await open('Lucia', lu.token), C = await open('Carmen', pro);
    const mon = D.next, fri = addDays(mon, 4); let vMon, vFri;
    await step(5, 'Domingo por la tarde: 8 casas, 6 organizadas y 2 pendientes, sin que se pise ninguna', async () => {
      await C.go('/profesional/agenda'); await C.click('a[aria-label=Siguiente]'); await C.see('6 visitas', '2 casas por organizar'); await C.shot('05a-semana');
      await C.click('a[href^="/profesional/organizar"]'); await C.see('2 casas por organizar', 'Casa de Jaime', 'Casa de Lucía'); await C.shot('05b-organizar');
      await C.click(`[data-act=orgShare][data-conv="${cl.conv}"]`); await C.see('Solo ve las horas libres'); await C.shot('05c-huecos'); await C.click('.panel [data-go]');
      await J.go(`/mensajes/${cl.conv}`); await J.see('Horas libres de Carmen'); await J.never('Rosa', 'Nuria', 'Pilar'); await J.shot('05d-jaime');
      await J.click(`[data-act=weekPick][data-d="${mon}"]`); await J.setHours(540, 180); await J.pick(fri, 600, 180); await J.shot('05e-elige'); await J.send();
      await C.go(`/mensajes/${cl.conv}`); await C.see('Jaime propone'); await C.shot('05f-acepta'); await C.click('[data-act=propYes]'); await C.see('Visitas confirmadas');
      await C.go(`/profesional/organizar?semana=${mon}`); await C.click(`[data-act=weekOpen][data-conv="${lu.conv}"]`); await C.pick(addDays(mon, 2), 900, 180); await C.send();
      await L.go(`/mensajes/${lu.conv}`); await L.see('Carmen propone'); await L.never('Jaime', 'Rosa'); await L.click('[data-act=propYes]'); await L.see('Visita confirmada');
      await C.go(`/profesional/organizar?semana=${mon}`); await C.see('Todo organizado', '9 visitas'); await C.shot('05g-todo'); await C.go(`/profesional/agenda?vista=semana&dia=${mon}`); await C.shot('05h-agenda');
      await noClash(pro, mon); const v = live(await visitsOf(cl.token)).filter((x) => x.date >= mon); same(v.map(slot), [`${mon} 09:00+180`, `${fri} 10:00+180`], 'Jaime'); [vMon, vFri] = v;
      return '9 visitas en 8 casas';
    });
    await step(13, 'Una casa de fuera ocupa su hora y nadie ve de quién es', async () => {
      const thu = addDays(mon, 10), c = await hogar(api, 'Ana Ríos', 'Calle Inventada 70'), P = await open('Ana', c.token);
      await P.go('/p/carmen'); await (await P.day(thu)).click(); await P.settle(400);
      const free = (await P.page.locator('.av-hours-box .hr-list > *').allInnerTexts()).map(nb); if (free.some((x) => { const [a, b] = x.split(' – ').map(T); return a < 1110 && b > 930; })) throw new Error(`ofrece la hora ocupada: ${free}`);
      await P.never('Pilar', 'Fuera de Chachat'); await P.page.locator('#cuando').scrollIntoViewIfNeeded(); await P.shot('13a-perfil');
      const r = await raw('POST', '/requests', { profileId: 'carmen', spec: { type: 'once', date: thu, start: 930, dur: 180 }, tasks: ['habitual'], homeId: c.homeId, payMethodId: (await api('GET', '/paymethods', null, c.token)).methods[0].id }, c.token);
      if (r.ok || /Pilar/.test(JSON.stringify(r.d))) throw new Error('ha dejado reservarla');
      await C.go(`/profesional/agenda?vista=dia&dia=${thu}`); await C.see('Casa de Pilar', 'Fuera de Chachat'); await C.shot('13b-agenda');
      return free.join(' · ') || 'día completo';
    });
    await step(7, 'Jaime prepara las tareas de mañana y Carmen las ve desde la agenda', async () => {
      await J.go(`/mensajes/${cl.conv}`); await J.plus('Tareas');
      const chip = (n) => J.page.locator('.panel .chip-opt', { hasText: new RegExp(`^\\s*${n}\\s*$`) }).first();
      for (const n of ['Cocina', 'Baños', 'Plancha']) if (!(await chip(n).locator('input').isChecked())) await chip(n).click();
      await J.page.locator('.panel textarea[name=note]').fill('El cubo está en el lavadero'); await J.shot('07a-tareas'); await J.click('.panel button.btn.primary'); await J.settle(400);
      await C.go(`/profesional/agenda?vista=dia&dia=${mon}`); await C.click('.ag-r.v'); await C.see('Cocina'); await C.shot('07b-agenda');
      await C.go(`/visitas/${vMon.id}`); await C.see('Cocina', 'Baños', 'Plancha', 'El cubo está en el lavadero'); await C.shot('07c-visita');
    });
    await step(8, 'Media hora más durante la visita: los dos ven la hora y el importe nuevos', async () => {
      await doVisit(vMon, cl.token, pro);
      await api('POST', '/demo/clock', { visitId: vFri.id, phase: 'start' }); await C.go(`/visitas/${vFri.id}`); await C.click('button:has-text("Empezar"), [data-act=visitEvent][data-type=empezar]'); await C.see('Hasta las 13:00'); await C.shot('08a-en-curso');
      await J.go(`/visitas/${vFri.id}`); await C.click('[data-act=moreTime]'); await C.see('30'); await C.shot('08b-mas-tiempo'); await C.click('.panel [data-go]'); await C.settle(400);
      same((await C.api('GET', `/visits/${vFri.id}`)).visit.dur, 180, 'sin respuesta no cambia nada');
      await J.go(`/mensajes/${cl.conv}`); await J.see('13:30'); await J.shot('08c-jaime'); await J.click('[data-act=respondExt][data-a]'); await J.settle(400);
      await C.go(`/visitas/${vFri.id}`); await C.see('Hasta las 13:30'); await C.shot('08d-nueva-hora'); await J.go(`/visitas/${vFri.id}`); await J.see('13:30');
      const v = (await J.api('GET', `/visits/${vFri.id}`)).visit; same([v.dur], [210], 'duración');
      await api('POST', '/demo/clock', { to: { date: fri, min: 13 * 60 + 30 } }); await C.go(`/visitas/${vFri.id}`);
      await api('POST', `/visits/${vFri.id}/event`, { type: 'terminar', tasksDone: [] }, pro); await api('POST', `/visits/${vFri.id}/confirm`, {}, cl.token);
    });
    await step(9, 'Un solo pago por la semana, con todas sus visitas', async () => {
      const rel = encodeURIComponent(await relOf(cl.token));
      await J.go(`/relacion/${rel}/pagos`); await J.see('Cada semana', 'Esta semana', '2 visitas · 6 h 30 min'); await J.shot('09a-semana');
      const before = (await J.api('GET', `/relations/${rel}/payments`)).periods.find((g) => g.from <= fri && g.to >= fri);
      await api('POST', '/demo/clock', { to: { date: addDays(fri, 1), min: 9 * 60 } }); await J.go(`/relacion/${rel}/pagos`); await J.see('Pagado'); await J.shot('09b-pagado');
      const g = (await J.api('GET', `/relations/${rel}/payments`)).periods.find((x) => x.from <= fri && x.to >= fri);
      same([g.cents, g.count, g.state], [before.cents, 2, 'pagado'], 'el pago'); same(g.cents, g.visits.reduce((a, v) => a + v.cents, 0), 'la suma');
      await api('POST', '/demo/clock', { advanceMin: 1440 }); await J.go(`/relacion/${rel}/pagos`); same((await J.api('GET', `/relations/${rel}/payments`)).periods.filter((x) => x.from <= fri && x.to >= fri).map((x) => x.cents), [g.cents], 'no se cobra otra vez');
      await C.go(`/relacion/${rel}/pagos`); await C.see('Pagado', '104 €'); await C.shot('09c-carmen');
      return `${(g.cents / 100).toFixed(2)} € Jaime · 104,00 € Carmen (6,5 h × 16 €)`;
    });
  },
  // ── 4 · Ocho horas a la semana sin horario fijo
  async D() {
    const pro = await carmenIn(), cl = await hogar(api, 'Jaime Soler', 'Calle Inventada 8'); cl.conv = await chat(cl.token);
    const [f] = await book(cl, pro, [[ref, 540, 120]]); await doVisit(f, cl.token, pro);
    const J = await open('Jaime', cl.token), C = await open('Carmen', pro);
    await step(4, 'Ocho horas a la semana, sin horario fijo, en tres días', async () => {
      const rel = encodeURIComponent(await relOf(cl.token));
      await J.go(`/relacion/${rel}`); await J.click('[data-act=arrOpen]'); await J.click('[data-m=horas_semana]');
      await J.shot('04a-acuerdo'); await J.click('.panel [data-go]'); await J.settle(400);
      await C.go(`/mensajes/${cl.conv}`); await C.see('Cómo os organizáis', '8 horas'); await C.shot('04b-carmen'); await C.click('.msg-card .btn.primary'); await C.settle(400);
      await J.go(`/mensajes/${cl.conv}`); await J.plus('Organizar semana'); await J.see('8 h');
      await J.pick(next, 540, 180); await J.pick(addDays(next, 2), 600, 180); await J.pick(addDays(next, 4), 540, 120); await J.shot('04c-tres-dias'); await J.see('8 de 8 h'); await J.send();
      await C.see('Jaime propone', '3 visitas · 8 h'); await C.click('[data-act=propYes]'); await C.see('Visitas confirmadas');
      const o = (await C.api('GET', `/pro/organize?from=${next}`)).homes.find((h) => h.name === 'Jaime'); same([o.state, o.minutes, o.target.minutes], ['confirmada', 480, 480], 'la semana');
    });
  },
  // ── 10 · Un mes con cambios
  async E() {
    const pro = await carmenIn(), cl = await hogar(api, 'Jaime Soler', 'Calle Inventada 8'); cl.conv = await chat(cl.token);
    const J = await open('Jaime', cl.token), C = await open('Carmen', pro);
    await step(10, 'Pago mensual: el horario cambia varias veces y el resumen cuenta las horas de verdad', async () => {
      const m = addDays(ref, 35).slice(0, 7), first = Array.from({ length: 7 }, (_, i) => `${m}-0${i + 1}`).find((d) => weekday(d) === 1), at = (k) => addDays(first, k);
      const vs = await book(cl, pro, [[at(0), 540, 180], [at(3), 540, 180], [at(7), 540, 180], [at(10), 540, 180], [at(14), 540, 180], [at(17), 540, 180]], { payPlan: 'mes' });
      const rel = encodeURIComponent(await relOf(cl.token));
      // Dos cambios de día y hora pedidos en pantalla, uno por cada parte.
      const change = async (A, B, v, d, s, dur) => { await A.moveFrom(rel, v, d, s, dur); await A.page.locator('[data-w=send]:not([disabled])').click(); await A.settle(400); if (await A.page.locator('[data-sc=one]').count()) await A.click('[data-sc=one]'); await B.go(`/mensajes/${cl.conv}`); await B.click('[data-act=chgYes]'); await B.see('Aceptado'); };
      await change(J, C, vs[1], at(4), 600, 240); await change(C, J, vs[3], at(9), 540, 120);
      await drop(cl.token, (await visitsOf(cl.token)).find((x) => x.id === vs[4].id).requestId, vs[4].id);
      const now = live(await visitsOf(cl.token)); same(now.map((v) => v.dur), [180, 240, 180, 120, 180], 'las visitas');
      for (const v of now) await doVisit(v, cl.token, pro);
      await J.go(`/relacion/${rel}/pagos`); await J.see('Cada mes', '5 visitas · 15 h'); await J.shot('10a-mes');
      const end = addDays(`${m}-28`, 5).slice(0, 7); await api('POST', '/demo/clock', { to: { date: `${end}-01`, min: 600 } });
      await J.go(`/relacion/${rel}/pagos`); await J.see('Pagado'); await J.shot('10b-pagado');
      const g = (await J.api('GET', `/relations/${rel}/payments`)).periods.filter((x) => x.from.startsWith(m)); same([g.length, g[0].count, g[0].minutes], [1, 5, 900], 'un solo pago del mes');
      await J.go(`/resumen?como=hogar&mes=${m}`); await J.see('15 h'); await J.shot('10c-resumen'); await C.go(`/resumen?como=pro&mes=${m}`); await C.see('15 h', '240 €'); await C.shot('10d-carmen');
      return `5 visitas, 15 h, ${(g[0].cents / 100).toFixed(2)} €`;
    });
  },
  // ── 11 · Dos personas a la vez
  async F() {
    const pro = await carmenIn(), a = await hogar(api, 'Jaime Soler', 'Calle Inventada 8'), b = await hogar(api, 'Rosa Mir', 'Calle Inventada 3');
    a.conv = await chat(a.token); b.conv = await chat(b.token);
    const J = await open('Jaime', a.token), R = await open('Rosa', b.token);
    await step(11, 'Dos personas aceptan la misma hora a la vez: solo se confirma una', async () => {
      const at = [{ date: addDays(next, 1), start: 540, dur: 180 }];
      for (const x of [a, b]) await api('POST', `/conversations/${x.conv}/proposals`, { spec: { type: 'list', slots: at } }, pro);
      await Promise.all([J.go(`/mensajes/${a.conv}`), R.go(`/mensajes/${b.conv}`)]); await J.see('Carmen propone'); await R.see('Carmen propone');
      await Promise.all([J.page.locator('[data-act=propYes]').click(), R.page.locator('[data-act=propYes]').click()]); await J.settle(900); await R.settle(900);
      const [x, y] = [live(await visitsOf(a.token)).length, live(await visitsOf(b.token)).length]; same(x + y, 1, 'confirmadas');
      const [won, lost] = x ? [J, R] : [R, J]; await won.see('Visita confirmada'); await lost.never('Visita confirmada', won.who); if (await lost.page.locator('[data-act=propYes]').count()) await lost.go(lost.page.url().replace(base, '')); if (await lost.page.locator('[data-act=propYes]').count()) throw new Error('sigue pudiendo aceptar');
      await lost.shot('11a-sin-hueco'); await won.shot('11b-confirmada'); await noClash(pro, next); return `se confirma la de ${won.who}`;
    });
  },
  // ── 15 · Tres meses de relación
  async G() {
    const pro = await carmenIn(), cl = await hogar(api, 'Jaime Soler', 'Calle Inventada 8'); cl.conv = await chat(cl.token);
    const J = await open('Jaime', cl.token), C = await open('Carmen', pro);
    await step(15, 'Tres meses de relación: visitas, tareas, cambios y pagos de prueba, sin cobrar nada dos veces', async () => {
      const [f] = await book(cl, pro, [[addDays(ref, 1), 540, 180]]); await doVisit(f, cl.token, pro);
      const rel = await relOf(cl.token), R = encodeURIComponent(rel);
      const plan = (await api('POST', `/conversations/${cl.conv}/proposals`, { spec: { type: 'weekly', startDate: next, days: [2, 5], start: 540, dur: 180, weeks: 12 }, payPlan: 'semana' }, cl.token)).request;
      const vs = (await api('POST', `/requests/${plan.id}/accept`, {}, pro)).request.visits; same(vs.length, 24, 'visitas');
      await api('PUT', `/relations/${R}/plan`, { days: { 0: { tasks: ['cocina', 'banos'], note: '' } } }, cl.token);
      let moved = 0, longer = 0, dropped = 0;
      for (const [i, v] of vs.entries()) {
        if (i === 5) { const ch = await api('POST', '/changes', { items: [{ visitId: v.id, date: addDays(v.date, -1), start: 600, dur: 180 }] }, cl.token); await api('POST', `/changes/${ch.change.id}/respond`, { accept: true }, pro); moved++; v.date = addDays(v.date, -1); v.start = 600; }
        if (i === 9) { await drop(cl.token, plan.id, v.id); dropped++; continue; }
        await doVisit(v, cl.token, pro, i === 14 ? async () => { const e = await api('POST', `/visits/${v.id}/extension`, { minutes: 30 }, pro); await api('POST', `/visits/${v.id}/extension/respond`, { accept: true, id: e.extension?.id }, cl.token); longer++; } : null);
      }
      await api('POST', '/demo/clock', { to: { date: addDays(vs.at(-1).date, 3), min: 600 } }); await api('GET', '/me', null, cl.token);
      const P = await J.api('GET', `/relations/${R}/payments`), ids = P.periods.flatMap((g) => g.visits.map((v) => v.id)); same(ids.length, new Set(ids).size, 'visitas repetidas en los pagos');
      const done = live(await visitsOf(cl.token)); same(done.length, 24, 'hechas'); same(P.periods.filter((g) => g.state !== 'pagado').length, 0, 'periodos sin pagar');
      const min = done.reduce((s, v) => s + v.dur, 0); same(min, 24 * 180 + 30 * longer, 'minutos');
      const Q = await C.api('GET', `/relations/${R}/payments`); same(Q.periods.reduce((s, g) => s + g.cents, 0), Math.round(min / 60 * 1600), 'lo que recibe Carmen');
      for (const [A, n] of [[J, 'jaime'], [C, 'carmen']]) for (const [p, k] of [[`/relacion/${R}`, 'resumen'], [`/relacion/${R}/calendario?mes=${vs[8].date.slice(0, 7)}`, 'calendario'], [`/relacion/${R}/pagos`, 'pagos'], [`/relacion/${R}/tareas`, 'tareas'], [`/mensajes/${cl.conv}`, 'chat']]) { await A.go(p); await A.shot(`15-${n}-${k}`); }
      return `24 visitas, ${min / 60} h, ${P.periods.length} pagos; ${moved} cambio, ${longer} ampliación, ${dropped} anulada`;
    });
  },
  // ── Imprevistos: olvidos, plantones, juntar visitas, una semana sin visita y quedarse sin conexión
  async H() {
    const pro = await carmenIn(), cl = await hogar(api, 'Jaime Soler', 'Calle Inventada 8'); cl.conv = await chat(cl.token);
    const [a, b, c, d, e] = await book(cl, pro, [[next, 540, 180], [addDays(next, 1), 540, 180], [addDays(next, 7), 540, 120], [addDays(next, 9), 540, 120], [addDays(next, 10), 540, 180]]);
    const J = await open('Jaime', cl.token), C = await open('Carmen', pro), rel = encodeURIComponent(await relOf(cl.token));
    const st = async (id) => (await visitsOf(cl.token)).find((v) => v.id === id)?.status;
    const at = (date, min) => api('POST', '/demo/clock', { to: { date, min } });
    await step('i1', 'Carmen olvidó pulsar «Empezar»: cierra la visita después y Jaime paga', async () => {
      await at(a.date, 13 * 60); await C.go('/profesional/hoy'); await C.see('¿Has terminado en casa de Jaime?'); await C.shot('i1a-hoy');
      await C.click('.alert-card:has-text("¿Has terminado")'); await C.see('Terminar la visita'); await C.click('button:has-text("He terminado")'); await C.see('Se cobra cuando lo confirme Jaime');
      await J.go(`/visitas/${a.id}/cierre`); await J.see('¿Ha venido Carmen?', 'No ha venido'); await J.shot('i1b-jaime'); await J.click('[data-act=confirmPay]'); await J.settle(500); same(await st(a.id), 'completada', 'visita');
    });
    await step('i2', 'Carmen no aparece: Jaime lo dice, ella lo reconoce y no se cobra', async () => {
      await at(b.date, 9 * 60 + 40); await J.go(`/visitas/${b.id}`); await J.click('[data-act=notDone]'); await J.see('No pagas nada mientras se aclara'); await J.shot('i2a-no-ha-venido'); await J.click('.panel [data-ok]'); await J.see('Has dicho que Carmen no ha venido'); await J.shot('i2b-dicho');
      await C.go(`/visitas/${b.id}`); await C.see('Jaime dice que no has venido'); await C.shot('i2c-carmen'); await C.click('[data-act=notDone]'); await C.click('.panel [data-ok]'); await C.settle(400); same(await st(b.id), 'cancelada', 'visita');
      await J.go(`/mensajes/${cl.conv}`); await J.see('no se hizo. No se cobra'); const p = await J.api('GET', '/account/payments'); if (p.payments.some((x) => x.visitId === b.id && x.capturedCents)) throw new Error('se ha cobrado');
    });
    await step('i3', 'Juntar dos visitas de la semana en una', async () => {
      await J.go(`/relacion/${rel}/calendario?mes=${c.date.slice(0, 7)}&dia=${c.date}`); await J.click('.rc-l [data-act=visitManage]'); await J.shot('i3a-opciones'); await J.click('.panel [data-act=joinPick]'); await J.click(`.panel [data-join="${d.id}"]`); await J.see('Juntar dos visitas'); await J.shot('i3b-juntar'); await J.send();
      await C.go(`/mensajes/${cl.conv}`); await C.shot('i3c-carmen'); await C.click('[data-act=chgYes]'); await C.see('Aceptado');
      const l = (await visitsOf(cl.token)).filter((v) => [c.id, d.id].includes(v.id) && v.status === 'confirmada'); same(l.map((v) => [v.date, v.dur]), [[c.date, 240]], 'visitas');
    });
    await step('i4', '«Esta semana no»: deja de estar pendiente para las dos', async () => {
      const w = addDays(next, 14); await J.go(`/mensajes/${cl.conv}`); await J.plus('Organizar semana'); for (let k = 0; k < 6 && !(await J.page.locator('[data-w=skip]').count()); k++) await J.click('[data-w=week][data-v="7"]');
      await J.shot('i4a-semana'); await J.click('[data-w=skip]'); await J.see('no hay visita'); await C.go(`/profesional/organizar?semana=${w}`); await C.see('Esta semana no'); await C.shot('i4b-carmen');
    });
    await step('i5', 'Sin conexión al empezar: se guarda en el teléfono y llega con su hora', async () => {
      await at(e.date, 9 * 60); await C.go(`/visitas/${e.id}`); await C.page.context().setOffline(true);
      await C.page.locator('[data-act=visitEvent][data-t=empezar]').click(); await C.see('Se envía al volver la conexión'); await C.shot('i5a-sin-conexion'); same(await st(e.id), 'confirmada', 'antes');
      await C.page.context().setOffline(false); await C.page.waitForTimeout(1200); same(await st(e.id), 'en_curso', 'después'); await C.see('En curso');
    });
  },
};
async function relOf(t) { return (await api('GET', '/relations/with/carmen', null, t)).relation.id; }
await RUN[G]();
for (const P of people) if (P.errs.length) { bad++; console.log(`✗ [${width}] errores de JavaScript de ${P.who}: ${P.errs.slice(0, 2).join(' | ')}`); }
await browser.close(); server.close(); fs.rmSync(tmp, { recursive: true, force: true });
process.exit(bad ? 1 : 0);
