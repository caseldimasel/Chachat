// Agenda de quien trabaja en varias casas: trayectos estimados entre zonas y casas externas
// (las que la profesional añade a mano). Funciones puras, compartidas por servidor y navegador.
//
// Los trayectos son una ESTIMACIÓN: distancia en línea recta entre los centros públicos de
// las zonas, corregida por un factor de rodeo y la velocidad típica del medio de transporte.
// No hay servicio de mapas conectado; cuando lo haya, `travelMinutes` es el único punto a cambiar.
import { zoneById, distanceKm } from './catalog.js';
import { addDays, weekday, diffDays } from './time.js';

export const TRANSPORTS = [
  { id: 'pie', label: 'A pie', kmh: 4.5, overhead: 0 },
  { id: 'publico', label: 'Transporte público', kmh: 18, overhead: 10 },
  { id: 'coche', label: 'Coche', kmh: 22, overhead: 8 },
  { id: 'bici', label: 'Bicicleta', kmh: 14, overhead: 2 },
  { id: 'otro', label: 'Otro', kmh: 15, overhead: 8 },
];
export const transportById = (id) => TRANSPORTS.find((t) => t.id === id) || TRANSPORTS[1];
const DETOUR = 1.35; // las calles no van en línea recta
const SAME_ZONE_MIN = 10;

// Minutos estimados de trayecto entre dos zonas (redondeado a 5 min). null si no se conoce alguna.
export function travelMinutes(fromZoneId, toZoneId, transport = 'publico') {
  const a = zoneById(fromZoneId), b = zoneById(toZoneId);
  if (!a || !b) return null;
  if (a.id === b.id) return SAME_ZONE_MIN;
  const t = transportById(transport);
  const km = distanceKm(a, b) * DETOUR;
  const min = (km / t.kmh) * 60 + t.overhead;
  return Math.max(SAME_ZONE_MIN, Math.ceil(min / 5) * 5);
}

// Hueco que hace falta entre el final de una visita y el inicio de la siguiente.
// Nunca menos que el tiempo mínimo entre visitas que la persona ha elegido (bufferMin).
export function gapNeeded(profile, fromZoneId, toZoneId) {
  const buf = profile.bufferMin ?? 30;
  const t = travelMinutes(fromZoneId, toZoneId, profile.transport);
  if (t == null) return { minutes: buf, travel: null, estimated: false };
  const margin = profile.travelMarginMin ?? 10;
  return { minutes: Math.max(buf, t + margin), travel: t, margin, estimated: true };
}

// ── Casas externas: fechas en las que toca ir según su frecuencia.
// schedule: { freq: 'once'|'weekly'|'biweekly'|'monthly', startDate, endDate?, days: [1..7], start, dur, perDay?: {wd: {start, dur}} }
export function occursOn(home, date) {
  const s = home.schedule;
  if (!s || home.status === 'archivada') return null;
  if (date < s.startDate || (s.endDate && date > s.endDate)) return null;
  if ((home.skips || []).includes(date)) return null;
  if (home.pausedFrom && date >= home.pausedFrom && (!home.pausedUntil || date <= home.pausedUntil)) return null;
  const wd = weekday(date);
  const slotOf = () => ({ start: s.perDay?.[wd]?.start ?? s.start, dur: s.perDay?.[wd]?.dur ?? s.dur });
  if (s.freq === 'once') return date === s.startDate ? slotOf() : null;
  if (!(s.days || []).includes(wd)) return null;
  if (s.freq === 'weekly') return slotOf();
  if (s.freq === 'biweekly') {
    const weeks = Math.floor(diffDays(addDays(s.startDate, 1 - weekday(s.startDate)), addDays(date, 1 - wd)) / 7);
    return weeks % 2 === 0 ? slotOf() : null;
  }
  if (s.freq === 'monthly') {
    // El mismo día de la semana y la misma «semana del mes» que la primera fecha (p. ej., el primer martes).
    const nth = (d) => Math.floor((Number(d.slice(8, 10)) - 1) / 7);
    return nth(date) === nth(s.startDate) ? slotOf() : null;
  }
  return null;
}
export function occurrences(home, from, to) {
  const out = [];
  for (let d = from; d <= to; d = addDays(d, 1)) { const o = occursOn(home, d); if (o) out.push({ date: d, ...o }); }
  return out;
}
// Frase de la frecuencia: «Todos los martes de 10:00 a 13:00».
export const FREQ_LABEL = { once: 'Una sola vez', weekly: 'Cada semana', biweekly: 'Cada dos semanas', monthly: 'Una vez al mes' };
