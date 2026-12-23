// «Disponibilidad» en el perfil: un mes, como un calendario de reservas. Se toca un día, salen sus horas
// libres y se ajusta la llegada y la salida. Desde aquí se pide una visita; el resto se organiza en el chat.
// Datos: /api/profiles/:id/availability (estado del mes) y /day (franjas de un día), con el mismo motor que
// resultados, solicitudes y agenda. Importes: /api/quote. Nunca se dice qué ocupa lo que no está libre.
import { api, esc, icon, money, navigate, store, toast, S, nowMs } from '../core.js';
import { fmtTime, durLabel, weekday, localParts, monthName, fmtDateLong, fmtDayNum, cap, DAY_INITIALS } from '../shared/time.js';
import { bestRange, startIn, rangeChips, steppers, move } from './horas.js';

const STATE_TXT = { free: 'disponible', partial: 'algunas horas libres', full: 'completo', off: 'no trabaja', short: 'no tiene tantas horas seguidas', past: 'ya ha pasado' };
const A = { pid: null };

const ym = (date) => date.slice(0, 7);
const shiftMonth = (m, k) => { let [y, mm] = m.split('-').map(Number); mm += k; while (mm > 12) { mm -= 12; y++; } while (mm < 1) { mm += 12; y--; } return `${y}-${String(mm).padStart(2, '0')}`; };
const draftSearch = () => store.get('ch.search') || {};
const today = () => localParts(nowMs()).date;

export function availabilitySection(p) {
  const d = draftSearch();
  const want = d.freq === 'weekly' ? d.weekly?.dur : d.once?.dur;
  if (A.pid !== p.id || A.want !== want) {
    Object.assign(A, { pid: p.id, want, name: p.firstName, minDur: p.minDurationMin || 60, prefer: Math.max(want || 180, p.minDurationMin || 60), month: null, date: null, day: null, sel: null, cache: {}, quote: null, known: null, tasks: d.tasks?.length ? d.tasks : ['habitual'], zone: d.zoneId || null });
  }
  return `<section class="section av" id="cuando" tabindex="-1" aria-labelledby="h-when"><h2 id="h-when">Disponibilidad</h2><div id="avBox"><p class="small muted" style="margin-top:12px">Cargando su calendario…</p></div></section>`;
}

async function load(month) {
  if (A.cache[month]) return A.cache[month];
  const first = `${month}-01`;
  const from = first > today() ? first : today();
  const r = await api(`/profiles/${A.pid}/availability?dur=${A.minDur}&from=${from}&days=42${A.zone ? `&zone=${A.zone}` : ''}`);
  A.cache[month] = r;
  return r;
}
const stateOf = (date) => { for (const r of Object.values(A.cache)) if (r.state[date]) return r.state[date]; return null; };

function calHtml(r) {
  const [y, m] = A.month.split('-').map(Number);
  const lead = weekday(`${A.month}-01`) - 1;
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const t = r.today;
  let cells = '';
  for (let k = 0; k < lead; k++) cells += '<span aria-hidden="true"></span>';
  for (let dd = 1; dd <= dim; dd++) {
    const date = `${A.month}-${String(dd).padStart(2, '0')}`;
    const st = date < t ? 'past' : date > r.horizon ? 'off' : stateOf(date) || 'off';
    const can = st === 'free' || st === 'partial';
    const on = A.date === date;
    cells += `<button type="button" class="avd ${st} ${on ? 'on' : ''} ${date === t ? 'today' : ''}" data-av="day" data-v="${date}" ${can ? '' : 'aria-disabled="true"'} aria-pressed="${on}" aria-label="${esc(`${cap(fmtDateLong(date))}${date === t ? ', hoy' : ''}: ${STATE_TXT[st]}`)}"><span>${dd}</span>${st === 'partial' ? '<i aria-hidden="true"></i>' : ''}</button>`;
  }
  return `<div class="avcal">
    <div class="avcal-h"><button type="button" class="icon-btn" data-av="month" data-v="-1" ${A.month > ym(t) ? '' : 'disabled'} aria-label="Mes anterior">${icon('back')}</button><b>${cap(monthName(m))} ${y}</b><button type="button" class="icon-btn" data-av="month" data-v="1" ${`${shiftMonth(A.month, 1)}-01` <= r.horizon ? '' : 'disabled'} aria-label="Mes siguiente" style="transform:scaleX(-1)">${icon('back')}</button></div>
    <div class="avcal-g" role="group" aria-label="Días de ${monthName(m)}">${DAY_INITIALS.map((x) => `<span class="dw" aria-hidden="true">${x}</span>`).join('')}${cells}</div>
    ${A.month !== ym(t) ? '<div class="avcal-f"><button type="button" class="link-btn" data-av="today">Volver a hoy</button></div>' : ''}
  </div>`;
}

