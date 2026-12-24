// Organizar una semana entre las dos personas: se tocan las horas libres, se ve el total y se propone.
// El mismo panel sirve para proponer visitas, repetir la semana pasada, responder con otras horas y
// mover o dividir una visita. Las horas y los importes los da siempre el servidor.
import { route, act, api, navigate, rerender, S, store, esc, icon, money, toast, panel, uidLocal } from '../core.js';
import { fmtTime, fmtDayNum, fmtDateLong, fmtDateShort, durLabel, addDays, weekday, mondayOf, monthName, cap, dayNameByIdx } from '../shared/time.js';
import { TASKS, tasksPhrase } from '../shared/catalog.js';
import { bestRange, startIn, rangeOf, steppers, move, span, rangeText, chip } from './horas.js';
import { openFixed, priceFields, prices } from './fijas.js';

const sh = (m) => monthName(m).slice(0, 3);
export function weekTitle(mon) {
  const sun = addDays(mon, 6), [, m1, d1] = mon.split('-').map(Number), [, m2, d2] = sun.split('-').map(Number);
  return m1 === m2 ? `${d1}–${d2} ${sh(m1)}` : `${d1} ${sh(m1)} – ${d2} ${sh(m2)}`;
}
export const dayTime = (s) => `${fmtDayNum(s.date)}, ${span(s)}`;
export const dayTimeShort = (s) => `${cap(dayNameByIdx(weekday(s.date))).slice(0, 3)} ${fmtDateShort(s.date)}, ${span(s)}`; // «Mié 6 ene, 09:00–12:00»
const hoursNum = (min) => String(min / 60).replace('.', ',');
const slotOf = ({ date, start, dur }) => ({ date, start, dur });
const byTime = (a, b) => a.date.localeCompare(b.date) || a.start - b.start;

