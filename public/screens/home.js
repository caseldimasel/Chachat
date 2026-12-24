// Portada: cabecera compacta, una sola barra de búsqueda y, debajo, perfiles y módulos personales.
// La barra abre el buscador a pantalla completa con tres secciones (¿Dónde? ¿Cuándo? ¿Qué necesitas?):
// solo una abierta; las demás, como resúmenes que se pueden tocar para editar.
// Documentado en docs/BUSCADOR-CHACHAT.md y docs/SERVICIOS-HOGAR.md.
import { route, act, api, navigate, S, store, esc, icon, logo, avatar, portrait, money, toast, panel, announce, nowMs, loc, rerender } from '../core.js';
import { CONFIG } from '../shared/config.js';
import { ZONES, zoneById, suggestPlaces, sinCobertura, placeLabel, distanceKm, SEARCH_TASKS, OTRAS, FUERA_DE_ALCANCE, taskById } from '../shared/catalog.js';
import { fmtTime, fmtDayNum, fmtDateLong, addDays, nextMonday, cap, dayNameByIdx, dayShortByIdx, localToMs, localParts, weekday, DAY_INITIALS } from '../shared/time.js';
import { horas, plural, resumenSemanal, visitas, lista } from '../shared/textos.js';
import { estimarTareas, preguntasPara, TAMANOS, VIVIENDAS, ESTADOS, PLANCHA, ORDEN } from '../shared/estimator.js';
import { expandSpec } from '../shared/schedule.js';
import { dibujo, LEMAS } from './dibujos.js';
import { introDone, calm } from '../intro.js';
import { draft, saveDraft, defaultDraft, specOf, whenIssue, freqUIOf, onceDates, FRANJAS, searchBody, clearSearchCache, calendarHtml, todayStr } from './search.js';

// Estado de la pantalla (no se guarda): si el buscador está abierto, qué sección, texto escrito, recuento.
const H = { ov: false, open: null, q: '', geo: '', month: null, startMonth: null, prefs: false, noDur: false, count: { seq: 0, n: null, key: '', state: 'idle' }, homes: null, touched: false, opener: null };
const recents = () => (store.get('ch.recentPlaces') || []).filter((id) => zoneById(id)).slice(0, 3);
const addRecent = (id) => store.set('ch.recentPlaces', [id, ...recents().filter((x) => x !== id)].slice(0, 3));

// ───────── tareas elegidas ─────────
// d.tasks: tareas del catálogo que filtran perfiles. d.otras: «Otras tareas del hogar» (texto libre,
// no filtra: se habla con la persona). d.tasksSet: la persona ya ha elegido (las búsquedas antiguas
// con d.svc cuentan como elegidas).
const isSet = (d) => !!(d.tasksSet || d.svc);
const chosen = (d) => (d.tasks || []).filter((t) => taskById(t));
export function tasksFor(d) { const t = chosen(d); return t.length ? t : ['habitual']; }
function tasksLabel(d, max = 3) {
  const names = chosen(d).map((t) => taskById(t).short);
  if (d.otras?.on) names.push('otras tareas');
  const ns = names.map((n, i) => (i ? n.toLowerCase() : cap(n)));
  if (ns.length <= max) return lista(ns);
  const rest = ns.length - (max - 1);
  return `${ns.slice(0, max - 1).join(', ')} y ${rest} ${rest === 1 ? 'tarea más' : 'tareas más'}`;
}

// ───────── duración por visita ─────────
const durOf = (d) => (d.freq === 'weekly' ? d.weekly.dur : d.once.dur) || 120;
function setDur(d, v) { const x = Math.max(CONFIG.booking.minDurationMin, Math.min(CONFIG.booking.maxDurationMin, v)); d.once.dur = x; d.weekly.dur = x; d.durMode = 'set'; }
function startOf(d) {
  const s = specOf(d);
  if (s.type === 'none' || s.window) return null;
  return s.start;
}

// ───────── resúmenes ─────────
function whereSummary(d) { return d.zoneId ? placeLabel(zoneById(d.zoneId)) : ''; }
const DAY_LBL = { hoy: 'Hoy', manana: 'Mañana', finde: 'Este fin de semana', flex: 'Cualquier día de esta semana' };
function timeLabel(mode, s, { short = false } = {}) {
  if (s.window) {
    if (mode === 'manana') return 'Por la mañana';
    if (mode === 'tarde') return 'Por la tarde';
    if (mode === 'proponer') return short ? 'Horario a convenir' : 'Que me propongan horario';
    return short ? `${fmtTime(s.window.from)}–${fmtTime(s.window.to)}` : `Entre las ${fmtTime(s.window.from)} y las ${fmtTime(s.window.to)}`;
  }
  return short ? `${fmtTime(s.start)}–${fmtTime(s.start + s.dur)}` : `A las ${fmtTime(s.start)}`;
}
const daysShort = (days) => cap(lista(days.map((x) => dayShortByIdx(x)), 'y'));
// «Viernes 25 de junio · Por la mañana» · «Martes y jueves · A las 10:00»
function whenSummary(d) {
  const fu = freqUIOf(d);
  if (!fu) return '';
  if (fu === 'unsure') return 'Todavía sin fecha';
  if (whenIssue(d)) return 'Revisa el horario: la visita no cabe';
  const s = specOf(d);
  if (s.type === 'none') return fu === 'once' ? 'Una vez · falta el día o la hora' : `${fu === 'weekly' ? 'Cada semana' : 'Cada dos semanas'} · faltan días u horario`;
  if (s.type === 'once') return `${DAY_LBL[d.once.dayMode] || cap(fmtDateLong(s.date))} · ${timeLabel(d.once.timeMode, s)}`;
  const k = s.anyOf;
  const dias = k ? `${visitas(k)} ${s.interval === 2 ? 'cada dos semanas' : 'por semana'} · ${cap(lista(s.days.map(dayNameByIdx), 'o'))}` : `${cap(lista(s.days.map(dayNameByIdx)))}${s.interval === 2 ? ', cada dos semanas' : ''}`;
  return `${dias} · ${d.weekly.custom && !s.window ? 'Horario distinto cada día' : timeLabel(d.weekly.timeMode, s)}`;
}
// Línea corta de la barra: «Mar y jue · 10:00–13:00» · «Vie 25 · Por la mañana»
function whenPill(d) {
  const fu = freqUIOf(d);
  if (!fu) return '';
  if (fu === 'unsure') return 'Sin fecha';
  const s = specOf(d);
  if (s.type === 'none') return '';
  if (s.type === 'once') {
    const dia = DAY_LBL[d.once.dayMode] || `${cap(dayShortByIdx(weekday(s.date)))} ${Number(s.date.slice(8))}`;
    return `${dia} · ${timeLabel(d.once.timeMode, s, { short: true })}`;
  }
  const dias = s.anyOf ? `${visitas(s.anyOf)}/sem.` : daysShort(s.days);
  return `${dias}${s.interval === 2 ? ' (cada 2 sem.)' : ''} · ${d.weekly.custom && !s.window ? 'Varios horarios' : timeLabel(d.weekly.timeMode, s, { short: true })}`;
}
function durText(d) { return d.durMode === 'chat' ? 'Horas a concretar' : `${horas(durOf(d))} por visita`; }
function whatSummary(d) {
  if (!isSet(d)) return '';
  return `${tasksLabel(d)}. ${durText(d)}`;
}
function pillLines(d) {
  const z = zoneById(d.zoneId);
  if (!z) return ['¿Dónde necesitas ayuda?', isSet(d) ? `${tasksLabel(d, 2)} · ${whenPill(d) || 'Cualquier día'}` : 'Cualquier día y hora'];
  const parts = [whenPill(d) || 'Cualquier día', isSet(d) ? tasksLabel(d, 2) : '', isSet(d) && d.durMode !== 'chat' && startOf(d) == null ? horas(durOf(d)) : ''].filter(Boolean);
  return [z.kind === 'barrio' ? z.name : placeLabel(z), parts.join(' · ')];
}

// ───────── piezas ─────────
const radio = (act, v, on, title, desc, extra = '') => `<button type="button" class="hs-opt" role="radio" aria-checked="${on}" data-act="${act}" data-v="${v}" ${extra}><span class="hs-dot" aria-hidden="true"></span><span><b>${title}</b>${desc ? `<span>${desc}</span>` : ''}</span></button>`;
const chip = (act, v, on, label, extra = '') => `<button type="button" class="hs-chip" aria-pressed="${on}" data-act="${act}" data-v="${v}" ${extra}>${label}</button>`;
const timeSel = (id, act, sel, min, max, extra = '') => `<select class="input hs-sel" id="${id}" data-change="${act}" ${extra}>${Array.from({ length: (max - min) / 30 + 1 }, (_, i) => min + i * 30).map((t) => `<option value="${t}" ${t === sel ? 'selected' : ''}>${fmtTime(t)}</option>`).join('')}</select>`;
const issueNote = (i) => `<div class="hs-warn" role="alert">${icon('alert', 'sm')}<div><p>${esc(i.text)}</p>${i.code === 'window' ? `<div class="hs-chips"><button type="button" class="hs-chip" data-act="hsFix" data-v="widen">Ampliar horario</button><button type="button" class="hs-chip" data-act="hsFix" data-v="dur">Cambiar duración</button></div>` : ''}</div></div>`;

