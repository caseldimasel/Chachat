// «Lo que hemos acordado» y «Horas de cada mes». Lo ven igual las dos partes.
// Las condiciones y el historial salen de las visitas, cambios y pausas que ya existen: aquí no se vuelve
// a escribir nada de eso. «Otros acuerdos» son frases que propone una parte y solo valen si la otra acepta.
import { route, act, api, navigate, rerender, S, esc, icon, money, toast, panel, fileUrl } from '../core.js';
import { fmtTime, fmtDayNum, fmtDateLong, fmtDateShort, durLabel, localParts, dayNameByIdx, daysLabel, cap } from '../shared/time.js';
import { tasksText } from '../shared/catalog.js';

const enc = encodeURIComponent;
// Horario de una serie en una o varias líneas: «Lunes y jueves · 9:00–12:00».
export function seriesLines(s) {
  const by = new Map();
  for (const l of s.lines) { const k = `${l.start}|${l.dur}`; (by.get(k) || by.set(k, []).get(k)).push(l.weekday); }
  return [...by].map(([k, days]) => { const [a, d] = k.split('|').map(Number); return `${cap(daysLabel(days))} · ${fmtTime(a)}–${fmtTime(a + d)}`; });
}
export function seriesCard(s, role, rel, { link = true } = {}) {
  const detail = role === 'client' ? `/reservas/${s.requestId}` : `/profesional/solicitudes/${s.requestId}`;
  return `<div class="card flat" style="margin-top:8px">${s.homeName ? `<p class="xs muted bold">${icon('home', 'sm')} ${esc(s.homeName)}</p>` : ''}${seriesLines(s).map((l) => `<p class="bold">${esc(l)}</p>`).join('')}
    ${s.interval === 2 ? '<p class="small">Cada dos semanas</p>' : ''}
    <p class="small">Pago: <b>${esc(s.payPlanText)}</b> · <span class="num">${money(s.visitCents)}</span> ${role === 'client' ? 'cada visita' : 'recibes por visita'}</p>
    ${s.otherPrices ? `<p class="small muted">Alguna fecha tiene otro importe${role === 'client' ? ', como la primera visita' : ''}. Lo ves en cada una.</p>` : ''}
    <p class="small muted">${s.left === 1 ? 'Queda 1 visita' : `Quedan ${s.left} visitas`}, la última el ${esc(fmtDateLong(s.lastDate))}${s.paused ? ` · ${s.paused} en pausa` : ''}</p>
    ${s.otherDates ? `<p class="small muted">${s.otherDates === 1 ? 'Una fecha tiene' : `${s.otherDates} fechas tienen`} otro horario.</p>` : ''}
    ${s.renewable ? (role === 'client' ? `<button type="button" class="btn primary block" style="margin-top:10px" data-act="relRenew" data-rel="${esc(rel)}" data-req="${s.requestId}">Seguir cuatro semanas más</button>` : '<p class="small">Se acaban pronto. Si el hogar quiere seguir, te llegará para que lo aceptes.</p>') : ''}
    ${link ? `<a class="small rel-link" href="${detail}">Ver las fechas, pausar o terminar</a>` : ''}</div>`;
}
act('relRenew', async (el) => {
  const url = `/relations/${enc(el.dataset.rel)}/renew`, requestId = el.dataset.req;
  const { preview: P } = await api(url, { method: 'POST', body: { requestId, preview: true } });
  const p = panel(`<h2>Seguir cuatro semanas más</h2>${seriesLines(P).map((l) => `<p class="bold">${esc(l)}</p>`).join('')}
    <p class="small">${P.dates.length} visitas, del ${esc(fmtDateLong(P.dates[0].date).toLowerCase())} al ${esc(fmtDateLong(P.dates.at(-1).date).toLowerCase())}.</p>
    ${P.busy.length ? `<div class="note section">${icon('info')}<div><b>${P.busy.length === 1 ? 'Una fecha no puede' : `${P.busy.length} fechas no puede`}</b>${P.busy.map((x) => `<p class="small">${esc(cap(fmtDateLong(x.date)))}. ${esc(x.reason)}</p>`).join('')}<p class="small">No se incluye${P.busy.length === 1 ? '' : 'n'}.</p></div></div>` : ''}
    <p class="section"><span class="num bold">${money(P.visitCents)}</span> cada visita · pago: ${esc(P.payPlanText.toLowerCase())}</p>${P.visitCents !== P.beforeCents ? `<p class="small"><b>El precio cambia:</b> hasta ahora eran ${money(P.beforeCents)}.</p>` : '<p class="small muted">El mismo precio que ahora.</p>'}
    <p class="small muted">Tiene que aceptarlo. Hasta entonces no hay nada reservado.</p><div data-err></div>
    <div class="stack" style="margin-top:12px"><button type="button" class="btn primary block" data-x="ok">Enviar</button><button type="button" class="btn ghost block" data-close>Ahora no</button></div>`, { label: 'Seguir con las visitas' });
  p.el.querySelector('[data-x="ok"]').onclick = async (e) => {
    e.target.disabled = true;
    try { const r = await api(url, { method: 'POST', body: { requestId, expectedTotal: P.totalCents } }); p.close(); if (r.paymentFailed || r.needsAction) { navigate(`/solicitudes/${r.request.id}`); return; } toast('Enviado. Te avisamos cuando responda.'); rerender(); }
    catch (err) { e.target.disabled = false; p.el.querySelector('[data-err]').innerHTML = `<div class="note bad" role="alert">${icon('alert')}<div>${esc(err.message)}</div></div>`; }
  };
});
const stamp = (ms) => fmtDateShort(localParts(ms).date);