// o: { conv, mode: 'propose' | 'counter' | 'move', from, repeat, preset, requestId, visit, replaces, split, pick, done }
export async function openWeek(o) {
  const mode = o.mode || 'propose';
  const weeks = new Map();
  const ignore = o.visit ? `&ignore=${[o.visit.id, ...(o.join ? [o.join.id] : [])].join(',')}` : '';
  const st = { from: o.from ? mondayOf(o.from) : null, sels: (o.preset || []).map(slotOf), at: null, note: '', more: false, quote: null, err: '', busy: false, home: null, tasks: null, pay: null, rate: '', fixed: '', extra: '', split: !!o.split, step: 'pick' };
  if (mode === 'move') { st.from = mondayOf(o.visit.date); st.sels = [{ ...slotOf(o.visit), dur: o.visit.dur + (o.join?.dur || 0) }]; st.at = 0; }
  else if (st.sels.length && !o.from) st.from = mondayOf([...st.sels].sort(byTime)[0].date);
  const load = async (from, force) => {
    if (from && weeks.has(from) && !force) return weeks.get(from);
    const w = await api(`/conversations/${o.conv}/week?${from ? `from=${from}` : ''}${ignore}${st.home ? `&home=${st.home}` : ''}`);
    weeks.set(w.from, w);
    return w;
  };
  let W;
  try { W = await load(st.from); } catch (e) { toast(e.message); return null; }
  st.from = W.from; st.home = W.homeId; st.tasks = [...W.tasks]; st.pay = W.payPlan;
  const client = W.role === 'client', other = client ? W.firstName : W.clientName;
  const dayOf = (date) => weeks.get(mondayOf(date))?.days.find((d) => d.date === date);
  const minDur = W.minDur;
  if (st.split) splitNow();

  function repeat() {
    const w = weeks.get(st.from), L = w.last;
    if (!L) return;
    const say = [];
    for (const s of L.slots) {
      if (s.have || st.sels.some((x) => x.date === s.date && x.start < s.start + s.dur && s.start < x.start + x.dur)) continue;
      if (s.ok) st.sels.push(slotOf(s));
      else if (s.alt) { st.sels.push(slotOf(s.alt)); say.push(`${cap(dayNameByIdx(weekday(s.date)))} a las ${fmtTime(s.start)} no puede${client ? '' : 's'}: a las ${fmtTime(s.alt.start)}.`); }
      else say.push(`${cap(dayNameByIdx(weekday(s.date)))} no puede${client ? '' : 's'}.`);
    }
    st.note = say.join(' '); st.at = null;
  }
  // Las visitas que ya tenía apuntadas de esa casa, para seguirlas aquí.
  function usual() {
    st.sels = W.usual.map(slotOf); st.at = null; st.from = mondayOf(st.sels[0].date);
    const weeks4 = new Set(st.sels.map((s) => mondayOf(s.date))).size;
    st.note = weeks4 > 1 ? `Las próximas ${weeks4} semanas.` : '';
  }
  function splitNow() {
    const s = st.sels[0], half = Math.max(minDur, Math.ceil(s.dur / 2 / 30) * 30);
    st.total = s.dur; st.split = true; st.sels = [{ ...s, dur: half }]; st.at = null; st.note = `Quedan ${durLabel(st.total - half)}. Toca otro día.`;
  }

  // ── Pintar
  const dayRow = (d) => {
    if (d.past) return '';
    const own = st.sels.map((s, i) => ({ ...s, i })).filter((s) => s.date === d.date);
    const free = d.free.filter((f) => !own.some((s) => s.start < f.end && f.start < s.start + s.dur));
    const has = d.visits.filter((v) => v.id !== o.visit?.id && v.id !== o.join?.id);
    const cell = [
      ...has.map((v) => `<span class="wk-has">${icon('check', 'sm')}${span(v)}</span>`),
      ...d.waiting.filter((x) => x.requestId !== o.requestId).map((x) => `<span class="wk-wait">${span(x)} · ${x.mine ? 'esperando' : 'te toca'}</span>`),
      ...own.map((s) => `<button type="button" class="hr-chip on" data-w="edit" data-v="${s.i}" aria-pressed="true" aria-label="${esc(`${cap(fmtDateLong(s.date))}, ${span(s)}, elegido`)}">${span(s)}</button>`),
      ...free.map((f) => `<button type="button" class="hr-chip" data-w="add" data-d="${d.date}" data-v="${f.start}" aria-label="${esc(`${cap(fmtDateLong(d.date))}, libre de ${rangeText(f)}`)}">${rangeText(f)}</button>`),
    ].join('');
    const s = st.at != null && st.sels[st.at]?.date === d.date ? st.sels[st.at] : null;
    const edit = s ? `<div class="wk-edit">${rangeOf(d.free, s) ? steppers(d.free, s, minDur, (k) => `data-w="step" data-v="${k}"`) : `<p class="small">${icon('alert', 'sm')} Esa hora ya no está libre.</p>`}${mode === 'move' && !st.split ? '' : `<button type="button" class="link-btn" data-w="del">Quitar</button>`}</div>` : '';
    return `<li class="wk-day"><div class="wk-line"><span class="wk-dl"><b>${dayNameByIdx(weekday(d.date)).slice(0, 3)}</b>${Number(d.date.slice(8))}</span><div class="wk-cells">${cell || `<span class="small muted">${d.works ? 'Completo' : client ? 'No trabaja' : 'No trabajas'}</span>`}</div></div>${edit}</li>`;
  };
  const sum = () => st.sels.reduce((a, s) => a + s.dur, 0);
  const targetHtml = (w) => {
    if (!w.target || mode === 'move') return '';
    const T = w.target, inT = st.sels.filter((s) => (T.unit === 'mes' ? s.date.slice(0, 7) === w.from.slice(0, 7) : mondayOf(s.date) === w.from)).reduce((a, s) => a + s.dur, 0);
    const n = T.done + inT;
    return `<div class="wk-goal"><p class="small"><b>${hoursNum(n)} de ${hoursNum(T.minutes)} h</b> ${T.unit === 'mes' ? 'este mes' : 'esta semana'}${n < T.minutes ? ` · faltan ${hoursNum(T.minutes - n)}` : ''}</p><span class="wk-bar2"><i style="width:${Math.min(100, (n / T.minutes) * 100)}%"></i></span></div>`;
  };
  const moreHtml = () => {
    const tasks = TASKS.filter((t) => W.offers.includes(t.id));
    return `<div class="wk-more">
      ${W.homes.length > 1 ? `<p class="lbl bold">Dónde</p><div class="hr-list">${W.homes.map((h) => chip(h.name, h.id === st.home, `data-w="home" data-v="${h.id}" ${h.covered ? '' : 'disabled'}`)).join('')}</div>` : ''}
      <p class="lbl bold">Tareas</p><div class="hr-list">${tasks.map((t) => chip(t.short, st.tasks.includes(t.id), `data-w="task" data-v="${t.id}"`)).join('')}</div>
      ${W.direct ? '' : `<p class="lbl bold">Pago</p><div class="hr-list">${Object.entries(W.payPlans).map(([k, l]) => chip(l, k === st.pay, `data-w="pay" data-v="${k}"`)).join('')}</div>`}
      ${client ? '' : priceFields(st, W)}</div>`;
  };
  const totalHtml = () => {
    const n = st.sels.length;
    if (!n) return `<p class="small muted">${mode === 'move' ? '' : client ? `Toca las horas en las que quieres que venga ${esc(other)}.` : 'Toca las horas que quieres proponer.'}</p>`;
    if (mode === 'move') {
      const q = st.quote, same = !o.join && !st.split && n === 1 && st.sels[0].date === o.visit.date && st.sels[0].start === o.visit.start && st.sels[0].dur === o.visit.dur;
      return `<p class="small">Ahora: <s>${esc(dayTime(o.visit))}</s>${o.join ? ` y <s>${esc(dayTime(o.join))}</s>` : ''}</p><p class="bold">${st.sels.map((s) => esc(dayTime(s))).join('<br>')}</p>${same || !q ? '' : `<p class="small muted">${q.after === q.before ? 'El precio se mantiene.' : `Antes ${money(q.before)} · Ahora <b>${money(q.after)}</b>`}</p>`}`;
    }
    const q = st.quote;
    return `<div class="wk-sum"><span>${n === 1 ? '1 visita' : `${n} visitas`} · ${durLabel(sum())}</span><b class="num">${q ? money(q.total) : '…'}</b></div>${q ? `<p class="xs muted">${W.direct ? `${money(W.rateCents)} la hora` : client ? `${money(q.service)} + ${money(q.fee)} de gestión` : 'Lo que recibirás'}</p>` : ''}`;
  };
  const label = () => {
    if (mode === 'move') return 'Proponer cambio';
    if (mode === 'counter') return 'Enviar cambios';
    const n = st.sels.length;
    return n <= 1 ? 'Proponer visita' : st.sels.every((s) => mondayOf(s.date) === mondayOf(st.sels[0].date)) ? 'Proponer semana' : `Proponer ${n} visitas`;
  };
  const html = () => {
    const w = weeks.get(st.from);
    const title = mode === 'move' ? (o.join ? 'Juntar dos visitas' : st.split ? 'Dividir la visita' : 'Cambiar la visita') : mode === 'counter' ? 'Cambiar la propuesta' : client ? `Semana con ${other}` : `Semana de ${other}`;
    const canRepeat = mode === 'propose' && w?.last?.slots.some((s) => !s.have) && !st.sels.length;
    const first = mondayOf(W.today);
    const days = w ? w.days.map(dayRow).join('') : '';
    return `<div class="wk-head"><h2>${esc(title)}</h2><button type="button" class="icon-btn" data-close aria-label="Cerrar">${icon('close')}</button></div>
    <div class="avcal-h"><button type="button" class="icon-btn" data-w="week" data-v="-7" ${st.from > first ? '' : 'disabled'} aria-label="Semana anterior">${icon('back')}</button><b aria-live="polite">${esc(weekTitle(st.from))}</b><button type="button" class="icon-btn" data-w="week" data-v="7" ${st.from < addDays(first, 84) ? '' : 'disabled'} aria-label="Semana siguiente" style="transform:scaleX(-1)">${icon('back')}</button></div>
    ${!w ? '<p class="small muted">Cargando…</p>' : `${targetHtml(w)}${mode === 'propose' && W.usual && !st.sels.length ? `<button type="button" class="btn soft block" data-w="usual">${icon('calendar', 'sm')} Poner las visitas de siempre</button>` : canRepeat ? `<button type="button" class="btn soft block" data-w="repeat">${icon('swap', 'sm')} Repetir la semana pasada</button>` : ''}${st.note ? `<p class="small wk-note" role="status">${esc(st.note)}</p>` : ''}
    <ul class="wk-days">${days || '<li class="small muted" style="padding:12px 0">Esta semana ya ha pasado.</li>'}</ul>`}
    ${mode === 'move' && !o.join && !st.split && o.visit.dur >= 2 * minDur ? `<button type="button" class="link-btn" data-w="split">Dividir en dos visitas</button>` : ''}
    ${mode === 'propose' ? `<button type="button" class="wk-opt" data-w="more" aria-expanded="${st.more}"><span>${esc(cap(tasksPhrase(st.tasks)))}${W.homes.length > 1 ? ` · ${esc(W.homes.find((h) => h.id === st.home)?.name || '')}` : ''}${W.direct ? '' : `<br><span class="xs muted">Pago: ${esc(W.payPlans[st.pay].toLowerCase())}</span>`}</span><b class="small">${st.more ? 'Listo' : 'Cambiar'}</b></button>${st.more ? moreHtml() : ''}<button type="button" class="link-btn" data-w="fixed">Siempre los mismos días</button>${w && !w.skip && !st.sels.length && !w.weekVisits && !w.days.some((d) => d.waiting.length) && W.known ? '<br><button type="button" class="link-btn" data-w="skip">Esta semana no</button>' : ''}` : ''}
    <div class="wk-foot">${st.err ? `<div class="note bad" role="alert">${icon('alert')}<div>${esc(st.err)}</div></div>` : ''}<div aria-live="polite">${totalHtml()}</div>
      <button type="button" class="btn primary block" data-w="send" ${st.sels.length && !st.busy && !st.err && st.quote && (!st.split || st.sels.length === 2) ? '' : 'disabled'}>${label()}</button>
      <p class="xs muted center">${mode === 'move' ? `Sigue como estaba hasta que ${esc(other)} acepte.` : client && !W.direct ? `${esc(other)} tiene que aceptar. Hasta entonces no se cobra nada.` : `${esc(other)} tiene que aceptar.`}</p></div>`;
  };
  const p = panel(html(), { label: 'Elegir días y horas' });
  const pn = p.el.querySelector('.panel');
  pn.classList.add('week');
  const paint = (focus) => { const y = pn.scrollTop; pn.innerHTML = html(); pn.scrollTop = y; if (focus) pn.querySelector(focus)?.focus({ preventScroll: true }); };

  // ── Importe y comprobación: siempre del servidor
  const body = () => {
    const slots = [...st.sels].sort(byTime).map(slotOf);
    if (mode === 'counter') return [`/requests/${o.requestId}/counter`, { slots }];
    if (mode === 'move') return ['/changes', { items: [{ visitId: o.visit.id, ...slots[0], ...(st.split && slots[1] ? { extra: slots[1] } : {}), ...(o.join ? { join: o.join.id } : {}) }], replaces: o.replaces }];
    return [`/conversations/${o.conv}/proposals`, { spec: { type: 'list', slots }, tasks: st.tasks, homeId: st.home || undefined, payPlan: st.pay, ...(client ? {} : prices(st)) }];
  };
  let turn = 0;
  const price = async () => {
    const mine = ++turn;
    st.err = ''; st.quote = null;
    if (!st.sels.length) return paint();
    const [url, b] = body();
    try {
      const r = (await api(url, { method: 'POST', body: { ...b, preview: true } })).preview;
      if (mine !== turn) return;
      if (mode === 'move') { const bad = r.items.filter((x) => !x.ok); st.quote = { before: r.beforeMine, after: r.afterMine }; if (bad.length) st.err = bad[0].reasons.join('. '); }
      else { const v = r.version; const fee = client ? v.slots.reduce((a, s) => a + (s.breakdown.fee || 0) + (s.breakdown.feeTax || 0) - (s.breakdown.discount || 0), 0) : 0; st.quote = { total: client ? v.totalCents : v.proTotalCents, service: v.totalCents - fee, fee }; }
    } catch (e) { if (mine !== turn) return; st.err = e.message; }
    paint(st.focus); st.focus = null;
  };
  const changed = (focus) => { st.focus = focus; st.quote = null; paint(focus); price(); };

  async function send() {
    st.busy = true; paint();
    const [url, b] = body();
    try {
      const r = await api(url, { method: 'POST', body: b });
      p.close();
      if (r.request && ['pago_fallido', 'pendiente_pago'].includes(r.request.status)) return navigate(`/solicitudes/${r.request.id}`);
      toast(`Enviado a ${other}`);
      if (o.done) o.done(r); else rerender();
    } catch (e) {
      st.busy = false;
      if (e.data?.step) { // falta la dirección o la tarjeta: se sigue por la reserva sin perder lo elegido
        store.sset('ch.booking', { profileId: W.profileId, spec: b.spec, tasks: st.tasks, priorities: [], details: {}, zoneId: W.zoneId, homeId: st.home || undefined, payPlan: st.pay, key: uidLocal(), from: 'chat' });
        p.close(); return navigate(e.data.step === 'hogar' || !st.home ? '/reservar/hogar' : '/reservar/resumen');
      }
      st.err = e.message; paint();
    }
  }
  // Una visita que se repite: ¿solo esta, las siguientes o las que elija?
  async function scope() {
    const r = (await api(`/requests/${o.visit.requestId}`)).request;
    const later = r.visits.filter((v) => v.status === 'confirmada' && v.id !== o.visit.id && v.date > o.visit.date);
    const sib = later.filter((v) => weekday(v.date) === weekday(o.visit.date));
    if (o.join || st.split || !sib.length || o.replaces) return send();
    const s = st.sels[0], shiftDays = Math.round((Date.parse(s.date) - Date.parse(o.visit.date)) / 86400000);
    const all = [o.visit, ...later].sort(byTime);
    const base = { shiftDays, start: s.start, dur: s.dur };
    let picked = new Set([o.visit.id]);
    const ask = () => { pn.innerHTML = `<h2>¿Qué visitas quieres cambiar?</h2><div class="stack" style="margin-top:12px"><button type="button" class="btn secondary block" data-sc="one">Solo esta</button><button type="button" class="btn secondary block" data-sc="next">Esta y las siguientes</button><button type="button" class="btn secondary block" data-sc="some">Elegir fechas</button><button type="button" class="btn ghost block" data-sc="back">Volver</button></div>`; pn.querySelector('button').focus(); };
    const some = () => { pn.innerHTML = `<h2>Elige las fechas</h2><div style="margin-top:8px">${all.map((v) => `<label class="check"><input type="checkbox" value="${v.id}" ${picked.has(v.id) ? 'checked' : ''}/> <span>${esc(dayTime(v))}</span></label>`).join('')}</div><button type="button" class="btn primary block" data-sc="ok" style="margin-top:12px">Seguir</button><button type="button" class="btn ghost block" data-sc="ask">Volver</button>`; };
    const go = async (ids, sure) => {
      try {
        const pv = (await api('/changes', { method: 'POST', body: { ...base, visitIds: ids, preview: true } })).preview;
        const bad = pv.items.filter((x) => !x.ok), good = pv.items.filter((x) => x.ok).map((x) => x.visitId);
        if (bad.length && !sure) {
          pn.innerHTML = `<h2>${bad.length === 1 ? 'Una fecha no puede ser' : `${bad.length} fechas no pueden ser`}</h2><ul class="rel-list">${bad.map((x) => `<li class="rel-v"><b class="small">${esc(dayTime(x.to))}</b><br><span class="small muted">${esc(x.reasons[0])}</span></li>`).join('')}</ul><p class="small" style="margin-top:8px">Esas se quedan como están.</p>${good.length ? `<button type="button" class="btn primary block" data-sc="rest" style="margin-top:12px">Cambiar ${good.length === 1 ? 'la otra' : `las otras ${good.length}`}</button>` : ''}<button type="button" class="btn ghost block" data-sc="back">Volver</button>`;
          picked = new Set(good); return;
        }
        const res = await api('/changes', { method: 'POST', body: { ...base, visitIds: ids } });
        p.close(); toast(`Enviado a ${other}`); if (o.done) o.done(res); else rerender();
      } catch (e) { toast(e.message); }
    };
    ask();
    pn.onclick = (e) => {
      const b = e.target.closest('[data-sc]'); if (!b) return;
      const k = b.dataset.sc;
      if (k === 'one') { pn.onclick = null; return send(); }
      if (k === 'next') return go([o.visit.id, ...sib.map((v) => v.id)]);
      if (k === 'some') return some();
      if (k === 'ok') { const ids = [...pn.querySelectorAll('input:checked')].map((x) => x.value); picked = new Set(ids); return ids.length ? go(ids) : toast('Elige al menos una'); }
      if (k === 'rest') return go([...picked], true);
      if (k === 'ask') return ask();
      pn.onclick = null; paint();
    };
  }
  pn.addEventListener('input', (e) => { const k = e.target.dataset.wi; if (!k) return; st[k] = e.target.value; clearTimeout(st.t); st.t = setTimeout(price, 600); st.focus = `[data-wi=${k}]`; });
  pn.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-w]'); if (!b || b.disabled) return;
    const k = b.dataset.w, v = b.dataset.v;
    if (k === 'week') { st.from = addDays(st.from, Number(v)); st.at = null; if (!st.split) st.note = ''; paint(); try { await load(st.from); } catch (err) { toast(err.message); } return paint(`[data-w=week][data-v="${v}"]`); }
    if (k === 'add') {
      const d = dayOf(b.dataset.d), f = d.free.find((x) => x.start === Number(v)); if (!f) return;
      const one = mode === 'move' && !st.split;
      const want = st.split ? st.total - st.sels[0].dur : one ? o.visit.dur + (o.join?.dur || 0) : st.sels.at(-1)?.dur || W.usualDur;
      const s = { date: d.date, ...startIn(f, want, minDur) };
      if (one) st.sels = [s]; else if (st.split) st.sels = [st.sels[0], s]; else st.sels.push(s);
      st.at = st.sels.length - 1; st.note = '';
      return changed(`[data-w=edit][data-v="${st.at}"]`);
    }
    if (k === 'edit') { st.at = st.at === Number(v) ? null : Number(v); return paint(`[data-w=edit][data-v="${v}"]`); }
    if (k === 'step') { const s = st.sels[st.at]; st.sels[st.at] = { ...s, ...move(dayOf(s.date).free, s, minDur, v) }; return changed(`[data-w=step][data-v="${v}"]`); }
    if (k === 'del') { st.sels.splice(st.at, 1); st.at = null; return changed(); }
    if (k === 'repeat') { repeat(); return changed(); }
    if (k === 'usual') { usual(); return changed(); }
    if (k === 'split') { splitNow(); return changed(); }
    if (k === 'skip') { try { await api(`/conversations/${o.conv}/skip`, { method: 'POST', body: { from: st.from } }); p.close(); toast(`Avisado. Esa semana no hay visita.`); rerender(); } catch (err) { toast(err.message); } return; }
    if (k === 'fixed') { p.close(); return openFixed({ conv: o.conv, homeId: client ? st.home : null }); }
    if (k === 'more') { st.more = !st.more; return paint('[data-w=more]'); }
    if (k === 'home') { st.home = v; weeks.clear(); paint(); W = { ...W, ...(await load(st.from)) }; return changed(`[data-w=home][data-v="${v}"]`); }
    if (k === 'task') { st.tasks = st.tasks.includes(v) ? (st.tasks.length > 1 ? st.tasks.filter((x) => x !== v) : st.tasks) : [...st.tasks, v]; return changed(`[data-w=task][data-v="${v}"]`); }
    if (k === 'pay') { st.pay = v; return changed(`[data-w=pay][data-v="${v}"]`); }
    if (k === 'send') return mode === 'move' ? scope() : send();
  });
  if (o.repeat) repeat();
  if (o.usual && W.usual) usual();
  if (o.pick) { const d = dayOf(o.pick.date), f = d && (d.free.find((x) => x.start <= o.pick.start && o.pick.start < x.end) || bestRange(d.free, W.usualDur)); if (f) { const s0 = o.pick.start ?? f.start; st.sels = [{ date: d.date, ...(s0 >= f.start && s0 + minDur <= f.end ? { start: s0, dur: Math.max(minDur, Math.min(W.usualDur, f.end - s0)) } : startIn(f, W.usualDur, minDur)) }]; st.at = 0; } }
  if (st.sels.length) { const need = [...new Set(st.sels.map((s) => mondayOf(s.date)))]; await Promise.all(need.map((m) => load(m).catch(() => null))); changed(); }
  else paint();
  return p;
}

