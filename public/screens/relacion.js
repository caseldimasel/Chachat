// Espacio de cada relación: «Con Sara» para el hogar y «Casa de Jaime» para la profesional.
// Primero hay una visita para conoceros; si sale bien, desde aquí se organizan las visitas habituales
// (días, horas y forma de pago) y se gestiona cada visita: aplazarla o cancelarla.
// Todo sale de /api/relations/:id, que se calcula de las solicitudes, visitas y pagos que ya existen.
import { fullAddress, mapsHref } from './casa.js';
import { route, act, api, navigate, rerender, S, esc, icon, money, toast, panel, statusText, portrait, nowMs } from '../core.js';
import { expandSpec } from '../shared/schedule.js';
import { fmtTime, fmtDayNum, durLabel, addDays, weekday, localParts, fmtDateLong, cap, DAY_INITIALS, dayNameByIdx, daysLabel, mondayOf } from '../shared/time.js';
import { cancelPanel, changePanel } from './booking.js';
import { seriesCard } from './acuerdo.js';
import { uncoveredCards } from './ausencias.js';

const when = (v) => `${cap(fmtDateLong(v.date))} · ${fmtTime(v.start)}–${fmtTime(v.start + v.dur)}`;
const ST = { confirmada: 'Confirmada', en_curso: 'En curso', pendiente_cierre: 'Pendiente de cerrar', pausada: 'En pausa', completada: 'Hecha', cancelada: 'Cancelada', no_presentado: 'No se presentó' };

const manageBtn = (v, R, cls = 'ghost sm') => `<button type="button" class="btn ${cls}" data-act="visitManage" data-req="${v.requestId}" data-v="${v.id}" data-role="${R.role}" data-label="${esc(when(v))}">Cambiar</button>`;
function visitRow(v, R, { actions = true } = {}) {
  const can = actions && v.status === 'confirmada' && !v.pendingChange;
  const cents = v.cash?.status === 'confirmado' ? v.cash.cents : R.role === 'client' ? v.totalCents : v.proCents ?? v.serviceCents;
  const st = v.pendingChange ? 'Cambio por responder' : v.cash ? (v.cash.status === 'confirmado' ? 'En efectivo' : 'Efectivo por confirmar') : v.status === 'confirmada' ? '' : ST[v.status] || statusText.visit?.[v.status] || v.status;
  return `<li class="rel-v"><div class="row between" style="gap:8px"><a href="/visitas/${v.id}" class="grow" style="text-decoration:none;color:inherit"><b class="small">${esc(cap(fmtDateLong(v.date)))}</b><br><span class="small muted">${esc([`${fmtTime(v.start)}–${fmtTime(v.start + v.dur)}`, v.home, st].filter(Boolean).join(' · '))} · <span class="num">${money(cents)}</span></span></a>${can ? manageBtn(v, R) : ''}</div></li>`;
}
const li = (href, ic, t, sub = '') => `<a class="list-item" href="${href}">${icon(ic)}<span class="grow">${t}${sub ? `<br><span class="xs muted">${sub}</span>` : ''}</span>${icon('chev', 'sm')}</a>`;

