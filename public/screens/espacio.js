// El espacio de las dos personas: Calendario, Tareas y Pagos, con el chat al lado. Son vistas de los mismos
// datos (visitas, plan de tareas y pagos): cambiar algo aquí lo cambia en el chat y en las dos agendas.
import { route, act, api, navigate, rerender, S, esc, icon, money, toast, panel } from '../core.js';
import { fmtTime, fmtDayNum, fmtDateLong, fmtDateShort, durShort, durLabel, addDays, weekday, mondayOf, monthName, cap, DAY_INITIALS } from '../shared/time.js';
import { openWeek, weekTitle } from './semana.js';
import { openFixed } from './fijas.js';
import { chip } from './horas.js';
import { howText } from './casa.js';
import { payFoot, payDays } from './pagar.js';

const enc = encodeURIComponent;
const plural = (n, a = 'visita', b = 'visitas') => `${n} ${n === 1 ? a : b}`;
export function relNav(id, on, conv) {
  const L = [['', 'Resumen'], ['calendario', 'Calendario'], ['tareas', 'Tareas'], ['pagos', 'Pagos']];
  return `<nav class="chat-links rel-nav" aria-label="Relación">${conv ? `<a href="/mensajes/${conv}">Chat</a>` : ''}${L.map(([k, l]) => `<a href="/relacion/${enc(id)}${k ? `/${k}` : ''}" ${on === k ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;
}

// ───────── Calendario ─────────
const shift = (m, n) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };
const ST = { completada: 'Hecha', en_curso: 'Ahora', pendiente_cierre: 'Por confirmar', pausada: 'En pausa', incidencia: 'En revisión' };
route('/relacion/:id/calendario', async ({ params, query }) => {
  if (!S.me) { navigate('/acceso'); return { body: '' }; }
  const M = await api(`/relations/${enc(params.id)}/month${query.mes ? `?month=${enc(query.mes)}` : ''}`);
  const client = M.role === 'client', other = client ? M.firstName : M.clientName, first = `${M.month}-01`;
  const self = `/relacion/${enc(M.id)}/calendario`, q = (m, d) => `${self}?mes=${m}${d ? `&dia=${d}` : ''}`;
  const on = (d) => M.visits.filter((v) => v.date === d), wait = (d) => M.waiting.filter((v) => v.date === d), away = (d) => M.away.some((a) => a.from <= d && d <= a.until);
  const next = M.visits.find((v) => v.date >= M.today) || M.waiting.find((v) => v.date >= M.today);
  const sel = /^\d{4}-\d{2}-\d{2}$/.test(query.dia || '') && query.dia.startsWith(M.month) ? query.dia : next?.date || (M.today.startsWith(M.month) ? M.today : first);
  const cells = Array(weekday(first) - 1).fill('<span></span>');
  for (let d = first; d.startsWith(M.month); d = addDays(d, 1)) {
    const n = on(d).length, w = wait(d).length;
    cells.push(`<a class="rc-d ${n ? 'has' : ''} ${w && !n ? 'wait' : ''} ${d < M.today ? 'past' : ''} ${away(d) ? 'away' : ''} ${d === sel ? 'sel' : ''} ${d === M.today ? 'today' : ''}" ${d === sel ? 'aria-current="date"' : ''} href="${q(M.month, d)}" aria-label="${esc(`${cap(fmtDateLong(d))}: ${n ? plural(n) : w ? 'propuesta por responder' : away(d) ? 'vacaciones' : 'sin visitas'}`)}">${Number(d.slice(8))}</a>`);
  }
  const row = (v) => `<li class="ag-r v ${v.status === 'completada' ? 'done' : ''}"><a class="grow rc-a" href="/visitas/${v.id}"><b>${fmtTime(v.start)}–${fmtTime(v.start + v.dur)}</b>${v.home ? ` · ${esc(v.home)}` : ''}<br><span class="small muted">${v.changing ? 'Cambio por responder' : ST[v.status] || durShort(v.dur)}</span></a>${v.status === 'confirmada' && !v.changing ? `<button type="button" class="hr-chip" data-act="visitManage" data-req="${v.requestId}" data-v="${v.id}" data-role="${M.role}" data-dur="${v.dur}" data-label="${esc(`${cap(fmtDayNum(v.date))}, ${fmtTime(v.start)}–${fmtTime(v.start + v.dur)}`)}">Cambiar</button>` : ''}</li>`;
  const wrow = (v) => `<li><a class="ag-r wait" href="/mensajes/${M.conversationId}"><span class="grow"><b>${fmtTime(v.start)}–${fmtTime(v.start + v.dur)}</b><br><span class="small muted">${v.mine ? `Esperando a ${esc(other)}` : 'Te toca responder'}</span></span>${icon('chev', 'sm')}</a></li>`;
  const list = [...on(sel).map(row), ...wait(sel).map(wrow)].join('');
  const total = M.visits.reduce((a, v) => a + (v.status === 'pausada' ? 0 : v.dur), 0), n = M.visits.filter((v) => v.status !== 'pausada').length;
  const [y, m] = M.month.split('-').map(Number);
  const body = `${relNav(M.id, 'calendario', M.conversationId)}<div class="pad section">
    <div class="row between"><a class="icon-btn" href="${q(shift(M.month, -1))}" aria-label="Mes anterior">${icon('back')}</a><b>${cap(monthName(m))} ${y}</b><a class="icon-btn" href="${q(shift(M.month, 1))}" aria-label="Mes siguiente" style="transform:scaleX(-1)">${icon('back')}</a></div>
    <p class="ag-sum center">${n ? `<b>${plural(n)}</b> · ${durShort(total)}` : 'Sin visitas este mes'}</p>
    <div class="rc-g">${DAY_INITIALS.map((x) => `<span class="rc-h" aria-hidden="true">${x}</span>`).join('')}${cells.join('')}</div>
    <h2 class="h3" style="margin-top:18px">${esc(cap(fmtDateLong(sel)))}</h2>
    ${list ? `<ul class="rc-l">${list}</ul>` : `<p class="small muted" style="margin-top:4px">${away(sel) ? (client ? `${esc(other)} no está.` : 'Estás de vacaciones.') : 'Sin visitas.'}</p>`}
    ${sel >= M.today && !away(sel) ? `<button type="button" class="btn secondary block" style="margin-top:12px" data-act="weekOpen" data-conv="${M.conversationId}" data-from="${sel}">${icon('plus', 'sm')} Añadir visita</button>` : ''}
    <button type="button" class="list-item wk-pick" style="margin-top:14px" data-act="fixedOpen" data-conv="${M.conversationId}">${icon('repeat')}<span class="grow">Días fijos</span>${icon('chev', 'sm')}</button></div>`;
  return { title: client ? `Con ${M.firstName}` : M.place, body, backTo: `/mensajes/${M.conversationId}` };
});

