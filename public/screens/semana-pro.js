// La semana de quien trabaja: una cuadrícula que se entiende de un vistazo, los huecos libres que se tocan
// y «Organizar mi semana», casa por casa. Nada se envía a una familia sin que ella pulse «Enviar».
import { route, act, api, navigate, rerender, S, store, esc, icon, money, toast, panel, nowMs, loc } from '../core.js';
import { fmtTime, fmtDayNum, fmtDateLong, durShort, addDays, weekday, mondayOf, localParts, cap, DAY_INITIALS, dayNameByIdx } from '../shared/time.js';
import { fullAddress, mapsHref } from './casa.js';
import { openWeek, openMove, weekTitle, dayTime } from './semana.js';
import { shareHours } from './chat.js';
import { steppers, move, span, rangeText, chip } from './horas.js';

const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const go = (el, fn) => el.addEventListener('click', (e) => { const b = e.target.closest('[data-g]'); if (b && !b.disabled) fn(b.dataset.g, b); });

// ───────── La semana en una cuadrícula ─────────
// Libre de verdad: sin contar lo que está esperando respuesta.
export const freeOf = (d) => d.pending.reduce((l, x) => l.flatMap((f) => [{ start: f.start, end: Math.min(f.end, x.start) }, { start: Math.max(f.start, x.start + x.dur), end: f.end }].filter((y) => y.end - y.start >= 60)), d.free || []);
const PX = 0.62; // 1 hora ≈ 37 px
let DAYS = [];
export function weekGrid(days, today) {
  DAYS = days;
  const show = days.filter((d) => weekday(d.date) <= 5 || d.windows.length || d.items.length || d.pending.length);
  const all = show.flatMap((d) => [...d.windows, ...d.items.map((i) => [i.start, i.end]), ...d.pending.map((x) => [x.start, x.start + x.dur])]);
  const lo = Math.floor(Math.min(9 * 60, ...all.map((x) => x[0])) / 60) * 60, hi = Math.ceil(Math.max(15 * 60, ...all.map((x) => x[1])) / 60) * 60;
  const y = (m) => Math.round((m - lo) * PX), box = (a, b) => `top:${y(a)}px;height:${Math.max(22, y(b) - y(a) - 2)}px`;
  // Una visita de media hora se dibuja a su tamaño, pero se puede tocar en 32 px.
  const tap = (a, b) => { const h = Math.max(20, y(b) - y(a) - 2), x = Math.max(0, 32 - h) / 2; return x ? `top:${y(a) - x}px;height:32px;--x:${x}px` : box(a, b); };
  const marks = []; for (let m = lo; m <= hi; m += 120) marks.push(m);
  const now = localParts(nowMs());
  const col = (d) => {
    const work = d.windows.map(([a, b]) => `<i class="wg-on" style="${box(a, b)}"></i>`).join('');
    const free = freeOf(d).map((f) => `<button type="button" class="wg-free" style="${box(f.start, f.end)}" data-act="gapOpen" data-date="${d.date}" data-a="${f.start}" data-b="${f.end}" aria-label="${esc(`${cap(fmtDayNum(d.date))}, libre de ${rangeText(f)}`)}">${icon('plus', 'sm')}</button>`).join('');
    const its = d.items.map((it, i) => {
      const own = it.kind === 'bloqueo' || it.kind === 'personal', name = own ? '' : it.kind === 'chachat' ? it.name : it.name.replace(/^Casa de /, '');
      return `<button type="button" class="wg-v ${it.kind === 'chachat' ? '' : own ? 'own' : 'ext'} ${it.state === 'hecha' ? 'done' : ''} ${y(it.end) - y(it.start) < 34 ? 'mini' : ''}" style="${tap(it.start, it.end)}" data-act="itemOpen" data-date="${d.date}" data-i="${i}" aria-label="${esc(`${cap(fmtDayNum(d.date))}, ${span({ start: it.start, dur: it.dur })}, ${own ? it.name : `casa de ${name}`}`)}">${own ? icon('lock', 'sm') : `<b>${esc(name)}</b><span>${fmtTime(it.start)}</span>`}</button>`;
    }).join('');
    const wait = d.pending.map((x) => `<a class="wg-v wait" style="${box(x.start, x.start + x.dur)}" href="${x.conversationId ? `/mensajes/${x.conversationId}` : `/profesional/solicitudes/${x.requestId}`}" aria-label="${esc(`${cap(fmtDayNum(d.date))}, ${span(x)}, ${x.clientName}, ${x.pendingWith === 'pro' ? 'te toca responder' : 'esperando respuesta'}`)}"><b>${esc(x.clientName)}</b><span>${x.pendingWith === 'pro' ? 'Responde' : 'Espera'}</span></a>`).join('');
    return `<div class="wg-c" style="height:${y(hi)}px">${work}${free}${its}${wait}${d.date === now.date && now.min > lo && now.min < hi ? `<i class="wg-now" style="top:${y(now.min)}px"></i>` : ''}</div>`;
  };
  return `<div class="wg" style="--n:${show.length}"><span></span>${show.map((d) => `<a class="wg-d ${d.date === today ? 'today' : ''}" href="?vista=dia&dia=${d.date}" aria-label="${esc(`${cap(fmtDateLong(d.date))}: ${d.totals.visits ? plural(d.totals.visits, 'visita', 'visitas') : 'sin visitas'}`)}"><span>${DAY_INITIALS[weekday(d.date) - 1]}</span><b>${Number(d.date.slice(8))}</b></a>`).join('')}
    <div class="wg-h" style="height:${y(hi)}px" aria-hidden="true">${marks.map((m) => `<span style="top:${y(m)}px">${m / 60}</span>`).join('')}</div>${show.map(col).join('')}</div>`;
}
export const setDays = (days) => { DAYS = days; };

