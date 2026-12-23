// Utilidades de fechas en hora local de la zona de servicio.
// Las visitas se guardan como fecha local (AAAA-MM-DD) + minuto de inicio + duración,
// de modo que respetan la misma hora de reloj aunque cambie el horario de verano.
import { CONFIG } from './config.js';

const DAY_NAMES = ['lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado', 'domingo'];
const DAY_SHORT = ['lun', 'mar', 'mié', 'jue', 'vie', 'sáb', 'dom'];
export const DAY_INITIALS = ['L', 'M', 'X', 'J', 'V', 'S', 'D'];
const MONTHS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];

export const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

export function parseDate(d) {
  const [y, m, dd] = d.split('-').map(Number);
  return { y, m, d: dd };
}
export function addDays(date, n) {
  const { y, m, d } = parseDate(date);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return t.toISOString().slice(0, 10);
}
export function diffDays(a, b) {
  const pa = parseDate(a), pb = parseDate(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86400000);
}
// 1 = lunes … 7 = domingo
export function weekday(date) {
  const { y, m, d } = parseDate(date);
  const w = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return w === 0 ? 7 : w;
}
export function mondayOf(date) {
  return addDays(date, 1 - weekday(date));
}
export function nextMonday(today) {
  return addDays(today, 8 - weekday(today));
}

const fmtCache = {};
function partsFormatter(tz) {
  if (!fmtCache[tz]) {
    fmtCache[tz] = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
  }
  return fmtCache[tz];
}
export function localParts(ms, tz = CONFIG.timezone) {
  const p = {};
  for (const x of partsFormatter(tz).formatToParts(new Date(ms))) p[x.type] = x.value;
  return { date: `${p.year}-${p.month}-${p.day}`, min: Number(p.hour) * 60 + Number(p.minute), sec: Number(p.second) };
}
function tzOffsetMs(ms, tz) {
  const lp = localParts(ms, tz);
  const { y, m, d } = parseDate(lp.date);
  const asUtc = Date.UTC(y, m - 1, d, 0, lp.min, lp.sec);
  return asUtc - Math.floor(ms / 1000) * 1000;
}
// Convierte fecha y minuto locales a milisegundos UTC.
export function localToMs(date, min, tz = CONFIG.timezone) {
  const { y, m, d } = parseDate(date);
  const guess = Date.UTC(y, m - 1, d, 0, min);
  let ms = guess - tzOffsetMs(guess, tz);
  const off2 = tzOffsetMs(ms, tz);
  ms = guess - off2;
  return ms;
}

export const pad = (n) => String(n).padStart(2, '0');
export function fmtTime(min) {
  const m = ((min % 1440) + 1440) % 1440;
  return `${pad(Math.floor(m / 60))}:${pad(m % 60)}`;
}
export function parseTime(s) {
  const mt = /^(\d{1,2}):?(\d{2})$/.exec(String(s).trim());
  if (!mt) return null;
  const h = Number(mt[1]), m = Number(mt[2]);
  if (h > 24 || m > 59) return null;
  return h * 60 + m;
}
export function fmtRange(start, dur) {
  return `${fmtTime(start)}–${fmtTime(start + dur)}`;
}
export function durLabel(min) {
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  const hs = h === 1 ? '1 hora' : `${h} horas`;
  if (!m) return hs;
  return `${h} h ${m} min`;
}
export function durShort(min) {
  const h = Math.floor(min / 60), m = min % 60;
  if (!h) return `${m} min`;
  return m ? `${h} h ${m} min` : `${h} h`;
}
export const dayName = (date) => DAY_NAMES[weekday(date) - 1];
export const dayShort = (date) => DAY_SHORT[weekday(date) - 1];
export const dayNameByIdx = (wd) => DAY_NAMES[wd - 1];
export const dayShortByIdx = (wd) => DAY_SHORT[wd - 1];
export const monthName = (m) => MONTHS[m - 1];

// «Viernes 15»
export function fmtDayNum(date) {
  const { m, d } = parseDate(date);
  return `${cap(dayName(date))} ${d} ${MONTHS[m - 1].slice(0, 3)}`;
}
// «viernes 15 de enero»
export function fmtDateLong(date) {
  const { m, d } = parseDate(date);
  return `${dayName(date)} ${d} de ${MONTHS[m - 1]}`;
}
// «15 ene»
export function fmtDateShort(date) {
  const { m, d } = parseDate(date);
  return `${d} ${MONTHS[m - 1].slice(0, 3)}`;
}
export function fmtDateFull(date) {
  const { y, m, d } = parseDate(date);
  return `${d} de ${MONTHS[m - 1]} de ${y}`;
}
// «Viernes 15 · De 17:00 a 18:00 · 1 hora»
export function fmtSlot(s) {
  return `${fmtDayNum(s.date)} · ${fmtTime(s.start)}–${fmtTime(s.start + s.dur)}`;
}
export function fmtStamp(ms) {
  const lp = localParts(ms);
  return `${fmtDateShort(lp.date)} · ${fmtTime(lp.min)}`;
}
export function isHoliday(date) {
  return CONFIG.holidays.includes(date);
}
// Lista de días por letra: [2,4] → «Mar y jue»
export function daysLabel(days) {
  const sorted = [...days].sort();
  if (sorted.join() === '1,2,3,4,5') return 'Lun a vie';
  const names = sorted.map((d) => DAY_SHORT[d - 1]);
  if (names.length === 1) return cap(names[0]);
  return cap(names.slice(0, -1).join(', ') + ' y ' + names[names.length - 1]);
}