// ───────── Pagos ─────────
const PAY = { pagada: 'Pagada', efectivo: 'Efectivo', efectivo_por_confirmar: 'Efectivo por confirmar', devuelta: 'Devuelta', cancelada: 'Cancelada', prevista: 'Prevista', por_confirmar: 'Por confirmar', pendiente: 'Por cobrar', fallido: 'No se ha podido cobrar', revision: 'En revisión' };
const PLAN = { visita: 'Después de cada visita', semana: 'Cada semana, el viernes', quincena: 'Cada dos semanas, en viernes', mes: 'Cada mes, el último día' };
route('/relacion/:id/pagos', async ({ params }) => {
  if (!S.me) { navigate('/acceso'); return { body: '' }; }
  const [P, { relation: R }] = await Promise.all([api(`/relations/${enc(params.id)}/payments`), api(`/relations/${enc(params.id)}`)]);
  const D = P.direct ? await api(`/relations/${enc(params.id)}/due`) : null;
  const client = P.role === 'client', mon = mondayOf(P.today), other = client ? P.firstName : P.clientName;
  const stOf = (v) => (!v.direct ? PAY[v.state] || v.state : v.state === 'efectivo' ? `Pagada ${howText(v.how)}` : v.state === 'efectivo_por_confirmar' ? 'Pago por confirmar' : v.state === 'pendiente' ? 'Falta pagarla' : PAY[v.state] || v.state);
  const name = (g) => { if (g.plan === 'mes') return cap(monthName(Number(g.from.slice(5, 7)))); if (g.plan === 'quincena') return `${fmtDateShort(g.from)} – ${fmtDateShort(g.to)}`; const w = mondayOf(g.from); return w === mon ? 'Esta semana' : w === addDays(mon, 7) ? 'La próxima semana' : w === addDays(mon, -7) ? 'La semana pasada' : weekTitle(w); };
  const state = (g) => (g.state === 'fallido' ? 'No se ha podido cobrar' : g.state === 'pagado' ? (P.direct ? 'Pagado' : g.cashCents === g.cents && g.cents ? 'En efectivo' : 'Pagado') : g.state === 'previsto' ? 'Previsto' : P.direct ? (g.visits.some((v) => v.state === 'pendiente') ? 'Falta pagar' : g.visits.some((v) => v.state === 'efectivo_por_confirmar') ? 'Por confirmar' : 'Previsto') : g.chargeOn ? `Se cobra el ${fmtDateShort(g.chargeOn)}` : 'Por confirmar');
  const card = (g, open) => `<details class="pay-c" ${open ? 'open' : ''}><summary><span class="grow"><b>${esc(name(g))}</b><br><span class="small muted">${plural(g.count)} · ${durShort(g.minutes)}</span></span><span class="pay-r"><b class="num">${money(g.cents)}</b><br><span class="small ${g.state === 'fallido' ? 'bold' : 'muted'}">${esc(state(g))}</span></span></summary>
      <ul class="rel-list">${g.visits.map((v) => `<li class="rel-v"><a class="hist-a row between" style="gap:8px" href="/visitas/${v.id}"><span class="small">${esc(cap(fmtDayNum(v.date)))} · ${durShort(v.dur)}<br><span class="muted">${stOf(v)}</span></span><span class="num">${money(v.cents)}</span></a></li>`).join('')}</ul>${client && g.feeCents ? `<p class="small muted" style="padding:8px 0">Servicio ${money(g.serviceCents)} · Gestión ${money(g.feeCents)}</p>` : ''}
      ${client && g.failed ? '<a class="btn primary block" href="/cuenta/pagos">Pagar ahora</a>' : ''}</details>`;
  const later = P.periods.filter((g) => !g.current && g.from > P.today), now = P.periods.filter((g) => g.current), old = P.periods.filter((g) => !g.current && g.from <= P.today);
  const sec = (t, l, open) => (l.length ? `<h2 class="h3 gap">${t}</h2>${l.map((g) => card(g, open)).join('')}` : '');
  const body = `${relNav(P.id, 'pagos', R.conversationId)}<div class="pad section">
    ${!D ? `<p>${icon('euroCircle', 'sm')} ${PLAN[P.payPlan]}</p>` : `${D.waiting.map((w) => `<div class="card pay-w" style="margin-bottom:12px"><p><b class="num">${money(w.cents)}</b> ${howText(w.how)}</p><p class="small muted">${esc(payDays(w.visits))}</p>${payFoot({ ...w, status: 'declarado' }, P.id, P.role, other)}</div>`).join('')}
    ${D.totalCents ? `<div class="card" style="margin-bottom:12px"><p class="xs muted bold">${client ? 'FALTA PAGAR' : 'TE DEBE'}</p><p class="h2 num">${money(D.totalCents)}</p><p class="small muted">${plural(D.visits.length)}</p><button type="button" class="btn primary block" style="margin-top:10px" data-act="payOpen" data-rel="${esc(P.id)}">${client ? 'Pagar' : 'Me ha pagado'}</button></div>` : ''}`}
    ${P.periods.length ? `${now.map((g) => card(g, true)).join('')}${sec('Más adelante', later.reverse())}${sec('Anteriores', old)}` : '<div class="empty"><p class="big">Todavía no hay pagos</p></div>'}
    <div class="gap">${client && P.direct ? '' : `<a class="list-item" href="${client ? '/cuenta/pagos' : '/profesional/ingresos'}">${icon('euro')}<span class="grow">${client ? 'Recibos y método de pago' : 'Todos mis ingresos'}</span>${icon('chev', 'sm')}</a>`}<a class="list-item" href="/resumen?como=${client ? 'hogar' : 'pro'}">${icon('file')}<span class="grow">Resumen del mes</span>${icon('chev', 'sm')}</a></div></div>`;
  return { title: client ? `Con ${P.firstName}` : P.place, body, backTo: R.conversationId ? `/mensajes/${R.conversationId}` : `/relacion/${enc(P.id)}` };
});

