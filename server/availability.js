// Cálculo de disponibilidad y encaje. Todas las comprobaciones se hacen en servidor.
import { CONFIG } from '../public/shared/config.js';
import { zoneById, distanceKm } from '../public/shared/catalog.js';
import { weekday, localToMs, fmtTime, fmtDayNum, addDays, isHoliday } from '../public/shared/time.js';
import { quote, ZERO_TARIFF } from '../public/shared/pricing.js';
import { gapNeeded, occursOn } from '../public/shared/agenda.js';

// Parámetros de la tarifa vigente para estimaciones (búsqueda, perfiles). Lo fija el
// despachador en cada petición. Las reservas usan siempre su propia copia guardada.
export const PRICING = { params: ZERO_TARIFF };

export const ACTIVE_VISIT = new Set(['confirmada', 'en_curso', 'pendiente_cierre']);

export function windowsFor(profile, date) {
  const ex = (profile.exceptions || []).find((e) => e.date === date);
  if (ex) return ex.windows || [];
  // Festivos configurados (CONFIG.holidays): solo si ha marcado que no trabaja esos días.
  if (profile.worksHolidays === false && isHoliday(date)) return [];
  return (profile.weekly && profile.weekly[weekday(date)]) || [];
}

// Lo que ocupa la agenda de una persona un día: visitas de Chachat, casas externas que ha
// añadido a mano y bloqueos personales. Cada elemento lleva su zona para calcular trayectos.
export function busyFor(db, profileId, date, { excludeVisitIds = [], holds = true, excludeHomeIds = [] } = {}) {
  const out = [];
  for (const v of db.visits) {
    if (v.profileId !== profileId || v.date !== date) continue;
    if (!ACTIVE_VISIT.has(v.status)) continue;
    if (excludeVisitIds.includes(v.id)) continue;
    const r = db.requests.find((x) => x.id === v.requestId);
    out.push({ start: v.start, end: v.start + v.dur, visitId: v.id, zoneId: r?.zoneId || null, kind: 'chachat' });
  }
  for (const h of db.proHomes || []) {
    if (h.profileId !== profileId || excludeHomeIds.includes(h.id)) continue;
    if (h.kind === 'personal' && !holds) continue;
    const o = occursOn(h, date);
    if (o) out.push({ start: o.start, end: o.start + o.dur, proHomeId: h.id, zoneId: h.zoneId || null, kind: h.kind === 'personal' ? 'bloqueo' : 'externa', name: h.name });
  }
  if (holds) {
    for (const b of db.blocks || []) if (b.profileId === profileId && b.date === date) out.push({ start: b.start, end: b.end, blockId: b.id, zoneId: null, kind: 'bloqueo' });
  }
  return out.sort((a, b) => a.start - b.start);
}
// Minutos ocupados un día (visitas y casas externas, no bloqueos personales).
export const workedMinutes = (db, profileId, date, opts = {}) => busyFor(db, profileId, date, { ...opts, holds: false }).reduce((a, b) => a + (b.end - b.start), 0);

export function rateFor(profile, tasks = []) {
  // Tarifa aplicable: la más alta de las tareas solicitadas que ofrece.
  const rates = (tasks.length ? tasks : ['habitual']).map((t) => profile.services.find((s) => s.taskId === t)?.rateCents).filter(Boolean);
  return rates.length ? Math.max(...rates) : profile.rateCents;
}
export function minFor(profile, tasks = []) {
  const mins = (tasks.length ? tasks : ['habitual']).map((t) => profile.services.find((s) => s.taskId === t)?.minDurationMin).filter(Boolean);
  return Math.max(profile.minDurationMin || 60, ...mins, 0);
}
export function supplementFor(profile, tasks = []) {
  return (tasks.length ? tasks : ['habitual']).reduce((a, t) => a + (profile.services.find((s) => s.taskId === t)?.supplementCents || 0), 0);
}

export function priceSlot(profile, tasks, dur, opts = {}) {
  return quote(opts.params || PRICING.params, {
    rateCents: opts.rateCents ?? rateFor(profile, tasks), durMin: dur, supplementCents: opts.supplementCents ?? supplementFor(profile, tasks), fixedCents: opts.fixedCents ?? null,
    minBookingCents: profile.minBookingCents || 0, level: opts.level || profile.level || 'bronce', first: opts.first ?? true, kind: opts.kind || 'single', discount: opts.discount || null,
  });
}

