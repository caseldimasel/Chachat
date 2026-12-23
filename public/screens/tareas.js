// Qué hacer cada día. El hogar dice qué toca cada día de la semana y por dónde empezar;
// para una visita concreta lo puede ajustar («Preparar la visita»). Quien limpia lo ve en la visita
// y lo va marcando. Se trabaja dentro del tiempo acordado: no cambia el horario ni el precio,
// y si no da tiempo, se dice qué ha quedado pendiente. Nada se envía sin pulsar «Guardar y avisar».
import { route, act, api, navigate, rerender, S, esc, icon, toast, panel } from '../core.js';
import { fmtTime, fmtDateLong, fmtDayNum, cap } from '../shared/time.js';
import { relNav } from './espacio.js';

const nameOf = (items, id) => items.find((x) => x.id === id)?.name || id;

// Texto corto de un día: «Empieza por la cocina · Cocina, Baños y Plancha · No hace falta: Cristales»
export function planLines(plan, items, { short = false } = {}) {
  if (!plan) return '';
  const t = plan.tasks.map((id) => nameOf(items, id));
  const list = t.length > 1 ? `${t.slice(0, -1).join(', ')} y ${t[t.length - 1]}` : t[0] || '';
  const parts = [];
  if (plan.first) parts.push(`<b>Empieza por:</b> ${esc(nameOf(items, plan.first))}`);
  if (list) parts.push(`<b>${plan.first ? 'Después' : 'Qué hacer'}:</b> ${esc(plan.first ? t.slice(1).join(', ') || '—' : list)}`);
  if (plan.ifTime?.length) parts.push(`<b>Si queda tiempo:</b> ${esc(plan.ifTime.map((id) => nameOf(items, id)).join(', '))}`);
  if (!short && plan.skip?.length) parts.push(`<b>No hace falta:</b> ${esc(plan.skip.map((id) => nameOf(items, id)).join(', '))}`);
  if (!short && plan.note) parts.push(`<b>Nota:</b> ${esc(plan.note)}`);
  return parts.map((p) => `<p class="small">${p}</p>`).join('');
}

const SOURCE = { visita: 'Preparado para esta visita', dia: 'Lo de cada', siempre: 'Lo de siempre', reserva: 'Según lo reservado' };
const sourceText = (plan, weekdays) => (plan.source === 'dia' ? `Lo de cada ${weekdays[plan.weekday].toLowerCase()}` : SOURCE[plan.source]);