// ───────── Una visita, con todo a mano ─────────
act('itemOpen', (el) => { const it = DAYS.find((d) => d.date === el.dataset.date)?.items[Number(el.dataset.i)]; if (it) openItem(it, el.dataset.date); });
export function openItem(it, date) {
  const chachat = it.kind === 'chachat', own = it.kind === 'bloqueo' || it.kind === 'personal', L = [];
  const add = (when, ic, label, run, href) => { if (when) L.push({ ic, label, run, href }); };
  const mine = `/profesional/casas/${it.id}?fecha=${date}`;
  add(it.conversationId, 'chat', 'Mensaje', () => navigate(`/mensajes/${it.conversationId}`));
  add(!own, 'map', 'Cómo llegar', null, mapsHref(it));
  add(chachat && it.state === 'pendiente' && it.status === 'confirmada', 'edit', 'Cambiar', () => openMove({ requestId: it.requestId, visitId: it.id }));
  add(chachat, 'agenda', 'Notas y casa', () => navigate(`/relacion/${it.relationId}`));
  add(!chachat && it.kind !== 'bloqueo', 'edit', 'Ver o cambiar', () => navigate(mine));
  add(it.kind === 'bloqueo', 'close', 'Quitar', async () => { await api(`/pro/blocks/${it.id}`, { method: 'DELETE' }); toast('Hueco libre otra vez'); rerender(); });
  const p = panel(`<h2>${esc(chachat ? `Casa de ${it.name}` : it.name)}</h2><p class="bold">${esc(cap(fmtDayNum(date)))}, ${span(it)}</p>
    ${own ? '' : `<p class="small muted">${esc([it.address ? fullAddress(it) : it.zone, chachat ? money(it.proCents) : it.priceCents != null ? `${money(it.priceCents)} fuera de Chachat` : 'Fuera de Chachat'].filter(Boolean).join(' · '))}</p>`}
    ${it.todo?.length ? `<p class="small" style="margin-top:6px">${icon('list', 'sm')} ${esc(it.todo.slice(0, 5).join(', '))}${it.todo.length > 5 ? ` y ${it.todo.length - 5} más` : ''}</p>` : ''}
    <div class="plus-g ${L.length === 4 ? 'four' : ''}" style="margin-top:14px">${L.map((x, i) => (x.href ? `<a class="plus-i" href="${x.href}" target="_blank" rel="noopener" data-native="1"><span>${icon(x.ic)}</span>${x.label}</a>` : `<button type="button" class="plus-i" data-g="${i}"><span>${icon(x.ic)}</span>${x.label}</button>`)).join('')}</div>
    ${chachat ? `<a class="btn primary block" style="margin-top:14px" data-close href="/visitas/${it.id}">${it.state === 'sin_cerrar' ? 'Cerrar la visita' : it.state === 'pendiente' && it.status === 'confirmada' ? 'Ver visita' : 'Abrir visita'}</a>` : ''}`, { label: 'Visita' });
  go(p.el, (i) => { p.close(); L[Number(i)].run(); });
}