route('/relacion/:id/acuerdo', async ({ params }) => {
  if (!S.me) { navigate('/acceso'); return { body: '' }; }
  const A = await api(`/relations/${enc(params.id)}/agreement`);
  const other = A.role === 'client' ? A.firstName : A.clientName;
  const whoIs = (by) => (by === A.role ? 'Tú' : esc(other));
  const ask = A.proposed.map((t) => `<div class="card section ${t.mine ? '' : 'rel-cta'}"><p class="xs muted bold">${esc(t.topicName.toUpperCase())}</p><p class="bold">${t.mine ? `Esperando a ${esc(other)}` : `${esc(other)} propone ${t.remove ? 'quitar este acuerdo' : t.replaces ? 'cambiar este acuerdo' : 'este acuerdo'}`}</p><p style="margin-top:4px">«${esc(t.text)}»</p>
      ${t.mine ? `<p class="small muted" style="margin-top:4px">${t.remove ? 'Sigue valiendo' : 'No vale'} hasta que responda.</p><button type="button" class="btn secondary block" style="margin-top:10px" data-act="termAnswer" data-id="${esc(A.id)}" data-t="${t.id}" data-v="withdraw">Retirar la propuesta</button>`
    : `<div class="stack" style="margin-top:10px"><button type="button" class="btn primary block" data-act="termAnswer" data-id="${esc(A.id)}" data-t="${t.id}" data-v="yes">Acepto</button><button type="button" class="btn secondary block" data-act="termAnswer" data-id="${esc(A.id)}" data-t="${t.id}" data-v="no">No lo acepto</button></div>`}</div>`).join('');
  const terms = A.terms.map((t) => `<li class="rel-v"><p class="xs muted bold">${esc(t.topicName)}</p><p>${esc(t.text)}</p><p class="xs muted">Aceptado por los dos el ${esc(stamp(t.respondedAt))}</p><button type="button" class="btn ghost sm" data-act="termEdit" data-id="${esc(A.id)}" data-t="${t.id}">Cambiar o quitar</button></li>`).join('');
  const hrow = (h) => { const inner = `<b class="small">${esc(h.title)}</b>${h.detail ? `<br><span class="small">${esc(h.detail)}</span>` : ''}<br><span class="xs muted">${esc(stamp(h.at))} · ${whoIs(h.by)}</span>`; return `<li class="rel-v">${h.link ? `<a href="${esc(h.link.split('/').map((p) => (p.includes('~') ? enc(p) : p)).join('/'))}" class="hist-a">${inner}</a>` : inner}</li>`; };
  const H = A.history;
  const body = `<div class="pad section"><h1>Lo que habéis acordado</h1><p class="small muted">${esc(other)} ve lo mismo que tú.</p>
    ${ask}
    <div class="section"><h2 class="h3">Visitas habituales</h2>${A.series.length ? A.series.map((s) => seriesCard(s, A.role, A.id)).join('') : '<p class="small muted" style="margin-top:6px">Ahora no tenéis visitas habituales.</p>'}
      ${A.series.length ? `<p class="small" style="margin-top:8px">Tareas: ${esc([...new Set(A.series.map((s) => tasksText(s.tasks)))].join(' · '))}. <a href="/relacion/${enc(A.id)}/tareas">Qué hacer cada día</a></p>` : ''}</div>
    <div class="section"><h2 class="h3">Otros acuerdos</h2>${terms ? `<ul class="rel-list">${terms}</ul>` : '<p class="small muted" style="margin-top:6px">Todavía no hay ninguno. Por ejemplo: qué pasa en agosto, quién compra los productos o cómo se devuelven las llaves.</p>'}
      <button type="button" class="btn secondary block" style="margin-top:10px" data-act="termEdit" data-id="${esc(A.id)}">Proponer un acuerdo</button>
      <p class="xs muted" style="margin-top:6px">Son notas entre vosotros, no un contrato. No cambian el horario ni el precio de las visitas.</p></div>
    <div class="section"><a class="list-item" href="/relacion/${enc(A.id)}/horas">${icon('clock')}<span class="grow">Horas de cada mes<br><span class="xs muted">Lo acordado y lo hecho, visita a visita</span></span>${icon('chev', 'sm')}</a></div>
    <div class="section"><h2 class="h3">Cambios hasta hoy</h2>${H.length ? `<ul class="rel-list">${H.slice(0, 5).map(hrow).join('')}</ul>${H.length > 5 ? `<details class="rel-more"><summary class="small bold">Ver los ${H.length - 5} anteriores</summary><ul class="rel-list">${H.slice(5).map(hrow).join('')}</ul></details>` : ''}` : '<p class="small muted" style="margin-top:6px">Ninguno todavía.</p>'}</div></div>`;
  return { title: 'Lo acordado', body, backTo: `/relacion/${enc(A.id)}` };
});

