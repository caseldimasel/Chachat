// Portada: «¿Quién te ayuda en casa?» con el buscador en tres desplegables
// (¿Dónde? ¿Cuándo? ¿Qué necesitas?), el asistente de horas y las preferencias.
// Documentado en docs/BUSCADOR-CHACHAT.md.
import { route, act, api, navigate, S, store, esc, icon, logo, avatar, portrait, money, toast, panel, announce, photoSrc, nowMs } from '../core.js';
import { CONFIG } from '../shared/config.js';
import { ZONES, zoneById, suggestPlaces, sinCobertura, placeLabel, distanceKm } from '../shared/catalog.js';
import { fmtTime, fmtDayNum, fmtDateLong, addDays, nextMonday, cap, dayNameByIdx, localToMs, localParts, DAY_INITIALS } from '../shared/time.js';
import { horas, plural, resumenSemanal, visitas } from '../shared/textos.js';
import { estimar, TAMANOS, VIVIENDAS, EXTRAS, ESTADOS } from '../shared/estimator.js';
import { draft, saveDraft, defaultDraft, specOf, whenIssue, freqUIOf, onceDates, FRANJAS, searchBody, clearSearchCache, calendarHtml, todayStr, whenShort } from './search.js';

// Estado de la pantalla (no se guarda): qué fila está abierta, texto escrito, recuento.
const H = { open: null, q: '', geo: '', month: null, startMonth: null, prefs: false, count: { seq: 0, n: null, key: '', state: 'idle' }, homes: null, touched: false };
const recents = () => (store.get('ch.recentPlaces') || []).filter((id) => zoneById(id)).slice(0, 3);
const addRecent = (id) => store.set('ch.recentPlaces', [id, ...recents().filter((x) => x !== id)].slice(0, 3));

// ───────── tipos de limpieza (sin plancha ni colada en el buscador) ─────────
export const TIPOS = [
  { id: 'habitual', name: 'Limpieza habitual', desc: 'Para mantener tu casa limpia en el día a día.', tasks: ['habitual'] },
  { id: 'fondo', name: 'Limpieza a fondo', desc: 'Para dedicar más tiempo a rincones y zonas que necesitan especial atención.', tasks: ['fondo'] },
  { id: 'mudanza', name: 'Limpieza de entrada o mudanza', desc: 'Para dejar una vivienda lista antes de entrar o después de salir.', tasks: ['fondo'] },
  { id: 'personalizada', name: 'Limpieza personalizada', desc: 'Elige las tareas que necesitas.', tasks: ['habitual'] },
  { id: 'nose', name: 'No estoy seguro', desc: 'Te ayudamos a elegir según lo que necesitas.', tasks: ['habitual'] },
];
// Tareas de «Limpieza personalizada». Las que son un servicio propio filtran perfiles; el resto
// se guardan como prioridades para hablarlo con la persona.
const TAREAS_P = [['Cocina'], ['Baño'], ['Suelos'], ['Polvo'], ['Dormitorios'], ['Cristales', 'cristales'], ['Orden', 'orden']];
function tasksFor(d) {
  const t = TIPOS.find((x) => x.id === d.svc);
  if (!t) return d.tasks?.length ? d.tasks : ['habitual'];
  if (t.id !== 'personalizada') return t.tasks;
  const extra = TAREAS_P.filter(([n, id]) => id && (d.priorities || []).includes(n)).map(([, id]) => id);
  return ['habitual', ...extra];
}

// ───────── duración por visita ─────────
const durOf = (d) => (d.freq === 'weekly' ? d.weekly.dur : d.once.dur) || 120;
function setDur(d, v) { const x = Math.max(CONFIG.booking.minDurationMin, Math.min(CONFIG.booking.maxDurationMin, v)); d.once.dur = x; d.weekly.dur = x; }
function startOf(d) {
  const s = specOf(d);
  if (s.type === 'none' || s.window) return null;
  return s.start;
}

// ───────── resúmenes de cada fila ─────────
function whereSummary(d) { return d.zoneId ? placeLabel(zoneById(d.zoneId)) : ''; }
function whenSummary(d) {
  const fu = freqUIOf(d);
  if (!fu) return '';
  if (fu === 'unsure') return 'Todavía no lo sé · Ver perfiles disponibles';
  if (whenIssue(d)) return 'Revisa el horario: la visita no cabe';
  const s = specOf(d);
  if (s.type === 'none') return fu === 'once' ? 'Una sola vez · falta el día o la hora' : `${fu === 'weekly' ? 'Cada semana' : 'Cada dos semanas'} · faltan días u horario`;
  if (s.type === 'once') {
    const lbl = { hoy: 'Hoy', manana: 'Mañana', finde: 'Este fin de semana', flex: 'Cualquier día de esta semana' }[d.once.dayMode];
    const dia = lbl || cap(fmtDateLong(s.date));
    const hora = s.window ? (d.once.timeMode === 'manana' ? 'Por la mañana' : d.once.timeMode === 'tarde' ? 'Por la tarde' : `Entre las ${fmtTime(s.window.from)} y las ${fmtTime(s.window.to)}`) : `A las ${fmtTime(s.start)}`;
    return `${dia} · ${hora}`;
  }
  return resumenSemanal(s).slice(0, 2).join(' ');
}
function whatSummary(d) {
  const t = TIPOS.find((x) => x.id === d.svc);
  if (!t) return '';
  const st = startOf(d);
  return `${t.name} · ${horas(durOf(d))}${st != null ? ` · De ${fmtTime(st)} a ${fmtTime(st + durOf(d))}` : ''}`;
}

// ───────── filas ─────────
function row(k, ic, q, summary, placeholder, inner) {
  const open = H.open === k;
  return `<div class="hs-row ${open ? 'open' : ''} ${summary ? 'done' : ''}">
    <button type="button" class="hs-h" id="hs-h-${k}" aria-expanded="${open}" aria-controls="hs-p-${k}" data-act="hsToggle" data-k="${k}">
      <span class="hs-ic" aria-hidden="true">${icon(ic)}</span>
      <span class="hs-t"><b>${q}</b><span class="hs-s">${esc(summary || placeholder)}</span></span>
      <span class="hs-chev" aria-hidden="true">${icon('chevDown')}</span></button>
    <div class="hs-p" id="hs-p-${k}" role="region" aria-labelledby="hs-h-${k}" ${open ? '' : 'hidden'}>${open ? inner() : ''}</div></div>`;
}
const radio = (act, v, on, title, desc, extra = '') => `<button type="button" class="hs-opt" role="radio" aria-checked="${on}" data-act="${act}" data-v="${v}" ${extra}><span class="hs-dot" aria-hidden="true"></span><span><b>${title}</b>${desc ? `<span>${desc}</span>` : ''}</span></button>`;
const chip = (act, v, on, label, extra = '') => `<button type="button" class="hs-chip" aria-pressed="${on}" data-act="${act}" data-v="${v}" ${extra}>${label}</button>`;
const timeSel = (id, act, sel, min, max, extra = '') => `<select class="input hs-sel" id="${id}" data-change="${act}" ${extra}>${Array.from({ length: (max - min) / 30 + 1 }, (_, i) => min + i * 30).map((t) => `<option value="${t}" ${t === sel ? 'selected' : ''}>${fmtTime(t)}</option>`).join('')}</select>`;