// ───────── Cómo os organizáis ─────────
// Se puede cambiar cuando se quiera, siempre que las dos partes digan que sí.
act('arrOpen', (el) => openArrangement(el.dataset.id));
export async function openArrangement(id) {
  const { relation: R } = await api(`/relations/${enc(id)}`), A = R.arrangement, other = R.role === 'client' ? R.profile.firstName : R.clientName;
  if (A.waiting) { panel(`<h2>Cómo os organizáis</h2><p>${esc(A.waiting.text)}</p><p class="small muted" style="margin-top:6px">${A.waiting.by === R.role ? `Esperando a ${esc(other)}.` : 'Te toca responder.'}</p><a class="btn primary block" style="margin-top:14px" data-close href="${R.conversationId ? `/mensajes/${R.conversationId}` : `/relacion/${enc(id)}/acuerdo`}">Ver en el chat</a>`, { label: 'Cómo os organizáis' }); return; }
  const st = { mode: A.mode, min: A.minutes || 8 * 60, busy: false };
  const lim = () => (st.mode === 'horas_mes' ? [120, 160 * 60, 120] : [120, 40 * 60, 60]);
  const html = () => `<h2>Cómo os organizáis</h2><p class="small muted">Las visitas ya confirmadas no cambian.</p><div role="radiogroup" aria-label="Cómo os organizáis">${Object.entries(A.modes).map(([k, m]) => `<button type="button" role="radio" aria-checked="${st.mode === k}" class="arr-o ${st.mode === k ? 'on' : ''}" data-m="${k}"><b>${esc(m.name)}</b>${m.text ? `<br><span class="small muted">${esc(m.text)}</span>` : ''}</button>${st.mode === k && m.hours ? `<div class="hs-c arr-h"><button type="button" data-h="-1" aria-label="Menos horas" ${st.min <= lim()[0] ? 'disabled' : ''}>${icon('minus', 'sm')}</button><b aria-live="polite">${durLabel(st.min)} ${k === 'horas_mes' ? 'al mes' : 'a la semana'}</b><button type="button" data-h="1" aria-label="Más horas" ${st.min >= lim()[1] ? 'disabled' : ''}>${icon('plus', 'sm')}</button></div>` : ''}`).join('')}</div>
    <button type="button" class="btn primary block" style="margin-top:14px" data-go ${!st.mode || st.busy || (st.mode === A.mode && (A.minutes || 0) === (A.modes[st.mode].hours ? st.min : 0)) ? 'disabled' : ''}>Proponer a ${esc(other)}</button>`;
  const p = panel(html(), { label: 'Cómo os organizáis' }), pn = p.el.querySelector('.panel');
  const paint = (f) => { pn.innerHTML = html(); pn.querySelector(f)?.focus({ preventScroll: true }); };
  pn.addEventListener('click', async (e) => {
    const m = e.target.closest('[data-m]'), h = e.target.closest('[data-h]');
    if (m) { if (st.mode !== m.dataset.m) { st.mode = m.dataset.m; st.min = A.mode === st.mode && A.minutes ? A.minutes : st.mode === 'horas_mes' ? 32 * 60 : 8 * 60; } return paint(`[data-m="${st.mode}"]`); }
    if (h && !h.disabled) { const [a, b, s] = lim(); st.min = Math.min(b, Math.max(a, st.min + Number(h.dataset.h) * s)); return paint(`[data-h="${h.dataset.h}"]`); }
    if (!e.target.closest('[data-go]') || st.busy) return;
    st.busy = true;
    try { await api(`/relations/${enc(id)}/terms`, { method: 'POST', body: { topic: 'organizacion', data: { mode: st.mode, ...(A.modes[st.mode].hours ? { minutes: st.min } : {}) } } }); p.close(); toast(`Enviado a ${other}`); rerender(); }
    catch (err) { st.busy = false; toast(err.message); }
  });
}