act('termAnswer', async (el) => {
  const v = el.dataset.v;
  const { term } = await api(`/relations/${enc(el.dataset.id)}/terms/${el.dataset.t}/respond`, { method: 'POST', body: v === 'withdraw' ? { withdraw: true } : { accept: v === 'yes' } });
  toast({ aceptado: term.remove ? 'Acuerdo quitado' : 'Acuerdo aceptado', rechazado: 'No aceptado. Todo sigue como estaba.', retirado: 'Propuesta retirada' }[term.status]);
  rerender();
});
act('termEdit', async (el) => {
  const A = await api(`/relations/${enc(el.dataset.id)}/agreement`);
  const t = A.terms.find((x) => x.id === el.dataset.t);
  const other = A.role === 'client' ? A.firstName : A.clientName;
  const p = panel(`<h2>${t ? 'Cambiar o quitar el acuerdo' : 'Proponer un acuerdo'}</h2><form id="termForm">
      ${t ? `<p class="small muted">${esc(t.topicName)}</p>` : `<label class="field"><span class="lbl">¿Sobre qué?</span><select class="input" name="topic">${Object.entries(A.topics).map(([k, l]) => `<option value="${k}">${esc(l)}</option>`).join('')}</select></label>`}
      <label class="field"><span class="lbl">¿Qué acordáis?</span><textarea class="input" name="text" rows="3" maxlength="300" required placeholder="Ej.: en agosto no hay visitas y retomamos en septiembre">${esc(t?.text || '')}</textarea></label>
      <p class="small muted">Solo vale cuando ${esc(other)} lo acepte. Para cambiar días, horas o precio, usa las visitas. No escribas códigos ni claves.</p>
      <div data-err></div>
      <div class="stack" style="margin-top:12px"><button class="btn primary block">Enviar a ${esc(other)}</button>${t ? `<button type="button" class="btn secondary block" data-x="remove">Proponer quitarlo</button>` : ''}<button type="button" class="btn ghost block" data-close>Ahora no</button></div></form>`, { label: 'Acuerdo' });
  const f = p.el.querySelector('#termForm');
  const send = async (body) => {
    try { await api(`/relations/${enc(A.id)}/terms`, { method: 'POST', body: { ...body, replaces: t?.id || null } }); p.close(); toast(`Enviado a ${other}. Te avisamos cuando responda.`); rerender(); }
    catch (e) { f.querySelector('[data-err]').innerHTML = `<div class="note bad" role="alert">${icon('alert')}<div>${esc(e.message)}</div></div>`; }
  };
  f.onsubmit = (e) => { e.preventDefault(); const d = new FormData(f); send({ topic: d.get('topic'), text: d.get('text') }); };
  const rm = f.querySelector('[data-x="remove"]'); if (rm) rm.onclick = () => send({ remove: true });
});