// Comprueba una fecha concreta. Devuelve motivos legibles.
export function checkSlot(db, profile, slot, opts = {}) {
  const { now, excludeVisitIds = [], tasks = [], ignoreNotice = false } = opts;
  const reasons = [];
  const min = minFor(profile, tasks);
  if (slot.dur < min) reasons.push({ code: 'min_duration', text: `Trabaja con un mínimo de ${min / 60} h` });
  const startMs = localToMs(slot.date, slot.start);
  if (startMs <= now) reasons.push({ code: 'past', text: 'La hora ya ha pasado' });
  else if (!ignoreNotice && startMs - now < (profile.minNoticeHours ?? 12) * 3600000) reasons.push({ code: 'notice', text: `Necesita ${profile.minNoticeHours ?? 12} h de antelación` });
  const wins = windowsFor(profile, slot.date);
  const end = slot.start + slot.dur;
  const exception = (profile.exceptions || []).some((e) => e.date === slot.date);
  if (!wins.some(([a, b]) => a <= slot.start && end <= b)) {
    reasons.push({ code: exception && !wins.length ? 'blocked' : 'no_window', text: exception && !wins.length ? 'Ese día no trabaja' : wins.length ? `Ese día trabaja de ${wins.map(([a, b]) => `${fmtTime(a)} a ${fmtTime(b)}`).join(' y ')}` : 'Ese día no trabaja' });
  }
  const busy = busyFor(db, profile.id, slot.date, { excludeVisitIds, excludeHomeIds: opts.excludeHomeIds || [] });
  const zone = opts.zoneId || slot.zoneId || null;
  for (const b of busy) {
    // Un bloqueo personal solo no puede solaparse. Entre dos casas hace falta el trayecto.
    const before = b.kind === 'bloqueo' ? { minutes: 0 } : gapNeeded(profile, b.zoneId, zone);
    const after = b.kind === 'bloqueo' ? { minutes: 0 } : gapNeeded(profile, zone, b.zoneId);
    if (slot.start < b.end + before.minutes && b.start - after.minutes < end) {
      const overlap = slot.start < b.end && b.start < end;
      if (b.kind === 'bloqueo') { reasons.push({ code: 'busy', text: 'Ese hueco está bloqueado' }); break; }
      if (!overlap && b.end <= slot.start) {
        // La visita anterior termina antes, pero no da tiempo a llegar.
        const earliest = b.end + before.minutes;
        reasons.push({ code: 'travel', prevEnd: b.end, travelMin: before.minutes, estimated: before.estimated, earliest, text: `Su visita anterior termina a las ${fmtTime(b.end)} y necesita unos ${before.minutes} min para llegar. Podría empezar a partir de las ${fmtTime(earliest)}.` });
      } else if (!overlap) {
        const latestEnd = b.start - after.minutes;
        reasons.push({ code: 'travel_next', nextStart: b.start, travelMin: after.minutes, estimated: after.estimated, latestEnd, text: `Tiene otra visita a las ${fmtTime(b.start)} y necesita unos ${after.minutes} min para llegar. Tendría que terminar antes de las ${fmtTime(latestEnd)}.` });
      } else reasons.push({ code: 'busy', text: `Ya tiene otra visita de ${fmtTime(b.start)} a ${fmtTime(b.end)}` });
      break;
    }
  }
  // Límites que la persona ha elegido: horas al día y a la semana.
  const plan = opts.planned || [];
  const daily = profile.maxMinutesDay;
  if (daily && workedMinutes(db, profile.id, slot.date, { excludeVisitIds }) + slot.dur + plan.filter((x) => x.date === slot.date).reduce((a, x) => a + x.dur, 0) > daily) reasons.push({ code: 'max_day', text: `Ese día ya llega a su máximo de ${daily / 60} h de trabajo` });
  const weekly = profile.maxMinutesWeek;
  if (weekly) {
    const mon = addDays(slot.date, 1 - weekday(slot.date));
    let tot = slot.dur + plan.filter((x) => x.date >= mon && x.date <= addDays(mon, 6)).reduce((a, x) => a + x.dur, 0);
    for (let i = 0; i < 7; i++) tot += workedMinutes(db, profile.id, addDays(mon, i), { excludeVisitIds });
    if (tot > weekly) reasons.push({ code: 'max_week', text: `Esa semana ya llega a su máximo de ${weekly / 60} h de trabajo` });
  }
  return { ok: reasons.length === 0, reasons };
}

