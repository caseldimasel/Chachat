// Días fijos: los mismos días y a la misma hora durante unas semanas. Se comprueba cada fecha con la agenda
// real antes de enviar y la otra persona tiene que aceptarlo. Vale para las dos partes y se abre desde el
// chat («+»), la relación y el panel de la semana.
import { act, api, navigate, rerender, store, esc, icon, money, toast, panel, uidLocal } from '../core.js';
import { fmtDayNum, fmtDateLong, addDays, weekday, mondayOf, cap, DAY_INITIALS, dayNameByIdx, daysLabel, durLabel } from '../shared/time.js';
import { TASKS, tasksPhrase } from '../shared/catalog.js';
import { steppers, move, span, chip } from './horas.js';
import { weekTitle } from './semana.js';

const DAY = [{ start: 7 * 60, end: 22 * 60 }];
const WHILE = [['4', '1 mes'], ['8', '2 meses'], ['12', '3 meses'], ['cont', 'Sin fecha final']];
export const PAY_WHEN = { visita: 'Se cobra al terminar cada una.', semana: 'Se cobran cada viernes.', quincena: 'Se cobran un viernes de cada dos.', mes: 'Se cobran el último día del mes.' };

export async function openFixed({ conv, homeId = null }) {
  let W;
  try { W = await api(`/conversations/${conv}/week${homeId ? `?home=${homeId}` : ''}`); } catch (e) { return toast(e.message); }
  const client = W.role === 'client', name = client ? W.firstName : W.clientName, who = client ? W.firstName : 'Tú';
  const mon = mondayOf(addDays(W.today, 7));
  const lastDays = (W.last?.slots || []).filter((s) => s.had);
  const s0 = lastDays[0] || { start: 9 * 60, dur: W.usualDur, date: mon };
  const sel = { days: new Set(lastDays.length ? lastDays.map((s) => weekday(s.date)) : [1]), t: { start: s0.start, dur: Math.max(s0.dur, W.minDur) }, from: mon, w: '8', pay: W.payPlan === 'visita' ? 'semana' : W.payPlan, tasks: [...W.tasks], home: W.homeId, skip: new Set(), plan: null, more: false, busy: false, rate: '', fixed: '', extra: '' };
  const cont = () => sel.w === 'cont';
  const spec = () => ({ type: 'weekly', startDate: sel.from, weeks: cont() ? 4 : Number(sel.w), continuous: cont(), interval: 1, days: [...sel.days].sort(), start: sel.t.start, dur: sel.t.dur, removed: [...sel.skip] });
  const own = () => Object.values(prices(sel)).some(Boolean);
  const each = (P) => (client ? P.price?.nextCents : own() ? 0 : Math.round((W.rateCents * sel.t.dur) / 60));
  const html = () => {
    const P = sel.plan, bad = P?.per?.filter((x) => !x.ok) || [], left = bad.filter((x) => !sel.skip.has(x.date));
    const n = (P?.per?.length || 0) - sel.skip.size;
    return `<div class="grab" aria-hidden="true"></div><div class="wk-head"><h2>Días fijos con ${esc(name)}</h2><button type="button" class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button></div>
    <div class="wd" role="group" aria-label="Días">${[1, 2, 3, 4, 5, 6, 7].map((d) => `<button type="button" class="${sel.days.has(d) ? 'on' : ''}" aria-pressed="${sel.days.has(d)}" aria-label="${dayNameByIdx(d)}" data-k="day" data-v="${d}">${DAY_INITIALS[d - 1]}</button>`).join('')}</div>
    ${steppers(DAY, sel.t, W.minDur, (k) => `data-k="step" data-v="${k}"`)}
    <p class="lbl bold">Desde la semana del</p><div class="hr-list">${[0, 1, 2, 3].map((k) => { const d = addDays(mon, k * 7); return chip(weekTitle(d), d === sel.from, `data-k="from" data-v="${d}"`); }).join('')}</div>
    <p class="lbl bold">Durante</p><div class="hr-list">${WHILE.map(([v, l]) => chip(l, sel.w === v, `data-k="weeks" data-v="${v}"`)).join('')}</div>
    <p class="lbl bold">Pago</p><div class="hr-list">${Object.entries(W.payPlans).map(([k, l]) => chip(l, sel.pay === k, `data-k="pay" data-v="${k}"`)).join('')}</div><p class="xs muted" style="margin-top:6px">${PAY_WHEN[sel.pay]}</p>
    <button type="button" class="wk-opt" data-k="more" aria-expanded="${sel.more}"><span>${esc(cap(tasksPhrase(sel.tasks)))}${W.homes.length > 1 ? ` · ${esc(W.homes.find((h) => h.id === sel.home)?.name || '')}` : ''}</span><b class="small">${sel.more ? 'Listo' : 'Cambiar'}</b></button>
    ${sel.more ? `<div class="wk-more">${W.homes.length > 1 ? `<p class="lbl bold">Casa</p><div class="hr-list">${W.homes.map((h) => chip(h.name, h.id === sel.home, `data-k="home" data-v="${h.id}" ${h.covered ? '' : 'disabled'}`)).join('')}</div>` : ''}<p class="lbl bold">Tareas</p><div class="hr-list">${TASKS.filter((t) => W.offers.includes(t.id)).map((t) => chip(t.short, sel.tasks.includes(t.id), `data-k="task" data-v="${t.id}"`)).join('')}</div>${client ? '' : priceFields(sel, W)}</div>` : ''}
    <div class="wk-foot"><div aria-live="polite">${!sel.days.size ? '<p class="small muted">Elige al menos un día.</p>' : !P ? '<p class="small muted">Mirando la agenda…</p>' : P.error ? `<div class="note bad" role="alert">${icon('alert')}<div>${esc(P.error)}</div></div>` : `<p class="bold">${esc(cap(daysLabel([...sel.days].sort())))}, ${span(sel.t)}</p>
      <p class="small">${esc(who)} ${client ? 'puede' : 'puedes'} ${P.per.filter((x) => x.ok).length} de ${P.per.length} fechas${each(P) ? ` · ${money(each(P))} cada visita` : ''}</p>
      ${bad.length ? `<ul class="rel-list">${bad.slice(0, 6).map((x) => `<li class="row between fx-bad"><span class="small">${esc(fmtDayNum(x.date))}</span>${sel.skip.has(x.date) ? '<span class="small muted">Esa no</span>' : `<button type="button" class="hr-chip" data-k="skip" data-v="${x.date}">Saltar</button>`}</li>`).join('')}</ul>${left.length > 1 ? `<button type="button" class="link-btn" data-k="skipAll">Saltar las ${left.length}</button>` : ''}` : ''}`}</div>
      <button type="button" class="btn primary block" data-k="send" ${!P || P.error || left.length || n < 1 || !sel.days.size || sel.busy ? 'disabled' : ''}>Enviar a ${esc(name)}</button></div>`;
  };
  const p = panel(html(), { label: 'Días fijos' }), pn = p.el.querySelector('.panel');
  pn.classList.add('week');
  const paint = (f) => { const y = pn.scrollTop; pn.innerHTML = html(); pn.scrollTop = y; if (f) pn.querySelector(f)?.focus({ preventScroll: true }); };
  let turn = 0;
  const check = async (f) => {
    const mine = ++turn; sel.plan = null; sel.skip = new Set(); paint(f);
    if (!sel.days.size) return;
    let plan;
    try { const m = await api(`/profiles/${W.profileId}/match`, { method: 'POST', body: { spec: { ...spec(), removed: [] }, tasks: sel.tasks, zoneId: W.zoneId } }); plan = { per: m.per, price: m.price }; }
    catch (e) { plan = { per: [], error: e.message }; }
    if (mine !== turn) return;
    sel.plan = plan; paint(f);
  };
  pn.addEventListener('input', (e) => { const k = e.target.dataset.wi; if (k) sel[k] = e.target.value; });
  pn.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-k]'); if (!b || b.disabled) return;
    const k = b.dataset.k, v = b.dataset.v, f = `[data-k="${k}"]${v ? `[data-v="${v}"]` : ''}`;
    if (k === 'day') { const n = Number(v); if (sel.days.has(n)) sel.days.delete(n); else sel.days.add(n); return check(f); }
    if (k === 'step') { sel.t = move(DAY, sel.t, W.minDur, v); return check(f); }
    if (k === 'from') { sel.from = v; return check(f); }
    if (k === 'weeks') { sel.w = v; return check(f); }
    if (k === 'home') { W = await api(`/conversations/${conv}/week?home=${v}`); sel.home = v; return check(f); }
    if (k === 'task') { sel.tasks = sel.tasks.includes(v) ? (sel.tasks.length > 1 ? sel.tasks.filter((x) => x !== v) : sel.tasks) : [...sel.tasks, v]; return check(f); }
    if (k === 'pay') { sel.pay = v; return paint(f); }
    if (k === 'more') { sel.more = !sel.more; return paint(f); }
    if (k === 'skip') { sel.skip.add(v); return paint(); }
    if (k === 'skipAll') { sel.plan.per.filter((x) => !x.ok).forEach((x) => sel.skip.add(x.date)); return paint('[data-k=send]'); }
    if (k === 'send') {
      sel.busy = true; paint();
      const body = { spec: spec(), tasks: sel.tasks, payPlan: sel.pay, homeId: sel.home || undefined, ...(client ? {} : prices(sel)) };
      try {
        const r = await api(`/conversations/${conv}/proposals`, { method: 'POST', body });
        p.close();
        if (['pago_fallido', 'pendiente_pago'].includes(r.request.status)) return navigate(`/solicitudes/${r.request.id}`);
        toast(`Enviado a ${name}`); rerender();
      } catch (err) {
        sel.busy = false;
        if (err.data?.step) { store.sset('ch.booking', { profileId: W.profileId, spec: body.spec, tasks: sel.tasks, priorities: [], details: {}, zoneId: W.zoneId, homeId: sel.home || undefined, payPlan: sel.pay, key: uidLocal(), from: 'chat' }); p.close(); return navigate(err.data.step === 'hogar' || !sel.home ? '/reservar/hogar' : '/reservar/resumen'); }
        sel.plan = { ...sel.plan, error: err.message }; paint();
      }
    }
  });
  check();
  return p;
}
// Precio de una propuesta hecha por quien trabaja: por defecto, su tarifa. El hogar siempre ve el total.
export const priceFields = (st, W) => { const f = (k, l, ph) => `<label class="field"><span class="lbl">${l}</span><input class="input num" inputmode="decimal" data-wi="${k}" placeholder="${esc(ph)}" value="${esc(st[k])}"/></label>`; return `<div class="wk-price">${f('rate', 'Precio por hora', money(W.rateCents))}${f('fixed', 'O precio por visita', '—')}${f('extra', 'Suplemento', '0 €')}</div>`; };
export const prices = (st) => { const c = (x) => { const n = Math.round(Number(String(x || '').replace(',', '.')) * 100); return n > 0 ? n : undefined; }; return { rateCents: c(st.fixed) ? undefined : c(st.rate), fixedCents: c(st.fixed), supplementCents: c(st.extra) }; };
act('fixedOpen', (el) => openFixed({ conv: el.dataset.conv, homeId: el.dataset.home || null }));
