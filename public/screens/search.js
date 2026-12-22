// Pantallas de quien busca ayuda: búsqueda, resultados, mapa, perfil.
import { route, act, api, navigate, rerender, render, S, store, esc, icon, logo, avatar, portrait, stars, money, toast, panel, announce, brushUnder, nowMs, goBack, saveFavs, busy, ApiError, errorBlock, loc, photoSrc } from '../core.js';
import { CONFIG } from '../shared/config.js';
import { ZONES, zoneById, zoneLabel, findZones, findPlaces, placeOf, TASKS, taskById, tasksText, tasksPhrase, PRIORITIES, LANGUAGES, distanceKm } from '../shared/catalog.js';
import { expandSpec, allDatesOfSpec, isFlexible } from '../shared/schedule.js';
import { horas as horasTexto, plural, personas, resumenSemanal } from '../shared/textos.js';
import { fmtTime, parseTime, fmtSlot, fmtDayNum, durLabel, durShort, daysLabel, DAY_INITIALS, addDays, weekday, localParts, parseDate, monthName, isHoliday, fmtDateLong, fmtDateShort, cap, dayShortByIdx, dayNameByIdx, mondayOf, nextMonday, localToMs } from '../shared/time.js';

// ───────── borrador de búsqueda ─────────
export const todayStr = () => localParts(nowMs()).date;
export const refMonday = () => S.config?.demo?.refMonday || nextMonday(todayStr());
export function defaultDraft() {
  return { zoneId: null, radiusKm: CONFIG.booking.defaultRadiusKm, tasks: ['habitual'], priorities: [], details: { size: '', baths: 1, pets: '', products: 'cliente' }, freq: null, once: { date: null, start: null, dur: 120 }, weekly: { startDate: refMonday(), weeks: 4, days: [], start: 600, dur: 120, perDay: {}, removed: [], interval: 1, continuous: false, custom: false }, flexMin: 0, filters: {}, sort: 'recommended', explore: false, repeatWith: null };
}
export function draft() { return { ...defaultDraft(), ...(store.get('ch.search') || {}) }; }
export function saveDraft(d) { store.set('ch.search', d); }
// Franjas del buscador (minutos desde medianoche). Configurables aquí.
export const FRANJAS = { manana: { from: 8 * 60, to: 14 * 60 }, tarde: { from: 14 * 60, to: 20 * 60 }, proponer: { from: 8 * 60, to: 20 * 60 } };
const nowMinToday = () => localParts(nowMs()).min;
const ceil30 = (m) => Math.ceil(m / 30) * 30;
// Fechas posibles de una visita suelta según lo elegido en «¿Qué día te viene bien?».
export function onceDates(d) {
  const t = todayStr();
  const o = d.once || {};
  switch (o.dayMode) {
    case 'hoy': return [t];
    case 'manana': return [addDays(t, 1)];
    case 'finde': { const wd = weekday(t); if (wd === 6) return [t, addDays(t, 1)]; if (wd === 7) return [t]; return [addDays(t, 6 - wd), addDays(t, 7 - wd)]; }
    case 'flex': return Array.from({ length: 7 }, (_, i) => addDays(t, i + 1));
    default: return o.date ? [o.date] : [];
  }
}
// Hora: {start} o {window}. null si falta.
function onceTime(d) {
  const o = d.once || {};
  if (o.timeMode === 'manana' || o.timeMode === 'tarde') return { window: { ...FRANJAS[o.timeMode] } };
  if (o.timeMode === 'flex') return o.window && o.window.to > o.window.from ? { window: { ...o.window } } : null;
  return o.start != null ? { start: o.start } : null;
}
// Por qué no se puede buscar todavía con ese horario (o null). Nunca se corrige solo: la persona decide.
export function whenIssue(d) {
  const fu = freqUIOf(d);
  if (fu === 'once') {
    const ds = onceDates(d), tm = onceTime(d), dur = d.once.dur;
    if (!ds.length || !tm) return null;
    if (tm.window) {
      const len = tm.window.to - tm.window.from;
      if (len < dur) return { code: 'window', len, dur, from: tm.window.from, to: tm.window.to, text: `Has elegido ${horasTxt(dur)} de ayuda, pero entre las ${fmtTime(tm.window.from)} y las ${fmtTime(tm.window.to)} solo ${len === 60 ? 'hay 1 hora' : `hay ${horasTxt(len)}`}.` };
    } else if (tm.start + dur > 22 * 60) return { code: 'late', text: `Empezando a las ${fmtTime(tm.start)}, ${horasTxt(dur)} terminarían después de las 22:00.` };
    const t = todayStr();
    if (ds.length === 1 && ds[0] === t) {
      const from = ceil30(nowMinToday() + 30);
      const end = tm.window ? tm.window.to : tm.start + dur;
      if ((tm.window ? Math.max(tm.window.from, from) + dur : tm.start < from ? Infinity : end) > (tm.window ? tm.window.to : 24 * 60)) return { code: 'past', text: 'Hoy ya no da tiempo a esa hora. Elige otra hora o mañana.' };
    }
  }
  if (fu === 'weekly' || fu === 'biweekly') {
    const w = d.weekly;
    const win = w.timeMode === 'flex' ? w.window : FRANJAS[w.timeMode] && w.timeMode !== 'proponer' ? FRANJAS[w.timeMode] : null;
    if (win) {
      const len = win.to - win.from;
      if (len < w.dur) return { code: 'window', len, dur: w.dur, from: win.from, to: win.to, scope: 'weekly', text: `Has elegido ${horasTxt(w.dur)} de ayuda, pero entre las ${fmtTime(win.from)} y las ${fmtTime(win.to)} solo ${len === 60 ? 'hay 1 hora' : `hay ${horasTxt(len)}`}.` };
    }
  }
  return null;
}
// Frecuencia tal como la eligió la persona. Las búsquedas guardadas antes de este cambio
// solo tienen d.freq: se traducen.
export function freqUIOf(d) {
  if (d.freq === 'once') return 'once';
  if (d.freq === 'weekly') return d.weekly?.interval === 2 ? 'biweekly' : 'weekly';
  if (d.freq === 'none') return 'unsure';
  return null;
}
export function specOf(d) {
  if (d.freq === 'once') {
    if (whenIssue(d)) return { type: 'none' };
    let ds = onceDates(d);
    const tm = onceTime(d);
    if (!ds.length || !tm) return { type: 'none' };
    const t = todayStr();
    let window = tm.window;
    if (ds.includes(t)) {
      const from = ceil30(nowMinToday() + 30);
      if (window) {
        if (Math.max(window.from, from) + d.once.dur > window.to) ds = ds.filter((x) => x !== t);
        else if (ds.length === 1) window = { ...window, from: Math.max(window.from, from) };
      } else if (tm.start < from) ds = ds.filter((x) => x !== t);
      if (!ds.length) return { type: 'none' };
    }
    const base = { type: 'once', date: ds[0], dur: d.once.dur };
    if (ds.length > 1) base.dates = ds;
    if (window) { base.window = window; base.start = window.from; } else base.start = tm.start;
    return base;
  }
  if (d.freq === 'weekly' && d.weekly.days.length) {
    const w = d.weekly;
    if (whenIssue(d)) return { type: 'none' };
    const s = { type: 'weekly', startDate: w.startDate, weeks: w.continuous ? CONFIG.booking.renewBlockWeeks : w.weeks, days: w.days, start: w.start, dur: w.dur, perDay: w.custom ? w.perDay : {}, removed: w.removed, interval: w.interval, continuous: w.continuous };
    if (w.anyOf > 0 && w.anyOf < w.days.length) s.anyOf = w.anyOf;
    if (w.timeMode === 'flex' && w.window) s.window = { ...w.window };
    if (w.timeMode === 'proponer' || w.timeMode === 'manana' || w.timeMode === 'tarde') s.window = { ...FRANJAS[w.timeMode] };
    if (s.window) { s.start = s.window.from; s.perDay = {}; }
    return s;
  }
  return { type: 'none' };
}
const horasTxt = (m) => horasTexto(m);
const MES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const shortDate = (date) => `${cap(fmtDayNum(date).replace(/^(\w{3})\w*/, '$1'))} ${MES[Number(date.slice(5, 7)) - 1]}`;
const DAY_LBL = { hoy: 'Hoy', manana: 'Mañana', finde: 'Este fin de semana', flex: 'Próximos 7 días' };
// Día y hora en una línea corta: «Vie 25 jun · 10:00–13:00» · «Este fin de semana · 8:00–14:00 · 3 h»
export function whenShort(d) {
  const s = specOf(d);
  const hora = (x) => (x.window ? `entre ${fmtTime(x.window.from)} y ${fmtTime(x.window.to)} · ${durShort(x.dur)}` : `${fmtTime(x.start)} – ${fmtTime(x.start + x.dur)}`);
  if (s.type === 'once') return `${s.dates ? DAY_LBL[d.once.dayMode] || 'Varias fechas' : shortDate(s.date)} · ${hora(s)}`;
  if (s.type === 'weekly') {
    const k = s.anyOf;
    const dias = k ? `${k === 1 ? '1 día' : `${k} días`} entre ${daysLabel(s.days).toLowerCase()}` : daysLabel(s.days);
    return `${dias}${s.interval === 2 ? ', cada dos semanas' : ''} · ${hora(s)}`;
  }
  return freqUIOf(d) === 'unsure' ? 'Sin fecha todavía' : 'Sin fecha';
}
// Búsqueda en dos líneas: zona arriba, cuándo debajo (vista 06)
export function capsuleLines(d) {
  const z = zoneById(d.zoneId)?.name || 'Elige zona';
  return [z, whenShort(d)];
}
export function capsuleText(d) {
  const z = zoneById(d.zoneId)?.name || 'Elige zona';
  return `${z} · ${whenShort(d)}`;
}
function whenText(d) {
  const s = specOf(d);
  if (s.type === 'once') return `${s.dates ? DAY_LBL[d.once.dayMode] || 'Varias fechas' : fmtDayNum(s.date)} · Una vez`;
  if (s.type === 'weekly') return `${daysLabel(s.days)} · ${d.weekly.continuous ? 'Sin fecha final (bloques de 4 semanas)' : `${d.weekly.weeks} semanas${d.weekly.interval === 2 ? ', cada dos' : ''}`}`;
  return null;
}
function timeText(d) {
  const s = specOf(d);
  if (s.type === 'none') return null;
  if (s.window) return `Entre las ${fmtTime(s.window.from)} y las ${fmtTime(s.window.to)} · ${durLabel(s.dur)}`;
  return `De ${fmtTime(s.start)} a ${fmtTime(s.start + s.dur)} · ${durLabel(s.dur)}`;
}
export function searchBody(d, extra = {}) {
  return { zoneId: d.zoneId, radiusKm: d.radiusKm, tasks: d.tasks, spec: specOf(d), flexMin: d.flexMin, filters: d.filters, sort: d.sort, ...extra };
}
const cache = new Map();
export async function runSearch(d, extra) {
  const body = searchBody(d, extra);
  const k = JSON.stringify(body);
  if (cache.has(k) && Date.now() - cache.get(k).t < 15000) return cache.get(k).v;
  const v = await api('/search', { method: 'POST', body });
  cache.set(k, { v, t: Date.now() });
  return v;
}
export const clearSearchCache = () => cache.clear();

// ───────── 01 · Inicio ─────────
route('/', () => { navigate(S.me?.activeMode === 'pro' ? '/profesional/hoy' : S.me?.activeMode === 'support' ? '/gestion' : '/buscar', { replace: true }); return { body: '' }; });
// La portada (/buscar) vive en screens/home.js.
act('goSearch', () => {
  const d = draft();
  if (!d.zoneId) return navigate('/buscar/zona?flujo=1');
  if (!d.freq) return navigate('/buscar/frecuencia?flujo=1');
  if (specOf(d).type === 'none' && !d.explore) return navigate('/buscar/cuando?flujo=1');
  navigate('/resultados');
});
// Calendario mensual reutilizable. dayState(date) → '' | 'off' (no seleccionable) | 'dot' (con huecos).
export function calendarHtml(ym, sel, { min, max, act: a, nav, attr, dayState } = {}) {
  const [y, m] = ym.split('-').map(Number);
  const first = `${ym}-01`;
  const lead = weekday(first) - 1;
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const nextM = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;
  const canPrev = !min || `${prev}-31` >= min;
  const canNext = !max || `${nextM}-01` <= max;
  const navAttr = (mm) => (attr ? attr('nav', mm) : `data-act="${nav}" data-m="${mm}"`);
  let cells = '';
  for (let k = 0; k < lead; k++) cells += '<span></span>';
  for (let dd = 1; dd <= dim; dd++) {
    const date = `${ym}-${String(dd).padStart(2, '0')}`;
    const outR = (min && date < min) || (max && date > max);
    const st = outR ? 'off' : dayState ? dayState(date) : '';
    const on = sel === date;
    cells += `<button type="button" class="cd ${on ? 'on' : ''} ${st}" ${st === 'off' ? 'disabled' : ''} aria-pressed="${on}" aria-label="${esc(fmtDateLong(date))}" ${attr ? attr('day', date) : `data-act="${a}" data-date="${date}"`}>${dd}</button>`;
  }
  return `<div class="mcal"><div class="mcal-h"><button type="button" class="icon-btn" ${navAttr(prev)} ${canPrev ? '' : 'disabled'} aria-label="Mes anterior">${icon('back')}</button><b>${cap(monthName(m))} ${y}</b><button type="button" class="icon-btn" ${navAttr(nextM)} ${canNext ? '' : 'disabled'} aria-label="Mes siguiente" style="transform:scaleX(-1)">${icon('back')}</button></div>
    <div class="mcal-g">${['L', 'M', 'X', 'J', 'V', 'S', 'D'].map((x) => `<span class="dw">${x}</span>`).join('')}${cells}</div></div>`;
}
export function personCard(p) {
  const r = p.stats?.avg ? `<span class="stars num">★ ${(Math.round(p.stats.avg * 10) / 10).toFixed(1).replace('.', ',')} <span class="muted">(${p.stats.reviewCount})</span></span>` : '<span class="chip new xs">Perfil nuevo</span>';
  return `<article class="person" aria-labelledby="pp-${p.id}"><a class="ph" href="/p/${p.id}" tabindex="-1" aria-hidden="true">${portrait(p, 0)}</a>
    <div class="info"><h3 id="pp-${p.id}"><a href="/p/${p.id}">${esc(p.firstName)}</a></h3>${r}<p class="small muted">${esc(p.areas.map((a) => a.name).slice(0, 2).join(' · '))}</p><p class="small"><b class="num">${money(p.rateCents)}</b> la hora</p>${p.acceptsSeries ? `<p class="xs" style="color:var(--marca);font-weight:700">${icon('calendar', 'sm')} ${p.acceptsStable ? 'Cada semana o trabajo fijo' : 'También cada semana'}</p>` : ''}</div>
    <a class="btn primary sm block" href="/mensajes/nuevo?p=${p.id}">${icon('chat', 'sm')} Escribir a ${esc(p.firstName)}</a></article>`;
}
act('exploreNoDate', () => {
  const d = draft();
  d.explore = true; d.freq = d.freq || 'none';
  if (d.freq !== 'once' && d.freq !== 'weekly') d.freq = 'none';
  saveDraft(d);
  navigate(d.zoneId ? '/resultados' : '/buscar/zona?flujo=1');
});
act('exploreZone', (el) => {
  const d = draft();
  d.zoneId = el.dataset.zone; d.explore = true; if (!d.freq) d.freq = 'none';
  saveDraft(d); navigate('/resultados');
});
act('repeatWith', (el) => {
  const d = draft();
  d.repeatWith = el.dataset.id; d.tasks = el.dataset.tasks.split(','); d.freq = 'once';
  d.once = { date: null, start: null, dur: Number(el.dataset.dur) };
  saveDraft(d);
  navigate('/buscar/cuando?next=' + encodeURIComponent(`/p/${el.dataset.id}`));
});

