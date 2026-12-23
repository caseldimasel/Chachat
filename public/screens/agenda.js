// Modo profesional después de reservar: Hoy, Agenda (Día / Semana / Mes / Lista), Mis casas y
// «Añadir visita» (una casa en la que ya trabajas o tiempo personal).
// Los trayectos son estimaciones por zona: no hay seguimiento de ubicación.
import { homeFields, homeBody, fullAddress, mapsHref } from './casa.js';
import { route, act, api, navigate, rerender, S, store, esc, icon, money, toast, panel, nowMs, statusText, confirmDlg, loc, avatar } from '../core.js';
import { ZONES, zoneById, TASKS, taskById, tasksText } from '../shared/catalog.js';
import { fmtTime, fmtDayNum, durShort, addDays, weekday, localParts, fmtDateLong, fmtDateShort, cap, DAY_INITIALS, dayNameByIdx, mondayOf, monthName } from '../shared/time.js';
import { transportById, FREQ_LABEL, occursOn as occ } from '../shared/agenda.js';
import { weekGrid, setDays, freeOf } from './semana-pro.js';
import { weekTitle } from './semana.js';

const todayStr = () => localParts(nowMs()).date;
const needLogin = () => { if (S.me) return true; store.sset('ch.after', loc().pathname); navigate('/acceso?motivo=Entra como profesional'); return false; };
const header = (title, extra = '') => `<header class="appbar"><h1 style="margin-left:12px">${esc(title)}</h1>${extra}<a class="icon-btn" href="/avisos" aria-label="Avisos">${icon('bell')}${S.me?.unreadNotifs ? `<span class="dot">${S.me.unreadNotifs}</span>` : ''}</a></header>`;
const hours = (min) => (min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`).replace(/^0 h /, '');
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const mapsLinks = (it) => `<a class="btn ghost sm" href="${mapsHref(it)}" target="_blank" rel="noopener" data-native="1">${icon('map', 'sm')} Cómo llegar</a>`;
const transportLabel = (id) => transportById(id).label.toLowerCase();

// Estado de una visita con icono y texto (nunca solo color).
function stateChip(it) {
  if (it.kind === 'bloqueo' || it.kind === 'personal') return `<span class="chip xs">${icon('lock', 'sm')} Tiempo personal</span>`;
  if (it.state === 'hecha') return `<span class="chip ok xs">${icon('check', 'sm')} Hecha</span>`;
  if (it.state === 'ahora') return `<span class="chip warn xs">${icon('clock', 'sm')} Ahora</span>`;
  if (it.state === 'en_curso') return `<span class="chip warn xs">${icon('play', 'sm')} En curso</span>`;
  if (it.kind === 'externa') return `<span class="chip xs">${icon('home', 'sm')} Fuera de Chachat</span>`;
  return `<span class="chip xs">${icon('checkCircle', 'sm')} ${esc(statusText.visit[it.status] || 'Confirmada')}</span>`;
}
function travelLine(it, transport) {
  const b = it.before;
  if (!b || !transport) return '';
  if (b.travelMin == null) return `<div class="tl-gap">${icon('clock', 'sm')} ${b.freeMin > 0 ? `${hours(b.freeMin)} entre visitas` : 'Sin tiempo entre visitas'}</div>`;
  const travel = b.sameZone ? `Misma zona · unos ${b.travelMin} min` : `Unos ${b.travelMin} min en ${transportLabel(transport)}`;
  if (b.tight) return `<div class="tl-gap warn" role="note">${icon('alert', 'sm')} ${esc(travel)}. <b>Poco margen:</b> mejor ${b.neededMin} min.</div>`;
  return `<div class="tl-gap">${icon(transport === 'pie' ? 'walk' : transport === 'coche' ? 'car' : 'walk', 'sm')} ${esc(travel)}${b.freeMin >= 15 ? ` · te quedan ${hours(b.freeMin)} libres` : ''}</div>`;
}
function itemCard(it, { transport, date }) {
  const time = `${fmtTime(it.start)}–${fmtTime(it.end)}`;
  if (it.kind === 'bloqueo' || it.kind === 'personal') {
    return `<div class="tl-item personal"><div class="row between"><b>${time}</b>${stateChip(it)}</div><p class="small">${esc(it.name)}</p>${it.kind === 'personal' ? `<a class="small" href="/profesional/casas/${it.id}">Ver o cambiar</a>` : `<button type="button" class="link-btn small" data-act="unblockSlot" data-id="${it.id}">Quitar bloqueo</button>`}</div>`;
  }
  const money_ = it.kind === 'chachat' ? `<span class="num">${money(it.proCents)}</span>` : it.priceCents != null ? `<span class="num">${money(it.priceCents)}</span> <span class="xs muted">fuera de Chachat · ${it.payment === 'pagado' ? 'pagado' : 'pago pendiente'}</span>` : '';
  const view = it.kind === 'chachat' ? `/visitas/${it.id}` : `/profesional/casas/${it.id}?fecha=${date}`;
  return `<div class="tl-item ${it.isNext ? 'next' : ''} ${it.state === 'hecha' ? 'done' : ''}">
    ${it.isNext ? `<p class="xs bold tl-flag">${icon('target', 'sm')} Siguiente visita</p>` : ''}
    <div class="row between"><b class="num">${time}</b>${stateChip(it)}</div>
    <p class="bold" style="margin-top:2px">${esc(it.kind === 'chachat' ? `Casa de ${it.name}` : it.name)}</p>
    <p class="small muted">${esc([it.address ? fullAddress(it) : it.zone, it.tasks?.length ? tasksText(it.tasks) : null].filter(Boolean).join(' · '))}</p>
    ${it.firstTask && it.state !== 'hecha' ? `<p class="small" style="margin-top:2px">${icon('list', 'sm')} Empieza por: <b>${esc(it.firstTask)}</b></p>` : ''}
    ${money_ ? `<p class="small" style="margin-top:2px">${money_}</p>` : ''}
    ${it.state !== 'hecha' ? `<div class="row wrap" style="gap:6px;margin-top:8px">${mapsLinks(it)}${it.conversationId ? `<a class="btn ghost sm" href="/mensajes/${it.conversationId}">${icon('chat', 'sm')} Escribir</a>` : ''}<a class="btn secondary sm" href="${view}">Ver visita</a></div>` : `<a class="small" href="${view}">Ver visita</a>`}
  </div>`;
}
const timeline = (items, opts) => items.map((it) => `${it.kind === 'bloqueo' || it.kind === 'personal' ? '' : travelLine(it, opts.transport)}${itemCard(it, opts)}`).join('');

// ───────── Hoy ─────────
route('/profesional/hoy', async () => {
  if (!needLogin()) return { body: '' };
  let t;
  try { t = await api('/pro/today'); } catch (e) { if (e.status === 403) { navigate('/profesional', { replace: true }); return { body: '' }; } throw e; }
  if (S.me.activeMode !== 'pro') { try { S.me = (await api('/me/mode', { method: 'POST', body: { mode: 'pro' } })).user; } catch {} }
  const p = t.plan, tot = p.totals;
  const h = localParts(nowMs()).min;
  const hello = h < 13 * 60 + 30 ? 'Buenos días' : h < 20 * 60 + 30 ? 'Buenas tardes' : 'Buenas noches';
  const left = p.items.filter((i) => i.state !== 'hecha' && (i.kind === 'chachat' || i.kind === 'externa')).length;
  const summary = tot.visits
    ? `<p class="h2" style="margin-top:4px">Hoy tienes ${plural(tot.visits, 'visita', 'visitas')}</p><p class="small muted">${hours(tot.minutes)} de trabajo${tot.chachatCents ? ` · <span class="num">${money(tot.chachatCents)}</span> previstos con Chachat` : ''}${tot.externalCents ? ` · <span class="num">${money(tot.externalCents)}</span> fuera de Chachat` : ''}${left && left < tot.visits ? ` · te ${left === 1 ? 'queda 1' : `quedan ${left}`}` : ''}</p>`
    : `<p class="h2" style="margin-top:4px">Hoy no tienes visitas</p>`;
  const alerts = [];
  if (t.requests.length) alerts.push(`<a class="card link alert-card" href="/profesional/solicitudes">${icon('inbox')}<span class="grow"><b>${plural(t.requests.length, 'solicitud nueva', 'solicitudes nuevas')}</b></span>${icon('chev', 'sm')}</a>`);
  for (const ch of t.changes) alerts.push(`<a class="card link alert-card" href="/profesional/solicitudes/${ch.requestId}">${icon('swap')}<span class="grow"><b>${esc(ch.clientName)} propone un cambio</b></span>${icon('chev', 'sm')}</a>`);
  for (const x of t.cash) alerts.push(`<a class="card link alert-card" href="/visitas/${x.visitId}">${icon('euro')}<span class="grow"><b>¿Has recibido ${money(x.cents)} en efectivo?</b><br><span class="small muted">${esc(x.clientName)} · ${esc(fmtDayNum(x.date).toLowerCase())}</span></span>${icon('chev', 'sm')}</a>`);
  const tm = t.tomorrow;
  const n = t.next;
  const nextCard = !tot.visits && n ? `<div class="tl-item next" style="margin-top:16px"><p class="xs bold tl-flag">${icon('target', 'sm')} Tu próxima visita</p><p class="bold">${esc(cap(fmtDayNum(n.date)))} · ${fmtTime(n.start)}–${fmtTime(n.start + n.dur)}</p><p class="small muted">${esc([`Casa de ${n.clientName}`, n.zone].filter(Boolean).join(' · '))} · <span class="num">${money(n.proCents)}</span></p><div class="row wrap" style="gap:6px;margin-top:8px">${n.conversationId ? `<a class="btn ghost sm" href="/mensajes/${n.conversationId}">${icon('chat', 'sm')} Escribir</a>` : ''}<a class="btn secondary sm" href="/visitas/${n.id}">Ver visita</a></div></div>` : '';
  const empty = !tot.visits ? `${nextCard}<div class="empty" style="padding:16px 0"><p class="small muted">${tm.totals.visits ? `Mañana tienes ${plural(tm.totals.visits, 'visita', 'visitas')}${tm.first ? `: la primera a las ${fmtTime(tm.first.start)}${tm.first.zone ? ` en ${esc(tm.first.zone)}` : ''}` : ''}.` : 'Mañana tampoco.'}</p><div class="row wrap" style="gap:8px;justify-content:center;margin-top:10px"><a class="btn secondary sm" href="/profesional/agenda">Ver mi agenda</a><a class="btn ghost sm" href="/profesional/disponibilidad">Cambiar mis horarios</a></div></div>` : '';
  const body = `<div class="pad section">
    ${t.status === 'draft' ? `<div class="note warn">${icon('alert')}<div>Tu perfil está en borrador. <a href="/profesional/presentacion">Continuar mi perfil</a></div></div>` : t.status === 'paused' ? `<div class="note warn">${icon('pause')}<div>Tu perfil está pausado. <a href="/profesional/publicar">Reactivar</a></div></div>` : ''}
    <p class="small muted">${esc(cap(fmtDateLong(p.date)))}</p>
    <p class="bold">${hello}, ${esc(t.firstName)}</p>
    ${summary}
    ${alerts.length ? `<div class="stack section" style="gap:8px">${alerts.join('')}</div>` : ''}
    ${tot.visits || p.items.length ? `<div class="timeline-day section">${timeline(p.items, { transport: t.transport, date: p.date })}</div>` : empty}
    <p class="xs muted section">Trayectos aproximados (${esc(transportLabel(t.transport))}). <a href="/profesional/zonas">Cambiar</a></p>
    <a class="btn secondary block section" href="/profesional/casas/nueva">${icon('plus')} Añadir visita</a>
  </div>`;
  return { title: 'Hoy', header: header('Hoy'), body, tabs: 'pro' };
});

// ───────── Agenda ─────────
const VIEWS = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['lista', 'Lista']];
// Un día de arriba abajo: visitas, trayectos, propuestas y huecos libres que se tocan.
const dayRows = (d, transport) => [
    ...d.items.map((it, i) => ({ at: it.start, h: `${it.kind === 'bloqueo' || it.kind === 'personal' ? '' : travelLine(it, transport)}${dayItem(it, d.date, i)}` })),
    ...d.pending.map((x) => ({ at: x.start, h: `<a class="ag-r wait" href="${x.conversationId ? `/mensajes/${x.conversationId}` : `/profesional/solicitudes/${x.requestId}`}"><b class="ag-t">${fmtTime(x.start)}<br>${fmtTime(x.start + x.dur)}</b><span class="grow"><b>Casa de ${esc(x.clientName)}</b><br><span class="small muted">${x.conflict ? esc(x.reasons?.[0]?.text || 'No encaja en tu agenda') : x.pendingWith === 'pro' ? 'Te toca responder' : 'Esperando respuesta'}</span></span>${icon('chev', 'sm')}</a>` })),
    ...freeOf(d).map((f) => ({ at: f.start + 0.5, h: `<button type="button" class="ag-r free" data-act="gapOpen" data-date="${d.date}" data-a="${f.start}" data-b="${f.end}"><span class="ag-t">${fmtTime(f.start)}<br>${fmtTime(f.end)}</span><span class="grow">Libre</span>${icon('plus', 'sm')}</button>` })),
].sort((a, b) => a.at - b.at).map((r) => r.h).join('');
function dayList(d, transport) {
  const T = d.totals, off = d.exception && !d.exception.windows?.length;
  return `<p class="ag-sum">${T.visits ? `<b>${plural(T.visits, 'visita', 'visitas')}</b> · ${hours(T.minutes)}${T.chachatCents ? ` · <b class="num">${money(T.chachatCents)}</b>` : ''}${T.externalCents ? ` · ${money(T.externalCents)} fuera` : ''}` : off || !d.windows.length ? 'No trabajas' : 'Sin visitas'}</p>
    <div class="ag-l">${dayRows(d, transport)}</div>${d.date >= todayStr() ? `<button type="button" class="link-btn" data-act="dayHours" data-date="${d.date}">Cambiar mi horario este día</button>` : ''}`;
}
function dayItem(it, date, i) {
  const own = it.kind === 'bloqueo' || it.kind === 'personal';
  const sub = own ? '' : [it.state === 'hecha' ? 'Hecha' : it.state === 'en_curso' || it.state === 'ahora' ? 'Ahora' : null, it.address ? fullAddress(it) : it.zone, it.kind === 'externa' ? 'Fuera de Chachat' : null].filter(Boolean).join(' · ');
  return `<button type="button" class="ag-r ${it.kind === 'chachat' ? 'v' : own ? 'own' : 'ext'} ${it.state === 'hecha' ? 'done' : ''}" data-act="itemOpen" data-date="${date}" data-i="${i}"><b class="ag-t">${fmtTime(it.start)}<br>${fmtTime(it.end)}</b><span class="grow"><b>${esc(it.kind === 'chachat' ? `Casa de ${it.name}` : it.name)}</b>${sub ? `<br><span class="small muted">${esc(sub)}</span>` : ''}${it.firstTask && it.state !== 'hecha' ? `<br><span class="small">Primero: ${esc(it.firstTask)}</span>` : ''}</span>${it.kind === 'chachat' ? `<span class="num">${money(it.proCents)}</span>` : ''}</button>`;
}
route('/profesional/agenda', async ({ query }) => {
  if (!needLogin()) return { body: '' };
  const view = VIEWS.some(([k]) => k === query.vista) ? query.vista : 'semana';
  const today = todayStr();
  const sel = /^\d{4}-\d{2}-\d{2}$/.test(query.dia || '') ? query.dia : today;
  let nav = '', content = '';
  const arrow = (href, label, flip) => `<a class="icon-btn" href="${href}" aria-label="${label}" ${flip ? 'style="transform:scaleX(-1)"' : ''}>${icon('back')}</a>`;
  const navRow = (prev, title, next) => `<div class="row between" style="margin-top:8px">${arrow(prev, 'Anterior')}<b>${title}</b>${arrow(next, 'Siguiente', true)}</div>`;
  const agenda = async (from, n) => { const r = await api(`/pro/agenda?from=${from}&days=${n}${n < 8 ? '&free=1' : ''}`); setDays(r.days); return r.days; };

  if (view === 'dia') {
    const [days, me] = await Promise.all([agenda(sel, 1), api('/pro/me')]);
    nav = navRow(`?vista=dia&dia=${addDays(sel, -1)}`, esc(cap(fmtDateLong(sel))), `?vista=dia&dia=${addDays(sel, 1)}`);
    content = dayList(days[0], me.profile.transport || 'publico');
  } else if (view === 'semana') {
    const mon = mondayOf(sel), [days, O] = await Promise.all([agenda(mon, 7), api(`/pro/organize?from=${mon}`)]);
    const T = O.totals, cents = days.reduce((a, d) => a + d.totals.chachatCents, 0);
    nav = navRow(`?vista=semana&dia=${addDays(mon, -7)}`, weekTitle(mon), `?vista=semana&dia=${addDays(mon, 7)}`);
    content = `<p class="ag-sum center">${T.confirmed ? `<b>${plural(T.confirmed, 'visita', 'visitas')}</b> · ${hours(T.confirmedMin)}${cents ? ` · <b class="num">${money(cents)}</b>` : ''}` : 'Sin visitas'}</p>${weekGrid(days, today)}
      ${T.toOrganize && mon >= mondayOf(today) ? `<a class="btn primary block" style="margin-top:14px" href="/profesional/organizar?semana=${mon}">${plural(T.toOrganize, 'casa', 'casas')} por organizar</a>` : ''}`;
  } else if (view === 'mes') {
    const month = sel.slice(0, 7), first = `${month}-01`, m = await api(`/pro/agenda/month?month=${month}`), s = m.summary;
    nav = navRow(`?vista=mes&dia=${addDays(first, -1).slice(0, 7)}-01`, `${esc(cap(monthName(Number(month.slice(5)))))} ${month.slice(0, 4)}`, `?vista=mes&dia=${addDays(first, 32).slice(0, 7)}-01`);
    const cells = [...Array(weekday(first) - 1).fill('<span></span>'), ...m.days.map((d) => `<a class="month-day ${d.date === today ? 'today' : ''} ${d.visits ? 'has' : ''} ${(!d.works || d.off) && !d.visits ? 'idle' : ''}" href="?vista=dia&dia=${d.date}" aria-label="${esc(cap(fmtDayNum(d.date)))}: ${d.off ? 'no trabajas' : d.visits ? plural(d.visits, 'visita', 'visitas') : 'sin visitas'}${d.pending ? `, ${plural(d.pending, 'propuesta', 'propuestas')} por confirmar` : ''}"><b>${Number(d.date.slice(8))}</b>${d.visits ? `<span class="cnt">${d.visits}</span>` : ''}${d.pending ? '<i class="mpend" aria-hidden="true"></i>' : ''}</a>`)].join('');
    content = `<p class="ag-sum center">${s.visits ? `<b>${plural(s.visits, 'visita', 'visitas')}</b> · ${hours(s.minutes)}${s.chachatCents ? ` · <b class="num">${money(s.chachatCents)}</b>` : ''}${s.externalCents ? ` · ${money(s.externalCents)} fuera` : ''}` : 'Sin visitas'}</p><div class="month-grid section">${DAY_INITIALS.map((x) => `<span class="xs muted h">${x}</span>`).join('')}${cells}</div>`;
  } else {
    const from = sel < today ? sel : today, days = await agenda(from, 28);
    nav = navRow(`?vista=lista&dia=${addDays(from, -28)}`, `${esc(fmtDateShort(from))} – ${esc(fmtDateShort(addDays(from, 27)))}`, `?vista=lista&dia=${addDays(from, 28)}`);
    content = days.filter((d) => d.items.length || d.pending.length).map((d) => `<h2 class="ag-h">${esc(cap(fmtDayNum(d.date)))}</h2><div class="ag-l">${dayRows({ ...d, free: [] }, null)}</div>`).join('') || '<div class="empty"><p class="big">Nada en estas cuatro semanas</p></div>';
  }
  const li = (href, ic, t) => `<a class="list-item" href="${href}">${icon(ic)}<span class="grow">${t}</span>${icon('chev', 'sm')}</a>`;
  const body = `<div class="pad" style="padding-top:12px"><div class="row between" style="gap:8px"><div class="seg" role="group" aria-label="Vista">${VIEWS.map(([k, l]) => `<a href="?vista=${k}&dia=${sel}" ${view === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</div>${sel !== today ? `<a class="btn ghost sm" href="?vista=${view}">Hoy</a>` : ''}</div>${nav}${content}
    <div class="gap">${li('/profesional/organizar', 'agenda', 'Organizar la próxima semana')}${S.me?.proPending ? li('/profesional/solicitudes', 'inbox', `Solicitudes · <b>${S.me.proPending} por responder</b>`) : ''}${li('/profesional/casas', 'home', 'Mis casas')}${li('/profesional/ausencias', 'sun', 'Vacaciones y ausencias')}${li('/profesional/disponibilidad', 'clock', 'Mi horario de siempre')}</div></div>`;
  return { title: 'Agenda', header: header('Agenda'), body, tabs: 'pro' };
});
act('unblockSlot', async (el) => { await api(`/pro/blocks/${el.dataset.id}`, { method: 'DELETE' }); toast('Bloqueo quitado'); rerender(); });

// ───────── Mis casas ─────────
route('/profesional/casas', async () => {
  if (!needLogin()) return { body: '' };
  const r = await api('/pro/homes');
  const nextTxt = (n) => n ? `${cap(fmtDayNum(n.date))} a las ${fmtTime(n.start)}` : 'Sin próximas fechas';
  const chachat = r.chachat.map((h) => `<div class="card" style="margin-top:8px"><b>Casa de ${esc(h.name)}</b><p class="small muted">${esc([h.zone, h.recurring ? 'Habitual' : 'Suelta'].filter(Boolean).join(' · '))}</p><p class="small">Próxima: <b>${esc(nextTxt(h.next))}</b>${h.upcoming > 1 ? ` · ${h.upcoming} programadas` : ''}</p>
    <details class="fold"><summary>Mis notas${h.note ? ' · 1' : ''}</summary><form data-submit="saveProNote" data-client="${h.clientId}"><textarea class="input" name="text" rows="3" maxlength="1000" placeholder="Solo las ves tú. Sin claves." aria-label="Notas privadas sobre la casa de ${esc(h.name)}">${esc(h.note)}</textarea><button class="btn soft sm" style="margin-top:6px">Guardar nota</button></form></details>
    <div class="row wrap" style="gap:6px;margin-top:8px"><a class="btn secondary sm" href="/visitas/${h.next.visitId}">Ver visita</a>${h.conversationId ? `<a class="btn ghost sm" href="/mensajes/${h.conversationId}">${icon('chat', 'sm')} Escribir</a>` : ''}</div></div>`).join('');
  const ext = r.homes.map((h) => `<a class="card link" style="margin-top:8px" href="/profesional/casas/${h.id}"><b>${esc(h.name)}</b><p class="small muted">${esc([h.zone, FREQ_LABEL[h.schedule.freq], `${fmtTime(h.schedule.start)}–${fmtTime(h.schedule.start + h.schedule.dur)}`].filter(Boolean).join(' · '))}</p><p class="small">${h.pausedFrom ? `${icon('pause', 'sm')} En pausa${h.pausedUntil ? ` hasta el ${esc(fmtDateShort(h.pausedUntil))}` : ''}` : `Próxima: <b>${esc(nextTxt(h.next))}</b>`}${h.pendingPayments ? ` · ${icon('alert', 'sm')} ${plural(h.pendingPayments, 'pago pendiente', 'pagos pendientes')}` : ''}</p></a>`).join('');
  const pers = r.personal.map((h) => `<a class="list-item" href="/profesional/casas/${h.id}">${icon('lock')}<span class="grow"><b>${esc(h.name)}</b><br><span class="small muted">${esc(FREQ_LABEL[h.schedule.freq])} · ${fmtTime(h.schedule.start)}–${fmtTime(h.schedule.start + h.schedule.dur)}</span></span>${icon('chev', 'sm')}</a>`).join('');
  const body = `<div class="pad section">
    <a class="btn primary block" href="/profesional/casas/nueva">${icon('plus')} Añadir visita</a>
    <h2 class="h3 gap">Con Chachat</h2>${chachat || '<p class="small muted" style="margin-top:6px">Ninguna todavía.</p>'}
    <h2 class="h3 gap">Fuera de Chachat</h2>${ext || '<p class="small muted" style="margin-top:6px">Añade tus otras casas y nadie te pedirá visitas a esa hora.</p>'}
    ${pers ? `<h2 class="h3 gap">Tiempo personal</h2>${pers}` : ''}
    <p class="xs muted section">Las casas de fuera solo las ves tú.</p>
  </div>`;
  return { title: 'Mis casas', body, backTo: '/profesional/agenda' };
});
act('saveProNote', async (f, data) => { try { await api(`/pro/client-notes/${f.dataset.client}`, { method: 'PUT', body: { text: data.text } }); toast('Nota guardada. Solo la ves tú.'); } catch (e) { toast(e.message); } });

// ───────── Añadir / editar una casa o tiempo personal ─────────
function homeForm(h, kind, date, start) {
  const s = h?.schedule || { freq: 'weekly', startDate: date || todayStr(), days: [weekday(date || todayStr())], start: start || 600, dur: 180 };
  const timeOpts = (sel, lo = 6 * 60, hi = 22 * 60) => { let o = ''; for (let t = lo; t <= hi; t += 15) o += `<option value="${t}" ${t === sel ? 'selected' : ''}>${fmtTime(t)}</option>`; return o; };
  const durOpts = (sel) => [30, 45, 60, 90, 120, 150, 180, 210, 240, 300, 360, 420, 480].map((d) => `<option value="${d}" ${d === sel ? 'selected' : ''}>${durShort(d)}</option>`).join('');
  const personal = kind === 'personal';
  const zoneOpts = ZONES.filter((z) => z.kind === 'barrio').map((z) => `<option value="${z.id}" ${h?.zoneId === z.id ? 'selected' : ''}>${esc(z.name)}</option>`).join('');
  return `<form data-submit="saveProHome" data-id="${h?.id || ''}" data-kind="${kind}" novalidate>
    ${personal ? `<label class="field"><span class="lbl">¿Qué es? (solo lo ves tú)</span><input class="input" name="name" maxlength="60" value="${esc(h?.name || '')}" placeholder="Recoger a mi hijo, clase, médico…"/></label>` : `
    <label class="field"><span class="lbl">Nombre de la casa</span><input class="input" name="name" maxlength="60" required value="${esc(h?.name || '')}" placeholder="Casa de Pilar"/></label>
    <label class="field"><span class="lbl">Zona</span><select class="input" name="zoneId" required><option value="">Elige el barrio</option>${zoneOpts}</select><span class="xs muted">Sirve para calcular los trayectos.</span></label>
    <label class="field"><span class="lbl">Dirección (opcional, solo la ves tú)</span><input class="input" name="address" maxlength="120" value="${esc(h?.address || '')}" placeholder="Para el botón «Cómo llegar»"/></label>`}
    <fieldset class="field"><legend class="lbl">¿Cada cuánto?</legend><div class="chips">${Object.entries(FREQ_LABEL).map(([k, l]) => `<label class="chip-opt"><input type="radio" name="freq" value="${k}" ${s.freq === k ? 'checked' : ''}/> ${l}</label>`).join('')}</div></fieldset>
    <label class="field"><span class="lbl">Desde el día</span><input class="input" type="date" name="startDate" value="${s.startDate}" required/></label>
    <fieldset class="field"><legend class="lbl">Qué días (cada semana o cada dos)</legend><div class="chips">${[1, 2, 3, 4, 5, 6, 7].map((d) => `<label class="chip-opt"><input type="checkbox" name="days" value="${d}" ${s.days?.includes(d) ? 'checked' : ''}/> ${cap(dayNameByIdx(d)).slice(0, 3)}</label>`).join('')}</div><span class="xs muted">«Una vez al mes»: el mismo día, por ejemplo el primer martes.</span></fieldset>
    <div class="row" style="gap:8px"><label class="field grow"><span class="lbl">Hora de inicio</span><select class="input" name="start">${timeOpts(s.start)}</select></label><label class="field grow"><span class="lbl">Duración</span><select class="input" name="dur">${durOpts(s.dur)}</select></label></div>
    <label class="field"><span class="lbl">Hasta (opcional)</span><input class="input" type="date" name="endDate" value="${s.endDate || ''}"/></label>
    ${personal ? '' : `
    <div class="row" style="gap:8px"><label class="field grow"><span class="lbl">Precio (opcional)</span><input class="input" name="price" inputmode="decimal" value="${h?.priceCents != null ? (h.priceCents / 100).toFixed(2).replace('.', ',') : ''}" placeholder="15,00"/></label><label class="field grow"><span class="lbl">Por</span><select class="input" name="priceKind"><option value="hora" ${h?.priceKind === 'hora' ? 'selected' : ''}>hora</option><option value="visita" ${h?.priceKind !== 'hora' ? 'selected' : ''}>visita</option></select></label></div>
    <p class="xs muted">Solo para tu resumen.</p>
    <fieldset class="field"><legend class="lbl">Tareas habituales</legend><div class="chips">${TASKS.filter((t) => t.search !== false).map((t) => `<label class="chip-opt"><input type="checkbox" name="tasks" value="${t.id}" ${h?.tasks?.includes(t.id) ? 'checked' : ''}/> ${esc(t.name)}</label>`).join('')}</div></fieldset>
    <label class="field"><span class="lbl">Persona de contacto (opcional)</span><input class="input" name="contactName" maxlength="60" value="${esc(h?.contactName || '')}"/></label>
    <label class="field"><span class="lbl">Notas privadas</span><textarea class="input" name="notesPrivate" rows="3" maxlength="1000" placeholder="Solo las ves tú">${esc(h?.notesPrivate || '')}</textarea><span class="xs muted">No apuntes códigos de alarma, contraseñas ni datos de acceso.</span></label>`}
    <div id="homeErr"></div>
    <button class="btn primary block section">${h ? 'Guardar cambios' : personal ? 'Bloquear este tiempo' : 'Añadir casa'}</button>
  </form>`;
}
route('/profesional/casas/nueva', async ({ query }) => {
  if (!needLogin()) return { body: '' };
  const kind = query.tipo;
  if (!kind) {
    const body = `<div class="pad section"><h2 class="h3">¿Qué quieres añadir?</h2>
      <a class="card link section" href="?tipo=casa"><div class="row">${icon('home')}<div class="grow"><b>Una casa en la que ya trabajo</b><p class="small muted">Fuera de Chachat. Ocupa tu agenda y cuenta para los trayectos.</p></div>${icon('chev', 'sm')}</div></a>
      <a class="card link" style="margin-top:8px" href="?tipo=personal"><div class="row">${icon('lock')}<div class="grow"><b>Bloquear tiempo personal</b><p class="small muted">Para que nadie te pida visitas a esa hora.</p></div>${icon('chev', 'sm')}</div></a></div>`;
    return { title: 'Añadir visita', body, backTo: '/profesional/casas' };
  }
  return { title: kind === 'personal' ? 'Bloquear tiempo personal' : 'Una casa en la que ya trabajo', body: `<div class="pad section">${homeForm(null, kind === 'personal' ? 'personal' : 'casa', query.fecha, Number(query.hora) || null)}</div>`, backTo: '/profesional/casas/nueva' };
});
const parsePrice = (v) => { if (!v) return null; const n = Number(String(v).replace(/\./g, '').replace(',', '.')); return Number.isFinite(n) ? Math.round(n * 100) : NaN; };
async function saveProHome(f, data, force = false) {
  const fd = new FormData(f);
  const price = parsePrice(data.price);
  const box = f.querySelector('#homeErr');
  if (Number.isNaN(price)) { box.innerHTML = `<div class="note bad" role="alert">${icon('alert')}<div>Escribe el precio con números, por ejemplo 15,00.</div></div>`; return; }
  const body = { kind: f.dataset.kind, name: data.name, zoneId: data.zoneId || null, address: data.address, contactName: data.contactName, notesPrivate: data.notesPrivate, priceCents: price, priceKind: data.priceKind, tasks: fd.getAll('tasks'),
    schedule: { freq: data.freq, startDate: data.startDate, endDate: data.endDate || null, days: fd.getAll('days').map(Number), start: Number(data.start), dur: Number(data.dur) }, force };
  try {
    const r = f.dataset.id ? await api(`/pro/homes/${f.dataset.id}`, { method: 'PUT', body }) : await api('/pro/homes', { method: 'POST', body });
    toast(f.dataset.kind === 'personal' ? 'Tiempo bloqueado en tu agenda' : 'Casa guardada en tu agenda');
    navigate(`/profesional/casas/${r.home.id}`, { replace: true });
  } catch (e) {
    if (e.data?.code === 'home_conflicts') {
      box.innerHTML = `<div class="note warn" role="alert">${icon('alert')}<div><b>${esc(e.message)}</b><ul class="small" style="margin:6px 0 0;padding-left:18px">${e.data.conflicts.slice(0, 6).map((c) => `<li><a href="/visitas/${c.visitId}">${esc(cap(fmtDayNum(c.date)))}, ${fmtTime(c.start)}–${fmtTime(c.end)} · ${esc(c.clientName)}</a></li>`).join('')}</ul><button type="button" class="btn secondary sm" style="margin-top:8px" data-act="saveProHomeForce">Guardar igualmente</button></div></div>`;
      return;
    }
    box.innerHTML = `<div class="note bad" role="alert">${icon('alert')}<div>${esc(e.message)}</div></div>`;
  }
}
act('saveProHome', (f, data) => saveProHome(f, data, false));
act('saveProHomeForce', (el) => { const f = el.closest('form'); return saveProHome(f, Object.fromEntries(new FormData(f)), true); });

route('/profesional/casas/:id', async ({ params, query }) => {
  if (!needLogin()) return { body: '' };
  const r = await api('/pro/homes');
  const h = [...r.homes, ...r.personal].find((x) => x.id === params.id);
  if (!h) return { title: 'Casa', body: `<div class="pad section"><div class="empty"><p class="big">No encontramos esta casa</p><p class="small muted">Puede que la hayas quitado.</p><a class="btn secondary" href="/profesional/casas">Volver a Mis casas</a></div></div>`, backTo: '/profesional/casas' };
  if (query.editar) return { title: 'Cambiar', body: `<div class="pad section">${homeForm(h, h.kind)}</div>`, backTo: `/profesional/casas/${h.id}` };
  const today = todayStr();
  const personal = h.kind === 'personal';
  // Próximas fechas (con las saltadas para poder deshacer) y fechas pasadas para apuntar el pago.
  const upcoming = [], past = [];
  const base = { ...h, skips: [], pausedFrom: null, pausedUntil: null };
  for (let d = today, i = 0; i < 120 && upcoming.length < 6; i++, d = addDays(d, 1)) if (occ(base, d)) upcoming.push(d);
  for (let d = addDays(today, -1), i = 0; i < 70 && past.length < 4 && d >= h.schedule.startDate; i++, d = addDays(d, -1)) if (occ(base, d) && !(h.skips || []).includes(d)) past.push(d);
  const skipped = (d) => (h.skips || []).includes(d);
  const paused = (d) => h.pausedFrom && d >= h.pausedFrom && (!h.pausedUntil || d <= h.pausedUntil);
  const sch = h.schedule;
  const body = `<div class="pad section">
    <div class="card"><div class="row between"><p class="h3">${esc(h.name)}</p><span class="chip xs">${personal ? `${icon('lock', 'sm')} Tiempo personal` : `${icon('home', 'sm')} Fuera de Chachat`}</span></div>
      <p class="small">${esc(FREQ_LABEL[sch.freq])}${sch.freq === 'weekly' || sch.freq === 'biweekly' ? ` · ${sch.days.map((d) => dayNameByIdx(d)).join(', ')}` : ''} · ${fmtTime(sch.start)}–${fmtTime(sch.start + sch.dur)}</p>
      <p class="small muted">Desde el ${esc(fmtDateShort(sch.startDate))}${sch.endDate ? ` hasta el ${esc(fmtDateShort(sch.endDate))}` : ''}${h.zone ? ` · ${esc(h.zone)}` : ''}</p>
      ${h.pausedFrom ? `<div class="note info" style="margin-top:8px">${icon('pause')}<div class="small">En pausa desde el ${esc(fmtDateShort(h.pausedFrom))}${h.pausedUntil ? ` hasta el ${esc(fmtDateShort(h.pausedUntil))}` : ''}. <button type="button" class="link-btn" data-act="homeResume" data-id="${h.id}">Reanudar</button></div></div>` : ''}
      ${!personal && h.priceCents != null ? `<p class="small" style="margin-top:6px">Precio: <b class="num">${money(h.priceCents)}</b> por ${h.priceKind === 'hora' ? 'hora' : 'visita'} · lo cobras tú</p>` : ''}
      ${h.tasks?.length ? `<p class="small">Tareas: ${esc(tasksText(h.tasks))}</p>` : ''}
      ${h.contactName ? `<p class="small">Contacto: ${esc(h.contactName)}</p>` : ''}
      ${h.notesPrivate ? `<p class="small" style="margin-top:6px;white-space:pre-wrap"><b>Mis notas:</b> ${esc(h.notesPrivate)}</p>` : ''}
      ${!personal ? `<div class="row wrap" style="gap:6px;margin-top:8px">${mapsLinks(h)}</div>` : ''}
    </div>
    <h2 class="h3 section">Próximas fechas</h2>
    ${upcoming.map((d) => `<div class="row between list-row ${skipped(d) || paused(d) ? 'muted' : ''} ${query.fecha === d ? 'hl' : ''}"><span class="small">${esc(cap(fmtDayNum(d)))} · ${fmtTime(sch.start)}${skipped(d) ? ' · <b>no vas</b>' : paused(d) ? ' · en pausa' : ''}</span>${paused(d) ? '' : `<button type="button" class="btn ghost sm" data-act="homeSkip" data-id="${h.id}" data-d="${d}" ${skipped(d) ? 'data-undo="1"' : ''}>${skipped(d) ? 'Deshacer' : 'Este día no voy'}</button>`}</div>`).join('') || '<p class="small muted">No hay próximas fechas.</p>'}
    ${!personal && h.priceCents != null && past.length ? `<h2 class="h3 section">Pagos (los apuntas tú)</h2><p class="xs muted">Chachat no cobra estas visitas ni las suma a tu saldo.</p>${past.map((d) => { const st = h.payments?.[d]?.status || 'pendiente'; return `<div class="row between list-row"><span class="small">${esc(cap(fmtDayNum(d)))}</span><span class="row" style="gap:6px">${st === 'pagado' ? `<span class="chip ok xs">${icon('check', 'sm')} Pagado</span>` : `<span class="chip warn xs">${icon('clock', 'sm')} Pendiente</span>`}<button type="button" class="btn ghost sm" data-act="homePay" data-id="${h.id}" data-d="${d}" data-s="${st === 'pagado' ? 'pendiente' : 'pagado'}">${st === 'pagado' ? 'Marcar pendiente' : 'Marcar pagado'}</button></span></div>`; }).join('')}` : ''}
    <div class="stack section" style="gap:8px">
      <a class="btn secondary block" href="?editar=1">${icon('edit', 'sm')} Cambiar horario o datos</a>
      ${h.pausedFrom ? '' : `<button type="button" class="btn ghost block" data-act="homePause" data-id="${h.id}">${icon('pause', 'sm')} Pausar una temporada</button>`}
      ${!personal ? `<button type="button" class="btn ghost block" data-act="homeInvite" data-id="${h.id}">${icon('send', 'sm')} Invitar a esta casa a Chachat</button>` : ''}
      <button type="button" class="btn ghost block" data-act="homeEnd" data-id="${h.id}">Dejar de ir a partir de una fecha</button>
      <button type="button" class="btn ghost block" data-act="homeDelete" data-id="${h.id}">Quitar de mi agenda</button>
    </div>
  </div>`;
  return { title: personal ? 'Tiempo personal' : 'Casa', body, backTo: '/profesional/casas' };
});
act('homeSkip', async (el) => { await api(`/pro/homes/${el.dataset.id}/skip`, { method: 'POST', body: { date: el.dataset.d, undo: !!el.dataset.undo } }); toast(el.dataset.undo ? 'Vuelve a estar en tu agenda' : 'Ese día queda libre en tu agenda'); rerender(); });
act('homePay', async (el) => { await api(`/pro/homes/${el.dataset.id}/payment`, { method: 'POST', body: { date: el.dataset.d, status: el.dataset.s } }); rerender(); });
act('homeResume', async (el) => { await api(`/pro/homes/${el.dataset.id}/pause`, { method: 'POST', body: { resume: true } }); toast('Reanudada'); rerender(); });
act('homePause', (el) => {
  const p = panel(`<h2>Pausar una temporada</h2><form><label class="field"><span class="lbl">Desde</span><input class="input" type="date" name="from" value="${todayStr()}" min="${todayStr()}" required/></label><label class="field"><span class="lbl">Hasta (opcional)</span><input class="input" type="date" name="until"/></label><p class="small muted" style="margin-top:6px">Ese tiempo queda libre en tu agenda.</p><button class="btn primary block" style="margin-top:12px">Pausar</button></form>`, { label: 'Pausar' });
  p.el.querySelector('form').onsubmit = async (e) => { e.preventDefault(); const fd = new FormData(e.target); try { await api(`/pro/homes/${el.dataset.id}/pause`, { method: 'POST', body: { from: fd.get('from'), until: fd.get('until') || null } }); p.close(); toast('En pausa'); rerender(); } catch (err) { toast(err.message); } };
});
act('homeEnd', (el) => {
  const p = panel(`<h2>Dejar de ir</h2><form><label class="field"><span class="lbl">Último día que vas</span><input class="input" type="date" name="d" value="${todayStr()}" required/></label><p class="small muted" style="margin-top:6px">Las fechas anteriores se quedan en tu historial.</p><button class="btn primary block" style="margin-top:12px">Guardar</button></form>`, { label: 'Dejar de ir' });
  p.el.querySelector('form').onsubmit = async (e) => { e.preventDefault(); try { await api(`/pro/homes/${el.dataset.id}/end`, { method: 'POST', body: { date: new FormData(e.target).get('d') } }); p.close(); toast('Hecho'); rerender(); } catch (err) { toast(err.message); } };
});
act('homeDelete', async (el) => { if (!await confirmDlg('¿Quitar de tu agenda? Ese tiempo quedará libre. Lo que hayas apuntado se guarda en tu historial.')) return; await api(`/pro/homes/${el.dataset.id}`, { method: 'DELETE' }); toast('Quitada de tu agenda'); navigate('/profesional/casas', { replace: true }); });
act('homeInvite', async (el) => {
  const r = await api(`/pro/homes/${el.dataset.id}/invite`, { method: 'POST' });
  const abs = new URL(r.link.replace(/^\//, ''), document.baseURI).href;
  const text = r.text.replace(r.link, abs);
  const p = panel(`<h2>Invitar a esta casa</h2><p class="small muted">Copia el mensaje y compártelo tú.</p><textarea class="input" rows="5" readonly aria-label="Mensaje de invitación">${esc(text)}</textarea><div class="row" style="gap:8px;margin-top:10px"><button type="button" class="btn primary grow" data-copy>Copiar mensaje</button>${navigator.share ? '<button type="button" class="btn secondary grow" data-share>Compartir…</button>' : ''}</div>`, { label: 'Invitar' });
  p.el.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('Mensaje copiado'); } catch { toast('No se pudo copiar: selecciónalo y cópialo a mano'); } };
  const sh = p.el.querySelector('[data-share]'); if (sh) sh.onclick = () => navigator.share({ text }).catch(() => {});
});

// ───────── Hogar: «Mi hogar» ─────────
const EQUIPMENT = ['Aspiradora', 'Fregona y cubo', 'Plancha', 'Lavadora', 'Secadora', 'Lavavajillas', 'Escalera'];
route('/mi-hogar', async ({ query }) => {
  if (!S.me) { store.sset('ch.after', '/mi-hogar'); navigate('/acceso?motivo=Entra para ver tu hogar'); return { body: '' }; }
  const o = await api('/client/overview');
  const sp = o.spend;
  const monthName = (m) => new Intl.DateTimeFormat('es-ES', { month: 'long', timeZone: 'UTC' }).format(new Date(`${m}-01T12:00:00Z`));
  if (query.editar || query.nueva) {
    const h = query.nueva ? { equipment: [], habitualTasks: [], alias: o.homes.length ? '' : 'Casa' } : o.homes.find((x) => x.id === query.editar);
    if (!h) { navigate('/mi-hogar', { replace: true }); return { body: '' }; }
    const num = (n, l, v, max) => `<label class="field grow"><span class="lbl">${l}</span><input class="input" type="number" inputmode="numeric" min="0" max="${max}" name="${n}" value="${v ?? ''}"/></label>`;
    const body = `<form class="pad section" data-submit="saveMyHome" data-id="${h.id || ''}">
      ${homeFields(h)}
      <div class="row" style="gap:8px">${num('sizeM2', 'Metros', h.sizeM2, 1000)}${num('rooms', 'Cuartos', h.rooms, 20)}${num('baths', 'Baños', h.baths, 10)}</div>
      <fieldset class="field"><legend class="lbl">Productos</legend><div class="chips"><label class="chip-opt"><input type="radio" name="products" value="cliente" ${h.products !== 'profesional' ? 'checked' : ''}/> Los pongo yo</label><label class="chip-opt"><input type="radio" name="products" value="profesional" ${h.products === 'profesional' ? 'checked' : ''}/> Que los traiga</label></div></fieldset>
      <fieldset class="field"><legend class="lbl">Qué hay</legend><div class="chips">${EQUIPMENT.map((e) => `<label class="chip-opt"><input type="checkbox" name="equipment" value="${e}" ${h.equipment.includes(e) ? 'checked' : ''}/> ${e}</label>`).join('')}</div></fieldset>
      <fieldset class="field"><legend class="lbl">Tareas habituales</legend><div class="chips">${TASKS.filter((t) => t.search !== false).map((t) => `<label class="chip-opt"><input type="checkbox" name="habitualTasks" value="${t.id}" ${h.habitualTasks.includes(t.id) ? 'checked' : ''}/> ${esc(t.name)}</label>`).join('')}</div></fieldset>
      <div id="formErr" class="section"></div><button class="btn primary block section">Guardar</button></form>`;
    return { title: query.nueva ? 'Añadir casa o local' : h.alias, body, backTo: '/mi-hogar' };
  }
  const homeCard = (h) => `<a class="card link" style="margin-top:8px" href="?editar=${h.id}"><div class="row between"><p class="bold">${esc(h.alias)}${h.kind !== 'casa' && h.alias !== h.kindText ? ` <span class="chip xs">${esc(h.kindText)}</span>` : ''}</p><span class="small link-t">Editar</span></div>
    <p class="small">${esc(fullAddress(h))}</p><p class="small muted">${esc([h.zone, h.sizeM2 ? `${h.sizeM2} m²` : null, h.pets || null].filter(Boolean).join(' · '))}</p></a>`;
  const person = (e) => `<a class="card link" style="margin-top:8px" href="/relacion/${encodeURIComponent(`${S.me.id}~${e.profile.id}`)}"><div class="row">${avatar(e.profile, 48)}<span class="grow"><b>${esc(e.profile.displayName)}</b><br><span class="small muted">${e.next ? `${esc(cap(fmtDayNum(e.next.date)))} · ${fmtTime(e.next.start)}` : e.done ? `¿Seguís con ${esc(e.profile.firstName)}?` : 'Sin visitas'}</span></span>${icon('chev', 'sm')}</div></a>`;
  const li = (href, ic, t) => `<a class="list-item" href="${href}">${icon(ic)}<span class="grow">${t}</span>${icon('chev', 'sm')}</a>`;
  const body = `<div class="pad section">
    <a class="card link" href="/resumen?como=hogar"><p class="xs muted bold">${esc(monthName(sp.month).toUpperCase())}</p><div class="res-grid" style="margin-top:4px"><div><p class="h3 num">${money(sp.paidCents)}</p><p class="small muted">Pagado</p></div><div><p class="h3 num">${money(sp.remainingCents)}</p><p class="small muted">Por pagar</p></div></div></a>
    <h2 class="h3 gap">Quién viene</h2>
    ${o.regular.map(person).join('') || `<p class="small muted" style="margin-top:6px">Nadie todavía.</p><a class="btn secondary block" style="margin-top:8px" href="/buscar">Buscar a alguien</a>`}
    <h2 class="h3 gap">${o.homes.length > 1 ? 'Tus casas' : 'Tu casa'}</h2>
    ${o.homes.map(homeCard).join('')}<a class="btn secondary block" style="margin-top:8px" href="?nueva=1">${icon('plus', 'sm')} Añadir casa o local</a>
    <div class="gap">${li('/mi-hogar/fuera', 'calendar', 'No vamos a estar unos días')}${li('/cuenta/pagos', 'euroCircle', 'Pagos y recibos')}${li('/guardados', 'heart', 'Perfiles guardados')}</div>
  </div>`;
  return { title: 'Mi hogar', header: header('Mi hogar'), body, tabs: 'client' };
});
act('saveMyHome', async (f, data) => {
  const fd = new FormData(f);
  try {
    await api(f.dataset.id ? `/homes/${f.dataset.id}` : '/homes', { method: f.dataset.id ? 'PUT' : 'POST', body: { ...homeBody(data), sizeM2: data.sizeM2, rooms: data.rooms, baths: data.baths, products: data.products, equipment: fd.getAll('equipment'), habitualTasks: fd.getAll('habitualTasks') } });
    toast('Guardada'); navigate('/mi-hogar', { replace: true });
  } catch (e) { const b = document.getElementById('formErr'); if (b) b.innerHTML = `<div class="note bad" role="alert">${icon('alert')}<div>${esc(e.message)}</div></div>`; }
});
