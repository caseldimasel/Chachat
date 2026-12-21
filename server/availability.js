// Cálculo de disponibilidad y encaje. Todas las comprobaciones se hacen en servidor.
import { CONFIG } from '../public/shared/config.js';
import { zoneById, distanceKm } from '../public/shared/catalog.js';
import { weekday, localToMs, fmtTime, fmtDayNum } from '../public/shared/time.js';
import { quote, ZERO_TARIFF } from '../public/shared/pricing.js';

// Parámetros de la tarifa vigente para estimaciones (búsqueda, perfiles). Lo fija el
// despachador en cada petición. Las reservas usan siempre su propia copia guardada.
export const PRICING = { params: ZERO_TARIFF };

export const ACTIVE_VISIT = new Set(['confirmada', 'en_curso', 'pendiente_cierre']);

export function windowsFor(profile, date) {
  const ex = (profile.exceptions || []).find((e) => e.date === date);
  if (ex) return ex.windows || [];
  return (profile.weekly && profile.weekly[weekday(date)]) || [];
}

export function busyFor(db, profileId, date, { excludeVisitIds = [], holds = true } = {}) {
  const out = [];
  for (const v of db.visits) {
    if (v.profileId !== profileId || v.date !== date) continue;
    if (!ACTIVE_VISIT.has(v.status)) continue;
    if (excludeVisitIds.includes(v.id)) continue;
    out.push({ start: v.start, end: v.start + v.dur, visitId: v.id });
  }
  if (holds) {
    for (const b of db.blocks || []) if (b.profileId === profileId && b.date === date) out.push({ start: b.start, end: b.end, blockId: b.id });
  }
  return out;
}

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
export function checkSlot(db, profile, slot, { now, excludeVisitIds = [], tasks = [], ignoreNotice = false } = {}) {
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
  const buf = profile.bufferMin ?? 30;
  const busy = busyFor(db, profile.id, slot.date, { excludeVisitIds });
  if (busy.some((b) => slot.start < b.end + buf && b.start - buf < end)) reasons.push({ code: 'busy', text: 'Ya tiene otra visita a esa hora (incluido el desplazamiento)' });
  return { ok: reasons.length === 0, reasons };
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

export function matchProfile(db, profile, { slots, tasks = [], flexMin = 0, now, excludeVisitIds = [] }) {
  const per = slots.map((s) => {
    const c = checkSlot(db, profile, s, { now, tasks, excludeVisitIds });
    let alt = null;
    if (!c.ok && !c.reasons.some((r) => r.code === 'past')) alt = findAlternative(db, profile, s, { now, tasks, excludeVisitIds });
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