// ───────── Gestionar la contratación ─────────
// Separada de las visitas y de los pagos. Informa y lleva a donde toca; no tramita nada ni decide la situación de nadie.
route('/relacion/:id/contratacion', async ({ params }) => {
  if (!S.me) { navigate('/acceso'); return { body: '' }; }
  const { relation: R } = await api(`/relations/${enc(params.id)}`);
  const client = R.role === 'client', other = client ? R.profile.firstName : R.clientName;
  const one = (t, txt, extra = '') => `<details class="pay-c"><summary><b class="grow">${t}</b></summary><div class="small" style="padding-bottom:12px"><p>${txt}</p>${extra}</div></details>`;
  const only = R.places.other ? `<p style="margin-top:6px"><b>${R.places.home ? 'Para el local, la oficina o el piso turístico' : 'Aquí'} no vale el alta de empleada de hogar</b>: es solo para la casa donde se vive. Pregunta a una asesoría.</p>` : '';
  const guide = only + (!R.places.home ? '' : `<a class="btn secondary block" style="margin-top:10px" href="/relacion/${enc(R.id)}/alta">Ver los pasos del alta</a>`);
  const hist = `<a class="btn secondary block" style="margin-top:10px" href="/relacion/${enc(R.id)}/horas">Ver las horas de cada mes</a>`;
  const body = `<div class="pad section"><p class="h3">¿Quién contrata a ${client ? esc(other) : 'quién'}?</p>
    <div class="section">${one(client ? 'Yo, directamente' : `${esc(other)}, directamente`, client ? `Normalmente tienes que dar de alta a ${esc(other)} antes de que empiece.` : `Normalmente es ${esc(other)} quien tiene que darte de alta antes de empezar.`, guide)}
    ${one(client ? `${esc(other)} trabaja por su cuenta` : 'Trabajo por mi cuenta', client ? `${esc(other)} se ocupa de su alta y de sus facturas. Pídele que te lo confirme.` : 'Te ocupas de tu alta y de tus facturas. Díselo a quien te contrata.')}
    ${one('Una empresa', `La empresa contrata, da de alta y factura. <b>En Chachat todavía no se puede gestionar así.</b>`)}
    ${one('Ya trabajábamos antes', 'Lo que ya teníais sigue igual: usar Chachat no cambia el contrato ni la antigüedad.', hist)}</div>
    <div class="note section">${icon('info')}<div class="small">Chachat no hace altas, no las comprueba y no decide qué opción os toca. Si dudáis, preguntad a la Seguridad Social o a una asesoría. Texto pendiente de revisión jurídica.</div></div></div>`;
  return { title: 'Gestionar la contratación', body, backTo: `/relacion/${enc(R.id)}` };
});
