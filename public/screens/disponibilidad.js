// «Disponibilidad» en el perfil: calendario mensual, horas por mañana y tarde, precio real y reserva
// directa. Usa siempre /api/profiles/:id/availability (el mismo motor que resultados, solicitudes y
// agenda) y /api/quote para los importes: aquí no se calcula ningún precio.
import { api, esc, icon, money, navigate, store, toast, S, nowMs } from '../core.js';
import { CONFIG } from '../shared/config.js';
import { expandSpec } from '../shared/schedule.js';
import { fmtTime, durLabel, addDays, weekday, localParts, parseDate, monthName, fmtDateLong, cap, dayNameByIdx, DAY_INITIALS } from '../shared/time.js';

const DURS = [60, 120, 180, 240];
const STATE_TXT = { free: 'disponible', partial: 'algunas horas libres', full: 'completo', off: 'no trabaja', short: 'no tiene tantas horas seguidas', past: 'ya ha pasado' };
const A = { pid: null }; // estado de la pantalla abierta (se reinicia al cambiar de perfil)

const ym = (date) => date.slice(0, 7);
const shiftMonth = (m, k) => { let [y, mm] = m.split('-').map(Number); mm += k; while (mm > 12) { mm -= 12; y++; } while (mm < 1) { mm += 12; y--; } return `${y}-${String(mm).padStart(2, '0')}`; };
const draftSearch = () => store.get('ch.search') || {};

export function availabilitySection(p) {
  const d = draftSearch();
  const want = d.freq === 'weekly' ? d.weekly?.dur : d.once?.dur;
  // Se reinicia al abrir otro perfil o si la duración se ha recalculado en «No lo tengo claro».
  if (A.pid !== p.id || A.want !== want) {
    Object.assign(A, { want, other: false, pid: p.id, name: p.firstName, rate: p.rateCents, minDur: p.minDurationMin || 60, dur: Math.max(want || 180, p.minDurationMin || 60), unsure: false, month: null, date: null, start: null, cache: {}, quote: null, repeat: null, plan: null, tasks: d.tasks?.length ? d.tasks : ['habitual'], zone: d.zoneId || null });
  }
  return `<section class="section av" id="cuando" tabindex="-1" aria-labelledby="h-when"><h2 id="h-when">Disponibilidad</h2><p class="muted" style="margin-top:2px">¿Cuándo puede venir ${esc(p.firstName)}?</p><div id="avBox" aria-live="polite"><p class="small muted" style="margin-top:12px">Cargando su calendario…</p></div></section>`;
}

async function load(month) {
  const key = `${A.dur}|${month}`;
  if (A.cache[key]) return A.cache[key];
  const today = localParts(nowMs()).date;
  const first = `${month}-01`;
  const from = first > today ? first : today;
  const r = await api(`/profiles/${A.pid}/availability?dur=${A.dur}&from=${from}&days=42${A.zone ? `&zone=${A.zone}` : ''}`);
  A.cache[key] = r;
  return r;
}
const dayInfo = (date) => { for (const r of Object.values(A.cache)) if (r.dur === A.dur && r.state[date]) return { state: r.state[date], starts: r.days[date] || [] }; return null; };

function calHtml(r) {
  const [y, m] = A.month.split('-').map(Number);
  const first = `${A.month}-01`;
  const lead = weekday(first) - 1;
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const today = r.today;
  const canPrev = A.month > ym(today);
  const canNext = `${shiftMonth(A.month, 1)}-01` <= r.horizon;
  let cells = '';
  for (let k = 0; k < lead; k++) cells += '<span aria-hidden="true"></span>';
  for (let dd = 1; dd <= dim; dd++) {
    const date = `${A.month}-${String(dd).padStart(2, '0')}`;
    const info = date < today ? { state: 'past' } : date > r.horizon ? { state: 'off' } : dayInfo(date) || { state: 'off' };
    const st = info.state;
    const can = st === 'free' || st === 'partial';
    const on = A.date === date;
    const label = `${cap(fmtDateLong(date))}${date === today ? ', hoy' : ''}: ${STATE_TXT[st]}`;
    cells += `<button type="button" class="avd ${st} ${on ? 'on' : ''} ${date === today ? 'today' : ''}" data-av="day" data-v="${date}" ${can ? '' : 'aria-disabled="true"'} aria-pressed="${on}" aria-label="${esc(label)}"><span>${dd}</span>${st === 'partial' ? '<i aria-hidden="true"></i>' : ''}</button>`;
  }
  return `<div class="avcal">
    <div class="avcal-h"><button type="button" class="icon-btn" data-av="month" data-v="-1" ${canPrev ? '' : 'disabled'} aria-label="Mes anterior">${icon('back')}</button><b>${cap(monthName(m))} ${y}</b><button type="button" class="icon-btn" data-av="month" data-v="1" ${canNext ? '' : 'disabled'} aria-label="Mes siguiente" style="transform:scaleX(-1)">${icon('back')}</button></div>
    <div class="avcal-g" role="group" aria-label="Días de ${monthName(m)}">${DAY_INITIALS.map((x) => `<span class="dw" aria-hidden="true">${x}</span>`).join('')}${cells}</div>
    <div class="avcal-f"><span class="xs muted"><i class="lg-part" aria-hidden="true"></i> Algunas horas libres · <s>12</s> Completo</span>${A.month !== ym(today) ? `<button type="button" class="link-btn xs" data-av="today">Volver a hoy</button>` : ''}</div>
  </div>`;
}