route('/relacion/:id', async ({ params }) => {
  if (!S.me) { navigate('/acceso'); return { body: '' }; }
  const { relation: R } = await api(`/relations/${encodeURIComponent(params.id)}`);
  const isClient = R.role === 'client', other = isClient ? R.profile.firstName : R.clientName;
  const base = `/relacion/${encodeURIComponent(R.id)}`;
  const chat = R.conversationId ? `<a class="btn primary grow" href="/mensajes/${R.conversationId}">${icon('chat', 'sm')} Escribir</a>` : '';
  const next = R.next, H = R.nextHome;
  const hero = next ? `<div class="card rel-next"><p class="xs bold muted">PRÓXIMA VISITA</p><p class="h3" style="margin-top:2px">${esc(cap(fmtDateLong(next.date)))}</p><p>${fmtTime(next.start)}–${fmtTime(next.start + next.dur)}${next.home ? ` · ${esc(next.home)}` : ''}</p>
      ${H?.addressVisible ? `<p class="small" style="margin-top:4px">${esc(fullAddress(H))} · <a href="${mapsHref(H)}" target="_blank" rel="noopener" data-native="1">Cómo llegar</a></p>` : ''}
      <div class="row" style="gap:8px;margin-top:12px">${chat}${next.status === 'confirmada' && !next.pendingChange ? manageBtn(next, R, 'secondary grow') : `<a class="btn secondary grow" href="/visitas/${next.id}">Ver visita</a>`}</div></div>`
    : `<div class="card"><p>No hay visitas programadas.</p>${chat ? `<div class="row" style="margin-top:10px">${chat}</div>` : ''}</div>`;
  const stage = isClient && R.stage === 'conocidos' && !R.pending.some((x) => x.kind === 'series') ? `<div class="card section rel-cta"><p class="h3">${R.hadSeries ? `¿Seguís con ${esc(other)}?` : `¿Qué tal con ${esc(other)}?`}</p><p class="small muted" style="margin-top:4px">Elige días, horas y cómo pagar.</p><button type="button" class="btn primary block" style="margin-top:10px" data-act="relOrganize" data-id="${esc(R.id)}">Organizar visitas habituales</button></div>` : '';
  const anotherHome = isClient && R.series.length && R.myHomes.some((h) => h.covered && !R.series.some((s) => s.homeId === h.id));
  const habitual = R.series.length ? `<div class="section"><h2 class="h3">Visitas habituales</h2>${R.series.map((x) => seriesCard(x, R.role, R.id)).join('')}${anotherHome ? `<button type="button" class="btn ghost block" style="margin-top:8px" data-act="relOrganize" data-id="${esc(R.id)}">Organizar visitas en otra casa</button>` : ''}</div>` : '';
  const pend = R.pending.length || R.termsToAnswer ? `<div class="section"><h2 class="h3">Pendiente</h2>${R.termsToAnswer ? li(`${base}/acuerdo`, 'clock', `${R.termsToAnswer === 1 ? 'Un acuerdo' : `${R.termsToAnswer} acuerdos`} de ${esc(other)}`, 'Te toca responder') : ''}${R.pending.map((x) => li(`/reservas/${x.id}`, 'clock', x.kind === 'series' ? `${x.count} visitas habituales` : 'Una visita', x.pendingWith === R.role ? 'Te toca responder' : `Esperando a ${esc(other)}`)).join('')}</div>` : '';
  const P = R.period, nv = (n) => (n === 1 ? '1 visita' : `${n} visitas`);
  const period = P ? `<div class="card section"><p class="xs bold muted">${isClient ? 'POR PAGAR' : 'POR COBRAR'}</p>
      ${P.owedCount ? `<p class="h3 num" style="margin-top:2px">${money(P.owedCents)}</p><p class="small muted">${nv(P.owedCount)} · se cobra el ${esc(fmtDateLong(P.nextCharge).toLowerCase())}</p>` : ''}
      ${P.failedCount ? `<p class="small" role="alert" style="margin-top:6px">${icon('alert', 'sm')} ${isClient ? `No se ha podido cobrar ${nv(P.failedCount)} (${money(P.failedCents)}). <a href="/cuenta/pagos">Revisa tu método de pago</a>.` : `Falta por cobrar ${nv(P.failedCount)} (${money(P.failedCents)}).`}</p>` : ''}</div>` : '';
  const rest = R.upcoming.filter((v) => v.id !== next?.id);
  const list = (vs, o) => `<ul class="rel-list">${vs.map((v) => visitRow(v, R, o)).join('')}</ul>`;
  const day = (d) => esc(fmtDateLong(d).toLowerCase());
  const active = R.done || R.habitual || R.upcoming.length;
  const body = `<div class="pad section">
    <div class="row" style="gap:12px;align-items:center"><span class="rel-ph">${isClient ? portrait(R.profile, 56) : icon('home')}</span><div><h1 style="font-size:22px">${esc(R.title)}</h1><p class="small muted">${R.done ? `${R.done} ${R.done === 1 ? 'visita hecha' : 'visitas hechas'}` : 'Primera visita'}</p></div></div>
    <div class="section">${hero}</div>
    ${period}${uncoveredCards(R.uncovered)}${R.absences.map((a) => `<div class="note section">${icon('calendar')}<div>${isClient ? `${esc(other)} no estará` : 'No estarás'} ${a.from === a.until ? `el ${day(a.from)}` : `del ${day(a.from)} al ${day(a.until)}`}.</div></div>`).join('')}
    ${stage}${pend}${habitual}
    ${rest.length ? `<div class="section"><h2 class="h3">Próximas visitas</h2>${list(rest.slice(0, 3))}${rest.length > 3 ? `<details class="fold"><summary>${rest.length === 4 ? 'Ver 1 más' : `Ver ${rest.length - 3} más`}</summary>${list(rest.slice(3))}</details>` : ''}</div>` : ''}
    ${R.past.length ? `<details class="fold section"><summary>Visitas anteriores (${R.past.length})</summary>${list(R.past, { actions: false })}</details>` : ''}
    <div class="section">${active ? `${li(`${base}/tareas`, 'list', isClient ? 'Lo que hay que hacer' : 'Qué hacer en esta casa')}${li(`${base}/acuerdo`, 'file', 'Acuerdos, cambios y horas')}` : ''}${isClient ? li(`/p/${R.profile.id}`, 'calendar', 'Pedir otra visita') : ''}${li(`/resumen?como=${isClient ? 'hogar' : 'pro'}`, 'euro', 'Resumen del mes')}${R.habitual ? li(`${base}/alta`, 'shield', 'Alta en la Seguridad Social') : ''}</div>
  </div>`;
  return { title: R.title, body, backTo: isClient ? '/mi-hogar' : '/profesional/agenda' };
});

// Cambiar una visita: un botón por visita, y aquí las dos opciones.
act('visitManage', (el) => {
  const { req, v, role, label } = el.dataset;
  const pro = role === 'pro';
  panel(`<h2>${esc(label)}</h2><div class="stack" style="margin-top:12px"><button type="button" class="btn primary block" data-act="relMove" data-req="${req}" data-v="${v}" data-close>Cambiar día u hora</button><button type="button" class="btn secondary block" data-act="relCancel" data-req="${req}" data-v="${v}" data-close>${pro ? 'No puedo ir' : 'Cancelar la visita'}</button></div>`, { label: 'Cambiar visita' });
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
    <p class="xs muted" style="margin-top:4px">${sel.pay === 'visita' ? 'Cada visita se cobra al terminar.' : `Se cobran ${sel.pay === 'semana' ? 'cada viernes' : 'el último día del mes'} las visitas hechas.`}</p>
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