// Registro de horas de un mes. Lo acordado y lo hecho; las horas de entrada y salida son las que
// marcó quien limpia al empezar y al terminar.
const monthLabel = (m) => new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T12:00:00Z`));
const shift = (m, n) => { const [y, mo] = m.split('-').map(Number); return new Date(Date.UTC(y, mo - 1 + n, 1)).toISOString().slice(0, 7); };
const KIND = { pagada: 'Hecha y pagada', pendiente: 'Hecha, pendiente de pago', programada: 'Programada', pausada: 'En pausa', cancelada: 'Cancelada', devuelta: 'Hecha, importe devuelto', revision: 'En revisión' };
route('/relacion/:id/horas', async ({ params, query }) => {
  if (!S.me) { navigate('/acceso'); return { body: '' }; }
  const R = await api(`/relations/${enc(params.id)}/hours${query.mes ? `?month=${enc(query.mes)}` : ''}`);
  const other = R.role === 'client' ? R.firstName : R.clientName;
  const at = (ms) => fmtTime(localParts(ms).min);
  const q = (m) => `/relacion/${enc(R.id)}/horas?mes=${m}`;
  const mName = (m) => esc(cap(monthLabel(m).split(' ')[0]));
  const file = (f) => fileUrl(`/relations/${enc(R.id)}/hours?month=${R.month}&format=${f}`);
  const rows = R.rows.map((r) => `<li class="rel-v"><a class="hist-a" href="/visitas/${r.id}"><span class="row between" style="gap:8px"><b class="small">${esc(cap(fmtDayNum(r.date)))}</b><b class="small num">${r.doneMin ? durLabel(r.doneMin) : '—'}</b></span>
      <span class="small">Acordado: ${fmtTime(r.start)}–${fmtTime(r.start + r.agreedMin)}${r.extraMin ? ` y ${r.extraMin} min más aceptados` : ''}</span>
      ${r.startedAt ? `<br><span class="small">Empezó a las ${at(r.startedAt)}${r.finishedAt ? ` y terminó a las ${at(r.finishedAt)}` : ''}</span>` : ''}
      <br><span class="xs muted">${KIND[r.kind]}${R.homes.length > 1 && R.role === 'client' ? ` · ${esc(r.home)}` : ''}${r.closedBy === 'client' ? ` · confirmada por ${R.role === 'client' ? 'ti' : esc(R.clientName)}` : ''}</span></a></li>`).join('');
  const body = `<div class="pad section"><h1>Horas de ${esc(monthLabel(R.month))}</h1><p class="small muted">${esc(R.role === 'client' ? `Con ${other}` : `Casa de ${other}`)}. ${esc(other)} ve las mismas horas.</p>
    <div class="row between res-nav"><a class="btn ghost sm" href="${q(shift(R.month, -1))}" aria-label="Mes anterior">${icon('back', 'sm')} ${mName(shift(R.month, -1))}</a><a class="btn ghost sm" href="${q(shift(R.month, 1))}" aria-label="Mes siguiente">${mName(shift(R.month, 1))} ${icon('chev', 'sm')}</a></div>
    <div class="card section"><div class="res-grid"><div><p class="xs muted bold">HECHO</p><p class="h3 num">${R.total.minutes ? durLabel(R.total.minutes) : '0 h'}</p></div><div><p class="xs muted bold">ACORDADO EN EL MES</p><p class="h3 num">${R.total.agreedMinutes ? durLabel(R.total.agreedMinutes) : '0 h'}</p></div></div>
      <p class="small muted" style="margin-top:8px">${R.total.cancelled || R.total.paused ? `${[R.total.cancelled ? `${R.total.cancelled} ${R.total.cancelled === 1 ? 'cancelada' : 'canceladas'}` : '', R.total.paused ? `${R.total.paused} en pausa` : ''].filter(Boolean).join(' y ')}, sin contar en las horas.` : 'Lo acordado incluye las visitas que aún quedan este mes.'}</p></div>
    ${rows ? `<ul class="rel-list section">${rows}</ul><div class="row wrap section" style="gap:8px"><a class="btn secondary sm" href="${file('pdf')}" download="horas-${R.month}.pdf" data-native="1">${icon('download', 'sm')} PDF</a><a class="btn secondary sm" href="${file('csv')}" download="horas-${R.month}.csv" data-native="1">${icon('download', 'sm')} CSV</a></div>` : `<p class="small muted section">No hay visitas en ${esc(monthLabel(R.month))}.</p>`}
    <p class="xs muted section">«Empezó» y «terminó» es lo que ${R.role === 'client' ? `marcó ${esc(other)}` : 'marcaste tú'} en la visita. Es un resumen para vosotros, no un registro oficial de jornada.</p></div>`;
  return { title: 'Horas del mes', body, backTo: `/relacion/${enc(R.id)}/acuerdo` };
});