function hoursHtml() {
  const info = dayInfo(A.date);
  if (!info) return '';
  const head = `<p class="av-day">${esc(cap(fmtDateLong(A.date)).toUpperCase())}</p>`;
  if (info.state === 'full') return `${head}<p class="small">Ese día ya tiene todo ocupado para ${durLabel(A.dur)} seguidas. Prueba con otro día o con menos horas.</p>`;
  if (info.state === 'short') return `${head}<p class="small">Ese día no trabaja ${durLabel(A.dur)} seguidas.</p>`;
  if (!info.starts.length) return `${head}<p class="small">Ese día no puede.</p>`;
  const group = (t, list) => (list.length ? `<p class="xs bold muted av-part">${t}</p><div class="av-hours">${list.map((st) => `<button type="button" class="chip ${A.start === st ? 'on' : ''}" aria-pressed="${A.start === st}" data-av="start" data-v="${st}" aria-label="De ${fmtTime(st)} a ${fmtTime(st + A.dur)}">${fmtTime(st)}</button>`).join('')}</div>` : '');
  return `${head}<p class="bold">¿A qué hora te viene bien?</p>${group('POR LA MAÑANA', info.starts.filter((x) => x < 14 * 60))}${group('POR LA TARDE', info.starts.filter((x) => x >= 14 * 60))}`;
}

function summaryHtml() {
  if (A.start == null) return '';
  const q = A.quote;
  const first = q?.perVisit;
  const hours = A.dur / 60;
  return `<div class="av-sum"><p class="bold">${esc(A.name)} puede venir de ${fmtTime(A.start)} a ${fmtTime(A.start + A.dur)}.</p>
    ${first ? `<p class="small">${String(hours).replace('.', ',')} ${hours === 1 ? 'hora' : 'horas'} × ${money(Math.round(first.service / hours))} · gastos de gestión ${money(first.fee + (first.feeTax || 0))}</p><p>Total de la primera visita: <b class="num">${money(first.total)}</b></p>` : '<p class="small muted">Calculando el precio…</p>'}
    <div class="btns col" style="margin-top:10px"><button type="button" class="btn primary" data-av="book">Solicitar esta visita</button><a class="btn secondary" href="/mensajes/nuevo?p=${A.pid}">Hablar con ${esc(A.name)}</a></div>
    ${repeatHtml()}</div>`;
}

