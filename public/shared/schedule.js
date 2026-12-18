// Expande una búsqueda («una vez», «cada semana») en fechas concretas.
import { addDays, weekday, diffDays } from './time.js';

// spec:
//  { type:'once', date, start, dur }
//  { type:'weekly', startDate, weeks, days:[1..7], start, dur, perDay:{[wd]:{start,dur}},
//    removed:[date], interval:1|2, continuous:bool }
//  { type:'none' }  (explorar sin fecha)
export function expandSpec(spec) {
  if (!spec || spec.type === 'none') return [];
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