const FLOW = ['/buscar/zona', '/buscar/tareas', '/buscar/frecuencia', '/buscar/cuando', '/resultados'];
function nextStep(q, cur) {
  if (q.next) return q.next;
  if (q.flujo) { const i = FLOW.indexOf(cur); return FLOW[i + 1] + (FLOW[i + 1] !== '/resultados' ? '?flujo=1' : ''); }
  return '/buscar';
}
function stepBar(label, btn, q, extra = '') {
  return `<div class="sum"><span class="muted small">${label}</span>${extra}</div><div class="btns"><button class="btn primary" data-act="stepNext" data-next="${esc(nextStep(q, loc().pathname))}">${btn}</button></div>`;
}
act('stepNext', (el) => {
  const d = draft();
  const p = loc().pathname;
  if (p === '/buscar/zona' && !d.zoneId) { toast('Elige una zona para continuar'); document.getElementById('zq')?.focus(); return; }
  if (p === '/buscar/frecuencia' && !d.freq) { toast('Elige una opción'); return; }
  if (p === '/buscar/frecuencia' && d.freq === 'weekly' && !d.weekly.days.length) { toast('Marca al menos un día de la semana'); return; }
  if (p === '/buscar/cuando' && specOf(d).type === 'none' && !d.explore) { toast(d.freq === 'once' ? 'Elige día y hora de inicio' : 'Marca los días y la hora'); return; }
  navigate(el.dataset.next);
});

// ───────── 02 · Zona y radio ─────────
route('/buscar/zona', ({ query }) => {
  const d = draft();
  const z = zoneById(d.zoneId);
  const body = `<div class="pad section">
    <label class="field" style="margin-top:0"><span class="lbl">Barrio, código postal o municipio</span>
      <input id="zq" class="input" type="search" autocomplete="off" placeholder="Ej.: Chamberí o 28010" value="${esc(z ? zoneLabel(z) : '')}" data-input="zoneQuery" aria-describedby="zhint" aria-controls="zres" /></label>
    <p id="zhint" class="hint small muted" style="margin-top:6px">Para buscar basta una zona. Validaremos la cobertura exacta cuando indiques la dirección del servicio.</p>
    <ul id="zres" class="card flat" style="list-style:none;margin:8px 0 0;padding:4px 16px;display:none" aria-label="Sugerencias"></ul>
    <button class="btn soft block" data-act="useLocation" style="margin-top:12px">${icon('target')} Usar mi ubicación</button>
    <p class="xs muted" style="margin-top:6px">Solo pediremos permiso si tocas este botón. Usamos tu posición para elegir el barrio y no la guardamos.</p>
    <div class="section"><h2 class="h3">¿Hasta qué distancia?</h2>
      <p class="muted small">Te mostramos profesionales que trabajan en esta zona. Medimos la distancia aproximada al punto público de referencia de su área de trabajo, nunca a su domicilio.</p>
      <div class="seg" role="group" aria-label="Radio de búsqueda" style="margin-top:12px">${CONFIG.booking.radiusOptions.map((r) => `<button data-act="setRadius" data-r="${r}" aria-pressed="${d.radiusKm === r}">${r} km</button>`).join('')}</div>
      <div style="margin-top:16px">${radiusSvg(d)}</div>
    </div></div>`;
  return { title: 'Zona', ...{ header: undefined }, body, actionBar: stepBar(z ? `${esc(zoneLabel(z))} · ${d.radiusKm} km` : 'Elige una zona', 'Continuar', query), tabs: false };
});
function radiusSvg(d) {
  const z = zoneById(d.zoneId);
  const r = { 1: 26, 3: 50, 5: 70, 10: 92 }[d.radiusKm] || 50;
  return `<svg viewBox="0 0 320 200" width="100%" role="img" aria-label="${z ? `Radio de ${d.radiusKm} km alrededor de ${esc(z.name)}` : 'Elige una zona para ver el radio'}" style="background:#F6F6F6;border-radius:16px"><g stroke="#fff" stroke-width="6" opacity=".9"><path d="M0 60 H320 M0 140 H320 M70 0 V200 M220 0 V200 M0 190 L320 10"/></g><circle cx="160" cy="100" r="${r}" fill="rgba(218,17,99,.08)" stroke="#DA1163" stroke-width="2" stroke-dasharray="5 4"/><circle cx="160" cy="100" r="7" fill="#DA1163"/><text x="160" y="${100 - r - 6 < 14 ? 190 : 100 - r - 6}" text-anchor="middle" font-size="13" font-weight="800" fill="#202023">${z ? esc(z.name) : ''} · ${d.radiusKm} km</text></svg>`;
}
act('zoneQuery', (el) => {
  const list = document.getElementById('zres');
  const res = findZones(el.value).slice(0, 6);
  list.style.display = res.length ? 'block' : el.value ? 'block' : 'none';
  list.innerHTML = res.length ? res.map((z) => `<li><button class="list-item" style="width:100%;background:none;border:0;text-align:left;cursor:pointer" data-act="pickZone" data-zone="${z.id}">${icon('pin')}<span><b>${esc(z.name)}</b><br><span class="small muted">${esc(z.kind === 'municipio' ? 'Municipio' : `Barrio · ${z.city}`)} · CP ${z.cps.join(', ')}</span></span></button></li>`).join('') : `<li class="small muted" style="padding:12px 0">No encontramos «${esc(el.value)}». Prueba con un barrio de ${esc(CONFIG.city)} o un código postal.</li>`;
});
act('pickZone', (el) => { const d = draft(); d.zoneId = el.dataset.zone; saveDraft(d); clearSearchCache(); announce(`Zona elegida: ${zoneById(d.zoneId).name}`); rerender(); });
act('setRadius', (el) => { const d = draft(); d.radiusKm = Number(el.dataset.r); saveDraft(d); rerender(); });
act('useLocation', (el) => {
  if (!navigator.geolocation) { toast('Tu navegador no permite ubicar. Escribe tu barrio.'); document.getElementById('zq').focus(); return; }
  el.textContent = 'Buscando tu barrio…';
  navigator.geolocation.getCurrentPosition((pos) => {
    const here = { lat: pos.coords.latitude, lng: pos.coords.longitude };
    const best = ZONES.map((z) => ({ z, km: distanceKm(here, z) })).sort((a, b) => a.km - b.km)[0];
    const d = draft();
    if (best.km > 30) { toast(`Estás lejos de ${CONFIG.city}. Escribe el barrio donde necesitas el servicio.`); rerender(); return; }
    d.zoneId = best.z.id; saveDraft(d); rerender();
  }, () => {
    toast('Sin permiso de ubicación. Puedes escribir tu barrio o código postal.');
    rerender();
    setTimeout(() => document.getElementById('zq')?.focus(), 50);
  }, { timeout: 8000 });
});

