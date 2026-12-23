// Espacio de cada relación: «Con Sara» para el hogar y «Casa de Jaime» para la profesional.
// Primero hay una visita para conoceros; si sale bien, desde aquí se organizan las visitas habituales
// (días, horas y forma de pago) y se gestiona cada visita: aplazarla o cancelarla.
// Todo sale de /api/relations/:id, que se calcula de las solicitudes, visitas y pagos que ya existen.
import { route, act, api, navigate, rerender, S, esc, icon, money, toast, panel, statusText, portrait, nowMs } from '../core.js';
import { expandSpec } from '../shared/schedule.js';
import { fmtTime, fmtDayNum, durLabel, addDays, weekday, localParts, fmtDateLong, cap, DAY_INITIALS, dayNameByIdx, daysLabel, mondayOf } from '../shared/time.js';
import { cancelPanel, changePanel } from './booking.js';
import { seriesCard } from './acuerdo.js';
import { uncoveredCards } from './ausencias.js';

const when = (v) => `${cap(fmtDateLong(v.date))} · ${fmtTime(v.start)}–${fmtTime(v.start + v.dur)}`;
const ST = { confirmada: 'Confirmada', en_curso: 'En curso', pendiente_cierre: 'Pendiente de cerrar', pausada: 'En pausa', completada: 'Hecha', cancelada: 'Cancelada', no_presentado: 'No se presentó' };

function visitRow(v, R, { actions = true } = {}) {
  const can = actions && v.status === 'confirmada' && !v.pendingChange;
  return `<li class="rel-v"><div class="row between" style="gap:8px"><a href="/reservas/${v.requestId}" class="grow" style="text-decoration:none;color:inherit"><b class="small">${esc(when(v))}</b><br><span class="xs muted">${esc(ST[v.status] || statusText.visit?.[v.status] || v.status)}${v.home ? ` · ${esc(v.home)}` : ''}${v.pendingChange ? ' · cambio pendiente de respuesta' : ''} · <span class="num">${money(R.role === 'client' ? v.totalCents : v.proCents ?? v.serviceCents)}</span></span></a></div>
    ${can ? `<div class="row" style="gap:8px;margin-top:6px"><button type="button" class="btn secondary sm" data-act="relMove" data-req="${v.requestId}" data-v="${v.id}">Aplazar</button><button type="button" class="btn ghost sm" data-act="relCancel" data-req="${v.requestId}" data-v="${v.id}">${R.role === 'pro' ? 'No puedo ir' : 'Cancelar'}</button></div>` : ''}</li>`;
}