// ¿Dónde?
function wherePanel(d) {
  const q = H.q;
  let list = '';
  if (!q) {
    const homes = (H.homes || []).filter((h) => zoneById(h.zoneId));
    const rec = recents().filter((id) => !homes.some((h) => h.zoneId === id));
    const ref = zoneById(d.zoneId) || zoneById(homes[0]?.zoneId) || zoneById(rec[0]);
    const near = ref ? ZONES.filter((z) => z.id !== ref.id && z.kind === 'barrio' && !rec.includes(z.id)).map((z) => ({ z, km: distanceKm(ref, z) })).sort((a, b) => a.km - b.km).slice(0, 3).map((x) => x.z) : [];
    const grp = (title, items) => (items.length ? `<p class="hs-grp">${title}</p>${items.join('')}` : '');
    list = grp('Tus viviendas', homes.map((h) => `<button type="button" class="hs-pl" role="option" data-act="hsPick" data-zone="${h.zoneId}">${icon('door', 'sm')}<span><b>${esc(h.label || 'Tu casa')}</b><span>${esc(placeLabel(zoneById(h.zoneId)))}</span></span></button>`))
      + grp('Búsquedas recientes', rec.map((id) => `<button type="button" class="hs-pl" role="option" data-act="hsPick" data-zone="${id}">${icon('clock', 'sm')}<span><b>${esc(zoneById(id).name)}</b><span>${esc(placeLabel(zoneById(id)))}</span></span></button>`))
      + grp('Zonas cercanas', near.map((z) => `<button type="button" class="hs-pl" role="option" data-act="hsPick" data-zone="${z.id}">${icon('pin', 'sm')}<span><b>${esc(z.name)}</b><span>${esc(placeLabel(z))}</span></span></button>`));
  } else {
    const found = suggestPlaces(q);
    list = found.map((z) => `<button type="button" class="hs-pl" role="option" data-act="hsPick" data-zone="${z.id}">${icon('pin', 'sm')}<span><b>${esc(z.name)}</b><span>${z.kind === 'ciudad' ? 'Toda la ciudad' : z.kind === 'municipio' ? 'Municipio · Madrid' : esc(z.city)}</span></span></button>`).join('')
      || `<p class="hs-msg" role="status">${sinCobertura(q) ? 'Todavía no tenemos profesionales en esta zona.' : 'No encontramos esa zona. Prueba a añadir el municipio o comprueba el código postal.'}</p>`;
  }
  return `<div class="hs-in">${icon('search', 'sm')}<input id="hsq" type="text" inputmode="search" autocomplete="off" placeholder="Ciudad, barrio o código postal" value="${esc(q)}" data-input="hsQ" role="combobox" aria-expanded="${!!list}" aria-controls="hs-sug" aria-autocomplete="list" aria-labelledby="hs-q-where"/></div>
    <p class="hs-help">No hace falta la dirección: con el barrio o el código postal basta.</p>
    <button type="button" class="hs-geo" data-act="hsGeo">${icon('target', 'sm')} Usar mi ubicación</button>
    ${H.geo ? `<p class="hs-msg" role="status">${esc(H.geo)}</p>` : ''}
    <div id="hs-sug" class="hs-sug" role="listbox" aria-label="Sugerencias">${list}</div>`;
}

// ¿Cuándo?
function whenPanel(d) {
  const fu = freqUIOf(d);
  const seg = `<div class="hs-seg" role="radiogroup" aria-labelledby="hs-q-when">${[['once', 'Una vez'], ['weekly', 'Cada semana'], ['biweekly', 'Cada dos semanas']].map(([v, l]) => `<button type="button" role="radio" aria-checked="${fu === v}" data-act="hsFreq" data-v="${v}">${l}</button>`).join('')}</div>
    <button type="button" class="hs-nodate" data-act="hsFreq" data-v="unsure" aria-pressed="${fu === 'unsure'}">Todavía no tengo fecha</button>`;
  if (!fu) return seg;
  if (fu === 'unsure') return seg + `<div class="hs-note">${icon('info', 'sm')}<span>Sin fecha no podemos comprobar quién está libre.</span></div><button type="button" class="btn secondary block hs-save" data-act="hsDone" data-k="when">Continuar</button>`;
  return seg + (fu === 'once' ? onceFlow(d) : weeklyFlow(d));
}
const timeChips = (act, tm, idp) => `<p class="hs-q" id="${idp}">¿A qué hora te viene bien?</p><div class="hs-chips" role="group" aria-labelledby="${idp}">
  ${chip(act, 'manana', tm === 'manana', 'Por la mañana')}${chip(act, 'tarde', tm === 'tarde', 'Por la tarde')}${chip(act, 'hora', tm === 'hora' || tm === 'misma', 'Elegir una hora')}${chip(act, 'flex', tm === 'flex', 'Tengo flexibilidad')}</div>`;