function dayHtml() {
  if (!A.date) return '';
  const head = `<p class="av-day">${esc(cap(fmtDateLong(A.date)))}</p>`;
  if (stateOf(A.date) === 'full') return `<div class="av-hours-box">${head}<p class="small muted">Completo. Prueba con otro día.</p></div>`;
  if (!A.day) return `<div class="av-hours-box">${head}<p class="small muted">Buscando sus horas…</p></div>`;
  if (!A.day.free.length) return `<div class="av-hours-box">${head}<p class="small muted">No le quedan ${durLabel(A.minDur)} seguidas.</p></div>`;
  const q = A.quote?.perVisit;
  return `<div class="av-hours-box">${head}
    ${rangeChips(A.day.free, A.sel, A.prefer, (f, i) => `data-av="range" data-v="${i}"`)}
    ${A.sel ? `${steppers(A.day.free, A.sel, A.minDur, (k) => `data-av="step" data-v="${k}"`)}
    <p class="av-line" aria-live="polite">De ${fmtTime(A.sel.start)} a ${fmtTime(A.sel.start + A.sel.dur)}.<br><b>${durLabel(A.sel.dur)}${q ? ` · ${money(q.service)}` : ''}</b>${q ? ` <span class="small muted">+ ${money(q.fee + (q.feeTax || 0))} de gestión</span>` : ''}</p>` : ''}</div>`;
}

async function refreshQuote() {
  const s = A.sel, date = A.date;
  if (!s) { A.quote = null; return; }
  try {
    const q = await api('/quote', { method: 'POST', body: { profileId: A.pid, spec: { type: 'once', date, start: s.start, dur: s.dur }, tasks: A.tasks } });
    if (A.sel !== s) return; // ya ha elegido otra hora: ese precio no vale
    A.quote = q;
  } catch (e) { toast(e.message); }
  syncBar();
}
// La barra inferior del perfil dice lo mismo que el calendario cuando ya hay hora.
function syncBar() {
  const bar = document.querySelector('.action-bar');
  const first = A.quote?.perVisit;
  if (!bar || !first || !A.sel) return;
  const t = bar.querySelector('.sum .t'); if (t) t.textContent = `${money(first.total)}`;
  const sub = bar.querySelector('.sum .small'); if (sub) sub.textContent = `${fmtDayNum(A.date)}, ${fmtTime(A.sel.start)}–${fmtTime(A.sel.start + A.sel.dur)}`;
  // Con una hora elegida, lo principal es pedir la visita y escribir pasa a segundo plano. Solo se hace una vez.
  if (bar.querySelector('[data-avbook]')) return;
  const btns = bar.querySelector('.btns');
  if (!btns) return;
  const nb = document.createElement('button'); nb.type = 'button'; nb.className = 'btn primary'; nb.dataset.avbook = '1'; nb.textContent = 'Solicitar visita'; nb.onclick = book;
  btns.querySelector('.btn.secondary')?.remove(); // «Ver disponibilidad» o «Solicitar visita» del buscador
  const chat = btns.querySelector('a.btn.primary');
  if (chat) chat.className = chat.className.replace('primary', 'secondary');
  btns.append(nb);
}