// ¿Dónde?
function wherePanel(d) {
  const q = H.q;
  let list = '';
  if (!q) {
    const homes = (H.homes || []).filter((h) => zoneById(h.zoneId));
    const rec = recents().filter((id) => !homes.some((h) => h.zoneId === id));
    list = [
      ...homes.map((h) => `<button type="button" class="hs-pl" role="option" data-act="hsPick" data-zone="${h.zoneId}">${icon('door', 'sm')}<span><b>${esc(h.label || 'Tu casa')}</b><span>${esc(placeLabel(zoneById(h.zoneId)))}</span></span></button>`),
      ...rec.map((id) => `<button type="button" class="hs-pl" role="option" data-act="hsPick" data-zone="${id}">${icon('clock', 'sm')}<span><b>${esc(zoneById(id).name)}</b><span>Búsqueda reciente</span></span></button>`),
    ].join('');
  } else {
    const found = suggestPlaces(q);
    list = found.map((z) => `<button type="button" class="hs-pl" role="option" data-act="hsPick" data-zone="${z.id}">${icon('pin', 'sm')}<span><b>${esc(z.name)}</b><span>${z.kind === 'ciudad' ? 'Toda la ciudad' : z.kind === 'municipio' ? 'Municipio · Madrid' : esc(z.city)}</span></span></button>`).join('')
      || `<p class="hs-msg" role="status">${sinCobertura(q) ? 'Todavía no tenemos profesionales en esta zona.' : 'No encontramos esa zona. Prueba a añadir el municipio o comprueba el código postal.'}</p>`;
  }
  return `<p class="hs-q" id="hs-wq">¿Dónde necesitas la limpieza?</p>
    <p class="hs-help">Con el barrio o el código postal nos basta para empezar.</p>
    <div class="hs-in">${icon('search', 'sm')}<input id="hsq" type="text" inputmode="search" autocomplete="off" placeholder="Ciudad, barrio o código postal" value="${esc(q)}" data-input="hsQ" role="combobox" aria-expanded="${!!list}" aria-controls="hs-sug" aria-autocomplete="list" aria-labelledby="hs-wq"/></div>
    <button type="button" class="hs-geo" data-act="hsGeo">${icon('target', 'sm')} Usar mi ubicación</button>
    ${H.geo ? `<p class="hs-msg" role="status">${esc(H.geo)}</p>` : ''}
    <div id="hs-sug" class="hs-sug" role="listbox" aria-label="Sugerencias">${list}</div>`;
}