const REPEATS = [['w1', 'Cada semana'], ['w2', 'Cada dos semanas'], ['multi', 'Varios días por semana'], ['custom', 'Personalizar']];
function repeatHtml() {
  if (!A.repeat) return `<button type="button" class="link-btn" data-av="repeatOpen" style="margin-top:10px">${icon('swap', 'sm')} ¿Quieres repetir este horario?</button>`;
  const R = A.repeat;
  const wd = weekday(A.date);
  return `<div class="av-rep"><p class="bold">¿Quieres repetir este horario?</p>
    <div class="row wrap" role="group" aria-label="Frecuencia">${REPEATS.map(([v, l]) => `<button type="button" class="chip ${R.mode === v ? 'on' : ''}" aria-pressed="${R.mode === v}" data-av="repMode" data-v="${v}">${l}</button>`).join('')}</div>
    ${R.mode === 'multi' || R.mode === 'custom' ? `<p class="xs muted" style="margin-top:8px">¿Qué días? A las ${fmtTime(A.start)}, ${durLabel(A.dur)}.</p><div class="wd" role="group" aria-label="Días de la semana">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<button type="button" class="${R.days.has(n) ? 'on' : ''}" aria-pressed="${R.days.has(n)}" aria-label="${dayNameByIdx(n)}" data-av="repDay" data-v="${n}" ${n === wd ? 'disabled' : ''}>${DAY_INITIALS[n - 1]}</button>`).join('')}</div>` : ''}
    ${R.mode === 'custom' ? `<div class="row wrap" style="margin-top:8px" role="group" aria-label="Cada cuánto">${[[1, 'Cada semana'], [2, 'Cada dos semanas']].map(([v, l]) => `<button type="button" class="chip ${R.interval === v ? 'on' : ''}" data-av="repInt" data-v="${v}">${l}</button>`).join('')}</div>` : ''}
    <div class="row wrap" style="margin-top:8px" role="group" aria-label="Durante">${[[4, '1 mes'], [8, '2 meses'], [12, '3 meses']].map(([v, l]) => `<button type="button" class="chip ${R.weeks === v ? 'on' : ''}" aria-pressed="${R.weeks === v}" data-av="repWeeks" data-v="${v}">${l}</button>`).join('')}</div>
    ${planHtml()}</div>`;
}

function planHtml() {
  const P = A.plan;
  if (!P) return '<p class="small muted" style="margin-top:8px">Comprobando cada fecha…</p>';
  if (P.error) return `<p class="small" role="alert">${esc(P.error)}</p>`;
  const total = P.per.length;
  const okN = P.per.filter((x) => x.ok || A.repeat.fix[x.date]).length;
  const rows = P.per.map((x) => {
    const fix = A.repeat.fix[x.date];
    const skip = A.repeat.skip.has(x.date);
    const st = skip ? '<span class="muted">Te la saltas</span>' : fix ? `<span class="badge-ok">A las ${fmtTime(fix)}</span>` : x.ok ? '<span class="badge-ok">Disponible</span>' : '<span class="badge-warn">Ocupado</span>';
    const opts = !x.ok && !fix && !skip ? `<div class="row wrap" style="gap:6px;margin-top:6px">${(x.otherStarts || []).slice(0, 3).map((t) => `<button type="button" class="chip xs" data-av="fixHour" data-d="${x.date}" data-v="${t}">A las ${fmtTime(t)}</button>`).join('')}${x.otherStarts?.length ? '' : '<span class="xs muted">Ese día no tiene otra hora libre.</span>'}<button type="button" class="chip xs" data-av="skip" data-d="${x.date}">Saltarme esa fecha</button><a class="chip xs" href="/mensajes/nuevo?p=${A.pid}">Consultar con ${esc(A.name)}</a><a class="chip xs" href="/resultados" data-av="other" data-d="${x.date}">Buscar otra persona ese día</a></div>` : '';
    return `<li class="av-row"><div class="row between"><span>${cap(dayNameByIdx(weekday(x.date)))} ${parseDate(x.date).d} ${monthName(parseDate(x.date).m).slice(0, 3)}</span>${st}</div>${opts}</li>`;
  }).join('');
  const pending = P.per.filter((x) => !x.ok && !A.repeat.fix[x.date] && !A.repeat.skip.has(x.date)).length;
  const count = total - A.repeat.skip.size;
  return `<p class="bold" style="margin-top:12px">${esc(A.name)} tiene disponibles ${okN} de las ${total} visitas.</p>
    <ul class="av-list">${rows}</ul>
    ${P.price ? `<p class="small" style="margin-top:8px">${money(P.price.firstCents)} la primera visita${P.price.nextCents !== P.price.firstCents ? ` · ${money(P.price.nextCents)} las siguientes` : ''}</p>` : ''}
    <p class="xs muted" style="margin-top:4px">Solo comprobamos estas ${total} fechas. Si quieres seguir después, renovaréis con tiempo y volveremos a comprobar la agenda.</p>
    <button type="button" class="btn primary block" data-av="bookSeries" style="margin-top:10px" ${pending || !count ? 'disabled' : ''}>${pending ? `Decide qué hacer con ${pending === 1 ? 'la fecha ocupada' : `las ${pending} fechas ocupadas`}` : `Solicitar ${count} visitas`}</button>`;
}

function seriesSpec() {
  const R = A.repeat;
  const days = R.mode === 'multi' || R.mode === 'custom' ? [...R.days].sort() : [weekday(A.date)];
  const interval = R.mode === 'w2' ? 2 : R.mode === 'custom' ? R.interval : 1;
  const overrides = Object.fromEntries(Object.entries(R.fix).map(([d, st]) => [d, { start: st, dur: A.dur }]));
  return { type: 'weekly', startDate: A.date, weeks: R.weeks, interval, days, start: A.start, dur: A.dur, removed: [...R.skip], overrides };
}

async function checkPlan() {
  A.plan = null; paint();
  const spec = { ...seriesSpec(), removed: [], overrides: {} };
  try {
    const m = await api(`/profiles/${A.pid}/match`, { method: 'POST', body: { spec, tasks: A.tasks, zoneId: A.zone } });
    // Para cada fecha ocupada, otras horas libres ese mismo día (de la misma consulta pública).
    const per = [];
    for (const x of m.per) {
      let otherStarts = [];
      if (!x.ok) { const r = await load(ym(x.date)).catch(() => null); otherStarts = (r?.days[x.date] || []).filter((t) => t !== x.start); }
      per.push({ ...x, otherStarts });
    }
    A.plan = { per, price: m.price };
  } catch (e) { A.plan = { error: e.message }; }
  paint();
}

async function refreshQuote() {
  A.quote = null;
  if (A.start == null) return;
  try { A.quote = await api('/quote', { method: 'POST', body: { profileId: A.pid, spec: { type: 'once', date: A.date, start: A.start, dur: A.dur }, tasks: A.tasks } }); }
  catch (e) { A.quote = null; toast(e.message); }
  syncBar();
}
// La barra inferior del perfil cuenta lo mismo que el calendario cuando ya se ha elegido hora.
function syncBar() {
  const bar = document.querySelector('.action-bar');
  const first = A.quote?.perVisit;
  if (!bar || !first) return;
  const t = bar.querySelector('.sum .t'); if (t) t.textContent = `${money(first.total)} la primera visita`;
  const sub = bar.querySelector('.sum .small'); if (sub) sub.textContent = `${cap(fmtDateLong(A.date))}, ${fmtTime(A.start)}–${fmtTime(A.start + A.dur)}`;
  const main = bar.querySelector('.btns .btn.secondary');
  if (main) { const nb = document.createElement('button'); nb.type = 'button'; nb.className = main.className; nb.textContent = 'Solicitar esta visita'; nb.onclick = () => startBooking({ type: 'once', date: A.date, start: A.start, dur: A.dur }); main.replaceWith(nb); }
}

function durHtml() {
  const opts = DURS.filter((x) => x >= A.minDur);
  return `<p class="bold" style="margin-top:12px">¿Cuántas horas necesitas?</p><div class="row wrap" role="group" aria-label="Duración">${opts.map((x) => `<button type="button" class="chip ${A.dur === x && !A.other ? 'on' : ''}" aria-pressed="${A.dur === x && !A.other}" data-av="dur" data-v="${x}">${durLabel(x)}</button>`).join('')}<button type="button" class="chip ${A.other ? 'on' : ''}" aria-pressed="${!!A.other}" data-av="durOther">Otra duración</button><a class="chip" href="/buscar/tareas?next=${encodeURIComponent('/p/' + A.pid)}">No lo tengo claro</a></div>
    ${A.other ? `<div class="stepper sm" role="group" aria-label="Otra duración" style="margin-top:8px"><button type="button" class="pick" data-av="step" data-v="-30" ${A.dur <= A.minDur ? 'disabled' : ''} aria-label="Media hora menos">${icon('minus')}</button><b class="num">${durLabel(A.dur)}</b><button type="button" class="pick" data-av="step" data-v="30" ${A.dur >= 600 ? 'disabled' : ''} aria-label="Media hora más">${icon('plus')}</button></div>` : ''}
    ${A.minDur > 60 ? `<p class="xs muted" style="margin-top:4px">${esc(A.name)} trabaja con un mínimo de ${durLabel(A.minDur)}.</p>` : ''}`;
}

let box = null;
async function paint() {
  if (!box || !box.isConnected) return;
  const r = A.cache[`${A.dur}|${A.month}`];
  if (!r) { box.innerHTML = '<p class="small muted" style="margin-top:12px">Cargando su calendario…</p>'; return; }
  const next = r.nextFree;
  box.innerHTML = `${durHtml()}
    <div class="row wrap" style="gap:8px;margin-top:12px">${next ? `<button type="button" class="chip line" data-av="next">${icon('calendar', 'sm')} Primer hueco: ${esc(fmtDateLong(next.date))}, ${fmtTime(next.start)}</button>` : `<span class="small muted">No tiene huecos de ${durLabel(A.dur)} en los próximos tres meses.</span>`}</div>
    ${calHtml(r)}
    ${A.date ? `<div class="av-hours-box">${hoursHtml()}</div>` : '<p class="small muted" style="margin-top:8px">Elige un día para ver sus horas libres.</p>'}
    ${summaryHtml()}`;
}

async function goMonth(month) {
  A.month = month;
  paint();
  try { await load(month); } catch (e) { toast(e.message); }
  paint();
}
async function setDur(d) {
  A.dur = d; A.start = null; A.quote = null; A.repeat = null; A.plan = null;
  await goMonth(A.month);
  if (A.date && !(dayInfo(A.date)?.starts || []).length) { /* el día sigue elegido para explicar por qué no hay horas */ }
}

export async function mountAvailability(app) {
  box = app.querySelector('#avBox');
  if (!box) return;
  if (!A.month) {
    const r0 = await load(ym(localParts(nowMs()).date)).catch(() => null);
    A.month = ym(r0?.nextFree?.date || localParts(nowMs()).date);
  }
  await goMonth(A.month);
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-av]');
    if (!b || b.disabled) return;
    const k = b.dataset.av, v = b.dataset.v;
    if (k === 'other') { const d = draftSearch(); store.set('ch.search', { ...d, freq: 'once', once: { date: b.dataset.d, start: A.start, dur: A.dur } }); return; }
    e.preventDefault();
    if (k === 'month') return goMonth(shiftMonth(A.month, Number(v)));
    if (k === 'today') return goMonth(ym(localParts(nowMs()).date));
    if (k === 'next') { const n = A.cache[`${A.dur}|${A.month}`]?.nextFree; if (!n) return; A.date = n.date; A.start = n.start; A.repeat = null; await goMonth(ym(n.date)); await refreshQuote(); return paint(); }
    if (k === 'dur') { A.other = false; return setDur(Number(v)); }
    if (k === 'durOther') { A.other = true; return paint(); }
    if (k === 'step') return setDur(Math.min(600, Math.max(A.minDur, A.dur + Number(v))));
    if (k === 'day') {
      if (b.getAttribute('aria-disabled') === 'true') { const st = dayInfo(v)?.state; if (st === 'full' || st === 'short') { A.date = v; A.start = null; A.repeat = null; } else return; }
      else { A.date = v; A.start = null; A.repeat = null; A.plan = null; }
      paint();
      return box.querySelector('.av-hours-box')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
    if (k === 'start') { A.start = Number(v); A.repeat = null; A.plan = null; paint(); await refreshQuote(); paint(); return box.querySelector('.av-sum')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }); }
    if (k === 'book') return startBooking({ type: 'once', date: A.date, start: A.start, dur: A.dur });
    if (k === 'repeatOpen') { A.repeat = { mode: 'w1', days: new Set([weekday(A.date)]), interval: 1, weeks: 8, fix: {}, skip: new Set() }; return checkPlan(); }
    if (k === 'repMode') { A.repeat.mode = v; A.repeat.fix = {}; A.repeat.skip = new Set(); if (v === 'w1' || v === 'w2') A.repeat.days = new Set([weekday(A.date)]); return checkPlan(); }
    if (k === 'repDay') { const n = Number(v); if (A.repeat.days.has(n)) A.repeat.days.delete(n); else A.repeat.days.add(n); A.repeat.fix = {}; A.repeat.skip = new Set(); return checkPlan(); }
    if (k === 'repInt') { A.repeat.interval = Number(v); A.repeat.fix = {}; A.repeat.skip = new Set(); return checkPlan(); }
    if (k === 'repWeeks') { A.repeat.weeks = Number(v); A.repeat.fix = {}; A.repeat.skip = new Set(); return checkPlan(); }
    if (k === 'fixHour') { A.repeat.fix[b.dataset.d] = Number(v); return paint(); }
    if (k === 'skip') { A.repeat.skip.add(b.dataset.d); return paint(); }
    if (k === 'bookSeries') return startBooking(seriesSpec());
  });
}

// Lleva lo elegido al flujo de reserva existente (vivienda, pago y resumen) sin pasar por el buscador.
function startBooking(spec) {
  if (!expandSpec(spec).length) return toast('Elige al menos una fecha');
  const d = draftSearch();
  store.sset('ch.booking', { profileId: A.pid, spec, tasks: A.tasks, priorities: d.priorities || [], details: { ...(d.details || {}) }, zoneId: A.zone, key: Math.random().toString(36).slice(2) + Date.now().toString(36), from: 'calendario' });
  navigate('/reservar/hogar');
}