// Cambiar o dividir una visita desde cualquier sitio: solo hace falta saber cuál es.
export async function openMove({ requestId, visitId, split = false, join = null, replaces, done }) {
  const r = (await api(`/requests/${requestId}`)).request;
  const v = r.visits.find((x) => x.id === visitId);
  if (!v || v.status !== 'confirmada') return toast('Esa visita ya no se puede cambiar');
  if (join) { // la primera de las dos es la que se queda y se alarga
    const o = (await api(`/visits/${join}`)).visit, [a, b] = [{ ...v, requestId }, o].sort(byTime);
    return openWeek({ conv: r.conversationId, mode: 'move', visit: a, join: b, done });
  }
  return openWeek({ conv: r.conversationId, mode: 'move', visit: { ...v, requestId }, split, replaces, done });
}
act('weekMove', (el) => openMove({ requestId: el.dataset.req, visitId: el.dataset.v, split: !!el.dataset.split }));
act('weekUsual', (el) => openWeek({ conv: el.dataset.conv, usual: true }));
act('weekOpen', (el) => openWeek({ conv: el.dataset.conv, from: el.dataset.from || undefined, repeat: !!el.dataset.repeat }));

// Enlaces de fuera del chat (avisos, agenda, relación): abren la conversación con el panel ya puesto.
route('/organizar/:rel', async ({ params, query }) => {
  if (!S.me) { navigate('/acceso'); return { body: '' }; }
  const { conversationId } = await api(`/relations/${encodeURIComponent(params.rel)}/chat`, { method: 'POST' });
  navigate(`/mensajes/${conversationId}?semana=${query.semana || 1}`, { replace: true });
  return { body: '' };
});