route('/relacion/:id', async ({ params }) => {
  if (!S.me) { navigate('/acceso'); return { body: '' }; }
  const { relation: R } = await api(`/relations/${encodeURIComponent(params.id)}`);
  const other = R.role === 'client' ? R.profile.firstName : R.clientName;
  const chat = R.conversationId ? `/mensajes/${R.conversationId}` : null;
  const next = R.next;
  const hero = next ? `<div class="card rel-next"><p class="xs bold muted">PRÓXIMA VISITA</p><p class="h3" style="margin-top:2px">${esc(cap(fmtDateLong(next.date)))}</p><p>${fmtTime(next.start)}–${fmtTime(next.start + next.dur)} · ${durLabel(next.dur)}${next.home ? ` · ${esc(next.home)}` : ''}</p>
      <div class="row wrap" style="gap:8px;margin-top:10px">${chat ? `<a class="btn primary sm" href="${chat}">${icon('chat', 'sm')} Escribir a ${esc(other)}</a>` : ''}${next.status === 'confirmada' && !next.pendingChange ? `<button type="button" class="btn secondary sm" data-act="relMove" data-req="${next.requestId}" data-v="${next.id}">Aplazar</button><button type="button" class="btn ghost sm" data-act="relCancel" data-req="${next.requestId}" data-v="${next.id}">${R.role === 'pro' ? 'No puedo ir' : 'Cancelar'}</button>` : ''}</div></div>`
    : `<div class="card"><p>No tenéis ninguna visita programada.</p>${chat ? `<a class="btn primary sm" style="margin-top:8px" href="${chat}">${icon('chat', 'sm')} Escribir a ${esc(other)}</a>` : ''}</div>`;
  let stage = '';
  if (R.role === 'client') {
    if (R.stage === 'primera') stage = `<p class="small muted section">Es vuestra primera visita. Cuando termine, podréis decidir si queréis seguir y organizar las siguientes desde aquí.</p>`;
    else if (R.stage === 'conocidos' && !R.pending.some((x) => x.kind === 'series')) stage = `<div class="card section rel-cta"><p class="h3">${R.hadSeries ? 'Vuestras visitas habituales han terminado' : `¿Qué tal con ${esc(other)}?`}</p><p class="small" style="margin-top:4px">Si queréis seguir, elegid los días y las horas y cómo preferís pagar. ${esc(other)} lo acepta o te propone otra cosa.</p><button type="button" class="btn primary block" style="margin-top:10px" data-act="relOrganize" data-id="${esc(R.id)}">Organizar visitas habituales</button></div>`;
  }
  const habitual = R.series.length ? `<div class="section"><h2 class="h3">Lo que hemos acordado</h2>${R.series.map((x) => seriesCard(x, R.role, R.id)).join('')}</div>` : '';
  const terms = R.termsToAnswer ? `<a class="list-item" href="/relacion/${encodeURIComponent(R.id)}/acuerdo">${icon('clock')}<span class="grow">${R.termsToAnswer === 1 ? 'Un acuerdo' : `${R.termsToAnswer} acuerdos`} de ${esc(other)}<br><span class="xs muted">Te toca responder</span></span>${icon('chev', 'sm')}</a>` : '';
  const pend = R.pending.length || terms ? `<div class="section"><h2 class="h3">Pendiente</h2>${terms}${R.pending.map((x) => `<a class="list-item" href="/reservas/${x.id}">${icon('clock')}<span class="grow">${x.kind === 'series' ? `${x.count} visitas habituales · pago ${esc(R.payPlans[x.payPlan].toLowerCase())}` : 'Una visita'}<br><span class="xs muted">${x.pendingWith === R.role ? 'Te toca responder' : `Esperando a ${esc(other)}`}</span></span>${icon('chev', 'sm')}</a>`).join('')}</div>` : '';
  const body = `<div class="pad section">
    <div class="row" style="gap:12px;align-items:center"><span class="rel-ph">${R.role === 'client' ? portrait(R.profile, 56) : icon('home')}</span><div><h1 style="font-size:22px">${esc(R.title)}</h1><p class="small muted">${R.done ? `${R.done} ${R.done === 1 ? 'visita hecha' : 'visitas hechas'}` : 'Aún no ha habido ninguna visita'}</p></div></div>
    <div class="section">${hero}</div>
    ${R.period ? `<div class="card section"><p class="xs bold muted">PAGO ${R.habitual?.payPlan === 'mes' ? 'DEL MES' : 'DE LA SEMANA'}</p>
      ${R.period.owedCount ? `<p style="margin-top:4px">${R.role === 'client' ? `Llevas <b class="num">${money(R.period.owedCents)}</b> en ${R.period.owedCount === 1 ? '1 visita hecha' : `${R.period.owedCount} visitas hechas`}.` : `${esc(R.clientName)} tiene <b class="num">${money(R.period.owedCents)}</b> pendientes de pago (${R.period.owedCount === 1 ? '1 visita' : `${R.period.owedCount} visitas`}).`}</p><p class="small muted">Se cobra el ${esc(fmtDateLong(R.period.nextCharge))}. ${R.role === 'pro' ? 'Hasta entonces no es dinero cobrado.' : 'Nunca se cobra por adelantado.'}</p>` : ''}
      ${R.period.failedCount ? `<p class="small" role="alert" style="margin-top:6px">${icon('alert', 'sm')} ${R.role === 'client' ? `No hemos podido completar el pago de ${R.period.failedCount === 1 ? 'una visita' : `${R.period.failedCount} visitas`} (${money(R.period.failedCents)}). <a href="/cuenta/pagos">Revisa tu método de pago</a>.` : `Hay ${R.period.failedCount === 1 ? 'una visita' : `${R.period.failedCount} visitas`} sin cobrar todavía (${money(R.period.failedCents)}). Te avisamos cuando se cobre.`}</p>` : ''}</div>` : ''}
    ${uncoveredCards(R.uncovered)}${R.absences.map((a) => `<div class="note section">${icon('calendar')}<div>${R.role === 'client' ? `${esc(other)} no estará` : 'No estarás'} ${a.from === a.until ? `el ${esc(fmtDateLong(a.from).toLowerCase())}` : `del ${esc(fmtDateLong(a.from).toLowerCase())} al ${esc(fmtDateLong(a.until).toLowerCase())}`}.</div></div>`).join('')}
    ${stage}${pend}${habitual}${R.role === 'client' && R.series.length && R.myHomes.some((h) => h.covered && !R.series.some((s) => s.homeId === h.id)) ? `<div class="section"><button type="button" class="btn secondary block" data-act="relOrganize" data-id="${esc(R.id)}">Organizar visitas en otra casa</button></div>` : ''}
    ${R.done || R.habitual || R.upcoming.length ? `<div class="section"><a class="list-item" href="/relacion/${encodeURIComponent(R.id)}/acuerdo">${icon('file')}<span class="grow">Acuerdos y cambios<br><span class="xs muted">Lo hablado por escrito y las horas de cada mes</span></span>${icon('chev', 'sm')}</a><a class="list-item" href="/relacion/${encodeURIComponent(R.id)}/tareas">${icon('list')}<span class="grow">${R.role === 'client' ? 'Lo que hay que hacer cada día' : 'Qué hacer en esta casa'}<br><span class="xs muted">${R.role === 'client' ? `Qué toca cada día y por dónde empezar` : `Lo que ha indicado ${esc(R.clientName)}`}</span></span>${icon('chev', 'sm')}</a>${R.habitual ? `<a class="list-item" href="/relacion/${encodeURIComponent(R.id)}/alta">${icon('file')}<span class="grow">${R.role === 'client' ? `Dar de alta a ${esc(R.profile.firstName)} en la Seguridad Social` : 'Alta como empleada de hogar'}<br><span class="xs muted">Qué hace falta y cómo prepararlo</span></span>${icon('chev', 'sm')}</a>` : ''}</div>` : ''}
    <div class="section"><h2 class="h3">Próximas visitas</h2>${R.upcoming.length ? `<ul class="rel-list">${R.upcoming.slice(0, 4).map((v) => visitRow(v, R)).join('')}</ul>${R.upcoming.length > 4 ? `<details class="rel-more"><summary class="small bold">Ver ${R.upcoming.length - 4 === 1 ? 'la siguiente' : `las ${R.upcoming.length - 4} siguientes`}</summary><ul class="rel-list">${R.upcoming.slice(4).map((v) => visitRow(v, R)).join('')}</ul></details>` : ''}` : '<p class="small muted" style="margin-top:6px">Ninguna.</p>'}</div>
    ${R.past.length ? `<details class="section"><summary class="h3" style="cursor:pointer;min-height:44px">Visitas anteriores (${R.past.length})</summary><ul class="rel-list">${R.past.map((v) => visitRow(v, R, { actions: false })).join('')}</ul></details>` : ''}
    <div class="section">${R.role === 'client' ? `<a class="list-item" href="/p/${R.profile.id}">${icon('calendar')}<span class="grow">Su disponibilidad y una visita más</span>${icon('chev', 'sm')}</a><a class="list-item" href="/resumen?como=hogar">${icon('list')}<span class="grow">Resumen del mes</span>${icon('chev', 'sm')}</a><a class="list-item" href="/cuenta/pagos">${icon('euro')}<span class="grow">Pagos y recibos</span>${icon('chev', 'sm')}</a>` : `<a class="list-item" href="/resumen?como=pro">${icon('list')}<span class="grow">Resumen del mes</span>${icon('chev', 'sm')}</a><a class="list-item" href="/profesional/ingresos">${icon('euro')}<span class="grow">Ingresos</span>${icon('chev', 'sm')}</a>`}</div>
  </div>`;
  return { title: R.title, body, backTo: R.role === 'client' ? '/mi-hogar' : '/profesional/agenda' };
});

