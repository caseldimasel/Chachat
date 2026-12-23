// Vacaciones y ausencias, para las dos partes.
// Quien limpia avisa de sus días: esas visitas no se hacen ni se cobran, y es el hogar quien elige qué hacer
// con cada una. El hogar avisa de los suyos: se pausan sus visitas habituales. Chachat nunca manda a otra persona.
import { route, act, api, navigate, rerender, S, esc, icon, toast, panel, store, nowMs } from '../core.js';
import { fmtDateLong, fmtTime, localParts, cap } from '../shared/time.js';
import { draft, saveDraft } from './search.js';

const today = () => localParts(nowMs()).date;
const plural = (n, a, b) => `${n} ${n === 1 ? a : b}`;
const span = (a, b) => (a === b ? `el ${fmtDateLong(a).toLowerCase()}` : `del ${fmtDateLong(a).toLowerCase()} al ${fmtDateLong(b).toLowerCase()}`);
const line = (x, extra = '') => `<li class="rel-v"><b class="small">${esc(cap(fmtDateLong(x.date)))} · ${fmtTime(x.start)}–${fmtTime(x.start + x.dur)}</b>${extra ? `<br><span class="small muted">${extra}</span>` : ''}</li>`;
const errBox = (m) => `<div class="note bad" role="alert">${icon('alert')}<div>${esc(m)}</div></div>`;
const dateFields = `<div class="row" style="gap:10px"><label class="field grow" style="margin-top:0"><span class="lbl">Primer día</span><input class="input" type="date" name="from" required min="__T__"/></label><label class="field grow" style="margin-top:0"><span class="lbl">Último día</span><input class="input" type="date" name="until" required min="__T__"/></label></div>`;

// Los dos formularios funcionan igual: al elegir las fechas se enseña qué pasa, y hasta entonces no se puede confirmar.
function wire(form, { url, render, count, label }) {
  const box = form.querySelector('[data-prev]'), btn = form.querySelector('button.primary');
  let last = null, seq = 0;
  const body = () => Object.fromEntries([...new FormData(form)].filter(([, v]) => v !== ''));
  const check = async () => {
    const b = body(), mine = ++seq;
    if (form.from.value) { form.until.min = form.from.value; if (form.until.value && form.until.value < form.from.value) form.until.value = form.from.value; b.until = form.until.value; }
    btn.disabled = true; last = null;
    if (!b.from || !b.until) { box.innerHTML = ''; return; }
    try { const { preview } = await api(url, { method: 'POST', body: { ...b, preview: true } }); if (mine !== seq) return; last = preview; const r = render(preview); box.innerHTML = r.html; btn.disabled = !r.ok; btn.textContent = label(preview); }
    catch (e) { if (mine === seq) box.innerHTML = errBox(e.message); }
  };
  form.addEventListener('change', check); check();
  form.addEventListener('submit', async (e) => {
    e.preventDefault(); if (!last || btn.disabled) return;
    btn.disabled = true;
    try { const r = await api(url, { method: 'POST', body: { ...body(), expected: count(last) } }); form.dispatchEvent(new CustomEvent('done', { detail: r })); }
    catch (err) { await check(); box.insertAdjacentHTML('afterbegin', errBox(err.message)); }
  });
}