// ───────── Un hueco libre ─────────
act('gapOpen', (el) => openGap({ date: el.dataset.date, start: Number(el.dataset.a), end: Number(el.dataset.b) }));
export async function openGap(g) {
  let r; try { r = await api(`/pro/gap?date=${g.date}&start=${g.start}&end=${g.end}`); } catch (e) { return toast(e.message); }
  const when = `${cap(fmtDayNum(g.date))}, ${rangeText(g)}`;
  const st = { step: 'menu', fam: null, t: { start: g.start, dur: g.end - g.start }, note: '', busy: false };
  const li = (k, ic, t, sub) => `<button type="button" class="list-item wk-pick" data-g="${k}">${icon(ic)}<span class="grow">${t}${sub ? `<br><span class="small muted">${sub}</span>` : ''}</span>${icon('chev', 'sm')}</button>`;
  const back = `<button type="button" class="btn ghost block" data-g="menu">Volver</button>`;
  const html = () => {
    const head = `<h2>${esc(when)}</h2>`;
    if (st.step === 'fam') return `${head}<p class="small muted">¿A quién?</p>${r.families.map((f) => li(`f:${f.clientId}`, 'home', `Casa de ${esc(f.name)}`, f.thisWeek ? `${plural(f.thisWeek, 'visita', 'visitas')} esa semana` : 'Sin visitas esa semana')).join('')}${back}`;
    if (st.step === 'one') return `${head}<p style="margin-top:6px">Casa de ${esc(st.fam.name)}${st.fam.fit[0] && (st.fam.fit[0].start !== g.start || st.fam.fit[0].end !== g.end) ? `<br><span class="small muted">Contando el trayecto: ${st.fam.fit.map(rangeText).join(' · ')}</span>` : ''}</p><button type="button" class="btn primary block" style="margin-top:14px" data-g="offer" ${st.busy ? 'disabled' : ''}>Enviar el hueco a ${esc(st.fam.name)}</button><button type="button" class="btn secondary block" data-g="visit">Proponer una hora</button>${back}`;
    if (st.step === 'block') return `${head}${steppers([{ start: g.start, end: g.end }], st.t, 30, (k) => `data-g="s:${k}"`)}<label class="field"><span class="lbl">Motivo (solo lo ves tú)</span><input class="input" data-note maxlength="60" placeholder="Médico, recados…" value="${esc(st.note)}"/></label><button type="button" class="btn primary block" style="margin-top:14px" data-g="save" ${st.busy ? 'disabled' : ''}>Bloquear ${span(st.t)}</button>${back}`;
    return `${head}${r.families.length ? li('fam', 'chat', 'Ofrecer a una familia') : ''}${li('ext', 'home', 'Añadir una casa de fuera')}${li('block', 'lock', 'Tiempo para mí')}${li('hours', 'clock', 'Cambiar mi horario este día')}`;
  };
  const p = panel(html(), { label: 'Hueco libre' }), pn = p.el.querySelector('.panel');
  const paint = (f) => { pn.innerHTML = html(); pn.querySelector(f || '[data-g]')?.focus({ preventScroll: true }); };
  pn.addEventListener('input', (e) => { if (e.target.matches('[data-note]')) st.note = e.target.value; });
  const conv = async () => (await api(`/relations/${encodeURIComponent(st.fam.relationId)}/chat`, { method: 'POST' })).conversationId;
  go(pn, async (k) => {
    if (['menu', 'fam', 'block'].includes(k)) { st.step = k; return paint(); }
    if (k.startsWith('f:')) { st.fam = r.families.find((f) => f.clientId === k.slice(2)); st.step = 'one'; return paint(); }
    if (k.startsWith('s:')) { st.t = move([{ start: g.start, end: g.end }], st.t, 30, k.slice(2)); return paint(`[data-g="${k}"]`); }
    if (k === 'ext') { p.close(); return navigate(`/profesional/casas/nueva?tipo=casa&fecha=${g.date}&hora=${g.start}`); }
    if (k === 'hours') { p.close(); return openHours(g.date); }
    if (st.busy) return;
    try {
      if (k === 'save') { st.busy = true; await api('/pro/blocks', { method: 'POST', body: { date: g.date, start: st.t.start, end: st.t.start + st.t.dur, note: st.note } }); p.close(); toast('Bloqueado'); return rerender(); }
      if (k === 'offer') { st.busy = true; await api(`/conversations/${await conv()}/availability`, { method: 'POST', body: { gaps: st.fam.fit.map((f) => ({ date: g.date, ...f })) } }); p.close(); return toast(`Enviado a ${st.fam.name}`); }
      if (k === 'visit') { const id = await conv(); p.close(); return openWeek({ conv: id, from: g.date, preset: [{ date: g.date, start: st.fam.fit[0].start, dur: Math.min(st.fam.fit[0].end - st.fam.fit[0].start, 180) }] }); }
    } catch (e) { st.busy = false; toast(e.message); paint(); }
  });
}