act('relMove', async (el) => {
  const r = await api(`/requests/${el.dataset.req}`);
  changePanel(el.dataset.req, r.request.visits.filter((v) => v.id === el.dataset.v), r.request.role === 'pro' ? 'pro' : 'client');
});
act('relCancel', async (el) => {
  const r = await api(`/requests/${el.dataset.req}`);
  cancelPanel(el.dataset.req, r.request.role === 'pro' ? 'pro' : 'client', 'pick', [el.dataset.v]);
});

// Visitas habituales: días, horas, desde cuándo, cuánto tiempo y cómo pagar. Se comprueba cada fecha
// con la agenda real antes de enviar; la otra persona tiene que aceptarlo.
act('relOrganize', async (el) => {
  const { relation: R } = await api(`/relations/${encodeURIComponent(el.dataset.id)}`);
  const today = localParts(nowMs()).date;
  const mon = mondayOf(addDays(today, 7));
  const last = R.past.find((v) => v.status === 'completada') || R.next || { start: 9 * 60, dur: 180, date: today };
  const sel = { days: new Set([weekday(last.date)]), start: last.start, end: last.start + last.dur, from: mon, weeks: 8, cont: false, pay: 'semana', plan: null, skip: new Set(), home: (R.myHomes.find((h) => h.id === R.lastHomeId && h.covered) || R.myHomes.find((h) => h.covered))?.id || null };
  const homeOf = () => R.myHomes.find((h) => h.id === sel.home);
  const minDur = R.profile.minDurationMin || 60;
  const times = []; for (let t = 7 * 60; t <= 21 * 60; t += 30) times.push(t);
  const spec = () => ({ type: 'weekly', startDate: sel.from, weeks: sel.cont ? 4 : sel.weeks, continuous: sel.cont, interval: 1, days: [...sel.days].sort(), start: sel.start, dur: sel.end - sel.start, removed: [...sel.skip] });
  const html = () => {
    const P = sel.plan;
    const busy = P?.per?.filter((x) => !x.ok) || [];
    const pending = busy.filter((x) => !sel.skip.has(x.date));
    const count = (P?.per?.length || 0) - sel.skip.size;
    return `<h2>Visitas habituales con ${esc(R.profile.firstName)}</h2>
    ${R.myHomes.length > 1 ? `<label class="field"><span class="lbl">¿En qué casa?</span><select class="input big" data-s="home">${R.myHomes.map((h) => `<option value="${h.id}" ${h.id === sel.home ? 'selected' : ''} ${h.covered ? '' : 'disabled'}>${esc(h.alias)}${h.covered ? '' : ' · no trabaja en esa zona'}</option>`).join('')}</select></label>` : ''}
    <p class="lbl bold" style="margin-top:12px">¿Qué días?</p><div class="wd" role="group" aria-label="Días">${[1, 2, 3, 4, 5, 6, 7].map((n) => `<button type="button" class="${sel.days.has(n) ? 'on' : ''}" aria-pressed="${sel.days.has(n)}" aria-label="${dayNameByIdx(n)}" data-k="day" data-v="${n}">${DAY_INITIALS[n - 1]}</button>`).join('')}</div>
    <div class="row" style="gap:10px;margin-top:10px"><label class="field grow" style="margin-top:0"><span class="lbl">Llegada</span><select class="input big" data-s="start">${times.filter((t) => t + minDur <= 22 * 60).map((t) => `<option value="${t}" ${t === sel.start ? 'selected' : ''}>${fmtTime(t)}</option>`).join('')}</select></label>
      <label class="field grow" style="margin-top:0"><span class="lbl">Salida</span><select class="input big" data-s="end">${times.filter((t) => t >= sel.start + minDur).map((t) => `<option value="${t}" ${t === sel.end ? 'selected' : ''}>${fmtTime(t)}</option>`).join('')}</select></label></div>
    <div class="row" style="gap:10px;margin-top:10px"><label class="field grow" style="margin-top:0"><span class="lbl">Empezamos</span><select class="input big" data-s="from">${[0, 1, 2, 3].map((k) => { const d = addDays(mon, k * 7); return `<option value="${d}" ${d === sel.from ? 'selected' : ''}>${esc(fmtDateLong(d).replace(/^\S+ /, ''))}</option>`; }).join('')}</select></label>
      <label class="field grow" style="margin-top:0"><span class="lbl">Durante</span><select class="input big" data-s="weeks">${[[4, '1 mes'], [8, '2 meses'], [12, '3 meses'], ['cont', 'Sin fecha final']].map(([v, l]) => `<option value="${v}" ${(v === 'cont' ? sel.cont : !sel.cont && sel.weeks === v) ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
    <p class="lbl bold" style="margin-top:14px">¿Cómo preferís pagar?</p>
    <div class="stack" role="radiogroup" aria-label="Forma de pago">${Object.entries(R.payPlans).map(([k, l]) => `<label class="check"><input type="radio" name="pay" value="${k}" ${sel.pay === k ? 'checked' : ''} data-s="pay"/> ${esc(l)}</label>`).join('')}</div>
    <p class="xs muted" style="margin-top:4px">${sel.pay === 'visita' ? 'Cada visita se cobra al terminar.' : `Se cobran juntas, ${sel.pay === 'semana' ? 'cada viernes' : 'el último día del mes'}, las visitas hechas en ese periodo. Nunca se cobra por adelantado.`}</p>
    ${!P ? '<p class="small muted" style="margin-top:10px">Comprobando la agenda…</p>' : P.error ? `<p class="small" role="alert">${esc(P.error)}</p>` : `<p class="bold" style="margin-top:12px">${esc(R.profile.firstName)} puede ${P.per.filter((x) => x.ok).length} de ${P.per.length} fechas${sel.cont ? ' (las primeras cuatro semanas)' : ''}.</p>
      ${busy.length ? `<ul class="av-list">${busy.map((x) => `<li class="av-row"><div class="row between"><span>${esc(cap(fmtDateLong(x.date)))}</span>${sel.skip.has(x.date) ? '<span class="muted">Te la saltas</span>' : `<button type="button" class="chip xs" data-k="skip" data-v="${x.date}">Saltar esa fecha</button>`}</div></li>`).join('')}</ul>` : ''}
      ${P.price ? `<p class="small" style="margin-top:6px">${money(P.price.nextCents)} cada visita</p>` : ''}`}
    <button type="button" class="btn primary block" data-k="send" style="margin-top:12px" ${!P || P.error || pending.length || count < 1 || !sel.days.size ? 'disabled' : ''}>${pending.length ? 'Decide qué hacer con las fechas ocupadas' : `Enviar a ${esc(R.profile.firstName)}`}</button>
    <button type="button" class="btn ghost block" data-close>Ahora no</button>`;
  };
  const p = panel(html(), { label: 'Visitas habituales' });
  const paint = () => { const pn = p.el.querySelector('.panel'); const y = pn.scrollTop; pn.innerHTML = html(); pn.scrollTop = y; };
  const check = async () => {
    sel.plan = null; sel.skip = new Set(); paint();
    if (!sel.days.size) { sel.plan = { per: [], error: 'Elige al menos un día' }; return paint(); }
    try { const m = await api(`/profiles/${R.profile.id}/match`, { method: 'POST', body: { spec: { ...spec(), removed: [] }, tasks: R.habitual?.tasks || ['habitual'], zoneId: homeOf()?.zoneId || null } }); sel.plan = { per: m.per, price: m.price }; }
    catch (e) { sel.plan = { per: [], error: e.message }; }
    paint();
  };
  p.el.addEventListener('change', (e) => {
    const k = e.target.dataset.s; if (!k) return;
    const v = e.target.value;
    if (k === 'start') { sel.start = Number(v); if (sel.end < sel.start + minDur) sel.end = sel.start + Math.max(minDur, sel.end - sel.start); }
    if (k === 'end') sel.end = Number(v);
    if (k === 'from') sel.from = v;
    if (k === 'home') sel.home = v;
    if (k === 'weeks') { sel.cont = v === 'cont'; if (!sel.cont) sel.weeks = Number(v); }
    if (k === 'pay') { sel.pay = v; return paint(); }
    check();
  });
  p.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-k]'); if (!b || b.disabled) return;
    if (b.dataset.k === 'day') { const n = Number(b.dataset.v); if (sel.days.has(n)) sel.days.delete(n); else sel.days.add(n); return check(); }
    if (b.dataset.k === 'skip') { sel.skip.add(b.dataset.v); return paint(); }
    if (b.dataset.k === 'send') {
      try {
        await api(`/conversations/${R.conversationId}/proposals`, { method: 'POST', body: { spec: spec(), tasks: R.habitual?.tasks || ['habitual'], payPlan: sel.pay, homeId: sel.home } });
        p.close(); toast(`Enviado a ${R.profile.firstName}. Te avisamos cuando responda.`); rerender();
      } catch (err) { toast(err.message); }
    }
  });
  check();
});
