// «Disponibilidad» en el perfil: su semana hora a hora (libre / ocupado) o el mes, y, al elegir un día,
// dos desplegables (llegada y salida) con las horas que de verdad se pueden reservar. Desde el perfil se pide una primera visita
// para conocerse; las visitas habituales y la forma de pago se organizan después, en la relación.
// Datos: /api/profiles/:id/week (franjas de cada día), /availability (estado del mes) y /day (horas de un día),
// ambos con el mismo motor que resultados, solicitudes y agenda. Importes: /api/quote.
import { api, esc, icon, money, navigate, store, toast, S, nowMs } from '../core.js';
import { fmtTime, durLabel, weekday, localParts, monthName, fmtDateLong, cap, DAY_INITIALS, addDays, mondayOf, dayNameByIdx } from '../shared/time.js';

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
    Object.assign(A, { pid: p.id, want, name: p.firstName, minDur: p.minDurationMin || 60, prefer: Math.max(want || 180, p.minDurationMin || 60), month: null, view: 'week', week: null, weeks: {}, date: null, day: null, start: null, end: null, cache: {}, quote: null, known: null, tasks: d.tasks?.length ? d.tasks : ['habitual'], zone: d.zoneId || null });
  }
  return `<section class="section av" id="cuando" tabindex="-1" aria-labelledby="h-when"><h2 id="h-when">Disponibilidad</h2><p class="muted" style="margin-top:2px">¿Cuándo puede venir ${esc(p.firstName)}?</p><div id="avBox" aria-live="polite"><p class="small muted" style="margin-top:12px">Cargando su calendario…</p></div></section>`;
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