// ¿Cuándo?
function whenPanel(d) {
  const fu = freqUIOf(d);
  const freq = `<p class="hs-q" id="hs-fq">¿Con qué frecuencia necesitas ayuda?</p><div class="hs-opts" role="radiogroup" aria-labelledby="hs-fq">
    ${radio('hsFreq', 'once', fu === 'once', 'Una sola vez', 'Necesito ayuda para un día concreto.')}
    ${radio('hsFreq', 'weekly', fu === 'weekly', 'Cada semana', 'Quiero que venga la misma persona todas las semanas.')}
    ${radio('hsFreq', 'biweekly', fu === 'biweekly', 'Cada dos semanas', 'Una semana sí y otra no.')}
    ${radio('hsFreq', 'unsure', fu === 'unsure', 'Todavía no lo sé', 'Prefiero conocer primero a las personas disponibles.')}</div>`;
  if (!fu) return freq;
  if (fu === 'unsure') return freq + `<div class="hs-note">${icon('info', 'sm')}<span>Te enseñamos quién trabaja en tu zona y cuándo tiene hueco. Podrás elegir fecha después, o hablarlo por chat.</span></div><button type="button" class="btn secondary block hs-save" data-act="hsDone" data-k="when">Continuar</button>`;
  return freq + (fu === 'once' ? onceFlow(d) : weeklyFlow(d));
}
function onceFlow(d) {
  const o = d.once;
  const t = todayStr();
  const lateToday = localParts(nowMs()).min + 30 + o.dur > 21 * 60;
  const dm = o.dayMode;
  let html = `<p class="hs-q" id="hs-dq">¿Qué día te viene bien?</p><div class="hs-chips" role="group" aria-labelledby="hs-dq">
    ${chip('hsDay', 'hoy', dm === 'hoy', 'Hoy', lateToday ? 'disabled aria-disabled="true" title="Hoy ya no da tiempo"' : '')}${chip('hsDay', 'manana', dm === 'manana', 'Mañana')}${chip('hsDay', 'finde', dm === 'finde', 'Este fin de semana')}${chip('hsDay', 'fecha', dm === 'fecha', 'Elegir otra fecha')}${chip('hsDay', 'flex', dm === 'flex', 'Tengo flexibilidad')}</div>`;
  if (dm === 'fecha') {
    const ym = H.month || (o.date || addDays(t, 1)).slice(0, 7);
    html += `<div class="hs-cal">${calendarHtml(ym, o.date, { min: t, max: addDays(t, 90), act: 'hsDate', nav: 'hsMonth' })}</div>`;
  }
  if (dm === 'flex') html += `<p class="hs-help">Buscaremos en los próximos 7 días y te enseñaremos el primer hueco de cada persona.</p>`;
  if (!onceDates(d).length) return html;
  const tm = o.timeMode;
  html += `<p class="hs-q" id="hs-tq">¿A qué hora te viene bien?</p><div class="hs-chips" role="group" aria-labelledby="hs-tq">
    ${chip('hsTime', 'manana', tm === 'manana', 'Por la mañana')}${chip('hsTime', 'tarde', tm === 'tarde', 'Por la tarde')}${chip('hsTime', 'hora', tm === 'hora', 'A una hora concreta')}${chip('hsTime', 'flex', tm === 'flex', 'Tengo flexibilidad')}</div>`;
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
  const s = specOf(d);
  if (s.type === 'once') html += `<p class="hs-sum" aria-live="polite">${icon('check', 'sm')} ${esc(whenSummary(d))}</p><button type="button" class="btn secondary block hs-save" data-act="hsDone" data-k="when">Continuar</button>`;
  return html;
}
function weeklyFlow(d) {
  const w = d.weekly;
  const t = todayStr();
  let html = `<p class="hs-q" id="hs-wdq">¿Qué días quieres que venga?</p>
    <div class="days hs-days" role="group" aria-labelledby="hs-wdq">${DAY_INITIALS.map((l, i) => `<button type="button" class="day-btn" data-act="hsWd" data-v="${i + 1}" aria-pressed="${w.days.includes(i + 1) && !w.adapt}" aria-label="${cap(dayNameByIdx(i + 1))}">${l}</button>`).join('')}</div>
    <div class="hs-chips" style="margin-top:8px">${chip('hsWdQuick', 'lv', !w.adapt && w.days.join() === '1,2,3,4,5', 'De lunes a viernes')}${chip('hsWdQuick', 'fs', !w.adapt && w.days.join() === '6,7', 'Fines de semana')}${chip('hsWdQuick', 'adapt', !!w.adapt, 'Me adapto a su disponibilidad')}</div>`;
  if (!w.days.length) return html;
  const n = w.days.length;
  const k = w.anyOf > 0 && w.anyOf < n ? w.anyOf : n;
  if (w.adapt) {
    html += `<p class="hs-q" id="hs-kq">¿Cuántas veces por semana?</p><div class="stepper" role="group" aria-labelledby="hs-kq"><button type="button" data-act="hsK" data-v="-1" aria-label="Una visita menos" ${k <= 1 ? 'disabled' : ''}>−</button><span class="v" aria-live="polite">${visitas(k)}</span><button type="button" data-act="hsK" data-v="1" aria-label="Una visita más" ${k >= 5 ? 'disabled' : ''}>+</button></div>
      <p class="hs-help">Entre lunes y viernes, el día que mejor le venga a cada persona.</p>`;
  } else if (n > 1) {
    const todos = n === 2 ? 'Los dos días' : `Los ${n} días`;
    html += `<p class="hs-q" id="hs-aq">${n === 2 ? '¿Quieres que venga los dos días o cualquiera de ellos?' : `¿Quieres que venga los ${n} días o solo algunos?`}</p><div class="hs-opts" role="radiogroup" aria-labelledby="hs-aq">
      ${radio('hsAny', 'all', k === n, todos, `${visitas(n)} por semana.`)}
      ${radio('hsAny', 'some', k < n, n === 2 ? 'Cualquiera de ellos' : 'Solo algunos', n === 2 ? '1 visita por semana, el día que pueda.' : 'Tú eliges cuántas visitas por semana.')}</div>`;
    if (k < n && n > 2) html += `<div class="stepper" role="group" aria-label="Visitas por semana" style="margin-top:8px"><button type="button" data-act="hsK" data-v="-1" aria-label="Una visita menos" ${k <= 1 ? 'disabled' : ''}>−</button><span class="v">${plural(k, 'visita por semana', 'visitas por semana')}</span><button type="button" data-act="hsK" data-v="1" aria-label="Una visita más" ${k >= n - 1 ? 'disabled' : ''}>+</button></div>`;
  }
  const sm = w.startMode;
  html += `<p class="hs-q" id="hs-sq">¿Cuándo quieres empezar?</p><div class="hs-chips" role="group" aria-labelledby="hs-sq">${chip('hsStartW', 'ya', sm === 'ya', 'Esta semana')}${chip('hsStartW', 'next', sm === 'next', 'La semana que viene')}${chip('hsStartW', 'fecha', sm === 'fecha', 'Elegir fecha')}</div>`;
  if (sm === 'fecha') html += `<div class="hs-cal">${calendarHtml(H.startMonth || w.startDate.slice(0, 7), w.startDate, { min: addDays(t, 1), max: addDays(t, 60), act: 'hsStartDate', nav: 'hsStartMonth' })}</div>`;
  if (!sm) return html;
  const tm = w.timeMode;
  html += `<p class="hs-q" id="hs-hq">¿Qué horario te viene bien?</p><div class="hs-opts" role="radiogroup" aria-labelledby="hs-hq">
    ${radio('hsWTime', 'misma', tm === 'misma', 'A la misma hora todos los días', '')}
    ${k === n && n > 1 && !w.adapt ? radio('hsWTime', 'porDia', tm === 'porDia', 'Distinto según el día', '') : ''}
    ${radio('hsWTime', 'flex', tm === 'flex', 'Tengo flexibilidad', 'Dime entre qué horas puede venir.')}
    ${radio('hsWTime', 'proponer', tm === 'proponer', 'Prefiero que me propongan horario', 'Entre las 8:00 y las 20:00; lo concretáis por chat.')}</div>`;
  if (tm === 'misma') html += `<label class="hs-range"><span>Empieza a las</span> ${timeSel('hsWs', 'hsWStart', w.start, 7 * 60, 21 * 60)}</label>`;
  if (tm === 'porDia') html += `<div class="hs-perday">${w.days.map((wd) => { const pd = w.perDay[wd] || { start: w.start, dur: w.dur }; return `<label class="hs-range"><span>${cap(dayNameByIdx(wd))}</span> ${timeSel('hsPd' + wd, 'hsPerDay', pd.start, 7 * 60, 21 * 60, `data-wd="${wd}"`)}</label>`; }).join('')}<p class="hs-help">Cada día dura lo mismo: lo eliges en «¿Qué necesitas?».</p></div>`;
  if (tm === 'flex') { const win = w.window || { from: 9 * 60, to: 13 * 60 }; html += `<div class="hs-range" role="group" aria-label="Franja"><label>Desde ${timeSel('hsWwf', 'hsWWin', win.from, 7 * 60, 21 * 60, 'data-e="from"')}</label><label>Hasta ${timeSel('hsWwt', 'hsWWin', win.to, 8 * 60, 22 * 60, 'data-e="to"')}</label></div>`; }
  if (!tm) return html;
  const wk = w.continuous ? 'sin' : String(w.weeks);
  html += `<p class="hs-q" id="hs-lq">¿Durante cuánto tiempo?</p><div class="hs-chips" role="group" aria-labelledby="hs-lq">${chip('hsWeeks', '4', wk === '4', '4 semanas')}${chip('hsWeeks', '8', wk === '8', '8 semanas')}${chip('hsWeeks', '12', wk === '12', '12 semanas')}${chip('hsWeeks', 'sin', wk === 'sin', 'Sin fecha final')}</div>`;
  const issue = whenIssue(d);
  if (issue) html += issueNote(issue);
  const s = specOf(d);
  if (s.type === 'weekly') html += `<div class="hs-sumbox" aria-live="polite">${resumenSemanal(s).map((x) => `<p>${esc(x)}</p>`).join('')}</div><button type="button" class="btn secondary block hs-save" data-act="hsDone" data-k="when">Guardar horario</button>`;
  return html;
}
const issueNote = (i) => `<div class="hs-warn" role="alert">${icon('alert', 'sm')}<div><p>${esc(i.text)}</p>${i.code === 'window' ? `<div class="hs-chips"><button type="button" class="hs-chip" data-act="hsFix" data-v="widen">Ampliar horario</button><button type="button" class="hs-chip" data-act="hsFix" data-v="dur">Cambiar duración</button></div>` : ''}</div></div>`;