// ───────── 03 · Tareas ─────────
route('/buscar/tareas', ({ query }) => {
  const d = draft();
  const dur = specOf(d).dur || d.once.dur;
  const sugg = suggestedDuration(d);
  const body = `<div class="pad section">
    <p class="muted">Puedes elegir varias. Cada profesional indica qué incluye y sus límites.</p>
    <div style="margin-top:12px" role="group" aria-label="Tareas">${TASKS.map((t) => {
      const on = d.tasks.includes(t.id);
      return `<div class="option ${on ? 'sel' : ''}" style="display:block"><button class="row" style="width:100%;background:none;border:0;text-align:left;cursor:pointer;padding:0;min-height:48px" data-act="toggleTask" data-id="${t.id}" aria-pressed="${on}"><span class="ic">${icon(t.icon)}</span><span class="grow"><b>${esc(t.name)}</b><br><span class="small muted">${esc(t.includes.slice(0, 2).join(' · '))}</span></span>${on ? icon('checkCircle') : ''}</button>
      <details style="margin-top:6px"><summary class="small bold" style="cursor:pointer;min-height:32px;color:var(--frambuesa)">Qué incluye</summary><ul class="small" style="margin:6px 0;padding-left:20px">${t.includes.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><p class="small muted">No incluye: ${esc(t.excludes.join('; '))}.</p></details></div>`;
    }).join('')}</div>
    <div class="section"><h2 class="h3">¿Qué es lo más importante para ti?</h2><p class="muted small">Elige hasta tres, en orden. Lo verá la persona antes de aceptar.</p>
      <div class="row wrap" style="margin-top:10px">${PRIORITIES.map((p) => { const i = d.priorities.indexOf(p); return `<button class="chip ${i >= 0 ? 'ok' : 'line'}" data-act="togglePrio" data-p="${p}" aria-pressed="${i >= 0}">${i >= 0 ? `${i + 1}. ` : ''}${esc(p)}</button>`; }).join('')}</div>
      ${d.priorities.length > 1 ? `<ol class="card flat" style="margin-top:12px;padding:8px 16px 8px 36px">${d.priorities.map((p, i) => `<li class="row between"><span>${esc(p)}</span><span><button class="icon-btn" data-act="movePrio" data-i="${i}" data-dir="-1" aria-label="Subir ${esc(p)}" ${i === 0 ? 'disabled' : ''}>↑</button><button class="icon-btn" data-act="movePrio" data-i="${i}" data-dir="1" aria-label="Bajar ${esc(p)}" ${i === d.priorities.length - 1 ? 'disabled' : ''}>↓</button></span></li>`).join('')}</ol>` : ''}
    </div>
    <div class="section"><h2 class="h3">Sobre tu casa</h2><p class="muted small">Solo lo que ayuda a elegir. Los detalles, en la reserva.</p>
      <label class="field"><span class="lbl">Tamaño aproximado</span><select class="input" data-change="detail" name="size"><option value="">Prefiero no decirlo</option>${['Menos de 50 m²', '50–80 m²', '80–120 m²', 'Más de 120 m²'].map((x) => `<option ${d.details.size === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <div class="field"><span class="lbl" id="baths-l">Baños</span><div class="stepper" role="group" aria-labelledby="baths-l"><button data-act="baths" data-d="-1" aria-label="Un baño menos">−</button><span class="v" aria-live="polite">${d.details.baths}</span><button data-act="baths" data-d="1" aria-label="Un baño más">+</button></div></div>
      <label class="field"><span class="lbl">Mascotas</span><select class="input" data-change="detail" name="pets"><option value="">No hay mascotas</option>${['Perro', 'Gato', 'Otras'].map((x) => `<option ${d.details.pets === x ? 'selected' : ''}>${x}</option>`).join('')}</select></label>
      <fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700;margin-bottom:6px">¿Quién pone los productos?</legend>
        <div class="seg"><button data-act="products" data-v="cliente" aria-pressed="${d.details.products !== 'profesional'}">Los pongo yo</button><button data-act="products" data-v="profesional" aria-pressed="${d.details.products === 'profesional'}">Que los traiga</button></div></fieldset>
      ${sugg ? `<div class="note info" style="margin-top:16px">${icon('clock')}<div>Duración orientativa: <b>${durLabel(sugg)}</b>. Es solo una sugerencia; puedes cambiarla. <button class="link-btn" data-act="useSugg" data-v="${sugg}">Usar ${durShort(sugg)}</button></div></div>` : ''}
    </div></div>`;
  return { title: '¿Qué necesitas?', body, actionBar: stepBar(`${d.tasks.length} ${d.tasks.length === 1 ? 'tarea' : 'tareas'}${d.priorities.length ? ` · prioridad: ${esc(d.priorities[0])}` : ''}`, 'Continuar', query), tabs: false };
});
function suggestedDuration(d) {
  const size = { 'Menos de 50 m²': 60, '50–80 m²': 120, '80–120 m²': 150, 'Más de 120 m²': 180 }[d.details.size];
  if (!size) return null;
  let m = size + Math.max(0, d.details.baths - 1) * 30 + (d.tasks.length - 1) * 30;
  if (d.tasks.includes('fondo')) m = Math.max(m, 180);
  return Math.min(m, 360);
}
act('toggleTask', (el) => { const d = draft(); const id = el.dataset.id; d.tasks = d.tasks.includes(id) ? d.tasks.filter((x) => x !== id) : [...d.tasks, id]; if (!d.tasks.length) { d.tasks = [id]; toast('Elige al menos una tarea'); } saveDraft(d); clearSearchCache(); rerender(); });
act('togglePrio', (el) => { const d = draft(); const p = el.dataset.p; if (d.priorities.includes(p)) d.priorities = d.priorities.filter((x) => x !== p); else if (d.priorities.length < 3) d.priorities.push(p); else toast('Puedes elegir hasta tres prioridades'); saveDraft(d); rerender(); });
act('movePrio', (el) => { const d = draft(); const i = Number(el.dataset.i), j = i + Number(el.dataset.dir); [d.priorities[i], d.priorities[j]] = [d.priorities[j], d.priorities[i]]; saveDraft(d); rerender(); });
act('detail', (el) => { const d = draft(); d.details[el.name] = el.value; saveDraft(d); rerender(); });
act('baths', (el) => { const d = draft(); d.details.baths = Math.max(1, Math.min(5, d.details.baths + Number(el.dataset.d))); saveDraft(d); rerender(); });
act('products', (el) => { const d = draft(); d.details.products = el.dataset.v; saveDraft(d); rerender(); });
act('useSugg', (el) => { const d = draft(); const v = Number(el.dataset.v); d.once.dur = v; d.weekly.dur = v; saveDraft(d); toast(`Duración: ${durLabel(v)}. Puedes cambiarla al elegir la hora.`); });

// ───────── 04 · Frecuencia ─────────
route('/buscar/frecuencia', ({ query }) => {
  const d = draft();
  const opt = (id, ic, t, ex) => `<button class="option" data-act="setFreq" data-v="${id}" aria-pressed="${d.freq === id}"><span class="ic">${icon(ic)}</span><span><b>${t}</b><br><span class="small muted">${ex}</span></span></button>`;
  const body = `<div class="pad section" role="group" aria-label="Frecuencia">
    ${opt('once', 'calendar', 'Una vez', '«El viernes necesito ayuda un par de horas.»')}
    ${opt('weekly', 'bookings', 'Cada semana', '«Martes y jueves de 10:00 a 12:00 con la misma persona.»')}
    ${d.freq === 'weekly' ? `<div class="card flat" style="margin-top:8px"><p class="bold" id="dl">¿Qué días?</p><div class="days" role="group" aria-labelledby="dl" style="margin-top:8px">${DAY_INITIALS.map((l, i) => `<button class="day-btn" data-act="toggleDay" data-d="${i + 1}" aria-pressed="${d.weekly.days.includes(i + 1)}" aria-label="${cap(dayNameByIdx(i + 1))}">${l}</button>`).join('')}</div>
      <div class="row wrap" style="margin-top:12px"><button class="chip line" data-act="weekdays">De lunes a viernes</button><label class="check" style="min-height:40px;padding:0"><input type="checkbox" data-change="biweekly" ${d.weekly.interval === 2 ? 'checked' : ''}/> Cada dos semanas</label></div></div>` : ''}
    ${opt('stable', 'shield', 'Busco una relación estable', '«Alguien de lunes a viernes por las mañanas, a largo plazo.» Hablaremos de horario, responsabilidades y condiciones.')}
    ${d.freq ? `<p class="small muted" style="margin-top:12px">Si cambias de opción conservamos lo que ya has elegido.</p>` : ''}
  </div>`;
  return { title: 'Frecuencia', body, actionBar: stepBar(d.freq === 'weekly' ? (d.weekly.days.length ? `${daysLabel(d.weekly.days)}${d.weekly.interval === 2 ? ' · cada dos semanas' : ''}` : 'Marca los días') : d.freq === 'once' ? 'Una visita' : 'Elige una opción', 'Continuar', query), tabs: false };
});
act('setFreq', (el) => {
  const d = draft();
  if (el.dataset.v === 'stable') { d.freq = d.freq || null; saveDraft(d); navigate('/continuidad'); return; }
  d.freq = el.dataset.v; d.explore = false; saveDraft(d); clearSearchCache(); rerender();
});
act('toggleDay', (el) => { const d = draft(); const n = Number(el.dataset.d); d.weekly.days = d.weekly.days.includes(n) ? d.weekly.days.filter((x) => x !== n) : [...d.weekly.days, n].sort(); saveDraft(d); rerender(); });
act('weekdays', () => { const d = draft(); d.weekly.days = [1, 2, 3, 4, 5]; saveDraft(d); rerender(); });
act('biweekly', (el) => { const d = draft(); d.weekly.interval = el.checked ? 2 : 1; saveDraft(d); rerender(); });

// ───────── 05 · Calendario y horas ─────────
route('/buscar/cuando', ({ query }) => {
  const d = draft();
  if (!d.freq || d.freq === 'none' || d.freq === 'stable') { d.freq = 'once'; saveDraft(d); }
  const body = d.freq === 'once' ? onceEditor(d) : weeklyEditor(d);
  const s = specOf(d);
  const slots = expandSpec(s);
  const label = s.type === 'once' ? fmtSlot(s) : s.type === 'weekly' ? `${slots.length} visitas · ${durLabel(s.dur)} cada una` : 'Elige día y hora';
  const repeat = d.repeatWith ? `<div class="pad section"><div class="note info">${icon('info')}<div>Repetir con la misma persona: recuperamos tareas y duración. Elige la fecha y comprobaremos de nuevo su disponibilidad y precio.</div></div></div>` : '';
  return { title: d.freq === 'once' ? '¿Cuándo te viene bien?' : '¿Qué semanas te vienen bien?', body: repeat + body, actionBar: `<div class="sum"><span id="whenSum" class="bold" aria-live="polite">${esc(label)}</span></div><div class="btns"><button class="btn primary" data-act="stepNext" data-next="${esc(nextStep(query, '/buscar/cuando'))}">${query.next?.startsWith('/p/') ? 'Comprobar disponibilidad' : 'Ver profesionales'}</button></div>`, tabs: false };
});
function calendarMonth(d, selDate, { from, weeks = 8, onAct = 'pickDate', mondaysOnly = false } = {}) {
  const today = todayStr();
  const start = mondayOf(from || today);
  let html = `<div class="cal" role="grid" aria-label="Calendario">${DAY_INITIALS.map((l, i) => `<span class="dn" aria-hidden="true">${l}</span>`).join('')}`;
  let lastMonth = null;
  for (let i = 0; i < weeks * 7; i++) {
    const date = addDays(start, i);
    const { m, d: dd } = parseDate(date);
    if (m !== lastMonth && weekday(date) === 1) { html += `<span style="grid-column:1/-1;text-align:left;font-weight:700;padding:8px 0 2px">${cap(monthName(m))}</span>`; lastMonth = m; }
    const past = date < today;
    const sel = date === selDate;
    html += `<button data-act="${onAct}" data-date="${date}" ${past ? 'disabled' : ''} aria-pressed="${sel}" aria-label="${cap(fmtDateLong(date))}${isHoliday(date) ? ', festivo' : ''}">${dd}${isHoliday(date) ? '<span class="hol" aria-hidden="true"></span>' : ''}${sel ? brushUnder() : ''}</button>`;
  }
  return html + '</div>';
}
function timeGrid(selected, date, dur, act = 'pickStart') {
  const now = localParts(nowMs());
  const out = [];
  for (let t = 7 * 60; t + 60 <= 22 * 60; t += CONFIG.booking.stepMin) {
    const past = date && date === now.date && t <= now.min;
    out.push(`<button class="time-btn" data-act="${act}" data-t="${t}" aria-pressed="${selected === t}" ${past ? 'disabled aria-label="' + fmtTime(t) + ', ya ha pasado"' : ''}>${fmtTime(t)}</button>`);
  }
  return `<div class="time-grid" role="group" aria-label="Hora de inicio">${out.join('')}</div>`;
}
function durationControl(dur, start, scope) {
  return `<div class="field"><span class="lbl" id="dur-${scope}">Duración</span><div class="row wrap" style="gap:16px"><div class="stepper" role="group" aria-labelledby="dur-${scope}"><button data-act="durStep" data-scope="${scope}" data-d="-${CONFIG.booking.stepMin}" aria-label="Menos tiempo">−</button><span class="v num" aria-live="polite">${durShort(dur)}</span><button data-act="durStep" data-scope="${scope}" data-d="${CONFIG.booking.stepMin}" aria-label="Más tiempo">+</button></div>
  <label class="row small bold">Hora de fin <select class="input num" style="width:116px;min-height:48px" data-change="endTime" data-scope="${scope}" ${start == null ? 'disabled' : ''}>${start == null ? '<option>—</option>' : Array.from({ length: (CONFIG.booking.maxDurationMin - CONFIG.booking.minDurationMin) / CONFIG.booking.stepMin + 1 }, (_, i) => start + CONFIG.booking.minDurationMin + i * CONFIG.booking.stepMin).filter((t) => t <= 23 * 60).map((t) => `<option value="${fmtTime(t)}" ${t === start + dur ? 'selected' : ''}>${fmtTime(t)}</option>`).join('')}</select></label></div><p class="hint small muted" style="margin-top:6px">Desde 1 hora, en tramos de ${CONFIG.booking.stepMin} minutos. Si cambias la hora de fin, ajustamos la duración.</p></div>`;
}
function flexControl(d) {
  return `<div class="section"><h2 class="h3">¿Puedes mover la hora?</h2><p class="muted small">La duración no cambia: solo la hora de llegada. Te mostraremos aparte a quien lo necesite.</p><div class="seg" role="group" aria-label="Margen de hora" style="margin-top:10px"><button data-act="setFlex" data-v="0" aria-pressed="${!d.flexMin}">Hora exacta</button>${CONFIG.booking.flexOptions.map((m) => `<button data-act="setFlex" data-v="${m}" aria-pressed="${d.flexMin === m}">± ${m} min</button>`).join('')}</div></div>`;
}
function onceEditor(d) {
  return `<div class="pad section">${calendarMonth(d, d.once.date)}
  <div class="section"><h2 class="h3">Hora de inicio</h2><div style="margin-top:8px">${timeGrid(d.once.start, d.once.date, d.once.dur)}</div></div>
  ${durationControl(d.once.dur, d.once.start, 'once')}
  ${flexControl(d)}</div>`;
}
function weeklyEditor(d) {
  const w = d.weekly;
  const s = specOf(d);
  const all = allDatesOfSpec(s);
  const kept = expandSpec(s);
  const perDay = w.custom ? `<div class="card flat" style="margin-top:12px">${w.days.map((wd) => { const pd = w.perDay[wd] || { start: w.start, dur: w.dur }; return `<div class="row between wrap" style="padding:8px 0;border-bottom:1px solid var(--linea)"><b style="min-width:84px">${cap(dayNameByIdx(wd))}</b><label class="small">De <select class="input" style="width:96px;min-height:44px;padding:6px" data-change="perDay" data-wd="${wd}" data-k="start">${timeOptions(pd.start)}</select></label><label class="small">a <select class="input" style="width:96px;min-height:44px;padding:6px" data-change="perDay" data-wd="${wd}" data-k="end">${timeOptions(pd.start + pd.dur, pd.start + 60)}</select></label></div>`; }).join('')}</div>` : '';
  return `<div class="pad section">
    <div class="row between"><h2 class="h3">Primer día</h2><span class="small muted">${cap(fmtDateLong(w.startDate))}</span></div>
    <div style="margin-top:8px">${calendarMonth(d, w.startDate, { weeks: 5, onAct: 'pickStartDate' })}</div>
    <div class="section"><h2 class="h3" id="wdl">Días</h2><div class="days" role="group" aria-labelledby="wdl" style="margin-top:8px">${DAY_INITIALS.map((l, i) => `<button class="day-btn" data-act="toggleDay" data-d="${i + 1}" aria-pressed="${w.days.includes(i + 1)}" aria-label="${cap(dayNameByIdx(i + 1))}">${l}</button>`).join('')}</div><button class="chip line" data-act="weekdays" style="margin-top:8px">De lunes a viernes</button></div>
    <div class="section"><h2 class="h3">Horario común</h2><label class="field"><span class="lbl">Hora de inicio</span><select class="input" data-change="weeklyStart">${timeOptions(w.start)}</select></label>
      ${durationControl(w.dur, w.start, 'weekly')}
      <label class="check"><input type="checkbox" data-change="customDays" ${w.custom ? 'checked' : ''}/> <span><b>Personalizar por día</b><br><span class="small muted">Por ejemplo: lunes de 9:00 a 11:00 y viernes de 12:00 a 15:00.</span></span></label>${perDay}</div>
    <div class="section"><h2 class="h3">¿Hasta cuándo?</h2>
      <div class="field"><span class="lbl" id="wkl">Número de semanas</span><div class="stepper" role="group" aria-labelledby="wkl"><button data-act="weeksStep" data-d="-1" aria-label="Una semana menos" ${w.continuous ? 'disabled' : ''}>−</button><span class="v">${w.continuous ? CONFIG.booking.renewBlockWeeks : w.weeks} sem.</span><button data-act="weeksStep" data-d="1" aria-label="Una semana más" ${w.continuous ? 'disabled' : ''}>+</button></div><p class="hint small muted">Termina el ${fmtDateLong(addDays(w.startDate, (w.continuous ? CONFIG.booking.renewBlockWeeks : w.weeks) * 7 - 1))}.</p></div>
      <label class="check"><input type="checkbox" data-change="continuous" ${w.continuous ? 'checked' : ''}/> <span><b>Sin fecha final</b><br><span class="small muted">Reservamos bloques de ${CONFIG.booking.renewBlockWeeks} semanas. Antes de que acabe cada bloque te pediremos confirmar el siguiente.</span></span></label></div>
    ${flexControl(d)}
    <details class="disc section"><summary>Ver las ${kept.length} fechas${all.length !== kept.length ? ` (has quitado ${all.length - kept.length})` : ''} <span class="chev">${icon('chevDown')}</span></summary><div class="in"><ul style="list-style:none;padding:0;margin:0">${all.map((x) => { const removed = w.removed.includes(x.date); return `<li class="row between" style="padding:6px 0;border-bottom:1px solid var(--linea)"><span class="${removed ? 'muted' : ''}" style="${removed ? 'text-decoration:line-through' : ''}">${fmtSlot(x)}${isHoliday(x.date) ? ' <span class="chip warn">Festivo</span>' : ''}</span><button class="btn ghost sm" data-act="toggleRemoved" data-date="${x.date}">${removed ? 'Recuperar' : 'Quitar'}</button></li>`; }).join('')}</ul></div></details>
  </div>`;
}
function timeOptions(sel, min = 7 * 60) {
  let o = '';
  for (let t = min; t <= 22 * 60; t += CONFIG.booking.stepMin) o += `<option value="${t}" ${t === sel ? 'selected' : ''}>${fmtTime(t)}</option>`;
  return o;
}
function updWhen(d) {
  const s = specOf(d);
  const el = document.getElementById('whenSum');
  const txt = s.type === 'once' ? fmtSlot(s) : s.type === 'weekly' ? `${expandSpec(s).length} visitas · ${durLabel(s.dur)} cada una` : 'Elige día y hora';
  if (el) el.textContent = txt;
}
act('pickDate', (el) => { const d = draft(); d.once.date = el.dataset.date; d.once.dayMode = 'fecha'; const now = localParts(nowMs()); if (d.once.date === now.date && d.once.start != null && d.once.start <= now.min) d.once.start = null; saveDraft(d); clearSearchCache(); rerender(); });
act('pickStartDate', (el) => { const d = draft(); d.weekly.startDate = el.dataset.date; d.weekly.removed = []; saveDraft(d); rerender(); });
act('pickStart', (el) => { const d = draft(); d.once.start = Number(el.dataset.t); d.once.timeMode = 'hora'; saveDraft(d); clearSearchCache(); rerender(); updWhen(d); announce(fmtSlot(specOf(d))); });
act('durStep', (el) => {
  const d = draft();
  const o = el.dataset.scope === 'once' ? d.once : d.weekly;
  o.dur = Math.max(CONFIG.booking.minDurationMin, Math.min(CONFIG.booking.maxDurationMin, o.dur + Number(el.dataset.d)));
  saveDraft(d); clearSearchCache(); rerender(); const s = specOf(d); if (s.type !== 'none') announce(`Duración ${durLabel(o.dur)}`);
});
act('endTime', (el) => {
  const d = draft();
  const o = el.dataset.scope === 'once' ? d.once : d.weekly;
  const end = parseTime(el.value);
  if (end == null || o.start == null) return;
  let dur = Math.round((end - o.start) / CONFIG.booking.stepMin) * CONFIG.booking.stepMin;
  if (dur < CONFIG.booking.minDurationMin) { toast('La visita dura al menos una hora'); dur = CONFIG.booking.minDurationMin; }
  o.dur = dur; saveDraft(d); clearSearchCache(); rerender();
});
act('weeklyStart', (el) => { const d = draft(); d.weekly.start = Number(el.value); d.weekly.timeMode = d.weekly.custom ? 'porDia' : 'misma'; saveDraft(d); clearSearchCache(); rerender(); });
act('customDays', (el) => { const d = draft(); d.weekly.custom = el.checked; d.weekly.timeMode = el.checked ? 'porDia' : 'misma'; saveDraft(d); rerender(); });
act('perDay', (el) => {
  const d = draft(); const wd = el.dataset.wd; const pd = d.weekly.perDay[wd] || { start: d.weekly.start, dur: d.weekly.dur };
  if (el.dataset.k === 'start') { const end = pd.start + pd.dur; pd.start = Number(el.value); pd.dur = Math.max(60, end - pd.start); }
  else pd.dur = Math.max(60, Number(el.value) - pd.start);
  d.weekly.perDay[wd] = pd; saveDraft(d); clearSearchCache(); rerender();
});
act('weeksStep', (el) => { const d = draft(); d.weekly.weeks = Math.max(1, Math.min(CONFIG.booking.maxWeeks, d.weekly.weeks + Number(el.dataset.d))); saveDraft(d); rerender(); });
act('continuous', (el) => { const d = draft(); d.weekly.continuous = el.checked; saveDraft(d); rerender(); });
act('toggleRemoved', (el) => { const d = draft(); const dt = el.dataset.date; d.weekly.removed = d.weekly.removed.includes(dt) ? d.weekly.removed.filter((x) => x !== dt) : [...d.weekly.removed, dt]; saveDraft(d); clearSearchCache(); rerender(); });
act('setFlex', (el) => { const d = draft(); d.flexMin = Number(el.dataset.v); saveDraft(d); clearSearchCache(); rerender(); });

// ───────── 06 · Resultados ─────────
// «Limpieza, colada y plancha»: primero lo que has pedido; nunca se da por hecho lo que no ofrece.
function offersText(c, d) {
  const want = (d?.tasks || []).filter((t) => c.offers.includes(t));
  const rest = c.offers.filter((t) => !want.includes(t) && taskById(t)?.search !== false);
  return tasksText([...want, ...rest]);
}
// Precio de una serie tal y como lo calcula el servidor (única fuente): la primera visita con una persona
// nueva lleva la comisión de primera visita y las siguientes, la de repetición. La interfaz no recalcula.
export function seriesPrice(pr, { short = false } = {}) {
  const next = pr.nextCents !== pr.firstCents ? ` · <span class="num">${money(pr.nextCents)}</span> las siguientes` : ' cada visita';
  return `<b class="num">${money(pr.firstCents)}</b> ${pr.nextCents !== pr.firstCents ? 'la primera' : 'cada visita'}${pr.nextCents !== pr.firstCents ? next : ''}${short ? '' : `<br><span class="num">${pr.count} visitas · ${money(pr.totalCents)}</span>`}`;
}
export function proCard(c, d, { compact = false } = {}) {
  const fav = S.favs.has(c.id);
  const cov = c.coverage;
  const n = cov?.total;
  const href = `/p/${c.id}${c.altQuery || (c.spec && d && isFlexible(specOf(d)) ? `?spec=${encodeURIComponent(JSON.stringify(c.spec))}` : '')}`;
  let fit = '';
  if (cov) {
    const one = n === 1 && c.per?.[0];
    if (cov.ok === cov.total) fit = `<span class="badge-ok">${icon('check', 'sm')} ${one ? `Puede ${d && specOf(d).dates ? `el ${fmtDayNum(one.date).toLowerCase()} ` : ''}de ${fmtTime(one.start)} a ${fmtTime(one.start + one.dur)}` : `Disponible para tus ${n} fechas${c.spec?.anyOf === undefined && c.spec?.days && d?.weekly?.anyOf ? ` (${daysLabel(c.spec.days).toLowerCase()})` : ''}`}</span>`;
    else if (cov.ok + cov.flex === cov.total) fit = `<span class="badge-warn">${icon('clock', 'sm')} ${n} de ${n} si mueves la hora (${cov.flex} ${cov.flex === 1 ? 'fecha' : 'fechas'})</span>`;
    else fit = `<span class="badge-warn">${icon('alert', 'sm')} Puede ${cov.ok} de ${n} ${n === 1 ? 'fecha' : 'fechas'}</span>`;
  } else if (c.next) {
    fit = `<span>Próxima franja libre: ${fmtDayNum(c.next.date)} desde las ${fmtTime(c.next.start)}</span>`;
  } else fit = '<span class="muted">Sin huecos en las próximas tres semanas.</span>';
  const rate = `<span class="nowrap">${money(c.rateCents)}/h</span>`;
  // Tarjetas que no vienen de una búsqueda (guardados, vista previa del perfil) no traen plan de precios.
  if (!c.price) c = { ...c, price: { firstCents: c.perVisitCents ?? 0, nextCents: c.perVisitCents ?? 0, count: n, totalCents: c.totalCents ?? null } };
  const price = d?.durMode === 'chat' ? `<b class="num">${money(c.rateCents)}</b> la hora · Las horas las acordáis por chat` : cov
    ? (n > 1 ? seriesPrice(c.price) : `<b class="num">${money(c.price.firstCents)}</b> por visita · ${rate}`)
    : `<b class="num">${money(c.price.firstCents)}</b> por ${durShort(c.perVisitDur)} · ${rate}`;
  const where = (c.zone?.label || '').replace(/^Trabaja en /, '');
  const exp = c.experienceYears ? `${c.experienceYears} ${c.experienceYears === 1 ? 'año' : 'años'} de experiencia` : '';
  const rating = c.stats?.avg ? `<span class="stars num" aria-label="${(Math.round(c.stats.avg * 10) / 10).toFixed(1).replace('.', ',')} de 5 estrellas, ${c.stats.reviewCount} ${c.stats.reviewCount === 1 ? 'reseña' : 'reseñas'}">★ ${(Math.round(c.stats.avg * 10) / 10).toFixed(1).replace('.', ',')} (${c.stats.reviewCount})</span>` : '<span class="chip new xs">Nuevo en Chachat</span>';
  return `<article class="pro-card ${compact ? 'compact' : ''}" aria-labelledby="pc-${c.id}">
    <div class="media"><a href="${href}" tabindex="-1" aria-hidden="true">${portrait(c, 0)}</a>
      <button class="icon-btn fav" data-act="toggleFav" data-id="${c.id}" data-name="${esc(c.firstName)}" aria-pressed="${fav}" aria-label="${fav ? 'Quitar de guardados' : 'Guardar'} a ${esc(c.displayName)}">${icon(fav ? 'heartFill' : 'heart')}</button>
      ${c.photos ? `<a class="vid" href="/p/${c.id}/fotos">${icon('image', 'sm')} ${c.photos + (c.photo ? 1 : 0)}&nbsp;fotos</a>` : ''}</div>
    <div class="line1"><h3 id="pc-${c.id}" class="name"><a href="${href}">${esc(c.displayName)}</a></h3>${rating}</div>
    <p class="meta">${esc([where, exp].filter(Boolean).join(' · '))}</p>
    ${c.offers?.length ? `<p class="tasks small">${esc(offersText(c, d))}</p>` : ''}
    <div class="fit">${fit}</div>
    <p class="price">${price}</p>
    ${!compact && c.id !== 'ejemplo' ? `<a class="btn secondary sm block write" href="/mensajes/nuevo?p=${c.id}">${icon('chat', 'sm')} Escribir a ${esc(c.firstName)}</a>` : ''}
    ${!compact && c.why?.length ? `<details class="why"><summary>Por qué aparece aquí</summary><ul class="small" style="margin:4px 0;padding-left:20px">${c.why.map((w) => `<li>${esc(w)}</li>`).join('')}</ul></details>` : ''}
  </article>`;
}
act('toggleFav', (el) => {
  const id = el.dataset.id;
  const was = S.favs.has(id);
  const apply = async (on) => {
    if (on) S.favs.add(id); else S.favs.delete(id);
    saveFavs();
    document.querySelectorAll(`[data-act="toggleFav"][data-id="${id}"]`).forEach((b) => { b.setAttribute('aria-pressed', on); b.innerHTML = icon(on ? 'heartFill' : 'heart'); b.setAttribute('aria-label', `${on ? 'Quitar de guardados' : 'Guardar'} a ${b.dataset.name}`); });
    if (S.me) try { if (on) await api('/favorites', { method: 'POST', body: { id } }); else await api(`/favorites/${id}`, { method: 'DELETE' }); } catch {}
  };
  apply(!was);
  toast(was ? `${el.dataset.name} ya no está en Guardados` : `${el.dataset.name} guardada${S.me ? '' : ' en este dispositivo. Entra para sincronizar.'}`, { undo: () => apply(was) });
});

function altQueryFor(c) {
  const fixes = c.per.filter((x) => !x.ok && x.alt);
  if (!fixes.length) return '';
  const ov = Object.fromEntries(fixes.map((x) => [x.date, { start: x.alt.start, dur: x.alt.dur }]));
  return `?alt=${encodeURIComponent(JSON.stringify(ov))}`;
}
route('/resultados', async () => {
  const d = draft();
  if (!d.zoneId) { navigate('/buscar/zona?flujo=1', { replace: true }); return { body: '' }; }
  if (!S.online) return { title: 'Resultados', body: `<div class="pad section"><div class="note warn">${icon('alert')}<div><b>Parece que has perdido la conexión.</b> Hemos conservado tu búsqueda. No mostramos horarios sin comprobarlos: la repetiremos al reconectar.</div></div></div>`, backTo: '/buscar' };
  let r;
  try { r = await runSearch(d); } catch (e) {
    if (e instanceof ApiError && e.status && e.status < 500) throw e;
    return { title: 'Resultados', backTo: '/buscar', body: `<div class="pad section"><div class="card empty"><p class="big">No hemos podido comprobar los horarios.</p><p class="muted">Tu búsqueda sigue aquí.</p><button class="btn primary" style="margin-top:12px" data-act="retrySearch">Volver a buscar</button></div></div>` };
  }
  const s = specOf(d);
  const nf = Object.values(d.filters).filter((v) => v && !(Array.isArray(v) && !v.length)).length;
  const [l1, l2] = capsuleLines(d);
  const header = `${''}<div class="search-top"><div class="qbox"><button class="icon-btn back" data-act="back" data-fallback="/buscar" aria-label="Volver">${icon('back')}</button><button class="edit" data-act="editSearch" aria-label="Editar búsqueda: ${esc(capsuleText(d))}"><b>${esc(l1)}</b><span>${esc(l2)}</span></button></div><a class="round-btn" href="/resultados/filtros" aria-label="Filtros${nf ? ` (${nf} activos)` : ''}">${icon('filter')}${nf ? `<span class="dot">${nf}</span>` : ''}</a></div>`;
  const zn = zoneById(d.zoneId)?.name || '';
  const title = s.type === 'none' ? (!r.total ? '' : `${personas(r.total)} ${r.total === 1 ? 'trabaja' : 'trabajan'} en ${zn}`) : r.total ? `${personas(r.total)} ${r.total === 1 ? 'tiene' : 'tienen'} libre tu horario` : '';
  const sub = s.type === 'none' ? 'Sin fecha no hemos comprobado su disponibilidad. Mira su próxima franja libre o escríbeles para acordar el día.' : s.type === 'once' ? (s.dates || s.window ? 'Te enseñamos el hueco de cada persona dentro de lo que has elegido.' : `Para el ${fmtDateLong(s.date)}, de ${fmtTime(s.start)} a ${fmtTime(s.start + s.dur)}.`) : resumenSemanal(s).slice(0, 2).join(' ');
  const head = `<div class="res-head">${title ? `<h1 class="res-t" aria-live="polite">${esc(title)}</h1><p class="res-s">${esc(sub)}</p>` : ''}<div class="count-row"><p class="small muted">${title || s.type === 'none' ? '' : esc(sub)}</p><button class="link-btn" data-act="openSort">Ordenar</button></div></div>`;
  let list = r.exact.map((c) => proCard(c, d)).join('');
  if (r.empty) list = emptyState(r, d);
  let others = '';
  if (!r.exact.length && !r.flex.length) {
    try {
      const shown = new Set(r.partial.map((c) => c.id));
      const ppl = (await api(`/featured?limit=6&zone=${d.zoneId}`)).profiles.filter((p) => !shown.has(p.id));
      if (ppl.length) others = `<section class="section" aria-labelledby="oth-h"><h2 id="oth-h" class="h3">Trabajan cerca: pregúntales qué día pueden</h2><p class="small muted" style="margin:4px 0 12px">Escríbeles y os ponéis de acuerdo en el día y la hora.</p><div class="people">${ppl.map(personCard).join('')}</div></section>`;
    } catch {}
  }
  const flex = r.flex.length ? `<section class="section"><h2 class="h3">Si puedes mover la hora (± ${d.flexMin} min)</h2><p class="small muted" style="margin:4px 0 12px">Llegan un poco antes o después, con la misma duración.</p>${r.flex.map((c) => proCard({ ...c, altQuery: altQueryFor(c) }, d)).join('')}</section>` : '';
  const partial = r.partial.length ? `<section class="section" aria-labelledby="alt-h"><a class="sect-link" id="alt-h" href="/resultados/alternativas">Si puedes cambiar la hora ${icon('chev', 'sm')}</a>
    ${r.partial.slice(0, 3).map((c) => { const fx = c.per.find((x) => !x.ok && x.alt); const okN = c.per.filter((x) => x.ok).length; return `<div class="alt-row">${avatar(c, 56)}<div class="grow"><p class="bold"><a href="/p/${c.id}" style="text-decoration:none">${esc(c.displayName)}</a> · <span class="num">${money(c.rateCents)}/h</span></p><p class="small muted">${fx && c.per.length === 1 ? `Puede venir de ${fmtTime(fx.alt.start)} a ${fmtTime(fx.alt.start + fx.alt.dur)}` : okN ? `Puede ${okN} de ${c.per.length} fechas` : 'Puede venir si cambias la hora'}</p>${fx ? `<a class="small" href="/p/${c.id}${altQueryFor(c)}">Ver con este cambio</a>` : ''}</div></div>`; }).join('')}
    <p class="xs muted" style="margin-top:4px">No cambiamos tu búsqueda sin tu permiso: estos cambios solo se aplican si los eliges.</p></section>` : '';
  // Coincidencias parciales por tareas: siempre aparte y diciendo qué no ofrecen. La búsqueda no pierde tareas.
  let byTasks = '';
  if (r.byTasks?.length) {
    const groups = {};
    for (const c of r.byTasks) (groups[c.missing.join(',')] = groups[c.missing.join(',')] || { missing: c.missing, offered: c.offered, list: [] }).list.push(c);
    byTasks = Object.values(groups).map((g) => `<section class="section" aria-labelledby="bt-${esc(g.missing.join('-'))}"><h2 class="h3" id="bt-${esc(g.missing.join('-'))}">${esc(`Hay ${personas(g.list.length)} ${g.list.length === 1 ? 'disponible' : 'disponibles'} para ${tasksPhrase(g.offered)} que no ${g.list.length === 1 ? 'ofrece' : 'ofrecen'} ${tasksPhrase(g.missing)}`)}</h2>
      <p class="small muted" style="margin:4px 0 12px">No las contamos como resultado completo: tu búsqueda sigue incluyendo ${esc(tasksPhrase(g.missing))}.</p>
      ${g.list.map((c) => `<div class="alt-row">${avatar(c, 56)}<div class="grow"><p class="bold"><a href="/p/${c.id}" style="text-decoration:none">${esc(c.displayName)}</a> · <span class="num">${money(c.rateCents)}/h</span></p><p class="small muted">Ofrece ${esc(tasksPhrase(c.offered))} · no ofrece ${esc(tasksPhrase(c.missing))}</p></div></div>`).join('')}</section>`).join('');
  }
  const budget = r.budget ? `<div class="note" style="margin-top:16px">${icon('info')}<div><p>${esc(`Hay ${personas(r.budget.count)} más si amplías tu presupuesto hasta ${money(r.budget.upToCents)}/hora.`)}</p><button class="link-btn" data-act="widenBudget" data-v="${r.budget.upToCents}">Ampliar presupuesto</button></div></div>` : '';
  const mapBtn = r.total || r.partial.length ? `<a class="float-map" href="/resultados/mapa">${icon('map', 'sm')} Mapa</a>` : '';
  const note = r.exact.concat(r.flex, r.partial).some((c) => c.example) ? '<p class="pad xs muted" style="margin-top:16px">Perfiles de ejemplo: las personas, opiniones y valoraciones son inventadas para mostrar cómo funciona Chachat.</p>' : '';
  return { title: 'Resultados', header, mainClass: 'has-float results', body: head + `<div class="pad">${list}${budget}${flex}${partial}${byTasks}${others}</div>` + note, after: mapBtn, backTo: '/buscar' };
});
// Alternativas parciales completas: quién puede si cambias algo, con «Ver con este cambio»
route('/resultados/alternativas', async () => {
  const d = draft();
  if (!d.zoneId) { navigate('/buscar/zona?flujo=1', { replace: true }); return { body: '' }; }
  const r = await runSearch(d);
  const body = `<div class="pad"><p class="small muted" style="margin-top:12px">Para <b>${esc(capsuleText(d))}</b>. No cambiamos tu búsqueda sin tu permiso: estos cambios solo se aplican si los eliges.</p>
    ${r.partial.length ? r.partial.map((c) => `<div class="alt-row" style="border-bottom:1px solid var(--linea);align-items:flex-start;padding:16px 0">${avatar(c, 56)}<div class="grow"><p class="bold">${esc(c.displayName)} · <span class="num">${money(c.rateCents)}/h</span></p><p class="small" style="margin-top:4px">${esc(c.sentence)}</p><div class="row wrap" style="margin-top:8px"><a class="btn secondary sm" href="/p/${c.id}">Ver perfil</a>${c.per.some((x) => !x.ok && x.alt) ? `<a class="btn soft sm" href="/p/${c.id}${altQueryFor(c)}">Ver con este cambio</a>` : ''}</div></div></div>`).join('') : '<p class="empty">Nadie más cerca con un cambio pequeño.</p>'}</div>`;
  return { title: 'Si puedes cambiar algo', body, backTo: '/resultados' };
});
function emptyState(r, d) {
  const e = r.empty;
  const fl = FILTER_LBL;
  return `<div class="card empty"><p class="big">${esc(e.title)}</p>
    ${e.causes.map((c) => `<p class="small">El filtro «${fl[c.filter] || c.filter}» deja fuera a ${c.count} ${c.count === 1 ? 'persona' : 'personas'}. <button class="link-btn" data-act="dropFilter" data-f="${c.filter}">Quitar filtro</button></p>`).join('')}
    <div class="stack" style="margin-top:12px">${e.actions.map((a, i) => `<button class="btn secondary block" data-act="applyAlt" data-i="${i}">${esc(a.label)} (${a.count})</button>`).join('')}</div>
    ${!e.causes.length && !e.actions.length ? `<p class="small muted">Prueba con otro barrio, amplía el radio o cambia el horario.</p><a class="btn secondary" style="margin-top:12px" href="/buscar/zona?next=/resultados">Cambiar zona o radio</a>` : ''}
    <script type="application/json" id="altData">${esc(JSON.stringify(e.actions.map((a) => a.spec)))}</script></div>`;
}
act('widenBudget', (el) => { const d = draft(); d.filters = { ...d.filters, maxRate: Number(el.dataset.v) }; saveDraft(d); clearSearchCache(); announce('Presupuesto ampliado'); rerender(); });
act('dropFilter', (el) => { const d = draft(); delete d.filters[el.dataset.f]; saveDraft(d); clearSearchCache(); rerender(); });
act('applyAlt', (el) => {
  const specs = JSON.parse(document.getElementById('altData').textContent);
  const s = specs[Number(el.dataset.i)];
  const d = draft();
  if (s.type === 'weekly') {
    d.weekly.days = s.days; d.weekly.start = s.start;
    if (s.window) { d.weekly.timeMode = 'flex'; d.weekly.window = s.window; }
  } else {
    if (s.window) { d.once.timeMode = 'flex'; d.once.window = s.window; } else { d.once.start = s.start; d.once.timeMode = 'hora'; }
    if (!s.dates && s.date) { d.once.date = s.date; d.once.dayMode = 'fecha'; }
  }
  saveDraft(d); clearSearchCache(); rerender();
});
act('editSearch', () => navigate('/buscar'));
act('retrySearch', () => { clearSearchCache(); rerender(); });
act('openSort', () => {
  const d = draft();
  const opts = [['recommended', 'Recomendado', 'Primero quien cubre más fechas, coincide con tu horario y tareas, y trabaja más cerca. Damos visibilidad a perfiles nuevos que cumplen. Nunca usamos género, edad, origen ni aspecto.'], ['price', 'Precio total', 'De menor a mayor importe de todas tus visitas.'], ['distance', 'Cercanía', 'Distancia aproximada a su zona de trabajo.'], ['rating', 'Valoraciones', 'Media de opiniones de visitas verificadas.']];
  const p = panel(`<h2>Ordenar</h2><div role="radiogroup" aria-label="Orden">${opts.map(([v, t, ex]) => `<button class="option" role="radio" aria-checked="${d.sort === v}" data-sort="${v}"><span><b>${t}</b><br><span class="small muted">${ex}</span></span></button>`).join('')}</div>`, { label: 'Ordenar resultados' });
  p.el.querySelectorAll('[data-sort]').forEach((b) => (b.onclick = () => { const dd = draft(); dd.sort = b.dataset.sort; saveDraft(dd); clearSearchCache(); p.close(); rerender(); }));
});

// ───────── 07 · Mapa ─────────
const MAP_BOUNDS = { minLat: 40.375, maxLat: 40.485, minLng: -3.885, maxLng: -3.655 };
const MAP_W = Math.round((MAP_BOUNDS.maxLng - MAP_BOUNDS.minLng) * 12500), MAP_H = Math.round((MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat) * 12222);
function project(z, w = MAP_W, h = MAP_H) {
  return { x: ((z.lng - MAP_BOUNDS.minLng) / (MAP_BOUNDS.maxLng - MAP_BOUNDS.minLng)) * w, y: ((MAP_BOUNDS.maxLat - z.lat) / (MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat)) * h };
}
const mapState = { vb: null, sel: null, moved: false };
route('/resultados/mapa', async ({ query }) => {
  const d = draft();
  if (!d.zoneId) { navigate('/buscar/zona?flujo=1', { replace: true }); return { body: '' }; }
  const r = await runSearch(d);
  const people = [...r.exact, ...r.flex, ...r.partial];
  const groups = {};
  for (const c of people) {
    const area = c.areas.map((a) => zoneById(a.id)).filter(Boolean).sort((a, b) => distanceKm(zoneById(d.zoneId), a) - distanceKm(zoneById(d.zoneId), b))[0];
    (groups[area.id] = groups[area.id] || { zone: area, list: [] }).list.push(c);
  }
  const center = project(zoneById(d.zoneId));
  if (!mapState.vb || mapState.zone !== d.zoneId) { mapState.vb = [center.x - 260, center.y - 330, 520, 660]; mapState.zone = d.zoneId; mapState.sel = people[0]?.id || null; mapState.moved = false; }
  if (query.sel) mapState.sel = query.sel;
  const sel = people.find((p) => p.id === mapState.sel) || people[0];
  const streets = [];
  for (let i = 0; i < Math.ceil(MAP_H / 44); i++) { const y = i * 44 + ((i * 37) % 20); streets.push(`<path d="M-50 ${y} C ${MAP_W * 0.3} ${y + ((i * 53) % 60) - 30}, ${MAP_W * 0.7} ${y - ((i * 29) % 50) + 25}, ${MAP_W + 50} ${y + 10}"/>`); }
  for (let i = 0; i < Math.ceil(MAP_W / 44); i++) { const x = i * 44 + ((i * 41) % 18); streets.push(`<path d="M${x} -50 C ${x + ((i * 31) % 50) - 25} ${MAP_H * 0.36}, ${x - ((i * 17) % 40) + 20} ${MAP_H * 0.72}, ${x + 6} ${MAP_H + 50}"/>`); }
  const parks = `<ellipse cx="${project({ lat: 40.4153, lng: -3.6845 }).x}" cy="${project({ lat: 40.4153, lng: -3.6845 }).y}" rx="70" ry="90" fill="#E6E6E8"/><ellipse cx="${project({ lat: 40.4245, lng: -3.7240 }).x}" cy="${project({ lat: 40.4245, lng: -3.7240 }).y}" rx="40" ry="70" fill="#E6E6E8"/>`;
  const labels = ZONES.filter((z) => !z.parent).map((z) => { const p = project(z); return `<text x="${p.x}" y="${p.y + 44}" text-anchor="middle" font-size="18" fill="#656569" font-weight="700">${esc(z.name)}</text>`; }).join('');
  const pins = Object.values(groups).map((g) => {
    const p = project(g.zone);
    const many = g.list.length > 1;
    const isSel = g.list.some((c) => c.id === sel?.id);
    const minRate = Math.min(...g.list.map((c) => c.rateCents));
    const label = many ? `${g.list.length} · desde ${money(minRate)}/h` : `${money(g.list[0].rateCents)}/h`;
    const w = label.length * 10.5 + 24;
    return `<g class="map-pin ${isSel ? 'sel' : ''}" role="button" tabindex="0" data-act="${many ? 'pinGroup' : 'pinSel'}" data-id="${g.list[0].id}" data-zone="${g.zone.id}" aria-label="${many ? `${g.list.length} profesionales en ${esc(g.zone.name)}, desde ${money(minRate)} por hora` : `${esc(g.list[0].displayName)}, ${money(g.list[0].rateCents)} por hora, ${esc(g.zone.name)}`}"><rect x="${p.x - w / 2}" y="${p.y - 22}" width="${w}" height="40" rx="20"/><text x="${p.x}" y="${p.y + 5}" text-anchor="middle" font-size="18">${esc(label)}</text></g>`;
  }).join('');
  const radiusPx = (d.radiusKm / ((MAP_BOUNDS.maxLat - MAP_BOUNDS.minLat) * 111)) * MAP_H;
  const idx = people.findIndex((p) => p.id === sel?.id);
  const cardHtml = sel ? `<div class="map-card"><div class="pro-card" style="padding:12px"><div class="row">${portrait(sel, 64)}<div class="grow"><b>${esc(sel.displayName)}</b> <span class="num">· ${money(sel.rateCents)}/h</span><p class="small">${stars(sel.stats.avg, sel.stats.reviewCount)}</p><p class="small">${sel.coverage ? (sel.coverage.ok === sel.coverage.total ? `<span class="badge-ok">Puede ${sel.coverage.total === 1 ? 'en tu fecha' : `las ${sel.coverage.total} fechas`}</span>` : `<span class="badge-warn">Puede ${sel.coverage.ok} de ${sel.coverage.total}</span>`) : 'Falta comprobar disponibilidad'}</p></div></div>
    ${people.length > 1 ? `<div class="row" style="margin-top:8px"><button class="icon-btn" data-act="mapStep" data-d="-1" aria-label="Anterior" ${idx <= 0 ? 'disabled' : ''}>${icon('back')}</button><a class="btn primary sm grow" href="/p/${sel.id}">Ver perfil</a><button class="icon-btn" data-act="mapStep" data-d="1" aria-label="Siguiente" ${idx >= people.length - 1 ? 'disabled' : ''} style="transform:scaleX(-1)">${icon('back')}</button></div><p class="xs muted center">${idx + 1} de ${people.length} · desliza la tarjeta o usa las flechas</p>` : `<a class="btn primary sm block" style="margin-top:8px" href="/p/${sel.id}">Ver perfil</a><p class="xs muted center">Es la única persona que encaja en esta zona</p>`}</div></div>` : `<div class="map-card"><div class="card">Nadie en esta zona con tus filtros. <a href="/resultados">Volver a la lista</a></div></div>`;
  const body = `<div class="map-wrap" id="mapWrap">
    <svg class="map-svg" id="mapSvg" viewBox="${mapState.vb.join(' ')}" role="application" aria-label="Mapa de ${esc(zoneById(d.zoneId).name)}. Usa las flechas del teclado para moverte o la vista de lista.">
      <rect x="-200" y="-200" width="1400" height="1500" fill="#F6F6F6"/>${parks}<g stroke="#fff" stroke-width="9" fill="none" stroke-linecap="round">${streets.join('')}</g>
      <circle cx="${center.x}" cy="${center.y}" r="${radiusPx}" fill="none" stroke="#DA1163" stroke-width="2" stroke-dasharray="8 6"/>${labels}${pins}
    </svg>
    <div class="map-top"><button class="capsule" data-act="editSearch" style="max-width:100%">${icon('search')}<span class="t">${esc(capsuleText(d))}</span><span class="e">Editar</span></button>
      <div class="row"><div class="seg" role="group" aria-label="Vista"><a href="/resultados">${icon('list', 'sm')}&nbsp;Lista</a><a href="/resultados/mapa" aria-current="page">${icon('map', 'sm')}&nbsp;Mapa</a></div>${mapState.moved ? '<button class="btn primary sm" data-act="searchHere">Buscar en esta zona</button>' : ''}</div></div>
    <div class="map-ctrl"><button data-act="mapZoom" data-z="0.8" aria-label="Acercar">+</button><button data-act="mapZoom" data-z="1.25" aria-label="Alejar">−</button></div>
    ${cardHtml}
  </div><p class="sr-only">Las marcas representan zonas públicas de trabajo, nunca domicilios ni ubicaciones en tiempo real.</p>`;
  return { title: 'Mapa', body, mainClass: '', mount: mountMap, noFocus: true };
});
function mountMap(app) {
  const svg = app.querySelector('#mapSvg');
  if (!svg) return;
  let drag = null;
  svg.addEventListener('pointerdown', (e) => { if (e.target.closest('.map-pin')) return; drag = { x: e.clientX, y: e.clientY, vb: [...mapState.vb] }; svg.setPointerCapture(e.pointerId); });
  svg.addEventListener('pointermove', (e) => {
    if (!drag) return;
    const scale = mapState.vb[2] / svg.clientWidth;
    mapState.vb[0] = drag.vb[0] - (e.clientX - drag.x) * scale;
    mapState.vb[1] = drag.vb[1] - (e.clientY - drag.y) * scale;
    svg.setAttribute('viewBox', mapState.vb.join(' '));
  });
  svg.addEventListener('pointerup', (e) => { if (drag && (Math.abs(e.clientX - drag.x) > 8 || Math.abs(e.clientY - drag.y) > 8)) { mapState.moved = true; rerender(); } drag = null; });
  svg.addEventListener('keydown', (e) => {
    const step = mapState.vb[2] * 0.1;
    const k = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] }[e.key];
    if (k) { e.preventDefault(); mapState.vb[0] += k[0]; mapState.vb[1] += k[1]; svg.setAttribute('viewBox', mapState.vb.join(' ')); mapState.moved = true; }
    if (e.key === 'Enter' && e.target.closest('.map-pin')) e.target.closest('.map-pin').dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
  const card = app.querySelector('.map-card .pro-card');
  if (card) {
    let sx = null;
    card.addEventListener('pointerdown', (e) => { sx = e.clientX; });
    card.addEventListener('pointerup', (e) => { if (sx != null && Math.abs(e.clientX - sx) > 50) actions_mapStep(e.clientX < sx ? 1 : -1); sx = null; });
  }
}
function actions_mapStep(dir) {
  const btn = document.querySelector(`[data-act="mapStep"][data-d="${dir}"]`);
  if (btn && !btn.disabled) btn.click();
}
act('pinSel', (el) => { mapState.sel = el.dataset.id; rerender(); });
act('pinGroup', async (el) => {
  const d = draft();
  const r = await runSearch(d);
  const people = [...r.exact, ...r.flex, ...r.partial].filter((c) => c.areas.some((a) => a.id === el.dataset.zone));
  const p = panel(`<h2>${esc(zoneById(el.dataset.zone).name)} · ${people.length} profesionales</h2><p class="small muted">Varias personas trabajan en este barrio. La marca indica la zona, no dónde viven.</p>${people.map((c) => `<button class="list-item" style="width:100%;background:none;border:0;border-bottom:1px solid var(--linea);text-align:left;cursor:pointer" data-pick="${c.id}">${avatar(c, 44)}<span class="grow"><b>${esc(c.displayName)}</b> · ${money(c.rateCents)}/h<br><span class="small muted">${c.coverage ? `Puede ${c.coverage.ok} de ${c.coverage.total}` : 'Sin fecha'}</span></span>${icon('chev')}</button>`).join('')}`, { label: 'Profesionales en esta zona' });
  p.el.querySelectorAll('[data-pick]').forEach((b) => (b.onclick = () => { mapState.sel = b.dataset.pick; p.close(); rerender(); }));
});
act('mapStep', async (el) => {
  const d = draft();
  const r = await runSearch(d);
  const people = [...r.exact, ...r.flex, ...r.partial];
  const i = people.findIndex((p) => p.id === mapState.sel);
  const n = people[Math.max(0, Math.min(people.length - 1, (i < 0 ? 0 : i) + Number(el.dataset.d)))];
  if (n) { mapState.sel = n.id; rerender(); announce(`${n.displayName}, ${money(n.rateCents)} por hora`); }
});
act('mapZoom', (el) => {
  const z = Number(el.dataset.z);
  const [x, y, w, h] = mapState.vb;
  const nw = Math.max(260, Math.min(1400, w * z)), nh = nw * (h / w);
  mapState.vb = [x + (w - nw) / 2, y + (h - nh) / 2, nw, nh];
  document.getElementById('mapSvg')?.setAttribute('viewBox', mapState.vb.join(' '));
});
act('searchHere', () => {
  const [x, y, w, h] = mapState.vb;
  const cx = x + w / 2, cy = y + h / 2;
  const best = ZONES.filter((z) => z.city === 'Madrid').map((z) => ({ z, dd: (project(z).x - cx) ** 2 + (project(z).y - cy) ** 2 })).sort((a, b) => a.dd - b.dd)[0].z;
  const d = draft();
  d.zoneId = best.id; saveDraft(d); clearSearchCache();
  mapState.zone = best.id; mapState.moved = false;
  toast(`Buscando en ${best.name} con las mismas fechas, radio y filtros`);
  rerender();
});

// ───────── 08 · Filtros ─────────
route('/resultados/filtros', async () => {
  const d = draft();
  const f = d.filters;
  const r = await runSearch(d);
  const body = `<form class="pad section" id="filtersForm" data-submit="applyFilters">
    <div class="field"><span class="lbl">Presupuesto máximo por hora</span><div class="row"><input type="range" min="1200" max="2500" step="50" name="maxRate" value="${f.maxRate || 2500}" data-input="filterLive" class="grow" aria-describedby="mr"/><span id="mr" class="bold num" style="min-width:90px;text-align:right">${f.maxRate ? money(f.maxRate) + '/h' : 'Sin límite'}</span></div></div>
    <div class="field"><span class="lbl">Presupuesto máximo por visita</span><select class="input" name="maxVisit" data-change="filterLive"><option value="">Sin límite</option>${[2000, 3000, 4000, 5000, 7500].map((v) => `<option value="${v}" ${Number(f.maxVisit) === v ? 'selected' : ''}>${money(v)}</option>`).join('')}</select></div>
    <div class="field"><span class="lbl">Radio</span><select class="input" name="radiusKm" data-change="filterLive"><option value="">El de tu búsqueda (${d.radiusKm} km)</option>${CONFIG.booking.radiusOptions.map((v) => `<option value="${v}" ${Number(f.radiusKm) === v ? 'selected' : ''}>${v} km</option>`).join('')}</select></div>
    <div class="field"><span class="lbl">Tareas que tienen que ofrecer</span><p class="small">${esc(tasksText(d.tasks, { max: 4 }) || 'Limpieza')} <button type="button" class="link-btn" data-act="hsOpen" data-k="what">Cambiar</button></p><p class="xs muted">Solo verás a quien ofrece todas. Quien ofrece una parte aparece aparte en los resultados.</p></div>
    <div class="field"><span class="lbl">Experiencia</span><select class="input" name="minExp" data-change="filterLive"><option value="">Cualquiera (incluye perfiles nuevos)</option>${[2, 5, 10].map((v) => `<option value="${v}" ${Number(f.minExp) === v ? 'selected' : ''}>${v} años o más (declarados)</option>`).join('')}</select></div>
    <div class="field"><span class="lbl">Duración mínima que aceptas</span><select class="input" name="minDur" data-change="filterLive"><option value="">Cualquiera</option>${[60, 120, 180].map((v) => `<option value="${v}" ${Number(f.minDur) === v ? 'selected' : ''}>Que acepte visitas de ${durLabel(v)}</option>`).join('')}</select></div>
    <label class="check"><input type="checkbox" name="products" value="profesional" ${f.products === 'profesional' ? 'checked' : ''} data-change="filterLive"/> Que traiga los productos</label>
    <label class="check"><input type="checkbox" name="pets" value="1" ${f.pets ? 'checked' : ''} data-change="filterLive"/> Que acepte mascotas</label>
    <fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">Idiomas de comunicación</legend><div class="row wrap">${LANGUAGES.map((l) => `<label class="chip line" style="min-height:40px"><input type="checkbox" name="lang" value="${l}" ${(f.languages || []).includes(l) ? 'checked' : ''} data-change="filterLive"/> ${l}</label>`).join('')}</div></fieldset>
    <div class="field"><span class="lbl">Valoración mínima</span><select class="input" name="minRating" data-change="filterLive"><option value="">Cualquiera (incluye perfiles nuevos)</option><option value="4.5" ${f.minRating == 4.5 ? 'selected' : ''}>4,5 o más</option><option value="4" ${f.minRating == 4 ? 'selected' : ''}>4 o más</option></select></div>
    ${specOf(d).type === 'weekly' ? `<label class="check"><input type="checkbox" name="fullSeries" value="1" ${f.fullSeries ? 'checked' : ''} data-change="filterLive"/> Disponible para toda la serie</label>` : `<label class="check"><input type="checkbox" name="series" value="1" ${f.series ? 'checked' : ''} data-change="filterLive"/> Que acepte venir cada semana</label>`}
    <div id="fConflict" role="status" aria-live="polite">${conflictHtml(r)}</div>
    <p class="small muted section">No se puede filtrar ni ordenar por género, edad, origen o aspecto.</p>
  </form>`;
  return { title: 'Filtros', body, tabs: false, actionBar: `<div class="btns"><button class="btn secondary" data-act="resetFilters">Quitar filtros</button><button class="btn primary" data-act="applyFiltersBtn" id="applyF">${seeLabel(r)}</button></div>` };
});
function readFilters() {
  const form = document.getElementById('filtersForm');
  const fd = new FormData(form);
  const f = {};
  if (fd.get('maxRate') && Number(fd.get('maxRate')) < 2500) f.maxRate = Number(fd.get('maxRate'));
  if (fd.get('maxVisit')) f.maxVisit = Number(fd.get('maxVisit'));
  if (fd.get('radiusKm')) f.radiusKm = Number(fd.get('radiusKm'));
  if (fd.get('minDur')) f.minDur = Number(fd.get('minDur'));
  if (fd.get('products')) f.products = 'profesional';
  if (fd.get('pets')) f.pets = true;
  const langs = fd.getAll('lang');
  if (langs.length) f.languages = langs;
  if (fd.get('minRating')) f.minRating = Number(fd.get('minRating'));
  if (fd.get('fullSeries')) f.fullSeries = true;
  if (fd.get('series')) f.series = true;
  if (fd.get('minExp')) f.minExp = Number(fd.get('minExp'));
  return f;
}
let liveT;
// «Ver 8 profesionales». Con 0 no se cambia ningún filtro solo: se explica cuál deja fuera a quién.
const FILTER_LBL = { maxRate: 'Precio por hora', maxVisit: 'Precio por visita', radiusKm: 'Distancia', products: 'Productos', pets: 'Mascotas', languages: 'Idiomas', minRating: 'Valoración', fullSeries: 'Toda la serie', minDur: 'Duración mínima', minExp: 'Experiencia', series: 'Cada semana' };
const seeLabel = (r) => (r.total ? `Ver ${r.total} ${r.total === 1 ? 'profesional' : 'profesionales'}` : 'Ver resultados');
function conflictHtml(r) {
  if (r.total) return '';
  const c = r.empty?.causes || [];
  if (!c.length) return '<div class="note" style="margin-top:12px"><div>Con tu búsqueda no hay nadie disponible aunque quites filtros. En los resultados te enseñamos alternativas.</div></div>';
  return `<div class="note" style="margin-top:12px">${icon('info')}<div><p><b>Con estos filtros no aparece nadie.</b></p>${c.map((x) => `<p class="small">Si quitas «${FILTER_LBL[x.filter] || x.filter}», aparecen ${personas(x.count)}.</p>`).join('')}<p class="small muted">No cambiamos tus filtros: tú decides cuál quitar.</p></div></div>`;
}
act('filterLive', () => {
  const f = readFilters();
  const mr = document.getElementById('mr');
  if (mr) mr.textContent = f.maxRate ? money(f.maxRate) + '/h' : 'Sin límite';
  clearTimeout(liveT);
  liveT = setTimeout(async () => {
    const d = { ...draft(), filters: f };
    const r = await runSearch(d);
    const b = document.getElementById('applyF');
    if (b) b.textContent = seeLabel(r);
    const fc = document.getElementById('fConflict'); if (fc) fc.innerHTML = conflictHtml(r);
    announce(r.total ? `${r.total} profesionales` : (r.empty?.causes?.length ? 'Ningún resultado por los filtros elegidos' : 'Ningún resultado'));
  }, 250);
});
const applyF = () => { const d = draft(); d.filters = readFilters(); saveDraft(d); clearSearchCache(); navigate('/resultados', { replace: true }); };
act('applyFiltersBtn', applyF);
act('applyFilters', applyF);
act('resetFilters', () => { const d = draft(); d.filters = {}; saveDraft(d); clearSearchCache(); rerender(); });

// ───────── 09 · Perfil público ─────────
export function profileSpec(d, query) {
  if (query.spec) { try { const sp = JSON.parse(query.spec); if (sp && sp.type) return sp; } catch {} }
  const s = specOf(d);
  if (query.alt && s.type !== 'none') {
    const ov = JSON.parse(query.alt);
    if (s.type === 'once') return { ...s, ...Object.values(ov)[0] };
    return { ...s, overrides: ov };
  }
  return s;
}
route('/p/:id', async ({ params, query }) => {
  const d = draft();
  const spec = profileSpec(d, query);
  const [{ profile: p, reviews, next }, m] = await Promise.all([api(`/profiles/${params.id}`), api(`/profiles/${params.id}/match`, { method: 'POST', body: { spec, tasks: d.tasks, zoneId: d.zoneId, radiusKm: d.radiusKm, flexMin: d.flexMin } })]);
  const eff = m.spec && m.spec.type ? m.spec : spec; // variante concreta que encaja a este perfil
  const slots = expandSpec(eff);
  const n = slots.length;
  const cov = m.coverage;
  const fav = S.favs.has(p.id);
  const joined = p.joinedAt ? new Date(p.joinedAt) : null;
  const joinedTxt = joined ? `${monthName(joined.getMonth() + 1)} de ${joined.getFullYear()}` : 'esta semana';
  let band;
  if (!n) band = next ? `<p class="h3">Próxima franja disponible</p><p>${cap(fmtDateLong(next.date))}, de ${fmtTime(next.start)} a ${fmtTime(next.until)} (hasta ${durLabel(next.until - next.start)}).</p><p class="small muted" style="margin-top:4px">Elige tus fechas para comprobar si puede venir.</p>` : '<p>Sin huecos en las próximas tres semanas.</p>';
  else {
    const allOk = cov.ok === cov.total;
    band = `<p class="h3">${allOk ? (n === 1 ? `Puede venir el ${fmtDayNum(slots[0].date).toLowerCase()}${isFlexible(spec) ? `, de ${fmtTime(slots[0].start)} a ${fmtTime(slots[0].start + slots[0].dur)}` : ''}` : `Puede venir tus ${n} días`) : `Puede venir ${cov.ok} de tus ${n} días`}</p>${query.alt ? '<p class="small">Con el cambio que has elegido. Tu búsqueda no se modifica.</p>' : isFlexible(spec) ? '<p class="small">Es el hueco que encaja dentro de lo que has elegido.</p>' : ''}
    <details style="margin-top:8px"><summary class="bold" style="cursor:pointer;min-height:40px;text-decoration:underline">Ver calendario</summary><ul style="list-style:none;padding:0;margin:8px 0 0">${m.per.map((x) => `<li class="row between" style="padding:6px 0;border-bottom:1px solid var(--linea)"><span class="small">${fmtSlot(x)}</span>${x.ok ? `<span class="badge-ok small">${icon('check', 'sm')} Libre</span>` : `<span class="badge-warn small">${x.alt ? `Puede a las ${fmtTime(x.alt.start)}` : 'No puede'}</span>`}</li>`).join('')}</ul></details>`;
  }
  const svcRows = p.services.map((s) => `<details class="list-item" style="display:block"><summary class="row between" style="cursor:pointer;min-height:44px"><b>${esc(s.name)}</b><span class="num">${money(s.rateCents)}/h${s.minDurationMin ? ` · mín. ${durShort(s.minDurationMin)}` : ''}</span></summary><div class="small" style="padding:6px 0"><p><b>Incluye:</b> ${esc((s.includes || []).join('; '))}.</p><p><b>No incluye:</b> ${esc((s.excludes || []).join('; '))}.</p><p><b>Productos:</b> ${s.materials === 'profesional' ? 'los trae incluidos' : 'los pone el hogar'}${s.supplementCents ? ` · Suplemento ${money(s.supplementCents)}` : ''}</p>${s.limits ? `<p>${esc(s.limits)}</p>` : ''}</div></details>`).join('');
  const st = p.stats;
  const missing = (d.tasksSet || d.svc ? d.tasks || [] : []).filter((t) => taskById(t) && !p.services.some((x) => x.taskId === t));
  const revHtml = reviews.length ? reviews.map(reviewCard).join('') + `<a class="btn ghost block" href="/p/${p.id}/resenas">Ver las ${st.reviewCount} reseñas</a>` : `<div class="card flat"><span class="chip new">Nuevo en Chachat</span><p class="small" style="margin-top:8px">Todavía no tiene opiniones en la plataforma. Lee cómo trabaja y escríbele para resolver dudas antes de reservar.</p></div>`;
  const body = `
  <div class="profile-hero">
    ${portrait(p, 0)}
    <div class="tools"><button class="icon-btn" data-act="back" data-fallback="/resultados" aria-label="Volver">${icon('back')}</button><button class="icon-btn" data-act="toggleFav" data-id="${p.id}" data-name="${esc(p.firstName)}" aria-pressed="${fav}" aria-label="${fav ? 'Quitar de guardados' : 'Guardar'} a ${esc(p.displayName)}">${icon(fav ? 'heartFill' : 'heart')}</button></div>
    ${p.gallery?.length ? `<a class="play" href="/p/${p.id}/fotos">${icon('image', 'sm')} Ver ${p.gallery.length + (p.photo ? 1 : 0)}&nbsp;fotos</a>` : ''}
  </div>
  <div class="pad" style="margin-top:16px">
    ${m.paused ? `<div class="note warn" role="status">${icon('pause')}<div><b>${esc(p.firstName)} ha pausado su perfil.</b> No acepta nuevas reservas por ahora.</div></div>` : ''}
    <div class="row between" style="align-items:flex-start;margin-top:8px"><div><h1>${esc(p.displayName)}</h1><p class="muted">${esc(p.areas.map((a) => a.name).join(' · '))}${p.age ? ` · ${p.age} años` : ''}</p>${p.example ? '<p class="xs muted" style="margin-top:2px">Perfil de ejemplo: persona y opiniones inventadas</p>' : ''}</div></div>
    <p style="margin-top:6px">${stars(st.avg, st.reviewCount)} ${st.reviewCount ? `<a class="small" href="/p/${p.id}/resenas">Ver reseñas</a>` : ''}</p>
    <p class="prof-rate"><b class="num">${money(m.rateCents)}</b> la hora${p.minDurationMin ? ` · mínimo ${durLabel(p.minDurationMin)}` : ''}</p>
    <p class="small" style="margin-top:6px">${p.experienceYears ? `${p.experienceYears} ${p.experienceYears === 1 ? 'año' : 'años'} de experiencia <span class="muted">(declarado por ${esc(p.firstName)})</span> · ` : ''}${esc(p.languages.join(', '))}</p>
    <div class="row wrap" style="margin-top:10px">${p.badges.map((b) => `<button class="chip ok" data-act="explainBadge" data-t="${esc(b.label)}" data-x="${esc(b.explain)}">${icon('shield', 'sm')} ${esc(b.label)}</button>`).join('')}</div>
    <div class="fit-band section">${band}</div>
    ${p.bio || p.quote ? `<section class="section" aria-labelledby="h-meet"><h2 id="h-meet">Conoce a ${esc(p.firstName)}</h2>${p.quote ? `<p style="margin-top:8px">«${esc(p.quote)}»</p>` : ''}${p.bio ? `<p class="muted" style="margin-top:8px">${esc(p.bio)}</p>` : ''}</section>` : ''}
    ${p.howIWork ? `<section class="section" aria-labelledby="h-how"><h2 id="h-how">Así trabajo</h2><p style="margin-top:8px">${esc(p.howIWork)}</p></section>` : ''}
    ${p.gallery?.length ? `<section class="section"><div class="row between"><h2 class="h3">Fotos de sus trabajos</h2><a class="small" href="/p/${p.id}/fotos">Ver todas</a></div><div class="gallery" style="margin-top:8px">${p.gallery.slice(0, 4).map((g) => `<figure><a class="ph" href="/p/${p.id}/fotos" style="overflow:hidden;display:block"><img src="${esc(g.src)}" alt="${esc(g.caption || 'Foto de un trabajo')}" style="width:100%;height:100%;object-fit:cover"/></a>${g.caption ? `<figcaption>${esc(g.caption)}</figcaption>` : ''}</figure>`).join('')}</div></section>` : ''}
    <section class="section" aria-labelledby="h-help"><h2 id="h-help">En qué puedo ayudarte</h2>${missing.length ? `<div class="note" style="margin-top:8px">${icon('info')}<div>${esc(`${p.firstName} no ofrece ${tasksPhrase(missing)}. Puedes preguntárselo por chat, pero no podrás incluirlo en la solicitud.`)}</div></div>` : ''}<div class="card" style="margin-top:8px;padding-top:4px;padding-bottom:4px">${svcRows}</div>
      <p class="small muted" style="margin-top:8px">Si pides varias tareas en la misma visita, cada hora se cobra una vez, a la tarifa más alta de las tareas pedidas.</p>
      <ul class="small" style="margin-top:12px;padding-left:20px"><li>Mínimo por visita: <b>${durLabel(p.minDurationMin)}</b>${p.acceptsOneHour ? ' · acepta visitas de una hora' : ''}</li><li>Mascotas: <b>${p.petsOk ? 'sí' : 'prefiere casas sin mascotas'}</b></li><li>Productos: <b>${p.products === 'profesional' ? 'los trae incluidos' : 'los pone el hogar'}</b></li><li>Precio aplicable a tu búsqueda: <b class="num">${money(m.rateCents)}/h · ${money(m.perVisitCents)} por visita de ${durShort(m.perVisitDur)}</b></li></ul></section>
    <section class="section" id="cuando" tabindex="-1" aria-labelledby="h-when"><h2 id="h-when">Cuándo puedo venir</h2>${weeklyHtml(p.weekly)}${next ? `<p class="small" style="margin-top:8px">Próxima franja libre: <b>${esc(cap(fmtDateLong(next.date)))}, desde las ${fmtTime(next.start)}</b>.</p>` : ''}<p class="small muted" style="margin-top:4px">Es su horario habitual. Lo que ya tiene reservado no aparece libre: comprobamos cada fecha cuando la eliges.</p>${!n ? `<a class="btn secondary sm" style="margin-top:8px" href="/buscar/cuando?next=${encodeURIComponent('/p/' + p.id)}">Elegir fecha</a>` : ''}</section>
    <section class="section"><h2>Su historial en Chachat</h2><div class="kpis" style="margin-top:8px"><div class="kpi"><div class="v">${st.completedVisits}</div><div class="l">visitas completadas</div></div><div class="kpi"><div class="v">${st.households}</div><div class="l">hogares distintos</div></div><div class="kpi"><div class="v">${st.repeatHouseholds}</div><div class="l">hogares han repetido</div></div><div class="kpi"><div class="v" style="font-size:16px;line-height:28px">${esc(joinedTxt)}</div><div class="l">en Chachat desde</div></div></div>
      <p class="small muted" style="margin-top:8px">${p.experienceYears ? `Los ${p.experienceYears} años de experiencia son lo que declara ${esc(p.firstName)}. ` : ''}El historial se calcula con visitas registradas en la plataforma, sin identificar hogares.</p>
      ${p.references?.length ? `<div class="card flat" style="margin-top:8px"><p class="small bold">Referencias aportadas por ${esc(p.firstName)}</p>${p.references.map((r) => `<p class="small muted">${esc(r)}</p>`).join('')}</div>` : ''}</section>
    <section class="section"><h2>Qué cuentan otros hogares</h2><div style="margin-top:8px">${revHtml}</div></section>
    <section class="section" aria-labelledby="h-before"><h2 id="h-before">Antes de reservar</h2><h3 class="h3" style="margin-top:8px">Zonas aproximadas</h3><p class="small">${esc(p.areas.map((a) => a.name).join(', '))}. Mostramos zonas públicas, nunca su domicilio.</p>
      <h3 class="h3" style="margin-top:16px">Cancelación</h3><p class="small">${esc(CONFIG.cancellation.text)}</p><p class="small muted" style="margin-top:8px">Hasta que ${esc(p.firstName)} acepta, no se cobra nada. Escribir es gratis y no te compromete.</p></section>
  </div>`;
  const ok = cov && cov.ok === cov.total;
  const partialOk = cov && cov.ok > 0 && cov.ok < cov.total;
  const total = cov ? m.per.reduce((a, x) => a + (x.ok ? x.totalCents : 0), 0) : 0;
  let main;
  if (m.paused) main = `<button class="btn secondary" disabled>No disponible</button>`;
  else if (!n) main = `<button class="btn secondary" data-act="seeWhen">Ver disponibilidad</button>`;
  else if (ok) main = `<button class="btn secondary" data-act="startBooking" data-id="${p.id}" data-alt="${esc(query.alt || '')}" data-spec="${esc(query.alt ? '' : JSON.stringify(eff))}">${n === 1 ? 'Solicitar visita' : `Solicitar ${n} visitas`}</button>`;
  else if (partialOk) main = `<button class="btn secondary" data-act="reviewDates" data-id="${p.id}">Revisar fechas</button>`;
  else main = `<button class="btn secondary" data-act="seeWhen">Ver disponibilidad</button>`;
  const pr = m.price;
  const bar = `<div class="sum"><span class="t">${money(pr.firstCents)} ${n > 1 ? 'la primera visita' : 'por visita'}</span><span class="small muted">${n > 1 ? `<span class="num">${ok ? `${pr.nextCents !== pr.firstCents ? `${money(pr.nextCents)} las siguientes · ` : ''}${n} visitas · ${money(total)}` : `${cov.ok} de ${n} fechas`}</span>` : 'Escribir es gratis'}</span></div><div class="btns col">${m.paused ? '' : `<a class="btn primary xl" href="/mensajes/nuevo?p=${p.id}">${icon('chat')} Escribir a ${esc(p.firstName)}</a>`}${main}</div>`;
  return { title: p.displayName, header: '', body, actionBar: bar, mainClass: 'profile' };
});
// Horario habitual agrupado: «Lunes a viernes · 9:00–14:00»
function weeklyHtml(weekly) {
  const rows = [];
  for (let wd = 1; wd <= 7; wd++) {
    const w = (weekly?.[wd] || []).map(([a, b]) => `${fmtTime(a)}–${fmtTime(b)}`).join(' y ');
    const last = rows[rows.length - 1];
    if (last && last.w === w && last.to === wd - 1) last.to = wd; else rows.push({ from: wd, to: wd, w });
  }
  const lbl = (r) => (r.from === r.to ? cap(dayNameByIdx(r.from)) : `${cap(dayNameByIdx(r.from))} a ${dayNameByIdx(r.to)}`);
  const on = rows.filter((r) => r.w);
  if (!on.length) return '<p class="small" style="margin-top:8px">Todavía no ha publicado su horario habitual.</p>';
  return `<ul class="wk-list">${on.map((r) => `<li><span>${lbl(r)}</span><b class="num">${r.w}</b></li>`).join('')}</ul>`;
}
act('seeWhen', () => { const el = document.getElementById('cuando'); if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'start' }); el.focus({ preventScroll: true }); } });
export function reviewCard(r) {
  return `<article class="card flat" style="margin-top:8px"><div class="row between"><span class="stars" aria-label="${r.stars} de 5 estrellas">${'★'.repeat(r.stars)}<span style="color:var(--linea)">${'★'.repeat(5 - r.stars)}</span></span><span class="xs muted">${fmtDateShort(localParts(r.at).date)}</span></div>
  <p class="xs muted" style="margin-top:2px">${esc(r.authorName)} · ${esc(r.task || '')} · ${r.kind === 'series' ? 'Reserva recurrente' : 'Visita puntual'}</p>
  <p style="margin-top:6px">${esc(r.text)}</p>
  <p class="row wrap" style="margin-top:6px">${r.verified ? `<button class="chip ok" data-act="explainBadge" data-t="Visita verificada" data-x="Esta opinión está vinculada a una visita completada y registrada en Chachat. No acredita la identidad de quien opina ni la calidad del servicio.">${icon('check', 'sm')} Visita verificada</button>` : ''}${r.fictitious ? '<span class="chip line xs">Ejemplo ficticio</span>' : ''}</p>
  ${r.response ? `<div style="margin-top:8px;padding-left:12px;border-left:3px solid var(--petalo)"><p class="xs bold">Respuesta${r.response.edited ? ' (editada)' : ''}</p><p class="small">${esc(r.response.text)}</p></div>` : ''}
  <button class="link-btn xs" data-act="reportReview" data-id="${r.id}">Denunciar</button></article>`;
}
act('explainBadge', (el) => panel(`<h2>${esc(el.dataset.t)}</h2><p>${esc(el.dataset.x)}</p><button class="btn secondary block" data-close style="margin-top:16px">Entendido</button>`, { label: el.dataset.t }));
act('reportReview', (el) => {
  if (!S.me) return navigate(`/acceso?motivo=${encodeURIComponent('Entra para denunciar contenido')}&next=${encodeURIComponent(loc().pathname)}`);
  const p = panel(`<h2>Denunciar opinión</h2><p class="small muted">Cuéntanos qué ocurre. Soporte la revisará; no se oculta automáticamente.</p><form data-r><label class="field"><span class="lbl">Motivo</span><select class="input" name="reason"><option>Contiene datos privados</option><option>Es ofensiva</option><option>No corresponde a una visita</option><option>Otro</option></select></label><button class="btn primary block" style="margin-top:16px">Enviar denuncia</button></form>`, { label: 'Denunciar' });
  p.el.querySelector('form').onsubmit = async (e) => { e.preventDefault(); const r = await api(`/reviews/${el.dataset.id}/report`, { method: 'POST', body: { reason: new FormData(e.target).get('reason') } }); p.close(); toast(r.message); };
});
act('startBooking', (el) => {
  const d = draft();
  let spec = profileSpec(d, el.dataset.alt ? { alt: el.dataset.alt } : {});
  if (el.dataset.spec) { try { spec = JSON.parse(el.dataset.spec); } catch {} }
  store.sset('ch.booking', { profileId: el.dataset.id, spec, tasks: d.tasks, priorities: d.priorities, details: { ...d.details, otras: d.otras?.on && d.otras.text ? d.otras.text.slice(0, 200) : undefined }, zoneId: d.zoneId, key: Math.random().toString(36).slice(2) + Date.now() });
  navigate('/reservar/hogar');
});
act('reviewDates', async (el) => {
  const d = draft();
  const m = await api(`/profiles/${el.dataset.id}/match`, { method: 'POST', body: { spec: specOf(d), tasks: d.tasks, zoneId: d.zoneId } });
  const fails = m.per.filter((x) => !x.ok);
  const withAlt = fails.filter((x) => x.alt);
  const p = panel(`<h2>Revisar fechas</h2><p class="small muted">${esc(m.firstName)} puede ${m.coverage.ok} de ${m.coverage.total}. Elige qué hacer con las demás; tu búsqueda no cambia.</p>
    <ul style="list-style:none;padding:0;margin:12px 0">${fails.map((x) => `<li class="small" style="padding:6px 0;border-bottom:1px solid var(--linea)"><b>${fmtSlot(x)}</b><br>${esc(x.reasons.join('. '))}${x.alt ? `<br><span class="badge-warn">Puede a las ${fmtTime(x.alt.start)}</span>` : ''}</li>`).join('')}</ul>
    ${withAlt.length ? `<button class="btn primary block" data-x="alt">Usar las horas alternativas</button>` : ''}
    <button class="btn secondary block" style="margin-top:8px" data-x="drop">Reservar solo las ${m.coverage.ok} fechas posibles</button>
    <button class="btn ghost block" data-close>Volver</button>`, { label: 'Revisar fechas' });
  p.el.querySelector('[data-x="alt"]')?.addEventListener('click', () => { const ov = Object.fromEntries(withAlt.map((x) => [x.date, { start: x.alt.start, dur: x.alt.dur }])); p.close(); navigate(`/p/${el.dataset.id}?alt=${encodeURIComponent(JSON.stringify(ov))}`); });
  p.el.querySelector('[data-x="drop"]').addEventListener('click', () => {
    const s = m.spec || specOf(d);
    const spec = s.type === 'weekly' ? { ...s, removed: [...(s.removed || []), ...fails.map((x) => x.date)] } : s;
    store.sset('ch.booking', { profileId: el.dataset.id, spec, tasks: d.tasks, priorities: d.priorities, details: { ...d.details, otras: d.otras?.on && d.otras.text ? d.otras.text.slice(0, 200) : undefined }, zoneId: d.zoneId, key: Math.random().toString(36).slice(2) + Date.now() });
    p.close(); navigate('/reservar/hogar');
  });
});

// ───────── 10 · Fotos ─────────
route('/p/:id/fotos', async ({ params }) => {
  const { profile: p } = await api(`/profiles/${params.id}`);
  const pics = [...(p.photo ? [{ src: photoSrc(p.photo), caption: `Retrato de ${p.firstName}` }] : []), ...(p.gallery || [])];
  const body = `<div class="pad section">${pics.length ? `<div class="stack">${pics.map((g) => `<figure style="margin:0 0 16px"><img src="${esc(g.src)}" alt="${esc(g.caption || `Foto de ${p.firstName}`)}" style="width:100%;border-radius:20px;display:block"/>${g.caption ? `<figcaption class="small muted" style="margin-top:6px">${esc(g.caption)}</figcaption>` : ''}</figure>`).join('')}</div>` : `<p class="empty">${esc(p.firstName)} todavía no ha subido fotos.</p>`}</div>`;
  return { title: `Fotos de ${p.firstName}`, body, backTo: `/p/${p.id}` };
});
// Enlaces antiguos a la presentación en vídeo: llevan al perfil.
route('/p/:id/presentacion', async ({ params }) => { navigate(`/p/${params.id}`, { replace: true }); return { body: '' }; });

// ───────── 11 · Reseñas ─────────
route('/p/:id/resenas', async ({ params, query }) => {
  const r = await api(`/profiles/${params.id}/reviews?${new URLSearchParams({ task: query.task || '', sort: query.sort || '' })}`);
  const st = r.stats;
  const p = r.profile;
  const tasks = [...new Set((await api(`/profiles/${params.id}/reviews`)).reviews.map((x) => x.task))];
  const cat = (k, l) => `<div class="row" style="margin-top:6px"><span class="small" style="width:120px">${l}</span><div class="bar"><i style="width:${((st.categories[k] || 0) / 5) * 100}%"></i></div><span class="small bold num" style="width:32px;text-align:right">${st.categories[k] ? st.categories[k].toFixed(1).replace('.', ',') : '–'}</span></div>`;
  const body = `<div class="pad section">${st.reviewCount ? `
    <div class="row" style="gap:16px"><div><p style="font-size:44px;font-weight:700;line-height:1">${st.avgLabel}</p><p class="stars">★★★★★</p></div><div class="grow">${st.dist.map((n, i) => `<div class="row" style="gap:8px"><span class="xs" style="width:14px">${5 - i}</span><div class="bar"><i style="width:${st.reviewCount ? (n / st.reviewCount) * 100 : 0}%"></i></div><span class="xs num" style="width:24px;text-align:right">${n}</span></div>`).join('')}</div></div>
    <p class="small" style="margin-top:12px"><b>${st.reviewCount} reseñas</b> de <b>${st.completedVisits} visitas</b> completadas.</p>
    <div class="note info" style="margin-top:8px">${icon('info')}<div class="small">Se admite una opinión por visita puntual y una por bloque recurrente con al menos una visita completada. Así una familia que reserva cinco días a la semana no domina la valoración.</div></div>
    <div class="card" style="margin-top:12px">${cat('puntualidad', 'Puntualidad')}${cat('comunicacion', 'Comunicación')}${cat('calidad', 'Calidad')}</div>
    <div class="row wrap section"><a class="chip ${!query.task ? 'ok' : 'line'}" href="?sort=${query.sort || ''}">Todas</a>${tasks.map((t) => `<a class="chip ${query.task && r.reviews[0]?.task === t ? 'ok' : 'line'}" href="?task=${encodeURIComponent(Object.entries({ habitual: 'Limpieza habitual', fondo: 'Limpieza a fondo', plancha: 'Plancha', orden: 'Orden', cristales: 'Cristales accesibles', colada: 'Colada' }).find(([, v]) => v === t)?.[0] || '')}">${esc(t)}</a>`).join('')}</div>
    <div class="seg" style="margin-top:8px"><a href="?task=${query.task || ''}&sort=" ${query.sort !== 'best' ? 'aria-current="page"' : ''}>Recientes</a><a href="?task=${query.task || ''}&sort=best" ${query.sort === 'best' ? 'aria-current="page"' : ''}>Mejor valoradas</a></div>
    <div style="margin-top:8px">${r.reviews.map(reviewCard).join('')}</div>` : `<div class="card empty"><span class="chip new">Nuevo en Chachat</span><p class="small" style="margin-top:12px">${esc(p.firstName)} todavía no tiene opiniones. Puedes leer su presentación y escribirle antes de reservar.</p><a class="btn secondary" style="margin-top:12px" href="/p/${p.id}">Ver presentación</a></div>`}</div>`;
  return { title: `Reseñas de ${p.displayName}`, body };
});

// ───────── 12 · Guardados ─────────
route('/guardados', async ({ query }) => {
  if (S.me) try { const r = await api('/favorites'); S.favs = new Set(r.ids); saveFavs(); } catch {}
  const ids = [...S.favs];
  const d = draft();
  const spec = specOf(d);
  const cards = await Promise.all(ids.map((id) => api(`/profiles/${id}/match`, { method: 'POST', body: { spec, tasks: d.tasks, zoneId: d.zoneId || 'chamberi', radiusKm: d.radiusKm } }).catch(() => null)));
  const list = cards.filter(Boolean);
  const cmp = (query.comparar || '').split(',').filter(Boolean);
  const sel = list.filter((c) => cmp.includes(c.id));
  const compare = sel.length >= 2 ? `<div class="section"><h2 class="h3">Comparar</h2><div class="compare" style="margin-top:8px" tabindex="0" role="region" aria-label="Tabla comparativa, desplázate horizontalmente"><table><thead><tr><th scope="col" style="position:sticky;left:0;background:var(--porcelana)">Concepto</th>${sel.map((c) => `<th scope="col">${esc(c.displayName)}</th>`).join('')}</tr></thead><tbody>
    <tr><th scope="row">Precio final</th>${sel.map((c) => `<td class="num"><b>${c.totalCents != null ? money(c.totalCents) : money(c.perVisitCents)}</b><br><span class="xs muted">${money(c.perVisitCents)} por visita</span></td>`).join('')}</tr>
    <tr><th scope="row">Fechas cubiertas</th>${sel.map((c) => `<td>${c.coverage ? `${c.coverage.ok} de ${c.coverage.total}` : 'Sin fechas elegidas'}</td>`).join('')}</tr>
    <tr><th scope="row">Tareas</th>${sel.map((c) => `<td>${esc(d.tasks.map((t) => taskById(t)?.short).join(', '))}</td>`).join('')}</tr>
    <tr><th scope="row">Mínimo</th>${sel.map((c) => `<td>${durShort(c.minDurationMin)}</td>`).join('')}</tr>
    <tr><th scope="row">Reseñas</th>${sel.map((c) => `<td>${c.stats.reviewCount ? `★ ${c.stats.avgLabel} · ${c.stats.reviewCount}` : 'Nuevo'}</td>`).join('')}</tr>
  </tbody></table></div></div>` : '';
  const body = `<div class="pad section">${!S.me && ids.length ? `<div class="note info">${icon('info')}<div>Guardados en este dispositivo. <a href="/acceso?motivo=${encodeURIComponent('Entra para sincronizar tus guardados')}&next=/guardados">Entra para sincronizarlos</a>.</div></div>` : ''}
    ${list.length ? `<p class="small muted" style="margin:8px 0">Disponibilidad recalculada para: <b>${esc(capsuleText(d))}</b>. Marca hasta ${CONFIG.booking.compareMax} para comparar.</p>${list.map((c) => `<div style="margin-top:12px">${c.paused ? `<div class="note warn" style="margin-bottom:6px">${icon('pause')}<div>${esc(c.firstName)} ha pausado su perfil. No se puede reservar.</div></div>` : ''}<label class="check" style="min-height:40px;padding:4px 0"><input type="checkbox" data-change="cmpToggle" value="${c.id}" ${cmp.includes(c.id) ? 'checked' : ''}/> Comparar</label>${proCard(c, d, { compact: true })}</div>`).join('')}${compare}`
      : `<div class="empty"><p class="big">Todavía no has guardado a nadie</p><p class="muted">Guarda los perfiles que te gusten para encontrarlos fácilmente más tarde.</p><a class="btn primary" href="/resultados" style="margin-top:16px">Buscar profesionales</a></div>`}</div>`;
  return { title: 'Guardados', header: `<header class="appbar"><h1 style="margin-left:12px">Guardados</h1></header>`, body };
});
act('cmpToggle', (el) => {
  const q = new URLSearchParams(loc().search);
  let cmp = (q.get('comparar') || '').split(',').filter(Boolean);
  if (el.checked) { if (cmp.length >= CONFIG.booking.compareMax) { el.checked = false; toast(`Puedes comparar hasta ${CONFIG.booking.compareMax} personas`); return; } cmp.push(el.value); }
  else cmp = cmp.filter((x) => x !== el.value);
  navigate(`/guardados${cmp.length ? `?comparar=${cmp.join(',')}` : ''}`, { replace: true, keepScroll: true });
});
