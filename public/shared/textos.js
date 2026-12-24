// Sistema central de textos: plurales, duraciones, importes, listas y resúmenes de horario.
// Todas las pantallas deberían construir estas frases aquí y no a mano. Documentado en
// docs/SISTEMA-DE-TEXTOS.md y probado en tests/textos.test.js.
import { CONFIG } from './config.js';
import { fmtTime, fmtDateLong, dayNameByIdx, weekday, cap, addDays } from './time.js';
import { expandSpec } from './schedule.js';

// Formas: plural(2, 'persona disponible', 'personas disponibles') → «2 personas disponibles».
export function plural(n, one, many, { zero = null, num = true } = {}) {
  const k = Number.isFinite(n) ? n : 0;
  if (k === 0 && zero) return zero;
  const word = k === 1 ? one : many;
  return num ? `${fmtInt(k)} ${word}` : word;
}
export const fmtInt = (n) => new Intl.NumberFormat(CONFIG.locale).format(Number.isFinite(n) ? n : 0);

export const personas = (n) => plural(n, 'persona', 'personas');
export const profesionales = (n) => plural(n, 'profesional', 'profesionales');
export const visitas = (n) => plural(n, 'visita', 'visitas');
export const semanas = (n) => plural(n, 'semana', 'semanas');
export const fechas = (n) => plural(n, 'fecha', 'fechas');
export const resenas = (n) => plural(n, 'reseña', 'reseñas');

const NUM_WORDS = ['cero', 'una', 'dos', 'tres', 'cuatro', 'cinco', 'seis', 'siete', 'ocho', 'nueve', 'diez', 'once', 'doce'];
// «durante las próximas cuatro semanas»
export const enLetra = (n) => NUM_WORDS[n] ?? fmtInt(n);

// Duración en lenguaje natural: 60 → «1 hora», 90 → «1 hora y media», 150 → «2 horas y media»,
// 75 → «1 hora y 15 minutos», 30 → «30 minutos».
export function horas(min) {
  const m = Math.max(0, Math.round(Number(min) || 0));
  const h = Math.floor(m / 60), r = m % 60;
  if (!h) return plural(r, 'minuto', 'minutos');
  const hs = h === 1 ? '1 hora' : `${h} horas`;
  if (!r) return hs;
  if (r === 30) return `${hs} y media`;
  return `${hs} y ${plural(r, 'minuto', 'minutos')}`;
}

// Importes en euros con formato español y decimales siempre: 125075 → «1.250,75 €».
// Intl no pone separador de miles en números de 4 cifras en es-ES; aquí siempre se pone.
export function euros(cents, { decimals = 'auto' } = {}) {
  const c = Math.round(Number(cents) || 0);
  const neg = c < 0;
  const abs = Math.abs(c);
  const ent = Math.floor(abs / 100), dec = abs % 100;
  const entS = String(ent).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  const show = decimals === 'always' || (decimals === 'auto' && dec !== 0);
  return `${neg ? '−' : ''}${entS}${show ? ',' + String(dec).padStart(2, '0') : ''} €`;
}

// Lista natural: ['martes','jueves'] → «martes y jueves»; con 'o' → «martes o jueves».
export function lista(items, conj = 'y') {
  const xs = items.filter((x) => x != null && x !== '');
  if (xs.length <= 1) return xs[0] || '';
  return `${xs.slice(0, -1).join(', ')} ${conj} ${xs[xs.length - 1]}`;
}
export const diasTexto = (days, conj = 'y') => {
  const s = [...days].sort();
  if (s.join() === '1,2,3,4,5') return 'de lunes a viernes';
  if (s.join() === '6,7') return 'sábados y domingos';
  return lista(s.map(dayNameByIdx), conj);
};

// Nunca mostrar undefined, null o NaN: texto(valor, 'alternativa').
export function texto(v, fallback = '') {
  if (v == null) return fallback;
  if (typeof v === 'number' && !Number.isFinite(v)) return fallback;
  const s = String(v);
  return /\b(undefined|null|NaN)\b/.test(s) ? fallback : s;
}

// «De 10:00 a 13:00»
export const franja = (start, dur) => `de ${fmtTime(start)} a ${fmtTime(start + dur)}`;

// Resumen de una búsqueda recurrente, en frases cortas:
// «Martes y jueves, de 10:00 a 12:00. 2 visitas por semana. Primera visita el martes 8 de junio.
//  8 visitas durante las próximas cuatro semanas.»
export function resumenSemanal(spec) {
  if (!spec || spec.type !== 'weekly' || !spec.days?.length) return [];
  const k = spec.anyOf > 0 && spec.anyOf < spec.days.length ? spec.anyOf : spec.days.length;
  const slots = expandSpec(spec);
  const conj = k < spec.days.length ? 'o' : 'y';
  const hora = spec.window ? `entre las ${fmtTime(spec.window.from)} y las ${fmtTime(spec.window.to)}` : franja(spec.start, spec.dur);
  const out = [`${cap(diasTexto(spec.days, conj))}, ${hora}.`];
  if (spec.interval === 2) out.push(`${visitas(k)} cada dos semanas.`);
  else out.push(`${visitas(k)} por semana.`);
  if (k < spec.days.length) {
    const firsts = [];
    for (let i = 0; i < 7; i++) { const d = addDays(spec.startDate, i); if (spec.days.includes(weekday(d))) firsts.push(fmtDateLong(d)); }
    out.push(`Primera visita el ${lista(firsts, 'o el')}.`);
  } else if (slots[0]) out.push(`Primera visita el ${fmtDateLong(slots[0].date)}.`);
  if (spec.continuous) out.push('Sin fecha final: cada cuatro semanas te preguntamos si queréis seguir.');
  else out.push(`${visitas(slots.length)} durante las próximas ${enLetra(spec.weeks)} ${spec.weeks === 1 ? 'semana' : 'semanas'}.`);
  return out;
}
// «Viernes 25 de junio · A las 10:00» · «Este fin de semana · Por la mañana»
export function resumenUnaVez({ dayLabel, date, start, window, dur }) {
  const dia = dayLabel || (date ? cap(fmtDateLong(date)) : '');
  const hora = window ? `Entre las ${fmtTime(window.from)} y las ${fmtTime(window.to)}` : start != null ? `A las ${fmtTime(start)}` : '';
  return [dia, hora, dur ? horas(dur) : ''].filter(Boolean).join(' · ');
}
export const nombreDia = (date) => dayNameByIdx(weekday(date));