// ¿Qué necesitas?
function whatPanel(d) {
  const tp = d.svc;
  let html = `<p class="hs-q" id="hs-cq">¿Qué tipo de limpieza necesitas?</p><div class="hs-opts" role="radiogroup" aria-labelledby="hs-cq">${TIPOS.map((t) => radio('hsSvc', t.id, tp === t.id, t.name, t.desc)).join('')}</div>`;
  if (tp === 'personalizada') html += `<p class="hs-q" id="hs-pq">¿Qué tareas necesitas?</p><div class="hs-chips" role="group" aria-labelledby="hs-pq">${TAREAS_P.map(([n]) => chip('hsTask', n, (d.priorities || []).includes(n), n)).join('')}</div><p class="hs-help">Cristales y orden solo los ofrecen algunas personas: si los marcas, verás solo a quien los hace.</p>`;
  if (tp === 'nose') html += `<div class="hs-note">${icon('info', 'sm')}<span>Cuéntanos un poco sobre tu casa y te ayudamos a elegir. Mientras, buscamos limpieza habitual.</span></div>`;
  if (!tp) return html;
  const dur = durOf(d);
  const st = startOf(d);
  html += `<p class="hs-q" id="hs-uq">¿Cuánto tiempo necesitas por visita?</p>
    <div class="hs-dur"><div class="stepper" role="group" aria-labelledby="hs-uq"><button type="button" id="hsDurMinus" data-act="hsDur" data-v="-30" aria-label="Media hora menos" ${dur <= CONFIG.booking.minDurationMin ? 'disabled' : ''}>−</button><span class="v" aria-live="polite">${horas(dur)}</span><button type="button" id="hsDurPlus" data-act="hsDur" data-v="30" aria-label="Media hora más" ${dur >= CONFIG.booking.maxDurationMin ? 'disabled' : ''}>+</button></div>
    ${st != null ? `<span class="hs-range-t">De ${fmtTime(st)} a ${fmtTime(st + dur)}</span>` : ''}</div>
    <div class="hs-help-box"><p><b>¿No sabes cuántas horas necesitas?</b></p><div class="hs-chips"><button type="button" class="hs-chip" data-act="hsEst">Ayúdame a calcularlo</button><button type="button" class="hs-chip" data-act="hsAskChat">Prefiero preguntarlo por chat</button></div></div>`;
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
    <textarea id="hsNote" class="input" rows="2" maxlength="300" placeholder="Por ejemplo: tengo un gato tranquilo, prefiero empezar por la cocina…" data-change="hsNote">${esc(d.details?.note || '')}</textarea>
    <p class="hs-help">No escribas tu dirección exacta: se comparte solo al confirmar la reserva.</p></div>`;
}

function searchHtml(d) {
  return `<div class="hs-box">
    ${row('where', 'pin', '¿Dónde?', whereSummary(d), 'Barrio, ciudad o código postal', () => wherePanel(d))}
    ${row('when', 'calendar', '¿Cuándo?', whenSummary(d), 'Un día o cada semana', () => whenPanel(d))}
    ${row('what', 'broom', '¿Qué necesitas?', whatSummary(d), 'Tipo de limpieza y horas', () => whatPanel(d))}
  </div>
  <button type="button" class="btn primary block hs-go" id="hsGo" data-act="hsGo">${esc(goLabel(d))}</button>
  <p class="hs-msg" id="hsMsg" role="status" aria-live="polite"></p>`;
}

// ───────── botón con recuento real ─────────
// Nunca muestra un 0 provisional: mientras se calcula conserva la etiqueta anterior; si la respuesta
// llega tarde (otra búsqueda más reciente), se descarta.
function goLabel(d) {
  if (!d.zoneId) return 'Buscar profesionales';
  if (freqUIOf(d) === 'unsure') return 'Ver perfiles en mi zona';
  const c = H.count;
  if (specOf(d).type === 'none' || c.key !== countKey(d) || c.n == null) return 'Buscar profesionales';
  if (c.n === 0) return 'Ver otras opciones';
  return c.n === 1 ? 'Ver 1 profesional disponible' : `Ver ${c.n} profesionales disponibles`;
}
const countKey = (d) => JSON.stringify(searchBody(d, { tasks: tasksFor(d) }));
let countTimer = null;
function scheduleCount() {
  const d = draft();
  clearTimeout(countTimer);
  if (!d.zoneId || specOf(d).type === 'none') return;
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
  d.tasks = tasksFor(d);
  saveDraft(d);
  const active = document.activeElement;
  const keep = focus || (active && box.contains(active) ? (active.id || (active.dataset.act ? `[data-act="${active.dataset.act}"][data-v="${active.dataset.v ?? ''}"]` : null)) : null);
  box.innerHTML = searchHtml(d);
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
  if (!d.svc) return 'what';
  return null;
}
const msg = (t) => { const m = document.getElementById('hsMsg'); if (m) { m.textContent = t; } };

// ───────── acciones ─────────
act('hsToggle', (el) => { H.open = H.open === el.dataset.k ? null : el.dataset.k; paintHS({ focus: `hs-h-${el.dataset.k}` }); if (H.open === 'where') setTimeout(() => document.getElementById('hsq')?.focus(), 20); });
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
function actsPick(el) { H.q = ''; H.geo = ''; addRecent(el.dataset.zone); const d = draft(); d.zoneId = el.dataset.zone; saveDraft(d); H.open = openNext(d); announce(`Zona: ${placeLabel(zoneById(el.dataset.zone))}`); paintHS({ focus: H.open ? `hs-h-${H.open}` : 'hsGo' }); }

act('hsFreq', (el) => upd((d) => {
  const v = el.dataset.v;
  d.explore = v === 'unsure';
  if (v === 'once') d.freq = 'once';
  else if (v === 'unsure') d.freq = 'none';
  else {
    d.freq = 'weekly'; d.weekly.interval = v === 'biweekly' ? 2 : 1;
    if (!d.weekly.startDate || d.weekly.startDate <= todayStr()) d.weekly.startDate = addDays(todayStr(), 1);
  }
}));
act('hsDay', (el) => upd((d) => {
  d.once.dayMode = el.dataset.v;
  if (el.dataset.v === 'fecha' && !d.once.date) H.month = addDays(todayStr(), 1).slice(0, 7);
}));
act('hsDate', (el) => upd((d) => { d.once.date = el.dataset.date; d.once.dayMode = 'fecha'; }, { focus: 'hsGo' }));
act('hsMonth', (el) => { H.month = el.dataset.m; paintHS(); });
act('hsTime', (el) => upd((d) => {
  d.once.timeMode = el.dataset.v;
  if (el.dataset.v === 'flex' && !d.once.window) d.once.window = { from: 9 * 60, to: 13 * 60 };
}));
act('hsStart', (el) => upd((d) => { d.once.start = Number(el.dataset.v); d.once.timeMode = 'hora'; }));
act('hsWin', (el) => upd((d) => { const w = d.once.window || { from: 540, to: 780 }; w[el.dataset.e] = Number(el.value); if (w.to <= w.from) { if (el.dataset.e === 'from') w.to = Math.min(22 * 60, w.from + 60); else w.from = Math.max(7 * 60, w.to - 60); } d.once.window = w; }));
act('hsWd', (el) => upd((d) => { const n = Number(el.dataset.v); const w = d.weekly; if (w.adapt) { w.adapt = false; w.days = []; w.anyOf = 0; } w.days = w.days.includes(n) ? w.days.filter((x) => x !== n) : [...w.days, n].sort(); if (w.anyOf >= w.days.length) w.anyOf = 0; }));
act('hsWdQuick', (el) => upd((d) => { const w = d.weekly; const v = el.dataset.v; w.adapt = v === 'adapt'; w.days = v === 'fs' ? [6, 7] : [1, 2, 3, 4, 5]; w.anyOf = v === 'adapt' ? 1 : 0; if (v === 'adapt' && (w.timeMode === 'porDia')) w.timeMode = 'misma'; }));
act('hsAny', (el) => upd((d) => { const w = d.weekly; w.anyOf = el.dataset.v === 'all' ? 0 : 1; if (w.anyOf && w.timeMode === 'porDia') w.timeMode = 'misma'; }));
act('hsK', (el) => upd((d) => { const w = d.weekly; const n = w.days.length; const k = (w.anyOf > 0 ? w.anyOf : n) + Number(el.dataset.v); w.anyOf = Math.max(1, Math.min(w.adapt ? n : n - 1, k)); if (!w.adapt && w.anyOf >= n) w.anyOf = 0; }));
act('hsStartW', (el) => upd((d) => {
  const w = d.weekly; const t = todayStr(); w.startMode = el.dataset.v;
  if (el.dataset.v === 'ya') w.startDate = addDays(t, 1);
  if (el.dataset.v === 'next') w.startDate = nextMonday(t) > addDays(t, 1) ? nextMonday(t) : addDays(nextMonday(t), 7);
  if (el.dataset.v === 'fecha') H.startMonth = w.startDate.slice(0, 7);
  w.removed = [];
}));
act('hsStartDate', (el) => upd((d) => { d.weekly.startDate = el.dataset.date; d.weekly.removed = []; }));
act('hsStartMonth', (el) => { H.startMonth = el.dataset.m; paintHS(); });
act('hsWTime', (el) => upd((d) => { const w = d.weekly; w.timeMode = el.dataset.v; w.custom = el.dataset.v === 'porDia'; if (el.dataset.v === 'flex' && !w.window) w.window = { from: 9 * 60, to: 13 * 60 }; }));
act('hsWStart', (el) => upd((d) => { d.weekly.start = Number(el.value); }));
act('hsPerDay', (el) => upd((d) => { const w = d.weekly; const wd = el.dataset.wd; w.perDay[wd] = { start: Number(el.value), dur: w.dur }; }));
act('hsWWin', (el) => upd((d) => { const w = d.weekly.window || { from: 540, to: 780 }; w[el.dataset.e] = Number(el.value); if (w.to <= w.from) { if (el.dataset.e === 'from') w.to = Math.min(22 * 60, w.from + 60); else w.from = Math.max(7 * 60, w.to - 60); } d.weekly.window = w; }));
act('hsWeeks', (el) => upd((d) => { const w = d.weekly; if (el.dataset.v === 'sin') w.continuous = true; else { w.continuous = false; w.weeks = Number(el.dataset.v); } }));
// Incompatibilidad duración / franja: solo cambia lo que la persona elige.
act('hsFix', (el) => upd((d) => {
  const i = whenIssue(d);
  if (!i || i.code !== 'window') return;
  const tgt = i.scope === 'weekly' ? d.weekly : d.once;
  if (el.dataset.v === 'widen') {
    const w = { ...(tgt.window || { from: i.from, to: i.to }) };
    w.to = Math.min(22 * 60, w.from + i.dur);
    if (w.to - w.from < i.dur) w.from = w.to - i.dur;
    if (i.scope !== 'weekly' && (tgt.timeMode === 'manana' || tgt.timeMode === 'tarde')) tgt.timeMode = 'flex';
    tgt.window = w;
    announce(`Horario: entre las ${fmtTime(w.from)} y las ${fmtTime(w.to)}`);
  } else { H.open = 'what'; setDur(d, i.len); announce(`Duración: ${horas(i.len)}`); }
}));
act('hsSvc', (el) => upd((d) => { d.svc = el.dataset.v; d.tasks = tasksFor(d); if (el.dataset.v === 'nose') setTimeout(() => openEstimator(), 50); }));
act('hsTask', (el) => upd((d) => { const n = el.dataset.v; const p = d.priorities || []; d.priorities = p.includes(n) ? p.filter((x) => x !== n) : [...p, n]; }));
act('hsDur', (el) => upd((d) => setDur(d, durOf(d) + Number(el.dataset.v))));
act('hsPrefs', () => { H.prefs = !H.prefs; paintHS({ focus: undefined }); });
act('hsProd', (el) => upd((d) => { d.prefs = { ...(d.prefs || {}), products: el.dataset.v }; d.details = { ...d.details, products: el.dataset.v === 'ella' ? 'profesional' : 'cliente' }; d.filters = { ...d.filters }; if (el.dataset.v === 'ella') d.filters.products = 'profesional'; else delete d.filters.products; }));
act('hsPets', (el) => upd((d) => { d.filters = { ...d.filters }; if (el.dataset.v === 'si') d.filters.pets = true; else delete d.filters.pets; d.details = { ...d.details, pets: el.dataset.v === 'si' ? 'Sí' : '' }; }));
act('hsBudget', (el) => upd((d) => { d.filters = { ...d.filters }; const v = Number(el.dataset.v); if (v) d.filters.maxRate = v; else delete d.filters.maxRate; }));
act('hsSort', (el) => upd((d) => { d.sort = el.dataset.v; }));
act('hsNote', (el) => { const d = draft(); d.details = { ...d.details, note: el.value.slice(0, 300) }; saveDraft(d); });
act('hsDone', (el) => { const d = draft(); H.open = openNext(d) === el.dataset.k ? el.dataset.k : openNext(d); paintHS({ focus: H.open ? `hs-h-${H.open}` : 'hsGo' }); });
act('hsAskChat', () => {
  const p = panel(`<h2>Pregúntalo por chat</h2><p>Escribe a cualquier persona desde su perfil y cuéntale cómo es tu casa: te dirá cuánto tiempo cree que necesita. Escribir es gratis y no te compromete.</p><button class="btn primary block" style="margin-top:16px" data-x="go">Ver perfiles en mi zona</button><button class="btn ghost block" data-close>Volver</button>`, { label: 'Preguntar por chat' });
  p.el.querySelector('[data-x="go"]').onclick = () => { const d = draft(); p.close(); if (!d.zoneId) { H.open = 'where'; paintHS({ focus: 'hs-h-where' }); msg('Dinos dónde para enseñarte perfiles.'); return; } if (specOf(d).type === 'none') { d.explore = true; if (!d.freq) d.freq = 'none'; saveDraft(d); } navigate('/resultados'); };
});
act('hsGo', () => {
  const d = draft();
  d.tasks = tasksFor(d);
  if (!d.zoneId) { H.open = 'where'; paintHS({ focus: 'hsq' }); msg('Dinos dónde necesitas la limpieza.'); return; }
  const fu = freqUIOf(d);
  if (!fu) { H.open = 'when'; paintHS({ focus: 'hs-h-when' }); msg('Dinos con qué frecuencia necesitas ayuda.'); return; }
  const issue = whenIssue(d);
  if (issue) { H.open = 'when'; paintHS({ focus: 'hs-h-when' }); msg(issue.text); return; }
  if (fu !== 'unsure' && specOf(d).type === 'none') { H.open = 'when'; paintHS({ focus: 'hs-h-when' }); msg(fu === 'once' ? 'Elige qué día y a qué hora te viene bien.' : 'Elige los días, cuándo empezar y el horario.'); return; }
  if (!d.svc) d.svc = 'habitual';
  d.explore = fu === 'unsure';
  saveDraft(d); clearSearchCache();
  store.set('ch.searchedAt', Date.now());
  H.open = null; H.touched = false;
  navigate('/resultados');
});

// ───────── asistente «Vamos a calcularlo juntos» ─────────
function openEstimator() {
  const d = draft();
  const st = { vivienda: 'piso', tamano: '', dorm: 2, banos: 1, tipo: ['fondo', 'mudanza'].includes(d.svc) ? d.svc : 'habitual', extras: [], estado: 'normal', prioridad: '' };
  const ch = (k, v, l, on) => `<button type="button" class="hs-chip" aria-pressed="${on}" data-k="${k}" data-v="${v}">${l}</button>`;
  const step = (k, v, lbl) => `<div class="stepper" role="group" aria-label="${lbl}"><button type="button" data-step="${k}" data-d="-1" aria-label="Menos">−</button><span class="v" id="est-${k}">${v}</span><button type="button" data-step="${k}" data-d="1" aria-label="Más">+</button></div>`;
  const form = () => `<h2>Vamos a calcularlo juntos</h2><p class="muted">Cuéntanos un poco sobre tu casa y lo que quieres dejar hecho.</p>
    <p class="hs-q">¿Cómo es tu casa?</p><div class="hs-chips">${VIVIENDAS.map(([v, l]) => ch('vivienda', v, l, st.vivienda === v)).join('')}</div>
    <p class="hs-q">¿Qué tamaño tiene?</p><div class="hs-chips">${TAMANOS.map(([v, l]) => ch('tamano', v, l, st.tamano === v)).join('')}</div>
    <div class="row wrap" style="gap:24px"><div><p class="hs-q">Dormitorios</p>${step('dorm', st.dorm, 'Dormitorios')}</div><div><p class="hs-q">Baños</p>${step('banos', st.banos, 'Baños')}</div></div>
    <p class="hs-q">¿Qué quieres dejar hecho además de lo habitual?</p><div class="hs-chips">${EXTRAS.map(([v, l]) => ch('extras', v, l, st.extras.includes(v))).join('')}</div>
    <p class="hs-q">¿Cómo está ahora?</p><div class="hs-chips">${ESTADOS.map(([v, l]) => ch('estado', v, l, st.estado === v)).join('')}</div>
    <label class="hs-q" for="est-pr">¿Por dónde te gustaría que empezara? <span class="muted">(opcional)</span></label><input id="est-pr" class="input" maxlength="120" placeholder="Por ejemplo: baño y cocina" value="${esc(st.prioridad)}"/>
    <button type="button" class="btn primary block" style="margin-top:16px" data-x="calc">Ver recomendación</button>`;
  const result = () => {
    const e = estimar(st);
    const h = (m) => horas(m);
    const title = e.exacto ? `Te recomendamos empezar con unas ${h(e.recomendado)}.` : `Te recomendamos entre ${h(e.min)} y ${h(e.max)}.`;
    return `<h2>${esc(title)}</h2>${e.motivos.length ? `<ul class="small" style="padding-left:20px;margin:8px 0">${e.motivos.map((x) => `<li>${esc(x)}</li>`).join('')}</ul>` : ''}
      <p class="small muted">Es una orientación según lo que nos has contado, no un presupuesto. Cada casa es distinta: confírmalo con la persona antes de la visita.</p>
      <button type="button" class="btn primary block" style="margin-top:16px" data-x="use" data-v="${e.recomendado}">Elegir ${h(e.recomendado)}</button>
      <button type="button" class="btn secondary block" style="margin-top:8px" data-x="change">Cambiar duración</button>
      <button type="button" class="btn ghost block" data-x="chat">Prefiero consultarlo por chat</button>`;
  };
  const p = panel(`<div data-est>${form()}</div>`, { label: 'Vamos a calcularlo juntos' });
  const host = p.el.querySelector('[data-est]');
  const paint = (html) => { host.innerHTML = html; bind(); host.querySelector('h2')?.setAttribute('tabindex', '-1'); host.querySelector('h2')?.focus(); };
  function bind() {
    host.querySelectorAll('[data-k]').forEach((b) => (b.onclick = () => {
      const k = b.dataset.k, v = b.dataset.v;
      if (k === 'extras') st.extras = st.extras.includes(v) ? st.extras.filter((x) => x !== v) : [...st.extras, v]; else st[k] = v;
      st.prioridad = host.querySelector('#est-pr')?.value || st.prioridad;
      host.innerHTML = form(); bind(); host.querySelector(`[data-k="${k}"][data-v="${CSS.escape(v)}"]`)?.focus();
    }));
    host.querySelectorAll('[data-step]').forEach((b) => (b.onclick = () => { const k = b.dataset.step; st[k] = Math.max(k === 'dorm' ? 0 : 1, Math.min(8, st[k] + Number(b.dataset.d))); host.querySelector(`#est-${k}`).textContent = st[k]; }));
    host.querySelector('[data-x="calc"]')?.addEventListener('click', () => { st.prioridad = host.querySelector('#est-pr')?.value || ''; paint(result()); });
    host.querySelector('[data-x="use"]')?.addEventListener('click', (ev) => {
      const v = Number(ev.currentTarget.dataset.v);
      const d = draft(); setDur(d, v); if (!d.svc || d.svc === 'nose') d.svc = st.tipo === 'habitual' ? 'habitual' : st.tipo;
      if (st.prioridad) d.details = { ...d.details, note: [d.details?.note, `Empezar por: ${st.prioridad}`].filter(Boolean).join('. ').slice(0, 300) };
      saveDraft(d); p.close(); H.open = 'what'; paintHS({ focus: 'hsDurPlus' }); toast(`Duración: ${horas(v)}`);
    });
    host.querySelector('[data-x="change"]')?.addEventListener('click', () => { p.close(); H.open = 'what'; paintHS({ focus: 'hsDurPlus' }); });
    host.querySelector('[data-x="chat"]')?.addEventListener('click', () => { p.close(); document.querySelector('[data-act="hsAskChat"]')?.click(); });
  }
  bind();
}
act('hsEst', () => openEstimator());