// ───────── Quien limpia: «Me voy unos días» ─────────
route('/profesional/ausencias', async () => {
  if (!S.me) { navigate('/acceso'); return { body: '' }; }
  const { list } = await api('/pro/absences');
  const body = `<div class="pad section"><h1>Vacaciones y ausencias</h1><p class="small muted">Di qué días no puedes. Nadie podrá pedirte visitas y avisamos a las casas a las que ibas.</p>
    ${list.length ? `<div class="section"><h2 class="h3">Apuntadas</h2><ul class="rel-list">${list.map((a) => `<li class="rel-v"><b>${esc(cap(span(a.from, a.until)))}</b>${a.note ? `<br><span class="small">${esc(a.note)}</span>` : ''}<br><span class="xs muted">${a.visits ? `${plural(a.visits, 'visita no se hace', 'visitas no se hacen')}` : 'Sin visitas esos días'}</span><br><button type="button" class="btn ghost sm" data-act="absenceEnd" data-id="${a.id}">${a.from <= today() ? 'Ya he vuelto' : 'Quitar'}</button></li>`).join('')}</ul></div>` : ''}
    <form class="section" id="absForm"><h2 class="h3">Añadir días</h2><div style="margin-top:10px">${dateFields.replaceAll('__T__', today())}</div>
      <label class="field"><span class="lbl">Nota para ti (opcional)</span><input class="input" name="note" maxlength="120" placeholder="Solo la ves tú"/></label>
      <div data-prev aria-live="polite" class="section"></div>
      <button class="btn primary block section" disabled>Confirmar</button></form></div>`;
  return {
    title: 'Ausencias', body, backTo: '/profesional/agenda', mount: () => {
      const f = document.getElementById('absForm'); if (!f) return;
      wire(f, {
        url: '/pro/absences', count: (p) => p.visits.length, label: (p) => (p.visits.length ? 'Confirmar y avisar' : 'Confirmar'),
        render: (p) => ({ ok: true, html: `<div class="card flat">${p.visits.length ? `<p class="bold">${plural(p.visits.length, 'visita no se hará', 'visitas no se harán')}</p><ul class="rel-list">${p.visits.map((x) => line(x, `Casa de ${esc(x.clientName)}`)).join('')}</ul><p class="small" style="margin-top:6px">No las cobras. Cada casa decide si espera, busca otro día contigo u otra persona. No les decimos el motivo.</p>` : '<p class="small">Esos días no tienes visitas de Chachat.</p>'}
          ${p.outside.length ? `<hr><p class="bold">Casas de fuera</p><ul class="rel-list">${p.outside.map((x) => line(x, esc(x.name))).join('')}</ul><p class="small" style="margin-top:6px">Las quitamos de tu agenda, pero a estas casas tienes que avisarlas tú.</p>` : ''}</div>` }),
      });
      f.addEventListener('done', (e) => { toast(e.detail.notified ? `Apuntado. Hemos avisado a ${plural(e.detail.notified, 'casa', 'casas')}.` : 'Apuntado en tu agenda'); rerender(); });
    },
  };
});
act('absenceEnd', async (el) => { await api(`/pro/absences/${el.dataset.id}/end`, { method: 'POST', body: {} }); toast('Tu agenda vuelve a estar abierta. Las visitas que ya no se hacían no vuelven solas.'); rerender(); });

// ───────── Hogar: «No vamos a estar» ─────────
route('/mi-hogar/fuera', async () => {
  if (!S.me) { store.sset('ch.after', '/mi-hogar/fuera'); navigate('/acceso?motivo=Entra para avisar de tus días'); return { body: '' }; }
  const { homes } = await api('/client/overview');
  const body = `<div class="pad section"><h1>No vamos a estar</h1><p class="small muted">Pausamos tus visitas habituales de esos días y avisamos a quien viene. Después siguen solas, con el mismo horario y precio.</p>
    <form class="section" id="awayForm">${dateFields.replaceAll('__T__', today())}
      ${homes.length > 1 ? `<label class="field"><span class="lbl">¿En qué casa?</span><select class="input" name="homeId"><option value="">En todas</option>${homes.map((h) => `<option value="${h.id}">${esc(h.alias)}</option>`).join('')}</select></label>` : ''}
      <label class="field"><span class="lbl">Mensaje (opcional)</span><input class="input" name="reason" maxlength="200" placeholder="Ej.: vacaciones"/><span class="xs muted">Lo verá quien viene a tu casa.</span></label>
      <div data-prev aria-live="polite" class="section"></div>
      <button class="btn primary block section" disabled>Pausar</button></form></div>`;
  return {
    title: 'Vacaciones', body, backTo: '/mi-hogar', mount: () => {
      const f = document.getElementById('awayForm'); if (!f) return;
      const where = (x) => esc([x.firstName, homes.length > 1 ? x.homeName : null].filter(Boolean).join(' · '));
      wire(f, {
        url: '/client/away', count: (p) => p.pause.length, label: (p) => (p.pause.length ? `Pausar ${plural(p.pause.length, 'visita', 'visitas')}` : 'Pausar'),
        render: (p) => ({ ok: p.pause.length > 0, html: `<div class="card flat">${p.pause.length ? `<p class="bold">Se ${p.pause.length === 1 ? 'pausa 1 visita' : `pausan ${p.pause.length} visitas`}, sin coste</p><ul class="rel-list">${p.pause.map((x) => line(x, where(x))).join('')}</ul>` : '<p class="small">No tienes visitas habituales que pausar esos días.</p>'}
          ${p.keep.length ? `<hr><p class="bold">Siguen en pie</p><ul class="rel-list">${p.keep.map((x) => line(x, `${where(x)}. ${esc(x.reason)} <a href="/reservas/${x.requestId}">Ver</a>`)).join('')}</ul>` : ''}</div>` }),
      });
      f.addEventListener('done', (e) => { toast(`${plural(e.detail.paused, 'visita pausada', 'visitas pausadas')}. No se cobra nada.`); navigate(e.detail.keep.length ? '/reservas' : '/mi-hogar'); });
    },
  };
});