async function loadWeek(mon) {
  if (A.weeks[mon]) return A.weeks[mon];
  const r = await api(`/profiles/${A.pid}/week?from=${mon}${A.zone ? `&zone=${A.zone}` : ''}`);
  A.weeks[mon] = r;
  return r;
}
const ivText = (list) => list.map((x) => `${fmtTime(x.start)}–${fmtTime(x.end)}`).join(' · ');
const ivHtml = (list) => list.map((x) => `<span class="nw">${fmtTime(x.start)}–${fmtTime(x.end)}</span>`).join(' · ');
// Cada día es una barra con su horario publicado: rosa lo libre para reservar, gris rayado lo ocupado
// y gris claro lo que queda dentro de su horario pero no llega al mínimo (o es demasiado pronto).
function weekHtml(r) {
  const all = r.days.flatMap((d) => d.windows);
  const lo = all.length ? Math.floor(Math.min(...all.map((w) => w.start)) / 60) * 60 : 8 * 60;
  const hi = all.length ? Math.ceil(Math.max(...all.map((w) => w.end)) / 60) * 60 : 20 * 60;
  const pct = (m) => `${((m - lo) / (hi - lo)) * 100}%`;
  const seg = (x, cls) => `<span class="${cls}" style="left:${pct(x.start)};width:${pct(lo + x.end - x.start)}"></span>`;
  const ticks = []; for (let h = lo; h <= hi; h += (hi - lo > 8 * 60 ? 120 : 60)) ticks.push(h);
  const t = r.today;
  const rows = r.days.map((d) => {
    const wd = weekday(d.date);
    const label = `<span class="wk-d"><b>${dayNameByIdx(wd).slice(0, 3)}</b> ${Number(d.date.slice(8))}</span>`;
    const on = A.date === d.date;
    if (!d.windows.length) return `<li class="wk-row off">${label}<span class="wk-txt muted">No trabaja</span></li>`;
    if (d.past) return `<li class="wk-row off">${label}<span class="wk-txt muted">Ya ha pasado</span></li>`;
    const bar = `<span class="wk-bar" aria-hidden="true">${d.windows.map((w) => seg(w, 'wk-gap')).join('')}${d.busy.map((x) => seg(x, 'wk-busy')).join('')}${d.free.map((x) => seg(x, 'wk-free')).join('')}</span>`;
    const none = d.date === t ? 'Hoy ya no da tiempo a reservar' : d.busy.length ? 'Completo' : `No le queda un hueco de ${durLabel(A.minDur)}`;
    const txt = d.free.length ? `<span class="wk-txt"><b>Libre</b> ${ivHtml(d.free)}</span>` : `<span class="wk-txt muted">${none}</span>`;
    const busy = d.busy.length ? `<span class="wk-txt muted">Ocupado ${ivHtml(d.busy)}</span>` : '';
    const aria = `${cap(fmtDateLong(d.date))}${d.date === t ? ', hoy' : ''}. Trabaja ${ivText(d.windows)}. ${d.free.length ? `Libre ${ivText(d.free)}` : 'Sin horas libres'}${d.busy.length ? `. Ocupado ${ivText(d.busy)}` : ''}`;
    return `<li><button type="button" class="wk-row ${on ? 'on' : ''}" data-av="wday" data-v="${d.date}" ${d.free.length ? '' : 'aria-disabled="true"'} aria-pressed="${on}" aria-label="${esc(aria)}">${label}<span class="wk-main">${bar}${txt}${busy}</span></button></li>`;
  }).join('');
  const mon0 = mondayOf(t);
  return `<div class="wk">
    <div class="avcal-h"><button type="button" class="icon-btn" data-av="week" data-v="-1" ${A.week > mon0 ? '' : 'disabled'} aria-label="Semana anterior">${icon('back')}</button><b>${esc(weekTitle(A.week))}</b><button type="button" class="icon-btn" data-av="week" data-v="1" ${A.week < addDays(mon0, 77) ? '' : 'disabled'} aria-label="Semana siguiente" style="transform:scaleX(-1)">${icon('back')}</button></div>
    <div class="wk-axis" aria-hidden="true">${ticks.map((h) => `<span style="left:${pct(h)}">${h / 60}</span>`).join('')}</div>
    <ul class="avw-list">${rows}</ul>
    <p class="wk-leg xs muted"><span><i class="wk-free"></i> Libre</span><span><i class="wk-busy"></i> Ocupado</span><span><i class="wk-gap"></i> No reservable</span></p><p class="xs muted" style="padding:2px 4px 0">«Ocupado» son visitas y otras casas en las que ya trabaja; no se dice dónde ni con quién.</p>
  </div>`;
}
function weekTitle(mon) {
  const sun = addDays(mon, 6);
  const [, m1, d1] = mon.split('-').map(Number), [, m2, d2] = sun.split('-').map(Number);
  const sh = (m) => monthName(m).slice(0, 3);
  return m1 === m2 ? `${d1}–${d2} de ${monthName(m1)}` : `${d1} ${sh(m1)} – ${d2} ${sh(m2)}`;
}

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
    <div class="avcal-f"><span class="xs muted"><i class="lg-part" aria-hidden="true"></i> Algunas horas libres · <s>12</s> Completo</span>${A.month !== ym(t) ? '<button type="button" class="link-btn xs" data-av="today">Volver a hoy</button>' : ''}</div>
  </div>`;
}

// Horas de salida posibles para la llegada elegida: desde el mínimo hasta lo que tenga libre seguido.
const endsFor = (s) => { const out = []; for (let e = s.start + A.minDur; e <= s.maxEnd; e += 30) out.push(e); return out; };

function hoursHtml() {
  if (!A.date) return '<p class="small muted" style="margin-top:8px">Elige un día para ver a qué horas puede.</p>';
  const head = `<p class="av-day">${esc(cap(fmtDateLong(A.date)).toUpperCase())}</p>`;
  if (stateOf(A.date) === 'full') return `<div class="av-hours-box">${head}<p class="small">Ese día ya tiene todo ocupado. Prueba con otro día.</p></div>`;
  if (!A.day) return `<div class="av-hours-box">${head}<p class="small muted">Buscando sus horas…</p></div>`;
  if (!A.day.starts.length) return `<div class="av-hours-box">${head}<p class="small">Ese día no le queda ningún hueco de ${durLabel(A.minDur)} o más.</p></div>`;
  const s = A.day.starts.find((x) => x.start === A.start) || A.day.starts[0];
  return `<div class="av-hours-box">${head}
    <div class="row" style="gap:10px;margin-top:6px">
      <label class="field grow" style="margin-top:0"><span class="lbl">Llegada</span><select class="input big" id="avStart">${A.day.starts.map((x) => `<option value="${x.start}" ${x.start === s.start ? 'selected' : ''}>${fmtTime(x.start)}</option>`).join('')}</select></label>
      <label class="field grow" style="margin-top:0"><span class="lbl">Salida</span><select class="input big" id="avEnd">${endsFor(s).map((e) => `<option value="${e}" ${e === A.end ? 'selected' : ''}>${fmtTime(e)}</option>`).join('')}</select></label>
    </div>
    ${A.minDur > 60 ? `<p class="xs muted" style="margin-top:4px">${esc(A.name)} trabaja un mínimo de ${durLabel(A.minDur)} por visita.</p>` : ''}</div>`;
}

function summaryHtml() {
  if (A.start == null || A.end == null) return '';
  const first = A.quote?.perVisit;
  const hours = (A.end - A.start) / 60;
  const h = `${String(hours).replace('.', ',')} ${hours === 1 ? 'hora' : 'horas'}`;
  return `<div class="av-sum"><p class="bold">${esc(A.name)} puede venir de ${fmtTime(A.start)} a ${fmtTime(A.end)}.</p>
    ${first ? `<p class="small">${h} × ${money(Math.round(first.service / hours))} · gastos de gestión ${money(first.fee + (first.feeTax || 0))}</p><p>Total: <b class="num">${money(first.total)}</b></p>` : '<p class="small muted">Calculando el precio…</p>'}
    ${A.known ? `<p class="small" style="margin-top:10px">${icon('swap', 'sm')} ¿Queréis que venga siempre? <a href="${A.known.href}">Organizad las visitas habituales en «Con ${esc(A.name)}»</a></p>`
      : `<p class="xs muted" style="margin-top:10px">Primero, una visita para conoceros. Si os gusta, desde Chachat organizáis las siguientes: los días, las horas y si pagáis por visita, cada semana o cada mes.</p>`}</div>`;
}

async function refreshQuote() {
  A.quote = null;
  if (A.start == null || A.end == null) return;
  try { A.quote = await api('/quote', { method: 'POST', body: { profileId: A.pid, spec: { type: 'once', date: A.date, start: A.start, dur: A.end - A.start }, tasks: A.tasks } }); }
  catch (e) { toast(e.message); }
  syncBar();
}
// La barra inferior del perfil dice lo mismo que el calendario cuando ya hay hora.
function syncBar() {
  const bar = document.querySelector('.action-bar');
  const first = A.quote?.perVisit;
  if (!bar || !first) return;
  const t = bar.querySelector('.sum .t'); if (t) t.textContent = `${money(first.total)} esta visita`;
  const sub = bar.querySelector('.sum .small'); if (sub) sub.textContent = `${cap(fmtDateLong(A.date))}, ${fmtTime(A.start)}–${fmtTime(A.end)}`;
  // Con una hora elegida, lo principal es reservar y escribir pasa a segundo plano. Solo se hace una vez:
  // el botón de reservar lleva data-avbook y en llamadas siguientes solo se actualiza su texto.
  const label = A.known ? 'Solicitar esta visita' : 'Reservar la primera visita';
  const have = bar.querySelector('[data-avbook]');
  if (have) { have.textContent = label; return; }
  const btns = bar.querySelector('.btns');
  if (!btns) return;
  const nb = document.createElement('button'); nb.type = 'button'; nb.className = 'btn primary xl'; nb.dataset.avbook = '1'; nb.textContent = label; nb.onclick = book;
  const old = btns.querySelector('.btn.secondary'); // «Ver disponibilidad» o «Solicitar visita» del buscador
  if (old) old.remove();
  const chat = btns.querySelector('a.btn.primary');
  if (chat) chat.className = chat.className.replace('primary', 'secondary');
  btns.prepend(nb);
}

let box = null;
function paint() {
  if (!box || !box.isConnected) return;
  const r = A.cache[A.month];
  const wk = A.weeks[A.week];
  if (!r || (A.view === 'week' && !wk)) { box.innerHTML = '<p class="small muted" style="margin-top:12px">Cargando su calendario…</p>'; return; }
  const next = r.nextFree;
  const seg = `<div class="seg2 wk-seg" role="group" aria-label="Ver su disponibilidad por">${[['week', 'Por semanas'], ['month', 'Por meses']].map(([k, l]) => `<button type="button" class="${A.view === k ? 'on' : ''}" aria-pressed="${A.view === k}" data-av="view" data-v="${k}">${l}</button>`).join('')}</div>`;
  box.innerHTML = `${next ? `<button type="button" class="chip line" data-av="next" style="margin-top:10px">${icon('calendar', 'sm')} Primer hueco: ${esc(fmtDateLong(next.date))}, ${fmtTime(next.start)}</button>` : '<p class="small muted" style="margin-top:10px">No tiene huecos libres en los próximos tres meses.</p>'}
    ${seg}${A.view === 'week' ? weekHtml(wk) : calHtml(r)}${hoursHtml()}${summaryHtml()}`;
}

async function goWeek(mon) { A.week = mon; paint(); try { await loadWeek(mon); } catch (e) { toast(e.message); } paint(); }
async function goMonth(month) { A.month = month; paint(); try { await load(month); } catch (e) { toast(e.message); } paint(); }
async function pickDay(date, startWanted) {
  A.date = date; A.day = null; A.start = null; A.end = null; A.quote = null;
  paint();
  try { A.day = await api(`/profiles/${A.pid}/day?date=${date}${A.zone ? `&zone=${A.zone}` : ''}`); } catch (e) { toast(e.message); return; }
  const s = A.day.starts.find((x) => x.start === startWanted) || A.day.starts[0];
  if (s) { A.start = s.start; A.end = Math.min(s.start + A.prefer, s.maxEnd); }
  paint();
  box.querySelector('.av-hours-box')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  await refreshQuote(); paint();
}

export async function mountAvailability(app) {
  box = app.querySelector('#avBox');
  if (!box) return;
  if (S.me && A.known == null) api(`/relations/with/${A.pid}`).then((r) => { A.known = r.relation ? { href: `/relacion/${r.relation.id}` } : false; paint(); }).catch(() => { A.known = false; });
  if (!A.month) { const r0 = await load(ym(today())).catch(() => null); A.month = ym(r0?.nextFree?.date || today()); }
  if (!A.week) A.week = mondayOf(A.cache[A.month]?.nextFree?.date || today());
  await Promise.all([load(A.month).catch(() => null), loadWeek(A.week).catch(() => null)]);
  paint();
  box.addEventListener('change', async (e) => {
    if (e.target.id === 'avStart') {
      A.start = Number(e.target.value);
      const s = A.day.starts.find((x) => x.start === A.start);
      const dur = Math.max((A.end ?? 0) - (A.start ?? 0), A.prefer);
      A.end = Math.min(Math.max(A.start + Math.min(dur, A.prefer), A.start + A.minDur), s.maxEnd);
    } else if (e.target.id === 'avEnd') A.end = Number(e.target.value);
    else return;
    paint(); box.querySelector(`#${e.target.id}`)?.focus();
    await refreshQuote(); paint();
  });
  box.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-av]');
    if (!b || b.disabled) return;
    const k = b.dataset.av, v = b.dataset.v;
    e.preventDefault();
    if (k === 'month') return goMonth(shiftMonth(A.month, Number(v)));
    if (k === 'today') return goMonth(ym(today()));
    if (k === 'view') { A.view = v; if (v === 'week') { if (A.date) A.week = mondayOf(A.date); return goWeek(A.week); } if (A.date) A.month = ym(A.date); return goMonth(A.month); }
    if (k === 'week') return goWeek(addDays(A.week, 7 * Number(v)));
    if (k === 'wday') { if (b.getAttribute('aria-disabled') === 'true') return; return pickDay(v); }
    if (k === 'next') { const n = A.cache[A.month]?.nextFree; if (!n) return; if (A.view === 'week') { if (mondayOf(n.date) !== A.week) await goWeek(mondayOf(n.date)); } else if (ym(n.date) !== A.month) await goMonth(ym(n.date)); return pickDay(n.date, n.start); }
    if (k === 'day') {
      if (b.getAttribute('aria-disabled') === 'true') { if (stateOf(v) === 'full') { A.date = v; A.day = null; A.start = null; A.end = null; paint(); } return; }
      return pickDay(v);
    }
    if (k === 'book') return book();
  });
}

// Lleva la visita elegida al flujo de reserva (vivienda, pago y resumen) sin pasar por el buscador.
function book() {
  if (A.start == null || A.end == null) return toast('Elige la hora de llegada y de salida');
  const d = draftSearch();
  store.sset('ch.booking', { profileId: A.pid, spec: { type: 'once', date: A.date, start: A.start, dur: A.end - A.start }, tasks: A.tasks, priorities: d.priorities || [], details: { ...(d.details || {}) }, zoneId: A.zone, key: Math.random().toString(36).slice(2) + Date.now().toString(36), from: 'calendario' });
  navigate('/reservar/hogar');
}
