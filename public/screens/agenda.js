// Modo profesional después de reservar: Hoy, Agenda (Día / Semana / Mes / Lista), Mis casas y
// «Añadir visita» (una casa en la que ya trabajas o tiempo personal).
// Los trayectos son estimaciones por zona: no hay seguimiento de ubicación.
import { route, act, api, navigate, rerender, S, store, esc, icon, money, toast, panel, nowMs, statusText, confirmDlg, loc } from '../core.js';
import { ZONES, zoneById, TASKS, taskById, tasksText } from '../shared/catalog.js';
import { fmtTime, fmtDayNum, durShort, addDays, weekday, localParts, fmtDateLong, fmtDateShort, cap, DAY_INITIALS, dayNameByIdx, mondayOf } from '../shared/time.js';
import { transportById, FREQ_LABEL, occursOn as occ } from '../shared/agenda.js';

const todayStr = () => localParts(nowMs()).date;
const needLogin = () => { if (S.me) return true; store.sset('ch.after', loc().pathname); navigate('/acceso?motivo=Entra como profesional'); return false; };
const header = (title, extra = '') => `<header class="appbar"><h1 style="margin-left:12px">${esc(title)}</h1>${extra}<a class="icon-btn" href="/avisos" aria-label="Avisos">${icon('bell')}${S.me?.unreadNotifs ? `<span class="dot">${S.me.unreadNotifs}</span>` : ''}</a></header>`;
const hours = (min) => (min % 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min / 60} h`).replace(/^0 h /, '');
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const mapsQuery = (it) => encodeURIComponent([it.address, it.zone, 'Madrid'].filter(Boolean).join(', '));
const mapsLinks = (it) => `<a class="btn ghost sm" href="https://www.google.com/maps/dir/?api=1&destination=${mapsQuery(it)}" target="_blank" rel="noopener" data-native="1">${icon('map', 'sm')} Cómo llegar</a>`;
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
  if (!b) return '';
  if (b.travelMin == null) return `<div class="tl-gap">${icon('clock', 'sm')} ${b.freeMin > 0 ? `${hours(b.freeMin)} entre visitas` : 'Sin tiempo entre visitas'}</div>`;
  const travel = b.sameZone ? `Misma zona · unos ${b.travelMin} min` : `Unos ${b.travelMin} min en ${transportLabel(transport)}`;
  if (b.tight) return `<div class="tl-gap warn" role="note">${icon('alert', 'sm')} ${esc(travel)}. <b>Vas justa:</b> recomendamos ${b.neededMin} min entre estas dos casas.</div>`;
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
    <p class="small muted">${esc([it.zone, it.tasks?.length ? tasksText(it.tasks) : null, durShort(it.dur)].filter(Boolean).join(' · '))}</p>
    ${it.firstTask && it.state !== 'hecha' ? `<p class="small" style="margin-top:2px">${icon('list', 'sm')} Empieza por: <b>${esc(it.firstTask)}</b></p>` : ''}
    ${money_ ? `<p class="small" style="margin-top:2px">${money_}</p>` : ''}
    ${it.state !== 'hecha' ? `<div class="row wrap" style="gap:6px;margin-top:8px">${mapsLinks(it)}${it.conversationId ? `<a class="btn ghost sm" href="/mensajes/${it.conversationId}">${icon('chat', 'sm')} Enviar mensaje</a>` : ''}<a class="btn secondary sm" href="${view}">Ver visita</a></div>` : `<a class="small" href="${view}">Ver visita</a>`}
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
  if (t.requests.length) alerts.push(`<a class="card link alert-card" href="/profesional/solicitudes">${icon('inbox')}<span class="grow"><b>${plural(t.requests.length, 'solicitud nueva', 'solicitudes nuevas')}</b><br><span class="small muted">Responde antes de que caduquen. Te mostramos si te da tiempo a llegar.</span></span>${icon('chev', 'sm')}</a>`);
  for (const ch of t.changes) alerts.push(`<a class="card link alert-card" href="/profesional/solicitudes/${ch.requestId}">${icon('swap')}<span class="grow"><b>${esc(ch.clientName)} propone un cambio</b><br><span class="small muted">Mientras no respondas, se mantiene la hora acordada.</span></span>${icon('chev', 'sm')}</a>`);
  const tm = t.tomorrow;
  const n = t.next;
  const nextCard = !tot.visits && n ? `<div class="tl-item next section"><p class="xs bold tl-flag">${icon('target', 'sm')} Tu próxima visita</p><p class="bold">${esc(cap(fmtDayNum(n.date)))} · ${fmtTime(n.start)}–${fmtTime(n.start + n.dur)}</p><p class="small muted">${esc([`Casa de ${n.clientName}`, n.zone, durShort(n.dur)].filter(Boolean).join(' · '))}</p><p class="small num">${money(n.proCents)}</p><div class="row wrap" style="gap:6px;margin-top:8px">${n.conversationId ? `<a class="btn ghost sm" href="/mensajes/${n.conversationId}">${icon('chat', 'sm')} Enviar mensaje</a>` : ''}<a class="btn secondary sm" href="/visitas/${n.id}">Ver visita</a></div></div>` : '';
  const empty = !tot.visits ? `${nextCard}<div class="empty" style="padding:16px 0"><p class="small muted">${tm.totals.visits ? `Mañana tienes ${plural(tm.totals.visits, 'visita', 'visitas')}${tm.first ? `: la primera a las ${fmtTime(tm.first.start)}${tm.first.zone ? ` en ${esc(tm.first.zone)}` : ''}` : ''}.` : 'Tampoco tienes nada mañana. Tener tus horarios al día ayuda a que te encuentren.'}</p><div class="row wrap" style="gap:8px;justify-content:center;margin-top:10px"><a class="btn secondary sm" href="/profesional/agenda">Ver mi agenda</a><a class="btn ghost sm" href="/profesional/disponibilidad">Cambiar mis horarios</a></div></div>` : '';
  const body = `<div class="pad section">
    ${t.status === 'draft' ? `<div class="note warn">${icon('alert')}<div>Tu perfil está en borrador. <a href="/profesional/presentacion">Continuar mi perfil</a></div></div>` : t.status === 'paused' ? `<div class="note warn">${icon('pause')}<div>Tu perfil está pausado: no recibes solicitudes nuevas. Tus visitas se mantienen. <a href="/profesional/publicar">Reactivar</a></div></div>` : ''}
    <p class="small muted">${esc(cap(fmtDateLong(p.date)))}</p>
    <p class="bold">${hello}, ${esc(t.firstName)}</p>
    ${summary}
    ${alerts.length ? `<div class="stack section" style="gap:8px">${alerts.join('')}</div>` : ''}
    ${tot.visits || p.items.length ? `<div class="timeline-day section">${timeline(p.items, { transport: t.transport, date: p.date })}</div>` : empty}
    <p class="xs muted section">Los trayectos son una estimación según la zona y tu forma de moverte (${esc(transportLabel(t.transport))}). No usamos tu ubicación. <a href="/profesional/zonas">Cambiar</a></p>
    <a class="btn secondary block section" href="/profesional/casas/nueva">${icon('plus')} Añadir visita</a>
  </div>`;
  return { title: 'Hoy', header: header('Hoy'), body, tabs: 'pro' };
});

// ───────── Agenda ─────────
const VIEWS = [['dia', 'Día'], ['semana', 'Semana'], ['mes', 'Mes'], ['lista', 'Lista']];
route('/profesional/agenda', async ({ query }) => {
  if (!needLogin()) return { body: '' };
  const view = VIEWS.some(([k]) => k === query.vista) ? query.vista : 'dia';
  const today = todayStr();
  const sel = /^\d{4}-\d{2}-\d{2}$/.test(query.dia || '') ? query.dia : today;
  const me = (await api('/pro/me')).profile;
  const transport = me.transport || 'publico';
  let nav = '', content = '';
  const arrow = (href, label, flip) => `<a class="icon-btn" href="${href}" aria-label="${label}" ${flip ? 'style="transform:scaleX(-1)"' : ''}>${icon('back')}</a>`;
  const navRow = (prev, title, next) => `<div class="row between" style="margin-top:12px">${arrow(prev, 'Anterior')}<b>${title}</b>${arrow(next, 'Siguiente', true)}</div>`;

  const dayDetail = (d) => {
    const free = d.windows.map(([a, b]) => `<button type="button" class="slot free" data-act="freeSlot" data-date="${d.date}" data-a="${a}" data-b="${b}">${icon('clock', 'sm')}<span class="grow">Trabajas de ${fmtTime(a)} a ${fmtTime(b)}</span><span class="xs">Bloquear</span></button>`).join('');
    const pend = d.pending.map((x) => `<a class="slot req" href="/profesional/solicitudes/${x.requestId}">${icon('inbox', 'sm')}<span class="grow"><b>${fmtTime(x.start)}–${fmtTime(x.start + x.dur)}</b> · Solicitud de ${esc(x.clientName)}${x.zone ? ` · ${esc(x.zone)}` : ''}<br><span class="xs">${x.conflict ? `${icon('alert', 'sm')} ${esc(x.reasons?.[0]?.text || 'No encaja en tu agenda')}` : x.pendingWith === 'pro' ? 'Te toca responder · encaja en tu agenda' : 'Esperando al hogar'}</span></span></a>`).join('');
    const off = d.exception && !d.exception.windows?.length;
    return `${off ? `<div class="note info" style="margin-top:8px">${icon('ban')}<div class="small">Día marcado como no disponible${d.exception.note ? `: ${esc(d.exception.note)}` : ''}.</div></div>` : ''}
      ${d.items.length ? `<div class="timeline-day">${timeline(d.items, { transport, date: d.date })}</div>` : `<p class="small muted" style="margin-top:8px">${d.windows.length ? 'Sin visitas este día.' : 'Este día no trabajas.'}</p>`}
      ${pend ? `<p class="xs bold muted section">Solicitudes</p>${pend}` : ''}
      ${free ? `<p class="xs bold muted section">Tu horario</p>${free}` : ''}`;
  };

  if (view === 'dia') {
    const { days } = await api(`/pro/agenda?from=${sel}&days=1`);
    nav = navRow(`?vista=dia&dia=${addDays(sel, -1)}`, esc(cap(fmtDateLong(sel))), `?vista=dia&dia=${addDays(sel, 1)}`);
    content = dayDetail(days[0]);
  } else if (view === 'semana') {
    const mon = mondayOf(sel);
    const { days } = await api(`/pro/agenda?from=${mon}&days=7`);
    nav = navRow(`?vista=semana&dia=${addDays(sel, -7)}`, `${esc(fmtDateShort(mon))} – ${esc(fmtDateShort(addDays(mon, 6)))}`, `?vista=semana&dia=${addDays(sel, 7)}`);
    const strip = days.map((d) => {
      const n = d.totals.visits, pend = d.pending.length;
      const off = d.exception && !d.exception.windows?.length;
      return `<a class="strip-day ${d.date === sel ? 'sel' : ''} ${d.date === today ? 'today' : ''}" href="?vista=semana&dia=${d.date}" ${d.date === sel ? 'aria-current="date"' : ''} aria-label="${esc(cap(fmtDayNum(d.date)))}: ${n ? plural(n, 'visita', 'visitas') : 'sin visitas'}${pend ? `, ${plural(pend, 'solicitud', 'solicitudes')}` : ''}${off ? ', no disponible' : ''}"><span class="xs">${DAY_INITIALS[weekday(d.date) - 1]}</span><b>${Number(d.date.slice(8))}</b><span class="xs">${off ? icon('ban', 'sm') : n ? `${n}` : '·'}${pend ? '<i class="pend" aria-hidden="true">?</i>' : ''}</span></a>`;
    }).join('');
    const d = days.find((x) => x.date === sel) || days[0];
    content = `<div class="week-strip section" role="list">${strip}</div><p class="xs muted" style="margin-top:4px">Número: visitas · «?»: solicitudes · ${icon('ban', 'sm')} no disponible</p><h2 class="h3 section">${esc(cap(fmtDayNum(d.date)))}${d.totals.visits ? ` · ${hours(d.totals.minutes)}` : ''}</h2>${dayDetail(d)}`;
  } else if (view === 'mes') {
    const month = sel.slice(0, 7);
    const m = await api(`/pro/agenda/month?month=${month}`);
    const first = `${month}-01`;
    const prevM = addDays(first, -1).slice(0, 7) + '-01', nextM = addDays(first, 32).slice(0, 7) + '-01';
    const label = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${first}T12:00:00Z`));
    nav = navRow(`?vista=mes&dia=${prevM}`, esc(cap(label)), `?vista=mes&dia=${nextM}`);
    const pad = weekday(first) - 1;
    const cells = [...Array(pad).fill('<span></span>'), ...m.days.map((d) => {
      const marks = [d.off ? `${icon('ban', 'sm')}` : '', d.pending ? '<i class="pend">?</i>' : '', d.blocked ? icon('lock', 'sm') : ''].join('');
      return `<a class="month-day ${d.date === today ? 'today' : ''} ${d.visits ? 'has' : ''} ${!d.works && !d.visits ? 'idle' : ''}" href="?vista=dia&dia=${d.date}" aria-label="${esc(cap(fmtDayNum(d.date)))}: ${d.off ? 'no disponible' : d.visits ? plural(d.visits, 'visita', 'visitas') : 'sin visitas'}${d.pending ? `, ${plural(d.pending, 'solicitud', 'solicitudes')}` : ''}${d.blocked ? ', tiempo bloqueado' : ''}"><b>${Number(d.date.slice(8))}</b>${d.visits ? `<span class="cnt">${d.visits}</span>` : ''}<span class="marks">${marks}</span></a>`;
    })].join('');
    const s = m.summary;
    content = `<div class="month-grid section">${DAY_INITIALS.map((x) => `<span class="xs muted h">${x}</span>`).join('')}${cells}</div>
      <p class="xs muted" style="margin-top:6px">Número: visitas · «?»: solicitudes pendientes · ${icon('ban', 'sm')} no disponible · ${icon('lock', 'sm')} tiempo bloqueado</p>
      <div class="kpis section"><div class="kpi"><div class="v">${hours(s.minutes)}</div><div class="l">${plural(s.visits, 'visita', 'visitas')} este mes</div></div><div class="kpi"><div class="v num">${money(s.chachatCents)}</div><div class="l">previstos con Chachat</div></div>${s.externalCents ? `<div class="kpi"><div class="v num">${money(s.externalCents)}</div><div class="l">fuera de Chachat (lo apuntas tú)</div></div>` : ''}${s.pending ? `<div class="kpi"><div class="v">${s.pending}</div><div class="l">fechas pendientes de responder</div></div>` : ''}</div>`;
  } else {
    const from = sel < today ? sel : today;
    const { days } = await api(`/pro/agenda?from=${from}&days=28`);
    nav = navRow(`?vista=lista&dia=${addDays(from, -28)}`, `${esc(fmtDateShort(from))} – ${esc(fmtDateShort(addDays(from, 27)))}`, `?vista=lista&dia=${addDays(from, 28)}`);
    const rows = days.filter((d) => d.items.length || d.pending.length).map((d) => `<p class="xs bold muted section">${esc(cap(fmtDayNum(d.date)))}</p>${d.items.map((it) => `<a class="list-item" href="${it.kind === 'chachat' ? `/visitas/${it.id}` : it.kind === 'bloqueo' ? `?vista=dia&dia=${d.date}` : `/profesional/casas/${it.id}`}">${icon(it.kind === 'chachat' ? 'door' : it.kind === 'externa' ? 'home' : 'lock')}<span class="grow"><b>${fmtTime(it.start)}–${fmtTime(it.end)}</b> · ${esc(it.kind === 'chachat' ? `Casa de ${it.name}` : it.name)}<br><span class="small muted">${esc([it.zone, it.kind === 'externa' ? 'Fuera de Chachat' : it.kind === 'chachat' ? statusText.visit[it.status] : 'Tiempo personal'].filter(Boolean).join(' · '))}</span></span>${it.kind === 'chachat' ? `<span class="num bold">${money(it.proCents)}</span>` : ''}</a>`).join('')}${d.pending.map((x) => `<a class="list-item" href="/profesional/solicitudes/${x.requestId}">${icon('inbox')}<span class="grow"><b>${fmtTime(x.start)}</b> · Solicitud de ${esc(x.clientName)}<br><span class="small muted">${x.conflict ? 'No encaja en tu agenda' : 'Pendiente'}</span></span></a>`).join('')}`).join('');
    content = rows || '<div class="empty"><p class="big">Nada en estas cuatro semanas</p><p class="small muted">Cuando aceptes visitas o añadas casas, aparecerán aquí.</p></div>';
  }
  const hoyBtn = sel !== today ? `<a class="btn ghost sm" href="?vista=${view}">Hoy</a>` : '';
  const body = `<div class="pad" style="padding-top:12px"><div class="row between wrap" style="gap:8px"><div class="seg" role="group" aria-label="Vista">${VIEWS.map(([k, l]) => `<a href="?vista=${k}&dia=${sel}" ${view === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</div>${hoyBtn}</div>${nav}${content}
    <a class="btn secondary block section" href="/profesional/casas/nueva">${icon('plus')} Añadir visita</a>
    <a class="list-item" style="margin-top:8px" href="/profesional/solicitudes">${icon('inbox')}<span class="grow">Solicitudes${S.me?.proPending ? ` · <b>${S.me.proPending} por responder</b>` : ''}</span>${icon('chev', 'sm')}</a>
    <a class="list-item" style="margin-top:8px" href="/profesional/casas">${icon('home')}<span class="grow">Mis casas</span>${icon('chev', 'sm')}</a><a class="list-item" href="/profesional/ausencias">${icon('calendar')}<span class="grow">Vacaciones y ausencias</span>${icon('chev', 'sm')}</a><a class="list-item" href="/profesional/disponibilidad">${icon('clock')}<span class="grow">Cambiar mis horarios</span>${icon('chev', 'sm')}</a></div>`;
  return { title: 'Agenda', header: header('Agenda'), body, tabs: 'pro' };
});
act('freeSlot', (el) => {
  const { date, a, b } = el.dataset;
  const opts = (sel, lo, hi) => { let o = ''; for (let t = Number(lo); t <= Number(hi); t += 30) o += `<option value="${t}" ${t === Number(sel) ? 'selected' : ''}>${fmtTime(t)}</option>`; return o; };
  const p = panel(`<h2>${esc(cap(fmtDayNum(date)))} · ${fmtTime(Number(a))}–${fmtTime(Number(b))}</h2><p class="small muted">Bloquea un rato solo este día. Nadie podrá pedirte visitas en ese hueco.</p><form><div class="row" style="gap:8px"><label class="field grow"><span class="lbl">Desde</span><select class="input" name="s">${opts(a, a, b)}</select></label><label class="field grow"><span class="lbl">Hasta</span><select class="input" name="e">${opts(b, a, b)}</select></label></div><label class="field"><span class="lbl">Motivo (solo lo ves tú)</span><input class="input" name="note" maxlength="60" placeholder="Médico, recados…"/></label><button class="btn primary block" style="margin-top:12px">Bloquear este rato</button></form><a class="btn ghost block" href="/profesional/casas/nueva?tipo=personal&fecha=${date}">Bloquear tiempo que se repite</a>`, { label: 'Bloquear tiempo' });
  p.el.querySelector('form').onsubmit = async (e) => { e.preventDefault(); const fd = new FormData(e.target); try { await api('/pro/blocks', { method: 'POST', body: { date, start: fd.get('s'), end: fd.get('e'), note: fd.get('note') } }); p.close(); toast('Tiempo bloqueado'); rerender(); } catch (err) { toast(err.message); } };
});
act('unblockSlot', async (el) => { await api(`/pro/blocks/${el.dataset.id}`, { method: 'DELETE' }); toast('Bloqueo quitado'); rerender(); });

// ───────── Mis casas ─────────
route('/profesional/casas', async () => {
  if (!needLogin()) return { body: '' };
  const r = await api('/pro/homes');
  const nextTxt = (n) => n ? `${cap(fmtDayNum(n.date))} a las ${fmtTime(n.start)}` : 'Sin próximas fechas';
  const chachat = r.chachat.map((h) => `<div class="card" style="margin-top:8px"><div class="row between"><b>Casa de ${esc(h.name)}</b><span class="chip xs">${icon('checkCircle', 'sm')} Con Chachat</span></div><p class="small muted">${esc([h.zone, h.recurring ? 'Visitas que se repiten' : 'Visita suelta'].filter(Boolean).join(' · '))}</p><p class="small">Próxima: <b>${esc(nextTxt(h.next))}</b>${h.upcoming > 1 ? ` · ${h.upcoming} programadas` : ''}</p>
    <details style="margin-top:6px"><summary class="small bold" style="cursor:pointer;min-height:40px;display:flex;align-items:center">Mis notas privadas ${h.note ? '· 1' : ''}</summary><form data-submit="saveProNote" data-client="${h.clientId}"><textarea class="input" name="text" rows="3" maxlength="1000" placeholder="Solo las ves tú. Ej.: prefiere que empiece por la cocina." aria-label="Notas privadas sobre la casa de ${esc(h.name)}">${esc(h.note)}</textarea><p class="xs muted">${esc(h.name)} no ve estas notas. No apuntes códigos de alarma ni contraseñas.</p><button class="btn soft sm" style="margin-top:6px">Guardar nota</button></form></details>
    <div class="row wrap" style="gap:6px;margin-top:8px"><a class="btn secondary sm" href="/visitas/${h.next.visitId}">Ver próxima visita</a>${h.conversationId ? `<a class="btn ghost sm" href="/mensajes/${h.conversationId}">${icon('chat', 'sm')} Mensaje</a>` : ''}<a class="btn ghost sm" href="/profesional/solicitudes/${h.requestId}">Ver reserva</a></div></div>`).join('');
  const ext = r.homes.map((h) => `<a class="card link" style="margin-top:8px" href="/profesional/casas/${h.id}"><div class="row between"><b>${esc(h.name)}</b><span class="chip xs">${icon('home', 'sm')} Fuera de Chachat</span></div><p class="small muted">${esc([h.zone, FREQ_LABEL[h.schedule.freq], `${fmtTime(h.schedule.start)}–${fmtTime(h.schedule.start + h.schedule.dur)}`].filter(Boolean).join(' · '))}</p><p class="small">${h.pausedFrom ? `${icon('pause', 'sm')} En pausa${h.pausedUntil ? ` hasta el ${esc(fmtDateShort(h.pausedUntil))}` : ''}` : `Próxima: <b>${esc(nextTxt(h.next))}</b>`}${h.pendingPayments ? ` · ${icon('alert', 'sm')} ${plural(h.pendingPayments, 'pago pendiente', 'pagos pendientes')}` : ''}</p></a>`).join('');
  const pers = r.personal.map((h) => `<a class="list-item" href="/profesional/casas/${h.id}">${icon('lock')}<span class="grow"><b>${esc(h.name)}</b><br><span class="small muted">${esc(FREQ_LABEL[h.schedule.freq])} · ${fmtTime(h.schedule.start)}–${fmtTime(h.schedule.start + h.schedule.dur)}</span></span>${icon('chev', 'sm')}</a>`).join('');
  const body = `<div class="pad section">
    <p class="small muted">Todas las casas en las que trabajas, para que tu agenda y tus trayectos estén completos.</p>
    <a class="btn primary block section" href="/profesional/casas/nueva">${icon('plus')} Añadir visita</a>
    <h2 class="h3 section">Con Chachat</h2>${chachat || '<p class="small muted" style="margin-top:6px">Todavía no tienes visitas confirmadas con Chachat.</p>'}
    <h2 class="h3 section">Casas que has añadido tú</h2>${ext || '<p class="small muted" style="margin-top:6px">Si ya trabajas en otras casas, añádelas: así nadie te pedirá una visita a esa hora y calcularemos los trayectos.</p>'}
    ${pers ? `<h2 class="h3 section">Tiempo personal</h2>${pers}` : ''}
    <p class="xs muted section">Las casas que añades tú son privadas: ningún hogar ve su nombre ni su dirección. Lo que cobres en ellas no pasa por Chachat ni se puede enviar a tu cuenta desde aquí.</p>
  </div>`;
  return { title: 'Mis casas', body, backTo: '/profesional/agenda' };
});
act('saveProNote', async (f, data) => { try { await api(`/pro/client-notes/${f.dataset.client}`, { method: 'PUT', body: { text: data.text } }); toast('Nota guardada. Solo la ves tú.'); } catch (e) { toast(e.message); } });

// ───────── Añadir / editar una casa o tiempo personal ─────────
function homeForm(h, kind, date) {
  const s = h?.schedule || { freq: 'weekly', startDate: date || todayStr(), days: [weekday(date || todayStr())], start: 600, dur: 180 };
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
    <fieldset class="field"><legend class="lbl">Qué días (cada semana o cada dos)</legend><div class="chips">${[1, 2, 3, 4, 5, 6, 7].map((d) => `<label class="chip-opt"><input type="checkbox" name="days" value="${d}" ${s.days?.includes(d) ? 'checked' : ''}/> ${cap(dayNameByIdx(d)).slice(0, 3)}</label>`).join('')}</div><span class="xs muted">«Una vez al mes» repite el mismo día de la semana (por ejemplo, el primer martes).</span></fieldset>
    <div class="row" style="gap:8px"><label class="field grow"><span class="lbl">Hora de inicio</span><select class="input" name="start">${timeOpts(s.start)}</select></label><label class="field grow"><span class="lbl">Duración</span><select class="input" name="dur">${durOpts(s.dur)}</select></label></div>
    <label class="field"><span class="lbl">Hasta (opcional)</span><input class="input" type="date" name="endDate" value="${s.endDate || ''}"/></label>
    ${personal ? '' : `
    <div class="row" style="gap:8px"><label class="field grow"><span class="lbl">Precio (opcional)</span><input class="input" name="price" inputmode="decimal" value="${h?.priceCents != null ? (h.priceCents / 100).toFixed(2).replace('.', ',') : ''}" placeholder="15,00"/></label><label class="field grow"><span class="lbl">Por</span><select class="input" name="priceKind"><option value="hora" ${h?.priceKind === 'hora' ? 'selected' : ''}>hora</option><option value="visita" ${h?.priceKind !== 'hora' ? 'selected' : ''}>visita</option></select></label></div>
    <p class="xs muted">Solo para tu resumen. Ese dinero lo cobras tú directamente: no pasa por Chachat.</p>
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
  return { title: kind === 'personal' ? 'Bloquear tiempo personal' : 'Una casa en la que ya trabajo', body: `<div class="pad section">${homeForm(null, kind === 'personal' ? 'personal' : 'casa', query.fecha)}</div>`, backTo: '/profesional/casas/nueva' };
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
  const p = panel(`<h2>Pausar una temporada</h2><form><label class="field"><span class="lbl">Desde</span><input class="input" type="date" name="from" value="${todayStr()}" min="${todayStr()}" required/></label><label class="field"><span class="lbl">Hasta (opcional)</span><input class="input" type="date" name="until"/></label><p class="small muted" style="margin-top:6px">Mientras esté en pausa, ese tiempo queda libre en tu agenda.</p><button class="btn primary block" style="margin-top:12px">Pausar</button></form>`, { label: 'Pausar' });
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
  const p = panel(`<h2>Invitar a esta casa</h2><p class="small muted">Chachat no envía nada. Copia el mensaje y compártelo tú si quieres, por donde prefieras.</p><textarea class="input" rows="5" readonly aria-label="Mensaje de invitación">${esc(text)}</textarea><div class="row" style="gap:8px;margin-top:10px"><button type="button" class="btn primary grow" data-copy>Copiar mensaje</button>${navigator.share ? '<button type="button" class="btn secondary grow" data-share>Compartir…</button>' : ''}</div><p class="xs muted" style="margin-top:8px">Si la casa reserva contigo por Chachat, será una reserva nueva con sus propias condiciones; lo que tenéis ahora no cambia.</p>`, { label: 'Invitar' });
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
  if (query.editar) {
    const h = o.homes.find((x) => x.id === query.editar);
    if (!h) { navigate('/mi-hogar', { replace: true }); return { body: '' }; }
    const num = (n, l, v, max) => `<label class="field grow"><span class="lbl">${l}</span><input class="input" type="number" inputmode="numeric" min="0" max="${max}" name="${n}" value="${v ?? ''}"/></label>`;
    const body = `<form class="pad section" data-submit="saveMyHome" data-id="${h.id}">
      <label class="field"><span class="lbl">Nombre</span><input class="input" name="alias" maxlength="30" value="${esc(h.alias)}"/></label>
      <div class="row" style="gap:8px">${num('sizeM2', 'Metros', h.sizeM2, 1000)}${num('rooms', 'Dormitorios', h.rooms, 20)}${num('baths', 'Baños', h.baths, 10)}</div>
      <label class="check"><input type="checkbox" name="lift" ${h.lift ? 'checked' : ''}/> Hay ascensor</label>
      <label class="field"><span class="lbl">Mascotas</span><input class="input" name="pets" maxlength="60" value="${esc(h.pets || '')}" placeholder="Un gato tranquilo"/></label>
      <fieldset class="field"><legend class="lbl">Productos</legend><div class="chips"><label class="chip-opt"><input type="radio" name="products" value="cliente" ${h.products !== 'profesional' ? 'checked' : ''}/> Los pongo yo</label><label class="chip-opt"><input type="radio" name="products" value="profesional" ${h.products === 'profesional' ? 'checked' : ''}/> Que los traiga quien venga</label></div></fieldset>
      <fieldset class="field"><legend class="lbl">Qué hay en casa</legend><div class="chips">${EQUIPMENT.map((e) => `<label class="chip-opt"><input type="checkbox" name="equipment" value="${e}" ${h.equipment.includes(e) ? 'checked' : ''}/> ${e}</label>`).join('')}</div></fieldset>
      <fieldset class="field"><legend class="lbl">Tareas habituales</legend><div class="chips">${TASKS.filter((t) => t.search !== false).map((t) => `<label class="chip-opt"><input type="checkbox" name="habitualTasks" value="${t.id}" ${h.habitualTasks.includes(t.id) ? 'checked' : ''}/> ${esc(t.name)}</label>`).join('')}</div></fieldset>
      <p class="xs muted section">La dirección exacta y las instrucciones de acceso solo las ve quien tenga una visita confirmada contigo, y solo cerca de la visita. No guardes aquí códigos de alarma ni contraseñas: compártelos por chat el día que haga falta.</p>
      <div id="formErr"></div><button class="btn primary block section">Guardar</button></form>`;
    return { title: h.alias, body, backTo: '/mi-hogar' };
  }
  const homeCard = (h) => `<div class="card" style="margin-top:8px"><div class="row between"><p class="bold">${icon('home', 'sm')} ${esc(h.alias)}</p><a class="btn ghost sm" href="?editar=${h.id}">Editar</a></div>
    <p class="small muted">${esc([h.zone, h.sizeM2 ? `${h.sizeM2} m²` : null, h.rooms != null ? plural(h.rooms, 'dormitorio', 'dormitorios') : null, h.baths != null ? plural(h.baths, 'baño', 'baños') : null].filter(Boolean).join(' · '))}</p>
    <p class="small">${esc([h.lift ? 'Con ascensor' : 'Sin ascensor', h.pets ? `Mascotas: ${h.pets}` : 'Sin mascotas', h.products === 'profesional' ? 'Productos de quien venga' : 'Productos de casa'].join(' · '))}</p>
    ${h.habitualTasks.length ? `<p class="small">Lo habitual: ${esc(tasksText(h.habitualTasks))}</p>` : '<p class="small muted">Añade tus tareas habituales para buscar más rápido.</p>'}
    ${h.equipment.length ? `<p class="xs muted">Hay: ${esc(h.equipment.join(', '))}</p>` : ''}</div>`;
  const person = (e) => `<div class="card" style="margin-top:8px"><div class="row"><span class="grow"><b>${esc(e.profile.displayName)}</b><br><span class="small muted">${plural(e.done, 'visita hecha', 'visitas hechas')}${e.upcoming ? ` · ${e.upcoming} programadas` : ''}</span></span></div>
    ${e.next ? `<p class="small" style="margin-top:6px">Próxima: <b>${esc(cap(fmtDayNum(e.next.date)))} a las ${fmtTime(e.next.start)}</b></p>` : ''}
    <div class="row wrap" style="gap:6px;margin-top:8px"><a class="btn ${e.next ? 'secondary' : 'primary'} sm" href="/relacion/${encodeURIComponent(`${S.me.id}~${e.profile.id}`)}">${e.done && !e.upcoming ? `¿Seguir con ${esc(e.profile.firstName)}?` : `Con ${esc(e.profile.firstName)}`}</a>${e.conversationId ? `<a class="btn ghost sm" href="/mensajes/${e.conversationId}">${icon('chat', 'sm')} Mensaje</a>` : ''}</div></div>`;
  const body = `<div class="pad section">
    <a class="card link" href="/resumen?como=hogar"><p class="xs muted bold">${esc(cap(monthName(sp.month)))}</p>
      <p class="h3 num" style="margin-top:2px">${money(sp.paidCents)} <span class="small muted">pagados</span></p>
      <p class="small">${sp.remainingCents ? `Faltan <b class="num">${money(sp.remainingCents)}</b> de ${plural(sp.visitsThisMonth, 'visita por pagar', 'visitas por pagar')} este mes.` : 'No te quedan visitas por pagar este mes.'}</p>
      <p class="small muted">${sp.visitsNextMonth ? `En ${esc(monthName(sp.nextMonth))}: ${plural(sp.visitsNextMonth, 'visita', 'visitas')} en tu calendario · ${money(sp.nextMonthCents)}` : `En ${esc(monthName(sp.nextMonth))} aún no hay visitas en tu calendario.`}</p>
      <p class="xs muted" style="margin-top:4px">Previsión según las visitas que tienes programadas. Si cambian, cambia la previsión. Ver el resumen del mes ›</p></a>
    <h2 class="h3 section">${o.regular.length > 1 ? 'Las personas que vienen' : 'Quién viene a casa'}</h2>
    ${o.regular.map(person).join('') || '<p class="small muted" style="margin-top:6px">Cuando reserves una visita, verás aquí a esa persona: vuestras visitas, el chat y, si os gusta, las visitas habituales.</p>'}
    <h2 class="h3 section">${o.homes.length > 1 ? 'Tus viviendas' : 'Tu vivienda'}</h2>
    ${o.homes.map(homeCard).join('') || '<p class="small muted" style="margin-top:6px">Aún no has guardado ninguna vivienda. La añadirás al pedir tu primera visita.</p>'}
    <div class="section"><a class="list-item" href="/mi-hogar/fuera">${icon('calendar')}<span class="grow">No vamos a estar unos días</span>${icon('chev', 'sm')}</a><a class="list-item" href="/resumen?como=hogar">${icon('list')}<span class="grow">Resumen del mes</span>${icon('chev', 'sm')}</a><a class="list-item" href="/cuenta/pagos">${icon('euroCircle')}<span class="grow">Pagos y recibos</span>${icon('chev', 'sm')}</a><a class="list-item" href="/guardados">${icon('heart')}<span class="grow">Perfiles guardados</span>${icon('chev', 'sm')}</a></div>
  </div>`;
  return { title: 'Mi hogar', header: header('Mi hogar'), body, tabs: 'client' };
});
act('saveMyHome', async (f, data) => {
  const fd = new FormData(f);
  try {
    await api(`/homes/${f.dataset.id}`, { method: 'PUT', body: { alias: data.alias, sizeM2: data.sizeM2, rooms: data.rooms, baths: data.baths, lift: !!data.lift, pets: data.pets, products: data.products, equipment: fd.getAll('equipment'), habitualTasks: fd.getAll('habitualTasks') } });
    toast('Vivienda guardada'); navigate('/mi-hogar', { replace: true });
  } catch (e) { const b = document.getElementById('formErr'); if (b) b.innerHTML = `<div class="note bad" role="alert">${icon('alert')}<div>${esc(e.message)}</div></div>`; }
});