// ───────── Cambiar el horario de un día (o el resto de esa semana), sin tocar el de siempre ─────────
const ALLDAY = [{ start: 6 * 60, end: 23 * 60 }];
act('dayHours', (el) => openHours(el.dataset.date));
export async function openHours(date) {
  const m = (await api('/pro/me')).profile, ex = (m.exceptions || []).find((e) => e.date === date), usual = m.weekly[weekday(date)] || [];
  const w = ex ? ex.windows : usual, st = { on: w.length > 0, list: (w.length ? w : [[9 * 60, 14 * 60]]).map(([a, b]) => ({ start: a, dur: b - a })), week: false, busy: false };
  const days = () => { if (!st.week) return [date]; const L = []; for (let d = date; d <= addDays(mondayOf(date), 6); d = addDays(d, 1)) if (d === date || (m.weekly[weekday(d)] || []).length) L.push(d); return L; };
  const html = () => `<h2>${esc(cap(fmtDateLong(date)))}</h2>
    <div class="hr-list">${chip('Trabajo', st.on, 'data-g="on"')}${chip('No trabajo', !st.on, 'data-g="off"')}</div>
    ${st.on ? st.list.map((t, i) => `${steppers(ALLDAY, t, 60, (k) => `data-g="s:${i}:${k}"`)}${st.list.length > 1 ? `<button type="button" class="link-btn" data-g="del:${i}">Quitar</button>` : ''}`).join('') : ''}
    ${st.on && st.list.length < 3 && st.list.at(-1).start + st.list.at(-1).dur <= 20 * 60 ? `<button type="button" class="link-btn" data-g="add">Añadir otro rato</button>` : ''}
    ${weekday(date) < 7 ? `<div class="hr-list" style="margin-top:14px">${chip('Solo este día', !st.week, 'data-g="one"')}${chip('El resto de la semana', st.week, 'data-g="week"')}</div>` : ''}
    <button type="button" class="btn primary block" style="margin-top:16px" data-g="save" ${st.busy ? 'disabled' : ''}>Guardar</button>${ex && !ex.absenceId ? `<button type="button" class="btn ghost block" data-g="usual">Volver a mi horario de siempre</button>` : ''}`;
  const p = panel(html(), { label: 'Horario del día' }), pn = p.el.querySelector('.panel');
  const paint = (f) => { pn.innerHTML = html(); pn.querySelector(f)?.focus({ preventScroll: true }); };
  go(pn, async (k) => {
    if (k === 'on' || k === 'off') { st.on = k === 'on'; return paint(`[data-g=${k}]`); }
    if (k === 'one' || k === 'week') { st.week = k === 'week'; return paint(`[data-g=${k}]`); }
    if (k === 'add') { const l = st.list.at(-1); st.list.push({ start: Math.min(l.start + l.dur + 60, 21 * 60), dur: 120 }); return paint('[data-g=save]'); }
    if (k.startsWith('del:')) { st.list.splice(Number(k.slice(4)), 1); return paint('[data-g=save]'); }
    if (k.startsWith('s:')) { const [, i, s] = k.split(':'); st.list[i] = move(ALLDAY, st.list[i], 60, s); return paint(`[data-g="${k}"]`); }
    if (st.busy) return;
    st.busy = true;
    try {
      const r = await api('/pro/day-hours', { method: 'POST', body: { dates: days(), usual: k === 'usual', windows: st.on ? [...st.list].sort((a, b) => a.start - b.start).map((t) => [t.start, t.start + t.dur]) : [] } });
      p.close(); toast(r.outside.length ? `Guardado. ${plural(r.outside.length, 'visita sigue confirmada', 'visitas siguen confirmadas')}: ${r.outside.map((v) => v.name).join(', ')}.` : 'Guardado'); rerender();
    } catch (e) { st.busy = false; toast(e.message); }
  });
}