function onceFlow(d) {
  const o = d.once;
  const t = todayStr();
  const lateToday = localParts(nowMs()).min + 30 + o.dur > 21 * 60;
  const dm = o.dayMode;
  const ym = H.month || (o.date || t).slice(0, 7);
  let html = `<div class="hs-chips hs-quick" role="group" aria-label="Atajos de fecha">
    ${chip('hsDay', 'hoy', dm === 'hoy', 'Hoy', lateToday ? 'disabled aria-disabled="true" title="Hoy ya no da tiempo"' : '')}${chip('hsDay', 'manana', dm === 'manana', 'Mañana')}${chip('hsDay', 'finde', dm === 'finde', 'Este fin de semana')}</div>
    <div class="hs-cal">${calendarHtml(ym, dm === 'fecha' ? o.date : null, { min: t, max: addDays(t, 90), act: 'hsDate', nav: 'hsMonth' })}</div>`;
  if (dm === 'flex') html += `<p class="hs-help">El primer hueco de cada persona en 7 días.</p>`;
  if (!onceDates(d).length) return html;
  const tm = o.timeMode;
  html += timeChips('hsTime', tm, 'hs-tq');
  if (tm === 'manana' || tm === 'tarde') html += `<p class="hs-help">De ${fmtTime(FRANJAS[tm].from)} a ${fmtTime(FRANJAS[tm].to)}. La visita tiene que caber entera en ese tramo.</p>`;
  if (tm === 'hora') {
    const ds = onceDates(d);
    const onlyToday = ds.length === 1 && ds[0] === t;
    const minT = onlyToday ? Math.ceil((localParts(nowMs()).min + 30) / 30) * 30 : 7 * 60;
    const opts = [];
    for (let x = 7 * 60; x + 60 <= 22 * 60; x += 30) opts.push(`<button type="button" class="time-btn" data-act="hsStart" data-v="${x}" aria-pressed="${o.start === x}" ${x < minT ? 'disabled' : ''}>${fmtTime(x)}</button>`);
    html += `<div class="time-grid hs-times" role="group" aria-label="Hora de inicio">${opts.join('')}</div>`;
  }
  if (tm === 'flex') {
    const w = o.window || { from: 9 * 60, to: 13 * 60 };
    html += `<p class="hs-q" id="hs-rq">¿Entre qué horas podría venir?</p><div class="hs-range" role="group" aria-labelledby="hs-rq"><label>Desde ${timeSel('hsWf', 'hsWin', w.from, 7 * 60, 21 * 60, 'data-e="from"')}</label><label>Hasta ${timeSel('hsWt', 'hsWin', w.to, 8 * 60, 22 * 60, 'data-e="to"')}</label></div>`;
  }
  const issue = whenIssue(d);
  if (issue) html += issueNote(issue);
  if (specOf(d).type === 'once') html += `<p class="hs-sum" aria-live="polite">${icon('check', 'sm')} ${esc(whenSummary(d))}</p><button type="button" class="btn secondary block hs-save" data-act="hsDone" data-k="when">Continuar</button>`;
  return html;
}
const shortDay = (date) => `${dayShortByIdx(weekday(date))} ${Number(date.slice(8))} ${['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'][Number(date.slice(5, 7)) - 1]}`;
function weeklyFlow(d) {
  const w = d.weekly;
  const t = todayStr();
  const n = w.days.length;
  let html = `<p class="hs-q" id="hs-wdq">¿Qué días te gustaría que viniera?</p>
    <div class="days hs-days" role="group" aria-labelledby="hs-wdq">${DAY_INITIALS.map((l, i) => `<button type="button" class="day-btn" data-act="hsWd" data-v="${i + 1}" aria-pressed="${w.days.includes(i + 1)}" aria-label="${cap(dayNameByIdx(i + 1))}">${l}</button>`).join('')}</div>
    <div class="hs-chips" style="margin-top:8px">${chip('hsWdQuick', 'lv', w.days.join() === '1,2,3,4,5', 'De lunes a viernes')}${chip('hsWdQuick', 'fs', w.days.join() === '6,7', 'Fines de semana')}</div>`;
  if (!n) return html;
  const k = w.anyOf > 0 && w.anyOf < n ? w.anyOf : n;
  if (n > 1) {
    html += `<button type="button" class="hs-check" role="checkbox" aria-checked="${k < n}" data-act="hsAny">${icon('check', 'sm')}<span>Cualquiera de estos días me viene bien</span></button>`;
    if (k < n) html += `<div class="hs-dur"><div class="stepper" role="group" aria-label="Visitas por semana"><button type="button" data-act="hsK" data-v="-1" aria-label="Una visita menos" ${k <= 1 ? 'disabled' : ''}>−</button><span class="v" aria-live="polite">${plural(k, 'visita por semana', 'visitas por semana')}</span><button type="button" data-act="hsK" data-v="1" aria-label="Una visita más" ${k >= n - 1 ? 'disabled' : ''}>+</button></div></div><p class="hs-help">El día lo elige cada persona según su disponibilidad.</p>`;
    else html += `<p class="hs-help">${visitas(n)} por semana.</p>`;
  }
  const tm = w.custom ? 'porDia' : w.timeMode;
  html += timeChips('hsWTime', tm, 'hs-hq');
  if (n > 1 && k === n) html += `<button type="button" class="hs-link" data-act="hsWTime" data-v="porDia" aria-pressed="${tm === 'porDia'}">Elegir un horario diferente para cada día</button>`;
  if (tm === 'manana' || tm === 'tarde') html += `<p class="hs-help">De ${fmtTime(FRANJAS[tm].from)} a ${fmtTime(FRANJAS[tm].to)}. La visita tiene que caber entera en ese tramo.</p>`;
  if (tm === 'misma') html += `<label class="hs-range"><span>Empieza a las</span> ${timeSel('hsWs', 'hsWStart', w.start, 7 * 60, 21 * 60)}</label>`;
  if (tm === 'porDia') html += `<div class="hs-perday">${w.days.map((wd) => { const pd = w.perDay[wd] || { start: w.start, dur: w.dur }; return `<label class="hs-range"><span>${cap(dayNameByIdx(wd))}</span> ${timeSel('hsPd' + wd, 'hsPerDay', pd.start, 7 * 60, 21 * 60, `data-wd="${wd}"`)}</label>`; }).join('')}<p class="hs-help">Cada día dura lo mismo: lo eliges en «¿Qué necesitas?».</p></div>`;
  if (tm === 'flex') { const win = w.window || { from: 9 * 60, to: 13 * 60 }; html += `<div class="hs-range" role="group" aria-label="Franja"><label>Desde ${timeSel('hsWwf', 'hsWWin', win.from, 7 * 60, 21 * 60, 'data-e="from"')}</label><label>Hasta ${timeSel('hsWwt', 'hsWWin', win.to, 8 * 60, 22 * 60, 'data-e="to"')}</label></div>`; }
  if (!tm) return html;
  const sm = w.startMode;
  html += `<p class="hs-q" id="hs-sq">¿Cuándo quieres empezar?</p><div class="hs-chips" role="group" aria-labelledby="hs-sq">${chip('hsStartW', 'ya', sm === 'ya', 'Esta semana')}${chip('hsStartW', 'next', sm === 'next', 'La semana que viene')}${chip('hsStartW', 'fecha', sm === 'fecha', 'Elegir fecha')}</div>`;
  if (sm === 'fecha') html += `<div class="hs-cal">${calendarHtml(H.startMonth || w.startDate.slice(0, 7), w.startDate, { min: addDays(t, 1), max: addDays(t, 60), act: 'hsStartDate', nav: 'hsStartMonth' })}</div>`;
  const issue = whenIssue(d);
  if (issue) html += issueNote(issue);
  const s = specOf(d);
  if (s.type === 'weekly') {
    const sl = expandSpec(s);
    let next = '';
    if (s.interval === 2) {
      next = s.anyOf ? `Semanas: ${lista([...new Set(sl.map((x) => x.date))].reduce((acc, dt) => { const wk = addDays(dt, 1 - weekday(dt)); if (!acc.includes(wk)) acc.push(wk); return acc; }, []).slice(0, 3).map((m) => `la del ${shortDay(m)}`))}…` : `Próximas visitas: ${sl.slice(0, 3).map((x) => shortDay(x.date)).join(', ')}…`;
    }
    html += `<div class="hs-sumbox" aria-live="polite"><p><b>${esc(whenSummary(d))}</b></p>${next ? `<p>${esc(next)}</p>` : ''}<p>${esc(resumenSemanal(s).find((x) => x.startsWith('Primera')) || '')}</p></div><button type="button" class="btn secondary block hs-save" data-act="hsDone" data-k="when">Continuar</button>`;
  }
  return html;
}

// ¿Qué necesitas?
function whatPanel(d) {
  const sel = new Set(isSet(d) ? chosen(d) : []);
  const card = (id, name, desc, ic, on) => `<button type="button" class="hs-task" aria-pressed="${on}" data-act="hsTask" data-v="${id}">${icon(ic)}<b>${esc(name)}</b><span>${esc(desc)}</span></button>`;
  let html = `<p class="hs-help" id="hs-tk-h">Puedes elegir varias opciones.</p>
    <div class="hs-tasks" role="group" aria-labelledby="hs-q-what hs-tk-h">${SEARCH_TASKS.map((t) => card(t.id, t.name, t.desc, t.icon, sel.has(t.id))).join('')}${card(OTRAS.id, OTRAS.name, 'Cuéntanos qué necesitas.', OTRAS.icon, !!d.otras?.on)}</div>`;
  if (d.otras?.on) {
    const txt = d.otras.text || '';
    const fuera = FUERA_DE_ALCANCE.some((w) => txt.toLowerCase().includes(w));
    html += `<label class="hs-q" for="hsOtras">¿Qué más necesitas en casa?</label>
      <textarea id="hsOtras" class="input" rows="2" maxlength="200" placeholder="Por ejemplo: regar las plantas o ordenar la despensa" data-change="hsOtras">${esc(txt)}</textarea>
      <p class="hs-help">Solo tareas del hogar. No cuidado de personas ni reparaciones.</p>
      ${fuera ? `<div class="hs-warn" role="alert">${icon('alert', 'sm')}<div><p>Eso queda fuera de lo que se puede contratar en Chachat. Puedes buscar ayuda para las tareas del hogar.</p></div></div>` : ''}
      ${!sel.size ? `<div class="hs-note">${icon('info', 'sm')}<span>Te enseñamos a quien ofrece limpieza de casa. Pregúntale por chat si puede ayudarte con lo demás.</span></div>` : ''}`;
  }
  if (!sel.size && !d.otras?.on) return html;
  const dur = durOf(d);
  const st = startOf(d);
  if (d.durMode === 'chat') {
    html += `<p class="hs-q">¿Cuántas horas necesitas?</p><div class="hs-note">${icon('chat', 'sm')}<span>Lo hablarás con el profesional. Te enseñamos su precio por hora.</span></div><button type="button" class="hs-link" data-act="hsDurSet">Elegir las horas ahora</button>`;
  } else {
    html += `<p class="hs-q" id="hs-uq">¿Cuántas horas necesitas?</p>
      <div class="hs-dur"><div class="stepper" role="group" aria-labelledby="hs-uq"><button type="button" id="hsDurMinus" data-act="hsDur" data-v="-30" aria-label="Media hora menos" ${dur <= CONFIG.booking.minDurationMin ? 'disabled' : ''}>−</button><span class="v" aria-live="polite">${horas(dur)}</span><button type="button" id="hsDurPlus" data-act="hsDur" data-v="30" aria-label="Media hora más" ${dur >= CONFIG.booking.maxDurationMin ? 'disabled' : ''}>+</button></div>
      ${st != null ? `<span class="hs-range-t">De ${fmtTime(st)} a ${fmtTime(st + dur)}</span>` : ''}</div>
      <button type="button" class="hs-link" data-act="hsNoDur" aria-expanded="${H.noDur}">No sé cuántas horas necesito</button>
      ${H.noDur ? `<div class="hs-chips"><button type="button" class="hs-chip" data-act="hsEst">Ayúdame a calcularlo</button><button type="button" class="hs-chip" data-act="hsDurChat">Prefiero hablarlo con el profesional</button></div>` : ''}`;
  }
  const issue = whenIssue(d);
  if (issue) html += issueNote(issue);
  html += `<button type="button" class="hs-more" aria-expanded="${H.prefs}" aria-controls="hs-prefs" data-act="hsPrefs">${icon(H.prefs ? 'minus' : 'plus', 'sm')} Añadir preferencias</button>${H.prefs ? prefsHtml(d) : ''}
    <button type="button" class="btn secondary block hs-save" data-act="hsDone" data-k="what">Continuar</button>`;
  return html;
}
function prefsHtml(d) {
  const f = d.filters || {};
  const pr = d.prefs || {};
  const rate = f.maxRate || 0;
  return `<div id="hs-prefs" class="hs-prefs">
    <p class="hs-q" id="hs-p1">¿Quién pone los productos?</p><div class="hs-chips" role="radiogroup" aria-labelledby="hs-p1">${[['igual', 'Me da igual'], ['yo', 'Los pongo yo'], ['ella', 'Que los traiga la persona']].map(([v, l]) => chip('hsProd', v, (pr.products || 'igual') === v, l, 'role="radio"')).join('')}</div>
    <p class="hs-q" id="hs-p2">¿Hay mascotas en casa?</p><div class="hs-chips" role="radiogroup" aria-labelledby="hs-p2">${chip('hsPets', 'no', !f.pets, 'No', 'role="radio"')}${chip('hsPets', 'si', !!f.pets, 'Sí', 'role="radio"')}</div>
    <p class="hs-q" id="hs-p3">Presupuesto máximo por hora</p><div class="hs-chips" role="radiogroup" aria-labelledby="hs-p3">${[0, 1500, 1800, 2000, 2500].map((v) => chip('hsBudget', v, rate === v, v ? `Hasta ${money(v)}` : 'Sin límite', 'role="radio"')).join('')}</div>
    <p class="hs-q" id="hs-p4">¿Qué es lo más importante para ti?</p><div class="hs-chips" role="radiogroup" aria-labelledby="hs-p4">${[['recommended', 'Que encaje con mi horario'], ['price', 'El precio'], ['distance', 'Que viva cerca'], ['rating', 'Las valoraciones']].map(([v, l]) => chip('hsSort', v, (d.sort || 'recommended') === v, l, 'role="radio"')).join('')}</div>
    <label class="hs-q" for="hsNote">¿Algo más que debamos saber? <span class="muted">(opcional)</span></label>
    <textarea id="hsNote" class="input" rows="2" maxlength="300" placeholder="Por ejemplo: tengo un gato tranquilo" data-change="hsNote">${esc(d.details?.note || '')}</textarea>
    <p class="hs-help">No escribas aquí tu dirección.</p></div>`;
}