// ───────── portada ─────────
function faceCard(p) {
  const fav = S.favs.has(p.id);
  const r = p.stats?.avg ? `<span aria-label="${(Math.round(p.stats.avg * 10) / 10).toFixed(1).replace('.', ',')} de 5, ${plural(p.stats.reviewCount, 'reseña', 'reseñas')}">★ ${(Math.round(p.stats.avg * 10) / 10).toFixed(1).replace('.', ',')} <span class="muted">(${p.stats.reviewCount})</span></span>` : '<span>Perfil nuevo</span>';
  return `<article class="lp-face"><a href="/p/${p.id}"><span class="ph">${portrait(p, 0)}</span><b>${esc(p.displayName || p.firstName)}</b><span class="small muted lp-area">${esc(p.areas[0]?.name || '')}</span><span class="small"><b class="num">${money(p.rateCents)}</b>/h · ${r}</span></a>
    <button type="button" class="icon-btn fav lp-fav" data-act="toggleFav" data-id="${p.id}" data-name="${esc(p.firstName)}" aria-pressed="${fav}" aria-label="${fav ? 'Quitar de guardados' : 'Guardar'} a ${esc(p.displayName || p.firstName)}">${icon(fav ? 'heartFill' : 'heart')}</button></article>`;
}
// Un único módulo personal: próxima limpieza > seguir con la búsqueda > repetir con alguien.
function personalModule(summary, d) {
  const next = summary.next;
  if (next) {
    const days = Math.round((localToMs(next.date, 0) - localToMs(todayStr(), 0)) / 86400000);
    const when = days === 0 ? 'hoy' : days === 1 ? 'mañana' : `el ${fmtDayNum(next.date).toLowerCase()}`;
    const title = next.status === 'pendiente_cierre' ? `${esc(next.profile.firstName)} ha terminado la visita` : `${esc(next.profile.firstName)} viene ${when} de ${fmtTime(next.start)} a ${fmtTime(next.start + next.dur)}`;
    return `<section class="lp-block" aria-labelledby="h-next"><p class="lp-kick">Tu próxima limpieza</p><div class="lp-mod">${avatar(next.profile, 52)}<div class="grow"><p class="h3" id="h-next">${title}</p><p class="small muted">${esc(next.status === 'en_curso' ? 'Visita en curso' : next.status === 'pendiente_cierre' ? 'Falta tu confirmación' : 'Visita confirmada')}${next.totalCents != null ? ` · ${money(next.totalCents)}` : ''}</p></div></div>
      <div class="lp-mod-btns"><a class="btn ${next.status === 'pendiente_cierre' ? 'primary' : 'secondary'} sm" href="/visitas/${next.id}${next.status === 'pendiente_cierre' ? '/cierre' : ''}">${next.status === 'pendiente_cierre' ? 'Confirmar y pagar' : 'Ver visita'}</a>${next.conversationId ? `<a class="btn soft sm" href="/mensajes/${next.conversationId}">Escribir a ${esc(next.profile.firstName)}</a>` : ''}</div></section>`;
  }
  const s = specOf(d);
  if (!H.touched && d.zoneId && s.type !== 'none' && store.get('ch.searchedAt')) {
    return `<section class="lp-block" aria-labelledby="h-resume"><p class="lp-kick">Tu búsqueda</p><div class="lp-mod"><span class="lp-mod-ic">${icon('search')}</span><div class="grow"><p class="h3" id="h-resume">¿Seguimos con tu búsqueda?</p><p class="small muted">${esc(placeLabel(zoneById(d.zoneId)))} · ${esc(whenShort(d))}</p></div></div>
      <div class="lp-mod-btns"><a class="btn secondary sm" href="/resultados">Retomar búsqueda</a><button type="button" class="btn ghost sm" data-act="hsReset">Empezar otra</button></div></section>`;
  }
  const last = summary.last;
  if (last) {
    return `<section class="lp-block" aria-labelledby="h-again"><div class="lp-mod">${avatar(last.profile, 52)}<div class="grow"><p class="h3" id="h-again">¿Quieres que vuelva ${esc(last.profile.firstName)}?</p><p class="small muted">Recuperamos tareas y duración. Tú eliges la fecha.</p></div></div>
      <div class="lp-mod-btns"><button type="button" class="btn secondary sm" data-act="repeatWith" data-id="${last.profile.id}" data-dur="${last.dur}" data-tasks="${esc((last.tasks || ['habitual']).join(','))}">Ver cuándo puede venir</button><button type="button" class="btn ghost sm" data-act="hsFocusSearch">Buscar a otra persona</button></div></section>`;
  }
  return '';
}
act('hsReset', () => { const keep = draft(); const d = defaultDraft(); d.zoneId = keep.zoneId; saveDraft(d); store.del('ch.searchedAt'); H.touched = true; H.open = 'when'; clearSearchCache(); navigate('/buscar', { replace: true }); });
act('hsFocusSearch', () => { H.open = draft().zoneId ? 'when' : 'where'; paintHS({ focus: `hs-h-${H.open}` }); document.getElementById('hs')?.scrollIntoView({ behavior: 'smooth', block: 'start' }); });