// ───────── Organizar mi semana ─────────
route('/profesional/organizar', async ({ query }) => {
  if (!S.me) { store.sset('ch.after', loc().pathname); navigate('/acceso?motivo=Entra como profesional'); return { body: '' }; }
  const R = await api(`/pro/organize${/^\d{4}-\d{2}-\d{2}$/.test(query.semana || '') ? `?from=${query.semana}` : ''}`), T = R.totals;
  const mon = mondayOf(R.today), wk = (d) => `?semana=${d}`;
  const arrow = (to, label, flip, ok) => (ok ? `<a class="icon-btn" href="${wk(to)}" aria-label="${label}" ${flip ? 'style="transform:scaleX(-1)"' : ''}>${icon('back')}</a>` : '<span class="icon-btn" aria-hidden="true"></span>');
  const when = (l) => l.map((v) => `${cap(dayNameByIdx(weekday(v.date)).slice(0, 3))} ${span(v)}`).join(' · ');
  const btn = (act_, h, label, kind) => `<button type="button" class="btn ${kind} sm" data-act="${act_}" data-conv="${h.conversationId}" data-from="${R.from}" data-name="${esc(h.name)}">${label}</button>`;
  const row = (h) => {
    const t = h.target?.unit === 'semana' ? `${durShort(h.minutes)} de ${durShort(h.target.minutes)}` : h.target ? `${durShort(h.target.done)} de ${durShort(h.target.minutes)} este mes` : '';
    const W2 = h.waiting || [], say = { responder: `Te propone ${esc(when(W2.filter((w) => w.mine)))}`, esperando: `${h.visits.length ? `${esc(when(h.visits))}<br>` : ''}Esperando: ${esc(when(W2))}`, faltan: `${esc(when(h.visits))}`, confirmada: esc(when(h.visits)), pausa: 'En pausa', no: 'Sin visita', pendiente: h.usual ? `La última semana: ${plural(h.usual.count, 'visita', 'visitas')}, ${durShort(h.usual.minutes)}` : 'Sin visitas todavía' }[h.state];
    const acts = h.kind === 'externa' ? '' : h.state === 'responder' ? `<a class="btn primary sm" href="/mensajes/${h.conversationId}">Responder</a>` : ['pendiente', 'faltan'].includes(h.state) && h.conversationId ? `${btn('weekOpen', h, 'Proponer visitas', 'primary')}${btn('orgShare', h, 'Enviar mis huecos', 'secondary')}` : '';
    const href = h.kind === 'externa' ? `/profesional/casas/${h.id}` : `/mensajes/${h.conversationId}`;
    return `<li class="org-h"><a class="org-a" href="${href}"><span class="grow"><b>Casa de ${esc(h.name.replace(/^Casa de /, ''))}</b>${t ? ` <span class="small muted">${t}</span>` : ''}<br><span class="small">${say}</span></span>${icon('chev', 'sm')}</a>${acts ? `<div class="org-b">${acts}</div>` : ''}</li>`;
  };
  const sec = (title, l) => (l.length ? `<h2 class="h3 gap">${title}</h2><ul class="rel-list">${l.map(row).join('')}</ul>` : '');
  const S1 = (...k) => R.homes.filter((h) => k.includes(h.state));
  const byDay = new Map(); for (const g of R.gaps) byDay.set(g.date, [...(byDay.get(g.date) || []), g]);
  const body = `<div class="pad section"><div class="row between">${arrow(addDays(R.from, -7), 'Semana anterior', false, R.from > mon)}<b>${weekTitle(R.from)}</b>${arrow(addDays(R.from, 7), 'Semana siguiente', true, true)}</div>
    <p class="org-t"><b>${T.toOrganize ? `${plural(T.toOrganize, 'casa', 'casas')} por organizar` : 'Todo organizado'}</b><br><span class="muted">${T.confirmed ? `${plural(T.confirmed, 'visita', 'visitas')} · ${durShort(T.confirmedMin)}` : 'Aún sin visitas'}${T.waiting ? ` · ${durShort(T.waitingMin)} por confirmar` : ''}</span></p>
    ${sec('Por organizar', S1('responder', 'pendiente', 'faltan'))}${sec('Esperando respuesta', S1('esperando'))}${sec('Confirmadas', [...S1('confirmada', 'pausa'), ...R.outside])}${sec('Esta semana no', S1('no'))}
    ${byDay.size ? `<h2 class="h3 gap">Huecos libres</h2><ul class="mc-av">${[...byDay].map(([d, l]) => `<li><span class="mc-d">${cap(dayNameByIdx(weekday(d)).slice(0, 3))} ${Number(d.slice(8))}</span><span class="hr-list">${l.map((g) => `<button type="button" class="hr-chip" data-act="gapOpen" data-date="${d}" data-a="${g.start}" data-b="${g.end}">${rangeText(g)}</button>`).join('')}</span></li>`).join('')}</ul>` : ''}</div>`;
  return { title: 'Organizar mi semana', body, backTo: '/profesional/agenda' };
});
act('orgShare', (el) => shareHours(el.dataset.conv, el.dataset.name, el.dataset.from));