// ───────── buscador a pantalla completa ─────────
const SECS = [
  ['where', 'pin', '¿Dónde?', '¿Dónde necesitas ayuda?', 'Barrio, ciudad o código postal', whereSummary, wherePanel],
  ['when', 'calendar', '¿Cuándo?', '¿Para cuándo necesitas ayuda?', 'Cualquier día · Cualquier horario', whenSummary, whenPanel],
  ['what', 'broom', '¿Qué necesitas?', '¿Con qué necesitas ayuda?', 'Tareas y horas', whatSummary, whatPanel],
];
function searchHtml(d) {
  return SECS.map(([k, ic, lbl, q, ph, sum, inner]) => (H.open === k
    ? `<section class="hso-sec open" id="hs-p-${k}" aria-labelledby="hs-q-${k}"><h2 class="hso-q" id="hs-q-${k}" tabindex="-1">${q}</h2>${inner(d)}</section>`
    : `<button type="button" class="hso-sec mini ${sum(d) ? 'done' : ''}" id="hs-h-${k}" data-act="hsToggle" data-k="${k}" aria-expanded="false" aria-controls="hs-p-${k}"><span class="hso-l">${lbl}</span><span class="hso-v">${esc(sum(d) || ph)}</span></button>`)).join('');
}
function overlayHtml(d) {
  return `<div class="hso-top"><button type="button" class="icon-btn" data-act="hsClose" aria-label="Cerrar el buscador">${icon('close')}</button><p class="hso-title" id="hso-t">Buscar ayuda en casa</p><span style="width:44px"></span></div>
    <div class="hso-body" id="hs">${searchHtml(d)}<p class="hs-msg" id="hsMsg" role="status" aria-live="polite"></p></div>
    <div class="hso-bar"><button type="button" class="hso-clear" data-act="hsClear">Borrar todo</button><button type="button" class="btn primary hs-go" id="hsGo" data-act="hsGo">${esc(goLabel(d))}</button></div>`;
}
function onKey(e) {
  const ov = document.getElementById('hso');
  if (!ov || document.querySelector('.backdrop')) return; // un panel abierto encima se cierra primero
  if (e.key === 'Escape') { e.preventDefault(); closeOverlay(); return; }
  if (e.key === 'Tab') {
    const f = [...ov.querySelectorAll('button,a,input,select,textarea')].filter((x) => !x.disabled && x.offsetParent !== null);
    if (!f.length) return;
    if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
    else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
  }
}
export function openOverlay(k) {
  const d = draft();
  H.opener = document.activeElement;
  H.open = k || openNext(d) || 'where';
  let ov = document.getElementById('hso');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'hso'; ov.className = 'hso'; ov.setAttribute('role', 'dialog'); ov.setAttribute('aria-modal', 'true'); ov.setAttribute('aria-labelledby', 'hso-t');
    document.body.appendChild(ov);
    document.addEventListener('keydown', onKey);
  }
  H.ov = true;
  ov.innerHTML = overlayHtml(d);
  document.documentElement.classList.add('hso-lock');
  requestAnimationFrame(() => ov.classList.add('in'));
  const f = H.open === 'where' ? document.getElementById('hsq') : document.getElementById(`hs-q-${H.open}`);
  f?.focus({ preventScroll: true });
  scheduleCount();
}
// Cerrar conserva el borrador. Nunca reserva ni busca.
export function closeOverlay({ restoreFocus = true } = {}) {
  const ov = document.getElementById('hso');
  H.ov = false;
  document.documentElement.classList.remove('hso-lock');
  document.removeEventListener('keydown', onKey);
  if (ov) ov.remove();
  paintPill();
  if (restoreFocus && H.opener?.isConnected) H.opener.focus();
}
window.addEventListener('popstate', () => { if (H.ov) closeOverlay({ restoreFocus: false }); });
function pillHtml(d) {
  const [l1, l2] = pillLines(d);
  return `<button type="button" class="hs-pill-main" data-act="hsOpen" aria-haspopup="dialog" aria-label="${esc(d.zoneId ? `Editar búsqueda: ${l1}, ${l2}` : 'Buscar: ¿Dónde necesitas ayuda?')}">${icon('search')}<span class="t"><b>${esc(l1)}</b><span>${esc(l2)}</span></span></button>
    <button type="button" class="hs-pill-f" data-act="hsOpen" data-k="what" data-prefs="1" aria-label="Preferencias de búsqueda">${icon('filter', 'sm')}</button>`;
}
function paintPill() { const p = document.getElementById('hsPill'); if (p) p.innerHTML = pillHtml(draft()); }

// ───────── botón con recuento real ─────────
// Nunca muestra un 0 provisional: mientras se calcula conserva una etiqueta sin número; si la respuesta
// llega tarde (otra búsqueda más reciente), se descarta. Un fallo técnico no se muestra como «0».
function goLabel(d) {
  if (!d.zoneId) return 'Ver profesionales';
  const hasWhen = specOf(d).type !== 'none';
  const c = H.count;
  if (c.key !== countKey(d) || c.n == null) return hasWhen ? 'Ver quién puede venir' : 'Ver profesionales';
  if (c.n === 0) return hasWhen ? 'Ver quién puede venir' : 'Ver profesionales';
  return `Ver ${c.n} ${c.n === 1 ? 'profesional' : 'profesionales'}`;
}
const countKey = (d) => JSON.stringify(searchBody(d, { tasks: tasksFor(d) }));
let countTimer = null;
function scheduleCount() {
  const d = draft();
  clearTimeout(countTimer);
  if (!d.zoneId || whenIssue(d)) return;
  const key = countKey(d);
  if (H.count.key === key && H.count.n != null) return;
  const seq = ++H.count.seq;
  countTimer = setTimeout(async () => {
    try {
      const r = await api('/search', { method: 'POST', body: JSON.parse(key) });
      if (seq !== H.count.seq) return;
      H.count = { ...H.count, n: r.total, key };
    } catch {
      if (seq !== H.count.seq) return;
      H.count = { ...H.count, n: null, key: '' };
    }
    const b = document.getElementById('hsGo');
    if (b) b.textContent = goLabel(draft());
  }, 250);
}