let box = null;
function paint(focus) {
  if (!box || !box.isConnected) return;
  const r = A.cache[A.month];
  if (!r) { box.innerHTML = '<p class="small muted" style="margin-top:12px">Cargando su calendario…</p>'; return; }
  const next = r.nextFree;
  const on = next && A.date === next.date;
  box.innerHTML = `${next ? (on ? '' : `<button type="button" class="av-next" data-av="next">Primer hueco: <b>${esc(fmtDayNum(next.date).toLowerCase())}, ${fmtTime(next.start)}</b></button>`) : '<p class="small muted" style="margin-top:10px">No tiene huecos libres en los próximos tres meses.</p>'}
    ${calHtml(r)}${dayHtml()}${A.known ? `<a class="av-next" href="${A.known.href}">Organizar una semana con ${esc(A.name)}</a>` : ''}`;
  if (focus) box.querySelector(focus)?.focus({ preventScroll: true });
}

async function goMonth(month) { A.month = month; paint(); try { await load(month); } catch (e) { toast(e.message); } paint(); }
async function pickDay(date, startWanted) {
  A.date = date; A.day = null; A.sel = null; A.quote = null;
  paint(`[data-av=day][data-v="${date}"]`);
  let day;
  try { day = await api(`/profiles/${A.pid}/day?date=${date}${A.zone ? `&zone=${A.zone}` : ''}`); } catch (e) { toast(e.message); return; }
  if (A.date !== date) return;
  A.day = day;
  const f = day.free.find((x) => x.start === startWanted) || bestRange(day.free, A.prefer);
  if (f) A.sel = startIn(f, A.prefer, A.minDur);
  paint(`[data-av=day][data-v="${date}"]`);
  box.querySelector('.av-hours-box')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  await refreshQuote(); paint(`[data-av=day][data-v="${date}"]`);
  box.querySelector('.av-hours-box')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

export async function mountAvailability(app) {
  box = app.querySelector('#avBox');
  if (!box) return;
  if (S.me && A.known == null) api(`/relations/with/${A.pid}`).then((r) => { A.known = r.relation && r.conversationId ? { href: `/mensajes/${r.conversationId}?semana=1` } : false; paint(); }).catch(() => { A.known = false; });
  if (!A.month) { const r0 = await load(ym(today())).catch(() => null); A.month = ym(r0?.nextFree?.date || today()); }
  await load(A.month).catch(() => null);
  paint();
  if (A.sel) syncBar();
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-av]');
    if (!b || b.disabled) return;
    const k = b.dataset.av, v = b.dataset.v;
    e.preventDefault();
    if (k === 'month') return goMonth(shiftMonth(A.month, Number(v)));
    if (k === 'today') return goMonth(ym(today()));
    if (k === 'next') { const n = A.cache[A.month]?.nextFree; if (!n) return; if (ym(n.date) !== A.month) await goMonth(ym(n.date)); return pickDay(n.date, n.start); }
    if (k === 'day') {
      if (b.getAttribute('aria-disabled') === 'true') { if (stateOf(v) === 'full') { A.date = v; A.day = null; A.sel = null; paint(); } return; }
      return pickDay(v);
    }
    if (k === 'range') { A.sel = startIn(A.day.free[Number(v)], A.prefer, A.minDur); }
    else if (k === 'step') { A.sel = move(A.day.free, A.sel, A.minDur, v); A.prefer = A.sel.dur; }
    else return;
    A.quote = null; paint(`[data-av="${k}"][data-v="${v}"]`);
    await refreshQuote(); paint(`[data-av="${k}"][data-v="${v}"]`);
  });
}

// Lleva la visita elegida al flujo de reserva (vivienda, pago y resumen) sin pasar por el buscador.
function book() {
  if (!A.sel) return toast('Elige un día y una hora');
  const d = draftSearch();
  store.sset('ch.booking', { profileId: A.pid, spec: { type: 'once', date: A.date, start: A.sel.start, dur: A.sel.dur }, tasks: A.tasks, priorities: d.priorities || [], details: { ...(d.details || {}) }, zoneId: A.zone, key: Math.random().toString(36).slice(2) + Date.now().toString(36), from: 'calendario' });
  navigate('/reservar/hogar');
}