// Comprueba varias visitas que se piden a la vez: cada una con la agenda y, además, entre ellas
// (no se pueden pisar y suman para los límites de horas del día y de la semana).
export function checkSlots(db, profile, slots, opts = {}) {
  const done = [];
  return slots.map((s) => {
    const check = checkSlot(db, profile, s, { ...opts, planned: done });
    if (done.some((o) => o.date === s.date && o.start < s.start + s.dur && s.start < o.start + o.dur)) check.reasons.push({ code: 'overlap', text: 'Se pisa con otra visita de la misma propuesta' });
    done.push(s);
    return { ...s, check: { ok: check.reasons.length === 0, reasons: check.reasons } };
  });
}

// Busca la alternativa más cercana el mismo día que respete la duración.
export function findAlternative(db, profile, slot, opts) {
  const step = CONFIG.booking.stepMin;
  const wins = windowsFor(profile, slot.date);
  const dur = Math.max(slot.dur, minFor(profile, opts.tasks));
  const cands = [];
  for (const [a, b] of wins) for (let s = a; s + dur <= b; s += step) cands.push(s);
  cands.sort((x, y) => Math.abs(x - slot.start) - Math.abs(y - slot.start) || x - y);
  for (const s of cands) {
    if (s === slot.start && dur === slot.dur) continue;
    if (Math.abs(s - slot.start) > (opts.maxShift ?? 120)) break;
    const c = checkSlot(db, profile, { ...slot, start: s, dur }, opts);
    if (c.ok) return { date: slot.date, start: s, dur, shift: s - slot.start };
  }
  return null;
}

export function coversZone(profile, zoneId, radiusKm) {
  const center = zoneById(zoneId);
  if (!center) return { ok: false };
  // Buscar por ciudad o municipio: vale cualquier barrio de esa ciudad.
  const inZone = profile.areas.includes(zoneId) || (center.kind !== 'barrio' && profile.areas.some((a) => zoneById(a)?.city === center.city));
  let best = Infinity;
  for (const a of profile.areas) {
    const z = zoneById(a);
    if (z) best = Math.min(best, distanceKm(center, z));
  }
  const km = inZone ? 0 : best;
  return { ok: inZone || km <= radiusKm, inZone, km, label: inZone ? `Trabaja en ${center.name}` : `A ${km < 1 ? km.toFixed(1).replace('.', ',') : Math.round(km)} km del centro de tu búsqueda` };
}

export function matchProfile(db, profile, { slots, tasks = [], flexMin = 0, now, excludeVisitIds = [], zoneId = null }) {
  const per = slots.map((s) => {
    const c = checkSlot(db, profile, s, { now, tasks, excludeVisitIds, zoneId });
    let alt = null;
    if (!c.ok && !c.reasons.some((r) => r.code === 'past')) alt = findAlternative(db, profile, s, { now, tasks, excludeVisitIds, zoneId });
    return { ...s, ok: c.ok, reasons: c.reasons, alt, withinFlex: !!(alt && flexMin && Math.abs(alt.shift) <= flexMin && alt.dur === s.dur) };
  });
  const okCount = per.filter((p) => p.ok).length;
  const flexCount = per.filter((p) => !p.ok && p.withinFlex).length;
  return { per, okCount, flexCount, total: slots.length };
}

// Frase concreta para «Si puedes cambiar algo».
export function changeSentence(profile, m) {
  const name = profile.firstName;
  const fails = m.per.filter((p) => !p.ok);
  const minIssue = fails.find((p) => p.reasons.some((r) => r.code === 'min_duration'));
  if (minIssue && minIssue.alt && minIssue.alt.dur !== minIssue.dur) {
    return `${name} trabaja con un mínimo de ${minIssue.alt.dur / 60} h. Si amplías a ${minIssue.alt.dur / 60} h, puede ${minIssue.alt.shift ? `empezar a las ${fmtTime(minIssue.alt.start)}` : 'venir'}.`;
  }
  const head = `${name} puede ${m.okCount} de ${m.total} ${m.total === 1 ? 'fecha' : 'fechas'}.`;
  const withAlt = fails.filter((p) => p.alt);
  const parts = withAlt.slice(0, 2).map((p) => `El ${fmtDayNum(p.date).toLowerCase()} puede empezar a las ${fmtTime(p.alt.start)}`);
  const noAlt = fails.length - withAlt.length;
  return [head, parts.join('. ') + (parts.length ? '.' : ''), noAlt ? `${noAlt} ${noAlt === 1 ? 'fecha no tiene' : 'fechas no tienen'} alternativa ese día.` : ''].filter(Boolean).join(' ');
}