function paintHS({ focus } = {}) {
  const box = document.getElementById('hs');
  if (!box) return;
  const d = draft();
  d.tasks = isSet(d) ? chosen(d) : d.tasks;
  saveDraft(d);
  const active = document.activeElement;
  const keep = focus || (active && box.contains(active) ? (active.id || (active.dataset.act ? `[data-act="${active.dataset.act}"][data-v="${active.dataset.v ?? ''}"]` : null)) : null);
  box.innerHTML = searchHtml(d) + '<p class="hs-msg" id="hsMsg" role="status" aria-live="polite"></p>';
  const go = document.getElementById('hsGo');
  if (go) go.textContent = goLabel(d);
  if (keep) {
    const el = keep.startsWith('[') ? box.querySelector(keep) : document.getElementById(keep);
    if (el) { el.focus({ preventScroll: true }); if (el.id === 'hsq') { const v = el.value; el.setSelectionRange?.(v.length, v.length); } }
  }
  clearSearchCache();
  scheduleCount();
}
const upd = (fn, opts) => { const d = draft(); fn(d); saveDraft(d); H.touched = true; paintHS(opts); };
function openNext(d) {
  if (!d.zoneId) return 'where';
  if (freqUIOf(d) == null || (freqUIOf(d) !== 'unsure' && specOf(d).type === 'none')) return 'when';
  if (!isSet(d)) return 'what';
  return null;
}
const msg = (t) => { const m = document.getElementById('hsMsg'); if (m) m.textContent = t; };
const show = (k, focus) => { H.open = k; paintHS({ focus: focus || `hs-q-${k}` }); document.getElementById('hs')?.scrollTo?.({ top: 0 }); };

// ───────── acciones ─────────
act('hsOpen', (el) => { if (el?.dataset?.prefs) H.prefs = true; openOverlay(el?.dataset?.k); });
act('editSearch', () => openOverlay());
act('hsClose', () => closeOverlay());
act('hsToggle', (el) => { show(el.dataset.k); if (el.dataset.k === 'where') setTimeout(() => document.getElementById('hsq')?.focus(), 20); });
act('hsQ', (el) => {
  H.q = el.value; H.geo = '';
  const list = document.getElementById('hs-sug');
  if (!list) return;
  const tmp = document.createElement('div');
  tmp.innerHTML = wherePanel(draft());
  list.innerHTML = tmp.querySelector('#hs-sug').innerHTML;
  el.setAttribute('aria-expanded', String(!!list.children.length));
});
act('hsPick', (el) => actsPick(el));
act('hsGeo', (el) => {
  if (!navigator.geolocation) { H.geo = 'Puedes escribir tu barrio o código postal para continuar.'; paintHS({ focus: 'hsq' }); return; }
  el.textContent = 'Buscando dónde estás…';
  navigator.geolocation.getCurrentPosition((pos) => {
    const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    const best = ZONES.map((z) => ({ z, km: distanceKm(here, z) })).sort((a, b) => a.km - b.km)[0];
    if (!best || best.km > 25) { H.geo = 'Todavía no tenemos profesionales en esta zona.'; paintHS({ focus: 'hsq' }); return; }
    actsPick({ dataset: { zone: best.z.id } });
  }, () => { H.geo = 'Puedes escribir tu barrio o código postal para continuar.'; paintHS({ focus: 'hsq' }); }, { timeout: 8000, maximumAge: 600000 });
});
function actsPick(el) {
  H.q = ''; H.geo = ''; addRecent(el.dataset.zone);
  const d = draft(); d.zoneId = el.dataset.zone; saveDraft(d); H.touched = true;
  announce(`Zona: ${placeLabel(zoneById(el.dataset.zone))}`);
  show(openNext(d) || 'when');
}

act('hsFreq', (el) => upd((d) => {
  const v = el.dataset.v;
  d.explore = v === 'unsure';
  if (v === 'once') d.freq = 'once';
  else if (v === 'unsure') d.freq = 'none';
  else {
    d.freq = 'weekly'; d.weekly.interval = v === 'biweekly' ? 2 : 1;
    if (!d.weekly.startMode) { d.weekly.startMode = 'ya'; d.weekly.startDate = addDays(todayStr(), 1); }
    if (!d.weekly.startDate || d.weekly.startDate <= todayStr()) d.weekly.startDate = addDays(todayStr(), 1);
    d.weekly.weeks = d.weekly.weeks || 4;
  }
}));
act('hsDay', (el) => upd((d) => {
  d.once.dayMode = el.dataset.v;
}));
act('hsDate', (el) => upd((d) => { d.once.date = el.dataset.date; d.once.dayMode = 'fecha'; }, { focus: 'hs-tq' }));
act('hsMonth', (el) => { H.month = el.dataset.m; paintHS(); });
act('hsTime', (el) => upd((d) => {
  d.once.timeMode = el.dataset.v;
  if (el.dataset.v === 'flex' && !d.once.window) d.once.window = { from: 9 * 60, to: 13 * 60 };
}));
act('hsStart', (el) => upd((d) => { d.once.start = Number(el.dataset.v); d.once.timeMode = 'hora'; }));
const fixWin = (w, e) => { if (w.to <= w.from) { if (e === 'from') w.to = Math.min(22 * 60, w.from + 60); else w.from = Math.max(7 * 60, w.to - 60); } return w; };
act('hsWin', (el) => upd((d) => { const w = { ...(d.once.window || { from: 540, to: 780 }) }; w[el.dataset.e] = Number(el.value); d.once.window = fixWin(w, el.dataset.e); }));
act('hsWd', (el) => upd((d) => { const n = Number(el.dataset.v); const w = d.weekly; w.adapt = false; w.days = w.days.includes(n) ? w.days.filter((x) => x !== n) : [...w.days, n].sort(); if (w.anyOf >= w.days.length) w.anyOf = 0; if (w.days.length < 2) w.custom = false; }));
act('hsWdQuick', (el) => upd((d) => { const w = d.weekly; w.adapt = false; w.days = el.dataset.v === 'fs' ? [6, 7] : [1, 2, 3, 4, 5]; w.anyOf = 0; }));
act('hsAny', () => upd((d) => { const w = d.weekly; w.anyOf = w.anyOf > 0 && w.anyOf < w.days.length ? 0 : 1; if (w.anyOf) w.custom = false; }));
act('hsK', (el) => upd((d) => { const w = d.weekly; const n = w.days.length; const k = (w.anyOf > 0 ? w.anyOf : n) + Number(el.dataset.v); w.anyOf = Math.max(1, Math.min(n - 1, k)); }));
act('hsStartW', (el) => upd((d) => {
  const w = d.weekly; const t = todayStr(); w.startMode = el.dataset.v;
  if (el.dataset.v === 'ya') w.startDate = addDays(t, 1);
  if (el.dataset.v === 'next') w.startDate = nextMonday(t) > addDays(t, 1) ? nextMonday(t) : addDays(nextMonday(t), 7);
  if (el.dataset.v === 'fecha') H.startMonth = w.startDate.slice(0, 7);
  w.removed = [];
}));
act('hsStartDate', (el) => upd((d) => { d.weekly.startDate = el.dataset.date; d.weekly.removed = []; }));
act('hsStartMonth', (el) => { H.startMonth = el.dataset.m; paintHS(); });
act('hsWTime', (el) => upd((d) => {
  const w = d.weekly; const v = el.dataset.v;
  w.custom = v === 'porDia';
  w.timeMode = v === 'hora' ? 'misma' : v;
  if (v === 'flex' && !w.window) w.window = { from: 9 * 60, to: 13 * 60 };
}));
act('hsWStart', (el) => upd((d) => { d.weekly.start = Number(el.value); }));
act('hsPerDay', (el) => upd((d) => { const w = d.weekly; w.perDay[el.dataset.wd] = { start: Number(el.value), dur: w.dur }; }));
act('hsWWin', (el) => upd((d) => { const w = { ...(d.weekly.window || { from: 540, to: 780 }) }; w[el.dataset.e] = Number(el.value); d.weekly.window = fixWin(w, el.dataset.e); }));
// Incompatibilidad duración / franja: solo cambia lo que la persona elige.
act('hsFix', (el) => upd((d) => {
  const i = whenIssue(d);
  if (!i || i.code !== 'window') return;
  const tgt = i.scope === 'weekly' ? d.weekly : d.once;
  if (el.dataset.v === 'widen') {
    const w = { from: i.from, to: i.to };
    w.to = Math.min(22 * 60, w.from + i.dur);
    if (w.to - w.from < i.dur) w.from = w.to - i.dur;
    tgt.timeMode = 'flex';
    tgt.window = w;
    announce(`Horario: entre las ${fmtTime(w.from)} y las ${fmtTime(w.to)}`);
  } else { H.open = 'what'; setDur(d, i.len); announce(`Duración: ${horas(i.len)}`); }
}));
act('hsTask', (el) => upd((d) => {
  const v = el.dataset.v;
  if (!isSet(d)) d.tasks = [];
  d.tasksSet = true; delete d.svc;
  if (v === 'otras') d.otras = { ...(d.otras || {}), on: !d.otras?.on };
  else { const t = chosen(d); d.tasks = t.includes(v) ? t.filter((x) => x !== v) : [...t, v]; }
}));
act('hsOtras', (el) => { const d = draft(); d.otras = { on: true, text: el.value.slice(0, 200) }; saveDraft(d); paintHS({ focus: 'hsOtras' }); });
act('hsDur', (el) => upd((d) => setDur(d, durOf(d) + Number(el.dataset.v))));
act('hsNoDur', () => { H.noDur = !H.noDur; paintHS(); });
act('hsDurChat', () => upd((d) => { d.durMode = 'chat'; H.noDur = false; }));
act('hsDurSet', () => upd((d) => { d.durMode = 'set'; }, { focus: 'hsDurPlus' }));
act('hsPrefs', () => { H.prefs = !H.prefs; paintHS(); });
act('hsProd', (el) => upd((d) => { d.prefs = { ...(d.prefs || {}), products: el.dataset.v }; d.details = { ...d.details, products: el.dataset.v === 'ella' ? 'profesional' : 'cliente' }; d.filters = { ...d.filters }; if (el.dataset.v === 'ella') d.filters.products = 'profesional'; else delete d.filters.products; }));
act('hsPets', (el) => upd((d) => { d.filters = { ...d.filters }; if (el.dataset.v === 'si') d.filters.pets = true; else delete d.filters.pets; d.details = { ...d.details, pets: el.dataset.v === 'si' ? 'Sí' : '' }; }));
act('hsBudget', (el) => upd((d) => { d.filters = { ...d.filters }; const v = Number(el.dataset.v); if (v) d.filters.maxRate = v; else delete d.filters.maxRate; }));
act('hsSort', (el) => upd((d) => { d.sort = el.dataset.v; }));
act('hsNote', (el) => { const d = draft(); d.details = { ...d.details, note: el.value.slice(0, 300) }; saveDraft(d); });
act('hsDone', (el) => { const d = draft(); const nx = openNext(d); if (nx && nx !== el.dataset.k) show(nx); else { H.open = null; paintHS({ focus: 'hsGo' }); } });
// «Borrar todo»: vacía el borrador (no toca reservas ni cuentas). Se puede deshacer.
act('hsClear', () => {
  const before = draft();
  saveDraft(defaultDraft()); clearSearchCache(); store.del('ch.searchedAt');
  H.q = ''; H.prefs = false; H.noDur = false; H.count = { ...H.count, n: null, key: '' };
  show('where', 'hsq');
  toast('Has borrado la búsqueda.', { undo: () => { saveDraft(before); if (H.ov) paintHS(); paintPill(); } });
});
function go() {
  const d = draft();
  d.tasks = tasksFor(d);
  if (!d.zoneId) { show('where', 'hsq'); msg('Dinos dónde necesitas ayuda.'); return; }
  const issue = whenIssue(d);
  if (issue) { show('when'); msg(issue.text); return; }
  // Basta con la zona: sin fecha enseñamos perfiles y avisamos de que no se ha comprobado la disponibilidad.
  d.explore = specOf(d).type === 'none';
  saveDraft(d); clearSearchCache();
  store.set('ch.searchedAt', Date.now());
  H.touched = false;
  closeOverlay({ restoreFocus: false });
  if (loc().pathname === '/resultados') rerender(); else navigate('/resultados');
}
act('hsGo', go);

