// Expande una búsqueda («una vez», «cada semana») en fechas concretas.
import { addDays, weekday, diffDays } from './time.js';

// spec:
//  { type:'once', date, start, dur }
//  { type:'weekly', startDate, weeks, days:[1..7], start, dur, perDay:{[wd]:{start,dur}},
//    removed:[date], interval:1|2, continuous:bool }
//  { type:'none' }  (explorar sin fecha)
export function expandSpec(spec) {
  if (!spec || spec.type === 'none') return [];
  if (isFlexible(spec)) return expandSpec(concreteOf(spec));
  if (spec.type === 'once') {
    if (!spec.date || spec.start == null || !spec.dur) return [];
    return [{ date: spec.date, start: spec.start, dur: spec.dur }];
  }
  if (spec.type === 'weekly') {
    const out = [];
    const weeks = Math.max(1, Math.min(spec.weeks || 4, 52));
    const interval = spec.interval === 2 ? 2 : 1;
    const days = spec.days || [];
    const removed = new Set(spec.removed || []);
    const extra = spec.overrides || {}; // {date:{start,dur}} ajustes de una sola fecha
    for (let i = 0; i < weeks * 7; i++) {
      const date = addDays(spec.startDate, i);
      const wk = Math.floor(i / 7);
      if (wk % interval) continue;
      const wd = weekday(date);
      if (!days.includes(wd)) continue;
      if (removed.has(date)) continue;
      const pd = (spec.perDay && spec.perDay[wd]) || {};
      const ov = extra[date] || {};
      out.push({ date, start: ov.start ?? pd.start ?? spec.start, dur: ov.dur ?? pd.dur ?? spec.dur });
    }
    return out;
  }
  if (spec.type === 'list') return (spec.slots || []).map((s) => ({ date: s.date, start: s.start, dur: s.dur }));
  return [];
}

export function allDatesOfSpec(spec) {
  // Fechas antes de quitar días (para mostrar las eliminadas)
  if (spec?.type !== 'weekly') return expandSpec(spec);
  return expandSpec({ ...spec, removed: [] });
}

export function weeksBetween(a, b) {
  return Math.floor(diffDays(a, b) / 7) + 1;
}

// ───────── Búsquedas flexibles ─────────
// Además de los campos de arriba, una búsqueda puede dejar margen:
//  · dates: [fecha, …]     «Este fin de semana», «Tengo flexibilidad»: vale cualquiera de esas fechas (una visita).
//  · window: {from, to}    «Por la mañana», «Entre las 9:00 y las 13:00»: la visita (dur) tiene que caber entera.
//  · anyOf: k              «Martes o jueves»: k visitas por semana elegidas entre spec.days.
// Cada perfil se evalúa con la variante concreta que mejor le encaja; la búsqueda del
// usuario no se modifica. candidateSpecs devuelve esas variantes en orden de preferencia
// (antes la fecha más temprana y la hora más temprana).
export function isFlexible(spec) {
  return !!spec && (!!spec.window || (spec.anyOf > 0 && spec.anyOf < (spec.days || []).length) || (spec.type === 'once' && (spec.dates || []).length > 1));
}
// Horas de inicio posibles dentro de una franja: 9:00–13:00 con 2 h → 9:00, 9:30 … 11:00.
export function windowStarts(window, dur, step = 30) {
  const out = [];
  if (!window || !(dur > 0)) return out;
  for (let s = window.from; s + dur <= window.to; s += step) out.push(s);
  return out;
}
export function combinations(list, k) {
  const out = [];
  const rec = (i, acc) => {
    if (acc.length === k) { out.push(acc); return; }
    for (let j = i; j < list.length; j++) rec(j + 1, [...acc, list[j]]);
  };
  if (k > 0 && k <= list.length) rec(0, []);
  return out;
}
export function candidateSpecs(spec, max = 160) {
  if (!spec || spec.type === 'none' || spec.type === 'list') return spec ? [spec] : [];
  const { window, anyOf, dates, ...base } = spec;
  const starts = window ? windowStarts(window, spec.dur) : [spec.start];
  const out = [];
  if (spec.type === 'once') {
    const ds = dates?.length ? dates : [spec.date];
    for (const date of ds) for (const start of starts) { out.push({ ...base, type: 'once', date, start }); if (out.length >= max) return out; }
    return out;
  }
  if (spec.type === 'weekly') {
    const days = [...(spec.days || [])].sort();
    const sets = anyOf > 0 && anyOf < days.length ? combinations(days, anyOf) : [days];
    for (const start of starts) for (const ds of sets) { out.push({ ...base, days: ds, start }); if (out.length >= max) return out; }
    return out;
  }
  return [spec];
}
// La variante que representa a la búsqueda cuando todavía no hay un perfil concreto.
export function concreteOf(spec) {
  return isFlexible(spec) ? candidateSpecs(spec, 1)[0] || { type: 'none' } : spec;
}
// Número de visitas de una búsqueda (con «k de estos días» cuenta k por semana).
export const visitCount = (spec) => expandSpec(spec).length;