// ───────── Visitas que se han quedado sin hacer: el hogar elige ─────────
export function uncoveredCards(list) {
  if (!list?.length) return '';
  return `<div class="card section rel-cta"><p class="h3">${list.length === 1 ? 'Una visita se ha quedado sin hacer' : `${list.length} visitas se han quedado sin hacer`}</p><p class="small muted">No las pagas. Elige qué prefieres con cada una.</p>
    ${list.map((v) => `<button type="button" class="list-item unc" data-act="coverPick" data-v="${esc(JSON.stringify(v))}"><span class="grow"><b class="small">${esc(cap(fmtDateLong(v.date)))}</b><br><span class="xs muted">${fmtTime(v.start)}–${fmtTime(v.start + v.dur)} · ${esc(v.firstName)}${v.homeName ? ` · ${esc(v.homeName)}` : ''}</span></span><span class="small bold">Elegir</span>${icon('chev', 'sm')}</button>`).join('')}</div>`;
}
act('coverPick', (el) => {
  const v = JSON.parse(el.dataset.v);
  const p = panel(`<h2>${esc(v.firstName)} no puede venir el ${esc(fmtDateLong(v.date).toLowerCase())}</h2><p class="small muted">Era de ${fmtTime(v.start)} a ${fmtTime(v.start + v.dur)}. No pagas esta visita.</p>
    <div class="stack" style="margin-top:14px"><a class="btn secondary block" data-close href="/p/${v.profileId}">Otro día con ${esc(v.firstName)}</a><button type="button" class="btn secondary block" data-act="coverOther" data-v="${esc(el.dataset.v)}">Buscar a otra persona</button><button type="button" class="btn secondary block" data-act="coverSkip" data-id="${v.id}">Dejarla sin hacer</button><button type="button" class="btn ghost block" data-close>Decidir más tarde</button></div>
    <p class="xs muted" style="margin-top:10px">No enviamos a nadie por nuestra cuenta. Si buscas a otra persona, la eliges tú y no ve tu dirección hasta que haya una visita confirmada.</p>`, { label: 'Qué hacer con esta visita' });
  current = p;
});
let current = null;
const closePick = () => { current?.close(); current = null; };
act('coverSkip', async (el) => { await api(`/visits/${el.dataset.id}/cover`, { method: 'POST', body: { choice: 'sin' } }); closePick(); toast('De acuerdo. Las demás visitas siguen igual.'); rerender(); });
act('coverOther', (el) => {
  const v = JSON.parse(el.dataset.v);
  closePick();
  saveDraft({ ...draft(), zoneId: v.zoneId, tasks: v.tasks, freq: 'once', once: { date: v.date, start: v.start, dur: v.dur }, repeatWith: null, explore: false, filters: {} });
  navigate('/resultados');
});