// ───────── «Ayúdame a calcularlo» (solo pregunta lo que importa para las tareas elegidas) ─────────
function openEstimator() {
  const d = draft();
  const tasks = [...chosen(d), ...(d.otras?.on ? ['otras'] : [])];
  const q = preguntasPara(tasks);
  const st = { tasks, vivienda: 'piso', tamano: '', dorm: 2, banos: 1, estado: 'normal', plancha: 'normal', lavadoras: 1, camas: 2, orden: 'habitacion' };
  const ch = (k, v, l, on) => `<button type="button" class="hs-chip" aria-pressed="${on}" data-k="${k}" data-v="${v}">${l}</button>`;
  const step = (k, v, lbl) => `<div class="stepper" role="group" aria-label="${lbl}"><button type="button" data-step="${k}" data-d="-1" aria-label="Menos">−</button><span class="v" id="est-${k}">${v}</span><button type="button" data-step="${k}" data-d="1" aria-label="Más">+</button></div>`;
  const nothing = !q.casa && !q.plancha && !q.colada && !q.camas && !q.orden;
  const form = () => (nothing
    ? `<h2>No podemos calcularlo por ti</h2><p>Para ${q.sinModelo.includes('especiales') ? 'las limpiezas especiales' : 'estas tareas'} no tenemos una forma fiable de estimar el tiempo. Pregúntaselo al profesional: te dirá cuántas horas necesita.</p><button type="button" class="btn primary block" style="margin-top:16px" data-x="chat">Prefiero hablarlo con el profesional</button><button type="button" class="btn ghost block" data-close>Volver</button>`
    : `<h2>Vamos a calcularlo</h2><p class="muted"></p>
    ${q.casa ? `<p class="hs-q">¿Cómo es tu casa?</p><div class="hs-chips">${VIVIENDAS.map(([v, l]) => ch('vivienda', v, l, st.vivienda === v)).join('')}</div>
    <p class="hs-q">¿Qué tamaño tiene?</p><div class="hs-chips">${TAMANOS.map(([v, l]) => ch('tamano', v, l, st.tamano === v)).join('')}</div>
    <div class="row wrap" style="gap:24px"><div><p class="hs-q">Dormitorios</p>${step('dorm', st.dorm, 'Dormitorios')}</div><div><p class="hs-q">Baños</p>${step('banos', st.banos, 'Baños')}</div></div>
    <p class="hs-q">¿Cómo está ahora?</p><div class="hs-chips">${ESTADOS.map(([v, l]) => ch('estado', v, l, st.estado === v)).join('')}</div>` : ''}
    ${q.plancha ? `<p class="hs-q">¿Cuánta ropa hay para planchar?</p><div class="hs-chips">${PLANCHA.map(([v, l]) => ch('plancha', v, l, st.plancha === v)).join('')}</div>` : ''}
    ${q.colada ? `<p class="hs-q">¿Cuántas lavadoras?</p>${step('lavadoras', st.lavadoras, 'Lavadoras')}<p class="hs-help">Contamos el tiempo de poner, tender y doblar, no lo que tarda la máquina.</p>` : ''}
    ${q.camas ? `<p class="hs-q">¿Cuántas camas hay que hacer o cambiar?</p>${step('camas', st.camas, 'Camas')}` : ''}
    ${q.orden ? `<p class="hs-q">¿Cuánto hay que ordenar?</p><div class="hs-chips">${ORDEN.map(([v, l]) => ch('orden', v, l, st.orden === v)).join('')}</div>` : ''}
    <button type="button" class="btn primary block" style="margin-top:16px" data-x="calc">Ver recomendación</button>`);
  const result = () => {
    const e = estimarTareas(st);
    if (e.recomendado == null) return form();
    const title = e.exacto ? `Te recomendamos empezar con unas ${horas(e.recomendado)}.` : `Te recomendamos entre ${horas(e.min)} y ${horas(e.max)}.`;
    return `<h2>${esc(title)}</h2>${e.motivos.length ? `<ul class="small" style="padding-left:20px;margin:8px 0">${e.motivos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      ${e.avisos.map((x) => `<div class="hs-note">${icon('info', 'sm')}<span>${esc(x)}</span></div>`).join('')}
      <p class="small muted">Es una orientación: confírmalo con la persona.</p>
      <button type="button" class="btn primary block" style="margin-top:16px" data-x="use" data-v="${e.recomendado}">Elegir ${horas(e.recomendado)}</button>
      <button type="button" class="btn secondary block" style="margin-top:8px" data-x="change">Elegir otra duración</button>
      <button type="button" class="btn ghost block" data-x="chat">Prefiero hablarlo con el profesional</button>`;
  };
  const p = panel(`<div data-est>${form()}</div>`, { label: 'Calcular horas' });
  const host = p.el.querySelector('[data-est]');
  const paint = (html) => { host.innerHTML = html; bind(); host.querySelector('h2')?.setAttribute('tabindex', '-1'); host.querySelector('h2')?.focus(); };
  function bind() {
    host.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => { st[b.dataset.k] = b.dataset.v; host.innerHTML = form(); bind(); host.querySelector(`[data-k="${b.dataset.k}"][data-v="${CSS.escape(b.dataset.v)}"]`)?.focus(); }));
    host.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => { const k = b.dataset.step; const lim = { dorm: [0, 8], banos: [1, 6], lavadoras: [1, 4], camas: [1, 8] }[k]; st[k] = Math.max(lim[0], Math.min(lim[1], st[k] + Number(b.dataset.d))); host.querySelector(`#est-${k}`).textContent = st[k]; }));
    host.querySelector('[data-x="calc"]')?.addEventListener('click', () => paint(result()));
    host.querySelector('[data-x="use"]')?.addEventListener('click', (ev) => {
      const v = Number(ev.currentTarget.dataset.v);
      const d = draft(); setDur(d, v); saveDraft(d); p.close(); H.noDur = false; H.open = 'what'; paintHS({ focus: 'hsDurPlus' }); toast(`Duración: ${horas(v)}`);
    });
    host.querySelector('[data-x="change"]')?.addEventListener('click', () => { p.close(); H.open = 'what'; paintHS({ focus: 'hsDurPlus' }); });
    host.querySelector('[data-x="chat"]')?.addEventListener('click', () => { p.close(); const d = draft(); d.durMode = 'chat'; saveDraft(d); H.noDur = false; H.open = 'what'; paintHS(); });
  }
  bind();
}
act('hsEst', () => openEstimator());

// ───────── portada ─────────
const freeText = (date) => { const n = Math.round((localToMs(date, 0) - localToMs(todayStr(), 0)) / 86400000); return `Libre ${n <= 0 ? 'hoy' : n === 1 ? 'mañana' : n < 7 ? `el ${dayNameByIdx(weekday(date)).toLowerCase()}` : `el ${shortDay(date).replace(/^\S+ /, '')}`}`; };
function faceCard(p, i) {
  const fav = S.favs.has(p.id);
  const avg = p.stats?.avg && (Math.round(p.stats.avg * 10) / 10).toFixed(1).replace('.', ',');
  const r = avg ? `<span class="nowrap" aria-label="${avg} de 5, ${plural(p.stats.reviewCount, 'reseña', 'reseñas')}">★ ${avg} <span class="muted">(${p.stats.reviewCount})</span></span>` : '<span class="muted">Nuevo</span>';
  return `<article class="lp-face" style="--i:${i}"><a href="/p/${p.id}"><span class="ph">${portrait(p, 0)}${p.freeDate ? `<span class="lp-free">${freeText(p.freeDate)}</span>` : ''}</span><span class="lp-n"><b>${esc(p.displayName || p.firstName)}</b><span class="small">${r}</span></span><span class="small lp-n2"><span class="muted lp-area">${esc(p.areas[0]?.name || '')}</span><span class="nowrap"><b class="num">${money(p.taskRateCents ?? p.rateCents)}</b>/h</span></span></a>
    <button type="button" class="icon-btn fav lp-fav" data-act="toggleFav" data-id="${p.id}" data-name="${esc(p.firstName)}" aria-pressed="${fav}" aria-label="${fav ? 'Quitar de guardados' : 'Guardar'} a ${esc(p.displayName || p.firstName)}">${icon(fav ? 'heartFill' : 'heart')}</button></article>`;
}
// Quién hace cada cosa. La portada no comprueba días ni horas: eso se ve en los resultados.
const WHO = { habitual: 'Te limpian la casa', fondo: 'Limpian a fondo', orden: 'Te lo ordenan todo', colada: 'Te hacen la colada', plancha: 'Te planchan la ropa', camas: 'Te hacen las camas', especiales: 'Para algo especial' };
const oneTask = (d) => { const t = isSet(d) ? chosen(d) : []; return t.length === 1 ? t[0] : null; };
const peopleTitle = (d) => WHO[oneTask(d)] || 'Te echan una mano';
const peopleHtml = (d, people) => people.map(faceCard).join('') || `<p class="muted">Todavía no hay nadie aquí. <a href="/zonas">Ver zonas</a></p>`;
const loadPeople = (d) => api(`/featured?limit=8${d.zoneId ? `&zone=${d.zoneId}` : ''}${oneTask(d) ? `&task=${oneTask(d)}` : ''}`).then((r) => r.profiles);
function headHtml(d) {
  const z = zoneById(d.zoneId);
  return `<h2 id="h-people"><a href="${z ? '/resultados' : '/zonas'}" ${z ? 'data-act="hsSeeMore"' : ''}>${esc(peopleTitle(d))}<span class="lp-go">${icon('chev', 'sm')}</span></a></h2>${z ? `<p class="small muted">Cerca de ${esc(z.name)}</p>` : ''}`;
}
const catsHtml = (d) => { const on = new Set(isSet(d) ? chosen(d) : []); return SEARCH_TASKS.map((t) => `<button type="button" class="lp-cat" data-act="homeTask" data-v="${t.id}" aria-pressed="${on.has(t.id)}">${dibujo(t.id)}<span data-t="${esc(t.short)}">${esc(t.short)}</span></button>`).join(''); };

// El titular: «Hoy no planchas.» y el objeto, que también se toca. Cambia solo un par de veces y se queda quieto.
const TURN = ['habitual', 'plancha', 'colada', 'orden'];
const L = { id: 'habitual', timer: null, left: 0 };
const lemaIn = (id) => `<span class="l1"><span>${LEMAS[id][0]}</span></span><span class="l2"><span>${LEMAS[id][1]}</span></span>`;
const objLabel = (id) => `Buscar ayuda con ${taskById(id).label}`;
function setLema(id) {
  const t = document.getElementById('lpFrase'), o = document.getElementById('lpObj');
  if (!t || !o || L.id === id) return;
  L.id = id; o.dataset.v = id; o.setAttribute('aria-label', objLabel(id));
  if (calm()) { t.innerHTML = lemaIn(id); o.innerHTML = dibujo(id); return; }
  const same = t.querySelector('.l1').textContent === LEMAS[id][0];
  t.classList.toggle('igual', same); t.classList.add('sale'); o.classList.add('sale');
  setTimeout(() => {
    if (L.id !== id || !t.isConnected) return;
    t.innerHTML = lemaIn(id); o.innerHTML = dibujo(id);
    for (const x of [t, o]) { x.classList.remove('sale'); x.classList.add('llega'); setTimeout(() => L.id === id && x.classList.remove('llega'), 700); }
  }, 190);
}
function stopLema() { clearInterval(L.timer); L.timer = null; }
function playLema() {
  stopLema();
  if (calm() || oneTask(draft())) return;
  L.left = 4;
  L.timer = setInterval(() => {
    const o = document.getElementById('lpObj');
    if (!o) return stopLema();
    if (document.hidden || window.scrollY > 200 || H.ov) return;
    setLema(TURN[(TURN.indexOf(L.id) + 1) % TURN.length]);
    if (--L.left <= 0) stopLema();
  }, 2300);
}
let railSeq = 0;
act('homeTask', async (el) => {
  const v = el.dataset.v, d = draft(), on = oneTask(d) === v, seq = ++railSeq;
  d.tasks = on ? defaultDraft().tasks : [v]; d.tasksSet = !on; delete d.svc; d.otras = null; saveDraft(d);
  stopLema(); setLema(v); paintPill();
  document.querySelectorAll('.lp-cat').forEach((b) => { const sel = !on && b.dataset.v === v; b.setAttribute('aria-pressed', sel); b.classList.toggle('bota', sel); if (sel) b.scrollIntoView({ block: 'nearest', inline: 'center', behavior: calm() ? 'auto' : 'smooth' }); });
  const head = document.getElementById('lpHead'), rail = document.getElementById('lpRail'), talk = document.getElementById('lpPor');
  head.innerHTML = headHtml(d); rail.classList.add('cambia'); if (talk) talk.textContent = talkFor(d);
  try { const people = await loadPeople(d); if (seq !== railSeq || !rail.isConnected) return; rail.innerHTML = peopleHtml(d, people); rail.scrollTo({ left: 0 }); rail.classList.add('nueva'); announce(`${plural(people.length, 'persona', 'personas')}. ${peopleTitle(d)}`); }
  catch (e) { toast(e.message); } finally { if (seq === railSeq) rail.classList.remove('cambia'); }
});
// La charla de ejemplo se escribe sola al llegar a ella.
const TALK = { orden: 'Por el armario.', colada: 'Por las toallas.', plancha: 'Por las camisas.', camas: 'Por las sábanas.', especiales: 'Por los cristales.' };
const talkFor = (d) => TALK[oneTask(d)] || 'Por la cocina.';
const talkHtml = (d) => `<div class="charla" id="lpCharla" role="img" aria-label="Ejemplo de conversación: preguntas si puede el jueves a las diez, responde que sí y la visita queda confirmada.">
  <p class="yo" style="--t:0s">¿Puedes el jueves a las 10?</p>
  <div class="tu-w"><span class="puntos" style="--t:.6s"><i></i><i></i><i></i></span><p class="tu" style="--t:1.55s">¡Claro! ¿Por dónde empiezo?</p></div>
  <p class="yo" id="lpPor" style="--t:2.4s">${esc(talkFor(d))}</p>
  <div class="ok" style="--t:3.2s"><span class="ok-i">${icon('check')}</span><span><b>Jueves, 10:00–13:00</b><br><span class="small muted">Visita confirmada</span></span><span class="confeti">${Array.from({ length: 14 }, (_, i) => `<i style="--a:${Math.round(i * 25.7)}deg;--l:${52 + (i * 37) % 46}px;--g:${(i * 83) % 360}deg"></i>`).join('')}</span></div></div>`;
function mountHome(app) {
  const hero = app.querySelector('.lp-hero'), find = app.querySelector('.lp-find'), talk = app.querySelector('#lpCharla');
  if (!hero || !('IntersectionObserver' in window)) return;
  new IntersectionObserver(([e]) => find.classList.toggle('pegada', !e.isIntersecting && e.boundingClientRect.top < 0), { rootMargin: '-70px 0px 0px' }).observe(hero);
  if (!calm() && talk.getBoundingClientRect().top > innerHeight * 0.8) {
    talk.classList.add('espera');
    const io = new IntersectionObserver(([e]) => { if (e.isIntersecting) { io.disconnect(); talk.classList.replace('espera', 'habla'); } }, { threshold: 0.35 });
    io.observe(talk);
  }
  introDone.then(() => { if (hero.isConnected) playLema(); });
}
// Un único módulo personal: próxima visita > seguir con la búsqueda > repetir con alguien.
function personalModule(summary, d) {
  const next = summary.next;
  if (next) {
    const days = Math.round((localToMs(next.date, 0) - localToMs(todayStr(), 0)) / 86400000);
    const when = days === 0 ? 'hoy' : days === 1 ? 'mañana' : `el ${fmtDayNum(next.date).toLowerCase()}`;
    const title = next.status === 'pendiente_cierre' ? `${esc(next.profile.firstName)} ha terminado la visita` : `${esc(next.profile.firstName)} viene ${when} a las ${fmtTime(next.start)}`;
    return `<section class="lp-block" aria-labelledby="h-next"><p class="lp-kick">Tu próxima visita</p><div class="lp-mod">${avatar(next.profile, 52)}<div class="grow"><p class="h3" id="h-next">${title}</p><p class="small muted">${esc(next.status === 'en_curso' ? 'Visita en curso' : next.status === 'pendiente_cierre' ? 'Falta tu confirmación' : `De ${fmtTime(next.start)} a ${fmtTime(next.start + next.dur)} · Visita confirmada`)}${next.totalCents != null ? ` · ${money(next.totalCents)}` : ''}</p></div></div>
      <div class="lp-mod-btns"><a class="btn ${next.status === 'pendiente_cierre' ? 'primary' : 'secondary'} sm" href="/visitas/${next.id}${next.status === 'pendiente_cierre' ? '/cierre' : ''}">${next.status === 'pendiente_cierre' ? 'Confirmar y pagar' : 'Ver visita'}</a>${next.conversationId ? `<a class="btn soft sm" href="/mensajes/${next.conversationId}">Escribir a ${esc(next.profile.firstName)}</a>` : ''}</div></section>`;
  }
  if (!H.touched && d.zoneId && store.get('ch.searchedAt')) {
    const [l1, l2] = pillLines(d);
    return `<section class="lp-block" aria-labelledby="h-resume"><div class="lp-mod"><span class="lp-mod-ic">${icon('search')}</span><div class="grow"><p class="h3" id="h-resume">¿Seguimos con tu búsqueda?</p><p class="small muted">${esc(l1)} · ${esc(l2)}</p></div></div>
      <div class="lp-mod-btns"><a class="btn secondary sm" href="/resultados">Retomar búsqueda</a><button type="button" class="btn ghost sm" data-act="hsReset">Empezar otra</button></div></section>`;
  }
  const last = summary.last;
  if (last) {
    return `<section class="lp-block" aria-labelledby="h-again"><div class="lp-mod">${avatar(last.profile, 52)}<div class="grow"><p class="h3" id="h-again">¿Quieres que vuelva ${esc(last.profile.firstName)}?</p><p class="small muted">Recuperamos tareas y duración. Tú eliges la fecha.</p></div></div>
      <div class="lp-mod-btns"><button type="button" class="btn secondary sm" data-act="repeatWith" data-id="${last.profile.id}" data-dur="${last.dur}" data-tasks="${esc((last.tasks || ['habitual']).join(','))}">Ver cuándo puede venir</button><button type="button" class="btn ghost sm" data-act="hsOpen">Buscar a otra persona</button></div></section>`;
  }
  return '';
}
act('hsReset', () => { const keep = draft(); const d = defaultDraft(); d.zoneId = keep.zoneId; saveDraft(d); store.del('ch.searchedAt'); H.touched = true; clearSearchCache(); paintPill(); openOverlay('when'); });
act('hsFocusSearch', () => openOverlay());

route('/buscar', async () => {
  if (H.ov) closeOverlay({ restoreFocus: false });
  const d = draft();
  let summary = { next: null, last: null };
  const tasks = [];
  if (S.me) tasks.push(api('/home-summary').then((r) => (summary = r)).catch(() => {}));
  if (S.me && H.homes == null) tasks.push(api('/homes').then((r) => (H.homes = r.homes)).catch(() => (H.homes = [])));
  let people = [];
  tasks.push(loadPeople(d).then((r) => (people = r)).catch(() => {}));
  await Promise.all(tasks);
  L.id = oneTask(d) || (TURN.includes(L.id) ? L.id : TURN[0]);
  const isPro = S.me?.roles?.includes('pro');
  const right = isPro ? '<button type="button" class="lp-offer" data-act="switchMode" data-m="pro">Modo profesional</button>' : '<a class="lp-offer" href="/profesional">Ofrecer mis servicios</a>';
  const body = `
  <section class="lp-hero" aria-labelledby="h-home">
    <div class="lp-top"><a href="/buscar" class="lp-brand" aria-label="Chachat, inicio">${logo({ white: true, width: 130, title: '' })}</a>${right}</div>
    <h1 id="h-home" class="sr-only">Busca ayuda para tu casa</h1>
    <div class="lp-lema"><p class="lp-frase" id="lpFrase" aria-hidden="true">${lemaIn(L.id)}</p>
      <button type="button" class="lp-obj" id="lpObj" data-act="homeTask" data-v="${L.id}" aria-label="${esc(objLabel(L.id))}">${dibujo(L.id)}</button></div>
  </section>
  <div class="lp-find"><div class="hs-pill" id="hsPill" role="search">${pillHtml(d)}</div></div>
  <div class="lp-cats" role="group" aria-label="¿Qué necesitas?">${catsHtml(d)}</div>
  ${summary.next ? personalModule(summary, d) : ''}
  <section class="lp-sec lp-first" aria-labelledby="h-people">
    <div id="lpHead">${headHtml(d)}</div>
    <div class="lp-rail" id="lpRail">${peopleHtml(d, people)}</div>
    ${people.some((p) => p.example) ? '<p class="xs muted lp-note">Perfiles de ejemplo: personas y opiniones inventadas.</p>' : ''}
  </section>
  ${summary.next ? '' : personalModule(summary, d)}
  <section class="lp-sec lp-talk" aria-labelledby="h-how">
    <h2 id="h-how">Primero, habláis</h2>
    ${talkHtml(d)}
    <p class="lp-talk-f"><span class="small muted">Ejemplo</span><a href="/como-funciona">Cómo funciona</a></p>
  </section>
  <section class="lp-sec"><a class="lp-pro" href="/profesional">
    <span class="lp-pro-t"><b>¿Ayudas en casas?</b><span>Tú pones horario y precio.</span><span class="lp-pro-b">Empezar</span></span>${dibujo('llaves')}</a>
    <a class="lp-stable" href="/continuidad"><b>¿Buscas a alguien fijo?</b>${icon('chev')}</a>
  </section>
  <footer class="lp-foot">${logo({ white: false, width: 120, title: 'Chachat' })}
  <nav class="info-links" aria-label="Información"><a href="/ayuda">Ayuda</a><a href="/seguridad">Seguridad</a><a href="/precios">Precios</a><a href="/zonas">Zonas</a><a href="/contacto">Contacto</a><a href="/legal">Legal</a></nav></footer>`;
  return { title: 'Buscar', header: '', body, mainClass: 'lp', mount: mountHome };
});
act('hsSeeMore', () => { const d = draft(); if (specOf(d).type === 'none') { d.explore = true; if (!d.freq) d.freq = 'none'; saveDraft(d); } navigate('/resultados'); });
