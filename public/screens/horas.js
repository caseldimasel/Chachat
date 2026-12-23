// Elegir una hora dentro de lo que hay libre: se toca una franja y se ajusta con − y +.
// Lo usan el calendario del perfil, organizar la semana y cambiar una visita: siempre se elige igual.
import { esc, icon } from '../core.js';
import { fmtTime, durLabel } from '../shared/time.js';

export const STEP = 30;
export const rangeOf = (free, sel) => (sel ? free.find((f) => f.start <= sel.start && sel.start + sel.dur <= f.end) : null) || null;
const longest = (f) => Math.min(f.end - f.start, f.max || Infinity);
// Primera propuesta dentro de una franja: lo que suele durar, si cabe.
export const startIn = (f, want, minDur) => ({ start: f.start, dur: Math.max(minDur, Math.min(want, longest(f))) });
// La mejor franja de un día: la primera en la que caben seguidas las horas que se buscan; si no hay, la más larga.
export const bestRange = (free, want) => free.find((f) => longest(f) >= want) || [...free].sort((a, b) => longest(b) - longest(a))[0] || null;
export function canMove(free, sel, minDur, k) {
  const f = rangeOf(free, sel); if (!f) return false;
  const end = sel.start + sel.dur;
  if (k === 's-') return sel.start - STEP >= f.start;
  if (k === 's+') return end + STEP <= f.end || sel.dur - STEP >= minDur;
  if (k === 'e-') return sel.dur - STEP >= minDur;
  return end + STEP <= f.end && sel.dur + STEP <= longest(f);
}
// Al mover la llegada se mantiene la duración; si no cabe, se acorta. La salida solo cambia la duración.
export function move(free, sel, minDur, k) {
  if (!canMove(free, sel, minDur, k)) return sel;
  const f = rangeOf(free, sel);
  if (k === 's-') return { ...sel, start: sel.start - STEP };
  if (k === 's+') return sel.start + sel.dur + STEP <= f.end ? { ...sel, start: sel.start + STEP } : { ...sel, start: sel.start + STEP, dur: sel.dur - STEP };
  return { ...sel, dur: sel.dur + (k === 'e+' ? STEP : -STEP) };
}
export const span = (s) => `${fmtTime(s.start)}–${fmtTime(s.start + s.dur)}`;
export const rangeText = (f) => `${fmtTime(f.start)} – ${fmtTime(f.end)}`;
export function rangeChips(free, sel, want, attr) {
  const on = rangeOf(free, sel);
  return `<div class="hr-list" role="group" aria-label="Horas libres">${free.map((f, i) => `<button type="button" class="hr-chip ${f === on ? 'on' : ''} ${longest(f) < want ? 'less' : ''}" aria-pressed="${f === on}" ${attr(f, i)}>${rangeText(f)}</button>`).join('')}</div>`;
}
export function steppers(free, sel, minDur, attr) {
  const one = (label, t, a, b) => `<div class="hs"><span class="hs-l">${label}</span><div class="hs-c"><button type="button" ${attr(a)} ${canMove(free, sel, minDur, a) ? '' : 'disabled'} aria-label="${label} antes">${icon('minus', 'sm')}</button><b class="num" aria-live="polite">${fmtTime(t)}</b><button type="button" ${attr(b)} ${canMove(free, sel, minDur, b) ? '' : 'disabled'} aria-label="${label} después">${icon('plus', 'sm')}</button></div></div>`;
  return `<div class="hs-row">${one('Empieza', sel.start, 's-', 's+')}${one('Termina', sel.start + sel.dur, 'e-', 'e+')}</div>`;
}
export const hoursText = (min) => durLabel(min);
export const chip = (label, on, attr) => `<button type="button" class="hr-chip ${on ? 'on' : ''}" aria-pressed="${on}" ${attr}>${esc(label)}</button>`;