// Tarjeta «Qué hacer hoy» en la pantalla de la visita.
export function visitPlanCard(r, weekdays = ['', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo']) {
  const v = r.visit;
  const plan = r.plan;
  const isPro = r.role === 'pro';
  const items = r.planItems || [];
  if (!plan) return '';
  const checks = v.checks || {};
  const live = isPro && v.status === 'en_curso';
  const order = plan.tasks;
  const list = live
    ? `<div class="plan-checks">${order.map((id, i) => `<label class="check plan-check"><input type="checkbox" data-plancheck data-id="${v.id}" data-item="${id}" ${checks[id] ? 'checked' : ''}/> <span>${i === 0 && plan.first ? '<b>Primero:</b> ' : ''}${esc(nameOf(items, id))}</span></label>`).join('')}</div>
       ${plan.ifTime?.length ? `<p class="small bold" style="margin-top:8px">Si queda tiempo</p><div class="plan-checks">${plan.ifTime.map((id) => `<label class="check plan-check"><input type="checkbox" data-plancheck data-id="${v.id}" data-item="${id}" ${checks[id] ? 'checked' : ''}/> <span>${esc(nameOf(items, id))}</span></label>`).join('')}</div>` : ''}
       ${plan.skip?.length ? `<p class="small" style="margin-top:6px"><b>No hace falta:</b> ${esc(plan.skip.map((id) => nameOf(items, id)).join(', '))}</p>` : ''}${plan.note ? `<p class="small" style="margin-top:6px"><b>Nota:</b> ${esc(plan.note)}</p>` : ''}`
    : planLines(plan, items) || '<p class="small muted">Sin indicaciones: lo que reservasteis.</p>';
  const editable = !isPro && v.status === 'confirmada';
  const asks = plan.tasks.some((id) => items.find((x) => x.id === id)?.ask);
  return `<div class="card section plan-card"><p class="bold">${icon('list', 'sm')} ${isPro ? 'Qué hacer en esta visita' : 'Lo que hay que hacer'}</p><p class="xs muted">${esc(sourceText(plan, weekdays))}</p>
    <div style="margin-top:6px">${list}</div>
    ${asks ? `<p class="xs muted" style="margin-top:6px">Preparar la comida solo si lo habéis hablado.</p>` : ''}
    ${r.left?.length ? `<p class="small" style="margin-top:8px"><b>Quedó pendiente:</b> ${esc(r.left.map((id) => nameOf(items, id)).join(', '))}</p>${r.canCarry ? `<button type="button" class="btn secondary block" style="margin-top:8px" data-act="carry" data-id="${v.id}">Pasar a la próxima visita</button>` : ''}` : ''}
    ${editable ? `<div class="stack" style="margin-top:10px"><button type="button" class="btn secondary block" data-act="prepVisit" data-id="${v.id}">Cambiar solo esta visita</button>${plan.source === 'visita' ? `<button type="button" class="btn ghost block" data-act="prepReset" data-id="${v.id}">Volver a lo de siempre</button>` : ''}</div>` : ''}
    ${!isPro && r.relationId && editable ? `<a class="small" style="display:inline-block;margin-top:8px" href="/relacion/${encodeURIComponent(r.relationId)}/tareas">Cambiar lo de cada día</a>` : ''}
  </div>`;
}

// Formulario de un día (lo usan la página del plan y «Preparar esta visita»): se toca lo que hay que hacer.
function dayForm(d, items, other) {
  const tasks = new Set(d?.tasks || []), skip = new Set(d?.skip || []), extra = new Set(d?.ifTime || []);
  const opt = (type, name, x, on) => `<label class="chip-opt"><input type="${type}" name="${name}" value="${x.id}" ${on ? 'checked' : ''}/> ${esc(x.name)}</label>`;
  const fold = (name, title, set, list) => `<details class="field plan-skip" ${set.size ? 'open' : ''}><summary class="lbl"><span class="grow">${title}${set.size ? ` (${set.size})` : ''}</span></summary><div class="chips">${list.map((x) => opt('checkbox', name, x, set.has(x.id))).join('')}</div></details>`;
  const chosen = items.filter((x) => tasks.has(x.id)), rest = items.filter((x) => !tasks.has(x.id));
  return `<fieldset class="field"><legend class="lbl">Qué hacer</legend><div class="chips">${items.map((x) => opt('checkbox', 'tasks', x, tasks.has(x.id))).join('')}</div></fieldset>
    ${chosen.length > 1 ? `<fieldset class="field"><legend class="lbl">Lo primero</legend><div class="chips"><label class="chip-opt"><input type="radio" name="first" value="" ${d?.first ? '' : 'checked'}/> Da igual</label>${chosen.map((x) => opt('radio', 'first', x, d?.first === x.id)).join('')}</div></fieldset>` : ''}
    ${fold('ifTime', 'Si queda tiempo', extra, rest.filter((x) => !skip.has(x.id)))}
    ${fold('skip', 'Que no haga', skip, rest.filter((x) => !extra.has(x.id)))}
    <label class="field"><span class="lbl">Nota para ${esc(other)}</span><textarea class="input" name="note" rows="2" maxlength="300" placeholder="Ej.: los productos están bajo el fregadero">${esc(d?.note || '')}</textarea></label>`;
}
function readForm(f) {
  const fd = new FormData(f);
  return { tasks: fd.getAll('tasks'), first: fd.get('first') || null, ifTime: fd.getAll('ifTime'), skip: fd.getAll('skip'), note: String(fd.get('note') || '') };
}
// Una tarea está en un solo sitio: al tocarla en «Qué hacer» sale de los demás. No se pierde lo escrito.
function wireForm(f, items, other) {
  f.addEventListener('change', (e) => {
    const { name, value } = e.target;
    if (!['tasks', 'ifTime', 'skip'].includes(name)) return;
    const d = readForm(f), out = (l) => l.filter((id) => !d.tasks.includes(id));
    d.skip = out(d.skip); d.ifTime = out(d.ifTime);
    if (!d.tasks.includes(d.first)) d.first = null;
    const open = [...f.querySelectorAll('details')].map((x) => x.open);
    f.querySelector('[data-dayform]').innerHTML = dayForm(d, items, other);
    f.querySelectorAll('details').forEach((x, i) => { x.open = open[i]; });
    f.querySelector(`input[name="${name}"][value="${value}"]`)?.focus({ preventScroll: true });
  });
}

const T = { id: null, home: null, day: null, draft: null, version: 0 };

route('/relacion/:id/tareas', async ({ params, query }) => {
  if (!S.me) { navigate('/acceso'); return { body: '' }; }
  const P = await api(`/relations/${encodeURIComponent(params.id)}/plan${query.casa ? `?home=${encodeURIComponent(query.casa)}` : ''}`);
  if (T.id !== params.id || T.home !== P.homeId || query.recargar) { T.id = params.id; T.home = P.homeId; T.draft = JSON.parse(JSON.stringify(P.days)); T.version = P.version; T.day = null; }
  const days = ['0', ...P.workDays.map(String), '8'];
  if (!days.includes(T.day)) T.day = P.workDays.length ? String(P.workDays[0]) : '0';
  const label = (k) => (k === '0' ? 'Siempre' : k === '8' ? 'Una vez al mes' : P.weekdays[k]);
  const isClient = P.role === 'client';
  const other = isClient ? P.firstName : P.clientName;
  const filled = (k) => !!T.draft[k];
  const self = `/relacion/${encodeURIComponent(params.id)}/tareas`;
  const homeNav = P.homes.length ? `<nav class="plan-tabs section" aria-label="Vivienda">${[{ id: null, name: 'Todas las casas' }, ...P.homes].map((h) => `<a class="plan-tab ${h.id === P.homeId ? 'on' : ''}" ${h.id === P.homeId ? 'aria-current="page"' : ''} href="${self}${h.id ? `?casa=${h.id}` : ''}">${esc(h.name)}</a>`).join('')}</nav><p class="xs muted" style="margin-top:6px">${P.homeId ? 'Solo para esta casa.' : 'Vale para todas.'}</p>` : '';
  if (!isClient) {
    const rows = days.filter((k) => P.days[k]).map((k) => `<div class="card flat section"><p class="bold">${esc(k === '0' ? 'Cualquier día' : label(k))}</p><div style="margin-top:4px">${planLines(P.days[k], P.items)}</div></div>`).join('');
    const body = `${relNav(params.id, 'tareas', P.conversationId)}<div class="pad section"><h1 class="sr-only">Qué hacer en casa de ${esc(other)}</h1>${homeNav}
      ${rows || `<div class="card flat section"><p class="small">${esc(other)} todavía no ha indicado nada.</p></div>`}
      ${P.upcoming.length ? `<div class="section"><h2 class="h3">Próximas visitas</h2>${P.upcoming.map((u) => `<a class="list-item" href="/visitas/${u.id}"><span class="grow"><b class="small">${esc(cap(fmtDateLong(u.date)))} · ${fmtTime(u.start)}</b><br><span class="xs muted">${u.home ? `${esc(u.home)} · ` : ''}${esc(sourceText(u.plan, P.weekdays))}${u.plan.first ? ` · empieza por ${esc(nameOf(P.items, u.plan.first).toLowerCase())}` : ''}</span></span>${icon('chev', 'sm')}</a>`).join('')}</div>` : ''}
    </div>`;
    return { title: 'Qué hacer', body, backTo: `/relacion/${encodeURIComponent(params.id)}` };
  }
  const tabs = `<div class="plan-tabs" role="tablist" aria-label="Día">${days.map((k) => `<button type="button" role="tab" aria-selected="${T.day === k}" class="plan-tab ${T.day === k ? 'on' : ''}" data-act="planDay" data-k="${k}">${esc(label(k))}${filled(k) ? ' <span class="dot-on" aria-label="con indicaciones"></span>' : ''}</button>`).join('')}</div>`;
  const body = `${relNav(params.id, 'tareas', P.conversationId)}<div class="pad section"><h1 class="sr-only">Lo que hay que hacer</h1>
    ${P.upcoming.length ? `<h2 class="h3">Próxima visita</h2>${P.upcoming.slice(0, 1).map((u) => `<button type="button" class="list-item wk-pick" data-act="prepVisit" data-id="${u.id}"><span class="grow"><b>${esc(cap(fmtDayNum(u.date)))}, ${fmtTime(u.start)}–${fmtTime(u.start + u.dur)}</b><br><span class="small muted">${esc(u.plan.tasks.map((id) => nameOf(P.items, id)).join(', ') || 'Sin indicaciones')}</span></span><span class="small bold">Cambiar</span></button>`).join('')}<h2 class="h3 gap">En todas las visitas</h2>` : ''}
    ${homeNav}<div style="margin-top:8px">${tabs}</div>
    <p class="xs muted" style="margin-top:6px">${T.day === '0' ? 'Vale para todos los días.' : T.day === '8' ? 'Se añade a la primera visita del mes.' : `Solo los ${esc(label(T.day).toLowerCase())}.`}</p>
    <form id="planForm" class="card section" data-k="${T.day}"><div data-dayform>${dayForm(T.draft[T.day], P.items, other)}</div>
      ${filled(T.day) ? `<button type="button" class="btn ghost sm" style="margin-top:8px" data-act="planClear">Vaciar este día</button>` : ''}</form>
  </div>`;
  return {
    title: 'Lo que hay que hacer', body, backTo: `/relacion/${encodeURIComponent(params.id)}`,
    actionBar: `<div class="btns"><button class="btn primary" data-act="planSave">Guardar y avisar a ${esc(other)}</button></div>`,
    mount: () => { const f = document.getElementById('planForm'); if (f) wireForm(f, P.items, other); },
  };
});
function keepDraft() {
  const f = document.getElementById('planForm');
  if (!f) return;
  const d = readForm(f);
  if (d.tasks.length || d.skip.length || d.ifTime.length || d.note.trim()) T.draft[f.dataset.k] = d; else delete T.draft[f.dataset.k];
}
act('planDay', (el) => { keepDraft(); T.day = el.dataset.k; rerender(); });
act('planClear', () => { const f = document.getElementById('planForm'); delete T.draft[f.dataset.k]; rerender(); });
act('planSave', async (el) => {
  keepDraft();
  el.disabled = true;
  try {
    const r = await api(`/relations/${encodeURIComponent(T.id)}/plan`, { method: 'PUT', body: { days: T.draft, version: T.version, homeId: T.home } });
    T.version = r.version; T.draft = JSON.parse(JSON.stringify(r.days));
    toast('Guardado. Le hemos avisado por el chat.');
    navigate(`/relacion/${encodeURIComponent(T.id)}`);
  } catch (e) { toast(e.message); el.disabled = false; if (e.status === 409) { T.id = null; rerender(); } }
});

// Marcar lo hecho durante la visita (un cambio en la casilla; un clic con preventDefault la desmarcaría).
document.addEventListener('change', async (e) => {
  const el = e.target.closest?.('input[data-plancheck]');
  if (!el) return;
  try { await api(`/visits/${el.dataset.id}/checks`, { method: 'POST', body: { item: el.dataset.item, done: el.checked } }); }
  catch (err) { el.checked = !el.checked; toast(err.message); }
});
act('prepVisit', (el) => openTasks(el.dataset.id));
export async function openTasks(id) {
  const r = await api(`/visits/${id}`);
  const other = r.profile.firstName;
  if (r.visit.status !== 'confirmada') return toast('Esa visita ya ha empezado');
  const p = panel(`<h2>Tareas</h2><p class="small muted">Solo ${esc(fmtDateLong(r.visit.date).toLowerCase())}.</p>
    <form id="prepForm"><div data-dayform>${dayForm(r.plan, r.planItems, other)}</div>
    <button class="btn primary block" style="margin-top:14px">Guardar y avisar a ${esc(other)}</button></form>`, { label: 'Tareas de la visita' });
  const f = p.el.querySelector('#prepForm');
  wireForm(f, r.planItems, other);
  f.onsubmit = async (e) => {
    e.preventDefault();
    try { await api(`/visits/${id}/plan`, { method: 'PUT', body: readForm(f) }); p.close(); toast(`Guardado. ${other} lo tiene en el chat.`); rerender(); }
    catch (err) { toast(err.message); }
  };
}
act('prepReset', async (el) => {
  try { await api(`/visits/${el.dataset.id}/plan`, { method: 'PUT', body: { reset: true } }); toast('Vuelve a lo de siempre'); rerender(); }
  catch (e) { toast(e.message); }
});