route('/buscar', async () => {
  const d = draft();
  let summary = { next: null, last: null };
  const tasks = [];
  if (S.me) tasks.push(api('/home-summary').then((r) => (summary = r)).catch(() => {}));
  if (S.me && H.homes == null) tasks.push(api('/homes').then((r) => (H.homes = r.homes)).catch(() => (H.homes = [])));
  let people = [];
  tasks.push(api(`/featured?limit=8${d.zoneId ? `&zone=${d.zoneId}` : ''}`).then((r) => (people = r.profiles)).catch(() => {}));
  await Promise.all(tasks);
  if (H.open == null && !H.touched) H.open = d.zoneId ? null : 'where';
  const z = zoneById(d.zoneId);
  const withPhoto = people.filter((p) => p.photo);
  const pref = ['ana', 'diego', 'carmen'];
  const faces = [...withPhoto.filter((p) => pref.includes(p.id)).sort((a, b) => pref.indexOf(a.id) - pref.indexOf(b.id)), ...withPhoto.filter((p) => !pref.includes(p.id))].slice(0, 3);
  const isPro = S.me?.roles?.includes('pro');
  const right = isPro ? '<button type="button" class="lp-enter" data-act="switchMode" data-m="pro">Modo profesional</button>' : '<a class="lp-offer" href="/profesional">Ofrecer mis servicios</a>';
  const featTitle = z ? `Disponibles en ${z.kind === 'barrio' ? z.name : z.name}` : 'Personas que limpian cerca de ti';
  const body = `
  <section class="lp-hero" aria-labelledby="h-home">
    <div class="lp-top"><a href="/buscar" class="lp-brand" aria-label="Chachat, inicio">${logo({ white: false, width: 112, title: '' })}</a>${right}</div>
    <div class="lp-hero-in"><div class="lp-hero-t">
      <h1 id="h-home">¿Quién te ayuda en casa?</h1>
      <p class="lp-sub">Encuentra a alguien de confianza para limpiar tu hogar.</p>
      ${faces.length === 3 ? `<div class="lp-collage" aria-hidden="true">${faces.map((p, i) => `<span class="c c${i}"><img src="${esc(photoSrc(p.photo))}" alt="" style="object-position:${esc(p.photoPos || '50% 35%')}"/><i>${esc(p.firstName)}</i></span>`).join('')}</div>` : ''}</div>
    <section class="hs" id="hs" aria-label="Buscar profesionales">${searchHtml(d)}</section></div>
  </section>
  ${personalModule(summary, d)}
  <section class="lp-sec" aria-labelledby="h-people">
    <div class="lp-head"><h2 id="h-people">${esc(featTitle)}</h2><a href="${d.zoneId ? '/resultados' : '/zonas'}" class="lp-more" ${d.zoneId ? 'data-act="hsSeeMore"' : ''}>Ver más perfiles</a></div>
    <div class="lp-rail">${people.map(faceCard).join('') || '<p class="muted">Todavía no hay perfiles publicados aquí. <a href="/zonas">Ver zonas</a></p>'}</div>
    ${people.some((p) => p.example) ? '<p class="xs muted lp-note">Perfiles de ejemplo: personas, retratos y opiniones ficticios para enseñar cómo funciona Chachat.</p>' : ''}
  </section>
  <section class="lp-band" aria-labelledby="h-band"><div class="lp-band-in"><div>
    <p class="lp-kicker">La confianza empieza con un chat</p>
    <h2 id="h-band">¿Quién viene a casa?<br/>Habla antes de reservar.</h2>
    <p class="lp-band-sub">Pregunta lo que te importe, propón horario y decide con calma. Cuando os entendéis, reservas desde el mismo chat.</p><p class="lp-band-foot">Escribir es gratis y no te compromete.</p></div>
    <div class="lp-chat" aria-label="Ejemplo de conversación">
      ${faces[0] ? `<div class="lp-msg in">${avatar(faces[0], 32)}<span>Hola, soy ${esc(faces[0].firstName)}. ¿Qué es lo que más te importa?</span></div>` : ''}
      <div class="lp-msg out"><span>¿Puedes empezar por el baño?</span></div>
      <div class="lp-msg in">${faces[0] ? avatar(faces[0], 32) : ''}<span>Claro. ¿Te viene bien el martes de 10:00 a 12:00?</span></div>
      <div class="lp-msg out"><span>Perfecto, te lo reservo.</span></div>
    </div>
  </div></section>
  <section class="lp-sec" aria-labelledby="h-how">
    <h2 id="h-how">Así funciona</h2>
    <ol class="lp-steps">
      <li><span class="n">01</span><div><b>Encuentra</b><p>Dinos dónde, cuándo y qué necesitas. Ves precio por hora, zona y opiniones de visitas hechas en Chachat.</p></div></li>
      <li><span class="n">02</span><div><b>Habla</b><p>Escribe a quien te encaje antes de reservar. Acordad tareas, horario y por dónde empezar.</p></div></li>
      <li><span class="n">03</span><div><b>Reserva</b><p>Ves el total antes de enviar la solicitud. Hasta que termina la visita solo se retiene el importe.</p></div></li>
    </ol>
  </section>
  <section class="lp-sec"><a class="lp-pro" href="/profesional">
    <span class="lp-pro-t"><b>¿Ofreces limpieza?</b><span>Elige tu zona, tu horario y tu tarifa.</span></span><span class="lp-pro-b">Empezar ${icon('chev', 'sm')}</span></a>
    <a class="lp-stable" href="/continuidad"><span class="ic">${icon('shield')}</span><span class="t"><b>¿Buscas a alguien de forma estable?</b><span>Habla de horario, tareas y condiciones antes de comprometerte.</span></span>${icon('chev')}</a>
  </section>
  <footer class="lp-foot">${logo({ white: false, width: 120, title: 'Chachat' })}<p class="small muted">Encuentra u ofrece limpieza de hogar. Habla, acuerda el horario y reserva en Chachat.</p>
  <nav class="info-links" aria-label="Información"><a href="/como-funciona">Cómo funciona</a><a href="/ayuda">Ayuda</a><a href="/seguridad">Seguridad</a><a href="/precios">Precios</a><a href="/zonas">Zonas</a><a href="/contacto">Contacto</a><a href="/legal">Legal</a></nav></footer>`;
  return { title: 'Buscar', header: '', body, mainClass: 'lp', mount: () => scheduleCount() };
});
act('hsSeeMore', () => { const d = draft(); if (specOf(d).type === 'none') { d.explore = true; if (!d.freq) d.freq = 'none'; saveDraft(d); } navigate('/resultados'); });
