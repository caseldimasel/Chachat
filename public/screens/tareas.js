// Qué hacer cada día. El hogar dice qué toca cada día de la semana y por dónde empezar;
// para una visita concreta lo puede ajustar («Preparar la visita»). Quien limpia lo ve en la visita
// y lo va marcando. Se trabaja dentro del tiempo acordado: no cambia el horario ni el precio,
// y si no da tiempo, se dice qué ha quedado pendiente. Nada se envía sin pulsar «Guardar y avisar».
import { route, act, api, navigate, rerender, S, esc, icon, toast, panel } from '../core.js';
import { fmtTime, fmtDateLong, cap } from '../shared/time.js';

const nameOf = (items, id) => items.find((x) => x.id === id)?.name || id;

// Texto corto de un día: «Empieza por la cocina · Cocina, Baños y Plancha · No hace falta: Cristales»
export function planLines(plan, items, { short = false } = {}) {
  if (!plan) return '';
  const t = plan.tasks.map((id) => nameOf(items, id));
  const list = t.length > 1 ? `${t.slice(0, -1).join(', ')} y ${t[t.length - 1]}` : t[0] || '';
  const parts = [];
  if (plan.first) parts.push(`<b>Empieza por:</b> ${esc(nameOf(items, plan.first))}`);
  if (list) parts.push(`<b>${plan.first ? 'Después' : 'Qué hacer'}:</b> ${esc(plan.first ? t.slice(1).join(', ') || '—' : list)}`);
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
       ${plan.skip?.length ? `<p class="small" style="margin-top:6px"><b>No hace falta:</b> ${esc(plan.skip.map((id) => nameOf(items, id)).join(', '))}</p>` : ''}${plan.note ? `<p class="small" style="margin-top:6px"><b>Nota:</b> ${esc(plan.note)}</p>` : ''}`
    : planLines(plan, items) || '<p class="small muted">Sin indicaciones: lo que reservasteis.</p>';
  const editable = !isPro && v.status === 'confirmada';
  const asks = plan.tasks.some((id) => items.find((x) => x.id === id)?.ask);
  return `<div class="card section plan-card"><p class="bold">${icon('list', 'sm')} ${isPro ? 'Qué hacer en esta visita' : 'Lo que hay que hacer'}</p><p class="xs muted">${esc(sourceText(plan, weekdays))}</p>
    <div style="margin-top:6px">${list}</div>
    ${asks ? `<p class="xs muted" style="margin-top:6px">Preparar la comida solo si lo habéis hablado.</p>` : ''}
    <p class="xs muted" style="margin-top:6px">${isPro ? 'Dentro del tiempo acordado. Si no da tiempo a todo, al terminar dices qué ha quedado pendiente.' : 'Dentro del tiempo acordado: no cambia el horario ni el precio.'}</p>
    ${editable ? `<div class="stack" style="margin-top:10px"><button type="button" class="btn secondary block" data-act="prepVisit" data-id="${v.id}">Preparar esta visita</button>${plan.source === 'visita' ? `<button type="button" class="btn ghost block" data-act="prepReset" data-id="${v.id}">Volver a lo de siempre</button>` : ''}</div>` : ''}
    ${!isPro && r.relationId && editable ? `<a class="small" style="display:inline-block;margin-top:8px" href="/relacion/${encodeURIComponent(r.relationId)}/tareas">Cambiar lo de cada día</a>` : ''}
  </div>`;
}

// Formulario de un día (lo usan la página del plan y «Preparar esta visita»).
function dayForm(d, items, other) {
  const tasks = new Set(d?.tasks || []);
  const skip = new Set(d?.skip || []);
  return `<fieldset class="field"><legend class="lbl">Qué hacer</legend><div class="chips">${items.map((x) => `<label class="chip-opt"><input type="checkbox" name="tasks" value="${x.id}" ${tasks.has(x.id) ? 'checked' : ''}/> ${esc(x.name)}</label>`).join('')}</div>
      <span class="xs muted">«Preparar la comida» solo si lo habéis hablado con ${esc(other)}.</span></fieldset>
    <label class="field"><span class="lbl">Empieza por</span><select class="input" name="first"><option value="">Como ${esc(other)} prefiera</option>${items.filter((x) => tasks.has(x.id)).map((x) => `<option value="${x.id}" ${d?.first === x.id ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select></label>
    <details class="field plan-skip" ${skip.size ? 'open' : ''}><summary class="lbl"><span class="grow">Algo que no haga${skip.size ? ` (${skip.size})` : ' (opcional)'}</span>${icon('plus', 'sm')}</summary><div class="chips">${items.filter((x) => !tasks.has(x.id)).map((x) => `<label class="chip-opt"><input type="checkbox" name="skip" value="${x.id}" ${skip.has(x.id) ? 'checked' : ''}/> ${esc(x.name)}</label>`).join('')}</div></details>
    <label class="field"><span class="lbl">Nota para ${esc(other)} (opcional)</span><textarea class="input" name="note" rows="2" maxlength="300" placeholder="Ej.: los productos están bajo el fregadero">${esc(d?.note || '')}</textarea></label>`;
}
function readForm(f) {
  const fd = new FormData(f);
  return { tasks: fd.getAll('tasks'), first: fd.get('first') || null, skip: fd.getAll('skip'), note: String(fd.get('note') || '') };
}
// Al marcar o desmarcar una tarea, el desplegable «Empieza por» y «No hace falta» se rehacen sin perder lo escrito.
function wireForm(f, items, other) {
  f.addEventListener('change', (e) => {
    if (e.target.name !== 'tasks') return;
    const d = readForm(f);
    d.skip = d.skip.filter((id) => !d.tasks.includes(id));
    if (!d.tasks.includes(d.first)) d.first = null;
    const host = f.querySelector('[data-dayform]');
    host.innerHTML = dayForm(d, items, other);
  });
}

const T = { id: null, home: null, day: null, draft: null, version: 0 };

route('/relacion/:id/tareas', async ({ params, query }) => {
  if (!S.me) { navigate('/acceso'); return { body: '' }; }
  const P = await api(`/relations/${encodeURIComponent(params.id)}/plan${query.casa ? `?home=${encodeURIComponent(query.casa)}` : ''}`);
  if (T.id !== params.id || T.home !== P.homeId || query.recargar) { T.id = params.id; T.home = P.homeId; T.draft = JSON.parse(JSON.stringify(P.days)); T.version = P.version; T.day = null; }
  const days = ['0', ...P.workDays.map(String)];
  if (!days.includes(T.day)) T.day = P.workDays.length ? String(P.workDays[0]) : '0';
  const label = (k) => (k === '0' ? 'Siempre' : P.weekdays[k]);
  const isClient = P.role === 'client';
  const other = isClient ? P.firstName : P.clientName;
  const filled = (k) => !!T.draft[k];
  const self = `/relacion/${encodeURIComponent(params.id)}/tareas`;
  const homeNav = P.homes.length ? `<nav class="plan-tabs section" aria-label="Vivienda">${[{ id: null, name: 'Todas las casas' }, ...P.homes].map((h) => `<a class="plan-tab ${h.id === P.homeId ? 'on' : ''}" ${h.id === P.homeId ? 'aria-current="page"' : ''} href="${self}${h.id ? `?casa=${h.id}` : ''}">${esc(h.name)}</a>`).join('')}</nav><p class="xs muted" style="margin-top:6px">${P.homeId ? 'Solo para esta casa. Lo que dejes vacío sale de «Todas las casas».' : 'Vale para todas, salvo la que tenga lo suyo.'}</p>` : '';
  if (!isClient) {
    const rows = days.filter((k) => P.days[k]).map((k) => `<div class="card flat section"><p class="bold">${esc(k === '0' ? 'Cualquier día' : label(k))}</p><div style="margin-top:4px">${planLines(P.days[k], P.items)}</div></div>`).join('');
    const body = `<div class="pad section"><h1>Qué hacer en casa de ${esc(other)}</h1>
      <p class="muted small">Lo organiza ${esc(other)}. Se trabaja dentro del tiempo acordado: no cambia el horario ni el precio. Si algo no encaja o no da tiempo, díselo por el chat.</p>${homeNav}
      ${rows || `<div class="card flat section"><p class="small">${esc(other)} todavía no ha indicado nada. Haz lo que reservó y, si tienes dudas, pregúntale.</p></div>`}
      ${P.upcoming.length ? `<div class="section"><h2 class="h3">Próximas visitas</h2>${P.upcoming.map((u) => `<a class="list-item" href="/visitas/${u.id}"><span class="grow"><b class="small">${esc(cap(fmtDateLong(u.date)))} · ${fmtTime(u.start)}</b><br><span class="xs muted">${u.home ? `${esc(u.home)} · ` : ''}${esc(sourceText(u.plan, P.weekdays))}${u.plan.first ? ` · empieza por ${esc(nameOf(P.items, u.plan.first).toLowerCase())}` : ''}</span></span>${icon('chev', 'sm')}</a>`).join('')}</div>` : ''}
    </div>`;
    return { title: 'Qué hacer', body, backTo: `/relacion/${encodeURIComponent(params.id)}` };
  }
  const tabs = `<div class="plan-tabs" role="tablist" aria-label="Día">${days.map((k) => `<button type="button" role="tab" aria-selected="${T.day === k}" class="plan-tab ${T.day === k ? 'on' : ''}" data-act="planDay" data-k="${k}">${esc(label(k))}${filled(k) ? ' <span class="dot-on" aria-label="con indicaciones"></span>' : ''}</button>`).join('')}</div>`;
  const body = `<div class="pad section"><h1>Lo que hay que hacer</h1>
    <p class="muted small">Para que ${esc(other)} sepa qué toca cada día y por dónde empezar. Se trabaja dentro del tiempo acordado: no cambia el horario ni el precio.</p>
    ${homeNav}<div class="section">${tabs}</div>
    <p class="xs muted" style="margin-top:6px">${T.day === '0' ? `«Siempre» vale para cualquier día que no tenga lo suyo.` : `Solo los ${esc(label(T.day).toLowerCase())}. Si lo dejas vacío, vale lo de «Siempre».`}</p>
    <form id="planForm" class="card section" data-k="${T.day}"><div data-dayform>${dayForm(T.draft[T.day], P.items, other)}</div>
      ${filled(T.day) ? `<button type="button" class="btn ghost sm" style="margin-top:8px" data-act="planClear">Vaciar este día</button>` : ''}</form>
    <p class="xs muted section">Para una visita concreta (hoy toca la nevera, por ejemplo), entra en esa visita y pulsa «Preparar esta visita».</p>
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
  if (d.tasks.length || d.skip.length || d.note.trim()) T.draft[f.dataset.k] = d; else delete T.draft[f.dataset.k];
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
act('prepVisit', async (el) => {
  const r = await api(`/visits/${el.dataset.id}`);
  const other = r.profile.firstName;
  const p = panel(`<h2>Preparar la visita</h2><p class="small muted">${esc(cap(fmtDateLong(r.visit.date)))} · ${fmtTime(r.visit.start)}. Solo cambia esta visita; las demás siguen con lo de siempre.</p>
    <form id="prepForm"><div data-dayform>${dayForm(r.plan, r.planItems, other)}</div>
    <button class="btn primary block" style="margin-top:14px">Guardar y avisar a ${esc(other)}</button></form>`, { label: 'Preparar la visita' });
  const f = p.el.querySelector('#prepForm');
  wireForm(f, r.planItems, other);
  f.onsubmit = async (e) => {
    e.preventDefault();
    try { await api(`/visits/${el.dataset.id}/plan`, { method: 'PUT', body: readForm(f) }); p.close(); toast(`Guardado. ${other} lo verá en la visita.`); rerender(); }
    catch (err) { toast(err.message); }
  };
});
act('prepReset', async (el) => {
  try { await api(`/visits/${el.dataset.id}/plan`, { method: 'PUT', body: { reset: true } }); toast('Vuelve a lo de siempre'); rerender(); }
  catch (e) { toast(e.message); }
});
