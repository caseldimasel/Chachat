// API de Chachat. Cada lectura y escritura comprueba permisos en servidor.
import { CONFIG } from '../public/shared/config.js';
import { zoneById, ZONES, taskById, tasksPhrase, TASKS, distanceKm, planItem, planItemsFor, isWork, WEEKDAY_NAMES } from '../public/shared/catalog.js';
import { expandSpec, isFlexible, candidateSpecs } from '../public/shared/schedule.js';
import { fmtMoney } from '../public/shared/money.js';
import { quote, requote, sumQuotes, clientView, cancellationQuote, payoutQuote, computeLevel, LEVELS, LEVEL_LABEL, TEST_SCENARIO, HYPOTHESIS_2026, DIRECT_TARIFF } from '../public/shared/pricing.js';
import { activeTariff, snapshot, seedTariffs, createVersion, activate as activateTariff, validateParams, isProduction } from './finance/tariffs.js';
import { post, balance, proBalances, sumBy, reconcile } from './finance/ledger.js';
import { simulatedProvider, dueSimEvents, SIM_CARDS } from './finance/provider.js';
import { localParts, localToMs, addDays, fmtSlot, fmtTime, fmtDayNum, durLabel, weekday, mondayOf, fmtDateLong, dayNameByIdx } from '../public/shared/time.js';
import { checkSlot, checkSlots, findAlternative, matchProfile, coversZone, rateFor, minFor, priceSlot, changeSentence, busyFor, ACTIVE_VISIT, windowsFor, PRICING } from './availability.js';
import { gapNeeded, travelMinutes, occursOn, occurrences, TRANSPORTS, FREQ_LABEL } from '../public/shared/agenda.js';
import { buildSeed, demoNow, emptyDb } from './seed.js';
import { migrate } from './migrations.js';
import { registerOrganizar } from './organizar.js';
import { registerInvitar } from './invitar.js';
import { linkFor, everLinked, openTo, ownHomes, placeOf } from './links.js';
import { purgeClave, createLimiter } from './clave.js';
import { uid } from './uid.js';
import { AUTH, normalizeContact, maskContact, issueCode, checkCode, createSession, sessionFor, purgeAuth } from './auth.js';
import { fromBase64, toBase64, utf8, concat } from './bytes.js';
import { receiptPdf, statementPdf, monthPdf } from './pdf.js';

export class HttpError extends Error {
  constructor(status, message, extra = {}) { super(message); this.status = status; this.extra = extra; }
}
const fail = (s, m, e) => { throw new HttpError(s, m, e); };
const demoAllowed = () => CONFIG.demo.enabled && (typeof process === 'undefined' || process.env?.NODE_ENV !== 'production');
// Envío en «modo de prueba» (versión en el navegador): no sale nada; el código se muestra en pantalla.
const testDeliver = async (kind, to, { code }) => ({ test: true, code });
const ref = (p) => `${p}-${Math.random().toString(36).slice(2, 8).toUpperCase()}`;

// ───────────────────────── utilidades de dominio ─────────────────────────
const profileOf = (db, id) => db.profiles.find((p) => p.id === id);
const userOf = (db, id) => db.users.find((u) => u.id === id);
const firstName = (db, uidv) => (userOf(db, uidv)?.name || 'Cliente').split(' ')[0];
const proName = (p) => `${p.firstName} ${p.lastInitial}.`;

function stats(db, profileId) {
  const done = db.visits.filter((v) => v.profileId === profileId && v.status === 'completada' && !v.direct);
  const byHh = {};
  for (const v of done) byHh[v.clientId] = (byHh[v.clientId] || 0) + 1;
  const reviews = db.reviews.filter((r) => r.profileId === profileId && !r.hidden);
  const dist = [5, 4, 3, 2, 1].map((s) => reviews.filter((r) => r.stars === s).length);
  const avg = reviews.length ? reviews.reduce((a, r) => a + r.stars, 0) / reviews.length : null;
  const catAvg = (k) => (reviews.length ? reviews.reduce((a, r) => a + (r.categories?.[k] || r.stars), 0) / reviews.length : null);
  return {
    completedVisits: done.length, households: Object.keys(byHh).length, repeatHouseholds: Object.values(byHh).filter((n) => n > 1).length,
    reviewCount: reviews.length, avg, avgLabel: avg ? (Math.round(avg * 10) / 10).toFixed(1).replace('.', ',') : null, dist,
    categories: { puntualidad: catAvg('puntualidad'), comunicacion: catAvg('comunicacion'), calidad: catAvg('calidad') },
  };
}
function isNewProfile(db, p, st) {
  return (st || stats(db, p.id)).completedVisits < 3;
}
function badges(p) {
  const v = p.verifications || {};
  const out = [];
  if (v.contact === 'valida') out.push({ id: 'contact', label: 'Contacto confirmado', explain: 'Ha confirmado su teléfono y correo con un código.' });
  if (v.identity === 'valida') out.push({ id: 'identity', label: v.simulated ? 'Identidad comprobada (simulada)' : 'Identidad comprobada', explain: 'Un proveedor ha comprobado su documento de identidad. En esta demo la comprobación es simulada.' });
  if (v.payout === 'valida') out.push({ id: 'payout', label: v.simulated ? 'Cobros configurados (simulado)' : 'Cobros configurados', explain: 'Tiene un método de cobro validado por el proveedor de pagos (simulado en la demo).' });
  return out;
}
export function publicProfile(db, p, { full = false } = {}) {
  const st = stats(db, p.id);
  const base = {
    id: p.id, firstName: p.firstName, lastInitial: p.lastInitial, displayName: proName(p), hue: p.hue, photo: p.photo || null,
    areas: p.areas.map((a) => ({ id: a, name: zoneById(a)?.name })), rateCents: p.rateCents, minDurationMin: p.minDurationMin,
    petsOk: p.petsOk, products: p.products, acceptsSeries: p.acceptsSeries, acceptsStable: p.acceptsStable, acceptsOneHour: p.acceptsOneHour,
    experienceYears: p.experienceYears, languages: p.languages, age: p.age, quote: p.quote, status: p.status,
    isNew: isNewProfile(db, p, st), stats: st, offers: p.services.map((x) => x.taskId), photos: (p.gallery || []).filter((g) => g.src).length, example: !!p.example, badges: badges(p),
  };
  if (!full) return base;
  return {
    ...base, howIWork: p.howIWork, bio: p.bio, joinedAt: p.joinedAt, references: p.references || [],
    services: p.services.map((s) => ({ ...s, name: taskById(s.taskId)?.name, includes: taskById(s.taskId)?.includes, excludes: taskById(s.taskId)?.excludes })),
    gallery: (p.gallery || []).filter((g) => g.src), bufferMin: p.bufferMin, minNoticeHours: p.minNoticeHours,
    weekly: p.weekly, cancellation: CONFIG.cancellation.text,
  };
}

function nextFreeSlot(db, p, now) {
  const today = localParts(now).date;
  for (let i = 0; i < 21; i++) {
    const date = addDays(today, i);
    for (const [a, b] of windowsFor(p, date)) {
      for (let s = a; s + p.minDurationMin <= b; s += 30) {
        const slot = { date, start: s, dur: p.minDurationMin };
        if (checkSlot(db, p, slot, { now }).ok) return { ...slot, until: b };
      }
    }
  }
  return null;
}

// Búsqueda con margen (franja horaria, varias fechas, «k de estos días»): elige para cada perfil
// la variante concreta que mejor le encaja. Primero un recuento barato (sin alternativas) y
// después el encaje completo de la elegida. La búsqueda del usuario no cambia.
function resolveSpecFor(db, p, spec, { tasks, now }) {
  if (!isFlexible(spec)) return spec;
  let best = null, bestOk = -1;
  for (const s of candidateSpecs(spec)) {
    const slots = expandSpec(s);
    if (!slots.length) continue;
    let ok = 0;
    for (const sl of slots) if (checkSlot(db, p, sl, { now, tasks }).ok) ok++;
    if (ok === slots.length) return s;
    if (ok > bestOk) { best = s; bestOk = ok; }
  }
  return best || candidateSpecs(spec, 1)[0];
}
// Precios de una búsqueda o un perfil con el mismo criterio que el presupuesto definitivo: solo la
// primera visita con una persona nueva lleva la comisión de primera visita; las demás, la de repetición.
// Es la única fuente para tarjetas, perfil y resumen: la interfaz no vuelve a calcular importes.
function planPrices(db, p, tasks, slots, clientId) {
  const first = firstVisitFor(db, clientId, p.id);
  const kind = slots.length > 1 ? 'series' : 'single';
  const durs = slots.length ? slots.map((s) => s.dur) : [Math.max(minFor(p, tasks), 120)];
  const list = durs.map((dur, i) => priceSlot(p, tasks, dur, { first: first && i === 0, kind: durs.length > 1 ? 'series' : 'single' }));
  const next = priceSlot(p, tasks, durs[0], { first: false, kind: 'series' });
  const sum = sumQuotes(list);
  const week = (from, to) => slots.length > 1 ? sumQuotes(list.filter((_, i) => slots[i].date >= from && slots[i].date < to)) : null;
  const mon = slots.length ? mondayOf(slots[0].date) : null;
  const w1 = mon && week(mon, addDays(mon, 7));
  const w2 = mon && week(addDays(mon, 7), addDays(mon, 14));
  return {
    first: list[0], totalCents: sum.total, list: slots.length ? list : [],
    view: {
      firstCents: list[0].total, nextCents: first ? next.total : list[0].total, isFirst: first, serviceCents: list[0].service, firstFeeCents: list[0].fee, nextFeeCents: next.fee,
      count: slots.length, totalCents: slots.length ? sum.total : null, totalServiceCents: slots.length ? sum.service : null, totalFeeCents: slots.length ? sum.fee : null,
      firstWeek: w1 && w1.count ? { cents: w1.total, count: w1.count } : null, laterWeek: w2 && w2.count ? { cents: w2.total, count: w2.count } : null, kind,
    },
  };
}
// Lo que ve un hogar de por qué no encaja una fecha: nunca a qué hora ni dónde está la otra visita.
const PUBLIC_REASON = { busy: () => 'Ese hueco ya está ocupado', travel: (r) => `No le daría tiempo a llegar desde otra visita. Podría empezar a partir de las ${fmtTime(r.earliest)}`, travel_next: (r) => `No le daría tiempo a llegar a su siguiente visita. Podría si terminas antes de las ${fmtTime(r.latestEnd)}` };
function publicReason(r) { return PUBLIC_REASON[r.code]?.(r) || r.text; }
function card(db, p, ctx, m) {
  const pub = publicProfile(db, p);
  const cov = coversZone(p, ctx.zoneId, ctx.radiusKm);
  const rate = rateFor(p, ctx.tasks);
  const slots = ctx.slots;
  const plan = planPrices(db, p, ctx.tasks, slots, ctx.clientId);
  const perVisit = plan.first;
  const okSlots = m ? m.per.filter((x) => x.ok) : [];
  const total = slots.length ? plan.totalCents : null;
  const why = [];
  if (m) why.push(m.okCount === m.total ? `Puede venir ${m.total === 1 ? 'en la fecha elegida' : `las ${m.total} fechas`}` : `Puede venir ${m.okCount} de ${m.total} fechas`);
  why.push(cov.inZone ? `Trabaja en ${zoneById(ctx.zoneId)?.name}` : `Su zona está a unos ${Math.round(cov.km * 10) / 10} km del centro de tu búsqueda`);
  why.push(`Ofrece ${ctx.tasks.map((t) => taskById(t)?.name.toLowerCase()).join(' y ')}`);
  if (pub.isNew) why.push('Es un perfil nuevo que cumple tus requisitos: le damos visibilidad');
  return {
    ...pub, rateCents: rate, perVisitCents: perVisit.total, perVisitDur: perVisit.durMin, totalCents: total, price: plan.view, zone: cov, coverage: m ? { ok: m.okCount, flex: m.flexCount, total: m.total } : null,
    next: !slots.length ? nextFreeSlot(db, p, ctx.now) : null,
    per: m ? m.per.map((x, i) => ({ date: x.date, start: x.start, dur: x.dur, ok: x.ok, reasons: x.reasons.map(publicReason), alt: x.alt ? { ...x.alt, totalCents: priceSlot(p, ctx.tasks, x.alt.dur, { first: plan.view.isFirst && i === 0, kind: plan.view.kind }).total } : null, withinFlex: x.withinFlex, totalCents: plan.list[i]?.total ?? priceSlot(p, ctx.tasks, x.dur, { first: plan.view.isFirst && i === 0, kind: plan.view.kind }).total })) : [],
    sentence: m && m.okCount < m.total ? changeSentence(p, m) : null, why, okDates: okSlots.length,
  };
}

function runSearch(db, body, now, clientId = null) {
  const zoneId = body.zoneId;
  if (!zoneById(zoneId)) fail(400, 'Elige una zona para buscar');
  const radiusKm = Number(body.radiusKm) || CONFIG.booking.defaultRadiusKm;
  const tasks = body.tasks?.length ? body.tasks : ['habitual'];
  const slots = expandSpec(body.spec);
  const f = body.filters || {};
  const ctx = { zoneId, radiusKm: f.radiusKm || radiusKm, tasks, slots, now, clientId };
  const flexMin = Number(body.flexMin) || 0;
  const flexible = isFlexible(body.spec);
  const evaluate = (filters) => {
    const exact = [], flex = [], partial = [];
    for (const p of db.profiles) {
      if (p.status !== 'published') continue;
      if (body.stable && !p.acceptsStable) continue;
      const cov = coversZone(p, zoneId, filters.radiusKm || radiusKm);
      if (!cov.ok) continue;
      if (!tasks.every((t) => p.services.some((s) => s.taskId === t))) continue;
      if (slots.length > 1 && !p.acceptsSeries) continue;
      const rate = rateFor(p, tasks);
      if (filters.maxRate && rate > filters.maxRate) continue;
      if (filters.products === 'profesional' && p.products !== 'profesional') continue;
      if (filters.pets && !p.petsOk) continue;
      if (filters.languages?.length && !filters.languages.every((l) => p.languages.includes(l))) continue;
      if (filters.minExp && !((p.experienceYears || 0) >= filters.minExp)) continue;
      if (filters.series && !p.acceptsSeries) continue;
      const st = stats(db, p.id);
      if (filters.minRating && !(st.avg >= filters.minRating)) continue;
      const pspec = flexible ? resolveSpecFor(db, p, body.spec, { tasks, now }) : body.spec;
      const pslots = flexible ? expandSpec(pspec) : slots;
      const m = pslots.length ? matchProfile(db, p, { slots: pslots, tasks, flexMin, now, zoneId }) : null;
      const c = card(db, p, { ...ctx, slots: pslots, radiusKm: filters.radiusKm || radiusKm }, m);
      c.spec = pspec || { type: 'none' };
      if (filters.maxVisit && c.perVisitCents > filters.maxVisit) continue;
      if (filters.minDur && minFor(p, tasks) > filters.minDur) continue;
      if (!m || m.okCount === m.total) exact.push(c);
      else if (flexMin && m.okCount + m.flexCount === m.total) flex.push(c);
      else if (!filters.fullSeries && (m.okCount > 0 || m.per.some((x) => x.alt))) partial.push(c);
    }
    return { exact, flex, partial };
  };
  const res = evaluate(f);
  const sorters = {
    recommended: (a, b) => (b.coverage ? b.coverage.ok / b.coverage.total : 1) - (a.coverage ? a.coverage.ok / a.coverage.total : 1) || (b.zone.inZone - a.zone.inZone) || (a.zone.km - b.zone.km) || (b.isNew - a.isNew) || ((b.stats.avg || 0) - (a.stats.avg || 0)),
    price: (a, b) => (a.totalCents ?? a.perVisitCents) - (b.totalCents ?? b.perVisitCents),
    distance: (a, b) => a.zone.km - b.zone.km,
    rating: (a, b) => (b.stats.avg || 0) - (a.stats.avg || 0) || b.stats.reviewCount - a.stats.reviewCount,
  };
  const sort = sorters[body.sort] || sorters.recommended;
  res.exact.sort(sort); res.flex.sort(sort); res.partial.sort((a, b) => (b.coverage?.ok || 0) - (a.coverage?.ok || 0) || sort(a, b));
  let empty = null;
  if (!res.exact.length && !body._inner) {
    const fkeys = Object.keys(f).filter((k) => f[k] && !(Array.isArray(f[k]) && !f[k].length));
    const causes = [];
    for (const k of fkeys) {
      const r = evaluate({ ...f, [k]: undefined });
      if (r.exact.length) causes.push({ filter: k, count: r.exact.length });
    }
    const actions = [];
    const spec = body.spec || {};
    const n = slots.length;
    if (spec.type === 'weekly' && spec.days?.length > 1) {
      let best = null;
      for (const d of spec.days) {
        const s2 = { ...spec, days: spec.days.filter((x) => x !== d) };
        const r = runSearchCount(db, { ...body, spec: s2, filters: {} }, now);
        if (r && (!best || r > best.count)) best = { count: r, spec: s2, label: `Ver quién puede ${spec.days.length - 1} días` };
      }
      if (best) actions.push(best);
    }
    // Como en el manual: «El viernes no hay huecos. ¿Probamos el sábado?»
    let nextDayName = null;
    if (spec.type === 'once' && spec.date && !spec.dates) {
      const s4 = { ...spec, date: addDays(spec.date, 1) };
      const r = runSearchCount(db, { ...body, spec: s4, filters: {} }, now);
      if (r) { nextDayName = dayNameByIdx(weekday(s4.date)); actions.push({ count: r, spec: s4, label: `Probar el ${nextDayName}` }); }
    }
    if (spec.type === 'once' || spec.type === 'weekly') {
      const s3 = spec.window ? { ...spec, window: { from: spec.window.from + 60, to: spec.window.to + 60 } } : { ...spec, start: (spec.start || 0) + 60 };
      const r = runSearchCount(db, { ...body, spec: s3, filters: {} }, now);
      if (r) actions.push({ count: r, spec: s3, label: 'Probar una hora más tarde' });
    }
    const daysTxt = spec.type === 'weekly' ? (spec.days?.length === 5 ? 'los cinco días' : `los ${spec.days?.length} días`) : 'esa fecha';
    empty = {
      title: causes.length ? 'Tus filtros dejan fuera a todo el mundo' : spec.type === 'once' && spec.date ? `El ${dayNameByIdx(weekday(spec.date))} no hay huecos. ¿Probamos ${nextDayName ? `el ${nextDayName}` : 'otro día'}?` : spec.type ? `Nadie cubre ${daysTxt} en este horario. ¿Probamos otro horario?` : 'Todavía no hay profesionales en esta zona',
      causes, actions, slots: n,
    };
  }
  // Coincidencias parciales por tareas: ofrecen parte de lo pedido y pueden venir. Nunca se mezclan
  // con las completas y la búsqueda no pierde tareas.
  let byTasks = [], budget = null;
  if (!body._inner) {
    if (tasks.length > 1) {
      for (const p of db.profiles) {
        if (p.status !== 'published') continue;
        const offered = tasks.filter((t) => p.services.some((s) => s.taskId === t));
        if (!offered.length || offered.length === tasks.length) continue;
        if (!coversZone(p, zoneId, f.radiusKm || radiusKm).ok) continue;
        if (slots.length > 1 && !p.acceptsSeries) continue;
        const pspec = flexible ? resolveSpecFor(db, p, body.spec, { tasks: offered, now }) : body.spec;
        const pslots = flexible ? expandSpec(pspec) : slots;
        const m = pslots.length ? matchProfile(db, p, { slots: pslots, tasks: offered, flexMin, now, zoneId }) : null;
        if (m && m.okCount !== m.total) continue;
        const c = card(db, p, { ...ctx, tasks: offered, slots: pslots }, m);
        c.spec = pspec || { type: 'none' };
        c.missing = tasks.filter((t) => !offered.includes(t));
        c.offered = offered;
        byTasks.push(c);
      }
      byTasks.sort((a, b) => a.missing.length - b.missing.length || (a.zone.km - b.zone.km));
      byTasks = byTasks.slice(0, 6);
    }
    if (f.maxRate) {
      const wider = evaluate({ ...f, maxRate: undefined }).exact.filter((c) => c.rateCents > f.maxRate);
      if (wider.length) budget = { count: wider.length, upToCents: Math.max(...wider.map((c) => c.rateCents)) };
    }
  }
  return { slots, exact: res.exact, flex: res.flex, partial: res.partial, byTasks, budget, total: res.exact.length, empty, zone: zoneById(zoneId), radiusKm };
}
function runSearchCount(db, body, now) {
  try { return runSearch(db, { ...body, _inner: true, filters: {} }, now).exact.length; } catch { return 0; }
}
// Evita recursión infinita en sugerencias
const _runSearch = runSearch;

function notify(db, now, userId, text, link, { kind = 'info', group = null, dedupe = null, cat = null } = {}) {
  if (dedupe && db.notifications.some((n) => n.dedupe === dedupe && n.userId === userId)) return;
  db.notifications.push({ id: uid('nt'), userId, text, link, kind, group, dedupe, read: false, at: now, cat: cat || notifCat(text, link) });
}
// Tipo de aviso para las preferencias: lo deduce del enlace y del texto.
const NOTIF_CATS = ['mensajes', 'recordatorios', 'visitas', 'solicitudes', 'cambios', 'pagos'];
function notifCat(text = '', link = '') {
  if (link.startsWith('/mensajes')) return 'mensajes';
  if (/cambio|horario|propone/i.test(text)) return 'cambios';
  if (/cobr|pag|transfer|saldo|recibo|reembols|devoluci/i.test(text) || /pagos|saldo|cobros|ingresos/.test(link)) return 'pagos';
  if (link.startsWith('/profesional/solicitudes') || /solicitud/i.test(text)) return 'solicitudes';
  return 'visitas';
}
// Texto para la pantalla de bloqueo: sin nombres, importes ni direcciones salvo que la persona lo elija.
const LOCK_TEXT = { recordatorios: 'Tienes un recordatorio', mensajes: 'Tienes un mensaje nuevo', visitas: 'Hay novedades en una visita', solicitudes: 'Tienes una solicitud nueva', cambios: 'Hay un cambio de horario por revisar', pagos: 'Hay novedades en tus pagos' };
const DEFAULT_PREFS = { cats: { mensajes: true, recordatorios: true, visitas: true, solicitudes: true, cambios: true, pagos: true }, quiet: { enabled: true, from: 22 * 60, to: 8 * 60 }, lockDetail: false };
const prefsOf = (u) => ({ ...DEFAULT_PREFS, ...(u.prefs || {}), cats: { ...DEFAULT_PREFS.cats, ...(u.prefs?.cats || {}) }, quiet: { ...DEFAULT_PREFS.quiet, ...(u.prefs?.quiet || {}) } });
const inQuiet = (q, min) => q.enabled && (q.from < q.to ? min >= q.from && min < q.to : min >= q.from || min < q.to);
function sysMessage(db, now, convId, text, extra = {}) {
  if (!convId) return;
  db.messages.push({ id: uid('msg'), convId, senderId: 'system', text, kind: 'system', at: now, ...extra });
}
function ensureConversation(db, now, clientId, profile) {
  let c = db.conversations.find((x) => x.clientId === clientId && x.profileId === profile.id);
  if (!c) {
    c = { id: uid('cv'), clientId, proUserId: profile.userId, profileId: profile.id, createdAt: now, lastRead: {}, blockedBy: [] };
    db.conversations.push(c);
  }
  return c;
}

function canSeeRequest(db, user, r) {
  return user && (r.clientId === user.id || r.proUserId === user.id || user.roles.includes('support'));
}
function roleIn(user, r) {
  if (r.clientId === user.id) return 'client';
  if (r.proUserId === user.id) return 'pro';
  return null;
}
function versionOf(r, v = r.currentVersion) { return r.versions.find((x) => x.v === v); }
// Una versión de propuesta: fechas y precio de cada una con la tarifa guardada en la reserva.
// La comisión de captación se estima solo en la primera fecha y solo si es una relación nueva.
function makeVersion(db, now, r, profile, tasks, slots, v, by, note = '', terms = {}) {
  const first = firstVisitFor(db, r.clientId, profile.id, r.id);
  const overrides = {};
  if (terms.rateCents) overrides.rateCents = terms.rateCents;
  if (terms.fixedCents) overrides.fixedCents = terms.fixedCents;
  if (terms.supplementCents != null) overrides.supplementCents = terms.supplementCents;
  const priced = slots.map((s, i) => ({ date: s.date, start: s.start, dur: s.dur, breakdown: priceFor(db, now, { r, profile, tasks, dur: s.dur, first: first && i === 0, kind: slots.length > 1 ? 'series' : 'single', overrides: { ...overrides, discount: i === 0 || r.promoEach ? r.promoDiscount || null : null } }) }));
  const sum = sumQuotes(priced.map((s) => s.breakdown));
  return { v, slots: priced, totalCents: sum.total, proTotalCents: sum.proReceives, serviceCents: sum.service, feeCents: sum.fee, minutes: sum.minutes, by, at: now, note, terms, acquisitionEstimated: first, expiresAt: null };
}
// Plazo para responder a una solicitud o propuesta: el habitual (p. ej. 24 h), pero nunca después del
// inicio de la primera visita. Deja como mínimo un margen antes de empezar (la mitad del tiempo que
// falta, hasta 2 h) para que quien la recibe pueda organizarse o el hogar buscar a otra persona.
function answerBy(now, slots, hours) {
  const normal = now + hours * 3600000;
  const firstMs = slots?.length ? Math.min(...slots.map((s) => localToMs(s.date, s.start))) : Infinity;
  if (!Number.isFinite(firstMs)) return normal;
  const lead = Math.min(2 * 3600000, Math.max(0, (firstMs - now) / 2));
  return Math.max(now, Math.min(normal, firstMs - lead));
}
function answerText(now, at, who) {
  const p = localParts(at), today = localParts(now).date;
  const day = p.date === today ? 'hoy' : p.date === addDays(today, 1) ? 'mañana' : `el ${fmtDayNum(p.date).toLowerCase()}`;
  return `${who} tiene hasta ${day} a las ${fmtTime(p.min)} para responder.`;
}
function setStatus(r, status, by, now, note = '') {
  r.status = status;
  r.history.push({ status, at: now, by, note });
}

// La dirección se ve desde que la visita está confirmada: hay que poder organizar el trayecto. Cómo entrar
// (portero, llaves…) solo desde el día antes. Las dos cosas dejan de verse 12 h después de la última visita.
const HOME_AFTER = 12 * 3600000, ACCESS_BEFORE = 24 * 3600000;
function homeVisibleToPro(db, user, home, now, before = Infinity) {
  return db.visits.some((v) => v.homeId === home.id && v.proUserId === user.id && ACTIVE_VISIT.has(v.status) && localToMs(v.date, v.start) - now <= before && now <= localToMs(v.date, v.start + v.dur) + HOME_AFTER);
}
const HOME_KINDS = { casa: 'Casa', turistico: 'Piso turístico', local: 'Local', oficina: 'Oficina' };
function homeView(db, user, homeId, now) {
  const h = db.homes.find((x) => x.id === homeId);
  if (!h) return null;
  const z = zoneById(h.zoneId);
  const pub = { id: h.id, zone: z?.name || h.town, lift: h.lift, pets: h.pets, products: h.products, alias: null, kind: h.kind || 'casa', kindText: HOME_KINDS[h.kind || 'casa'] };
  if (h.userId === user.id) return { ...h, zone: z?.name || h.town };
  if (homeVisibleToPro(db, user, h, now)) {
    const near = homeVisibleToPro(db, user, h, now, ACCESS_BEFORE);
    return { ...pub, address: h.address, floor: h.floor || '', cp: h.cp, town: h.town || '', addressVisible: true, access: near ? h.access : undefined, notes: near ? h.notes : undefined, accessLater: !near && !!(h.access || h.notes) };
  }
  return { ...pub, addressVisible: false, addressHint: 'Verás la dirección cuando la visita esté confirmada.' };
}

// ───────────────────────── economía: tarifas, preautorizaciones, cobros y saldo ─────────────────────────
// Todo importe se calcula aquí, en servidor, con la versión de tarifa que guarda cada reserva.
const prov = (db) => simulatedProvider(db);
const tariffSnap = (db, now) => snapshot(activeTariff(db, now));
// Pago directo: entre dos personas conectadas, o en un servidor sin tarjetas, Chachat no cobra nada a nadie.
// Se acuerdan las visitas y se anota lo que se paga (efectivo, Bizum o transferencia).
const directTariff = () => snapshot({ id: null, version: 0, name: DIRECT_TARIFF.name, scenario: 'directo', params: DIRECT_TARIFF });
const isDirect = (db, clientId, profileId) => !demoAllowed() || !!linkFor(db, clientId, profileId);
// ¿Trabaja allí? Con alguien conectado ya lo han hablado entre los dos.
const covers = (db, p, clientId, zoneId) => !!linkFor(db, clientId, p.id) || coversZone(p, zoneId, p.radiusKm || 2).ok;
const reqParams = (db, r, now) => (r?.tariff || tariffSnap(db, now)).params;
const sched = (db, r, now) => reqParams(db, r, now).schedule;

function relationship(db, clientId, profileId) {
  db.relationships = db.relationships || {};
  const k = `${clientId}:${profileId}`;
  return (db.relationships[k] ||= { key: k, clientId, profileId, acquisitionVisitId: null, acquisitionReleased: [], completedVisits: 0, firstAt: null, lastAt: null });
}
// ¿La siguiente visita cobrada con esta persona sería la primera válida?
const isFirstWithClient = (db, clientId, profileId) => !relationship(db, clientId, profileId).acquisitionVisitId;
// ¿La próxima visita que se presupueste será la primera con esta persona? No lo es si ya hay una
// visita cobrada (captación) ni si ya hay otra reserva aceptada en curso con ella. Una cancelación no
// hace perder la condición de primera visita.
function firstVisitFor(db, clientId, profileId, excludeReqId = null) {
  if (!clientId || clientId === '_anon' || clientId === '_') return true;
  return isFirstWithClient(db, clientId, profileId) && !db.requests.some((x) => x.id !== excludeReqId && x.clientId === clientId && x.profileId === profileId && x.status === 'aceptada' && db.visits.some((vv) => vv.requestId === x.id && ACTIVE_VISIT.has(vv.status)));
}

// Nivel profesional calculado con la trayectoria real y las reglas de la tarifa vigente.
function levelInfo(db, p, now) {
  const t = activeTariff(db, now);
  const st = stats(db, p.id);
  const s = {
    completedVisits: st.completedVisits, avgRating: st.avg == null ? null : Math.round(st.avg * 100) / 100, distinctClients: st.households, repeatClients: st.repeatHouseholds,
    monthsActive: p.joinedAt ? Math.max(0, Math.floor((now - p.joinedAt) / (30.44 * 86400000))) : 0,
    confirmedIncidents: db.incidents.filter((i) => i.resolution?.faultPro && i.proUserId === p.userId).length,
  };
  const comp = computeLevel(t.params.levelRules, s);
  const level = p.levelOverride?.level || comp.level;
  return { ...comp, level, computed: comp.level, override: p.levelOverride || null, stats: s, tariff: t };
}
function refreshLevel(db, p, now) {
  const li = levelInfo(db, p, now);
  if (p.level !== li.level) {
    (p.levelHistory = p.levelHistory || []).push({ from: p.level || null, to: li.level, at: now, reason: li.override ? 'Revisión manual' : 'Cálculo automático' });
    if (p.level) notify(db, now, p.userId, `Tu nivel en Chachat ahora es ${LEVEL_LABEL[li.level]}. Las nuevas reservas usarán sus condiciones.`, '/profesional/nivel', {});
    p.level = li.level;
  }
  return li;
}

// Precio de una fecha para una reserva concreta, con su tarifa guardada.
function priceFor(db, now, { r, profile, tasks, dur, first = false, kind, overrides = {} }) {
  const params = reqParams(db, r, now);
  return priceSlot(profile, tasks, dur, { params, level: r?.level || profile.level || 'bronce', first, kind: kind || r?.kind || 'single', ...overrides });
}

// ── Promociones (desactivadas salvo aprobación expresa)
function promoFor(db, now, code, { clientId, serviceCents }) {
  if (!code) return null;
  const t = activeTariff(db, now);
  const pr = (db.promotions || []).find((x) => x.code.toUpperCase() === String(code).trim().toUpperCase());
  if (!pr) fail(400, 'Ese código no existe', { field: 'promo' });
  if (!t.params.promotionsEnabled) fail(409, 'Las promociones no están activas ahora mismo', { field: 'promo' });
  if (pr.status !== 'activa') fail(409, 'Este código no está activo', { field: 'promo' });
  if (isProduction() && !pr.approvedAt) fail(409, 'Este código no está disponible', { field: 'promo' });
  if ((pr.startsAt && now < pr.startsAt) || (pr.endsAt && now > pr.endsAt)) fail(409, 'Este código está fuera de fechas', { field: 'promo' });
  if (pr.maxUses && pr.uses >= pr.maxUses) fail(409, 'Este código ya se ha agotado', { field: 'promo' });
  if (pr.budgetCents && pr.usedCents >= pr.budgetCents) fail(409, 'Este código ya se ha agotado', { field: 'promo' });
  const mine = (pr.usedBy || []).filter((x) => x === clientId).length + db.requests.filter((r) => r.clientId === clientId && r.promo?.id === pr.id && ['enviada', 'contrapropuesta', 'pendiente_pago'].includes(r.status)).length;
  if (pr.perClient && mine >= pr.perClient) fail(409, 'Ya has usado este código', { field: 'promo' });
  if (pr.firstBookingOnly && db.requests.some((r) => r.clientId === clientId && r.status === 'aceptada')) fail(409, 'Este código es solo para tu primera reserva', { field: 'promo' });
  if (pr.minCents && serviceCents < pr.minCents) fail(409, `Este código necesita un importe mínimo de ${fmtMoney(pr.minCents)}`, { field: 'promo' });
  if (pr.fundedBy !== 'platform' && !(pr.proOptIn || []).length) fail(409, 'Este código no está disponible con esta persona', { field: 'promo' });
  let cents = pr.type === 'pct' ? Math.round((serviceCents * pr.value) / 100) : pr.value;
  if (pr.budgetCents) cents = Math.min(cents, pr.budgetCents - pr.usedCents);
  return { cents, fundedBy: pr.fundedBy, proSharePct: pr.proSharePct ?? 50, code: pr.code, promoId: pr.id };
}

// ── Pagos: preautorización, autenticación, captura, anulación y devolución
function newPayment(db, now, { r, visit = null, amount, kind = 'visita' }) {
  const pm = db.payMethods.find((m) => m.id === r.payMethodId);
  const pay = {
    id: uid('pay'), ref: ref('PAG'), kind, visitId: visit?.id || null, requestId: r.id, userId: r.clientId, proUserId: r.proUserId,
    amountCents: amount, authorizedCents: 0, capturedCents: 0, refundedCents: 0, status: 'pendiente', providerRef: null, provider: prov(db).name,
    methodId: pm?.id || null, methodMasked: pm ? `${pm.label} •••• ${pm.last4}` : null, attempt: 0, events: [{ type: 'creado', at: now, amount }], createdAt: now,
  };
  db.payments.push(pay);
  if (visit) visit.paymentId = pay.id;
  return pay;
}
function applyIntent(pay, res, now) {
  pay.providerRef = res.id;
  pay.checking = false;
  if (res.status === 'requires_capture') { pay.status = 'autorizado'; pay.authorizedCents = res.capturable; pay.authorizedAt = now; }
  else if (res.status === 'requires_action') pay.status = 'requiere_accion';
  else if (res.status === 'processing') { pay.status = 'sin_iniciar'; pay.checking = true; }
  else if (res.status === 'failed') { pay.status = 'fallido'; pay.declineCode = res.declineCode; }
  pay.events.push({ type: { autorizado: 'preautorizado', requiere_accion: 'autenticacion_requerida', sin_iniciar: 'enviado_al_proveedor', fallido: res.declineCode === 'insufficient_funds' ? 'rechazado_fondos' : 'rechazado' }[pay.status] || pay.status, at: now, amount: pay.amountCents });
}
function authorizePayment(db, now, pay) {
  const pm = db.payMethods.find((m) => m.id === pay.methodId);
  if (!pm) { pay.status = 'requiere_accion'; pay.events.push({ type: 'falta_metodo', at: now }); return pay; }
  const res = prov(db).authorize(now, { amountCents: pay.amountCents, last4: pm.last4, idemKey: `auth:${pay.id}:${pay.attempt}`, metadata: { paymentId: pay.id } });
  applyIntent(pay, res, now);
  return pay;
}
function voidPayment(db, now, pay, reason) {
  if (!pay || ['anulado', 'cobrado', 'reembolsado', 'reembolsado_parcial', 'fallido', 'caducado'].includes(pay.status)) return pay;
  if (pay.providerRef) prov(db).cancel(now, pay.providerRef);
  pay.status = 'anulado'; pay.authorizedCents = 0; pay.checking = false;
  pay.events.push({ type: 'preautorizacion_anulada', at: now, note: reason });
  return pay;
}
// Pago agrupado (cada semana o cada mes): las visitas no se retienen una a una antes de ir; al terminar
// quedan «pendientes del periodo» y, el día acordado, se cobran juntas las visitas hechas. Cada visita
// conserva su propio pago, recibo y asiento contable, así que nada se cuenta dos veces.
const grouped = (r) => !!r && ['semana', 'quincena', 'mes'].includes(r.payPlan);
function periodEnd(r, date) {
  if (r.payPlan === 'mes') { const [y, m] = date.split('-').map(Number); return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10); }
  const wd = weekday(date); // 1 lunes … 7 domingo; se paga el viernes (5) de esa semana o el siguiente
  const friday = addDays(date, wd <= 5 ? 5 - wd : 12 - wd);
  // Cada dos semanas: viernes alternos, los mismos para todas las visitas de la pareja aunque se organicen semana a semana.
  const odd = Math.round((Date.parse(`${friday}T12:00:00Z`) - Date.parse('1970-01-02T12:00:00Z')) / (7 * 86400000)) % 2;
  return r.payPlan === 'quincena' && odd ? addDays(friday, 7) : friday;
}
const PERIOD_NAME = { semana: 'de la semana', quincena: 'de las dos semanas', mes: 'del mes' };
const PERIOD_CHARGE_MIN = 20 * 60; // el día de pago, a las 20:00
function closeGroupedVisit(db, now, v, r, by) {
  v.status = 'completada'; v.completedAt = now;
  v.billing = 'pendiente_periodo'; v.periodEnd = periodEnd(r, v.date);
  v.events.push({ type: 'completada', at: now, by, note: `Se cobra con el periodo que termina el ${v.periodEnd}` });
  notify(db, now, v.proUserId, `Visita del ${fmtDayNum(v.date).toLowerCase()} hecha · se cobra junto con las demás el ${fmtDayNum(v.periodEnd).toLowerCase()}`, `/relacion/${r.clientId}~${r.profileId}`, { group: r.id });
}
// Cobra, una sola vez, las visitas hechas cuyo periodo ha terminado. Idempotente: una visita cobrada
// (o con un pago en curso) no vuelve a entrar.
function chargeDuePeriods(db, now) {
  const due = db.visits.filter((v) => v.billing === 'pendiente_periodo' && v.cash?.status !== 'declarado' && now >= localToMs(v.periodEnd, PERIOD_CHARGE_MIN));
  const batches = new Map();
  for (const v of due) { const q = db.requests.find((x) => x.id === v.requestId); const k = `${v.clientId}~${v.profileId}|${q?.payPlan}|${q?.payMethodId}|${v.periodEnd}`; (batches.get(k) || batches.set(k, []).get(k)).push(v); }
  for (const [k, list] of batches) {
    const r = db.requests.find((x) => x.id === list[0].requestId);
    if (!r) continue;
    let failed = 0, charged = 0, cents = 0;
    for (const v of list) {
      const rv = db.requests.find((x) => x.id === v.requestId) || r;
      const pay = newPayment(db, now, { r: rv, visit: v, amount: v.breakdown.total });
      pay.batchKey = k;
      authorizePayment(db, now, pay);
      if (pay.status === 'autorizado') { try { settleVisit(db, now, v, 'sistema'); v.billing = 'cobrado'; charged++; cents += v.breakdown.total; continue; } catch {} }
      v.billing = 'fallido'; failed++;
    }
    const n = list.length;
    const chat = convOf(db, r.clientId, r.profileId);
    if (chat) db.messages.push({ id: uid('msg'), convId: chat.id, senderId: 'system', kind: 'period', visitIds: list.map((v) => v.id), periodEnd: list[0].periodEnd, plan: r.payPlan, text: `Pago ${PERIOD_NAME[r.payPlan]}`, at: now });
    if (charged) {
      notify(db, now, r.clientId, `Pago ${PERIOD_NAME[r.payPlan]} con ${proName(profileOf(db, r.profileId))}: ${n === 1 ? '1 visita' : `${n} visitas`} · ${fmtMoney(cents)}. Tienes los recibos en Pagos y recibos.`, '/cuenta/pagos', { group: r.id });
      notify(db, now, r.proUserId, `Cobrado el pago ${PERIOD_NAME[r.payPlan]} de ${firstName(db, r.clientId)}: ${charged} ${charged === 1 ? 'visita' : 'visitas'}`, '/profesional/saldo', { group: r.id });
    }
    if (failed) {
      notify(db, now, r.clientId, 'No hemos podido completar el pago. Puedes revisar tu método de pago para solucionarlo. No se ha cobrado nada de esas visitas.', '/cuenta/pagos', { kind: 'action', group: r.id });
      notify(db, now, r.proUserId, `El pago de ${failed === 1 ? 'una visita' : `${failed} visitas`} de ${firstName(db, r.clientId)} no se ha podido cobrar todavía. Aún no es dinero tuyo; te avisamos cuando se cobre.`, `/relacion/${r.clientId}~${r.profileId}`, { group: r.id });
    }
  }
  // Un pago agrupado que falló y luego se ha autorizado (método cambiado o reintento) se cobra ya.
  for (const v of db.visits.filter((x) => x.billing === 'fallido')) {
    const pay = db.payments.find((p) => p.id === v.paymentId);
    if (pay?.status === 'autorizado') { try { settleVisit(db, now, v, 'sistema'); v.billing = 'cobrado'; } catch {} }
  }
}

// Visita de pago directo: queda hecha y «por pagar» hasta que se anote el pago. Aquí no se cobra nada.
function closeDirectVisit(db, now, v, r, by) {
  v.status = 'completada'; v.completedAt = now;
  if (v.cash?.status !== 'confirmado') v.billing = 'directo';
  v.periodEnd = grouped(r) ? periodEnd(r, v.date) : v.date;
  v.events.push({ type: 'completada', at: now, by });
}
// Prepara el pago de una visita confirmada (retención). Idempotente.
function authorizeVisit(db, now, visit, r) {
  if (r.direct) return { status: 'directo' };
  if (grouped(r)) return { status: 'agrupado' };
  if (visit.paymentId) {
    const p0 = db.payments.find((p) => p.id === visit.paymentId);
    if (p0 && !['anulado', 'caducado'].includes(p0.status)) return p0;
  }
  const pay = newPayment(db, now, { r, visit, amount: visit.breakdown.total });
  authorizePayment(db, now, pay);
  if (pay.status === 'requiere_accion' || pay.status === 'fallido') notify(db, now, r.clientId, pay.status === 'fallido' ? 'No se ha podido preautorizar el importe de tu visita. No se ha hecho ningún cargo. Revisa tu método de pago.' : 'Tu banco pide que confirmes el pago de tu próxima visita', `/reservas/${r.id}`, { kind: 'action', group: r.id });
  return pay;
}

const ledgerRefs = (db, pay, v) => ({ paymentId: pay.id, visitId: v?.id || pay.visitId, requestId: pay.requestId, clientId: pay.userId, proUserId: pay.proUserId, zoneId: db.requests.find((r) => r.id === pay.requestId)?.zoneId || null });
function captureLines(b, proUserId) {
  return [
    { account: 'cash:provider', cents: b.total }, { account: 'exp:promotions', cents: b.discountPlatformCents || 0 },
    { account: `pro:${proUserId}:pending`, cents: -b.proReceives }, { account: 'rev:client_fee', cents: -b.fee }, { account: 'rev:commission', cents: -b.commission },
    { account: 'rev:acquisition', cents: -b.acquisition }, { account: 'tax:payable', cents: -((b.feeTax || 0) + (b.commissionTax || 0)) },
  ];
}
// Quita dinero de quien presta el servicio: primero de lo pendiente/retenido de esa visita, luego de su
// saldo disponible y, si no alcanza, queda como saldo negativo (a compensar con futuros cobros).
function debitProLines(db, proUserId, cents, earning) {
  const lines = [];
  let left = cents;
  const take = (acct, max) => { const t = Math.max(0, Math.min(left, max)); if (t) { lines.push({ account: `pro:${proUserId}:${acct}`, cents: t }); left -= t; } return t; };
  if (earning) {
    const bucket = earning.status === 'retenido' ? 'held' : earning.status === 'disponible' ? 'available' : earning.status === 'pendiente' ? 'pending' : null;
    if (bucket) { const t = take(bucket, Math.min(earning.amountCents, balance(db, `pro:${proUserId}:${bucket}`))); earning.amountCents -= t; }
  }
  take('available', balance(db, `pro:${proUserId}:available`));
  if (left) lines.push({ account: `pro:${proUserId}:receivable`, cents: left });
  return lines;
}

function earningFor(db, v, pay) { return db.payouts.find((x) => x.paymentId === pay.id) || db.payouts.find((x) => x.visitId === v?.id && x.kind !== 'compensacion'); }

// Cobro definitivo de una visita: aquí se decide la comisión de captación.
// Pago en efectivo. Se anota, no pasa por Chachat y nunca es saldo que se pueda enviar al banco. Cuenta como
// cobrado solo cuando lo dice quien lo recibe; mientras lo dice solo el hogar, la tarjeta no se cobra.
const HOW = { efectivo: 'en efectivo', bizum: 'por Bizum', transferencia: 'por transferencia' };
const howText = (x) => HOW[x] || HOW.efectivo;
const cashOpen = (db, v) => {
  if (v.historical || v.cash?.status === 'confirmado' || openIncidentOn(db, v.id)) return false;
  if (!(v.status === 'pendiente_cierre' || (v.status === 'completada' && ['pendiente_periodo', 'fallido', 'directo'].includes(v.billing)))) return false;
  const pay = v.paymentId && db.payments.find((p) => p.id === v.paymentId);
  return !pay || !(pay.status === 'cobrado' || pay.status.startsWith('reembolsado'));
};
function confirmCash(db, now, v, cents, by, how = null) {
  const pay = v.paymentId && db.payments.find((p) => p.id === v.paymentId);
  if (pay) voidPayment(db, now, pay, 'pagado en efectivo');
  const rel = relationship(db, v.clientId, v.profileId);
  if (!rel.acquisitionVisitId) { rel.acquisitionVisitId = v.id; rel.firstAt = rel.firstAt || now; }
  rel.completedVisits += 1; rel.lastAt = now;
  v.cash = { ...(v.cash || {}), status: 'confirmado', cents, confirmedAt: now, ...(how ? { how } : {}) };
  v.billing = 'efectivo';
  if (v.status !== 'completada') { v.status = 'completada'; v.completedAt = now; }
  v.events.push({ type: 'efectivo', at: now, by, note: fmtMoney(cents) });
  const p = profileOf(db, v.profileId);
  if (p) refreshLevel(db, p, now);
}
function settleVisit(db, now, v, by) {
  if (v.direct) fail(409, 'Esta visita se paga directamente: anota el pago', { code: 'direct' });
  if (v.cash?.status === 'declarado') fail(409, 'Falta que confirme el efectivo. Mientras tanto, no se cobra la tarjeta.', { code: 'cash_pending' });
  if (v.cash?.status === 'confirmado') fail(409, 'Esta visita ya está pagada en efectivo', { code: 'cash_paid' });
  const pay = db.payments.find((p) => p.id === v.paymentId);
  if (!pay) fail(402, 'Esta visita no tiene un pago preparado');
  if (pay.status === 'cobrado' || pay.status.startsWith('reembolsado')) return pay;
  if (pay.status !== 'autorizado') fail(402, pay.status === 'requiere_accion' ? 'Falta completar la autenticación del pago' : pay.status === 'fallido' ? 'El pago falló. No se ha cobrado nada. Cambia de método y vuelve a intentarlo.' : 'Estamos comprobando el pago');
  const r = db.requests.find((x) => x.id === v.requestId);
  const params = reqParams(db, r, now);
  const rel = relationship(db, v.clientId, v.profileId);
  const first = !rel.acquisitionVisitId || rel.acquisitionVisitId === v.id;
  const b = requote(params, v.breakdown, { durMin: v.dur, first });
  if (b.total > pay.authorizedCents) {
    const inc = prov(db).increment(now, pay.providerRef, b.total);
    if (!inc.ok) fail(402, 'El importe supera lo preautorizado. Hay que volver a autorizar el pago.');
    pay.authorizedCents = b.total;
  }
  const res = prov(db).capture(now, pay.providerRef, b.total, `cap:${pay.id}`);
  if (res.error) fail(402, 'El proveedor de pagos no ha podido completar el cobro. No se ha cobrado nada.');
  if (first) { rel.acquisitionVisitId = v.id; rel.firstAt = rel.firstAt || now; }
  rel.completedVisits += 1; rel.lastAt = now;
  v.breakdown = b;
  pay.amountCents = b.total; pay.capturedCents = b.total; pay.status = 'cobrado'; pay.capturedAt = now;
  pay.events.push({ type: 'cobrado', at: now, amount: b.total, by });
  post(db, { key: `capture:${pay.id}`, at: now, kind: 'cobro', memo: `Cobro visita ${v.date}`, refs: ledgerRefs(db, pay, v), lines: captureLines(b, v.proUserId) });
  const hold = params.schedule.holdHours * 3600000;
  db.payouts.push({ id: uid('po'), kind: 'visita', visitId: v.id, paymentId: pay.id, proUserId: v.proUserId, grossCents: b.service, feesCents: b.commissionTotal, commissionCents: b.commission, acquisitionCents: b.acquisition, adjustments: [], amountCents: b.proReceives, status: 'pendiente', availableAt: v.finishedAt ? v.finishedAt + hold : null, history: [{ status: 'pendiente', at: now }] });
  if (b.inputs?.discount?.promoId) { const pr = (db.promotions || []).find((x) => x.id === b.inputs.discount.promoId); if (pr) { pr.usedCents += b.discount; pr.uses += 1; (pr.usedBy = pr.usedBy || []).push(v.clientId); } }
  makeReceipt(db, now, v, pay, r);
  const p = profileOf(db, v.profileId);
  if (p) refreshLevel(db, p, now);
  return pay;
}
function makeReceipt(db, now, v, pay, r, { kind = 'servicio', cancel = null } = {}) {
  const p = profileOf(db, v.profileId);
  const rc = {
    id: uid('rc'), ref: `CH-${localParts(now).date.slice(0, 4)}-${String(db.receipts.length + 1).padStart(6, '0')}`, kind, paymentId: pay.id, visitId: v.id, requestId: v.requestId,
    clientId: v.clientId, clientName: userOf(db, v.clientId)?.name, proName: proName(p), issuer: CONFIG.brand.issuer, issuedAt: now,
    service: (r?.tasks || ['habitual']).map((t) => taskById(t)?.name).join(', '), date: v.date, start: v.start, dur: v.dur,
    rateCents: v.breakdown.rateCents, extras: v.extensions?.filter((e) => e.status === 'aceptada').map((e) => ({ label: `Tiempo adicional ${e.minutes} min`, cents: e.priceDelta })) || [],
    breakdown: clientView(v.breakdown), cancel, totalCents: pay.capturedCents, methodMasked: pay.methodMasked, status: 'cobrado', test: prov(db).name === 'simulado', refunds: [],
    tariff: r?.tariff ? { version: r.tariff.version, name: r.tariff.name } : null,
    notice: 'Justificante de pago. No es una factura. El servicio lo presta quien presta el servicio; Chachat actúa como intermediario y cobra los gastos de gestión indicados.',
  };
  db.receipts.push(rc);
  pay.receiptId = rc.id;
  notify(db, now, v.clientId, kind === 'cancelacion' ? 'Tienes disponible el justificante de la cancelación' : 'Ya puedes descargar tu justificante de pago', `/cuenta/pagos/${rc.id}`, { group: v.requestId });
  return rc;
}

// Devolución de un pago cobrado. Reparte la devolución entre quien presta el servicio y Chachat en la
// misma proporción del cobro, salvo que se indique otro reparto.
function refundPayment(db, now, pay, amount, { reason = '', by = 'sistema', key } = {}) {
  amount = Math.round(amount);
  const max = pay.capturedCents - pay.refundedCents;
  if (!(amount > 0) || amount > max) fail(400, `El importe debe estar entre 0,01 € y ${fmtMoney(max)}`);
  const lkey = key || `refund:${pay.id}:${pay.refundedCents}:${amount}`;
  if (db.ledgerKeys?.[lkey]) return pay;
  const res = prov(db).refund(now, pay.providerRef, amount, lkey);
  if (res.error) fail(409, 'El proveedor no permite esta devolución');
  const v = db.visits.find((x) => x.id === pay.visitId);
  const earning = earningFor(db, v, pay);
  const BASE = ['cobro', 'anulacion_cobro', 'cobro_cancelacion'];
  const mine = (db.ledger || []).filter((e) => e.refs.paymentId === pay.id && BASE.includes(e.kind));
  const net = {};
  for (const e of mine) net[e.account] = (net[e.account] || 0) + e.cents;
  const recognized = net['cash:provider'] || pay.capturedCents;
  const f = amount / recognized;
  const lines = [{ account: 'cash:provider', cents: -amount }];
  for (const [acct, cents] of Object.entries(net)) {
    if (acct === 'cash:provider' || acct.startsWith('pro:') || !cents) continue;
    lines.push({ account: acct, cents: -Math.round(cents * f) });
  }
  const rest = -lines.reduce((a, l) => a + l.cents, 0);
  lines.push(...debitProLines(db, pay.proUserId, rest, earning));
  post(db, { key: lkey, at: now, kind: 'devolucion', memo: reason, refs: ledgerRefs(db, pay, v), lines });
  pay.refundedCents += amount;
  pay.status = pay.refundedCents >= pay.capturedCents ? 'reembolsado' : 'reembolsado_parcial';
  pay.events.push({ type: 'devolucion_solicitada', at: now, amount, by, reason });
  if (earning) earning.adjustments.push({ amountCents: -rest, reason: 'Devolución al cliente', at: now });
  const rc = db.receipts.find((x) => x.paymentId === pay.id);
  if (rc) rc.refunds.push({ ref: ref('DEV'), amountCents: amount, at: now, reason, status: 'solicitada al proveedor', estimate: '3 a 8 días hábiles según tu banco' });
  // Si la visita reembolsada era la que llevaba la captación, la captación se devuelve con ella.
  if (v && pay.refundedCents >= pay.capturedCents) {
    const rel = relationship(db, v.clientId, v.profileId);
    if (rel.acquisitionVisitId === v.id) rel.acquisitionRefunded = true;
  }
  return pay;
}

// Cobra la compensación por cancelación a partir de la retención existente.
function chargeCancellation(db, now, v, pay, cq) {
  const r = db.requests.find((x) => x.id === v.requestId);
  if (!cq.chargeCents) {
    if (pay.status === 'cobrado') {
      refundPayment(db, now, pay, pay.capturedCents - pay.refundedCents, { reason: cq.rule, key: `refund-cancel:${pay.id}` });
      const rel = relationship(db, v.clientId, v.profileId);
      if (rel.acquisitionVisitId === v.id) { rel.acquisitionVisitId = null; rel.acquisitionReleased.push(v.id); rel.completedVisits = Math.max(0, rel.completedVisits - 1); }
      const e = earningFor(db, v, pay); if (e) { e.status = 'anulado'; e.history.push({ status: 'anulado', at: now }); }
    } else voidPayment(db, now, pay, 'cancelación sin coste');
    return { charged: 0 };
  }
  if (pay.status === 'autorizado') {
    const res = prov(db).capture(now, pay.providerRef, cq.chargeCents, `cap:${pay.id}`);
    if (res.error) fail(402, 'No se ha podido cobrar la compensación');
  } else if (pay.status === 'cobrado') {
    // Ya estaba cobrado (cobro al aceptar): se devuelve todo y se reconoce solo la compensación.
    const full = pay.capturedCents;
    const back = full - cq.chargeCents;
    const earning = earningFor(db, v, pay);
    const rev = (db.ledger || []).filter((e) => e.refs.paymentId === pay.id && e.kind === 'cobro');
    const lines = rev.filter((e) => !e.account.startsWith('pro:')).map((e) => ({ account: e.account, cents: -e.cents }));
    lines.push(...debitProLines(db, v.proUserId, rev.filter((e) => e.account.startsWith('pro:')).reduce((a, e) => a - e.cents, 0), earning));
    post(db, { key: `cancel-reverse:${pay.id}`, at: now, kind: 'anulacion_cobro', memo: 'Cancelación tras el cobro', refs: ledgerRefs(db, pay, v), lines });
    if (back > 0) prov(db).refund(now, pay.providerRef, back, `refund-cancel:${pay.id}`);
    pay.refundedCents = back;
    if (earning) { earning.status = 'anulado'; earning.history.push({ status: 'anulado', at: now }); }
    const rel = relationship(db, v.clientId, v.profileId);
    if (rel.acquisitionVisitId === v.id) { rel.acquisitionVisitId = null; rel.acquisitionReleased.push(v.id); rel.completedVisits = Math.max(0, rel.completedVisits - 1); }
  } else {
    // Sin retención vigente: se intenta cobrar la compensación con el método guardado.
    pay.amountCents = cq.chargeCents; pay.attempt += 1;
    authorizePayment(db, now, pay);
    if (pay.status !== 'autorizado') { pay.events.push({ type: 'compensacion_pendiente', at: now, amount: cq.chargeCents }); return { charged: 0, pending: true }; }
    prov(db).capture(now, pay.providerRef, cq.chargeCents, `cap:${pay.id}`);
  }
  if (pay.status !== 'cobrado') pay.refundedCents = 0;
  pay.capturedCents = cq.chargeCents + pay.refundedCents; pay.kind = 'cancelacion';
  pay.status = pay.refundedCents ? 'reembolsado_parcial' : 'cobrado'; pay.capturedAt = now;
  pay.events.push({ type: 'cobro_cancelacion', at: now, amount: cq.chargeCents });
  post(db, { key: `cancel-fee:${pay.id}`, at: now, kind: 'cobro_cancelacion', memo: cq.rule, refs: ledgerRefs(db, pay, v), lines: [{ account: 'cash:provider', cents: cq.chargeCents }, { account: `pro:${v.proUserId}:pending`, cents: -cq.proCompensationCents }, { account: 'rev:cancellation', cents: -cq.platformCents }] });
  const params = reqParams(db, r, now);
  db.payouts.push({ id: uid('po'), kind: 'compensacion', visitId: v.id, paymentId: pay.id, proUserId: v.proUserId, grossCents: cq.feeCents, feesCents: cq.feeCents - cq.proCompensationCents, adjustments: [], amountCents: cq.proCompensationCents, status: 'pendiente', availableAt: now + params.schedule.holdHours * 3600000, history: [{ status: 'pendiente', at: now }] });
  makeReceipt(db, now, v, pay, r, { kind: 'cancelacion', cancel: { rule: cq.rule, feeCents: cq.feeCents, refundCents: cq.refundCents } });
  return { charged: cq.chargeCents };
}

// Retiene el dinero de una visita mientras se revisa una incidencia.
function holdForIncident(db, now, v) {
  for (const po of db.payouts.filter((x) => x.visitId === v.id && x.status === 'pendiente')) {
    post(db, { key: `hold:${po.id}`, at: now, kind: 'retencion', memo: 'Incidencia abierta', refs: { visitId: v.id, proUserId: po.proUserId, paymentId: po.paymentId }, lines: [{ account: `pro:${po.proUserId}:pending`, cents: po.amountCents }, { account: `pro:${po.proUserId}:held`, cents: -po.amountCents }] });
    po.status = 'retenido'; po.history.push({ status: 'retenido', at: now });
  }
}
function releaseHold(db, now, v) {
  for (const po of db.payouts.filter((x) => x.visitId === v.id && x.status === 'retenido')) {
    post(db, { key: `unhold:${po.id}:${now}`, at: now, kind: 'liberacion_retencion', memo: 'Incidencia resuelta', refs: { visitId: v.id, proUserId: po.proUserId, paymentId: po.paymentId }, lines: [{ account: `pro:${po.proUserId}:held`, cents: po.amountCents }, { account: `pro:${po.proUserId}:pending`, cents: -po.amountCents }] });
    po.status = 'pendiente'; po.history.push({ status: 'pendiente', at: now });
  }
}
const openIncidentOn = (db, visitId) => db.incidents.some((i) => i.visitId === visitId && i.status !== 'resuelta' && i.blocksMoney !== false);

// Pasa a disponible lo que ha superado el periodo de seguridad (y compensa saldo negativo).
function releaseEarning(db, now, po) {
  const rec = balance(db, `pro:${po.proUserId}:receivable`);
  const toRec = Math.min(rec, po.amountCents);
  post(db, { key: `release:${po.id}`, at: now, kind: 'liberacion', memo: 'Fin del periodo de seguridad', refs: { visitId: po.visitId, proUserId: po.proUserId, paymentId: po.paymentId }, lines: [{ account: `pro:${po.proUserId}:pending`, cents: po.amountCents }, { account: `pro:${po.proUserId}:receivable`, cents: -toRec }, { account: `pro:${po.proUserId}:available`, cents: -(po.amountCents - toRec) }] });
  po.status = 'disponible'; po.history.push({ status: 'disponible', at: now });
}

// Eventos del proveedor (simulado o real). Idempotentes por id y tolerantes al desorden:
// un evento que haría retroceder el estado se registra y se ignora.
const PAY_RANK = { pendiente: 0, sin_iniciar: 1, requiere_accion: 1, fallido: 1, autorizado: 2, anulado: 3, caducado: 3, cobrado: 4, reembolsado_parcial: 5, reembolsado: 6, disputado: 7 };
function applyProviderEvent(db, now, ev) {
  const id = ev.id || ev.eventId;
  if (!id) fail(400, 'Falta el identificador del evento');
  db.processedEvents = db.processedEvents || [];
  if (db.processedEvents.includes(id)) return { duplicate: true };
  db.processedEvents.push(id);
  const type = ev.type;
  const data = ev.data || {};
  const pay = db.payments.find((x) => x.providerRef === data.id || x.id === ev.paymentId || x.id === data.metadata?.paymentId);
  const log = (p, note) => p && p.events.push({ type: `evento:${type}`, at: now, eventId: id, note });
  if (type === 'payment_intent.amount_capturable_updated' || type === 'payment.authorized') {
    if (pay && PAY_RANK[pay.status] < 2) { pay.status = 'autorizado'; pay.authorizedCents = data.amount || pay.amountCents; pay.authorizedAt = now; pay.checking = false; log(pay); afterAuthorized(db, now, pay); }
    else log(pay, 'ignorado: estado posterior');
  } else if (type === 'payment_intent.payment_failed' || type === 'payment.failed') {
    if (pay && PAY_RANK[pay.status] < 2) { pay.status = 'fallido'; pay.checking = false; log(pay); }
    else log(pay, 'ignorado: estado posterior');
  } else if (type === 'payment_intent.succeeded' || type === 'payment.captured') {
    // La captura la inicia Chachat; el evento solo la confirma. Si llega antes de que
    // terminemos (desorden), dejamos constancia y el cobro se completa por su camino.
    if (pay) { pay.providerConfirmed = true; log(pay); }
    if (pay && type === 'payment.captured' && pay.status === 'autorizado') {
      const v = db.visits.find((x) => x.id === pay.visitId);
      if (v && v.status === 'pendiente_cierre' && !['declarado', 'confirmado'].includes(v.cash?.status)) { settleVisit(db, now, v, 'proveedor'); v.status = 'completada'; v.completedAt = now; }
    }
  } else if (type === 'payment_intent.canceled') { if (pay) log(pay); }
  else if (type === 'charge.refunded') {
    if (pay) { (pay.refundsConfirmed = pay.refundsConfirmed || []).push(data.refund); log(pay); const rc = db.receipts.find((x) => x.paymentId === pay.id); const rf = rc?.refunds.find((x) => x.status !== 'completada'); if (rf) rf.status = 'completada'; }
  } else if (type === 'charge.dispute.created') {
    if (pay) { pay.disputed = true; pay.events.push({ type: 'contracargo', at: now, amount: data.amount }); const v = db.visits.find((x) => x.id === pay.visitId); if (v) holdForIncident(db, now, v); db.incidents.push(newIncident(db, now, { reporterId: 'sistema', visitId: pay.visitId, requestId: pay.requestId, proUserId: pay.proUserId, reason: 'contracargo', description: 'El banco del cliente ha abierto un contracargo.', auto: true, status: 'en_revision', amountCents: data.amount })); }
  } else if (type === 'payout.paid' || type === 'payout.failed') {
    const w = (db.withdrawals || []).find((x) => x.providerRef === data.id);
    if (w && type === 'payout.paid' && ['enviada', 'procesando', 'solicitada'].includes(w.status)) { w.status = 'confirmada'; w.history.push({ status: 'confirmada', at: now }); notify(db, now, w.proUserId, `Tu transferencia de ${fmtMoney(w.netCents)} ha llegado al banco`, '/profesional/saldo', {}); }
    if (w && type === 'payout.failed' && !['fallida', 'devuelta'].includes(w.status)) failWithdrawal(db, now, w);
  } else if (type === 'account.updated') {
    const a = (db.payoutAccounts || []).find((x) => x.providerRef === data.id);
    if (a) { a.status = data.payouts_enabled ? 'verificada' : data.requirements?.disabled_reason ? 'restringida' : 'pendiente'; a.requirements = data.requirements?.currently_due || []; syncPayoutVerification(db, a); }
  }
  return { duplicate: false, payment: pay ? payView(pay) : null };
}
// Cuando una retención se confirma de forma asíncrona, la solicitud sigue su curso.
function afterAuthorized(db, now, pay) {
  const r = db.requests.find((x) => x.id === pay.requestId);
  if (r && r.status === 'pendiente_pago' && r.preauthPaymentId === pay.id) deliverRequest(db, now, r);
  // Pago agrupado que había fallado: al autorizarse con otro método, se cobra ya esa visita.
  const v = pay.visitId && db.visits.find((x) => x.id === pay.visitId);
  if (v?.billing === 'fallido') { try { settleVisit(db, now, v, 'client'); v.billing = 'cobrado'; } catch {} }
}
function failWithdrawal(db, now, w) {
  w.status = 'fallida'; w.history.push({ status: 'fallida', at: now });
  prov(db).payoutReturned(now, w.providerRef);
  post(db, { key: `withdraw-fail:${w.id}`, at: now, kind: 'retirada_devuelta', memo: 'Transferencia rechazada por el banco', refs: { proUserId: w.proUserId, withdrawalId: w.id }, lines: [{ account: 'cash:provider', cents: w.netCents }, { account: 'rev:payout_fee', cents: w.feeCents }, { account: `pro:${w.proUserId}:available`, cents: -w.amountCents }] });
  w.status = 'devuelta'; w.history.push({ status: 'devuelta', at: now, note: 'El importe vuelve a tu saldo disponible' });
  notify(db, now, w.proUserId, `Tu banco ha rechazado la transferencia de ${fmtMoney(w.netCents)}. El dinero vuelve a tu saldo disponible. Revisa tu cuenta bancaria.`, '/profesional/saldo', { kind: 'action' });
}
function syncPayoutVerification(db, a) {
  const p = db.profiles.find((x) => x.userId === a.userId);
  if (p) p.verifications.payout = a.status === 'verificada' ? 'valida' : a.status === 'restringida' ? 'rechazada' : 'pendiente';
}
const payoutAccountOf = (db, userId) => (db.payoutAccounts || []).find((a) => a.userId === userId) || null;

// ───────────────────────── reloj y tareas periódicas ─────────────────────────
// Textos y plazos de la configuración pública derivados de la tarifa vigente.
function syncConfigFromTariff(t) {
  const P = t.params;
  CONFIG.money.commissionPct = P.levels.bronce.commissionPct;
  CONFIG.money.acquisitionPct = P.levels.bronce.acquisitionPct;
  CONFIG.money.clientFeePct = P.clientFee.pct;
  CONFIG.money.clientFeeCents = 0;
  CONFIG.booking.requestExpiryHours = P.schedule.requestExpiryHours;
  CONFIG.booking.authorizeBeforeHours = P.schedule.recurringAuthorizeBeforeHours;
  CONFIG.booking.payoutHoldHours = P.schedule.holdHours;
  CONFIG.booking.captureAfterEndHours = P.schedule.captureAfterEndHours;
  const tiers = [...P.cancellation.tiers].sort((a, b) => b.fromHours - a.fromHours);
  CONFIG.cancellation.freeUntilHours = tiers.find((x) => x.pct === 0)?.fromHours ?? 0;
  CONFIG.cancellation.tiers = tiers;
  CONFIG.cancellation.text = tiers.every((x) => !x.pct) ? 'Cancelación sin coste.' : `Sin coste hasta ${CONFIG.cancellation.freeUntilHours} h antes. Después: ${tiers.filter((x) => x.pct).map((x, i, arr) => `${x.pct} % del servicio ${x.fromHours ? `entre ${x.fromHours} y ${tiers[tiers.indexOf(x) - 1].fromHours} h antes` : `con menos de ${tiers[tiers.indexOf(x) - 1].fromHours} h`}`).join(', ')}. Los gastos de gestión se devuelven. Si cancela quien presta el servicio, recuperas todo.`;
  CONFIG.tariff = { version: t.version, name: t.name, scenario: t.scenario, clientFeePct: P.clientFee.pct, clientFeeRepeatPct: P.clientFee.repeatPct ?? null, clientFeeMaxCents: P.clientFee.maxCents || 0, clientFeeMinCents: P.clientFee.minCents || 0, proPct: P.levels.bronce?.commissionPct || 0, proFirstPct: P.levels.bronce?.acquisitionPct || 0, levels: P.levels, cancellation: P.cancellation, schedule: P.schedule, payouts: P.payouts, tax: P.tax, promotionsEnabled: P.promotionsEnabled,
    captureText: P.schedule.captureMode === 'on_accept' ? 'El cobro se confirma cuando quien presta el servicio acepta.' : `El cobro de cada visita se hace ${P.schedule.captureAfterEndHours} h después de terminar, salvo que abras una incidencia.` };
}
// Recordatorios: pocos, concretos y una sola vez cada uno. Tienen su propio interruptor en Avisos y respetan
// las horas de descanso. Recuerdan lo que ya está acordado o espera respuesta; nunca responden por nadie.
// «casa de Carmen» o el nombre del local, dentro de una frase.
const inPlace = (db, v) => placeOf(db, v.clientId, v.profileId).replace(/^(Casa|Local|Oficina|Piso) de /, (x) => x.toLowerCase().replace('local', 'el local').replace('oficina', 'la oficina').replace('piso', 'el piso'));
function sendReminders(db, now) {
  const today = localParts(now).date, tomorrow = addDays(today, 1), hourNow = localParts(now).min;
  const say = (userId, text, link, dedupe, extra = {}) => notify(db, now, userId, text, link, { dedupe, cat: 'recordatorios', ...extra });
  const H1 = 3600000;
  const soon = db.visits.filter((v) => !v.historical && v.status === 'confirmada' && (v.date === today || v.date === tomorrow) && localToMs(v.date, v.start) > now && localToMs(v.date, v.start) - now <= 30 * H1);
  const byPro = new Map();
  for (const v of soon) {
    const p = profileOf(db, v.profileId);
    const several = db.homes.filter((h) => h.userId === v.clientId).length > 1 && homeLabel(db, v.homeId, 'client');
    say(v.clientId, `${v.date === today ? 'Hoy' : 'Mañana'} viene ${p.firstName}, de ${fmtTime(v.start)} a ${fmtTime(v.start + v.dur)}${several ? ` (${several})` : ''}.${v.plan ? '' : ' Si quieres que haga algo en especial, díselo en la visita.'}`, `/visitas/${v.id}`, `rem:${v.id}:${v.date}`, { group: v.requestId });
    const k = `${v.proUserId}|${v.date}`; (byPro.get(k) || byPro.set(k, []).get(k)).push(v);
  }
  // A quien limpia, un solo aviso por día con todas sus visitas.
  for (const [k, list] of byPro) {
    const [userId, date] = k.split('|');
    list.sort((a, b) => a.start - b.start);
    const v = list[0], when = date === today ? 'Hoy' : 'Mañana';
    say(userId, list.length === 1 ? `${when} vas a ${inPlace(db, v)}, de ${fmtTime(v.start)} a ${fmtTime(v.start + v.dur)}. Mira qué hay que hacer.` : `${when} tienes ${list.length} visitas. Empiezas a las ${fmtTime(v.start)} en ${inPlace(db, v)}.`, list.length === 1 ? `/visitas/${v.id}` : `/profesional/agenda?vista=dia&dia=${date}`, `dia:${date}`);
  }
  // Visitas que se han quedado abiertas: primero a quien trabaja; si sigue igual, al hogar.
  for (const v of db.visits) {
    if (v.needsYes && v.status === 'pendiente_cierre' && now - v.finishedAt >= 20 * H1) say(v.clientId, `¿Vino ${profileOf(db, v.profileId).firstName} el ${fmtDayNum(v.date).toLowerCase()}? ${v.direct ? 'Confírmalo.' : 'No se cobra hasta que lo confirmes.'}`, `/visitas/${v.id}/cierre`, `si:${v.id}`, { kind: 'action', group: v.requestId });
    const end = localToMs(v.date, v.start + v.dur);
    if (!leftOpen(v, now) || now - end < H1 || now - end > 7 * 24 * H1) continue;
    say(v.proUserId, `¿Has terminado en ${inPlace(db, v)}? Márcalo${v.direct ? '' : ' para poder cobrar'}.`, `/visitas/${v.id}/cierre`, `fin:${v.id}`, { kind: 'action', group: v.requestId });
    if (now - end >= 5 * H1) say(v.clientId, `¿Vino ${profileOf(db, v.profileId).firstName} el ${fmtDayNum(v.date).toLowerCase()}? Confírmalo.`, `/visitas/${v.id}`, `vino:${v.id}`, { kind: 'action', group: v.requestId });
  }
  ORG.reminders(db, now, say);
  // El viernes, si hay dinero listo para enviar a su banco. Una vez por semana como mucho.
  if (weekday(today) === 5 && hourNow >= 17 * 60) for (const a of db.payoutAccounts || []) {
    const cents = a.status === 'verificada' ? proBalances(db, a.userId).available : 0;
    if (cents >= 1000) say(a.userId, `Ya puedes enviar ${fmtMoney(cents)} a tu cuenta.`, '/profesional/saldo', `saldo:${a.userId}:${today}`);
  }
  // El domingo por la tarde, la semana que viene de un vistazo.
  if (weekday(today) === 7 && hourNow >= 18 * 60) {
    const until = addDays(today, 7), week = new Map();
    for (const v of db.visits) if (!v.historical && v.status === 'confirmada' && v.date > today && v.date <= until) (week.get(v.proUserId) || week.set(v.proUserId, []).get(v.proUserId)).push(v);
    for (const [userId, list] of week) say(userId, `La semana que viene tienes ${list.length === 1 ? '1 visita' : `${list.length} visitas`}: ${durLabel(list.reduce((a, v) => a + v.dur, 0))} en total.`, `/profesional/agenda?vista=semana&dia=${tomorrow}`, `semana:${tomorrow}`);
  }
  // Lo que espera respuesta, una vez.
  for (const r of db.requests) {
    if (!['enviada', 'contrapropuesta'].includes(r.status) || !r.expiresAt || r.expiresAt <= now) continue;
    const since = r.deliveredAt || r.createdAt;
    if (now - since < Math.max(2 * H1, (r.expiresAt - since) / 2)) continue;
    const isPro = r.pendingWith === 'pro';
    const left = localParts(r.expiresAt);
    say(isPro ? r.proUserId : r.clientId, `${isPro ? firstName(db, r.clientId) : profileOf(db, r.profileId).firstName} espera tu respuesta. Tienes hasta ${left.date === today ? 'hoy' : left.date === tomorrow ? 'mañana' : `el ${fmtDayNum(left.date).toLowerCase()}`} a las ${fmtTime(left.min)}.`, isPro ? `/profesional/solicitudes/${r.id}` : `/solicitudes/${r.id}`, `resp:${r.id}:${r.currentVersion}`, { kind: 'action', group: r.id });
  }
  for (const ch of db.changes) {
    if (ch.status !== 'pendiente' || now - ch.at < 24 * H1) continue;
    const r = db.requests.find((x) => x.id === ch.requestId);
    if (!r || !db.visits.some((v) => ch.visitIds.includes(v.id) && v.status === 'confirmada' && localToMs(v.date, v.start) > now)) continue;
    const toPro = ch.proposedBy === 'client';
    say(toPro ? r.proUserId : r.clientId, `${toPro ? firstName(db, r.clientId) : profileOf(db, r.profileId).firstName} te propuso cambiar una visita y espera respuesta. Mientras no respondas, sigue como estaba.`, toPro ? `/profesional/solicitudes/${r.id}` : `/reservas/${r.id}`, `resp:${ch.id}`, { kind: 'action', group: r.id });
  }
  for (const t of db.agreements || []) {
    if (t.status !== 'propuesto' || now - t.at < 48 * H1) continue;
    const p = profileOf(db, t.profileId), toPro = t.by === 'client';
    say(toPro ? p.userId : t.clientId, `${toPro ? firstName(db, t.clientId) : p.firstName} te propuso un acuerdo. Mientras no respondas, no vale.`, `/relacion/${t.relationId}/acuerdo`, `resp:${t.id}`, { kind: 'action', group: t.id });
  }
  for (const l of db.links || []) if (!l.endedAt) for (const b of waitingPays(db, { visits: db.visits.filter((v) => v.clientId === l.clientId && v.profileId === l.profileId) })) if (now - b.at >= 24 * H1) say(profileOf(db, l.profileId).userId, `¿Has recibido los ${fmtMoney(b.cents)} ${howText(b.how)} de ${firstName(db, l.clientId)}?`, `/mensajes/${convOf(db, l.clientId, l.profileId)?.id}`, `cash:${b.batch}:${b.at}`, { kind: 'action' });
  for (const v of db.visits) if (!v.direct && v.cash?.status === 'declarado' && now - v.cash.at >= 24 * H1) say(v.proUserId, `¿Has recibido los ${fmtMoney(v.cash.cents)} en efectivo de ${firstName(db, v.clientId)}?`, `/visitas/${v.id}`, `cash:${v.id}:${v.cash.at}`, { kind: 'action', group: v.requestId });
  // Una visita que se quedó sin hacer y sobre la que el hogar no ha dicho nada, tres días antes.
  const near = addDays(today, 3);
  for (const clientId of new Set(db.visits.filter((v) => v.status === 'cancelada' && v.cancel?.by === 'pro' && !v.cancel.cover && v.date >= today && v.date <= near).map((v) => v.clientId))) for (const v of uncoveredOf({ db, now }, clientId)) if (v.date <= near) say(clientId, `El ${fmtDayNum(v.date).toLowerCase()} no viene nadie: ${v.firstName} no puede. ¿Quieres otro día u otra persona?`, '/reservas', `sin:${v.id}`, { kind: 'action' });
  // Las visitas habituales se acaban: se pregunta con tiempo si queréis seguir. No se renueva nada solo.
  for (const r of db.requests) {
    if (!isWeekly(r) || r.status !== 'aceptada') continue;
    const x = renewalFor(db, now, r);
    if (x) say(r.clientId, `Las visitas con ${profileOf(db, r.profileId).firstName} terminan el ${fmtDateLong(x.last).toLowerCase()}. ¿Queréis seguir otras cuatro semanas?`, `/relacion/${relId(r.clientId, r.profileId)}`, `renew:${r.id}`, { kind: 'action', group: r.id });
  }
}
// Una serie se puede continuar cuando quedan diez días o menos de visitas y no hay ya otra que la siga.
const RENEW_DAYS = 10;
function renewalFor(db, now, r) {
  const today = localParts(now).date;
  const left = db.visits.filter((v) => v.requestId === r.id && ['confirmada', 'en_curso', 'pausada'].includes(v.status) && localToMs(v.date, v.start + v.dur) > now);
  if (!left.length) return null;
  const last = left.map((v) => v.date).sort().at(-1);
  if (last > addDays(today, RENEW_DAYS)) return null;
  const DEAD = ['rechazada', 'caducada', 'cancelada', 'retirada'];
  if (db.requests.some((x) => x.id !== r.id && isWeekly(x) && x.clientId === r.clientId && x.profileId === r.profileId && x.homeId === r.homeId && !DEAD.includes(x.status) && x.createdAt > r.createdAt && versionOf(x).slots.some((s) => s.date > last))) return null;
  return { last };
}

export function tick(db, now) {
  const tNow = activeTariff(db, now);
  PRICING.params = tNow.params;
  syncConfigFromTariff(tNow);
  // Eventos del proveedor simulado cuya hora ha llegado (llegan como webhooks).
  for (const e of dueSimEvents(db, now)) { e.delivered = true; try { applyProviderEvent(db, now, e); } catch {} }
  for (const r of db.requests) {
    if ((r.status === 'enviada' || r.status === 'contrapropuesta' || r.status === 'pendiente_pago') && r.expiresAt < now) {
      setStatus(r, 'caducada', 'sistema', now);
      r.pendingWith = null;
      voidPayment(db, now, db.payments.find((p) => p.id === r.preauthPaymentId), 'solicitud caducada');
      notify(db, now, r.clientId, `Tu solicitud a ${proName(profileOf(db, r.profileId))} ha caducado.${r.direct ? '' : ' Hemos anulado la preautorización: no se ha cobrado nada.'}`, `/solicitudes/${r.id}`, { kind: 'action', group: r.id });
    }
  }
  for (const v of db.visits) {
    if (v.historical) continue;
    for (const e of v.extensions || []) if (e.status === 'pendiente' && e.expiresAt < now) { e.status = 'caducada'; v.events.push({ type: 'ampliacion_caducada', at: now, by: 'sistema' }); }
    const r = db.requests.find((x) => x.id === v.requestId);
    const S2 = sched(db, r, now);
    const startMs = localToMs(v.date, v.start);
    const pay = v.paymentId ? db.payments.find((p) => p.id === v.paymentId) : null;
    // Preautorización previa a cada visita (por defecto 48 h antes).
    if (v.status === 'confirmada' && (!pay || ['anulado', 'caducado'].includes(pay.status)) && startMs - now <= S2.recurringAuthorizeBeforeHours * 3600000 && r) {
      const np = authorizeVisit(db, now, v, r);
      if (np.status === 'autorizado' && S2.captureMode === 'on_accept') settleVisit(db, now, v, 'sistema');
    }
    // Una retención no dura para siempre: si caduca antes de la visita, se renueva.
    if (pay && pay.status === 'autorizado' && pay.authorizedAt && now - pay.authorizedAt > S2.maxAuthorizationDays * 86400000 && ACTIVE_VISIT.has(v.status)) {
      voidPayment(db, now, pay, 'retención caducada'); pay.status = 'caducado';
      if (r) authorizeVisit(db, now, v, r);
    }
    if (v.needsYes && v.status === 'pendiente_cierre') continue; // no se marcó el inicio: el silencio no vale como «sí»
    if (r?.direct) { if (v.status === 'pendiente_cierre' && v.finishedAt && now - v.finishedAt >= S2.captureAfterEndHours * 3600000 && !openIncidentOn(db, v.id)) closeDirectVisit(db, now, v, r, 'sistema'); continue; }
    if (v.cash?.status === 'declarado') continue; // el hogar dice que pagó en efectivo: se espera a quien lo recibe
    // Cobro definitivo automático unas horas después de terminar, salvo incidencia abierta.
    if (grouped(r) && v.status === 'pendiente_cierre' && v.finishedAt && now - v.finishedAt >= S2.captureAfterEndHours * 3600000 && !openIncidentOn(db, v.id)) { closeGroupedVisit(db, now, v, r, 'sistema'); continue; }
    if (v.status === 'pendiente_cierre' && v.finishedAt && now - v.finishedAt >= S2.captureAfterEndHours * 3600000 && !openIncidentOn(db, v.id)) {
      const p2 = v.paymentId && db.payments.find((p) => p.id === v.paymentId);
      if (p2 && (p2.status === 'autorizado' || p2.status === 'cobrado')) {
        try { settleVisit(db, now, v, 'sistema'); v.status = 'completada'; v.completedAt = now; v.events.push({ type: 'completada', at: now, by: 'sistema' });
          notify(db, now, v.proUserId, `Cobro confirmado de la visita del ${fmtDayNum(v.date).toLowerCase()} · ${fmtMoney(v.breakdown.proReceives)} pendiente del periodo de seguridad`, '/profesional/saldo', { group: v.requestId });
        } catch {}
      } else if (!db.incidents.some((i) => i.visitId === v.id && i.auto)) {
        db.incidents.push(newIncident(db, now, { reporterId: 'sistema', visitId: v.id, requestId: v.requestId, proUserId: v.proUserId, reason: 'cobro_pendiente', description: 'No se ha podido cobrar la visita automáticamente (falta autenticación o el pago falló). Pasa a revisión.', auto: true, status: 'en_revision' }));
      }
    }
  }
  chargeDuePeriods(db, now);
  sendReminders(db, now);
  for (const po of db.payouts) {
    if (po.status === 'pendiente' && po.availableAt && now >= po.availableAt && !openIncidentOn(db, po.visitId)) releaseEarning(db, now, po);
  }
}

function newIncident(db, now, d) {
  return { id: uid('inc'), ref: ref('INC'), status: d.status || 'abierta', createdAt: now, files: [], history: [{ status: d.status || 'abierta', at: now, by: d.reporterId }], messages: [], assignee: null, ...d };
}

// ───────────────────────── archivos ─────────────────────────
const ALLOWED = { 'image/jpeg': 2_000_000, 'image/png': 2_000_000, 'application/pdf': 3_000_000 };
export function stripJpegMetadata(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) return buf;
  const out = [buf.subarray(0, 2)];
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) break;
    const marker = buf[i + 1];
    if (marker === 0xda) { out.push(buf.subarray(i)); break; }
    const len = (buf[i + 2] << 8) | buf[i + 3];
    const isMeta = marker === 0xe1 || marker === 0xed || marker === 0xe2 && false; // APP1 (EXIF/XMP, incluye GPS) y APP13 (IPTC)
    if (!isMeta) out.push(buf.subarray(i, i + 2 + len));
    i += 2 + len;
  }
  return concat(out);
}
function parseFile(f) {
  const m = /^data:([\w/+.-]+);base64,(.*)$/.exec(f.dataUrl || '');
  if (!m) fail(400, `«${f.name}» no se ha podido leer`);
  const type = m[1];
  if (!ALLOWED[type]) fail(400, `«${f.name}»: solo se admiten JPG, PNG o PDF`);
  let buf = fromBase64(m[2]);
  if (buf.length > ALLOWED[type]) fail(400, `«${f.name}» supera el tamaño máximo (${ALLOWED[type] / 1e6} MB)`);
  if (type === 'image/jpeg') buf = stripJpegMetadata(buf);
  return { id: uid('file'), name: String(f.name || 'archivo').slice(0, 80), type, size: buf.length, data: toBase64(buf) };
}

// ───────────────────────── rutas ─────────────────────────
const routes = [];
const route = (method, path, handler, opts = {}) => {
  const keys = [];
  const re = new RegExp('^' + path.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '$');
  routes.push({ method, re, keys, handler, ...opts });
};
const needUser = (c) => c.user || fail(401, 'Necesitas entrar para continuar');
const needSupport = (c) => (needUser(c).roles.includes('support') ? c.user : fail(403, 'Acceso restringido al equipo de soporte'));
// Equipo interno: admin (todo), soporte (incidencias, verificación, moderación, consultas)
// y finanzas (pagos, devoluciones, transferencias). El rol se guarda en user.staffRole.
export const STAFF_PERMS = { admin: ['*'], support: ['incidents', 'verify', 'moderate', 'tickets', 'users'], finance: ['payments', 'refunds', 'payouts', 'users'] };
const staffCan = (u, perm) => { const p = STAFF_PERMS[u?.staffRole || 'support'] || []; return p.includes('*') || p.includes(perm); };
const needStaff = (c, perm) => { const u = needSupport(c); if (perm && !staffCan(u, perm)) fail(403, 'Tu rol del equipo no permite esta acción'); return u; };
const needPro = (c) => {
  const u = needUser(c);
  const p = c.db.profiles.find((x) => x.userId === u.id);
  if (!p) fail(403, 'Aún no tienes perfil profesional');
  return p;
};
const audit = (c, action, target, reason, result) => c.db.audit.push({ id: uid('au'), operator: c.user.id, operatorName: c.user.name, at: c.now, action, target, reason, result });

// Configuración y catálogo
route('GET', '/api/config', (c) => ({ caps: { ...c.caps, setup: c.caps.group && !c.db.users.some((u) => !u.deletedAt) }, config: CONFIG, tasks: TASKS, demo: demoAllowed() ? { refMonday: c.db.demo.refMonday, now: c.now, offsetMs: c.db.demo.offsetMs } : null }));

// ── Acceso
route('POST', '/api/auth/start', async (c) => {
  const n = normalizeContact(c.body.contact) || fail(400, 'Escribe un correo o un teléfono válido');
  const r = issueCode(c.db, n.value, 'login', c.now);
  if (r.error) fail(r.error, r.message, { wait: r.wait });
  const d = await sendCode(c, n, r.code, 'acceso');
  return { ok: true, channel: n.kind, masked: maskContact(n.value), resendInSec: AUTH.resendCooldownSec, expiresInMin: AUTH.codeTtlMin, testCode: d.test ? d.code : undefined };
});
async function sendCode(c, n, code, what) {
  let d = null;
  try {
    d = await c.deliver(n.kind, n.value, { subject: `Tu código de ${CONFIG.brand.name}: ${code}`, text: `Tu código de ${what} a ${CONFIG.brand.name} es ${code}. Caduca en ${AUTH.codeTtlMin} minutos. Si no lo has pedido, ignora este mensaje.`, code });
  } catch (e) {
    console.error(e);
    delete c.db.authCodes[n.value];
    fail(502, 'No hemos podido enviar el código. Vuelve a intentarlo en unos minutos.');
  }
  if (!d) {
    delete c.db.authCodes[n.value];
    fail(503, n.kind === 'email' ? 'Todavía no podemos enviar códigos por correo. Prueba con tu teléfono.' : 'Todavía no podemos enviar SMS. Prueba con tu correo.');
  }
  return d;
}
const userByContact = (db, value) => db.users.find((x) => x.contact && !x.deletedAt && (x.contact === value || normalizeContact(x.contact)?.value === value));
route('POST', '/api/auth/verify', (c) => {
  const n = normalizeContact(c.body.contact) || fail(400, 'Escribe un correo o un teléfono válido');
  const r = checkCode(c.db, n.value, c.body.code, 'login', c.now);
  if (r.error) fail(r.error, r.message);
  let u = userByContact(c.db, n.value);
  const isNew = !u;
  if (u?.blockedAt) fail(403, 'Esta cuenta no tiene acceso');
  if (!u && !INV.mayJoin(c)) fail(403, 'Para crear una cuenta necesitas una invitación', { code: 'invite' });
  if (!u) {
    const name = String(c.body.name || '').trim().slice(0, 60);
    u = { id: uid('u'), name: name || '', contact: n.value, contactKind: n.kind, contactVerifiedAt: c.now, roles: ['client'], activeMode: 'client', createdAt: c.now, marketing: !!c.body.marketing, ...(c.caps.group && !c.db.users.some((x) => !x.deletedAt) ? { owner: true } : {}), consents: [{ kind: 'terminos', version: CONFIG.legal.version, at: c.now }, ...(c.body.marketing ? [{ kind: 'novedades', at: c.now }] : [])] };
    c.db.users.push(u);
    notify(c.db, c.now, u.id, `Te damos la bienvenida a ${CONFIG.brand.name}. La confianza empieza con un chat.`, c.caps.group ? '/' : '/buscar', { dedupe: `welcome:${u.id}` });
  } else if (!u.contactVerifiedAt) u.contactVerifiedAt = c.now;
  const token = createSession(c.db, u.id, c.now, c.ua);
  return { token, isNew, needsName: !u.name, user: meView(c.db, u, c.now) };
});
route('POST', '/api/auth/logout', (c) => { if (c.session) delete c.db.sessions[c.session.key]; return { ok: true }; });
route('POST', '/api/auth/logout-all', (c) => {
  const u = needUser(c);
  for (const [k, s] of Object.entries(c.db.sessions)) if (s.userId === u.id && (!c.body.keepCurrent || k !== c.session.key)) delete c.db.sessions[k];
  return { ok: true };
});
route('GET', '/api/me/sessions', (c) => {
  const u = needUser(c);
  return { sessions: Object.entries(c.db.sessions).filter(([, s]) => s.userId === u.id).map(([k, s]) => ({ id: s.id, device: s.device, createdAt: s.createdAt, lastSeen: s.lastSeen, current: k === c.session.key })).sort((a, b) => b.lastSeen - a.lastSeen) };
});
route('DELETE', '/api/me/sessions/:id', (c) => {
  const u = needUser(c);
  const e = Object.entries(c.db.sessions).find(([, s]) => s.userId === u.id && s.id === c.params.id) || fail(404, 'Sesión no encontrada');
  delete c.db.sessions[e[0]];
  return { ok: true };
});
// Cambio de correo o teléfono: requiere un código enviado al contacto nuevo.
route('POST', '/api/me/contact/start', async (c) => {
  const u = needUser(c);
  const n = normalizeContact(c.body.contact) || fail(400, 'Escribe un correo o un teléfono válido');
  const other = userByContact(c.db, n.value);
  if (other && other.id !== u.id) fail(409, 'Ese contacto ya pertenece a otra cuenta. Si es tuyo, entra con él y escribe a soporte para unir las cuentas.');
  const r = issueCode(c.db, n.value, `change:${u.id}`, c.now);
  if (r.error) fail(r.error, r.message, { wait: r.wait });
  const d = await sendCode(c, n, r.code, 'confirmación');
  return { ok: true, masked: maskContact(n.value), testCode: d.test ? d.code : undefined };
});
route('POST', '/api/me/contact/verify', (c) => {
  const u = needUser(c);
  const n = normalizeContact(c.body.contact) || fail(400, 'Escribe un correo o un teléfono válido');
  const r = checkCode(c.db, n.value, c.body.code, `change:${u.id}`, c.now);
  if (r.error) fail(r.error, r.message);
  const other = userByContact(c.db, n.value);
  if (other && other.id !== u.id) fail(409, 'Ese contacto ya pertenece a otra cuenta');
  (u.contactHistory = u.contactHistory || []).push({ from: u.contact, at: c.now });
  u.contact = n.value; u.contactKind = n.kind; u.contactVerifiedAt = c.now;
  return { user: meView(c.db, u, c.now) };
});

function meView(db, u, now) {
  const prof = db.profiles.find((p) => p.userId === u.id);
  const unreadNotifs = db.notifications.filter((n) => n.userId === u.id && !n.read).length;
  const convs = db.conversations.filter((x) => x.clientId === u.id || x.proUserId === u.id);
  const unreadMsgs = convs.reduce((a, cv) => a + db.messages.filter((m) => m.convId === cv.id && m.senderId !== u.id && m.at > (cv.lastRead?.[u.id] || 0)).length, 0);
  // Lo que espera una respuesta de la profesional: solicitudes y cambios de horario propuestos por el hogar.
  const proPending = prof ? db.requests.filter((r) => r.profileId === prof.id && r.pendingWith === 'pro' && ['enviada', 'contrapropuesta'].includes(r.status)).length
    + (db.changes || []).filter((ch) => ch.status === 'pendiente' && ch.proposedBy === 'client' && db.requests.find((r) => r.id === ch.requestId)?.profileId === prof.id).length : 0;
  return { id: u.id, name: u.name, contact: u.contact, roles: u.roles, activeMode: u.activeMode, marketing: u.marketing, proProfile: prof ? { id: prof.id, status: prof.status, draftStep: prof.draftStep } : null, unreadNotifs, unreadMsgs, proPending, prefs: prefsOf(u), owner: !!u.owner, linked: (db.links || []).some((l) => !l.endedAt && (l.clientId === u.id || (prof && l.profileId === prof.id))) };
}
route('GET', '/api/me', (c) => ({ user: c.user ? meView(c.db, c.user, c.now) : null }));
route('POST', '/api/me/mode', (c) => {
  const u = needUser(c);
  const mode = c.body.mode;
  if (!['client', 'pro', 'support'].includes(mode) || !u.roles.includes(mode)) fail(400, 'Ese modo no está activado en tu cuenta');
  u.activeMode = mode;
  return { user: meView(c.db, u, c.now) };
});
route('PUT', '/api/me', (c) => {
  const u = needUser(c);
  if ('name' in c.body) {
    const name = String(c.body.name || '').trim().replace(/\s+/g, ' ');
    if (name.length < 2) fail(400, 'Escribe tu nombre');
    u.name = name.slice(0, 60);
  }
  if ('marketing' in c.body) u.marketing = !!c.body.marketing;
  if (c.body.notifPrefs) u.notifPrefs = c.body.notifPrefs;
  return { user: meView(c.db, u, c.now) };
});
route('GET', '/api/me/close-preview', (c) => {
  const u = needUser(c);
  const active = c.db.visits.filter((v) => (v.clientId === u.id || v.proUserId === u.id) && ACTIVE_VISIT.has(v.status));
  const pend = c.db.payments.filter((p) => p.userId === u.id && ['autorizado', 'requiere_accion'].includes(p.status));
  const inc = c.db.incidents.filter((i) => i.reporterId === u.id && i.status !== 'resuelta');
  return { activeVisits: active.length, pendingPayments: pend.length, openIncidents: inc.length, canClose: !active.length && !pend.length && !inc.length };
});
// Eliminación de cuenta: solo si no hay nada en curso. Se borran los datos personales y se
// conservan, sin nombre ni contacto, los registros económicos que obliga a guardar la normativa.
route('POST', '/api/me/close', (c) => {
  const u = needUser(c);
  if (String(c.body.confirm || '').trim().toUpperCase() !== 'ELIMINAR') fail(400, 'Escribe ELIMINAR para confirmar');
  const active = c.db.visits.some((v) => (v.clientId === u.id || v.proUserId === u.id) && ACTIVE_VISIT.has(v.status));
  const pend = c.db.payments.some((p) => (p.userId === u.id || p.proUserId === u.id) && ['autorizado', 'requiere_accion'].includes(p.status));
  const inc = c.db.incidents.some((i) => i.reporterId === u.id && i.status !== 'resuelta');
  if (active || pend || inc) fail(409, 'Antes de eliminar la cuenta hay que terminar o cancelar las visitas, pagos e incidencias en curso');
  const prof = c.db.profiles.find((p) => p.userId === u.id);
  if (prof) { prof.status = 'eliminado'; prof.bio = ''; prof.photo = null; prof.gallery = []; prof.lastName = ''; }
  c.db.homes = c.db.homes.filter((h) => h.userId !== u.id);
  c.db.payMethods = c.db.payMethods.filter((m) => m.userId !== u.id);
  c.db.favorites = c.db.favorites.filter((f) => f.userId !== u.id);
  c.db.notifications = c.db.notifications.filter((n) => n.userId !== u.id);
  c.db.taskPlans = (c.db.taskPlans || []).filter((x) => x.clientId !== u.id);
  c.db.proNotes = (c.db.proNotes || []).filter((x) => x.proUserId !== u.id && x.clientId !== u.id);
  for (const t of c.db.agreements || []) if ((t.by === 'client' ? t.clientId : profileOf(c.db, t.profileId)?.userId) === u.id) t.text = 'Texto borrado al eliminar la cuenta';
  for (const [k, s] of Object.entries(c.db.sessions)) if (s.userId === u.id) delete c.db.sessions[k];
  if (c.db.secrets) delete c.db.secrets[u.id];
  c.db.invites = (c.db.invites || []).filter((i) => i.userId !== u.id);
  c.db.resets = (c.db.resets || []).filter((x) => x.userId !== u.id);
  for (const l of c.db.links || []) if (!l.endedAt && (l.clientId === u.id || (prof && l.profileId === prof.id))) l.endedAt = c.now;
  Object.assign(u, { name: 'Cuenta eliminada', contact: null, contactHistory: [], marketing: false, deletedAt: c.now, roles: [] });
  c.db.audit.push({ id: uid('au'), operator: u.id, operatorName: 'titular', at: c.now, action: 'eliminar_cuenta', target: u.id, reason: 'solicitud del titular', result: 'datos personales borrados' });
  return { ok: true };
});
route('GET', '/api/me/public-data', (c) => {
  const u = needUser(c);
  const p = c.db.profiles.find((x) => x.userId === u.id);
  return { client: { visibleToPros: ['Nombre de pila', 'Barrio de la visita', 'Condiciones relevantes (mascotas, ascensor, productos)'], private: ['Dirección exacta (solo profesional asignado, durante la visita)', 'Teléfono y correo', 'Método de pago'] }, pro: p ? { public: ['Nombre de pila e inicial', 'Zonas aproximadas', 'Tarifas', 'Presentación', 'Opiniones'], private: ['Domicilio (nunca se pide)', 'Documentos de verificación', 'Datos de cobro'] } : null };
});

// ── Zonas
route('POST', '/api/search', (c) => {
  const d = localParts(c.now).date;
  c.db.metrics = c.db.metrics || { searchesByDay: {} };
  c.db.metrics.searchesByDay[d] = (c.db.metrics.searchesByDay[d] || 0) + 1;
  return _runSearch(c.db, c.body, c.now, c.user?.id || null);
});

// Portada: profesionales publicadas, primero las de la zona elegida y las que tienen foto.
route('GET', '/api/featured', (c) => {
  const zone = zoneById(c.query?.zone), task = taskById(c.query?.task)?.id;
  const list = c.db.profiles.filter((p) => p.status === 'published' && (!task || p.services.some((y) => y.taskId === task))).map((p) => {
    const near = zone ? Math.min(...p.areas.map((a) => (zoneById(a) ? distanceKm(zone, zoneById(a)) : 99))) : 0;
    return { p, near, pub: publicProfile(c.db, p) };
  });
  list.sort((a, b) => (zone ? Math.round(a.near) - Math.round(b.near) : 0) || (b.p.photo ? 1 : 0) - (a.p.photo ? 1 : 0) || b.pub.stats.reviewCount - a.pub.stats.reviewCount);
  return { profiles: list.slice(0, Number(c.query?.limit) || 8).map((x) => ({
    ...x.pub, nearKm: zone ? Math.round(x.near * 10) / 10 : null, taskRateCents: task ? rateFor(x.p, [task]) : null,
    freeDate: nextFreeSlot(c.db, x.p, c.now)?.date || null, // el primer día con un hueco de verdad en su agenda
  })) };
});

// ── Perfiles públicos
route('GET', '/api/profiles/:id', (c) => {
  const p = profileOf(c.db, c.params.id);
  const mine = c.user && p?.userId === c.user.id, pair = c.user && p && linkFor(c.db, c.user.id, p.id);
  if (!p || (['draft', 'privado'].includes(p.status) && !mine && !pair && !(c.user && convOf(c.db, c.user.id, p.id)))) fail(404, 'Este perfil no existe o ya no está publicado');
  const reviews = c.db.reviews.filter((r) => r.profileId === p.id && !r.hidden).sort((a, b) => b.at - a.at).slice(0, 3).map(reviewView);
  return { profile: publicProfile(c.db, p, { full: true }), reviews, next: nextFreeSlot(c.db, p, c.now), pair: pair ? { conversationId: convOf(c.db, c.user.id, p.id)?.id, relationId: relId(c.user.id, p.id), rateCents: pair.rateCents } : null };
});
// Calendario de un perfil profesional: para cada día, las horas de inicio libres con esa duración.
// Disponibilidad pública: el mismo motor (checkSlot) que resultados, solicitudes y agenda. Solo dice qué
// horas de inicio se pueden reservar y el estado del día; nunca quién, dónde ni por qué está ocupado.
route('GET', '/api/profiles/:id/availability', (c) => {
  const p = profileOf(c.db, c.params.id);
  if (!openTo(c.db, p, c.user?.id)) fail(404, 'Este perfil no está disponible');
  const minDur = p.minDurationMin || 60;
  const dur = Math.min(Math.max(Number(c.query.dur) || 120, minDur), 600);
  const today = localParts(c.now).date;
  const horizon = addDays(today, CONFIG.booking.publicHorizonDays || 120);
  const from = /^\d{4}-\d{2}-\d{2}$/.test(c.query.from || '') && c.query.from > today ? c.query.from : today;
  const days = Math.min(Number(c.query.days) || 42, 120);
  const zoneId = c.query.zone || null;
  const startsOn = (date) => {
    // all: horas que encajan en su horario; ok: reservables; taken: no reservables por otra visita o bloqueo
    // (las que fallan solo por antelación o porque ya han pasado no cuentan como «completo»).
    const all = [], ok = [];
    let taken = 0;
    for (const [a, b] of windowsFor(p, date)) for (let st = a; st + dur <= b; st += 30) {
      all.push(st);
      const chk = checkSlot(c.db, p, { date, start: st, dur }, { now: c.now, zoneId });
      if (chk.ok) ok.push(st); else if (chk.reasons.some((r) => !['past', 'notice'].includes(r.code))) taken++;
    }
    return { all, ok, taken };
  };
  const out = {}, state = {};
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    if (date > horizon) break;
    const { all, ok, taken } = startsOn(date);
    out[date] = ok;
    const works = windowsFor(p, date).length > 0;
    state[date] = !works ? 'off' : !all.length ? 'short' : !ok.length ? (taken ? 'full' : 'off') : taken ? 'partial' : 'free';
  }
  let nextFree = null;
  for (let i = 0; i <= 90 && !nextFree; i++) { const date = addDays(today, i); const { ok } = startsOn(date); if (ok.length) nextFree = { date, start: ok[0] }; }
  return { dur, minDur, rateCents: p.rateCents, today, from, horizon, days: out, state, nextFree, firstName: p.firstName };
});
// Horas de un día para los desplegables «Llegada» y «Salida»: cada hora de llegada posible y hasta qué
// hora seguida puede quedarse (mismo motor que todo lo demás; no dice qué ocupa el resto del día).
// Horas reservables de un día: cada llegada posible con la hora más tardía a la que puede quedarse.
function dayStarts(c, p, date, zoneId, opts = {}) {
  const minDur = p.minDurationMin || 60;
  const can = (st, dur) => checkSlot(c.db, p, { date, start: st, dur }, { now: c.now, zoneId, ...opts }).ok;
  const starts = [];
  for (const [a, b] of windowsFor(p, date)) for (let st = a; st + minDur <= b; st += 30) {
    if (!can(st, minDur)) continue;
    let end = st + minDur;
    while (end + 30 <= b && can(st, end + 30 - st)) end += 30;
    starts.push({ start: st, maxEnd: end });
  }
  return starts;
}
const mergeIv = (list) => { const out = []; for (const x of [...list].sort((a, b) => a.start - b.start)) { const l = out[out.length - 1]; if (l && x.start <= l.end) l.end = Math.max(l.end, x.end); else out.push({ ...x }); } return out; };
// Franjas libres de un día a partir de las llegadas posibles. «max» solo si no puede llenar toda la franja (su límite de horas).
const freeIv = (starts) => {
  const out = mergeIv(starts.map((x) => ({ start: x.start, end: x.maxEnd })));
  for (const f of out) { const max = Math.max(...starts.filter((x) => x.start >= f.start && x.start < f.end).map((x) => x.maxEnd - x.start)); if (max < f.end - f.start) f.max = max; }
  return out;
};
route('GET', '/api/profiles/:id/day', (c) => {
  const p = profileOf(c.db, c.params.id);
  if (!openTo(c.db, p, c.user?.id)) fail(404, 'Este perfil no está disponible');
  const date = String(c.query.date || '');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) fail(400, 'Indica una fecha');
  const starts = dayStarts(c, p, date, c.query.zone || null);
  return { date, minDur: p.minDurationMin || 60, rateCents: p.rateCents, starts, free: freeIv(starts) };
});
// Semana pública: para cada día, el horario que ella ha publicado, lo que está libre para reservar y lo
// ocupado (visitas, otras casas y bloqueos), sin decir dónde ni con quién.
route('GET', '/api/profiles/:id/week', (c) => {
  const p = profileOf(c.db, c.params.id);
  if (!openTo(c.db, p, c.user?.id)) fail(404, 'Este perfil no está disponible');
  const today = localParts(c.now).date;
  const from = /^\d{4}-\d{2}-\d{2}$/.test(String(c.query.from || '')) ? String(c.query.from) : today;
  const zoneId = c.query.zone || null;
  const days = [];
  for (let k = 0; k < 7; k++) {
    const date = addDays(from, k);
    const windows = windowsFor(p, date).map(([start, end]) => ({ start, end }));
    if (date < today) { days.push({ date, past: true, windows, free: [], busy: [] }); continue; }
    const free = freeIv(dayStarts(c, p, date, zoneId));
    const busy = mergeIv(busyFor(c.db, p.id, date).flatMap((b) => windows.map((w) => ({ start: Math.max(b.start, w.start), end: Math.min(b.end, w.end) }))).filter((x) => x.end > x.start)).map(({ start, end }) => ({ start, end }));
    days.push({ date, windows, free, busy });
  }
  return { from, today, minDur: p.minDurationMin || 60, firstName: p.firstName, days };
});
route('POST', '/api/profiles/:id/match', (c) => {
  const p = profileOf(c.db, c.params.id);
  if (!p || (p.status === 'privado' && !openTo(c.db, p, c.user?.id))) fail(404, 'Perfil no encontrado');
  const tasks = c.body.tasks?.length ? c.body.tasks : ['habitual'];
  const spec = resolveSpecFor(c.db, p, c.body.spec || { type: 'none' }, { tasks, now: c.now });
  const slots = expandSpec(spec);
  const m = matchProfile(c.db, p, { slots, tasks, flexMin: c.body.flexMin || 0, now: c.now, zoneId: c.body.zoneId || null });
  return { ...card(c.db, p, { zoneId: c.body.zoneId || p.areas[0], radiusKm: c.body.radiusKm || 3, tasks, slots, now: c.now, clientId: c.user?.id || null }, slots.length ? m : null), spec, paused: !openTo(c.db, p, c.user?.id) };
});
function reviewView(r) {
  return { id: r.id, stars: r.stars, categories: r.categories, text: r.text, task: taskById(r.task)?.name || r.task, kind: r.kind, verified: r.verified, fictitious: r.fictitious, response: r.response, at: r.at, authorName: r.authorName };
}
route('GET', '/api/profiles/:id/reviews', (c) => {
  const p = profileOf(c.db, c.params.id);
  if (!p || (p.status === 'privado' && !openTo(c.db, p, c.user?.id))) fail(404, 'Perfil no encontrado');
  let list = c.db.reviews.filter((r) => r.profileId === p.id && !r.hidden);
  if (c.query.task) list = list.filter((r) => r.task === c.query.task);
  list.sort(c.query.sort === 'best' ? (a, b) => b.stars - a.stars || b.at - a.at : (a, b) => b.at - a.at);
  return { stats: stats(c.db, p.id), reviews: list.map(reviewView), profile: publicProfile(c.db, p) };
});
route('POST', '/api/reviews/:id/report', (c) => {
  const u = needUser(c);
  const r = c.db.reviews.find((x) => x.id === c.params.id) || fail(404, 'Opinión no encontrada');
  c.db.reports.push({ id: uid('rp'), kind: 'review', targetId: r.id, by: u.id, reason: String(c.body.reason || 'Sin motivo').slice(0, 300), status: 'abierta', at: c.now });
  return { ok: true, message: 'Gracias. El equipo de soporte revisará esta opinión.' };
});

// ── Favoritos
route('GET', '/api/favorites', (c) => {
  const u = needUser(c);
  return { ids: c.db.favorites.filter((f) => f.userId === u.id).map((f) => f.profileId) };
});
route('POST', '/api/favorites', (c) => {
  const u = needUser(c);
  for (const id of [].concat(c.body.ids || c.body.id || [])) if (profileOf(c.db, id) && !c.db.favorites.some((f) => f.userId === u.id && f.profileId === id)) c.db.favorites.push({ userId: u.id, profileId: id, at: c.now });
  return { ids: c.db.favorites.filter((f) => f.userId === u.id).map((f) => f.profileId) };
});
route('DELETE', '/api/favorites/:id', (c) => {
  const u = needUser(c);
  c.db.favorites = c.db.favorites.filter((f) => !(f.userId === u.id && f.profileId === c.params.id));
  return { ids: c.db.favorites.filter((f) => f.userId === u.id).map((f) => f.profileId) };
});

// ── Viviendas privadas
route('GET', '/api/homes', (c) => {
  const u = needUser(c), p = c.query.profile ? profileOf(c.db, c.query.profile) : null;
  return { homes: c.db.homes.filter((h) => h.userId === u.id).map((h) => ({ ...h, zone: zoneById(h.zoneId)?.name || h.town, ...(p ? { covered: covers(c.db, p, u.id, h.zoneId) } : {}) })) };
});
// Un sitio fuera de los barrios de la lista guarda su población. Sirve para organizarse con alguien conectado.
const townOf = (b) => String(b.town || '').trim().replace(/\s+/g, ' ').slice(0, 60);
// Si escribe un barrio de la lista, se usa ese (sirve para calcular los trayectos).
const placeZone = (b) => { const n = (x) => String(x).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim(), t = n(townOf(b)); return b.zoneId === 'otro' && t ? { ...b, zoneId: ZONES.find((z) => n(z.name) === t)?.id || 'otro' } : b; };
function addHome(c, u, b0) {
  const b = placeZone(b0);
  if (!b.address || String(b.address).trim().length < 5) fail(400, 'Escribe la dirección completa', { field: 'address' });
  const town = b.zoneId === 'otro' ? townOf(b) : '';
  if (b.zoneId === 'otro' && town.length < 2) fail(400, 'Escribe la población', { field: 'town' });
  if (!town && !zoneById(b.zoneId)) fail(400, 'Elige el barrio de la vivienda', { field: 'zoneId' });
  if (b.profileId && !linkFor(c.db, u.id, b.profileId)) {
    const p = profileOf(c.db, b.profileId);
    const cov = p && coversZone(p, b.zoneId, p.radiusKm || 2);
    if (!cov?.ok) fail(409, `${p?.firstName || 'Esta persona'} no trabaja en ${zoneById(b.zoneId)?.name || town}. Puedes elegir otra dirección o buscar a alguien de esa zona.`, { field: 'zoneId', code: 'coverage' });
  }
  if (b.cp && !/^\d{5}$/.test(String(b.cp).trim())) fail(400, 'El código postal tiene 5 números', { field: 'cp' });
  const h = { id: uid('home'), userId: u.id, kind: HOME_KINDS[b.kind] ? b.kind : 'casa', alias: String(b.alias || 'Casa').slice(0, 30), address: String(b.address).trim().slice(0, 120), floor: String(b.floor || '').trim().slice(0, 40), cp: String(b.cp || '').trim(), zoneId: town ? null : b.zoneId, ...(town ? { town } : {}), lift: !!b.lift, pets: String(b.pets || ''), products: b.products === 'profesional' ? 'profesional' : 'cliente', notes: String(b.notes || '').slice(0, 500), access: String(b.access || '').slice(0, 300), createdAt: c.now };
  c.db.homes.push(h);
  return h;
}
route('POST', '/api/homes', (c) => ({ home: addHome(c, needUser(c), c.body) }));
route('PUT', '/api/homes/:id', (c) => {
  const u = needUser(c);
  const h = c.db.homes.find((x) => x.id === c.params.id && x.userId === u.id) || fail(404, 'Vivienda no encontrada');
  const b = c.body;
  if ('address' in b && String(b.address || '').trim().length < 5) fail(400, 'Escribe la dirección completa', { field: 'address' });
  if (b.cp && !/^\d{5}$/.test(String(b.cp).trim())) fail(400, 'El código postal tiene 5 números', { field: 'cp' });
  const ahead = c.db.visits.filter((v) => v.homeId === h.id && ACTIVE_VISIT.has(v.status) && localToMs(v.date, v.start + v.dur) > c.now);
  b.zoneId = placeZone(b).zoneId;
  const zone = b.zoneId === 'otro' ? null : b.zoneId, town = b.zoneId === 'otro' ? townOf(b) : '';
  if (b.zoneId === 'otro' && town.length < 2) fail(400, 'Escribe la población', { field: 'town' });
  if (b.zoneId && (zone !== h.zoneId || town !== (h.town || ''))) {
    if (!town && !zoneById(zone)) fail(400, 'Elige el barrio', { field: 'zoneId' });
    if (ahead.length || c.db.requests.some((r) => r.homeId === h.id && ['enviada', 'contrapropuesta', 'pendiente_pago'].includes(r.status))) fail(409, 'Hay visitas en esta casa. Para otro barrio, añádela como una nueva.', { field: 'zoneId' });
    h.zoneId = zone; if (town) h.town = town; else delete h.town;
  }
  // Si cambia la dirección, quien tiene visitas confirmadas allí se entera.
  const moved = ['address', 'floor', 'cp'].some((k) => k in b && String(b[k] || '').trim() !== (h[k] || ''));
  if ('address' in b) h.address = String(b.address).trim().slice(0, 120);
  if ('floor' in b) h.floor = String(b.floor || '').trim().slice(0, 40);
  if ('cp' in b) h.cp = String(b.cp || '').trim();
  if (HOME_KINDS[b.kind]) h.kind = b.kind;
  if (moved) for (const id of new Set(ahead.map((v) => v.proUserId))) { const v = ahead.filter((x) => x.proUserId === id).sort((x, y) => localToMs(x.date, x.start) - localToMs(y.date, y.start))[0]; notify(c.db, c.now, id, `${firstName(c.db, u.id)} ha cambiado la dirección. Míralo antes de ir.`, `/visitas/${v.id}`, { kind: 'action', group: v.requestId }); }
  for (const [k, max] of [['alias', 30], ['pets', 60], ['notes', 500], ['access', 300]]) if (k in b) h[k] = String(b[k] ?? '').slice(0, max);
  if ('lift' in b) h.lift = !!b.lift;
  if ('products' in b) h.products = b.products === 'profesional' ? 'profesional' : 'cliente';
  // Características que ayudan a calcular el tiempo. No se guardan códigos de alarma ni contraseñas.
  for (const [k, max] of [['sizeM2', 1000], ['rooms', 20], ['baths', 10]]) if (k in c.body) { const n = c.body[k] === '' || c.body[k] == null ? null : Math.round(Number(c.body[k])); if (n != null && !(n >= 0 && n <= max)) fail(400, 'Revisa las características de la vivienda', { field: k }); h[k] = n; }
  if ('equipment' in c.body) h.equipment = (c.body.equipment || []).map((x) => String(x).slice(0, 40)).slice(0, 12);
  if ('habitualTasks' in c.body) h.habitualTasks = (c.body.habitualTasks || []).filter((t) => taskById(t)).slice(0, 12);
  return { home: h };
});
route('GET', '/api/homes/:id', (c) => {
  const u = needUser(c);
  const h = c.db.homes.find((x) => x.id === c.params.id) || fail(404, 'No encontrado');
  if (h.userId !== u.id && !homeVisibleToPro(c.db, u, h, c.now)) fail(403, 'No tienes permiso para ver esta dirección');
  return { home: homeView(c.db, u, h.id, c.now) };
});

// ── Métodos de pago de prueba
route('GET', '/api/paymethods', (c) => ({ methods: c.db.payMethods.filter((m) => m.userId === needUser(c).id) }));
route('POST', '/api/paymethods', (c) => {
  const u = needUser(c);
  if (!c.caps.cards) fail(409, 'Aquí no se paga con tarjeta. Pagáis entre vosotros y lo anotáis.', { code: 'no_cards' });
  const last4 = Object.keys(SIM_CARDS).includes(c.body.last4) ? c.body.last4 : '4242';
  const pm = { id: uid('pm'), userId: u.id, label: 'Tarjeta de prueba', last4, test: true, createdAt: c.now };
  c.db.payMethods.push(pm);
  return { method: pm };
});

// ── Conversaciones
function convView(db, user, cv) {
  const p = profileOf(db, cv.profileId);
  const isClient = cv.clientId === user.id;
  const msgs = db.messages.filter((m) => m.convId === cv.id);
  const last = msgs[msgs.length - 1];
  const reqs = db.requests.filter((r) => r.clientId === cv.clientId && r.profileId === cv.profileId).sort((a, b) => b.createdAt - a.createdAt);
  return {
    id: cv.id, profileId: cv.profileId, title: isClient ? proName(p) : firstName(db, cv.clientId), hue: isClient ? p.hue : 200, isClient, photo: isClient ? p.photo || null : null, firstName: isClient ? p.firstName : firstName(db, cv.clientId), lastInitial: isClient ? p.lastInitial : '',
    last: last ? { text: last.kind === 'proposal' ? 'Propuesta de visitas' : last.kind === 'image' ? 'Foto' : last.kind === 'audio' ? 'Nota de voz' : last.text, at: last.at, mine: last.senderId === user.id, status: last.status || 'enviado' } : null,
    unread: msgs.filter((m) => m.senderId !== user.id && m.at > (cv.lastRead?.[user.id] || 0)).length, blocked: cv.blockedBy.length > 0, blockedByMe: cv.blockedBy.includes(user.id),
    latestRequestId: reqs[0]?.id || null,
  };
}
const convFor = (c) => {
  const u = needUser(c);
  const cv = c.db.conversations.find((x) => x.id === c.params.id) || fail(404, 'Conversación no encontrada');
  if (cv.clientId !== u.id && cv.proUserId !== u.id) fail(403, 'No tienes acceso a esta conversación');
  return cv;
};
route('GET', '/api/conversations', (c) => {
  const u = needUser(c);
  const list = c.db.conversations.filter((x) => x.clientId === u.id || x.proUserId === u.id).map((cv) => convView(c.db, u, cv)).sort((a, b) => (b.last?.at || 0) - (a.last?.at || 0));
  return { conversations: list };
});
route('POST', '/api/conversations', (c) => {
  const u = needUser(c);
  const p = profileOf(c.db, c.body.profileId) || fail(404, 'Perfil no encontrado');
  if (p.userId === u.id) fail(400, 'No puedes escribirte a ti misma');
  if (p.status === 'privado' && !openTo(c.db, p, u.id) && !convOf(c.db, u.id, p.id)) fail(404, 'Perfil no encontrado');
  const cv = ensureConversation(c.db, c.now, u.id, p);
  if (c.body.text) postMessage(c, cv, c.body.text, c.body.clientMsgId);
  return { conversation: convView(c.db, u, cv) };
});
// Detección de datos de contacto: teléfonos (9+ cifras, también separadas o escritas con
// palabras), correos y enlaces. Se prefiere bloquear de más y explicar por qué.
const NUM_WORDS = { cero: 0, uno: 1, una: 1, dos: 2, tres: 3, cuatro: 4, cinco: 5, seis: 6, siete: 7, ocho: 8, nueve: 9 };
export function containsContact(text) {
  const t = String(text).toLowerCase();
  if (/[\w.+-]+\s*(@|\(at\)|\[at\]| arroba )\s*[\w-]+\s*(\.|\(dot\)| punto )\s*[a-z]{2,}/.test(t)) return true;
  if (/(https?:\/\/|www\.|wa\.me|t\.me\/|instagram\.com|facebook\.com)/.test(t)) return true;
  const digits = t.replace(/\b(cero|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve)\b/g, (w) => NUM_WORDS[w]).replace(/[^\d]+(?=\d)/g, (sep) => (sep.length <= 3 ? '' : ' '));
  return /(?:^|\D)(?:\+?34)?[6789]\d{8}(?:\D|$)/.test(digits);
}
const hasBooking = (db, cv) => everLinked(db, cv.clientId, cv.profileId) || db.requests.some((r) => r.clientId === cv.clientId && r.proUserId === cv.proUserId && db.visits.some((v) => v.requestId === r.id && v.status !== 'cancelada'));
const convOf = (db, clientId, profileId) => db.conversations.find((x) => x.clientId === clientId && x.profileId === profileId) || null;
// Mensaje con botones (cambio de hora, más tiempo, tareas…): guarda solo el número de lo que enseña.
function cardMessage(db, now, clientId, profileId, senderId, kind, text, extra = {}) {
  const cv = convOf(db, clientId, profileId);
  if (!cv) return null;
  const m = { id: uid('msg'), convId: cv.id, senderId, kind, text, at: now, ...extra };
  db.messages.push(m);
  return m;
}
function postMessage(c, cv, text, clientMsgId, image, audio) {
  const u = c.user;
  if (cv.blockedBy.length) fail(403, 'Esta conversación está bloqueada');
  const t = String(text || '').trim();
  let img = null;
  if (image) {
    const m = /^data:(image\/(?:jpeg|png));base64,([A-Za-z0-9+/=]+)$/.exec(String(image));
    if (!m) fail(400, 'Solo se pueden enviar fotos JPG o PNG');
    if (m[2].length > 2_000_000) fail(400, 'La foto es demasiado grande');
    img = image;
  }
  let voice = null;
  if (audio) {
    const m = /^data:(audio\/(?:webm|mp4|ogg|mpeg|aac))(?:;codecs=[\w.,"-]+)?;base64,([A-Za-z0-9+/=]+)$/.exec(String(audio.src || ''));
    if (!m) fail(400, 'No hemos podido leer la nota de voz');
    if (m[2].length > 1_400_000) fail(400, 'La nota de voz es demasiado larga. Puede durar hasta un minuto.');
    voice = { src: `data:${m[1]};base64,${m[2]}`, seconds: Math.min(60, Math.max(1, Math.round(Number(audio.seconds) || 1))) };
  }
  if (!t && !img && !voice) fail(400, 'Escribe un mensaje');
  // Hasta que haya una visita aceptada entre ambas personas no se comparten teléfonos, correos
  // ni enlaces: protege a las dos partes (pagos, seguridad y opiniones verificadas).
  if (t && containsContact(t) && !hasBooking(c.db, cv)) fail(422, 'Por seguridad, los teléfonos, correos y enlaces se pueden compartir cuando haya una visita aceptada. Mientras tanto, habla aquí: el chat es privado.', { code: 'contact_blocked' });
  if (clientMsgId) {
    const dup = c.db.messages.find((m) => m.convId === cv.id && m.clientMsgId === clientMsgId);
    if (dup) return dup;
  }
  const m = { id: uid('msg'), convId: cv.id, senderId: u.id, text: t.slice(0, 2000), kind: voice ? 'audio' : img ? 'image' : 'text', image: img && c.keep(img), ...(voice ? { audio: { ...voice, src: c.keep(voice.src) } } : {}), at: c.now, clientMsgId: clientMsgId || null, status: 'enviado' };
  c.db.messages.push(m);
  const other = cv.clientId === u.id ? cv.proUserId : cv.clientId;
  notify(c.db, c.now, other, `Nuevo mensaje de ${cv.clientId === u.id ? firstName(c.db, u.id) : proName(profileOf(c.db, cv.profileId))}`, `/mensajes/${cv.id}`, { group: cv.id, dedupe: `msg:${cv.id}:${Math.floor(c.now / 600000)}` });
  return m;
}
// Las fotos y las notas de voz pesan: la conversación llega sin ellas y cada una se pide al verla.
const light = (m) => (m.image ? { image: null, media: true } : m.audio ? { audio: { seconds: m.audio.seconds }, media: true } : {});
route('GET', '/api/messages/:id/media', (c) => {
  const m = c.db.messages.find((x) => x.id === c.params.id) || fail(404, 'Ya no está');
  convFor({ ...c, params: { id: m.convId } });
  return { src: c.media(m.image || m.audio?.src) || fail(404, 'Ya no está') };
});
route('GET', '/api/conversations/:id', (c) => {
  const cv = convFor(c);
  const u = c.user;
  cv.lastRead = cv.lastRead || {};
  cv.lastRead[u.id] = c.now;
  const p = profileOf(c.db, cv.profileId);
  const messages = c.db.messages.filter((m) => m.convId === cv.id).map((m) => ({ ...m, ...light(m), mine: m.senderId === u.id }));
  const reqIds = [...new Set(messages.filter((m) => m.requestId).map((m) => m.requestId))];
  const requests = Object.fromEntries(reqIds.map((id) => [id, requestSummary(c.db, u, c.db.requests.find((r) => r.id === id))]));
  const latest = c.db.requests.filter((r) => r.clientId === cv.clientId && r.profileId === cv.profileId).sort((a, b) => b.createdAt - a.createdAt)[0];
  return { conversation: convView(c.db, u, cv), messages, requests, summary: latest ? requestSummary(c.db, u, latest) : null, profile: publicProfile(c.db, p), cards: ORG.cards(c, cv, messages), now: ORG.facts(c, cv), rev: ORG.rev(c, cv) };
});
// Lo que pregunta el chat cada pocos segundos: si ha cambiado algo. Pesa muy poco (sin fotos ni audios).
route('GET', '/api/conversations/:id/rev', (c) => ({ rev: ORG.rev(c, convFor(c)) }));
route('POST', '/api/conversations/:id/messages', (c) => { const m = postMessage(c, convFor(c), c.body.text, c.body.clientMsgId, c.body.image, c.body.audio); return { message: { ...m, ...light(m) } }; });
route('POST', '/api/conversations/:id/block', (c) => {
  const cv = convFor(c);
  if (c.body.unblock) cv.blockedBy = cv.blockedBy.filter((x) => x !== c.user.id);
  else if (!cv.blockedBy.includes(c.user.id)) cv.blockedBy.push(c.user.id);
  return { ok: true };
});
route('POST', '/api/conversations/:id/report', (c) => {
  const cv = convFor(c);
  c.db.reports.push({ id: uid('rp'), kind: 'conversation', targetId: cv.id, by: c.user.id, reason: String(c.body.reason || '').slice(0, 300), status: 'abierta', at: c.now });
  return { ok: true, message: 'Hemos recibido tu denuncia. Soporte la revisará.' };
});
// Propuesta desde el chat
// Propuesta desde el chat. Quien presta el servicio puede fijar precio por hora (o cerrado, si la
// tarifa lo permite), suplemento y notas; el cliente recibe una tarjeta con su total.
function proposalTerms(c, p) {
  const b = c.body;
  const t = {};
  if (b.rateCents != null && b.rateCents !== '') { const rc = Math.round(Number(b.rateCents)); if (!(rc >= 500 && rc <= 10000)) fail(400, 'El precio por hora debe estar entre 5 y 100 €'); t.rateCents = rc; }
  if (b.fixedCents != null && b.fixedCents !== '') { const fc = Math.round(Number(b.fixedCents)); if (!(fc >= 1000 && fc <= 100000)) fail(400, 'El precio cerrado debe estar entre 10 y 1.000 €'); t.fixedCents = fc; }
  if (b.supplementCents != null && b.supplementCents !== '') { const sc = Math.round(Number(b.supplementCents)); if (!(sc >= 0 && sc <= 5000)) fail(400, 'El suplemento debe estar entre 0 y 50 €'); t.supplementCents = sc; }
  if (b.products) t.products = String(b.products).slice(0, 60);
  return t;
}
route('POST', '/api/conversations/:id/proposals', (c) => {
  const cv = convFor(c);
  const p = profileOf(c.db, cv.profileId);
  const byPro = cv.proUserId === c.user.id, pair = linkFor(c.db, cv.clientId, p.id), direct = isDirect(c.db, cv.clientId, p.id);
  if (!openTo(c.db, p, cv.clientId)) fail(409, byPro ? 'Tu perfil no acepta visitas nuevas ahora' : `${p.firstName} no acepta visitas nuevas ahora. Escríbele por el chat.`);
  const slots = expandSpec(c.body.spec).map((x) => ({ date: String(x.date), start: Number(x.start), dur: Number(x.dur) })).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  if (!slots.length) fail(400, 'Indica al menos una fecha');
  if (slots.some((x) => !/^\d{4}-\d{2}-\d{2}$/.test(x.date) || !Number.isInteger(x.start) || !Number.isInteger(x.dur) || x.dur <= 0 || x.start < 0 || x.start + x.dur > 1440)) fail(400, 'Revisa las fechas y las horas');
  const tasks = c.body.tasks?.length ? c.body.tasks : ['habitual'];
  // Con varias viviendas, el hogar dice cuál; si propone quien limpia, la última en la que ha estado. Quien acepta puede cambiarla.
  const lastHome = c.db.requests.filter((r) => r.clientId === cv.clientId && r.profileId === p.id && r.homeId).sort((a, b) => b.createdAt - a.createdAt)[0]?.homeId;
  const home = (!byPro && c.body.homeId ? c.db.homes.find((h) => h.id === c.body.homeId && h.userId === cv.clientId) || fail(404, 'Vivienda no encontrada') : null) || c.db.homes.find((h) => h.id === lastHome && h.userId === cv.clientId) || c.db.homes.find((h) => h.id === pair?.homeId && h.userId === cv.clientId) || c.db.homes.find((h) => h.userId === cv.clientId && covers(c.db, p, cv.clientId, h.zoneId)) || c.db.homes.find((h) => h.userId === cv.clientId);
  if (!byPro && home && !covers(c.db, p, cv.clientId, home.zoneId)) fail(409, `${p.firstName} no trabaja en ${zoneById(home.zoneId)?.name || home.town}`);
  // Si ella ofreció justo ese hueco, no hace falta la antelación habitual: ya ha dicho que puede.
  const offered = (s) => !byPro && c.db.messages.some((m) => m.convId === cv.id && m.kind === 'availability' && m.gaps?.some((g) => g.date === s.date && g.start <= s.start && s.start + s.dur <= g.end));
  const per = checkSlots(c.db, p, slots, { now: c.now, tasks, ignoreNotice: byPro || slots.every(offered), zoneId: home?.zoneId || null, excludeHomeIds: ownHomes(c.db, cv.clientId, p.id) });
  const no = per.filter((x) => !x.check.ok);
  if (no.length) fail(409, no.map((x) => `${fmtSlot(x)}: ${x.check.reasons.map(byPro ? (r) => r.text : publicReason).join('. ')}`).join('. '), { conflicts: no.map((x) => ({ date: x.date, start: x.start, dur: x.dur })) });
  if (!byPro && !direct && !c.body.preview && !c.db.payMethods.some((m) => m.userId === cv.clientId)) fail(400, 'Añade una tarjeta antes de enviar la solicitud', { step: 'pago' });
  if (!byPro && !c.body.preview && !home) fail(400, 'Di dónde será la visita antes de enviarla', { step: 'hogar' });
  const terms = byPro ? proposalTerms(c, p) : {};
  const r = createRequestRecord(c, { client: userOf(c.db, cv.clientId), profile: p, slots, tasks, spec: c.body.spec, priorities: c.body.priorities || [], homeId: home?.id || null, zoneId: home ? home.zoneId : p.areas[0] || null, payMethodId: byPro || direct ? null : (c.db.payMethods.find((m) => m.id === c.body.payMethodId && m.userId === cv.clientId) || c.db.payMethods.find((m) => m.userId === cv.clientId))?.id || null, by: byPro ? 'pro' : 'client', conv: cv, note: c.body.note || '', terms, preview: !!c.body.preview });
  r.payPlan = PAY_PLANS[c.body.payPlan] ? c.body.payPlan : ORG.payPlanOf(c.db, cv.clientId, p.id);
  if (c.body.preview) return { preview: requestSummary(c.db, c.user, r) };
  if (!byPro) { preauthorize(c.db, c.now, r); }
  return { request: requestSummary(c.db, c.user, r) };
});

// ── Relaciones: todo lo que comparten un hogar y una profesional, con una sola referencia
// («Con Sara» para el hogar, «Casa de Jaime» para ella). No es una tabla aparte: se calcula de las
// solicitudes, visitas, conversación y pagos que ya existen, para que todo diga lo mismo.
const PAY_PLANS = { visita: 'Después de cada visita', semana: 'Cada semana', quincena: 'Cada dos semanas', mes: 'Cada mes' };
const relId = (clientId, profileId) => `${clientId}~${profileId}`;
function relationFor(c, id) {
  const u = needUser(c);
  const [clientId, profileId] = String(id).split('~');
  const p = profileOf(c.db, profileId);
  if (!p || !clientId) fail(404, 'No encontramos esta relación');
  const role = u.id === clientId ? 'client' : u.id === p.userId ? 'pro' : null;
  if (!role) fail(403, 'No tienes acceso a esta relación');
  const reqs = c.db.requests.filter((r) => r.clientId === clientId && r.profileId === profileId);
  const visits = c.db.visits.filter((v) => v.clientId === clientId && v.profileId === profileId && !v.historical);
  if (!reqs.length && !visits.length && !everLinked(c.db, clientId, profileId)) fail(404, 'Todavía no tenéis ninguna visita');
  return { u, role, clientId, p, reqs, visits };
}
function relationView(c, { u, role, clientId, p, reqs, visits }) {
  const client = userOf(c.db, clientId);
  const conv = c.db.conversations.find((x) => x.clientId === clientId && x.profileId === p.id);
  const byTime = (a, b) => localToMs(a.date, a.start) - localToMs(b.date, b.start);
  const upcoming = visits.filter((v) => ACTIVE_VISIT.has(v.status) || v.status === 'pausada').sort(byTime);
  const past = visits.filter((v) => !ACTIVE_VISIT.has(v.status) && v.status !== 'pausada' && !v.joinedTo).sort(byTime).reverse();
  const done = visits.filter((v) => v.status === 'completada').length;
  const habitual = reqs.filter((r) => isWeekly(r) && ['aceptada'].includes(r.status)).sort((a, b) => b.createdAt - a.createdAt)[0] || null;
  const series = seriesOf(c, { role, reqs, visits });
  const pending = reqs.filter((r) => ['enviada', 'contrapropuesta', 'pendiente_pago'].includes(r.status)).map((r) => ({ id: r.id, kind: r.kind, weekly: isWeekly(r), status: r.status, pendingWith: r.pendingWith, payPlan: r.payPlan || 'visita', count: versionOf(r).slots.length }));
  const homes = homesOfRelation(c.db, reqs, role);
  const vrow = (v) => ({ ...visitLite(c.db, v, role), home: homes.length > 1 ? homeLabel(c.db, v.homeId, role) : null, requestId: v.requestId, series: isWeekly(c.db.requests.find((r) => r.id === v.requestId)), pendingChange: c.db.changes.some((ch) => ch.status === 'pendiente' && ch.visitIds.includes(v.id)) });
  const plan = ORG.payPlanOf(c.db, clientId, p.id);
  const owed = visits.filter((v) => ['pendiente_periodo', 'directo'].includes(v.billing) && !['declarado', 'confirmado'].includes(v.cash?.status));
  const failedV = visits.filter((v) => v.billing === 'fallido');
  const amount = (v) => (role === 'client' ? v.breakdown.total : v.breakdown.proReceives);
  const period = owed.length || failedV.length ? { owedCents: owed.reduce((a, v) => a + amount(v), 0), owedCount: owed.length, serviceCents: owed.reduce((a, v) => a + v.breakdown.service, 0), nextCharge: owed.map((v) => v.periodEnd).sort()[0] || null, failedCount: failedV.length, failedCents: failedV.reduce((a, v) => a + amount(v), 0) } : null;
  const kinds = kindsOf(c.db, [...new Set([...visits.map((v) => v.homeId), linkFor(c.db, clientId, p.id)?.homeId].filter(Boolean))]);
  return {
    period, places: { home: !kinds.length || kinds.includes('casa'), other: kinds.some((k) => k !== 'casa') },
    id: relId(clientId, p.id), role,
    title: role === 'client' ? `Con ${p.firstName}` : placeOf(c.db, clientId, p.id), pair: linkFor(c.db, clientId, p.id) ? { rateCents: linkFor(c.db, clientId, p.id).rateCents } : null,
    profile: publicProfile(c.db, p), clientName: client?.name?.split(' ')[0] || null,
    conversationId: conv?.id || null,
    stage: series.length ? 'habitual' : done ? 'conocidos' : 'primera',
    done, next: upcoming[0] ? vrow(upcoming[0]) : null, nextHome: role === 'pro' && upcoming[0]?.homeId ? homeView(c.db, u, upcoming[0].homeId, c.now) : null,
    upcoming: upcoming.slice(0, 40).map(vrow), past: past.slice(0, 20).map(vrow), pastCount: past.length,
    hadSeries: !!habitual,
    habitual: habitual && series.length ? { requestId: habitual.id, spec: habitual.spec, payPlan: plan, payPlanText: PAY_PLANS[plan], tasks: habitual.tasks } : null,
    absences: absencesOf(c.db, p.id, localParts(c.now).date).map((a) => ({ from: a.from, until: a.until })), uncovered: role === 'client' ? uncoveredOf(c, clientId, p.id) : [],
    myHomes: role === 'client' ? c.db.homes.filter((h) => h.userId === clientId).map((h) => ({ id: h.id, alias: h.alias, zoneId: h.zoneId, covered: covers(c.db, p, clientId, h.zoneId) })) : [], lastHomeId: role === 'client' ? [...visits].sort(byTime).at(-1)?.homeId || null : null,
    payPlan: plan, arrangement: ORG.arrangement(c.db, relId(clientId, p.id)), pending, payPlans: PAY_PLANS, series, termsToAnswer: termsOf(c.db, relId(clientId, p.id)).filter((t) => t.status === 'propuesto' && t.by !== role).length,
  };
}
route('GET', '/api/relations', (c) => {
  const u = needUser(c);
  const pairs = new Map();
  for (const r of c.db.requests) if (r.clientId === u.id || r.proUserId === u.id) pairs.set(relId(r.clientId, r.profileId), [r.clientId, r.profileId]);
  for (const l of c.db.links || []) if (!l.endedAt && (l.clientId === u.id || profileOf(c.db, l.profileId)?.userId === u.id)) pairs.set(relId(l.clientId, l.profileId), [l.clientId, l.profileId]);
  const out = [];
  for (const [id] of pairs) { try { const v = relationView(c, relationFor(c, id)); out.push({ id: v.id, title: v.title, stage: v.stage, next: v.next, done: v.done, profile: v.profile, clientName: v.clientName, role: v.role }); } catch {} }
  return { relations: out };
});
route('GET', '/api/relations/with/:profileId', (c) => {
  const u = needUser(c);
  const has = !!linkFor(c.db, u.id, c.params.profileId) || c.db.requests.some((r) => r.clientId === u.id && r.profileId === c.params.profileId && ['aceptada', 'completada', 'enviada', 'contrapropuesta'].includes(r.status));
  return { relation: has ? { id: relId(u.id, c.params.profileId) } : null, conversationId: convOf(c.db, u.id, c.params.profileId)?.id || null };
});
route('GET', '/api/relations/:id', (c) => ({ relation: relationView(c, relationFor(c, c.params.id)) }));

// ── Qué hacer cada día (plan de tareas de la relación)
// Ordena el trabajo dentro del tiempo acordado. No cambia el precio ni obliga: si no da tiempo, se dice qué queda pendiente.
function cleanDayPlan(b = {}) {
  const ids = (x) => [...new Set((Array.isArray(x) ? x : []).filter((id) => planItem(id)))];
  const tasks = ids(b.tasks);
  const skip = ids(b.skip).filter((id) => !tasks.includes(id));
  const first = tasks.includes(b.first) ? b.first : null;
  const note = String(b.note || '').trim().slice(0, 300);
  if (first) tasks.splice(tasks.indexOf(first), 1), tasks.unshift(first);
  const ifTime = ids(b.ifTime).filter((id) => !tasks.includes(id) && !skip.includes(id));
  return { tasks, first, skip, note, ifTime };
}
const emptyDay = (d) => !d || (!d.tasks.length && !d.skip.length && !d.note && !d.ifTime?.length);
// Un plan por relación y, si hay varias viviendas, otro para cada una. El general vale donde la vivienda no dice nada.
const planId = (clientId, profileId, homeId) => relId(clientId, profileId) + (homeId ? `~${homeId}` : '');
function planOf(db, clientId, profileId, homeId = null) {
  return (db.taskPlans || []).find((x) => x.id === planId(clientId, profileId, homeId)) || null;
}
// Cómo se llama cada vivienda para cada parte: el hogar ve el nombre que le puso; quien limpia, el barrio (numerado si coincide).
function homeLabel(db, homeId, role) {
  const h = db.homes.find((x) => x.id === homeId);
  if (!h) return null;
  if (role === 'client') return h.alias || 'Vivienda';
  const zone = zoneById(h.zoneId)?.name || h.town || 'Vivienda';
  const same = db.homes.filter((x) => x.userId === h.userId && x.zoneId === h.zoneId);
  return same.length > 1 ? `${zone} (${same.indexOf(h) + 1})` : zone;
}
const homesOfRelation = (db, reqs, role) => [...new Set(reqs.filter((r) => r.status === 'aceptada').map((r) => r.homeId).filter(Boolean))].map((id) => ({ id, name: homeLabel(db, id, role) })).filter((h) => h.name);
function requestPlan(db, v) {
  const r = db.requests.find((x) => x.id === v.requestId);
  const fromTask = { habitual: ['cocina', 'banos', 'dormitorios', 'salon', 'suelos', 'polvo'], fondo: ['cocina', 'banos', 'dormitorios', 'salon', 'suelos', 'polvo'], colada: ['colada'], plancha: ['plancha'], camas: ['camas'], orden: ['orden'], cristales: ['cristales'] };
  const kind = db.homes.find((h) => h.id === v.homeId)?.kind;
  if (isWork(kind)) fromTask.habitual = fromTask.fondo = ['banos', 'suelos', 'polvo', 'papeleras'];
  return [...new Set((r?.tasks || []).flatMap((t) => fromTask[t] || []))];
}
const planIds = (d) => [...(d?.tasks || []), ...(d?.ifTime || []), ...(d?.skip || [])];
const kindsOf = (db, ids) => [...new Set(ids.map((id) => db.homes.find((h) => h.id === id)?.kind || 'casa'))];
// Lo de una vez al mes (días «8» del plan) se suma en la primera visita de cada mes.
function monthlyFor(db, v) {
  for (const plan of [v.homeId && planOf(db, v.clientId, v.profileId, v.homeId), planOf(db, v.clientId, v.profileId)]) {
    const m = plan?.days?.['8'];
    if (emptyDay(m)) continue;
    const month = db.visits.filter((x) => x.clientId === v.clientId && x.profileId === v.profileId && !x.historical && x.date.slice(0, 7) === v.date.slice(0, 7) && !['cancelada', 'pausada', 'no_presentado'].includes(x.status) && (plan.homeId ? x.homeId === plan.homeId : true)).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    return month[0]?.id === v.id ? m.tasks : [];
  }
  return [];
}
export function planForVisit(db, v) {
  const base = basePlan(db, v);
  const monthly = base.source === 'visita' ? [] : monthlyFor(db, v).filter((id) => !base.tasks.includes(id) && !base.skip.includes(id));
  return { ifTime: [], ...base, ...(monthly.length ? { tasks: [...base.tasks, ...monthly], ifTime: (base.ifTime || []).filter((id) => !monthly.includes(id)), monthly } : {}) };
}
function basePlan(db, v) {
  if (v.plan) return { ...v.plan, source: 'visita' };
  const wd = String(weekday(v.date));
  for (const plan of [v.homeId && planOf(db, v.clientId, v.profileId, v.homeId), planOf(db, v.clientId, v.profileId)]) for (const k of [wd, '0']) {
    if (plan && !emptyDay(plan.days?.[k])) return { ...plan.days[k], source: k === '0' ? 'siempre' : 'dia', weekday: Number(wd), updatedAt: plan.updatedAt };
  }
  return { tasks: requestPlan(db, v), first: null, skip: [], note: '', source: 'reserva' };
}
const nextVisitAfter = (db, v) => db.visits.filter((x) => x.clientId === v.clientId && x.profileId === v.profileId && x.homeId === v.homeId && x.status === 'confirmada' && (x.date > v.date || (x.date === v.date && x.start > v.start))).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)[0] || null;
// Pendiente: lo pedido que ella no marcó. Si no marcó nada, no se da por pendiente todo (marcar es opcional).
const pendingTasks = (db, v) => (v.checks && Object.keys(v.checks).length ? planForVisit(db, v).tasks.filter((id) => !v.checks[id]) : []);
function planNotice(c, { clientId, p, text, link, visitId = null }) {
  if (visitId) cardMessage(c.db, c.now, clientId, p.id, clientId, 'tasks', text, { visitId });
  else sysMessage(c.db, c.now, convOf(c.db, clientId, p.id)?.id, text);
  notify(c.db, c.now, p.userId, text, link, { kind: 'info', dedupe: `plan:${clientId}:${p.id}:${Math.floor(c.now / 60000)}` });
}
route('GET', '/api/relations/:id/plan', (c) => {
  const rel = relationFor(c, c.params.id);
  const homes = homesOfRelation(c.db, rel.reqs, rel.role);
  const homeId = homes.some((h) => h.id === c.query.home) ? c.query.home : null;
  const plan = planOf(c.db, rel.clientId, rel.p.id, homeId);
  const inHome = (x) => !homeId || x.homeId === homeId;
  const planned = seriesOf(c, rel).filter((s) => !homeId || rel.reqs.find((r) => r.id === s.requestId)?.homeId === homeId).flatMap((s) => s.lines.map((l) => l.weekday));
  const workDays = [...new Set(planned.length ? planned : rel.visits.filter((v) => inHome(v) && ACTIVE_VISIT.has(v.status)).map((v) => weekday(v.date)))].sort();
  const upcoming = rel.visits.filter((v) => inHome(v) && v.status === 'confirmada').sort((a, b) => localToMs(a.date, a.start) - localToMs(b.date, b.start)).slice(0, 8)
    .map((v) => ({ id: v.id, date: v.date, start: v.start, dur: v.dur, home: homes.length > 1 ? homeLabel(c.db, v.homeId, rel.role) : null, plan: planForVisit(c.db, v) }));
  return { conversationId: convOf(c.db, rel.clientId, rel.p.id)?.id || null, homes: homes.length > 1 ? homes : [], homeId, role: rel.role, firstName: rel.p.firstName, clientName: firstName(c.db, rel.clientId), items: planItemsFor(kindsOf(c.db, homeId ? [homeId] : homes.length ? homes.map((h) => h.id) : [linkFor(c.db, rel.clientId, rel.p.id)?.homeId]), [...Object.values(plan?.days || {}), ...upcoming.map((u) => u.plan)].flatMap(planIds)), weekdays: WEEKDAY_NAMES, workDays, days: plan?.days || {}, updatedAt: plan?.updatedAt || null, version: plan?.version || 0, upcoming };
});
route('PUT', '/api/relations/:id/plan', (c) => {
  const rel = relationFor(c, c.params.id);
  if (rel.role !== 'client') fail(403, 'Solo el hogar organiza lo que hay que hacer. Si algo no encaja, díselo por el chat.');
  const days = {};
  for (const [k, d] of Object.entries(c.body.days || {})) {
    if (!/^[0-8]$/.test(k)) fail(400, 'Día no válido');
    const clean = cleanDayPlan(d);
    if (!emptyDay(clean)) days[k] = clean;
  }
  c.db.taskPlans ||= [];
  const homeId = c.body.homeId || null;
  if (homeId && !homesOfRelation(c.db, rel.reqs, 'client').some((h) => h.id === homeId)) fail(404, 'Vivienda no encontrada');
  let plan = planOf(c.db, rel.clientId, rel.p.id, homeId);
  if (!plan) { plan = { id: planId(rel.clientId, rel.p.id, homeId), homeId, clientId: rel.clientId, profileId: rel.p.id, days: {}, version: 0, history: [] }; c.db.taskPlans.push(plan); }
  if (c.body.version != null && Number(c.body.version) !== plan.version) fail(409, 'Alguien ha cambiado el plan mientras lo editabas. Vuelve a abrirlo.');
  plan.days = days; plan.version += 1; plan.updatedAt = c.now; plan.history.push({ at: c.now, version: plan.version });
  const names = Object.keys(days).map((k) => (k === '0' ? 'cualquier día' : k === '8' ? 'una vez al mes' : WEEKDAY_NAMES[k].toLowerCase()));
  planNotice(c, { clientId: rel.clientId, p: rel.p, text: `${firstName(c.db, rel.clientId)} ha actualizado lo que hay que hacer${names.length ? ` (${names.join(', ')})` : ''}. No cambia el horario ni el precio.`, link: `/relacion/${relId(rel.clientId, rel.p.id)}/tareas${homeId ? `?casa=${homeId}` : ''}` });
  return { ok: true, version: plan.version, days: plan.days };
});
route('PUT', '/api/visits/:id/plan', (c) => {
  const v = visitFor(c);
  if (v.clientId !== c.user.id) fail(403, 'Solo el hogar puede cambiar lo que hay que hacer en su casa');
  if (!['confirmada'].includes(v.status)) fail(409, 'Solo se puede preparar una visita que aún no ha empezado');
  const p = profileOf(c.db, v.profileId);
  if (c.body.reset) v.plan = null;
  else v.plan = { ...cleanDayPlan(c.body), updatedAt: c.now };
  planNotice(c, { clientId: v.clientId, p, text: `${firstName(c.db, v.clientId)} ha preparado la visita del ${fmtDateLong(v.date)}${c.body.reset ? ': vuelve al plan de siempre' : ''}. No cambia el horario ni el precio.`, link: `/visitas/${v.id}`, visitId: v.id });
  return { ok: true, plan: planForVisit(c.db, v) };
});
// Lo que no dio tiempo a hacer pasa a la siguiente visita. Solo si el hogar quiere: no se añade solo.
route('POST', '/api/visits/:id/carry', (c) => {
  const v = visitFor(c);
  if (v.clientId !== c.user.id) fail(403, 'Lo decide el hogar');
  if (!['pendiente_cierre', 'completada'].includes(v.status)) fail(409, 'Cuando termine la visita');
  const left = pendingTasks(c.db, v);
  if (!left.length) fail(409, 'No quedó nada pendiente');
  const next = nextVisitAfter(c.db, v) || fail(409, 'Todavía no hay otra visita');
  const plan = planForVisit(c.db, next);
  const add = left.filter((id) => !plan.tasks.includes(id));
  next.plan = { ...cleanDayPlan({ ...plan, tasks: [...plan.tasks, ...add], skip: plan.skip.filter((id) => !add.includes(id)) }), updatedAt: c.now };
  v.carriedTo = next.id;
  planNotice(c, { clientId: v.clientId, p: profileOf(c.db, v.profileId), text: `${firstName(c.db, v.clientId)} pasa a la visita del ${fmtDateLong(next.date)} lo que quedó pendiente.`, link: `/visitas/${next.id}`, visitId: next.id });
  return { ok: true, visitId: next.id, date: next.date, tasks: add };
});
route('POST', '/api/visits/:id/checks', (c) => {
  const v = visitFor(c);
  if (v.proUserId !== c.user.id) fail(403, 'Solo quien hace la visita marca lo hecho');
  if (v.status !== 'en_curso') fail(409, 'Se marca durante la visita');
  if (!planItem(c.body.item)) fail(400, 'Tarea no válida');
  v.checks ||= {};
  if (c.body.done) v.checks[c.body.item] = c.now; else delete v.checks[c.body.item];
  return { ok: true, checks: v.checks };
});

// ── Resumen del mes (hogar y profesional): visitas, horas e importes por relación y por vivienda.
// Sale de las visitas y pagos que ya existen, con los mismos desgloses: no recalcula precios.
function monthSummary(c, u, role, month, { relationId = null, homeId = null } = {}) {
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) fail(400, 'Mes no válido');
  const all = c.db.visits.filter((v) => !v.historical && (role === 'client' ? v.clientId === u.id : v.proUserId === u.id) && (!relationId || relId(v.clientId, v.profileId) === relationId) && (!homeId || v.homeId === homeId));
  const mine = all.filter((v) => v.date.startsWith(month) && !v.joinedTo);
  const amount = (v) => (role === 'client' ? v.breakdown.total : v.breakdown.proReceives);
  const payOf = (v) => (v.paymentId ? c.db.payments.find((p) => p.id === v.paymentId) : null);
  // Lo que de verdad se ha cobrado de esa visita, ya restadas las devoluciones (también lo cobrado por cancelar).
  const cashIn = (v) => (v.cash?.status === 'confirmado' ? v.cash.cents : 0);
  const netPaid = (v) => {
    if (cashIn(v)) return cashIn(v);
    const pay = payOf(v);
    if (!pay || !['cobrado', 'reembolsado_parcial'].includes(pay.status)) return 0;
    if (role === 'client') return pay.capturedCents - pay.refundedCents;
    return c.db.payouts.filter((po) => po.visitId === v.id && po.status !== 'anulado').reduce((a, po) => a + po.amountCents + (po.adjustments || []).reduce((x, y) => x + y.amountCents, 0), 0);
  };
  const kindOf = (v) => {
    if (['cancelada', 'no_presentado'].includes(v.status)) return 'cancelada';
    if (v.status === 'pausada') return 'pausada';
    if (['confirmada', 'en_curso'].includes(v.status)) return 'programada';
    if (cashIn(v)) return 'pagada';
    const pay = payOf(v);
    if (v.status === 'completada' && pay?.status === 'reembolsado') return 'devuelta';
    if (v.status === 'completada' && pay && ['cobrado', 'reembolsado_parcial'].includes(pay.status)) return 'pagada';
    if (v.status === 'incidencia' || openIncidentOn(c.db, v.id)) return 'revision';
    return 'pendiente';
  };
  const centsOf = (v, k) => (k === 'pagada' || k === 'cancelada' ? netPaid(v) : k === 'pausada' || k === 'devuelta' ? 0 : amount(v));
  const blank = () => ({ visits: 0, minutes: 0, agreedMinutes: 0, paidCents: 0, pendingCents: 0, plannedCents: 0, cancelled: 0, cancelFeeCents: 0, cashCents: 0, paused: 0 });
  const add = (t, r) => {
    if (r.kind === 'pausada') { t.paused++; return; }
    if (r.kind === 'cancelada') { t.cancelled++; t.paidCents += r.cents; t.cancelFeeCents += r.cents; return; }
    t.visits++; t.agreedMinutes += r.agreedMin;
    if (r.kind === 'programada') { t.plannedCents += r.cents; return; }
    t.minutes += r.doneMin;
    if (r.cash && r.how === 'efectivo') t.cashCents += r.cents;
    if (r.kind === 'pagada' || r.kind === 'devuelta') t.paidCents += r.cents; else t.pendingCents += r.cents;
  };
  const total = blank(), byRel = new Map(), byHome = new Map(), rows = [];
  for (const v of mine) {
    const k = kindOf(v);
    const p = profileOf(c.db, v.profileId);
    const rid = relId(v.clientId, v.profileId);
    if (!byRel.has(rid)) byRel.set(rid, { id: rid, name: role === 'client' ? p.firstName : placeOf(c.db, v.clientId, v.profileId), ...blank() });
    const home = v.homeId ? c.db.homes.find((h) => h.id === v.homeId) : null;
    const hid = v.homeId || 'sin';
    if (!byHome.has(hid)) byHome.set(hid, { id: hid, name: role === 'client' ? home?.alias || 'Vivienda' : `${placeOf(c.db, v.clientId, v.profileId)}${c.db.homes.filter((h) => h.userId === v.clientId).length > 1 && home ? ` · ${homeLabel(c.db, home.id, role)}` : ''}`, zone: zoneById(home?.zoneId || v.zoneId)?.name || '', ...blank() });
    const pay = payOf(v);
    const extra = (v.extensions || []).filter((e) => e.status === 'aceptada').reduce((a, e) => a + e.minutes, 0);
    const done = ['pagada', 'devuelta', 'pendiente'].includes(k) || (k === 'revision' && v.status !== 'incidencia');
    const row = {
      id: v.id, date: v.date, start: v.start, dur: v.dur, kind: k, cash: !!cashIn(v), how: cashIn(v) ? v.cash.how || 'efectivo' : null, direct: !!v.direct, cents: centsOf(v, k), who: byRel.get(rid).name, home: byHome.get(hid).name, homeId: v.homeId || null, receiptId: role === 'client' ? pay?.receiptId || null : null,
      // Horas: lo acordado, lo que se pagó como hecho y las horas que quien limpia marcó al empezar y al terminar.
      agreedMin: (v.bookedDur || v.dur) - extra, extraMin: extra, doneMin: done ? v.dur : 0, startedAt: v.startedAt || null, finishedAt: v.finishedAt || null,
      closedBy: done ? v.events.find((e) => e.type === 'completada')?.by || null : null,
    };
    add(total, row); add(byRel.get(rid), row); add(byHome.get(hid), row);
    rows.push(row);
  }
  rows.sort((a, b) => (a.date + String(a.start).padStart(4, '0')).localeCompare(b.date + String(b.start).padStart(4, '0')));
  // Casas de fuera que la profesional lleva en su agenda: solo lo que ella ha apuntado, aparte.
  let outside = null;
  if (role === 'pro' && !relationId) {
    const hs = (c.db.proHomes || []).filter((h) => h.proUserId === u.id && h.kind === 'casa' && h.status !== 'archivada');
    const items = (c.db.proHomes || []).filter((h) => h.proUserId === u.id && h.kind === 'casa').map((h) => { const pays = Object.entries(h.payments || {}).filter(([d, x]) => d.startsWith(month) && x.status !== 'no_aplica'); return { id: h.id, name: h.name, noted: pays.length, paidCents: pays.filter(([, x]) => x.status === 'pagado').reduce((a, [, x]) => a + (x.amountCents || 0), 0), pendingCount: pays.filter(([, x]) => x.status === 'pendiente').length }; }).filter((x) => x.noted);
    outside = { homes: hs.length, items };
  }
  const months = [...new Set(all.map((v) => v.date.slice(0, 7)))].sort();
  return { month, role, total, relations: [...byRel.values()], homes: [...byHome.values()], rows, outside, months };
}
// La tarjeta de «Mi hogar» usa el mismo cálculo que el resumen del mes (una sola fuente).
function spendOf(c, u, month, nextMonth) {
  const a = monthSummary(c, u, 'client', month), b = monthSummary(c, u, 'client', nextMonth);
  const open = (r) => ['programada', 'pendiente', 'revision'].includes(r.kind);
  return { month, paidCents: a.total.paidCents, remainingCents: a.total.pendingCents + a.total.plannedCents, visitsThisMonth: a.rows.filter(open).length, nextMonth, nextMonthCents: b.total.plannedCents + b.total.pendingCents, visitsNextMonth: b.rows.filter(open).length };
}
// El resumen y el registro de horas, para guardar o imprimir. Informativos: ni factura ni registro oficial.
const ROW_KIND = { pagada: 'Pagada', pendiente: 'Pendiente de pago', programada: 'Programada', pausada: 'En pausa', cancelada: 'Cancelada', devuelta: 'Devuelta', revision: 'En revisión' };
const hm = (min) => `${Math.floor(min / 60)}:${String(min % 60).padStart(2, '0')}`;
const clockOf = (ms) => (ms ? fmtTime(localParts(ms).min) : '');
const monthName = (m) => new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T12:00:00Z`));
function summaryFile(R, format, { title, name }) {
  const t = R.total;
  const only = R.rows.length && R.rows.every((r) => r.direct);
  const note = only ? 'Pagos directos anotados por las dos partes.' : R.role === 'pro' ? 'Importes que recibes, ya descontada la comisión.' : 'Importes con la gestión incluida.';
  const legal = 'Documento informativo de Chachat. No es una factura, una nómina ni un registro oficial de jornada.' + (only ? '' : ' Pagos simulados en la versión de pruebas.');
  if (format === 'csv') return { __raw: utf8(toCsv([
    ['Fecha', R.role === 'pro' ? 'Casa' : 'Persona', 'Vivienda', 'Hora acordada', 'Tiempo acordado', 'Empezó', 'Terminó', 'Tiempo hecho', 'Estado', 'Importe'],
    ...R.rows.map((r) => [r.date, r.who, r.home, `${fmtTime(r.start)}-${fmtTime(r.start + r.agreedMin)}`, hm(r.agreedMin), clockOf(r.startedAt), clockOf(r.finishedAt), r.doneMin ? hm(r.doneMin) : '', ROW_KIND[r.kind] + (r.cash ? ` ${howText(r.how)}` : ''), cents(r.cents)]),
    [], ['Tiempo hecho', hm(t.minutes)], ['Pagado', cents(t.paidCents)], ...(t.cashCents ? [['De ello, en efectivo', cents(t.cashCents)]] : []), ['Pendiente de pago', cents(t.pendingCents)], ['Programado', cents(t.plannedCents)], [], [note], [legal],
  ])), type: 'text/csv; charset=utf-8', filename: `${name}-${R.month}.csv` };
  return { __raw: monthPdf({ title: `${title} · ${monthName(R.month)}`, totals: [['Visitas', String(t.visits)], ['Tiempo hecho', hm(t.minutes)], ['Pagado', fmtMoney(t.paidCents)], ...(t.cashCents ? [['En efectivo', fmtMoney(t.cashCents)]] : []), ['Pendiente de pago', fmtMoney(t.pendingCents)], ['Programado', fmtMoney(t.plannedCents)]], rows: R.rows.map((r) => [fmtDayNum(r.date), `${fmtTime(r.start)}-${fmtTime(r.start + (r.doneMin || r.agreedMin))}`, r.doneMin ? hm(r.doneMin) : '-', R.role === 'pro' || R.homes.length < 2 ? r.who : `${r.who}, ${r.home}`, r.cash ? { efectivo: 'En efectivo', bizum: 'Bizum', transferencia: 'Transferencia' }[r.how] : ROW_KIND[r.kind], fmtMoney(r.cents)]), notes: [note, legal] }), type: 'application/pdf', filename: `${name}-${R.month}.pdf` };
}
route('GET', '/api/summary/month', (c) => {
  const u = needUser(c);
  const role = c.query.role === 'pro' || (c.query.role !== 'client' && u.activeMode === 'pro') ? 'pro' : 'client';
  if (role === 'pro' && !c.db.profiles.some((p) => p.userId === u.id)) fail(403, 'No tienes perfil profesional');
  const month = c.query.month || localParts(c.now).date.slice(0, 7);
  const R = monthSummary(c, u, role, month, { homeId: role === 'client' ? c.query.home || null : null });
  if (['csv', 'pdf'].includes(c.query.format)) return summaryFile(R, c.query.format, { title: 'Resumen del mes', name: 'resumen-visitas' });
  return R;
}, { allowQueryToken: true });

// ── Lo que hemos acordado: condiciones de ahora, otros acuerdos por escrito e historial de cambios.
// Las condiciones y el historial se leen de lo que ya guardan solicitudes, visitas, cambios y pausas.
// «Otros acuerdos» son frases cortas que propone una parte y solo valen si la otra dice que sí;
// el silencio nunca es un sí, y no cambian horario, precio ni nada de lo reservado.
const TERM_TOPICS = { organizacion: 'Cómo os organizáis', vacaciones: 'Vacaciones y festivos', llaves: 'Llaves y entrada', productos: 'Productos y material', avisos: 'Avisos y cambios', otra: 'Otra cosa' };
// Visitas habituales: se repiten cada semana. Varias fechas sueltas de una semana no lo son.
const isWeekly = (r) => !!r && r.kind === 'series' && r.spec?.type !== 'list';
function seriesOf(c, { role, reqs, visits }) {
  const ahead = (v) => ['confirmada', 'en_curso', 'pausada'].includes(v.status) && localToMs(v.date, v.start + v.dur) > c.now;
  return reqs.filter((r) => isWeekly(r) && r.status === 'aceptada').sort((a, b) => b.createdAt - a.createdAt).map((r) => {
    const left = visits.filter((v) => v.requestId === r.id && ahead(v)).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
    if (!left.length) return null;
    // El horario de ahora sale de las visitas que quedan: si se cambió la hora, aquí sale la nueva.
    const byDay = new Map();
    for (const v of left) { const d = weekday(v.date); const k = `${v.start}|${v.dur}`; const m = byDay.get(d) || byDay.set(d, new Map()).get(d); m.set(k, (m.get(k) || 0) + 1); }
    const lines = [], base = r.spec?.days || [];
    let other = 0;
    for (const [d, m] of [...byDay].sort((a, b) => a[0] - b[0])) {
      const [k, n] = [...m].sort((a, b) => b[1] - a[1])[0];
      const total = [...m.values()].reduce((a, x) => a + x, 0);
      if (base.length && !base.includes(d) && total < 2) { other += total; continue; }
      const [start, dur] = k.split('|').map(Number);
      lines.push({ weekday: d, start, dur }); other += total - n;
    }
    const last = left[left.length - 1];
    // El precio que se enseña es el de la mayoría: la primera visita lleva otra gestión y no representa a las demás.
    const cost = (v) => (role === 'client' ? v.breakdown.total : v.breakdown.proReceives);
    const prices = left.map(cost), often = (x) => prices.filter((y) => y === x).length;
    const visitCents = [...prices].sort((x, y) => often(y) - often(x) || prices.lastIndexOf(y) - prices.lastIndexOf(x))[0];
    const payPlan = r.payPlan || 'visita';
    return {
      requestId: r.id, lines, otherDates: other, interval: r.spec?.interval === 2 ? 2 : 1, continuous: !!r.spec?.continuous, left: left.length, paused: left.filter((v) => v.status === 'pausada').length, lastDate: last.date, renewable: !!renewalFor(c.db, c.now, r),
      tasks: r.tasks, rateCents: left[left.length - 1].breakdown.rateCents, visitCents, otherPrices: prices.some((x) => x !== visitCents), payPlan, direct: !!left[left.length - 1].direct, payPlanText: PAY_PLANS[payPlan], homeId: role === 'client' ? r.homeId : null, homeName: homeLabel(c.db, r.homeId, role) || zoneById(r.zoneId)?.name || null, agreedAt: r.acceptedAt || r.createdAt,
    };
  }).filter(Boolean);
}
// Seguir con las visitas habituales: cuatro semanas más con el horario de ahora. Es una solicitud normal, que la otra
// persona tiene que aceptar. Se comprueba cada fecha y se enseñan las que no puede antes de enviar nada.
route('POST', '/api/relations/:id/renew', (c) => {
  const rel = relationFor(c, c.params.id);
  if (rel.role !== 'client') fail(403, 'Lo pide el hogar');
  const r = rel.reqs.find((x) => x.id === c.body.requestId) || fail(404, 'No encontramos esas visitas');
  const ren = r.kind === 'series' && r.status === 'aceptada' && renewalFor(c.db, c.now, r);
  if (!ren) fail(409, 'Estas visitas no se pueden alargar ahora');
  const s = seriesOf(c, rel).find((x) => x.requestId === r.id);
  if (!s.lines.length) fail(409, 'Organizad las siguientes visitas eligiendo días y horas');
  if (!openTo(c.db, rel.p, rel.clientId)) fail(409, `${rel.p.firstName} no acepta visitas nuevas ahora. Escríbele por el chat.`);
  if (!c.db.homes.some((h) => h.id === r.homeId)) fail(409, 'Esa vivienda ya no está guardada');
  const spec = { type: 'weekly', startDate: addDays(mondayOf(ren.last), 7 * s.interval), weeks: 4 * s.interval, interval: s.interval, continuous: s.continuous, days: s.lines.map((l) => l.weekday), start: s.lines[0].start, dur: s.lines[0].dur, perDay: Object.fromEntries(s.lines.map((l) => [l.weekday, { start: l.start, dur: l.dur }])), removed: [] };
  const per = expandSpec(spec).map((x) => ({ ...x, check: checkSlot(c.db, rel.p, x, { now: c.now, tasks: r.tasks, zoneId: r.zoneId, excludeHomeIds: ownHomes(c.db, rel.clientId, rel.p.id) }) }));
  const bad = per.filter((x) => !x.check.ok), good = per.filter((x) => x.check.ok);
  spec.removed = bad.map((x) => x.date);
  const slots = expandSpec(spec);
  if (slots.length < 2) fail(409, `${rel.p.firstName} no puede casi ninguna de esas fechas. Busca otro horario con «Organizar visitas habituales» o escríbele.`);
  const pm = c.db.payMethods.find((m) => m.id === r.payMethodId && m.userId === c.user.id) || c.db.payMethods.find((m) => m.userId === c.user.id) || (isDirect(c.db, rel.clientId, rel.p.id) ? null : fail(400, 'Añade un método de pago antes de seguir', { step: 'pago' }));
  const conv = ensureConversation(c.db, c.now, c.user.id, rel.p);
  const args = { client: c.user, profile: rel.p, slots, tasks: r.tasks, spec, priorities: r.priorities || [], homeId: r.homeId, zoneId: r.zoneId, payMethodId: pm?.id || null, by: 'client', conv, details: r.details || {} };
  const draft = createRequestRecord(c, { ...args, preview: true });
  const totalCents = versionOf(draft).totalCents;
  const visitCents = versionOf(draft).slots[0].breakdown.total;
  if (c.body.preview) return { preview: { lines: s.lines, dates: good.map((x) => ({ date: x.date, start: x.start, dur: x.dur })), busy: bad.map((x) => ({ date: x.date, start: x.start, dur: x.dur, reason: x.check.reasons.map(publicReason).join('. ') })), visitCents, beforeCents: s.visitCents, totalCents, direct: isDirect(c.db, rel.clientId, rel.p.id), payPlanText: PAY_PLANS[r.payPlan || 'visita'] } };
  if (Number(c.body.expectedTotal) !== totalCents) fail(409, 'Las fechas o el importe han cambiado. Revísalos antes de enviar.', { code: 'price_changed' });
  const next = createRequestRecord(c, args);
  next.payPlan = r.payPlan || 'visita'; next.renews = r.id;
  const pay = preauthorize(c.db, c.now, next);
  return { request: requestSummary(c.db, c.user, next), paymentFailed: pay?.status === 'fallido', needsAction: pay?.status === 'requiere_accion' };
});
const termsOf = (db, id) => (db.agreements || []).filter((x) => x.relationId === id);
const termView = (t, role) => ({ id: t.id, topic: t.topic, topicName: TERM_TOPICS[t.topic], text: t.text, data: t.data || null, by: t.by, mine: t.by === role, status: t.status, at: t.at, respondedAt: t.respondedAt || null, replaces: t.replaces || null, remove: !!t.remove });
function agreementHistory(c, { role, clientId, p, reqs, visits }, id) {
  const out = [];
  const push = (at, by, title, detail = '', link = null) => { if (at) out.push({ at, by, title, detail, link }); };
  const n = (k, one, many) => (k === 1 ? `1 ${one}` : `${k} ${many}`);
  const day = (d) => fmtDateLong(d).toLowerCase();
  const slotText = (x) => `${fmtDateLong(x.date)}, ${fmtTime(x.start)}–${fmtTime(x.start + x.dur)}`;
  const span = (a, b) => (!b ? `Desde el ${day(a)}` : a === b ? `El ${day(a)}` : `Del ${day(a)} al ${day(b)}`);
  for (const r of reqs) {
    const slots = versionOf(r).slots;
    const link = role === 'client' ? `/reservas/${r.id}` : `/profesional/solicitudes/${r.id}`;
    if (r.acceptedAt) push(r.acceptedAt, versionOf(r).by === 'pro' ? 'client' : 'pro', slots.length > 1 ? `Acordadas ${slots.length} visitas` : 'Acordada una visita', slots.length > 1 ? `Desde el ${day(slots[0].date)} · pago: ${PAY_PLANS[r.payPlan || 'visita'].toLowerCase()}` : slotText(slots[0]), link);
    for (const x of r.pauses || []) push(x.at, x.by, `En pausa ${n(x.visitIds.length, 'visita', 'visitas')}`, `${span(x.from, x.until)}${x.reason ? ` · ${x.reason}` : ''}`, link);
    for (const x of r.resumes || []) push(x.at, x.by, `Reanudadas ${n(x.visitIds.length, 'visita', 'visitas')}`, '', link);
  }
  const ids = new Set(reqs.map((r) => r.id));
  for (const ch of c.db.changes.filter((x) => ids.has(x.requestId) && ['aceptado', 'rechazado'].includes(x.status))) {
    const it = ch.items[0];
    push(ch.resolvedAt || ch.at, ch.proposedBy === 'client' ? 'pro' : 'client', ch.status === 'aceptado' ? 'Cambio de horario aceptado' : 'Cambio de horario no aceptado', ch.items.length === 1 ? `${slotText(it.from)} → ${ch.status === 'aceptado' ? '' : 'proponía '}${slotText(it.to)}` : n(ch.items.length, 'visita', 'visitas'));
  }
  const cancels = new Map();
  for (const v of visits) {
    if (v.cancel) { const k = `${v.cancel.at}|${v.cancel.by}`; (cancels.get(k) || cancels.set(k, []).get(k)).push(v); }
    for (const e of v.extensions || []) if (e.status === 'aceptada') push(e.respondedAt, 'client', `Aceptados ${e.minutes} min más`, `Visita del ${day(v.date)}`, `/visitas/${v.id}`);
  }
  for (const list of cancels.values()) { const v = list[0]; push(v.cancel.at, v.cancel.by, v.cancel.absenceId ? (list.length === 1 ? 'No puede ir a una visita' : `No puede ir a ${list.length} visitas`) : list.length === 1 ? 'Visita cancelada' : `${list.length} visitas canceladas`, list.length === 1 ? slotText(v) : span(list.map((x) => x.date).sort()[0], list.map((x) => x.date).sort().at(-1))); }
  for (const plan of (c.db.taskPlans || []).filter((x) => x.clientId === clientId && x.profileId === p.id)) for (const h of plan.history || []) push(h.at, 'client', 'Actualizado lo que hay que hacer', '', `/relacion/${id}/tareas`);
  for (const t of termsOf(c.db, id)) if (t.status !== 'propuesto' && t.status !== 'retirado') push(t.respondedAt, t.by === 'client' ? 'pro' : 'client', t.status === 'rechazado' ? `No aceptado: ${TERM_TOPICS[t.topic]}` : t.remove ? `Ya no se aplica: ${TERM_TOPICS[t.topic]}` : `Aceptado: ${TERM_TOPICS[t.topic]}`, t.text);
  return out.sort((a, b) => b.at - a.at).slice(0, 80);
}
route('GET', '/api/relations/:id/agreement', (c) => {
  const rel = relationFor(c, c.params.id);
  const id = relId(rel.clientId, rel.p.id);
  const terms = termsOf(c.db, id).map((t) => termView(t, rel.role));
  return {
    id, role: rel.role, firstName: rel.p.firstName, clientName: firstName(c.db, rel.clientId), topics: TERM_TOPICS, series: seriesOf(c, rel),
    terms: terms.filter((t) => t.status === 'aceptado' && !t.remove).sort((a, b) => a.at - b.at), proposed: terms.filter((t) => t.status === 'propuesto').sort((a, b) => b.at - a.at), history: agreementHistory(c, rel, id),
  };
});
// Una clave escrita en un acuerdo la verían las dos partes siempre: se rechaza y se explica dónde va.
const looksSecret = (t) => /(c[oó]digo|clave|contrase[nñ]a|pin|alarma|portal|cajet[ií]n)\D{0,25}\d{3,}/i.test(t) || /\d{3,}\D{0,15}(c[oó]digo|clave|contrase[nñ]a|pin|alarma)/i.test(t);
function otherSide(c, rel) { return rel.role === 'client' ? { userId: rel.p.userId, me: firstName(c.db, rel.clientId) } : { userId: rel.clientId, me: rel.p.firstName }; }
route('POST', '/api/relations/:id/terms', (c) => {
  const rel = relationFor(c, c.params.id);
  const id = relId(rel.clientId, rel.p.id);
  c.db.agreements ||= [];
  // «Cómo os organizáis» es uno solo: el nuevo sustituye al anterior cuando la otra parte lo acepta.
  const org = c.body.topic === 'organizacion' ? ORG.cleanArrangement(c.body.data) : null;
  if (org) c.body.replaces = termsOf(c.db, id).find((t) => t.topic === 'organizacion' && t.status === 'aceptado' && !t.remove)?.id || null;
  const prev = c.body.replaces ? termsOf(c.db, id).find((t) => t.id === c.body.replaces && t.status === 'aceptado' && !t.remove) || fail(404, 'Ese acuerdo ya no está vigente') : null;
  const remove = !!(prev && c.body.remove);
  const topic = prev ? prev.topic : TERM_TOPICS[c.body.topic] ? c.body.topic : fail(400, 'Elige de qué trata');
  if (topic === 'organizacion' && !org && !remove) fail(400, 'Elige cómo os organizáis');
  if (org && termsOf(c.db, id).some((t) => t.topic === 'organizacion' && t.status === 'propuesto')) fail(409, 'Ya hay una propuesta esperando respuesta');
  const text = org ? org.text : remove ? prev.text : String(c.body.text || '').trim().replace(/\s+/g, ' ').slice(0, 300);
  if (text.length < 5) fail(400, 'Escribe el acuerdo en una o dos frases');
  if (looksSecret(text)) fail(400, 'No guardes aquí códigos ni claves. Dáselos por el chat el día que hagan falta.');
  if (prev && !remove && prev.text === text) fail(400, 'El texto es igual que el de ahora');
  if (prev && termsOf(c.db, id).some((t) => t.status === 'propuesto' && t.replaces === prev.id)) fail(409, 'Ya hay un cambio de este acuerdo esperando respuesta');
  if (termsOf(c.db, id).filter((t) => t.status === 'propuesto').length >= 10) fail(409, 'Hay muchos acuerdos esperando respuesta. Respondedlos antes de añadir más.');
  const t = { id: uid('agr'), relationId: id, clientId: rel.clientId, profileId: rel.p.id, topic, text, by: rel.role, status: 'propuesto', at: c.now, replaces: prev?.id || null, remove, ...(org ? { data: org.data } : {}) };
  c.db.agreements.push(t);
  const { userId, me } = otherSide(c, rel);
  notify(c.db, c.now, userId, `${me} te propone ${remove ? 'quitar un acuerdo' : prev ? 'cambiar un acuerdo' : 'un acuerdo'}: ${TERM_TOPICS[topic].toLowerCase()}. Solo vale si dices que sí.`, `/relacion/${id}/acuerdo`, { kind: 'action', group: t.id });
  cardMessage(c.db, c.now, rel.clientId, rel.p.id, c.user.id, 'term', `${me} propone ${remove ? 'quitar' : prev ? 'cambiar' : 'añadir'} un acuerdo sobre ${TERM_TOPICS[topic].toLowerCase()}`, { termId: t.id });
  return { term: termView(t, rel.role) };
});
route('POST', '/api/relations/:id/terms/:tid/respond', (c) => {
  const rel = relationFor(c, c.params.id);
  const id = relId(rel.clientId, rel.p.id);
  const t = termsOf(c.db, id).find((x) => x.id === c.params.tid) || fail(404, 'No encontramos ese acuerdo');
  if (t.status !== 'propuesto') fail(409, 'Este acuerdo ya tiene respuesta');
  if (c.body.withdraw) {
    if (t.by !== rel.role) fail(403, 'Solo puede retirarlo quien lo propuso');
    t.status = 'retirado'; t.respondedAt = c.now;
    return { term: termView(t, rel.role) };
  }
  if (t.by === rel.role) fail(409, 'Tiene que responder la otra persona');
  if (typeof c.body.accept !== 'boolean') fail(400, 'Di si lo aceptas o no');
  const prev = t.replaces && termsOf(c.db, id).find((x) => x.id === t.replaces);
  if (c.body.accept && t.replaces && prev?.status !== 'aceptado') fail(409, 'El acuerdo que cambiaba ya no está vigente');
  t.status = c.body.accept ? 'aceptado' : 'rechazado'; t.respondedAt = c.now;
  if (c.body.accept && prev) { prev.status = 'sustituido'; prev.endedAt = c.now; }
  const { userId, me } = otherSide(c, rel);
  notify(c.db, c.now, userId, c.body.accept ? `${me} ha aceptado el acuerdo: ${TERM_TOPICS[t.topic].toLowerCase()}` : `${me} no ha aceptado el acuerdo: ${TERM_TOPICS[t.topic].toLowerCase()}. Todo sigue como estaba.`, `/relacion/${id}/acuerdo`, { group: t.id });
  return { term: termView(t, rel.role) };
});
// Registro de horas del mes de una relación: lo acordado y lo hecho, igual para las dos partes.
route('GET', '/api/relations/:id/hours', (c) => {
  const rel = relationFor(c, c.params.id);
  const id = relId(rel.clientId, rel.p.id);
  const month = c.query.month || localParts(c.now).date.slice(0, 7);
  const R = monthSummary(c, c.user, rel.role, month, { relationId: id });
  if (['csv', 'pdf'].includes(c.query.format)) return summaryFile(R, c.query.format, { title: `Horas · ${rel.role === 'client' ? rel.p.firstName : placeOf(c.db, rel.clientId, rel.p.id)}`, name: 'horas' });
  return { ...R, id, firstName: rel.p.firstName, clientName: firstName(c.db, rel.clientId), place: placeOf(c.db, rel.clientId, rel.p.id) };
}, { allowQueryToken: true });

// ── Solicitudes
function createRequestRecord(c, { client, profile, slots, tasks, spec, priorities, homeId, zoneId, payMethodId, by, conv, details = {}, note = '', terms = {}, promoDiscount = null, preview = false }) {
  const direct = isDirect(c.db, client.id, profile.id), pair = linkFor(c.db, client.id, profile.id);
  const tariff = direct ? directTariff() : tariffSnap(c.db, c.now);
  if (pair) terms = { rateCents: pair.rateCents, supplementCents: 0, ...terms }; // el precio por hora es el que acordaron
  refreshLevel(c.db, profile, c.now);
  const S2 = tariff.params.schedule;
  const r = {
    id: uid('req'), ref: ref('SOL'), clientId: client.id, profileId: profile.id, proUserId: profile.userId, kind: slots.length > 1 ? 'series' : 'single',
    spec, tasks, priorities, details, homeId, zoneId, payMethodId, versions: [], currentVersion: 1, promoDiscount, promo: promoDiscount ? { id: promoDiscount.promoId, code: promoDiscount.code } : null,
    tariff, ...(direct ? { direct: true } : {}), level: profile.level || 'bronce',
    status: by === 'pro' ? 'contrapropuesta' : 'pendiente_pago', pendingWith: by === 'pro' ? 'client' : 'pro', createdAt: c.now, deliveredAt: null,
    expiresAt: answerBy(c.now, slots, by === 'pro' ? S2.proposalExpiryHours : S2.requestExpiryHours), history: [{ status: by === 'pro' ? 'contrapropuesta' : 'pendiente_pago', at: c.now, by }], conversationId: conv.id,
  };
  r.versions.push(makeVersion(c.db, c.now, r, profile, tasks, slots, 1, by, note, terms));
  r.versions[0].expiresAt = r.expiresAt;
  if (preview) return r;
  c.db.requests.push(r);
  if (by === 'pro') {
    const v = versionOf(r);
    const txt = `${slots.length === 1 ? fmtSlot(slots[0]) : `${slots.length} visitas`} · ${fmtMoney(v.totalCents)}`;
    c.db.messages.push({ id: uid('msg'), convId: conv.id, senderId: profile.userId, kind: 'proposal', requestId: r.id, text: txt, at: c.now });
    notify(c.db, c.now, client.id, `${profile.firstName} te propone ${txt}`, `/solicitudes/${r.id}`, { kind: 'action', group: r.id });
    r.deliveredAt = c.now;
  }
  return r;
}
// Preautoriza la primera visita antes de enviar la solicitud a quien presta el servicio (si la fecha
// está dentro de la validez de una retención; si no, la tarjeta queda guardada y se retiene
// 48 h antes). Si el banco pide autenticación, la solicitud espera a que se complete.
function preauthorize(db, now, r) {
  if (r.direct) { deliverRequest(db, now, r); return null; }
  const v = versionOf(r);
  const first = v.slots[0];
  const S2 = sched(db, r, now);
  if (localToMs(first.date, first.start) - now > S2.maxAuthorizationDays * 86400000) {
    r.paymentPlan = 'retener_mas_tarde';
    deliverRequest(db, now, r);
    return null;
  }
  const pay = newPayment(db, now, { r, amount: first.breakdown.total });
  r.preauthPaymentId = pay.id;
  authorizePayment(db, now, pay);
  if (pay.status === 'autorizado') deliverRequest(db, now, r);
  else if (pay.status === 'fallido') { setStatus(r, 'pago_fallido', 'sistema', now, pay.declineCode || ''); }
  return pay;
}
function deliverRequest(db, now, r) {
  if (r.deliveredAt) return;
  const profile = profileOf(db, r.profileId);
  const v = versionOf(r);
  setStatus(r, 'enviada', 'client', now);
  r.deliveredAt = now;
  r.expiresAt = answerBy(now, v.slots, sched(db, r, now).requestExpiryHours);
  const txt = `${v.slots.length === 1 ? fmtSlot(v.slots[0]) : `${v.slots.length} visitas`} · ${fmtMoney(v.totalCents)}`;
  db.messages.push({ id: uid('msg'), convId: r.conversationId, senderId: r.clientId, kind: 'proposal', requestId: r.id, text: txt, at: now });
  notify(db, now, profile.userId, linkFor(db, r.clientId, r.profileId) ? `${firstName(db, r.clientId)} te propone ${txt}` : `Tienes una nueva solicitud de limpieza en ${zoneById(r.zoneId)?.name || 'tu zona'} · ${txt}`, `/profesional/solicitudes/${r.id}`, { kind: 'action', group: r.id });
}

function versionForRole(v, role) {
  if (!v || role === 'pro' || role === 'support') return v;
  return { ...v, proTotalCents: undefined, slots: v.slots.map((s) => ({ ...s, breakdown: clientView(s.breakdown) })) };
}
function requestSummary(db, user, r) {
  if (!r) return null;
  const p = profileOf(db, r.profileId);
  const v = versionOf(r);
  const prev = r.currentVersion > 1 ? versionOf(r, r.currentVersion - 1) : null;
  const role = roleIn(user, r) || (user.roles.includes('support') ? 'support' : null);
  const visits = db.visits.filter((x) => x.requestId === r.id).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const pre = r.preauthPaymentId ? db.payments.find((x) => x.id === r.preauthPaymentId) : null;
  return {
    direct: !!r.direct, place: placeOf(db, r.clientId, r.profileId), relationId: `${r.clientId}~${r.profileId}`, payPlan: r.payPlan || 'visita', payPlanText: PAY_PLANS[r.payPlan || 'visita'],
    id: r.id, ref: r.ref, kind: r.kind, status: r.status, pendingWith: r.pendingWith, role, createdAt: r.createdAt, expiresAt: r.expiresAt, deliveredAt: r.deliveredAt,
    profile: { id: p.id, displayName: proName(p), firstName: p.firstName, hue: p.hue, photo: p.photo || null },
    clientName: firstName(db, r.clientId), zone: zoneById(r.zoneId)?.name || db.homes.find((h) => h.id === r.homeId)?.town, tasks: r.tasks, priorities: r.priorities, details: r.details,
    version: versionForRole(v, role), previous: versionForRole(prev, role), versions: r.versions.map((x) => ({ v: x.v, by: x.by, at: x.at, totalCents: x.totalCents, count: x.slots.length, note: x.note })), history: r.history,
    visits: visits.map((x) => visitLite(db, x, role)), conversationId: r.conversationId, hasPayMethod: !!r.payMethodId, homeId: role === 'client' ? r.homeId : undefined,
    preauth: pre ? payView(pre) : null, paymentPlan: r.paymentPlan || 'retener_ahora', promo: r.promo,
    tariff: { version: r.tariff?.version, name: r.tariff?.name, scenario: r.tariff?.scenario }, level: role === 'pro' || role === 'support' ? r.level : undefined,
    economics: !r.direct && (role === 'pro' || role === 'support') ? proEconomics(db, r, v) : undefined,
  };
}
// Explicación para quien presta el servicio de cada comisión aplicada.
function proEconomics(db, r, v) {
  const params = r.tariff?.params;
  const lv = params?.levels?.[r.level] || {};
  const first = v.slots[0]?.breakdown;
  return {
    level: r.level, levelLabel: LEVEL_LABEL[r.level], commissionPct: lv.commissionPct, acquisitionPct: lv.acquisitionPct, acquisitionEstimated: !!v.acquisitionEstimated,
    why: [
      `Comisión ordinaria del ${lv.commissionPct ?? 0} % por tu nivel ${LEVEL_LABEL[r.level]}, según la tarifa v${r.tariff?.version} vigente cuando se hizo la solicitud.`,
      v.acquisitionEstimated ? `Comisión de captación del ${lv.acquisitionPct ?? 0} %: es la primera vez que este cliente te contrata. Solo se aplica a la primera visita que se cobre; si se cancela o no se hace, pasa a la siguiente visita cobrada y nunca se cobra dos veces.` : 'Sin comisión de captación: ya has trabajado antes con este cliente a través de Chachat.',
      params?.tax?.mode === 'added' ? `Impuestos: se añade un ${params.tax.vatPct} % sobre las comisiones de Chachat.` : params?.tax?.mode === 'included' ? `Las comisiones incluyen el ${params.tax.vatPct} % de impuestos.` : 'Tratamiento fiscal pendiente de definir: estos importes no incluyen impuestos.',
    ],
    firstVisit: first ? { service: first.service, commission: first.commission, acquisition: first.acquisition, commissionTax: first.commissionTax, proReceives: first.proReceives } : null,
  };
}
// Trayecto desde la casa anterior de ese día (si la hay) hasta esta solicitud. Estimación por zonas.
function travelInfo(db, p, r, slot) {
  const prev = busyFor(db, p.id, slot.date, { holds: false, excludeVisitIds: db.visits.filter((x) => x.requestId === r.id).map((x) => x.id) }).filter((b) => b.end <= slot.start).at(-1);
  if (!prev) return null;
  const g = gapNeeded(p, prev.zoneId, r.zoneId);
  return { prevEnd: prev.end, travelMin: g.travel, neededMin: g.minutes, estimated: g.estimated, freeMin: slot.start - prev.end };
}
// Si no da tiempo a llegar, la primera hora que sí encaja (en pasos de 15 min, el mismo día).
function suggestFor(db, p, r, x, now) {
  if (x.ok) return null;
  const t = x.reasons.find((y) => y.code === 'travel');
  if (!t) return null;
  const start = Math.ceil(t.earliest / 15) * 15;
  const chk = checkSlot(db, p, { date: x.date, start, dur: x.dur }, { now, tasks: r.tasks, zoneId: r.zoneId, ignoreNotice: true, excludeHomeIds: ownHomes(db, r.clientId, r.profileId), excludeVisitIds: db.visits.filter((v) => v.requestId === r.id).map((v) => v.id) });
  return chk.ok ? { start, text: `Tu visita anterior termina a las ${fmtTime(t.prevEnd)} y necesitas unos ${t.travelMin} min para llegar. Podrías empezar a partir de las ${fmtTime(start)}.` } : { start: null, text: `Tu visita anterior termina a las ${fmtTime(t.prevEnd)} y necesitas unos ${t.travelMin} min para llegar. Ese día no te queda otro hueco de esta duración.` };
}
function visitLite(db, v, role) {
  const pay = v.paymentId ? db.payments.find((p) => p.id === v.paymentId) : null;
  return { cash: v.cash && ['declarado', 'confirmado'].includes(v.cash.status) ? { status: v.cash.status, cents: v.cash.cents, how: v.cash.how || 'efectivo' } : null, direct: !!v.direct, due: v.billing === 'directo' && !['declarado', 'confirmado'].includes(v.cash?.status), id: v.id, date: v.date, start: v.start, dur: v.dur, status: v.status, totalCents: v.breakdown.total, serviceCents: v.breakdown.service, proCents: role === 'client' ? undefined : v.breakdown.proReceives, payment: pay ? { id: pay.id, status: pay.status, checking: pay.checking, receiptId: pay.receiptId || null, authorizedCents: pay.authorizedCents, capturedCents: pay.capturedCents, refundedCents: pay.refundedCents } : null, pendingChange: db.changes.find((ch) => ch.visitIds.includes(v.id) && ch.status === 'pendiente')?.id || null, cancel: v.cancel || null };
}

function validateBooking(c, u, b) {
  const p = profileOf(c.db, b.profileId) || fail(404, 'Perfil no encontrado');
  if (!openTo(c.db, p, u?.id)) fail(409, `${p.firstName} ha pausado su perfil y no acepta nuevas reservas`);
  if (p.userId === u.id) fail(400, 'No puedes reservarte a ti misma');
  const tasks = b.tasks?.length ? [...new Set(b.tasks)] : ['habitual'];
  if (tasks.some((t) => !taskById(t))) fail(400, 'Hay una tarea que no reconocemos. Vuelve a elegir con qué necesitas ayuda.');
  // Nadie recibe solicitudes de tareas que no ofrece: se pregunta por chat o se quita la tarea.
  const missing = tasks.filter((t) => !p.services.some((s) => s.taskId === t));
  if (missing.length) fail(409, `${p.firstName} no ofrece ${tasksPhrase(missing)}. Puedes preguntárselo por chat o quitar esa tarea de la solicitud.`, { code: 'task_not_offered', missing });
  // Una búsqueda con margen se concreta con la variante que encaja a este perfil (dentro de lo elegido).
  if (isFlexible(b.spec)) b.spec = resolveSpecFor(c.db, p, b.spec, { tasks, now: c.now });
  const slots = expandSpec(b.spec);
  if (!slots.length) fail(400, 'Elige al menos una fecha');
  if (slots.length > CONFIG.booking.maxWeeks * 7) fail(400, 'Demasiadas fechas para una sola solicitud');
  if (slots.length === 1 && p.acceptsSingle === false) fail(409, `${p.firstName} ahora solo acepta visitas que se repiten. Puedes proponerle una visita cada semana o escribirle.`, { code: 'single_not_accepted' });
  if (slots.length > 1 && p.acceptsSeries === false) fail(409, `${p.firstName} ahora solo acepta visitas sueltas. Puedes reservar una o escribirle.`, { code: 'series_not_accepted' });
  return { p, tasks, slots };
}
// Resumen económico antes de pagar: lo calcula el servidor con la tarifa vigente.
route('POST', '/api/quote', (c) => {
  const u = c.user;
  const { p, tasks, slots } = validateBooking(c, u || { id: '_' }, c.body);
  const t = activeTariff(c.db, c.now);
  const fake = { id: '_quote', clientId: u?.id || '_anon', profileId: p.id, kind: slots.length > 1 ? 'series' : 'single', tariff: snapshot(t), level: p.level || 'bronce' };
  const first0 = slots.map((s) => priceFor(c.db, c.now, { r: fake, profile: p, tasks, dur: s.dur, kind: fake.kind })).reduce((a, x) => a + x.service, 0);
  fake.promoDiscount = c.body.promoCode ? promoFor(c.db, c.now, c.body.promoCode, { clientId: u?.id, serviceCents: first0 / slots.length }) : null;
  const v = makeVersion(c.db, c.now, fake, p, tasks, slots, 1, 'client');
  const S2 = t.params.schedule;
  const firstMs = localToMs(slots[0].date, slots[0].start);
  const authorizeNow = firstMs - c.now <= S2.maxAuthorizationDays * 86400000;
  const together = { semana: 'Un solo cobro cada semana, el viernes, con las visitas hechas.', quincena: 'Un solo cobro cada dos semanas, en viernes, con las visitas hechas.', mes: 'Un solo cobro al mes, el último día, con las visitas hechas.' }[c.body.payPlan];
  const mon0 = mondayOf(slots[0].date);
  const weekly = slots.length > 1 ? sumQuotes(v.slots.filter((s) => s.date < addDays(mon0, 7)).map((s) => s.breakdown)) : null;
  const week2 = slots.length > 1 ? sumQuotes(v.slots.filter((s) => s.date >= addDays(mon0, 7) && s.date < addDays(mon0, 14)).map((s) => s.breakdown)) : null;
  const nextSlot = v.slots.find((s, i) => i > 0 && s.breakdown.total !== v.slots[0].breakdown.total) || v.slots[1] || null;
  return {
    slots: v.slots.map((s) => ({ date: s.date, start: s.start, dur: s.dur, breakdown: clientView(s.breakdown) })), totals: clientView(sumQuotes(v.slots.map((s) => s.breakdown))),
    perVisit: clientView(v.slots[0].breakdown), nextVisit: nextSlot ? clientView(nextSlot.breakdown) : null, weekly: weekly ? { total: weekly.total, service: weekly.service, count: weekly.count } : null, laterWeek: week2 && week2.count ? { total: week2.total, service: week2.service, count: week2.count } : null, fourWeeks: slots.length > 1 ? (() => { const q4 = sumQuotes(v.slots.filter((s) => s.date < addDays(mondayOf(slots[0].date), 28)).map((s) => s.breakdown)); return { total: q4.total, service: q4.service, count: q4.count }; })() : null,
    authorize: authorizeNow ? { cents: v.slots[0].breakdown.total, when: 'ahora', text: together ? `Al enviar la solicitud se retienen ${fmtMoney(v.slots[0].breakdown.total)} para comprobar la tarjeta. Se anula en cuanto te responden.` : `Al enviar la solicitud se preautorizan ${fmtMoney(v.slots[0].breakdown.total)}. No es un cobro: se anula si no te aceptan.` } : { cents: 0, when: 'despues', text: `Hoy no se retiene nada. Guardamos tu tarjeta y retendremos el importe ${S2.recurringAuthorizeBeforeHours} h antes de la visita.` },
    captureText: together ? together : S2.captureMode === 'on_accept' ? 'El cobro se confirma cuando quien presta el servicio acepta.' : `El cobro definitivo de cada visita se hace ${S2.captureAfterEndHours} h después de terminar, salvo que abras una incidencia.`,
    recurringText: slots.length > 1 && !together ? `Cada visita tiene su propio pago: se retiene ${S2.recurringAuthorizeBeforeHours} h antes y se cobra al terminar. Nunca cobramos varias semanas por adelantado.` : null,
    cancellation: t.params.cancellation.tiers.map((x, i, arr) => ({ fromHours: x.fromHours, pct: x.pct, label: cancellationQuote(t.params, v.slots[0].breakdown, { hoursBefore: x.fromHours, by: 'client' }).rule })),
    answer: (() => { const at = answerBy(c.now, slots, S2.requestExpiryHours); return { at, hours: Math.round(((at - c.now) / 3600000) * 10) / 10, shortened: at < c.now + S2.requestExpiryHours * 3600000, text: answerText(c.now, at, p.firstName) + (at < c.now + S2.requestExpiryHours * 3600000 ? ' Como la visita es pronto, el plazo es más corto de lo habitual.' : '') }; })(),
    tariff: { version: t.version, name: t.name, scenario: t.scenario }, promo: fake.promoDiscount ? { code: fake.promoDiscount.code, cents: fake.promoDiscount.cents } : null,
    feeExplain: t.params.clientFee.pct ? `Gastos de gestión de Chachat: ${String(t.params.clientFee.pct).replace('.', ',')} % del servicio. Cubren la gestión del pago, la atención al cliente y la mediación en incidencias dentro de Chachat.` : 'Ahora mismo Chachat no cobra gastos de gestión.',
  };
});

route('POST', '/api/requests', (c) => {
  const u = needUser(c);
  const b = c.body;
  const key = b.idempotencyKey && `${u.id}:${b.idempotencyKey}`;
  if (key && c.db.idempotency[key]) {
    const prev = c.db.requests.find((r) => r.id === c.db.idempotency[key]);
    if (prev) return { request: requestSummary(c.db, u, prev), duplicate: true };
  }
  const { p, tasks, slots } = validateBooking(c, u, b);
  const home = c.db.homes.find((h) => h.id === b.homeId && h.userId === u.id);
  if (!home) fail(400, 'Indica dónde será la visita', { step: 'hogar' });
  if (!covers(c.db, p, u.id, home.zoneId)) fail(409, `${p.firstName} no trabaja en ${zoneById(home.zoneId)?.name || home.town}`, { step: 'hogar' });
  const pm = c.db.payMethods.find((m) => m.id === b.payMethodId && m.userId === u.id), direct = isDirect(c.db, u.id, p.id);
  if (!pm && !direct) fail(400, 'Añade un método de pago antes de enviar la solicitud', { step: 'pago' });
  const per = slots.map((s) => ({ ...s, check: checkSlot(c.db, p, s, { now: c.now, tasks, zoneId: home.zoneId, excludeHomeIds: ownHomes(c.db, u.id, p.id) }) }));
  const bad = per.filter((x) => !x.check.ok);
  if (bad.length) fail(409, bad.length === 1 ? `Ha cambiado una fecha: ${fmtSlot(bad[0])}. ${bad[0].check.reasons.map(publicReason).join('. ')}` : `Han cambiado ${bad.length} fechas`, { conflicts: bad.map((x) => ({ date: x.date, start: x.start, dur: x.dur, reasons: x.check.reasons.map(publicReason) })) });
  // El cliente confirma el total que ha visto; si el servidor calcula otro, se le avisa.
  const conv = ensureConversation(c.db, c.now, u.id, p);
  const serviceGuess = priceSlot(p, tasks, slots[0].dur).service;
  const promoDiscount = b.promoCode ? promoFor(c.db, c.now, b.promoCode, { clientId: u.id, serviceCents: serviceGuess }) : null;
  const details = { ...(b.details || {}) };
  if (details.otras != null) details.otras = String(details.otras).slice(0, 200);
  const r = createRequestRecord(c, { client: u, profile: p, slots, tasks, spec: b.spec, priorities: b.priorities || [], homeId: home.id, zoneId: home.zoneId, payMethodId: direct ? null : pm.id, by: 'client', conv, details, note: b.note || '', promoDiscount });
  if (PAY_PLANS[b.payPlan]) r.payPlan = b.payPlan; // lo elegido en el chat no se pierde al completar dirección y tarjeta
  if (b.expectedTotal != null && Number(b.expectedTotal) !== versionOf(r).totalCents) {
    c.db.requests = c.db.requests.filter((x) => x.id !== r.id);
    fail(409, `El importe ha cambiado a ${fmtMoney(versionOf(r).totalCents)}. Revísalo antes de continuar.`, { code: 'price_changed', totalCents: versionOf(r).totalCents });
  }
  if (key) c.db.idempotency[key] = r.id;
  const pay = preauthorize(c.db, c.now, r);
  if (pay && pay.status === 'fallido') return { request: requestSummary(c.db, u, r), paymentFailed: true, message: pay.declineCode === 'insufficient_funds' ? 'Tu banco ha rechazado la preautorización por fondos insuficientes. No se ha cobrado nada. Prueba con otra tarjeta.' : 'Tu banco ha rechazado la preautorización. No se ha cobrado nada. Prueba con otra tarjeta.' };
  if (pay && pay.status === 'requiere_accion') return { request: requestSummary(c.db, u, r), needsAction: true, message: 'Tu banco pide que confirmes la operación. La solicitud se enviará en cuanto la confirmes.' };
  return { request: requestSummary(c.db, u, r) };
});
route('GET', '/api/requests/:id', (c) => {
  const u = needUser(c);
  const r = c.db.requests.find((x) => x.id === c.params.id) || fail(404, 'Solicitud no encontrada');
  if (!canSeeRequest(c.db, u, r)) fail(403, 'No tienes acceso a esta reserva');
  if (roleIn(u, r) === 'pro' && ['pendiente_pago', 'pago_fallido'].includes(r.status)) fail(404, 'Solicitud no encontrada');
  const s = requestSummary(c.db, u, r);
  const p = profileOf(c.db, r.profileId);
  const v = versionOf(r);
  const conflicts = v.slots.map((sl) => ({ date: sl.date, start: sl.start, dur: sl.dur, ...checkSlot(c.db, p, sl, { now: c.now, tasks: r.tasks, zoneId: r.zoneId, excludeHomeIds: ownHomes(c.db, r.clientId, r.profileId), excludeVisitIds: c.db.visits.filter((x) => x.requestId === r.id).map((x) => x.id) }) }));
  const payments = c.db.payments.filter((x) => x.requestId === r.id);
  const changes = c.db.changes.filter((x) => x.requestId === r.id);
  const completed = c.db.visits.filter((x) => x.requestId === r.id && x.status === 'completada');
  const reviewKey = r.kind === 'single' ? (completed[0] ? `visit:${completed[0].id}` : null) : completed.length ? `request:${r.id}` : null;
  const reviewed = reviewKey ? c.db.reviews.find((x) => x.unitKey === reviewKey) : null;
  const captured = payments.some((x) => x.status === 'cobrado' || x.status.startsWith('reembolsado'));
  const alternatives = r.status === 'caducada' || r.status === 'rechazada' ? runSearch(c.db, { zoneId: r.zoneId, tasks: r.tasks, spec: r.spec }, c.now).exact.filter((x) => x.id !== r.profileId).slice(0, 3) : [];
  const S2 = sched(c.db, r, c.now);
  const upcoming = c.db.visits.filter((x) => x.requestId === r.id && ACTIVE_VISIT.has(x.status)).sort((a, b) => localToMs(a.date, a.start) - localToMs(b.date, b.start));
  const nextUnpaid = upcoming.find((x) => !x.paymentId || ['pendiente', 'anulado'].includes(c.db.payments.find((pp) => pp.id === x.paymentId)?.status));
  return {
    request: s, conflicts: s.role === 'pro' ? conflicts.map((x) => ({ date: x.date, start: x.start, dur: x.dur, ok: x.ok, reasons: x.reasons.map((y) => y.text), travel: travelInfo(c.db, p, r, x), suggest: suggestFor(c.db, p, r, x, c.now) })) : undefined,
    home: r.homeId ? homeView(c.db, u, r.homeId, c.now) : null, payments: payments.map(payView), changes, alternatives,
    review: { eligible: !!reviewKey && !reviewed && s.role === 'client' && (r.kind === 'series' || captured), done: !!reviewed, reviewId: reviewed?.id, updatable: !!reviewed && r.kind !== 'single' && s.role === 'client', rule: 'Una opinión por visita puntual y una por bloque recurrente con al menos una visita completada.' },
    profile: publicProfile(c.db, p), payMethod: s.role === 'client' ? c.db.payMethods.find((m) => m.id === r.payMethodId) || null : undefined,
    methods: s.role === 'client' && r.status === 'pago_fallido' ? c.db.payMethods.filter((m) => m.userId === u.id && m.id !== r.payMethodId) : undefined,
    billing: {
      perVisitCents: v.slots[0]?.breakdown.total, count: upcoming.length, upcomingCents: upcoming.reduce((a, x) => a + x.breakdown.total, 0),
      nextCharge: nextUnpaid ? { date: nextUnpaid.date, start: nextUnpaid.start, cents: nextUnpaid.breakdown.total, authorizeAt: localToMs(nextUnpaid.date, nextUnpaid.start) - S2.recurringAuthorizeBeforeHours * 3600000 } : null,
      paidCents: payments.reduce((a, x) => a + x.capturedCents - x.refundedCents, 0), rules: { authorizeBeforeHours: S2.recurringAuthorizeBeforeHours, captureAfterEndHours: S2.captureAfterEndHours, captureMode: S2.captureMode, holdHours: S2.holdHours },
    },
  };
});
function payView(p) {
  return { id: p.id, ref: p.ref, kind: p.kind || 'visita', visitId: p.visitId, status: p.status, checking: !!p.checking, amountCents: p.amountCents, authorizedCents: p.authorizedCents, capturedCents: p.capturedCents, refundedCents: p.refundedCents, pendingCents: Math.max(0, p.amountCents - p.capturedCents), methodMasked: p.methodMasked, receiptId: p.receiptId || null, events: p.events, declineCode: p.declineCode || null, provider: p.provider || 'simulado', disputed: !!p.disputed };
}
const reqFor = (c) => {
  const u = needUser(c);
  const r = c.db.requests.find((x) => x.id === c.params.id) || fail(404, 'Solicitud no encontrada');
  if (!roleIn(u, r)) fail(403, 'No tienes acceso a esta solicitud');
  return r;
};
route('POST', '/api/requests/:id/accept', (c) => {
  const r = reqFor(c);
  const role = roleIn(c.user, r);
  if (r.status === 'aceptada') return { request: requestSummary(c.db, c.user, r), already: true };
  if (!['enviada', 'contrapropuesta'].includes(r.status)) fail(409, `Esta solicitud está ${r.status.replace('_', ' ')}`);
  if (r.direct && !openTo(c.db, profileOf(c.db, r.profileId), r.clientId)) fail(409, 'Ya no os organizáis juntos aquí. Volved a conectaros con una invitación.');
  if (r.pendingWith !== role) fail(409, role === 'pro' ? 'Estás esperando la respuesta del cliente' : 'Estás esperando la respuesta del profesional');
  if (c.body.version && Number(c.body.version) !== r.currentVersion) fail(409, 'La propuesta ha cambiado. Revisa la nueva versión antes de aceptar.', { code: 'version' });
  let v = versionOf(r);
  if (v.expiresAt && c.now > v.expiresAt) fail(409, 'Esta propuesta ha caducado. Pide una nueva por el chat.', { code: 'expired' });
  // «Aceptar algunas»: cada visita conserva el importe con el que se propuso. Las demás quedan sin reservar.
  const slotKey = (x) => `${x.date}|${x.start}`;
  let declined = [];
  if (Array.isArray(c.body.only)) {
    const want = new Set(c.body.only.map(String));
    const keep = v.slots.filter((x) => want.has(slotKey(x)));
    if (!keep.length) fail(400, 'Elige al menos una visita');
    if (keep.length !== want.size) fail(409, 'La propuesta ha cambiado. Revísala antes de aceptar.', { code: 'version' });
    declined = v.slots.filter((x) => !want.has(slotKey(x)));
    if (declined.length) { const sum = sumQuotes(keep.map((x) => x.breakdown)); v = { ...v, v: r.currentVersion + 1, slots: keep, totalCents: sum.total, proTotalCents: sum.proReceives, serviceCents: sum.service, feeCents: sum.fee, minutes: sum.minutes, at: c.now, partOf: v.v }; }
  }
  if (role === 'client') {
    if (c.body.homeId && c.body.homeId !== r.homeId) {
      const h = c.db.homes.find((x) => x.id === c.body.homeId && x.userId === c.user.id) || fail(404, 'Vivienda no encontrada');
      const prof = profileOf(c.db, r.profileId);
      if (!covers(c.db, prof, r.clientId, h.zoneId)) fail(409, `${prof.firstName} no trabaja en ${zoneById(h.zoneId)?.name || h.town}. Elige otra vivienda.`);
      r.homeId = h.id; r.zoneId = h.zoneId;
    }
    if (c.body.payMethodId) { const pm = c.db.payMethods.find((x) => x.id === c.body.payMethodId && x.userId === c.user.id); if (pm) r.payMethodId = pm.id; }
    if (!r.homeId) fail(400, 'Falta indicar dónde será la visita', { step: 'hogar' });
    if (!r.payMethodId && !r.direct) r.payMethodId = c.db.payMethods.filter((m) => m.userId === c.user.id).at(-1)?.id || null;
    if (!r.payMethodId && !r.direct) fail(400, 'Falta un método de pago', { step: 'pago' });
    if (c.body.expectedTotal != null && Number(c.body.expectedTotal) !== v.totalCents) fail(409, `El importe ha cambiado a ${fmtMoney(v.totalCents)}. Revísalo antes de aceptar.`, { code: 'price_changed' });
  }
  const p = profileOf(c.db, r.profileId);
  // No se aceptan reservas cuyo dinero luego no se pueda entregar a quien presta el servicio.
  const acct = payoutAccountOf(c.db, r.proUserId);
  if (!r.direct && (!acct || acct.status !== 'verificada')) fail(409, role === 'pro' ? 'Antes de aceptar reservas, configura tu cuenta de cobro para poder recibir el dinero.' : `${p.firstName} todavía no puede recibir pagos. Te avisaremos cuando pueda.`, { code: 'payout_account', link: '/profesional/cobros' });
  // Validación atómica de todas las fechas: o todas o ninguna.
  const per = checkSlots(c.db, p, v.slots, { now: c.now, tasks: r.tasks, ignoreNotice: true, zoneId: r.zoneId, excludeHomeIds: ownHomes(c.db, r.clientId, r.profileId) });
  const bad = per.filter((x) => !x.check.ok);
  if (bad.length) fail(409, `No se puede confirmar: ${bad.map((x) => fmtSlot(x)).join('; ')} ya no está libre. No se ha reservado ninguna fecha.`, { code: 'taken', conflicts: bad.map((x) => ({ date: x.date, start: x.start, dur: x.dur, reasons: x.check.reasons.map(role === 'pro' ? (y) => y.text : publicReason) })) });
  if (declined.length) {
    r.versions.push(v); r.currentVersion = v.v; r.declined = declined.map(({ date, start, dur }) => ({ date, start, dur }));
    if (r.spec?.type === 'weekly') r.spec = { ...r.spec, removed: [...(r.spec.removed || []), ...declined.map((x) => x.date)] };
    else { r.spec = { type: 'list', slots: v.slots.map(({ date, start, dur }) => ({ date, start, dur })) }; if (v.slots.length === 1) r.kind = 'single'; }
  }
  const created = v.slots.map((s, i) => ({ id: uid('vis'), requestId: r.id, index: i + 1, clientId: r.clientId, profileId: r.profileId, proUserId: r.proUserId, homeId: r.homeId, date: s.date, start: s.start, dur: s.dur, breakdown: s.breakdown, agreedVersion: v.v, ...(r.direct ? { direct: true } : {}), status: 'confirmada', events: [{ type: 'confirmada', at: c.now, by: role }], extensions: [], tasksDone: [] }));
  c.db.visits.push(...created);
  setStatus(r, 'aceptada', role, c.now);
  r.acceptedAt = c.now;
  r.pendingWith = null;
  const S2 = sched(c.db, r, c.now);
  // La preautorización hecha al solicitar pasa a la primera visita si el importe coincide.
  const pre = r.preauthPaymentId && c.db.payments.find((x) => x.id === r.preauthPaymentId);
  if (pre && grouped(r)) voidPayment(c.db, c.now, pre, 'pago agrupado: se cobra al terminar el periodo');
  else if (pre && pre.status === 'autorizado' && pre.amountCents === created[0].breakdown.total) { pre.visitId = created[0].id; created[0].paymentId = pre.id; }
  else if (pre) voidPayment(c.db, c.now, pre, 'importe distinto tras la propuesta aceptada');
  for (const vis of created) {
    const within = localToMs(vis.date, vis.start) - c.now <= (vis === created[0] ? S2.maxAuthorizationDays * 24 : S2.recurringAuthorizeBeforeHours) * 3600000;
    if (within) {
      const pay = authorizeVisit(c.db, c.now, vis, r);
      if (pay.status === 'autorizado' && S2.captureMode === 'on_accept') settleVisit(c.db, c.now, vis, 'sistema');
    }
  }
  // El precio por hora aceptado es el que vale desde ahora entre las dos partes.
  const pair = linkFor(c.db, r.clientId, r.profileId), agreed = created[0].breakdown.rateCents;
  if (pair && agreed && v.terms?.fixedCents == null) pair.rateCents = agreed;
  // La casa que ya llevaba en su agenda no sale dos veces: las semanas organizadas aquí dejan de contar allí.
  const old = pair?.proHomeId && (c.db.proHomes || []).find((h) => h.id === pair.proHomeId && h.status !== 'archivada');
  if (old) for (const mon of new Set(created.map((x) => mondayOf(x.date)))) for (let i = 0; i < 7; i++) if (occursOn(old, addDays(mon, i))) (old.skips ||= []).push(addDays(mon, i));
  const what = created.length === 1 ? fmtSlot(created[0]) : `${created.length} visitas`, txt = `${what} · ${fmtMoney(v.totalCents)}`;
  sysMessage(c.db, c.now, r.conversationId, declined.length ? `Confirmado: ${created.map((x) => fmtSlot(x)).join('; ')}. Sin reservar: ${declined.map((x) => fmtSlot(x)).join('; ')}.` : `Reserva confirmada: ${what}`, { requestId: r.id });
  notify(c.db, c.now, r.clientId, declined.length ? `${role === 'pro' ? `${p.firstName} puede` : 'Has aceptado'} ${created.length} de ${created.length + declined.length} visitas · ${fmtMoney(v.totalCents)}` : `${p.firstName} ha aceptado: tu limpieza está confirmada · ${txt}`, `/reservas/${r.id}`, { group: r.id });
  notify(c.db, c.now, r.proUserId, `Reserva confirmada con ${firstName(c.db, r.clientId)}: ${what} · ${fmtMoney(created.reduce((a, x) => a + x.breakdown.proReceives, 0))}`, `/profesional/solicitudes/${r.id}`, { group: r.id });
  return { request: requestSummary(c.db, c.user, r) };
});
route('POST', '/api/requests/:id/counter', (c) => {
  const r = reqFor(c);
  const role = roleIn(c.user, r);
  if (!['enviada', 'contrapropuesta'].includes(r.status)) fail(409, 'Ya no se puede proponer un cambio en esta solicitud');
  // Quien la envió también puede corregirla mientras la otra parte no responde: sigue esperando su respuesta.
  const p = profileOf(c.db, r.profileId);
  const slots = (c.body.slots || []).map((s) => ({ date: s.date, start: Number(s.start), dur: Number(s.dur) }));
  if (!slots.length) fail(400, 'La propuesta necesita al menos una fecha');
  slots.sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  for (const s of checkSlots(c.db, p, slots, { now: c.now, tasks: r.tasks, ignoreNotice: true, zoneId: r.zoneId, excludeHomeIds: ownHomes(c.db, r.clientId, r.profileId) })) if (!s.check.ok) fail(409, `${fmtSlot(s)}: ${s.check.reasons.map(role === 'pro' ? (x) => x.text : publicReason).join('. ')}`);
  const terms = role === 'pro' ? { ...versionOf(r).terms, ...proposalTerms(c, p) } : versionOf(r).terms;
  const nv = makeVersion(c.db, c.now, r, p, r.tasks, slots, r.currentVersion + 1, role, String(c.body.note || '').slice(0, 300), terms);
  if (c.body.preview) return { preview: { ...requestSummary(c.db, c.user, r), version: versionForRole(nv, role) } };
  r.versions.push(nv);
  r.currentVersion = nv.v;
  if (r.spec?.type !== 'weekly') { r.spec = { type: 'list', slots }; r.kind = slots.length > 1 ? 'series' : 'single'; }
  r.pendingWith = role === 'pro' ? 'client' : 'pro';
  r.expiresAt = answerBy(c.now, nv.slots, role === 'pro' ? sched(c.db, r, c.now).proposalExpiryHours : sched(c.db, r, c.now).requestExpiryHours);
  nv.expiresAt = r.expiresAt;
  setStatus(r, 'contrapropuesta', role, c.now, nv.note);
  const prev = versionOf(r, nv.v - 1);
  const changed = nv.slots.filter((s) => !prev.slots.some((o) => o.date === s.date && o.start === s.start && o.dur === s.dur));
  const removed = prev.slots.filter((o) => !nv.slots.some((s) => s.date === o.date));
  const desc = changed.length === 1 && !removed.length ? `empezar a las ${fmtTime(changed[0].start)} el ${fmtDayNum(changed[0].date).toLowerCase()}` : `${nv.slots.length} visitas por ${fmtMoney(nv.totalCents)}`;
  const who = role === 'pro' ? p.firstName : firstName(c.db, r.clientId);
  c.db.messages.push({ id: uid('msg'), convId: r.conversationId, senderId: c.user.id, kind: 'proposal', requestId: r.id, text: `Nueva propuesta: ${desc}`, at: c.now });
  notify(c.db, c.now, role === 'pro' ? r.clientId : r.proUserId, `${who} propone ${desc}`, role === 'pro' ? `/solicitudes/${r.id}` : `/profesional/solicitudes/${r.id}`, { kind: 'action', group: r.id });
  return { request: requestSummary(c.db, c.user, r) };
});
route('POST', '/api/requests/:id/reject', (c) => {
  const r = reqFor(c);
  const role = roleIn(c.user, r);
  if (!['enviada', 'contrapropuesta'].includes(r.status)) fail(409, 'Esta solicitud ya no está pendiente');
  setStatus(r, 'rechazada', role, c.now, String(c.body.reason || ''));
  r.pendingWith = null;
  voidPayment(c.db, c.now, c.db.payments.find((p) => p.id === r.preauthPaymentId), 'solicitud rechazada');
  sysMessage(c.db, c.now, r.conversationId, 'Propuesta rechazada');
  notify(c.db, c.now, role === 'pro' ? r.clientId : r.proUserId, role === 'pro' ? `${profileOf(c.db, r.profileId).firstName} no puede ${r.direct ? 'a esas horas. Podéis buscar otras.' : 'aceptar tu solicitud. Hemos anulado la preautorización: no se ha cobrado nada.'}` : `${firstName(c.db, r.clientId)} ha rechazado la propuesta`, role === 'pro' ? `/solicitudes/${r.id}` : `/profesional/solicitudes/${r.id}`, { group: r.id });
  return { request: requestSummary(c.db, c.user, r) };
});
route('POST', '/api/requests/:id/withdraw', (c) => {
  const r = reqFor(c);
  if (roleIn(c.user, r) !== 'client') fail(403, 'Solo quien envía la solicitud puede retirarla');
  if (!['enviada', 'contrapropuesta', 'pendiente_pago', 'pago_fallido'].includes(r.status)) fail(409, 'Esta solicitud ya no está pendiente');
  const wasDelivered = !!r.deliveredAt;
  setStatus(r, 'retirada', 'client', c.now);
  r.pendingWith = null;
  voidPayment(c.db, c.now, c.db.payments.find((p) => p.id === r.preauthPaymentId), 'solicitud retirada');
  if (wasDelivered) notify(c.db, c.now, r.proUserId, `${firstName(c.db, r.clientId)} ha retirado su solicitud`, `/profesional/solicitudes/${r.id}`, { group: r.id });
  return { request: requestSummary(c.db, c.user, r) };
});
// Reintento de la preautorización de una solicitud con otro método (fondos insuficientes, etc.).
route('POST', '/api/requests/:id/payment', (c) => {
  const r = reqFor(c);
  if (roleIn(c.user, r) !== 'client') fail(403, 'Solo el cliente gestiona el pago');
  if (!['pago_fallido', 'pendiente_pago'].includes(r.status)) fail(409, 'Esta solicitud no tiene un pago pendiente');
  const pm = c.db.payMethods.find((m) => m.id === c.body.payMethodId && m.userId === c.user.id) || fail(400, 'Elige un método de pago');
  r.payMethodId = pm.id;
  const old = c.db.payments.find((p) => p.id === r.preauthPaymentId);
  if (old && old.status === 'requiere_accion' && old.methodId === pm.id && c.body.complete) {
    applyIntent(old, prov(c.db).confirmAction(c.now, old.providerRef), c.now);
    if (old.status === 'autorizado') deliverRequest(c.db, c.now, r);
    return { request: requestSummary(c.db, c.user, r), payment: payView(old) };
  }
  if (old) voidPayment(c.db, c.now, old, 'cambio de método');
  if (r.status === 'pago_fallido') setStatus(r, 'pendiente_pago', 'client', c.now);
  const pay = preauthorize(c.db, c.now, r);
  return { request: requestSummary(c.db, c.user, r), payment: pay ? payView(pay) : null, paymentFailed: pay?.status === 'fallido', needsAction: pay?.status === 'requiere_accion' };
});

// Cancelar fechas concretas de una reserva confirmada. Antes de confirmar se muestra el
// desglose exacto: qué se retuvo, qué se cobra, qué recibe quien presta el servicio y qué recuperas.
function cancelPreview(c, r, role, vis, { justified = false, noShow = false } = {}) {
  const params = reqParams(c.db, r, c.now);
  return vis.map((v) => {
    const hours = (localToMs(v.date, v.start) - c.now) / 3600000;
    const pay = v.paymentId ? c.db.payments.find((p) => p.id === v.paymentId) : null;
    const cq = cancellationQuote(params, v.breakdown, { hoursBefore: hours, by: role, accepted: true, justified: false, noShow });
    const held = pay && pay.status === 'autorizado' ? pay.authorizedCents : 0;
    const charged = pay && pay.status === 'cobrado' ? pay.capturedCents - pay.refundedCents : 0;
    return {
      visitId: v.id, date: v.date, start: v.start, dur: v.dur, hoursBefore: Math.round(hours * 10) / 10, totalCents: v.breakdown.total, serviceCents: v.breakdown.service,
      heldCents: held, chargedCents: charged, feeCents: cq.feeCents, chargeCents: cq.chargeCents, proCompensationCents: cq.proCompensationCents, refundCents: charged ? charged - cq.chargeCents : 0,
      releaseCents: held ? held - cq.chargeCents : 0, rule: cq.rule, pct: cq.pct, method: pay?.methodMasked || null, justifiedReview: justified,
      returnText: r.direct ? 'No se paga esta visita.' : held ? (cq.chargeCents ? `Se cobran ${fmtMoney(cq.chargeCents)} de la retención y se libera el resto (${fmtMoney(held - cq.chargeCents)}).` : `Se anula la retención de ${fmtMoney(held)}. Tu banco la libera, normalmente en pocos días.`) : charged ? `Te devolvemos ${fmtMoney(charged - cq.chargeCents)} a ${pay.methodMasked}. Suele tardar de 3 a 8 días hábiles según tu banco.` : cq.chargeCents ? `Se cobrarán ${fmtMoney(cq.chargeCents)} con tu método guardado.` : 'Todavía no se había retenido nada: no hay ningún movimiento.',
    };
  });
}
// Cancela una visita con el desglose ya calculado. Es el único sitio donde se hace: lo usan «Cancelar»,
// «No puedo ir» y las ausencias de quien limpia.
function cancelOne(c, r, v, l, role, { reason, justified = false, justification = '', absenceId = null }) {
  const params = reqParams(c.db, r, c.now);
  v.status = 'cancelada';
  v.cancel = { by: role, at: c.now, reason, feeCents: l.chargeCents, rule: l.rule, justifiedReview: justified, ...(absenceId ? { absenceId } : {}) };
  v.events.push({ type: 'cancelada', at: c.now, by: role, note: reason });
  let pay = v.paymentId && c.db.payments.find((p) => p.id === v.paymentId);
  if (!pay && l.chargeCents) pay = newPayment(c.db, c.now, { r, visit: v, amount: l.chargeCents, kind: 'cancelacion' });
  if (!pay) return;
  chargeCancellation(c.db, c.now, v, pay, cancellationQuote(params, v.breakdown, { hoursBefore: l.hoursBefore, by: role }));
  if (justified && l.chargeCents) {
    // Revisión solicitada: la compensación queda retenida hasta que soporte decida.
    const inc = newIncident(c.db, c.now, { reporterId: c.user.id, visitId: v.id, requestId: r.id, proUserId: r.proUserId, reason: 'cancelacion_justificada', description: String(justification || 'Solicito revisar el coste de cancelación por causa justificada').slice(0, 2000), status: 'en_revision', amountCents: l.chargeCents });
    c.db.incidents.push(inc);
    holdForIncident(c.db, c.now, v);
    v.cancel.incidentId = inc.id;
  }
}
route('POST', '/api/requests/:id/cancel-dates', (c) => {
  const r = reqFor(c);
  const role = roleIn(c.user, r);
  const ids = c.body.visitIds || [];
  const vis = c.db.visits.filter((v) => v.requestId === r.id && ids.includes(v.id) && v.status === 'confirmada');
  if (!vis.length) fail(400, 'Elige al menos una visita confirmada');
  const justified = !!c.body.justifiedReview && role === 'client';
  const lines = cancelPreview(c, r, role, vis, { justified });
  const remaining = c.db.visits.filter((v) => v.requestId === r.id && v.status === 'confirmada' && !ids.includes(v.id));
  const preview = { lines, feeCents: lines.reduce((a, l) => a + l.chargeCents, 0), compensationCents: lines.reduce((a, l) => a + l.proCompensationCents, 0), refundCents: lines.reduce((a, l) => a + l.refundCents + l.releaseCents, 0), remainingCount: remaining.length, remainingCents: remaining.reduce((a, v) => a + v.breakdown.total, 0), justified };
  if (c.body.preview) return { preview };
  if (c.body.expectedFee != null && Number(c.body.expectedFee) !== preview.feeCents) fail(409, `El coste de cancelación ha cambiado a ${fmtMoney(preview.feeCents)}. Revísalo antes de confirmar.`, { preview });
  for (const v of vis) cancelOne(c, r, v, lines.find((x) => x.visitId === v.id), role, { reason: c.body.reason || (c.body.pause ? 'pausa' : 'cancelación'), justified, justification: c.body.justification });
  const other = role === 'client' ? r.proUserId : r.clientId;
  const desc = vis.length === 1 ? `la visita del ${fmtDayNum(vis[0].date).toLowerCase()}` : `${vis.length} visitas`;
  notify(c.db, c.now, other, `${role === 'client' ? firstName(c.db, r.clientId) : profileOf(c.db, r.profileId).firstName} ha cancelado ${desc}${role === 'client' && preview.compensationCents ? ` · recibirás ${fmtMoney(preview.compensationCents)} de compensación` : ''}${role === 'pro' ? '. No pagas nada por ella. ¿Qué prefieres hacer?' : ''}`, role === 'client' ? `/profesional/solicitudes/${r.id}` : '/reservas', { kind: role === 'pro' ? 'action' : 'info', group: r.id });
  sysMessage(c.db, c.now, r.conversationId, `Cancelada ${desc}`);
  return { preview, reviewOpened: justified && preview.feeCents > 0, request: requestSummary(c.db, c.user, r), replacement: role === 'pro' ? { zoneId: r.zoneId, tasks: r.tasks, slots: vis.map((v) => ({ date: v.date, start: v.start, dur: v.dur })) } : null };
});

// ── Pausar y reanudar una serie
// Pausar no es cancelar: las fechas elegidas pasan a «pausada», el hueco queda libre en la agenda
// de la profesional y se anula la retención si la había. No se cobra nada. Las fechas que ya están
// dentro del plazo con coste de cancelación no se pausan: se avisa y siguen como estaban (si no se
// puede ir, se cancelan por el camino normal, con su desglose). El precio de cada fecha no cambia.
const PAUSE_STOP = new Set(['busy', 'travel', 'travel_next', 'no_window', 'blocked', 'max_day', 'max_week', 'past']);
function pausePlan(c, r, role, from, until) {
  const vis = c.db.visits.filter((v) => v.requestId === r.id && v.status === 'confirmada' && v.date >= from && (!until || v.date <= until) && localToMs(v.date, v.start) > c.now)
    .sort((a, b) => localToMs(a.date, a.start) - localToMs(b.date, b.start));
  const lines = vis.length ? cancelPreview(c, r, role, vis) : [];
  const pause = [], keep = [];
  for (const v of vis) {
    const l = lines.find((x) => x.visitId === v.id);
    const pay = v.paymentId && c.db.payments.find((p) => p.id === v.paymentId);
    const it = { visitId: v.id, date: v.date, start: v.start, dur: v.dur, totalCents: v.breakdown.total };
    if (pay && pay.status === 'cobrado') keep.push({ ...it, reason: 'Ya está pagada: si no se va a hacer, cancélala para recibir la devolución.' });
    else if (l.chargeCents > 0) keep.push({ ...it, reason: `Está a menos de ${Math.round(l.hoursBefore)} h y ya tendría coste. Sigue en pie; si no se puede, cancélala.` });
    else pause.push({ ...it, releaseCents: l.releaseCents });
  }
  return { pause, keep };
}
function applyPause(c, r, role, plan, { from, until, reason }) {
  for (const it of plan.pause) {
    const v = c.db.visits.find((x) => x.id === it.visitId);
    const pay = v.paymentId && c.db.payments.find((p) => p.id === v.paymentId);
    if (pay && pay.status !== 'cobrado') { voidPayment(c.db, c.now, pay, 'visita pausada'); v.paymentId = null; }
    v.status = 'pausada';
    v.paused = { by: role, at: c.now, reason };
    v.events.push({ type: 'pausada', at: c.now, by: role, note: reason });
  }
  (r.pauses = r.pauses || []).push({ from, until, by: role, at: c.now, reason, visitIds: plan.pause.map((x) => x.visitId) });
  const other = role === 'client' ? r.proUserId : r.clientId;
  const who = role === 'client' ? firstName(c.db, r.clientId) : profileOf(c.db, r.profileId).firstName;
  const span = until ? `del ${fmtDayNum(plan.pause[0].date).toLowerCase()} al ${fmtDayNum(plan.pause.at(-1).date).toLowerCase()}` : `desde el ${fmtDayNum(plan.pause[0].date).toLowerCase()}`;
  const n = plan.pause.length;
  notify(c.db, c.now, other, `${who} ha pausado ${n === 1 ? 'una visita' : `${n} visitas`} ${span}. No se cobra nada${role === 'client' ? ' y ese tiempo queda libre en tu agenda' : ''}.`, role === 'client' ? `/profesional/solicitudes/${r.id}` : `/reservas/${r.id}`, { group: r.id });
  sysMessage(c.db, c.now, r.conversationId, `Pausadas ${n === 1 ? 'una visita' : `${n} visitas`} ${span}`);
}
route('POST', '/api/requests/:id/pause', (c) => {
  const r = reqFor(c);
  const role = roleIn(c.user, r);
  if (r.kind !== 'series' || r.status !== 'aceptada') fail(400, 'Solo se pueden pausar visitas recurrentes confirmadas');
  const date = /^\d{4}-\d{2}-\d{2}$/;
  const from = c.body.from || localParts(c.now).date;
  const until = c.body.until || null;
  if (!date.test(from) || (until && (!date.test(until) || until < from))) fail(400, 'Revisa las fechas de la pausa');
  const plan = pausePlan(c, r, role, from, until);
  if (c.body.preview) return { preview: plan };
  if (!plan.pause.length) fail(400, plan.keep.length ? 'Las fechas de ese periodo ya no se pueden pausar sin coste' : 'No hay visitas confirmadas en ese periodo');
  applyPause(c, r, role, plan, { from, until, reason: String(c.body.reason || '').slice(0, 200) || null });
  return { paused: plan.pause, kept: plan.keep, request: requestSummary(c.db, c.user, r) };
});
route('POST', '/api/requests/:id/resume', (c) => {
  const r = reqFor(c);
  const role = roleIn(c.user, r);
  if (r.kind !== 'series' || r.status !== 'aceptada') fail(400, 'Esta reserva no se puede reanudar');
  const p = profileOf(c.db, r.profileId);
  const ids = c.body.visitIds || null;
  const vis = c.db.visits.filter((v) => v.requestId === r.id && v.status === 'pausada' && localToMs(v.date, v.start) > c.now && (!ids || ids.includes(v.id)))
    .sort((a, b) => localToMs(a.date, a.start) - localToMs(b.date, b.start));
  if (!vis.length) fail(400, 'No hay visitas pausadas por delante');
  const resume = [], conflicts = [];
  for (const v of vis) {
    const chk = checkSlot(c.db, p, { date: v.date, start: v.start, dur: v.dur }, { now: c.now, tasks: r.tasks, zoneId: r.zoneId, ignoreNotice: true, excludeHomeIds: ownHomes(c.db, r.clientId, r.profileId), excludeVisitIds: [v.id] });
    const stop = chk.reasons.filter((x) => PAUSE_STOP.has(x.code));
    const it = { visitId: v.id, date: v.date, start: v.start, dur: v.dur, totalCents: v.breakdown.total };
    if (stop.length) conflicts.push({ ...it, reasons: stop.map((x) => x.text) }); else resume.push(it);
  }
  if (c.body.preview) return { preview: { resume, conflicts } };
  if (!resume.length) fail(409, `${p.firstName} ya no tiene libre ninguna de esas fechas. Podéis buscar otro horario o terminar la serie.`, { conflicts });
  for (const it of resume) {
    const v = c.db.visits.find((x) => x.id === it.visitId);
    v.status = 'confirmada';
    v.events.push({ type: 'reanudada', at: c.now, by: role });
  }
  (r.resumes = r.resumes || []).push({ by: role, at: c.now, visitIds: resume.map((x) => x.visitId) });
  const other = role === 'client' ? r.proUserId : r.clientId;
  const who = role === 'client' ? firstName(c.db, r.clientId) : p.firstName;
  const n = resume.length;
  notify(c.db, c.now, other, `${who} ha reanudado ${n === 1 ? 'una visita' : `${n} visitas`}: la próxima es el ${fmtDayNum(resume[0].date).toLowerCase()} a las ${fmtTime(resume[0].start)}.`, role === 'client' ? `/profesional/solicitudes/${r.id}` : `/reservas/${r.id}`, { group: r.id });
  sysMessage(c.db, c.now, r.conversationId, `Reanudadas ${n === 1 ? 'una visita' : `${n} visitas`}`);
  return { resumed: resume, conflicts, request: requestSummary(c.db, c.user, r) };
});

// ── Vacaciones y ausencias. Cada parte avisa de sus días; nadie decide por la otra.
// Quien limpia no puede ir: esas visitas no se hacen ni se cobran, y es el hogar quien elige qué hacer con
// cada una (otro día, otra persona o dejarla). Nunca se busca ni se envía a nadie sin que lo pida, y no se
// comparte nada de la casa: quien venga recibe la dirección como en cualquier visita confirmada.
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
function absenceRange(c, max = 120) {
  const today = localParts(c.now).date, from = c.body.from, until = c.body.until || c.body.from;
  if (!DATE_RE.test(from || '') || !DATE_RE.test(until) || Number.isNaN(Date.parse(from)) || Number.isNaN(Date.parse(until))) fail(400, 'Elige el primer y el último día');
  if (from < today) fail(400, 'El primer día no puede haber pasado');
  if (until < from) fail(400, 'El último día tiene que ser igual o posterior al primero');
  if (until > addDays(from, max - 1)) fail(400, `Como mucho ${max} días seguidos`);
  const dates = []; for (let d = from; d <= until; d = addDays(d, 1)) dates.push(d);
  return { from, until, dates };
}
const absenceView = (a, visits) => ({ id: a.id, from: a.from, until: a.until, status: a.status, visits: visits ?? a.visitIds.length });
const absencesOf = (db, profileId, today) => (db.absences || []).filter((a) => a.profileId === profileId && a.status === 'activa' && a.until >= today).sort((a, b) => a.from.localeCompare(b.from));
route('GET', '/api/pro/absences', (c) => { const p = needPro(c); return { list: absencesOf(c.db, p.id, localParts(c.now).date).map((a) => ({ ...absenceView(a), note: a.note })) }; });
route('POST', '/api/pro/absences', (c) => {
  const p = needPro(c);
  const { from, until, dates } = absenceRange(c);
  if ((c.db.absences || []).some((a) => a.profileId === p.id && a.status === 'activa' && a.from <= until && from <= a.until)) fail(409, 'Ya tienes apuntada una ausencia en esas fechas');
  const vis = c.db.visits.filter((v) => v.profileId === p.id && v.status === 'confirmada' && !v.historical && dates.includes(v.date) && localToMs(v.date, v.start) > c.now).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const outside = (c.db.proHomes || []).filter((h) => h.profileId === p.id && h.kind === 'casa' && h.status !== 'archivada').flatMap((h) => occurrences(h, from, until).map((o) => ({ homeId: h.id, name: h.name, date: o.date, start: o.start, dur: o.dur })));
  const preview = { from, until, visits: vis.map((v) => ({ id: v.id, date: v.date, start: v.start, dur: v.dur, clientName: firstName(c.db, v.clientId) })), outside };
  if (c.body.preview) return { preview };
  // Si ha entrado una visita mientras lo miraba, tiene que verla antes de confirmar.
  if (c.body.expected != null && Number(c.body.expected) !== vis.length) fail(409, 'Tus visitas de esos días han cambiado. Revísalas antes de confirmar.', { preview });
  const a = { id: uid('abs'), profileId: p.id, from, until, note: String(c.body.note || '').trim().slice(0, 120), status: 'activa', at: c.now, visitIds: vis.map((v) => v.id), prev: (p.exceptions || []).filter((e) => dates.includes(e.date)), skips: outside.map((o) => ({ homeId: o.homeId, date: o.date })) };
  (c.db.absences ||= []).push(a);
  p.exceptions = [...(p.exceptions || []).filter((e) => !dates.includes(e.date)), ...dates.map((date) => ({ date, windows: [], note: 'Ausencia', absenceId: a.id }))].sort((x, y) => x.date.localeCompare(y.date));
  for (const o of a.skips) { const h = c.db.proHomes.find((x) => x.id === o.homeId); h.skips = [...new Set([...(h.skips || []), o.date])]; }
  const byClient = new Map();
  for (const v of vis) {
    const r = c.db.requests.find((x) => x.id === v.requestId);
    cancelOne(c, r, v, cancelPreview(c, r, 'pro', [v])[0], 'pro', { reason: 'ausencia', absenceId: a.id });
    (byClient.get(v.clientId) || byClient.set(v.clientId, []).get(v.clientId)).push({ v, r });
  }
  const span = from === until ? `el ${fmtDateLong(from).toLowerCase()}` : `del ${fmtDateLong(from).toLowerCase()} al ${fmtDateLong(until).toLowerCase()}`;
  for (const [clientId, list] of byClient) {
    const n = list.length;
    notify(c.db, c.now, clientId, `${p.firstName} no puede venir ${span}. ${n === 1 ? 'Una visita no se hace' : `${n} visitas no se hacen`} y no la${n === 1 ? '' : 's'} pagas. ¿Qué prefieres hacer?`, '/reservas', { kind: 'action', group: a.id });
    sysMessage(c.db, c.now, list[0].r.conversationId, `${p.firstName} no puede venir ${span}. ${n === 1 ? 'Una visita no se hace' : `${n} visitas no se hacen`} y no se cobra${n === 1 ? '' : 'n'}.`);
  }
  return { absence: absenceView(a), notified: byClient.size };
});
// Volver antes: se abre la agenda desde ese día. Las visitas que ya no se hacían no vuelven solas.
route('POST', '/api/pro/absences/:id/end', (c) => {
  const p = needPro(c);
  const a = (c.db.absences || []).find((x) => x.id === c.params.id && x.profileId === p.id && x.status === 'activa') || fail(404, 'No encontramos esa ausencia');
  const today = localParts(c.now).date;
  p.exceptions = [...(p.exceptions || []).filter((e) => !(e.absenceId === a.id && e.date >= today)), ...a.prev.filter((e) => e.date >= today)].sort((x, y) => x.date.localeCompare(y.date));
  for (const o of a.skips.filter((x) => x.date >= today)) { const h = c.db.proHomes.find((x) => x.id === o.homeId); if (h) h.skips = (h.skips || []).filter((d) => d !== o.date); }
  if (a.from >= today) a.status = 'anulada'; else a.until = addDays(today, -1);
  a.endedAt = c.now;
  return { ok: true };
});

// Visitas que quien limpia no puede hacer y sobre las que el hogar todavía no ha decidido. Se dan por
// resueltas cuando lo dice, o cuando ya ha pedido otra (ese día para esa casa, o con la misma persona).
function uncoveredOf(c, clientId, profileId = null) {
  const LIVE = ['enviada', 'contrapropuesta', 'pendiente_pago', 'pago_fallido', 'aceptada'];
  const missed = c.db.visits.filter((v) => v.clientId === clientId && v.status === 'cancelada' && v.cancel?.by === 'pro' && !v.cancel.cover && localToMs(v.date, v.start) > c.now).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  const fresh = (v) => c.db.requests.filter((r) => r.clientId === clientId && r.id !== v.requestId && r.createdAt >= v.cancel.at && LIVE.includes(r.status) && r.homeId === v.homeId);
  const used = new Set();
  const sameDay = (v) => fresh(v).some((r) => versionOf(r).slots.some((s) => s.date === v.date) && used.add(r.id));
  // «Otro día con Sara»: cada visita suelta nueva con ella resuelve una sola de las que no se hicieron.
  const otherDay = (v) => { const r = fresh(v).find((x) => x.profileId === v.profileId && x.kind === 'single' && !used.has(x.id)); return !!r && !!used.add(r.id); };
  return missed.filter((v) => !sameDay(v)).filter((v) => !otherDay(v)).filter((v) => !profileId || v.profileId === profileId)
    .map((v) => { const r = c.db.requests.find((x) => x.id === v.requestId); const h = c.db.homes.find((x) => x.id === v.homeId); return { id: v.id, date: v.date, start: v.start, dur: v.dur, tasks: r?.tasks || ['habitual'], zoneId: h?.zoneId || r?.zoneId || null, homeId: v.homeId, homeName: h?.alias || null, profileId: v.profileId, firstName: profileOf(c.db, v.profileId).firstName, absence: !!v.cancel.absenceId }; });
}
route('GET', '/api/client/uncovered', (c) => ({ visits: uncoveredOf(c, needUser(c).id) }));
route('POST', '/api/visits/:id/cover', (c) => {
  const v = visitFor(c);
  if (v.clientId !== c.user.id) fail(403, 'Lo decide el hogar');
  if (v.status !== 'cancelada' || v.cancel?.by !== 'pro') fail(409, 'Esta visita no necesita ninguna decisión');
  if (c.body.choice !== 'sin') fail(400, 'Opción no válida');
  v.cancel.cover = { choice: 'sin', at: c.now };
  return { ok: true };
});

// El hogar no va a estar: se pausan de una vez las visitas habituales de esos días, con todas las personas
// y en la vivienda que elija. Lo que ya tendría coste no se toca: se enseña y lo decide.
route('POST', '/api/client/away', (c) => {
  const u = needUser(c);
  const { from, until, dates } = absenceRange(c);
  const homeId = c.body.homeId || null;
  if (homeId && !c.db.homes.some((h) => h.id === homeId && h.userId === u.id)) fail(404, 'Vivienda no encontrada');
  const reqs = c.db.requests.filter((r) => r.clientId === u.id && r.status === 'aceptada' && (!homeId || r.homeId === homeId));
  const info = (r) => ({ requestId: r.id, firstName: profileOf(c.db, r.profileId).firstName, homeName: c.db.homes.find((h) => h.id === r.homeId)?.alias || null });
  const plans = reqs.filter((r) => r.kind === 'series').map((r) => ({ r, plan: pausePlan(c, r, 'client', from, until) }));
  const single = reqs.filter((r) => r.kind !== 'series').flatMap((r) => c.db.visits.filter((v) => v.requestId === r.id && v.status === 'confirmada' && dates.includes(v.date) && localToMs(v.date, v.start) > c.now).map((v) => ({ ...info(r), visitId: v.id, date: v.date, start: v.start, dur: v.dur, reason: 'Es una visita suelta: cámbiala de día o cancélala.' })));
  const preview = { from, until, pause: plans.flatMap(({ r, plan }) => plan.pause.map((x) => ({ ...info(r), ...x }))), keep: [...plans.flatMap(({ r, plan }) => plan.keep.map((x) => ({ ...info(r), ...x }))), ...single] };
  if (c.body.preview) return { preview };
  if (!preview.pause.length) fail(400, 'No hay visitas habituales que pausar en esos días');
  if (c.body.expected != null && Number(c.body.expected) !== preview.pause.length) fail(409, 'Tus visitas de esos días han cambiado. Revísalas antes de confirmar.', { preview });
  for (const { r, plan } of plans) if (plan.pause.length) applyPause(c, r, 'client', plan, { from, until, reason: String(c.body.reason || '').trim().slice(0, 200) || null });
  return { paused: preview.pause.length, people: new Set(preview.pause.map((x) => x.firstName)).size, keep: preview.keep };
});

// ── Lista de reservas del cliente
route('GET', '/api/bookings', (c) => {
  const u = needUser(c);
  const list = c.db.requests.filter((r) => r.clientId === u.id).sort((a, b) => b.createdAt - a.createdAt).map((r) => {
    const s = requestSummary(c.db, u, r);
    const upcoming = s.visits.filter((v) => ACTIVE_VISIT.has(v.status));
    const next = upcoming[0] || null;
    const payIssue = s.visits.some((v) => v.payment && ['requiere_accion', 'fallido'].includes(v.payment.status));
    const toClose = s.visits.some((v) => v.status === 'pendiente_cierre');
    let tab = 'historial';
    if (['enviada', 'contrapropuesta', 'pendiente_pago', 'pago_fallido'].includes(r.status) || payIssue || toClose) tab = 'pendientes';
    const pausedAhead = s.visits.filter((v) => v.status === 'pausada' && localToMs(v.date, v.start) > c.now).length;
    if (tab === 'historial' && r.status === 'aceptada' && (next || pausedAhead)) tab = 'proximas';
    return { ...s, next, tab, payIssue, toClose, pausedAhead, receipts: s.visits.filter((v) => v.payment?.receiptId).map((v) => v.payment.receiptId) };
  });
  return { bookings: list };
});
route('GET', '/api/home-summary', (c) => {
  if (!c.user) return { next: null, last: null };
  const u = c.user;
  const vis = c.db.visits.filter((v) => v.clientId === u.id && !v.historical);
  const upcoming = vis.filter((v) => ACTIVE_VISIT.has(v.status)).sort((a, b) => localToMs(a.date, a.start) - localToMs(b.date, b.start));
  const done = vis.filter((v) => v.status === 'completada').sort((a, b) => localToMs(b.date, b.start) - localToMs(a.date, a.start));
  const view = (v) => v && { ...visitLite(c.db, v), profile: publicProfile(c.db, profileOf(c.db, v.profileId)), requestId: v.requestId, tasks: c.db.requests.find((r) => r.id === v.requestId)?.tasks, conversationId: c.db.requests.find((r) => r.id === v.requestId)?.conversationId };
  return { next: view(upcoming[0]), last: view(done[0]) };
});

// ── Visitas
const visitFor = (c) => {
  const u = needUser(c);
  const v = c.db.visits.find((x) => x.id === c.params.id) || fail(404, 'Visita no encontrada');
  if (v.clientId !== u.id && v.proUserId !== u.id && !u.roles.includes('support')) fail(403, 'No tienes acceso a esta visita');
  return v;
};
function canExtend(db, v, minutes) {
  const p = profileOf(db, v.profileId);
  const r = db.requests.find((x) => x.id === v.requestId);
  const end = v.start + v.dur + minutes;
  const next = busyFor(db, v.profileId, v.date, { excludeVisitIds: [v.id], excludeHomeIds: ownHomes(db, v.clientId, v.profileId) }).find((b) => b.start >= v.start + v.dur);
  if (!next) return { ok: true };
  const gap = next.kind === 'bloqueo' ? { minutes: 0 } : gapNeeded(p, r?.zoneId, next.zoneId);
  if (end + gap.minutes <= next.start) return { ok: true };
  return { ok: false, reason: next.kind === 'bloqueo' ? `No cabe: a las ${fmtTime(next.start)} tiene un hueco bloqueado` : `No cabe: tiene otra visita a las ${fmtTime(next.start)} y necesita unos ${gap.minutes} min para llegar` };
}
// Otras visitas de la misma semana y la misma casa: se pueden juntar en una.
route('GET', '/api/visits/:id/near', (c) => {
  const v = visitFor(c), mon = mondayOf(v.date);
  if (v.status !== 'confirmada') return { visits: [] };
  return { visits: c.db.visits.filter((x) => x.id !== v.id && x.clientId === v.clientId && x.profileId === v.profileId && x.homeId === v.homeId && !x.historical && x.status === 'confirmada' && x.date >= mon && x.date <= addDays(mon, 6) && localToMs(x.date, x.start) > c.now && x.dur + v.dur <= 8 * 60).slice(0, 2).map((x) => ({ id: x.id, date: x.date, start: x.start, dur: x.dur })) };
});
route('GET', '/api/visits/:id', (c) => {
  const v = visitFor(c);
  const u = c.user;
  const r = c.db.requests.find((x) => x.id === v.requestId);
  const p = profileOf(c.db, v.profileId);
  const role = v.clientId === u.id ? 'client' : v.proUserId === u.id ? 'pro' : 'support';
  const pay = v.paymentId ? c.db.payments.find((x) => x.id === v.paymentId) : null;
  const ext = canExtend(c.db, v, 30);
  const extQ = priceFor(c.db, c.now, { r, profile: p, tasks: r.tasks, dur: v.dur + 30, overrides: { rateCents: v.breakdown.rateCents, supplementCents: v.breakdown.supplement } });
  return {
    visit: { ...v, historical: undefined, breakdown: role === 'client' ? clientView(v.breakdown) : v.breakdown }, role, request: requestSummary(c.db, u, r), profile: publicProfile(c.db, p), clientName: firstName(c.db, v.clientId),
    home: v.homeId ? homeView(c.db, u, v.homeId, c.now) : null, payment: pay ? payView(pay) : null,
    direct: !!v.direct, place: placeOf(c.db, v.clientId, v.profileId), cashOpen: cashOpen(c.db, v), cashSuggestedCents: v.breakdown.proReceives,
    proNote: role === 'pro' ? (c.db.proNotes || []).find((n) => n.proUserId === u.id && n.clientId === v.clientId)?.text || '' : undefined,
    extendCheck: { ...ext, minutes: 30, priceDelta: requote(reqParams(c.db, r, c.now), v.breakdown, { durMin: v.dur + 30 }).total - v.breakdown.total },
    change: c.db.changes.find((ch) => ch.visitIds.includes(v.id) && ch.status === 'pendiente') || null,
    incidents: c.db.incidents.filter((i) => i.visitId === v.id && (i.reporterId === u.id || role === 'support')).map((i) => ({ id: i.id, ref: i.ref, status: i.status, reason: i.reason })),
    startMs: localToMs(v.date, v.start), endMs: localToMs(v.date, v.start + v.dur),
    plan: planForVisit(c.db, v), planItems: planItemsFor(kindsOf(c.db, [v.homeId]), planIds(planForVisit(c.db, v))), relationId: relId(v.clientId, v.profileId), leftOpen: leftOpen(v, c.now), noShow: !!noShowOf(c.db, v),
    left: ['pendiente_cierre', 'completada'].includes(v.status) ? pendingTasks(c.db, v) : [], canCarry: role === 'client' && !v.carriedTo && !!nextVisitAfter(c.db, v),
    // Durante la visita, quien trabaja ve qué viene después (solo lo suyo).
    after: role === 'pro' && ['confirmada', 'en_curso'].includes(v.status) ? (() => { const x = dayPlan(c.db, p, v.date, c.now).items.find((i) => i.start >= v.start + v.dur && i.kind !== 'bloqueo' && i.kind !== 'personal'); return x ? { name: x.place || x.name, start: x.start, zone: x.zone || null, travelMin: x.before?.travelMin ?? null } : null; })() : undefined,
  };
});
// Terminada para el hogar: se para el tiempo extra sin responder y empieza el plazo para confirmar y pagar.
function finishVisit(c, v) {
  v.status = 'pendiente_cierre'; v.finishedAt = c.now;
  for (const e of v.extensions) if (e.status === 'pendiente') e.status = 'caducada';
  const hold = sched(c.db, c.db.requests.find((x) => x.id === v.requestId), c.now).holdHours * 3600000;
  for (const po of c.db.payouts.filter((x) => x.visitId === v.id && !x.availableAt)) po.availableAt = c.now + hold;
}
// Alguien olvidó pulsar «Empezar» o «He terminado»: ya ha pasado la hora y sigue abierta. Nadie la cierra por nadie.
const leftOpen = (v, now) => !v.historical && ['confirmada', 'en_curso'].includes(v.status) && localToMs(v.date, v.start + v.dur) <= now;
const noShowOf = (db, v) => db.incidents.find((i) => i.visitId === v.id && i.reason === 'profesional_ausente' && i.status !== 'resuelta') || null;
function closeNoShow(c, i, summary) {
  i.status = 'resuelta'; i.resolution = { outcome: 'entre_las_partes', amountCents: null, reason: summary, by: c.user.id, at: c.now, faultPro: false, summary };
  i.history.push({ status: 'resuelta', at: c.now, by: c.user.id, note: summary });
}
route('POST', '/api/visits/:id/event', (c) => {
  const v = visitFor(c);
  const role = v.clientId === c.user.id ? 'client' : 'pro';
  const type = c.body.type;
  const proTypes = ['de_camino', 'he_llegado', 'empezar', 'terminar', 'no_consigo_entrar', 'retraso', 'cliente_ausente', 'no_fui'];
  const clientTypes = ['retraso', 'no_consigo_entrar', 'aviso', 'no_ha_venido', 'ha_venido'];
  if (!(role === 'pro' ? proTypes : clientTypes).includes(type)) fail(400, 'Acción no disponible');
  const startMs = localToMs(v.date, v.start), endMs = localToMs(v.date, v.start + v.dur);
  // Sin conexión, el paso se guarda en el teléfono y llega después, con la hora a la que se pulsó.
  const sent = Number(c.body.at), at = sent > 0 && sent <= c.now && c.now - sent < 24 * 3600000 ? sent : c.now;
  if (at !== c.now && v.events.some((e) => e.type === type && e.at === at)) return { ok: true, already: true, status: v.status };
  if (['de_camino', 'he_llegado', 'empezar'].includes(type)) {
    if (noShowOf(c.db, v)) fail(409, `${firstName(c.db, v.clientId)} ha avisado de que no habías llegado. Escríbele para que lo corrija.`);
    if (v.status !== 'confirmada' && !(type !== 'empezar' && v.status === 'en_curso')) fail(409, 'La visita no está confirmada');
    if (at < startMs - 3 * 3600000) fail(409, 'Podrás usar esta acción el mismo día de la visita');
  }
  if (type === 'empezar') { v.status = 'en_curso'; v.startedAt = at; }
  const gone = noShowOf(c.db, v);
  if (type === 'no_ha_venido') {
    if (v.status !== 'confirmada' && !(v.needsYes && v.status === 'pendiente_cierre')) fail(409, 'Esta visita ya ha empezado o ya está cerrada');
    if (c.now < startMs + 30 * 60000) fail(409, 'Espera media hora desde la hora de inicio y escríbele antes por el chat');
    v.status = 'incidencia';
    c.db.incidents.push(newIncident(c.db, c.now, { reporterId: c.user.id, visitId: v.id, requestId: v.requestId, proUserId: v.proUserId, reason: 'profesional_ausente', description: String(c.body.note || 'No ha venido a la visita').slice(0, 2000), status: 'en_revision' }));
  }
  if (type === 'ha_venido') { // el hogar corrige lo que dijo, o confirma una visita que nadie cerró
    if (gone) { closeNoShow(c, gone, 'Sí vino: lo ha corregido el hogar'); v.status = 'confirmada'; } else if (v.needsYes && v.status === 'pendiente_cierre') { v.needsYes = false; } else if (!leftOpen(v, c.now)) fail(409, 'Podrás confirmarla cuando termine');
    v.needsYes = false;
    if (leftOpen(v, c.now)) finishVisit(c, v);
  }
  if (type === 'no_fui') {
    if (!gone && !(v.status === 'confirmada' && c.now >= startMs)) fail(409, 'Si todavía no ha llegado la hora, cancela la visita');
    if (gone) closeNoShow(c, gone, 'No pudo ir: lo ha confirmado quien iba a hacer la visita');
    const r = c.db.requests.find((x) => x.id === v.requestId);
    v.status = 'confirmada';
    cancelOne(c, r, v, { ...cancelPreview(c, r, 'pro', [v])[0], chargeCents: 0 }, 'pro', { reason: 'no pudo ir' });
    const from = mondayOf(localParts(c.now).date);
    notify(c.db, c.now, v.clientId, `${profileOf(c.db, v.profileId).firstName} no pudo ir. No pagas esa visita. ¿Buscáis otro día?`, `/mensajes/${r.conversationId}?semana=${from}`, { kind: 'action', group: v.requestId });
    sysMessage(c.db, c.now, r.conversationId, `La visita del ${fmtDayNum(v.date).toLowerCase()} no se hizo. No se ${v.direct ? 'paga' : 'cobra'}.`);
    return { ok: true, status: v.status };
  }
  if (type === 'cliente_ausente' && v.direct) {
    // Entre dos personas conectadas no hay mediación: queda sin hacer y lo hablan.
    if (v.status !== 'confirmada') fail(409, 'Solo se puede comunicar con una visita confirmada que no ha empezado');
    if (c.now < startMs + 30 * 60000) fail(409, 'Espera media hora desde la hora de inicio y escríbele antes por el chat');
    const r = c.db.requests.find((x) => x.id === v.requestId);
    cancelOne(c, r, v, { ...cancelPreview(c, r, 'pro', [v])[0], chargeCents: 0 }, 'pro', { reason: 'no había nadie' });
    notify(c.db, c.now, v.clientId, `${profileOf(c.db, v.profileId).firstName} fue y no había nadie. Habladlo por el chat.`, `/mensajes/${r.conversationId}`, { kind: 'action', group: v.requestId });
    sysMessage(c.db, c.now, r.conversationId, `La visita del ${fmtDayNum(v.date).toLowerCase()} no se hizo: no había nadie`);
    return { ok: true, status: v.status };
  }
  if (type === 'cliente_ausente') {
    // Ausencia del cliente: no se cobra nada automáticamente; soporte revisa las pruebas.
    if (v.status !== 'confirmada') fail(409, 'Solo se puede comunicar con una visita confirmada que no ha empezado');
    if (c.now < startMs + 30 * 60000) fail(409, 'Espera al menos 30 minutos desde la hora de inicio y escribe al cliente por el chat antes de comunicar la ausencia');
    v.status = 'incidencia';
    const inc = newIncident(c.db, c.now, { reporterId: c.user.id, visitId: v.id, requestId: v.requestId, proUserId: v.proUserId, reason: 'cliente_ausente', description: String(c.body.note || 'He llegado y no había nadie en el domicilio').slice(0, 2000), status: 'en_revision' });
    c.db.incidents.push(inc);
  }
  if (type === 'terminar') {
    if (v.status !== 'en_curso' && !(v.status === 'confirmada' && at >= endMs)) fail(409, 'Primero empieza la visita');
    if (v.status === 'confirmada') v.needsYes = true; // nadie marcó que empezara: solo se cobra si el hogar lo confirma
    finishVisit(c, v); v.tasksDone = c.body.tasksDone || []; v.tasksPending = c.body.tasksPending || [];
    // Si termina antes de lo reservado, se paga el tiempo real (en tramos de 30 min y respetando su mínimo).
    const worked = Number(c.body.workedMin);
    if (worked && worked < v.dur) {
      const p = profileOf(c.db, v.profileId);
      const real = Math.max(Math.ceil(worked / 30) * 30, p.minDurationMin || 60);
      if (real < v.dur) {
        v.bookedDur = v.bookedDur || v.dur; v.dur = real;
        v.breakdown = requote(reqParams(c.db, c.db.requests.find((x) => x.id === v.requestId), c.now), v.breakdown, { durMin: real });
        v.events.push({ type: 'tiempo_real', at: c.now, by: 'pro', note: `${durLabel(real)} en lugar de ${durLabel(v.bookedDur)}` });
      }
    }
    notify(c.db, c.now, v.clientId, v.needsYes ? `${profileOf(c.db, v.profileId).firstName} dice que hizo la visita del ${fmtDayNum(v.date).toLowerCase()}. ${v.direct ? '¿Es así?' : 'No se cobra hasta que lo confirmes.'}` : v.direct ? `${profileOf(c.db, v.profileId).firstName} ha terminado: ${durLabel(v.dur)} · ${fmtMoney(v.breakdown.total)}. ¿Todo bien?` : `¿Todo bien con la visita? Confirma y paga ${fmtMoney(v.breakdown.total)}`, `/visitas/${v.id}/cierre`, { kind: 'action', group: v.requestId });
  }
  const labels = { no_ha_venido: 'dice que no has ido a la visita. Si no es así, escríbele', ha_venido: 'confirma que la visita se hizo', cliente_ausente: 'dice que no había nadie en casa. Soporte revisará lo ocurrido', de_camino: 'va de camino', he_llegado: 'ha llegado', empezar: 'ha empezado la visita', terminar: 'ha terminado la visita', no_consigo_entrar: 'no consigue entrar', retraso: 'avisa de un retraso', aviso: 'ha dejado un aviso' };
  v.events.push({ type, at, by: role, note: String(c.body.note || '').slice(0, 300) });
  const other = role === 'pro' ? v.clientId : v.proUserId;
  const who = role === 'pro' ? profileOf(c.db, v.profileId).firstName : firstName(c.db, v.clientId);
  if (type !== 'terminar') notify(c.db, c.now, other, `${who} ${labels[type]}${c.body.note ? `: «${String(c.body.note).slice(0, 80)}»` : ''}`, `/visitas/${v.id}`, { kind: ['no_consigo_entrar', 'no_ha_venido'].includes(type) ? 'action' : 'info', group: v.requestId });
  return { ok: true, status: v.status, ...(v.needsYes && type === 'terminar' ? { waits: firstName(c.db, v.clientId), direct: !!v.direct } : {}) };
});
const EXT_MIN = [15, 30, 45, 60, 90, 120];
function extensionQuote(c, v, minutes) {
  const nb = requote(reqParams(c.db, c.db.requests.find((x) => x.id === v.requestId), c.now), v.breakdown, { durMin: v.dur + minutes });
  return { minutes, priceDelta: nb.total - v.breakdown.total, serviceDelta: nb.service - v.breakdown.service, feeDelta: nb.fee - v.breakdown.fee, proDelta: nb.proReceives - v.breakdown.proReceives, newEnd: v.start + v.dur + minutes, newTotal: nb.total, previousTotal: v.breakdown.total };
}
const noRoom = (c, v, role, fit) => (role === 'pro' ? fit.reason : `${profileOf(c.db, v.profileId).firstName} no puede quedarse más tiempo hoy`);
// Cuánto más puede durar la visita: cada opción dice si cabe antes de la siguiente casa (con el trayecto) y cuánto cuesta.
route('GET', '/api/visits/:id/extension', (c) => {
  const v = visitFor(c), role = v.clientId === c.user.id ? 'client' : 'pro';
  return { end: v.start + v.dur, status: v.status, role, options: EXT_MIN.slice(0, 5).map((m) => { const fit = canExtend(c.db, v, m), q = extensionQuote(c, v, m); return { minutes: m, ok: fit.ok, reason: fit.ok ? null : noRoom(c, v, role, fit), newEnd: q.newEnd, cents: role === 'pro' ? q.proDelta : q.priceDelta }; }) };
});
route('POST', '/api/visits/:id/extension', (c) => {
  const v = visitFor(c);
  const role = v.proUserId === c.user.id ? 'pro' : v.clientId === c.user.id ? 'client' : fail(403, 'Solo lo pueden pedir las dos partes');
  if (v.status !== 'en_curso') fail(409, 'Solo se puede ampliar una visita en curso');
  if (v.extensions.some((e) => e.status === 'pendiente')) fail(409, 'Ya hay una ampliación pendiente');
  const minutes = c.body.minutes == null ? 30 : Number(c.body.minutes);
  if (!EXT_MIN.includes(minutes)) fail(400, 'Elige cuánto tiempo más');
  const fit = canExtend(c.db, v, minutes);
  if (!fit.ok) fail(409, noRoom(c, v, role, fit));
  const q = extensionQuote(c, v, minutes);
  const e = { id: uid('ext'), ...q, by: role, reason: String(c.body.reason || '').slice(0, 200), status: 'pendiente', at: c.now, expiresAt: c.now + CONFIG.booking.extensionExpiryMin * 60000 };
  v.extensions.push(e);
  v.events.push({ type: 'ampliacion_propuesta', at: c.now, by: role, note: `+${minutes} min · ${fmtMoney(q.priceDelta)}` });
  const name = profileOf(c.db, v.profileId).firstName;
  if (role === 'pro') notify(c.db, c.now, v.clientId, `${name} propone añadir ${minutes} min · ${fmtMoney(q.priceDelta)}`, `/visitas/${v.id}`, { kind: 'action', group: v.requestId });
  else notify(c.db, c.now, v.proUserId, `${firstName(c.db, v.clientId)} te pide ${minutes} min más · ${fmtMoney(q.proDelta)}`, `/visitas/${v.id}`, { kind: 'action', group: v.requestId });
  cardMessage(c.db, c.now, v.clientId, v.profileId, c.user.id, 'extension', `${minutes} min más, hasta las ${fmtTime(q.newEnd)}`, { visitId: v.id, extId: e.id });
  return { extension: e };
});
route('POST', '/api/visits/:id/extension/respond', (c) => {
  const v = visitFor(c);
  const e = v.extensions.find((x) => x.status === 'pendiente') || fail(409, 'La propuesta ya no está pendiente: se mantiene la hora de fin acordada');
  const by = e.by || 'pro';
  const role = v.proUserId === c.user.id ? 'pro' : 'client';
  if (role === by) fail(403, by === 'pro' ? 'Solo el cliente puede aceptar el cambio de precio' : 'Tiene que responder quien está haciendo la visita');
  const other = role === 'client' ? v.proUserId : v.clientId;
  const me = role === 'client' ? firstName(c.db, v.clientId) : profileOf(c.db, v.profileId).firstName;
  if (c.body.accept) {
    const fit = canExtend(c.db, v, e.minutes);
    if (!fit.ok) { e.status = 'no_cabe'; fail(409, noRoom(c, v, role, fit)); }
    if (c.body.expectedTotal && Number(c.body.expectedTotal) !== e.newTotal) fail(409, 'El importe ha cambiado. Revísalo de nuevo.');
    e.status = 'aceptada'; e.respondedAt = c.now;
    const pay = v.paymentId && c.db.payments.find((p) => p.id === v.paymentId);
    // Antes de cambiar nada, se amplía la retención; si el banco no lo permite, no se amplía.
    if (pay && pay.status === 'autorizado') {
      const inc = prov(c.db).increment(c.now, pay.providerRef, e.newTotal);
      if (!inc.ok) { e.status = 'pago_no_ampliado'; fail(402, 'Tu banco no ha permitido ampliar la retención. Se mantiene la hora de fin acordada.'); }
      pay.amountCents = e.newTotal; pay.authorizedCents = e.newTotal; pay.events.push({ type: 'autorizacion_ampliada', at: c.now, amount: e.newTotal });
    }
    v.dur += e.minutes;
    v.breakdown = requote(reqParams(c.db, c.db.requests.find((x) => x.id === v.requestId), c.now), v.breakdown, { durMin: v.dur });
    v.events.push({ type: 'ampliacion_aceptada', at: c.now, by: role, note: `Nuevo total ${fmtMoney(v.breakdown.total)}` });
  } else {
    e.status = 'rechazada'; e.respondedAt = c.now;
    v.events.push({ type: 'ampliacion_rechazada', at: c.now, by: role });
  }
  notify(c.db, c.now, other, c.body.accept ? `${me} acepta ${e.minutes} min más · nuevo total ${fmtMoney(role === 'client' ? v.breakdown.total : v.breakdown.total)}` : role === 'client' ? `${me} prefiere mantener la hora de fin` : `${me} no puede quedarse más tiempo`, `/visitas/${v.id}`, { group: v.requestId });
  sysMessage(c.db, c.now, convOf(c.db, v.clientId, v.profileId)?.id, c.body.accept ? `Aceptado: la visita termina a las ${fmtTime(v.start + v.dur)}` : `Se mantiene la hora: termina a las ${fmtTime(v.start + v.dur)}`);
  return { visit: v };
});
route('POST', '/api/visits/:id/confirm', (c) => {
  const v = visitFor(c);
  if (v.clientId !== c.user.id) fail(403, 'Solo el cliente confirma la visita');
  const key = c.body.idempotencyKey && `${c.user.id}:confirm:${c.body.idempotencyKey}`;
  if (v.status === 'completada') { const pay = c.db.payments.find((p) => p.id === v.paymentId); return { ok: true, already: true, payment: pay && payView(pay) }; }
  if (v.status !== 'pendiente_cierre') fail(409, 'La visita todavía no ha terminado');
  if (c.body.expectedTotal && Number(c.body.expectedTotal) !== v.breakdown.total) fail(409, `El importe ha cambiado a ${fmtMoney(v.breakdown.total)}. Revísalo antes de confirmar.`);
  if (openIncidentOn(c.db, v.id)) fail(409, 'Hay una incidencia abierta: el cobro espera a que soporte la resuelva');
  const rq = c.db.requests.find((x) => x.id === v.requestId);
  if (rq.direct) {
    closeDirectVisit(c.db, c.now, v, rq, 'client'); v.needsYes = false;
    if (key) c.db.idempotency[key] = v.id;
    notify(c.db, c.now, v.proUserId, `${firstName(c.db, v.clientId)} ha confirmado la visita del ${fmtDayNum(v.date).toLowerCase()}`, `/visitas/${v.id}`, { group: v.requestId });
    return { ok: true, direct: true, due: v.billing === 'directo' && v.cash?.status !== 'declarado', cents: v.breakdown.total };
  }
  if (v.cash?.status === 'declarado') fail(409, 'Has dicho que pagaste en efectivo. Deshazlo si prefieres pagar con tarjeta.');
  if (grouped(rq)) {
    closeGroupedVisit(c.db, c.now, v, rq, 'client');
    if (key) c.db.idempotency[key] = v.id;
    return { ok: true, grouped: true, periodEnd: v.periodEnd, message: `Visita confirmada. Se cobrará junto con las demás el ${fmtDayNum(v.periodEnd).toLowerCase()}.` };
  }
  const pay = settleVisit(c.db, c.now, v, 'client');
  v.status = 'completada'; v.completedAt = c.now;
  v.events.push({ type: 'completada', at: c.now, by: 'client' });
  if (key) c.db.idempotency[key] = v.id;
  notify(c.db, c.now, v.proUserId, `${firstName(c.db, v.clientId)} ha confirmado la visita · ${fmtMoney(v.breakdown.proReceives)} pendiente del periodo de seguridad`, `/profesional/saldo`, { group: v.requestId });
  return { ok: true, payment: payView(pay) };
});
// «Pagado»: lo dice quien paga y lo confirma quien cobra. Aquí no se mueve dinero, solo se anota.
// Bizum y transferencia solo se anotan entre personas conectadas; con tarjeta de por medio, solo el efectivo.
function saysPaid(db, now, v, cents, how, extra = {}) {
  v.cash = { status: 'declarado', cents, how, at: now, ...extra };
  v.events.push({ type: 'efectivo_dicho', at: now, by: 'client', note: `${fmtMoney(cents)} ${howText(how)}` });
}
const moneyOk = (cents, max = 100000) => (Number.isInteger(cents) && cents >= 100 && cents <= max ? cents : fail(400, `Escribe un importe entre 1 € y ${fmtMoney(max).replace(',00', '')}`, { field: 'cents' }));
route('POST', '/api/visits/:id/cash', (c) => {
  const v = visitFor(c), db = c.db, now = c.now;
  const role = v.clientId === c.user.id ? 'client' : v.proUserId === c.user.id ? 'pro' : fail(403, 'Solo lo anotan las dos partes');
  const act = c.body.action;
  const who = role === 'client' ? firstName(db, v.clientId) : profileOf(db, v.profileId).firstName;
  const day = fmtDayNum(v.date).toLowerCase(), link = `/visitas/${v.id}`;
  if (!cashOpen(db, v)) fail(409, v.cash?.status === 'confirmado' ? (v.direct ? 'Ya está anotado como pagado' : 'Ya está anotado en efectivo') : v.direct ? 'Esta visita todavía no se puede anotar como pagada' : 'Esta visita no se puede anotar en efectivo ahora');
  const open = v.cash?.status === 'declarado', how = v.direct && HOW[c.body.how] ? c.body.how : 'efectivo';
  if (act === 'pagado') {
    const cents = moneyOk(Number(c.body.cents));
    if (role === 'client') {
      if (open) fail(409, 'Ya lo has anotado. Falta que lo confirme.');
      saysPaid(db, now, v, cents, how);
      notify(db, now, v.proUserId, `${who} dice que te pagó ${fmtMoney(cents)} ${howText(how)} el ${day}. ¿Es correcto?`, link, { kind: 'action', group: v.requestId });
    } else {
      confirmCash(db, now, v, cents, 'pro', how);
      notify(db, now, v.clientId, `${who} ha anotado ${fmtMoney(cents)} ${howText(how)} del ${day}.${v.direct ? '' : ' No se cobra tu tarjeta.'}`, link, { group: v.requestId });
    }
  } else if (act === 'recibido') {
    if (role !== 'pro') fail(403, 'Lo confirma quien recibe el dinero');
    if (!open) fail(409, v.direct ? 'No hay ningún pago por confirmar' : 'No hay ningún pago en efectivo por confirmar');
    if (c.body.cents != null && Number(c.body.cents) !== v.cash.cents) fail(409, 'El importe ha cambiado. Míralo antes de confirmar.');
    confirmCash(db, now, v, v.cash.cents, 'pro');
    notify(db, now, v.clientId, `${who} confirma los ${fmtMoney(v.cash.cents)} ${howText(v.cash.how)} del ${day}`, link, { group: v.requestId });
  } else if (act === 'no_recibido') {
    if (role !== 'pro') fail(403, 'Lo confirma quien recibe el dinero');
    if (!open) fail(409, v.direct ? 'No hay ningún pago por confirmar' : 'No hay ningún pago en efectivo por confirmar');
    v.cash = { ...v.cash, status: 'rechazado', rejectedAt: now };
    v.events.push({ type: 'efectivo_no', at: now, by: 'pro' });
    notify(db, now, v.clientId, v.direct ? `${who} dice que no ha recibido el pago del ${day}. Habladlo.` : `${who} dice que no ha recibido el efectivo del ${day}. Habladlo o paga con tarjeta.`, link, { kind: 'action', group: v.requestId });
  } else if (act === 'deshacer') {
    if (role !== 'client' || !open) fail(409, 'No hay nada que deshacer');
    v.events.push({ type: 'efectivo_deshecho', at: now, by: 'client' });
    v.cash = null;
  } else fail(400, 'Acción no disponible');
  return { ok: true, cash: v.cash, status: v.status };
});
// Varias visitas a la vez («te he pagado la semana»). El importe se reparte entre ellas según lo que vale cada una;
// los céntimos que sobran van a la última, así que la suma siempre es la cifra que se dijo.
const toPay = (db, rel) => rel.visits.filter((v) => v.direct && cashOpen(db, v) && v.cash?.status !== 'declarado').sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
function splitCents(list, cents) {
  const total = list.reduce((a, v) => a + v.breakdown.total, 0);
  let left = cents;
  return list.map((v, i) => { const x = i === list.length - 1 ? left : total ? Math.floor((cents * v.breakdown.total) / total) : 0; left -= x; return x; });
}
route('GET', '/api/relations/:id/due', (c) => {
  const rel = relationFor(c, c.params.id), list = toPay(c.db, rel);
  return { role: rel.role, name: rel.role === 'client' ? rel.p.firstName : firstName(c.db, rel.clientId), direct: isDirect(c.db, rel.clientId, rel.p.id), totalCents: list.reduce((a, v) => a + v.breakdown.total, 0), visits: list.map((v) => ({ id: v.id, date: v.date, start: v.start, dur: v.dur, cents: v.breakdown.total })), waiting: waitingPays(c.db, rel) };
});
// Pagos dichos y todavía sin confirmar, agrupados tal como se dijeron.
function waitingPays(db, rel) {
  const by = new Map();
  for (const v of rel.visits) if (v.direct && v.cash?.status === 'declarado') { const k = v.cash.batch || v.id; const b = by.get(k) || by.set(k, { batch: k, cents: 0, how: v.cash.how, at: v.cash.at, visits: [] }).get(k); b.cents += v.cash.cents; b.visits.push({ id: v.id, date: v.date }); }
  return [...by.values()].sort((a, b) => a.at - b.at);
}
route('POST', '/api/relations/:id/pay', (c) => {
  const rel = relationFor(c, c.params.id), db = c.db, now = c.now, ids = new Set((c.body.visitIds || []).map(String));
  const list = toPay(db, rel).filter((v) => ids.has(v.id));
  if (!ids.size) fail(400, 'Elige qué visitas');
  if (list.length !== ids.size) fail(409, 'Alguna de esas visitas ya está pagada. Míralo otra vez.', { code: 'changed' });
  const cents = moneyOk(Number(c.body.cents), 500000), how = HOW[c.body.how] ? c.body.how : fail(400, 'Elige cómo se ha pagado', { field: 'how' });
  if (cents < list.length * 100) fail(400, 'Ese importe es demasiado bajo para esas visitas', { field: 'cents' });
  const parts = splitCents(list, cents), n = list.length === 1 ? `la visita del ${fmtDayNum(list[0].date).toLowerCase()}` : `${list.length} visitas`;
  const conv = ensureConversation(db, now, rel.clientId, rel.p), link = `/mensajes/${conv.id}`;
  if (rel.role === 'client') {
    const batch = uid('pay');
    list.forEach((v, i) => saysPaid(db, now, v, parts[i], how, { batch }));
    cardMessage(db, now, rel.clientId, rel.p.id, c.user.id, 'paid', `Te he pagado ${fmtMoney(cents)} ${howText(how)}`, { batch });
    notify(db, now, rel.p.userId, `${firstName(db, rel.clientId)} dice que te pagó ${fmtMoney(cents)} ${howText(how)} por ${n}. ¿Es correcto?`, link, { kind: 'action', group: conv.id });
    return { ok: true, status: 'declarado', cents };
  }
  list.forEach((v, i) => confirmCash(db, now, v, parts[i], 'pro', how));
  sysMessage(db, now, conv.id, `Pago anotado: ${fmtMoney(cents)} ${howText(how)} por ${n}`);
  notify(db, now, rel.clientId, `${rel.p.firstName} ha anotado que le pagaste ${fmtMoney(cents)} ${howText(how)} por ${n}`, `/relacion/${relId(rel.clientId, rel.p.id)}/pagos`, { group: conv.id });
  return { ok: true, status: 'confirmado', cents };
});
// Responder a ese pago de una vez: recibido, no recibido o (quien lo dijo) deshacer.
route('POST', '/api/relations/:id/pay/:batch', (c) => {
  const rel = relationFor(c, c.params.id), db = c.db, now = c.now, act = c.body.action;
  const list = rel.visits.filter((v) => v.direct && v.cash?.status === 'declarado' && (v.cash.batch || v.id) === c.params.batch);
  if (!list.length) fail(409, 'Este pago ya está resuelto');
  const cents = list.reduce((a, v) => a + v.cash.cents, 0), how = list[0].cash.how, conv = ensureConversation(db, now, rel.clientId, rel.p);
  if (act === 'deshacer') {
    if (rel.role !== 'client') fail(403, 'Solo lo deshace quien lo anotó');
    for (const v of list) { v.events.push({ type: 'efectivo_deshecho', at: now, by: 'client' }); v.cash = null; }
    return { ok: true };
  }
  if (rel.role !== 'pro') fail(403, 'Lo confirma quien recibe el dinero');
  if (c.body.cents != null && Number(c.body.cents) !== cents) fail(409, 'El importe ha cambiado. Míralo antes de confirmar.');
  if (act === 'recibido') {
    for (const v of list) confirmCash(db, now, v, v.cash.cents, 'pro');
    sysMessage(db, now, conv.id, `Pago confirmado: ${fmtMoney(cents)} ${howText(how)}`);
    notify(db, now, rel.clientId, `${rel.p.firstName} confirma que ha recibido ${fmtMoney(cents)} ${howText(how)}`, `/relacion/${relId(rel.clientId, rel.p.id)}/pagos`, { group: conv.id });
  } else if (act === 'no_recibido') {
    for (const v of list) { v.cash = { ...v.cash, status: 'rechazado', rejectedAt: now }; v.events.push({ type: 'efectivo_no', at: now, by: 'pro' }); }
    sysMessage(db, now, conv.id, `${rel.p.firstName} dice que no ha recibido esos ${fmtMoney(cents)}. Habladlo.`);
    notify(db, now, rel.clientId, `${rel.p.firstName} dice que no ha recibido los ${fmtMoney(cents)}. Habladlo.`, `/mensajes/${conv.id}`, { kind: 'action', group: conv.id });
  } else fail(400, 'Acción no disponible');
  return { ok: true };
});
route('POST', '/api/visits/:id/help', (c) => {
  const v = visitFor(c);
  if (v.direct) fail(409, 'Esta visita la organizáis entre vosotros. Habladlo por el chat.', { code: 'direct' });
  const inc = newIncident(c.db, c.now, { reporterId: c.user.id, visitId: v.id, requestId: v.requestId, proUserId: v.proUserId, reason: c.body.reason || 'desacuerdo', description: String(c.body.description || 'Necesito ayuda con esta visita').slice(0, 2000), status: 'en_revision', amountCents: v.breakdown.total });
  c.db.incidents.push(inc);
  holdForIncident(c.db, c.now, v);
  v.events.push({ type: 'ayuda_solicitada', at: c.now, by: c.user.id === v.clientId ? 'client' : 'pro' });
  notify(c.db, c.now, c.user.id, `Hemos abierto la incidencia ${inc.ref}. No se cobrará la visita hasta revisarla.`, `/ayuda/${inc.id}`, { group: v.requestId });
  return { incident: { id: inc.id, ref: inc.ref } };
});

// ── Cambios de horario (reprogramar)
// Tres formas de pedirlo: la misma hora nueva para varias visitas ({visitIds, start, dur}); «esta y las siguientes»
// ({visitIds, shiftDays, start, dur}: se mueven los mismos días); o cada visita con lo suyo ({items}). Un elemento con
// «extra» divide la visita en dos. La visita original no se toca hasta que la otra parte acepta.
route('POST', '/api/changes', (c) => {
  const u = needUser(c);
  const num = (x, d) => (x == null || x === '' ? d : Number(x));
  const wanted = Array.isArray(c.body.items) ? c.body.items : null;
  const ids = wanted ? wanted.map((x) => x.visitId) : c.body.visitIds || [];
  const vis = c.db.visits.filter((v) => ids.includes(v.id)).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  if (!vis.length || vis.length !== new Set(ids).size) fail(400, 'Elige las visitas que quieres cambiar');
  const r = c.db.requests.find((x) => x.id === vis[0].requestId);
  const role = roleIn(u, r) || fail(403, 'No tienes acceso a esta reserva');
  if (vis.some((v) => v.requestId !== r.id || v.status !== 'confirmada')) fail(409, 'Solo se pueden cambiar visitas confirmadas de la misma reserva');
  const open = c.db.changes.filter((ch) => ch.status === 'pendiente' && ch.visitIds.some((id) => ids.includes(id)));
  const prev = open.find((ch) => ch.id === c.body.replaces && ch.proposedBy !== role); // «Proponer otra hora» responde al cambio que propuso la otra parte
  if (open.some((ch) => ch !== prev)) fail(409, 'Ya hay un cambio pendiente para alguna de esas visitas');
  const p = profileOf(c.db, r.profileId);
  const shift = Math.trunc(num(c.body.shiftDays, 0));
  const slotOf = (x) => ({ date: x.date, start: x.start, dur: x.dur });
  const to = vis.map((v) => {
    const w = wanted?.find((x) => x.visitId === v.id);
    const t = w ? { visitId: v.id, date: w.date || v.date, start: num(w.start, v.start), dur: num(w.dur, v.dur) } : { visitId: v.id, date: c.body.date && vis.length === 1 ? c.body.date : shift ? addDays(v.date, shift) : v.date, start: num(c.body.start, v.start), dur: num(c.body.dur, 0) || v.dur };
    if (w?.extra) t.extra = { date: w.extra.date || t.date, start: num(w.extra.start, NaN), dur: num(w.extra.dur, NaN) };
    return t;
  });
  // «Juntar dos visitas»: una se alarga y la otra desaparece, sin coste, cuando la otra parte acepta.
  const joinId = wanted?.length === 1 ? wanted[0].join : null, joined = joinId ? c.db.visits.find((v) => v.id === joinId) : null;
  if (joinId) {
    if (!joined || joined.id === vis[0].id || joined.clientId !== vis[0].clientId || joined.profileId !== vis[0].profileId || joined.homeId !== vis[0].homeId || joined.status !== 'confirmada') fail(409, 'Esas dos visitas no se pueden juntar');
    if (c.db.changes.some((ch) => ch.status === 'pendiente' && ch !== prev && ch.visitIds.includes(joinId))) fail(409, 'Ya hay un cambio pendiente para alguna de esas visitas');
    ids.push(joinId); to[0].join = joinId;
  }
  const flat = to.flatMap((t) => [slotOf(t), ...(t.extra ? [t.extra] : [])]);
  if (flat.some((x) => !/^\d{4}-\d{2}-\d{2}$/.test(x.date) || !Number.isInteger(x.start) || !Number.isInteger(x.dur) || x.dur <= 0)) fail(400, 'Revisa las fechas y las horas');
  const checked = checkSlots(c.db, p, flat, { now: c.now, tasks: r.tasks, excludeVisitIds: ids, ignoreNotice: true, zoneId: r.zoneId, excludeHomeIds: ownHomes(c.db, r.clientId, r.profileId) });
  const why = role === 'pro' ? (x) => x.text : publicReason;
  let k = 0;
  const checks = to.map((t) => { const own = [checked[k++], ...(t.extra ? [checked[k++]] : [])]; const no = own.filter((x) => !x.check.ok); return { ...slotOf(t), ok: !no.length, reasons: no.flatMap((x) => x.check.reasons.map(why)) }; });
  const bad = checks.filter((x) => !x.ok);
  const cost = (b) => (role === 'client' ? b.total : b.proReceives);
  const was = [...vis, ...(joined ? [joined] : [])], before = was.reduce((a, v) => a + v.breakdown.total, 0), beforeMine = was.reduce((a, v) => a + cost(v.breakdown), 0);
  let after = 0, afterMine = 0;
  for (const t of to) for (const b of changedPrices(c, r, p, t)) { after += b.total; afterMine += cost(b); }
  const preview = { items: vis.map((v, i) => ({ visitId: v.id, from: slotOf(v), ...(joined ? { also: slotOf(joined) } : {}), to: to[i], ok: checks[i].ok, reasons: checks[i].reasons })), beforeCents: before, afterCents: after, beforeMine, afterMine };
  if (c.body.preview) return { preview };
  if (bad.length) fail(409, `No está disponible: ${bad.map((b) => fmtSlot(b)).join('; ')}`, { preview });
  if (!joined && vis.every((v, i) => !to[i].extra && v.date === to[i].date && v.start === to[i].start && v.dur === to[i].dur)) fail(400, 'Es la misma hora que ya teníais');
  if (prev) { prev.status = 'sustituido'; prev.resolvedAt = c.now; }
  const ch = { id: uid('chg'), requestId: r.id, visitIds: was.map((v) => v.id), proposedBy: role, by: u.id, items: preview.items, beforeCents: before, afterCents: after, status: 'pendiente', at: c.now, note: String(c.body.note || '').slice(0, 300), ...(prev ? { replaces: prev.id } : {}) };
  c.db.changes.push(ch);
  const first = preview.items[0];
  const n = vis.length;
  const desc = joined ? `juntar dos visitas el ${fmtDayNum(first.to.date).toLowerCase()}` : first.to.extra && n === 1 ? `dividir en dos la visita del ${fmtDayNum(first.from.date).toLowerCase()}` : n === 1 ? `mover el ${fmtDayNum(first.from.date).toLowerCase()} a las ${fmtTime(first.to.start)}` : `cambiar ${n} visitas`;
  const proposer = role === 'client' ? firstName(c.db, r.clientId) : p.firstName;
  // Como en el manual: «Ana propone las 11:00. ¿Te viene bien?»
  const ask = n === 1 && !joined && !first.to.extra ? (first.to.date === first.from.date ? `${proposer} propone las ${fmtTime(first.to.start)} del ${fmtDayNum(first.to.date).toLowerCase()}. ¿Te viene bien?` : `${proposer} propone el ${fmtDayNum(first.to.date).toLowerCase()} a las ${fmtTime(first.to.start)}. ¿Te viene bien?`) : `${proposer} propone ${desc}. ¿Te viene bien?`;
  notify(c.db, c.now, role === 'client' ? r.proUserId : r.clientId, ask, role === 'client' ? `/profesional/solicitudes/${r.id}` : `/reservas/${r.id}`, { kind: 'action', group: r.id });
  cardMessage(c.db, c.now, r.clientId, r.profileId, u.id, 'change', `Propuesta de cambio: ${desc}`, { changeId: ch.id });
  return { change: ch };
});
// Importe de una visita con su nueva duración y, si se divide, el de la segunda parte (misma tarifa por hora).
function changedPrices(c, r, p, t) {
  const v = c.db.visits.find((x) => x.id === t.visitId);
  const one = requote(reqParams(c.db, r, c.now), v.breakdown, { durMin: t.dur });
  return t.extra ? [one, priceFor(c.db, c.now, { r, profile: p, tasks: r.tasks, dur: t.extra.dur, first: false, overrides: { rateCents: v.breakdown.rateCents, supplementCents: 0 } })] : [one];
}
route('POST', '/api/changes/:id/respond', (c) => {
  const u = needUser(c);
  const ch = c.db.changes.find((x) => x.id === c.params.id) || fail(404, 'Cambio no encontrado');
  const r = c.db.requests.find((x) => x.id === ch.requestId);
  const role = roleIn(u, r) || fail(403, 'No tienes acceso');
  if (ch.status !== 'pendiente') fail(409, 'Este cambio ya se ha resuelto');
  if (c.body.withdraw) {
    if (role !== ch.proposedBy) fail(403, 'Solo quien propone el cambio puede retirarlo');
    ch.status = 'retirado'; ch.resolvedAt = c.now;
    return { change: ch };
  }
  if (role === ch.proposedBy) fail(409, 'La otra parte debe responder');
  const p = profileOf(c.db, r.profileId);
  if (c.body.accept) {
    if (c.db.visits.some((v) => ch.visitIds.includes(v.id) && v.status !== 'confirmada')) { ch.status = 'no_disponible'; fail(409, 'Alguna de esas visitas ya no se puede cambiar. Todo sigue como estaba.'); }
    const bad = checkSlots(c.db, p, ch.items.flatMap((it) => [it.to, ...(it.to.extra ? [it.to.extra] : [])]), { now: c.now, tasks: r.tasks, excludeVisitIds: ch.visitIds, ignoreNotice: true, zoneId: r.zoneId, excludeHomeIds: ownHomes(c.db, r.clientId, r.profileId) }).filter((x) => !x.check.ok);
    if (bad.length) { ch.status = 'no_disponible'; fail(409, 'Esa hora ya no está libre. La visita sigue como estaba.'); }
    for (const it of ch.items) {
      const v = c.db.visits.find((x) => x.id === it.visitId);
      const [nb, extraPrice] = changedPrices(c, r, p, it.to);
      v.date = it.to.date; v.start = it.to.start; v.dur = it.to.dur;
      if (it.to.extra) {
        const { date, start, dur } = it.to.extra;
        const nv = { id: uid('vis'), requestId: r.id, index: c.db.visits.filter((x) => x.requestId === r.id).length + 1, clientId: r.clientId, profileId: r.profileId, proUserId: r.proUserId, homeId: r.homeId, date, start, dur, breakdown: extraPrice, agreedVersion: v.agreedVersion, ...(r.direct ? { direct: true } : {}), status: 'confirmada', splitFrom: v.id, events: [{ type: 'confirmada', at: c.now, by: role }], extensions: [], tasksDone: [] };
        c.db.visits.push(nv);
        if (localToMs(date, start) - c.now <= sched(c.db, r, c.now).recurringAuthorizeBeforeHours * 3600000) authorizeVisit(c.db, c.now, nv, r);
      }
      if (it.to.join) {
        const j = c.db.visits.find((x) => x.id === it.to.join), jp = j.paymentId && c.db.payments.find((x) => x.id === j.paymentId);
        if (jp && jp.status !== 'cobrado') { voidPayment(c.db, c.now, jp, 'visita unida a otra'); j.paymentId = null; }
        j.status = 'cancelada'; j.joinedTo = v.id; j.cancel = { by: role, at: c.now, reason: 'unida a otra visita', feeCents: 0 };
        j.events.push({ type: 'cancelada', at: c.now, by: role, note: `Unida a la del ${fmtDayNum(v.date).toLowerCase()}` });
      }
      const pay = v.paymentId && c.db.payments.find((x) => x.id === v.paymentId);
      if (pay && pay.status === 'autorizado' && nb.total !== pay.authorizedCents) {
        // Nuevo importe: se rehace la retención con el importe aceptado.
        voidPayment(c.db, c.now, pay, 'cambio de horario aceptado'); v.paymentId = null;
      }
      v.breakdown = nb;
      v.events.push({ type: 'reprogramada', at: c.now, by: role, note: `${fmtSlot(it.from)} → ${fmtSlot(it.to)}` });
      if (!v.paymentId && localToMs(v.date, v.start) - c.now <= sched(c.db, r, c.now).recurringAuthorizeBeforeHours * 3600000) authorizeVisit(c.db, c.now, v, r);
    }
    ch.status = 'aceptado';
  } else ch.status = 'rechazado';
  ch.resolvedAt = c.now;
  sysMessage(c.db, c.now, r.conversationId, ch.status === 'aceptado' ? `Cambio aceptado: ${ch.items.map((it) => [it.to, ...(it.to.extra ? [it.to.extra] : [])].map((x) => fmtSlot(x)).join(' y ')).slice(0, 3).join('; ')}${ch.items.length > 3 ? ` y ${ch.items.length - 3} más` : ''}` : 'Cambio no aceptado: se mantiene la hora original');
  notify(c.db, c.now, ch.by, ch.status === 'aceptado' ? 'Han aceptado tu cambio de horario' : 'Han rechazado tu cambio de horario. Se mantiene la hora original.', ch.proposedBy === 'client' ? `/reservas/${r.id}` : `/profesional/solicitudes/${r.id}`, { group: r.id });
  return { change: ch };
});

// ── Pagos
const payFor = (c) => {
  const u = needUser(c);
  const p = c.db.payments.find((x) => x.id === c.params.id) || fail(404, 'Pago no encontrado');
  if (p.userId !== u.id && !u.roles.includes('support')) fail(403, 'No tienes acceso a este pago');
  return p;
};
route('GET', '/api/payments/:id', (c) => ({ payment: payView(payFor(c)) }));
// Autenticación bancaria completada (3-D Secure en el proveedor). El estado lo confirma el
// proveedor, no la redirección del navegador.
route('POST', '/api/payments/:id/complete-check', (c) => {
  const p = payFor(c);
  if (p.status !== 'requiere_accion') return { payment: payView(p) };
  if (!p.providerRef) fail(400, 'Elige un método de pago');
  applyIntent(p, prov(c.db).confirmAction(c.now, p.providerRef), c.now);
  if (p.status === 'autorizado') afterAuthorized(c.db, c.now, p);
  return { payment: payView(p) };
});
route('POST', '/api/payments/:id/retry', (c) => {
  const p = payFor(c);
  if (!['fallido', 'requiere_accion', 'caducado'].includes(p.status)) return { payment: payView(p) };
  const pm = c.db.payMethods.find((m) => m.id === c.body.methodId && m.userId === p.userId) || fail(400, 'Elige un método de pago');
  if (p.providerRef && p.status === 'requiere_accion') prov(c.db).cancel(c.now, p.providerRef);
  p.methodId = pm.id; p.methodMasked = `${pm.label} •••• ${pm.last4}`; p.attempt += 1;
  authorizePayment(c.db, c.now, p);
  const r = c.db.requests.find((x) => x.id === p.requestId);
  if (r) r.payMethodId = pm.id;
  if (p.status === 'autorizado') afterAuthorized(c.db, c.now, p);
  return { payment: payView(p) };
});
// Webhook del proveedor. En desarrollo acepta eventos del proveedor simulado; en producción
// solo se aceptan eventos firmados (ver /api/payments/stripe-webhook en server/index.js).
route('POST', '/api/payments/webhook', (c) => {
  if (!demoAllowed()) fail(404, 'No disponible');
  return applyProviderEvent(c.db, c.now, c.body);
});
// «Mi hogar»: viviendas, la persona que viene habitualmente y el gasto del mes.
// La previsión sale de las visitas que de verdad hay en el calendario (nunca «4 semanas por mes»).
route('PUT', '/api/me/prefs', (c) => {
  const u = needUser(c);
  const b = c.body || {};
  const p = prefsOf(u);
  for (const k of NOTIF_CATS) if (b.cats && k in b.cats) p.cats[k] = !!b.cats[k];
  if (b.quiet) {
    const from = Number(b.quiet.from), to = Number(b.quiet.to);
    if ([from, to].some((x) => !(x >= 0 && x < 24 * 60 && x % 30 === 0)) || from === to) fail(400, 'Elige unas horas de descanso válidas');
    p.quiet = { enabled: !!b.quiet.enabled, from, to };
  }
  if ('lockDetail' in b) p.lockDetail = !!b.lockDetail;
  u.prefs = p;
  return { prefs: p };
});
// Avisos para el navegador: solo los de tipos activados y fuera de las horas de descanso.
// El buzón de la app los guarda todos igualmente.
route('GET', '/api/notifications/push', (c) => {
  const u = needUser(c);
  const p = prefsOf(u);
  const since = Number(c.query.since) || c.now - 10 * 60000;
  const quiet = inQuiet(p.quiet, localParts(c.now).min);
  const list = c.db.notifications.filter((n) => n.userId === u.id && !n.read && n.at > since && p.cats[n.cat || 'visitas'] !== false);
  return { now: c.now, quiet, items: quiet ? [] : list.map((n) => ({ id: n.id, link: n.link, text: p.lockDetail ? n.text : LOCK_TEXT[n.cat || 'visitas'] })) };
});
// Métricas de negocio para el equipo. Solo recuentos e importes agregados: sin nombres, direcciones
// ni contenido de conversaciones (no se leen chats para nada comercial).
route('GET', '/api/admin/metrics', (c) => {
  needStaff(c);
  const month = String(c.query.month || localParts(c.now).date.slice(0, 7));
  const vis = c.db.visits.filter((v) => !v.historical && v.date.startsWith(month));
  const done = vis.filter((v) => v.status === 'completada');
  const cancelled = vis.filter((v) => v.status === 'cancelada');
  const pairs = new Map();
  for (const v of c.db.visits.filter((x) => !x.historical && x.status === 'completada')) pairs.set(`${v.clientId}|${v.profileId}`, (pairs.get(`${v.clientId}|${v.profileId}`) || 0) + 1);
  const repeatPairs = [...pairs.values()].filter((n) => n >= 2).length;
  const fees = done.reduce((a, v) => a + (v.breakdown.fee || 0), 0);
  const commissions = done.reduce((a, v) => a + (v.breakdown.commissionTotal || 0), 0);
  const gmv = done.reduce((a, v) => a + v.breakdown.total, 0);
  const firstVisits = done.filter((v) => v.breakdown.first).length;
  const reqs = c.db.requests.filter((r) => localParts(r.createdAt).date.startsWith(month));
  const answered = reqs.filter((r) => r.history?.some((h) => h.by === 'pro'));
  const answerMs = answered.map((r) => r.history.find((h) => h.by === 'pro').at - r.createdAt).sort((a, b) => a - b);
  const median = (a) => (a.length ? a[Math.floor(a.length / 2)] : null);
  const seriesActive = new Set(c.db.visits.filter((v) => !v.historical && ACTIVE_VISIT.has(v.status) && c.db.requests.find((r) => r.id === v.requestId)?.kind === 'series').map((v) => v.requestId)).size;
  return {
    month,
    visits: { completed: done.length, cancelled: cancelled.length, cancelRate: vis.length ? Math.round((cancelled.length / vis.length) * 1000) / 10 : null, firstVisits, repeatVisits: done.length - firstVisits },
    money: { gmvCents: gmv, clientFeesCents: fees, proCommissionsCents: commissions, avgFeePerVisitCents: done.length ? Math.round(fees / done.length) : null, simulatedProvider: true },
    relationships: { pairsWithVisits: pairs.size, repeatPairs, repeatRate: pairs.size ? Math.round((repeatPairs / pairs.size) * 1000) / 10 : null, activeSeries: seriesActive },
    requests: { created: reqs.length, accepted: reqs.filter((r) => r.status === 'aceptada').length, expired: reqs.filter((r) => r.status === 'caducada').length, medianAnswerMin: median(answerMs) == null ? null : Math.round(median(answerMs) / 60000) },
    pros: { published: c.db.profiles.filter((p) => p.status === 'published').length, usingExternalHomes: new Set((c.db.proHomes || []).filter((h) => h.status !== 'archivada' && h.kind === 'casa').map((h) => h.profileId)).size },
    searches: Object.entries(c.db.metrics?.searchesByDay || {}).filter(([d]) => d.startsWith(month)).reduce((a, [, n]) => a + n, 0),
  };
});
route('GET', '/api/client/overview', (c) => {
  const u = needUser(c);
  const today = localParts(c.now).date;
  const month = today.slice(0, 7);
  const nextMonth = addDays(`${month}-01`, 32).slice(0, 7);
  const vis = c.db.visits.filter((v) => v.clientId === u.id && !v.historical);
  const inMonth = (v, m) => v.date.slice(0, 7) === m;
  const people = new Map();
  for (const v of vis.filter((x) => ACTIVE_VISIT.has(x.status) || x.status === 'completada').sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)) {
    const p = profileOf(c.db, v.profileId);
    if (!p) continue;
    const e = people.get(p.id) || { profile: publicProfile(c.db, p), done: 0, upcoming: 0, next: null, conversationId: c.db.requests.find((r) => r.id === v.requestId)?.conversationId };
    if (v.status === 'completada') e.done++;
    else { e.upcoming++; if (!e.next && localToMs(v.date, v.start) >= c.now - 3 * 3600000) e.next = { id: v.id, date: v.date, start: v.start, dur: v.dur, requestId: v.requestId }; }
    people.set(p.id, e);
  }
  for (const l of c.db.links || []) if (!l.endedAt && l.clientId === u.id) {
    const p = profileOf(c.db, l.profileId), e = people.get(l.profileId);
    if (e) e.linked = true; else if (p) people.set(p.id, { profile: publicProfile(c.db, p), done: 0, upcoming: 0, next: null, linked: true, conversationId: convOf(c.db, u.id, p.id)?.id });
  }
  // Lo que le toca hacer con cada persona: confirmar una visita o pagarla.
  for (const [pid, e] of people) {
    const mine = vis.filter((v) => v.profileId === pid), close = mine.filter((v) => v.status === 'pendiente_cierre' && v.cash?.status !== 'declarado').sort((a, b) => a.date.localeCompare(b.date))[0];
    const due = mine.filter((v) => v.billing === 'directo' && !['declarado', 'confirmado'].includes(v.cash?.status));
    e.todo = close ? { visitId: close.id, date: close.date } : null;
    e.dueCents = due.reduce((a, v) => a + v.breakdown.total, 0);
  }
  const regular = [...people.values()].filter((e) => e.linked || e.done + e.upcoming >= 1).sort((a, b) => (b.done + b.upcoming) - (a.done + a.upcoming));
  const homes = c.db.homes.filter((h) => h.userId === u.id).map((h) => ({ id: h.id, alias: h.alias, kind: h.kind || 'casa', kindText: HOME_KINDS[h.kind || 'casa'], address: h.address, floor: h.floor || '', cp: h.cp || '', zoneId: h.zoneId, town: h.town || '', access: h.access || '', zone: zoneById(h.zoneId)?.name || h.town, lift: h.lift, pets: h.pets, products: h.products, hasAccess: !!h.access, hasNotes: !!h.notes, sizeM2: h.sizeM2 || null, rooms: h.rooms || null, baths: h.baths || null, equipment: h.equipment || [], habitualTasks: h.habitualTasks || [] }));
  return {
    homes, regular,
    spend: spendOf(c, u, month, nextMonth),
  };
});
route('GET', '/api/account/payments', (c) => {
  const u = needUser(c);
  return { payments: c.db.payments.filter((p) => p.userId === u.id).map((p) => ({ ...payView(p), visit: visitLite(c.db, c.db.visits.find((v) => v.id === p.visitId)), proName: proName(profileOf(c.db, c.db.visits.find((v) => v.id === p.visitId).profileId)) })).sort((a, b) => b.events[0].at - a.events[0].at) };
});
const receiptFor = (c) => {
  const u = needUser(c);
  const rc = c.db.receipts.find((x) => x.id === c.params.id || x.ref === c.params.id) || fail(404, 'Recibo no encontrado');
  if (rc.clientId !== u.id && !u.roles.includes('support')) fail(403, 'No tienes acceso a este recibo');
  return rc;
};
route('GET', '/api/receipts/:id', (c) => {
  const rc = receiptFor(c);
  const pay = c.db.payments.find((p) => p.id === rc.paymentId);
  return { receipt: rc, payment: payView(pay) };
});
route('GET', '/api/receipts/:id/pdf', (c) => {
  const rc = receiptFor(c);
  const pay = c.db.payments.find((p) => p.id === rc.paymentId);
  return { __raw: receiptPdf(rc, pay), type: 'application/pdf', filename: `recibo-${rc.ref}.pdf` };
}, { allowQueryToken: true });

// ── Opiniones
route('POST', '/api/reviews', (c) => {
  const u = needUser(c);
  const r = c.db.requests.find((x) => x.id === c.body.requestId) || fail(404, 'Reserva no encontrada');
  if (r.clientId !== u.id) fail(403, 'Solo quien reservó puede opinar');
  if (r.direct) fail(409, 'Las opiniones son para reservas hechas en la búsqueda de Chachat');
  const completed = c.db.visits.filter((v) => v.requestId === r.id && v.status === 'completada');
  if (!completed.length) fail(409, 'Podrás opinar cuando haya al menos una visita completada');
  const unitKey = r.kind === 'single' ? `visit:${completed[0].id}` : `request:${r.id}`;
  const prev = c.db.reviews.find((x) => x.unitKey === unitKey);
  // En visitas que se repiten hay una sola opinión por relación, que se puede actualizar (no se pide cada semana).
  if (prev && r.kind !== 'single' && c.body.update) {
    const st = Number(c.body.stars);
    if (!(st >= 1 && st <= 5)) fail(400, 'Elige de 1 a 5 estrellas');
    const cs = c.body.categories || {};
    (prev.history = prev.history || []).push({ stars: prev.stars, categories: prev.categories, text: prev.text, at: prev.updatedAt || prev.at });
    Object.assign(prev, { stars: st, categories: { general: st, puntualidad: Number(cs.puntualidad) || st, comunicacion: Number(cs.comunicacion) || st, calidad: Number(cs.calidad) || st }, text: String(c.body.text ?? prev.text).slice(0, 1200), updatedAt: c.now, visitId: completed[completed.length - 1].id });
    return { review: reviewView(prev), updated: true };
  }
  if (prev) fail(409, r.kind === 'single' ? 'Ya has publicado una opinión para esta visita' : 'Ya has publicado una opinión para este bloque de visitas');
  const stars = Number(c.body.stars);
  if (!(stars >= 1 && stars <= 5)) fail(400, 'Elige de 1 a 5 estrellas');
  const cats = c.body.categories || {};
  const rv = { id: uid('rv'), profileId: r.profileId, clientId: u.id, authorName: u.name.split(' ')[0], unitKey, visitId: completed[completed.length - 1].id, requestId: r.id, kind: r.kind, stars, categories: { general: stars, puntualidad: Number(cats.puntualidad) || stars, comunicacion: Number(cats.comunicacion) || stars, calidad: Number(cats.calidad) || stars }, text: String(c.body.text || '').slice(0, 1200), tip: String(c.body.tip || '').slice(0, 400), task: r.tasks[0], verified: true, fictitious: false, response: null, at: c.now, reports: [] };
  c.db.reviews.push(rv);
  notify(c.db, c.now, r.proUserId, `${u.name.split(' ')[0]} ha publicado una opinión de ${stars} estrellas`, '/profesional/opiniones', {});
  return { review: reviewView(rv) };
});
route('POST', '/api/reviews/:id/response', (c) => {
  const p = needPro(c);
  const rv = c.db.reviews.find((x) => x.id === c.params.id && x.profileId === p.id) || fail(404, 'Opinión no encontrada');
  const text = String(c.body.text || '').trim();
  if (!text) { rv.response = null; return { review: reviewView(rv) }; }
  rv.response = { text: text.slice(0, 600), at: c.now, edited: !!rv.response };
  return { review: reviewView(rv) };
});

// ── Incidencias
route('POST', '/api/incidents', (c) => {
  const u = needUser(c);
  const b = c.body;
  if (b.visitId) { const v = c.db.visits.find((x) => x.id === b.visitId); if (!v || (v.clientId !== u.id && v.proUserId !== u.id)) fail(403, 'No tienes acceso a esa visita'); }
  if (!b.reason) fail(400, 'Elige un motivo');
  const files = (b.files || []).slice(0, 4).map(parseFile);
  const iv = b.visitId ? c.db.visits.find((x) => x.id === b.visitId) : null;
  const inc = newIncident(c.db, c.now, { reporterId: u.id, visitId: b.visitId || null, requestId: iv?.requestId || null, proUserId: iv?.proUserId || null, reason: b.reason, description: String(b.description || '').slice(0, 2000), unsafe: !!b.unsafe, files, amountCents: b.amountCents ? Math.round(Number(b.amountCents)) : iv?.breakdown.total || null, refundRequested: !!b.refundRequested, blocksMoney: !!iv });
  c.db.incidents.push(inc);
  if (iv) holdForIncident(c.db, c.now, iv);
  if (b.unsafe && b.visitId) {
    const v = c.db.visits.find((x) => x.id === b.visitId);
    v.events.push({ type: 'situacion_insegura', at: c.now, by: v.clientId === u.id ? 'client' : 'pro' });
  }
  notify(c.db, c.now, u.id, `Incidencia ${inc.ref} registrada. Te avisaremos aquí del siguiente paso.`, `/ayuda/${inc.id}`, { group: inc.id });
  return { incident: incidentView(inc, u) };
});
function incidentView(i, u) {
  return { id: i.id, ref: i.ref, status: i.status, reason: i.reason, description: i.description, unsafe: i.unsafe, visitId: i.visitId, createdAt: i.createdAt, history: i.history, messages: i.messages, files: i.files.map((f) => ({ id: f.id, name: f.name, type: f.type, size: f.size })), nextStep: { abierta: 'Soporte revisará tu caso. Te avisaremos en Avisos.', en_revision: 'Una persona del equipo está revisando el caso.', pendiente_info: 'Necesitamos que añadas información.', resuelta: 'Caso resuelto. Puedes responder si necesitas algo más.' }[i.status], mine: i.reporterId === u.id, resolution: i.resolution ? { outcome: i.resolution.outcome, summary: i.resolution.summary, reason: u.roles?.includes('support') ? i.resolution.reason : undefined, at: i.resolution.at } : null };
}
const incFor = (c) => {
  const u = needUser(c);
  const i = c.db.incidents.find((x) => x.id === c.params.id) || fail(404, 'Incidencia no encontrada');
  if (i.reporterId !== u.id && !u.roles.includes('support')) fail(403, 'No tienes acceso a esta incidencia');
  return i;
};
route('GET', '/api/incidents', (c) => ({ incidents: c.db.incidents.filter((i) => i.reporterId === needUser(c).id).map((i) => incidentView(i, c.user)) }));
route('GET', '/api/incidents/:id', (c) => ({ incident: incidentView(incFor(c), c.user) }));
route('POST', '/api/incidents/:id/messages', (c) => {
  const i = incFor(c);
  i.messages.push({ by: c.user.roles.includes('support') && i.reporterId !== c.user.id ? 'soporte' : 'usuario', text: String(c.body.text || '').slice(0, 1000), at: c.now });
  if (i.status === 'pendiente_info' && i.reporterId === c.user.id) { i.status = 'en_revision'; i.history.push({ status: 'en_revision', at: c.now, by: c.user.id }); }
  return { incident: incidentView(i, c.user) };
});
route('GET', '/api/incidents/:id/files/:fid', (c) => {
  const i = incFor(c);
  const f = i.files.find((x) => x.id === c.params.fid) || fail(404, 'Archivo no encontrado');
  return { __raw: fromBase64(f.data), type: f.type, filename: f.name };
}, { allowQueryToken: true });

// ── Avisos
route('GET', '/api/notifications', (c) => ({ notifications: c.db.notifications.filter((n) => n.userId === needUser(c).id).sort((a, b) => b.at - a.at).slice(0, 100) }));
route('POST', '/api/notifications/read', (c) => {
  const u = needUser(c);
  for (const n of c.db.notifications) if (n.userId === u.id && (c.body.all || (c.body.ids || []).includes(n.id))) n.read = true;
  return { ok: true };
});

// ── Profesional
function defaultProfile(u, now) {
  return { id: uid('pro'), userId: u.id, firstName: u.name.split(' ')[0], lastInitial: (u.name.split(' ')[1] || 'X')[0], hue: 330, areas: [], radiusKm: 2, rateCents: 1500, minDurationMin: 120, weekly: {}, exceptions: [], minNoticeHours: 12, bufferMin: 30, petsOk: true, products: 'cliente', acceptsSeries: true, acceptsStable: false, acceptsOneHour: false, experienceYears: 0, languages: ['Español'], age: null, quote: '', howIWork: '', bio: '', services: [{ taskId: 'habitual', rateCents: 1500, minDurationMin: 0, supplementCents: 0, materials: 'cliente', limits: '' }], video: null, gallery: [], photo: null, status: 'draft', joinedAt: null, verifications: { contact: 'valida', identity: 'pendiente', payout: 'pendiente', simulated: true }, references: [], draftStep: 'presentacion', updatedAt: now };
}
route('POST', '/api/pro/enable', (c) => {
  const u = needUser(c);
  let p = c.db.profiles.find((x) => x.userId === u.id);
  if (!p) {
    p = defaultProfile(u, c.now); c.db.profiles.push(p); u.proProfileId = p.id;
    if (c.caps.group) { INV.makePrivate(c, p); p.services = []; } // aquí nadie se publica; tareas y precio, con la primera casa
  }
  // El contacto ya está comprobado con el código de acceso: no hace falta un paso más.
  if (u.contactVerifiedAt && p.verifications.contact !== 'valida') p.verifications.contact = 'valida';
  if (!u.roles.includes('pro')) u.roles.push('pro');
  u.activeMode = 'pro';
  return { profile: p, user: meView(c.db, u, c.now) };
});
route('GET', '/api/pro/me', (c) => {
  const p = needPro(c);
  return { profile: p, public: publicProfile(c.db, p, { full: true }), missing: missingForPublish(p) };
});
function missingForPublish(p) {
  const m = [];
  if (!p.firstName) m.push({ field: 'firstName', label: 'Nombre público', link: '/profesional/presentacion' });
  if (!p.bio || p.bio.length < 20) m.push({ field: 'bio', label: 'Presentación breve (mínimo 20 caracteres)', link: '/profesional/presentacion' });
  if (!p.services.length || p.services.some((s) => !s.rateCents)) m.push({ field: 'services', label: 'Servicios y tarifas', link: '/profesional/tarifas' });
  if (!p.areas.length) m.push({ field: 'areas', label: 'Área de trabajo', link: '/profesional/zonas' });
  if (!Object.values(p.weekly || {}).some((w) => w.length)) m.push({ field: 'weekly', label: 'Disponibilidad semanal', link: '/profesional/disponibilidad' });
  if (p.verifications.contact !== 'valida') m.push({ field: 'contact', label: 'Confirmar contacto', link: '/profesional/publicar' });
  if (p.verifications.payout !== 'valida') m.push({ field: 'payout', label: 'Cuenta de cobro', link: '/profesional/cobros' });
  return m;
}
route('PUT', '/api/pro/profile', (c) => {
  const p = needPro(c);
  const b = c.body;
  const next = { ...p, ...pick(b, ['firstName', 'lastInitial', 'experienceYears', 'languages', 'age', 'quote', 'howIWork', 'bio', 'areas', 'radiusKm', 'rateCents', 'minDurationMin', 'weekly', 'exceptions', 'minNoticeHours', 'bufferMin', 'transport', 'travelMarginMin', 'maxMinutesDay', 'maxMinutesWeek', 'acceptsSingle', 'petsOk', 'products', 'acceptsSeries', 'acceptsStable', 'acceptsOneHour', 'worksHolidays', 'services', 'draftStep', 'video', 'hue']) };
  // Validaciones de coherencia: se resuelven en el mismo sitio.
  if (next.age != null && next.age !== '' && Number(next.age) < 18) fail(400, 'La edad pública solo puede indicarse si eres mayor de edad', { field: 'age' });
  if (next.acceptsOneHour && next.minDurationMin > 60) fail(400, 'Has marcado «Acepto visitas de una hora» pero tu mínimo es de más de una hora. Elige una de las dos.', { field: 'acceptsOneHour' });
  if (next.minDurationMin < CONFIG.booking.minDurationMin) fail(400, 'El mínimo por visita es de una hora', { field: 'minDurationMin' });
  if (b.services) {
    if (!b.services.length) fail(400, 'Elige al menos un servicio', { field: 'services' });
    for (const s of b.services) if (!(s.rateCents >= 500 && s.rateCents <= 10000)) fail(400, 'La tarifa debe estar entre 5 y 100 €/h', { field: 'services' });
    next.rateCents = Math.min(...b.services.map((s) => s.rateCents));
  }
  if (b.areas) for (const a of b.areas) if (!zoneById(a)) fail(400, 'Zona no válida', { field: 'areas' });
  if (b.transport != null && !TRANSPORTS.some((t) => t.id === b.transport)) fail(400, 'Elige cómo te desplazas', { field: 'transport' });
  for (const [k, lo, hi] of [['travelMarginMin', 0, 60], ['maxMinutesDay', 60, 16 * 60], ['maxMinutesWeek', 60, 80 * 60]]) {
    if (b[k] === null || b[k] === '' || (b[k] === 0 && k !== 'travelMarginMin')) next[k] = null;
    else if (b[k] != null) { const n = Number(b[k]); if (!(n >= lo && n <= hi)) fail(400, 'Revisa los límites de horas', { field: k }); next[k] = n; }
  }
  if (next.acceptsSingle === false && next.acceptsSeries === false) fail(400, 'Acepta al menos visitas puntuales o visitas periódicas', { field: 'acceptsSingle' });
  // Cambiar horarios o bloquear días nunca cancela ni mueve visitas confirmadas: se explica cuáles
  // quedan fuera del nuevo horario y la persona decide qué hacer con cada una.
  const affected = [];
  if (b.weekly || b.exceptions) {
    const today = localParts(c.now).date;
    for (const v of c.db.visits.filter((x) => x.profileId === p.id && x.date >= today && ACTIVE_VISIT.has(x.status))) {
      if (!windowsFor(next, v.date).some(([a, z]) => a <= v.start && v.start + v.dur <= z)) affected.push({ ...visitLite(c.db, v), clientName: firstName(c.db, v.clientId), requestId: v.requestId });
    }
    affected.sort((x, y) => x.date.localeCompare(y.date) || x.start - y.start);
    if (affected.length && !b.keepAffected) fail(409, affected.length === 1 ? 'Tienes una visita confirmada fuera de ese horario. Sigue confirmada: decide qué hacer con ella.' : `Tienes ${affected.length} visitas confirmadas fuera de ese horario. Siguen confirmadas: decide qué hacer con cada una.`, { conflicts: affected, code: 'affected_visits' });
  }
  if (b.photo && !String(b.photo).startsWith('demo:')) { const f = parseFile({ name: 'foto', dataUrl: b.photo }); if (!f.type.startsWith('image/')) fail(400, 'La foto debe ser JPG o PNG'); next.photo = `data:${f.type};base64,${f.data}`; }
  if (b.photo === null) next.photo = null;
  delete next.video;
  next.updatedAt = c.now;
  delete next.keepAffected;
  Object.assign(p, next);
  return { profile: p, missing: missingForPublish(p), affected };
});
// Fotos de trabajos: hasta 6, JPG o PNG, sin metadatos de ubicación.
route('POST', '/api/pro/gallery', (c) => {
  const p = needPro(c);
  p.gallery = (p.gallery || []).filter((g) => g.src);
  if (p.gallery.length >= 6) fail(400, 'Puedes subir hasta 6 fotos. Quita una para añadir otra.');
  const f = parseFile({ name: 'foto', dataUrl: c.body.dataUrl });
  if (!f.type.startsWith('image/')) fail(400, 'Las fotos deben ser JPG o PNG');
  const caption = String(c.body.caption || '').trim().slice(0, 80);
  p.gallery.push({ id: f.id, src: `data:${f.type};base64,${f.data}`, caption, at: c.now });
  p.updatedAt = c.now;
  return { gallery: p.gallery };
});
route('DELETE', '/api/pro/gallery/:id', (c) => {
  const p = needPro(c);
  p.gallery = (p.gallery || []).filter((g) => g.src && g.id !== c.params.id);
  return { gallery: p.gallery };
});
const pick = (o, keys) => Object.fromEntries(keys.filter((k) => k in o).map((k) => [k, o[k]]));
route('POST', '/api/pro/draft-bio', (c) => {
  const a = c.body.answers || {};
  const parts = [];
  if (a.tasks) parts.push(`Donde más experiencia tengo es en ${String(a.tasks).trim().replace(/\.$/, '')}.`);
  if (a.firstVisit) parts.push(`En una primera visita, ${String(a.firstVisit).trim().replace(/^./, (x) => x.toLowerCase()).replace(/\.$/, '')}.`);
  if (a.prepare) parts.push(`Me ayuda que la familia ${String(a.prepare).trim().replace(/^./, (x) => x.toLowerCase()).replace(/\.$/, '')}.`);
  return { draft: parts.join(' '), note: 'Borrador generado solo con tus respuestas. Revísalo y edítalo antes de guardar.' };
});
route('POST', '/api/pro/verify', (c) => {
  const p = needPro(c);
  const type = c.body.type;
  if (!['contact', 'identity', 'payout'].includes(type)) fail(400, 'Comprobación no válida');
  if (type === 'contact') {
    if (!c.user.contactVerifiedAt && !c.user.demoLabel) fail(400, 'Confirma tu correo o teléfono entrando con un código');
    p.verifications.contact = 'valida';
  } else if (type === 'identity') p.verifications.identity = 'en_revision';
  else fail(409, 'La cuenta de cobro se configura en «Cobros»: titular e IBAN, verificados por el proveedor de pagos.', { code: 'payout_onboarding', link: '/profesional/cobros' });
  return { profile: p, missing: missingForPublish(p) };
});
route('POST', '/api/pro/references', (c) => {
  const p = needPro(c);
  const t = String(c.body.text || '').trim();
  if (t) p.references.push(`${t.slice(0, 200)} (referencia aportada por ${p.firstName}, no verificada por la plataforma)`);
  return { profile: p };
});
route('POST', '/api/pro/publish', (c) => {
  const p = needPro(c);
  if (c.caps.group) fail(409, 'Aquí solo os organizáis entre personas conectadas: el perfil no se publica.');
  const m = missingForPublish(p);
  if (m.length) fail(400, 'Faltan algunos datos para publicar', { missing: m });
  p.status = 'published'; delete p.private;
  if (!p.joinedAt) p.joinedAt = c.now;
  p.draftStep = 'done';
  return { profile: p };
});
route('POST', '/api/pro/pause', (c) => {
  const p = needPro(c);
  if (p.status === 'privado') fail(409, 'Tu perfil es privado: solo lo ven las personas conectadas contigo');
  if (c.body.resume) { if (missingForPublish(p).length) fail(400, 'Completa tu perfil para reactivarlo'); p.status = 'published'; }
  else p.status = 'paused';
  const active = c.db.visits.filter((v) => v.profileId === p.id && ACTIVE_VISIT.has(v.status)).length;
  return { profile: p, keptVisits: active };
});
route('GET', '/api/pro/today', (c) => {
  const p = needPro(c);
  const mine = c.db.visits.filter((v) => v.profileId === p.id && !v.historical);
  const upcoming = mine.filter((v) => ACTIVE_VISIT.has(v.status) && !leftOpen(v, c.now)).sort((a, b) => localToMs(a.date, a.start) - localToMs(b.date, b.start));
  const today = localParts(c.now).date;
  const wkStart = mondayOf(today);
  const weekMin = mine.filter((v) => ACTIVE_VISIT.has(v.status) && v.date >= wkStart && v.date <= addDays(wkStart, 6)).reduce((a, v) => a + v.dur, 0);
  const requests = c.db.requests.filter((r) => r.profileId === p.id && r.pendingWith === 'pro' && ['enviada', 'contrapropuesta'].includes(r.status)).map((r) => requestSummary(c.db, c.user, r));
  const earn = earnings(c.db, c.user.id, c.now);
  const next = upcoming[0] ? { ...visitLite(c.db, upcoming[0]), zone: zoneById(c.db.requests.find((r) => r.id === upcoming[0].requestId)?.zoneId)?.name, place: placeOf(c.db, upcoming[0].clientId, p.id), clientName: firstName(c.db, upcoming[0].clientId), startMs: localToMs(upcoming[0].date, upcoming[0].start), requestId: upcoming[0].requestId, conversationId: c.db.requests.find((r) => r.id === upcoming[0].requestId)?.conversationId } : null;
  const openSlots = [];
  for (let i = 0; i < 7 && openSlots.length < 4; i++) {
    const d = addDays(today, i);
    for (const [a, b] of windowsFor(p, d)) if (checkSlot(c.db, p, { date: d, start: a, dur: p.minDurationMin }, { now: c.now }).ok) openSlots.push({ date: d, start: a, end: b });
  }
  // Plan de hoy: todo en orden, con trayectos y tiempo libre. La siguiente casa se destaca.
  const plan = dayPlan(c.db, p, today, c.now);
  const nextItem = plan.items.find((i) => !['hecha', 'sin_cerrar'].includes(i.state) && i.kind !== 'bloqueo' && i.kind !== 'personal');
  if (nextItem) nextItem.isNext = true;
  const tomorrow = dayPlan(c.db, p, addDays(today, 1), c.now);
  const changes = (c.db.changes || []).filter((ch) => ch.status === 'pendiente' && ch.proposedBy === 'client' && c.db.requests.find((r) => r.id === ch.requestId)?.profileId === p.id)
    .map((ch) => { const r = c.db.requests.find((x) => x.id === ch.requestId); return { id: ch.id, requestId: ch.requestId, clientName: firstName(c.db, r.clientId), items: ch.items, note: ch.note }; });
  const cash = mine.filter((v) => v.cash?.status === 'declarado').map((v) => ({ visitId: v.id, cents: v.cash.cents, how: v.cash.how || 'efectivo', batch: v.direct ? v.cash.batch || v.id : null, relationId: relId(v.clientId, v.profileId), clientName: firstName(c.db, v.clientId), date: v.date }));
  if (next) next.item = dayPlan(c.db, p, next.date, c.now).items.find((i) => i.id === next.id) || null;
  // De jueves a domingo, si queda alguna casa sin organizar para la semana que viene.
  const toOrganize = weekday(today) >= 4 ? ORG.toOrganize(c, p) : 0;
  const toClose = mine.filter((v) => leftOpen(v, c.now)).map((v) => ({ visitId: v.id, clientName: firstName(c.db, v.clientId), place: placeOf(c.db, v.clientId, v.profileId), date: v.date }));
  return { toOrganize, toClose, cash, profile: publicProfile(c.db, p), status: p.status, next, upcoming: upcoming.slice(0, 5).map((v) => visitLite(c.db, v)), requests, weekMinutes: weekMin, earnings: earn.totals, openSlots, plan, tomorrow: { date: tomorrow.date, totals: tomorrow.totals, first: tomorrow.items.find((i) => i.kind === 'chachat' || i.kind === 'externa') || null }, changes, transport: p.transport || 'publico', firstName: p.firstName };
});
route('GET', '/api/pro/requests', (c) => {
  const p = needPro(c);
  return { requests: c.db.requests.filter((r) => r.profileId === p.id).sort((a, b) => b.createdAt - a.createdAt).map((r) => requestSummary(c.db, c.user, r)) };
});
route('GET', '/api/pro/agenda', (c) => {
  const p = needPro(c);
  const from = c.query.from || localParts(c.now).date;
  const days = Math.min(Number(c.query.days) || 7, 42);
  const out = [];
  for (let i = 0; i < days; i++) {
    const date = addDays(from, i);
    const visits = c.db.visits.filter((v) => v.profileId === p.id && v.date === date && !v.historical && !['cancelada', 'pausada'].includes(v.status)).sort((a, b) => a.start - b.start).map((v) => ({ ...visitLite(c.db, v), clientName: firstName(c.db, v.clientId), zone: zoneById(c.db.requests.find((r) => r.id === v.requestId)?.zoneId)?.name, requestId: v.requestId }));
    const plan = dayPlan(c.db, p, date, c.now);
    out.push({ date, windows: windowsFor(p, date), visits, pending: pendingFor(c.db, p, date, c.now), blocks: c.db.blocks.filter((b) => b.profileId === p.id && b.date === date), buffer: p.bufferMin, exception: plan.exception, items: plan.items, totals: plan.totals, ...(c.query.free ? { free: ORG.freeOn(c, p, date, null, { ignoreNotice: true }) } : {}) });
  }
  return { days: out, bufferMin: p.bufferMin };
});
route('POST', '/api/pro/blocks', (c) => {
  const p = needPro(c);
  const b = { id: uid('blk'), profileId: p.id, date: c.body.date, start: Number(c.body.start), end: Number(c.body.end), note: String(c.body.note || '') };
  if (!b.date || !(b.end > b.start)) fail(400, 'Indica un hueco válido');
  if (c.db.visits.some((v) => v.profileId === p.id && v.date === b.date && ACTIVE_VISIT.has(v.status) && v.start < b.end && b.start < v.start + v.dur)) fail(409, 'Ese hueco tiene una visita confirmada. Gestiónala desde su ficha.');
  c.db.blocks.push(b);
  return { block: b };
});
route('DELETE', '/api/pro/blocks/:id', (c) => {
  const p = needPro(c);
  c.db.blocks = c.db.blocks.filter((b) => !(b.id === c.params.id && b.profileId === p.id));
  return { ok: true };
});
// ── Casas externas («Mis casas») y tiempo personal. Las añade la profesional a mano: ocupan su
// agenda y cuentan para los trayectos, pero su dinero nunca pasa por Chachat ni es transferible.
const HOME_FREQS = ['once', 'weekly', 'biweekly', 'monthly'];
const PAY_STATES = ['pendiente', 'pagado', 'no_aplica'];
function cleanSchedule(s = {}) {
  const freq = HOME_FREQS.includes(s.freq) ? s.freq : fail(400, 'Elige cada cuánto vas');
  const startDate = /^\d{4}-\d{2}-\d{2}$/.test(s.startDate || '') ? s.startDate : fail(400, 'Indica desde qué día');
  const endDate = s.endDate ? (/^\d{4}-\d{2}-\d{2}$/.test(s.endDate) && s.endDate >= startDate ? s.endDate : fail(400, 'La fecha de fin tiene que ser posterior al inicio')) : null;
  const start = Number(s.start), dur = Number(s.dur);
  if (!(start >= 0 && start < 24 * 60 && start % 15 === 0)) fail(400, 'Indica una hora de inicio válida');
  if (!(dur >= 15 && dur <= 12 * 60 && dur % 15 === 0) || start + dur > 24 * 60) fail(400, 'Indica una duración válida');
  let days = [...new Set((s.days || []).map(Number))].filter((d) => d >= 1 && d <= 7).sort();
  if (freq === 'once') days = [weekday(startDate)];
  else if (!days.length) days = [weekday(startDate)];
  if (freq === 'monthly') days = [weekday(startDate)];
  return { freq, startDate, endDate, days, start, dur };
}
function cleanHome(b, prev = {}) {
  const kind = (b.kind ?? prev.kind) === 'personal' ? 'personal' : 'casa';
  const name = String(b.name ?? prev.name ?? '').trim().slice(0, 60) || (kind === 'personal' ? 'Tiempo personal' : fail(400, 'Ponle un nombre a la casa (por ejemplo, «Casa de Pilar»)'));
  const zoneId = b.zoneId !== undefined ? (b.zoneId ? (zoneById(b.zoneId) ? b.zoneId : fail(400, 'Zona no reconocida')) : null) : (prev.zoneId ?? null);
  if (kind === 'casa' && !zoneId) fail(400, 'Indica la zona para poder calcular los trayectos');
  const priceCents = b.priceCents !== undefined ? (b.priceCents === null || b.priceCents === '' ? null : Math.max(0, Math.round(Number(b.priceCents)) || 0)) : (prev.priceCents ?? null);
  const priceKind = ['hora', 'visita'].includes(b.priceKind ?? prev.priceKind) ? (b.priceKind ?? prev.priceKind) : 'visita';
  const tasks = (b.tasks ?? prev.tasks ?? []).filter((t) => taskById(t)).slice(0, 20);
  const txt = (k, max) => String(b[k] ?? prev[k] ?? '').slice(0, max);
  const shared = { ...(prev.shared || {}), ...(b.shared || {}) };
  for (const k of Object.keys(shared)) if (!['pets', 'products', 'notes'].includes(k)) delete shared[k]; else shared[k] = String(shared[k] || '').slice(0, 300);
  return { kind, name, zoneId: kind === 'personal' ? null : zoneId, contactName: txt('contactName', 60), address: kind === 'personal' ? '' : txt('address', 120), priceCents: kind === 'personal' ? null : priceCents, priceKind, tasks, notesPrivate: txt('notesPrivate', 1000), shared, schedule: cleanSchedule(b.schedule ?? prev.schedule) };
}
function homeOf(c) {
  const p = needPro(c);
  const h = (c.db.proHomes || []).find((x) => x.id === c.params.id && x.profileId === p.id);
  return { p, h: h || fail(404, 'Casa no encontrada') };
}
// Visitas de Chachat confirmadas que chocarían con una casa externa en las próximas semanas.
function homeConflicts(db, p, home, now, weeks = 8) {
  const from = localParts(now).date, to = addDays(from, weeks * 7);
  const out = [];
  for (const o of occurrences(home, from, to)) {
    for (const b of busyFor(db, p.id, o.date, { excludeHomeIds: [home.id], holds: false })) {
      if (b.kind === 'chachat' && b.start < o.start + o.dur && o.start < b.end) {
        const v = db.visits.find((x) => x.id === b.visitId);
        out.push({ date: o.date, start: b.start, end: b.end, visitId: b.visitId, requestId: v?.requestId, clientName: firstName(db, v?.clientId) });
      }
    }
  }
  return out;
}
function proHomeView(db, h, now) {
  const today = localParts(now).date;
  const next = occurrences(h, today, addDays(today, 70))[0] || null;
  const pays = h.payments || {};
  const pending = Object.entries(pays).filter(([d, x]) => x.status === 'pendiente' && d <= today).length;
  return { ...h, zone: zoneById(h.zoneId)?.name || null, next, pendingPayments: pending, freqLabel: FREQ_LABEL[h.schedule?.freq] };
}
route('GET', '/api/pro/homes', (c) => {
  const p = needPro(c);
  const ext = (c.db.proHomes || []).filter((h) => h.profileId === p.id && h.status !== 'archivada').map((h) => proHomeView(c.db, h, c.now));
  // Hogares de Chachat con los que trabaja ahora (zona y nombre de pila, nunca la dirección de otras casas).
  const today = localParts(c.now).date;
  const byClient = new Map();
  for (const v of c.db.visits.filter((x) => x.profileId === p.id && !x.historical && ACTIVE_VISIT.has(x.status) && x.date >= today).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start)) {
    if (byClient.has(v.clientId)) { byClient.get(v.clientId).upcoming++; continue; }
    const r = c.db.requests.find((x) => x.id === v.requestId);
    byClient.set(v.clientId, { clientId: v.clientId, name: firstName(c.db, v.clientId), place: placeOf(c.db, v.clientId, p.id), relationId: relId(v.clientId, p.id), zone: zoneById(r?.zoneId)?.name, requestId: r?.id, conversationId: r?.conversationId, next: { date: v.date, start: v.start, dur: v.dur, visitId: v.id }, upcoming: 1, recurring: (r?.slots?.length || versionOf(r).slots.length) > 1, note: (c.db.proNotes || []).find((n) => n.proUserId === c.user.id && n.clientId === v.clientId)?.text || '' });
  }
  for (const l of c.db.links || []) if (!l.endedAt && l.profileId === p.id && !byClient.has(l.clientId)) {
    byClient.set(l.clientId, { clientId: l.clientId, name: firstName(c.db, l.clientId), place: placeOf(c.db, l.clientId, p.id), relationId: relId(l.clientId, p.id), zone: zoneById(c.db.homes.find((h) => h.id === l.homeId)?.zoneId)?.name || null, conversationId: convOf(c.db, l.clientId, p.id)?.id, next: null, upcoming: 0, recurring: false, note: (c.db.proNotes || []).find((n) => n.proUserId === c.user.id && n.clientId === l.clientId)?.text || '' });
  }
  return { homes: ext.filter((h) => h.kind === 'casa'), personal: ext.filter((h) => h.kind === 'personal'), chachat: [...byClient.values()] };
});
route('POST', '/api/pro/homes', (c) => {
  const p = needPro(c);
  const h = { id: uid('ph'), profileId: p.id, proUserId: c.user.id, ...cleanHome(c.body), skips: [], payments: {}, status: 'activa', createdAt: c.now, invite: null };
  const conflicts = homeConflicts(c.db, p, h, c.now);
  if (conflicts.length && !c.body.force) fail(409, `Coincide con ${conflicts.length === 1 ? 'una visita de Chachat ya confirmada' : `${conflicts.length} visitas de Chachat ya confirmadas`}. No cancelamos nada: revisa las horas o guárdala igualmente.`, { code: 'home_conflicts', conflicts });
  (c.db.proHomes = c.db.proHomes || []).push(h);
  return { home: proHomeView(c.db, h, c.now), conflicts };
});
route('PUT', '/api/pro/homes/:id', (c) => {
  const { p, h } = homeOf(c);
  const next = { ...h, ...cleanHome(c.body, h) };
  // Cambiar el horario de una casa solo afecta de hoy en adelante: lo pasado no se reescribe.
  const conflicts = homeConflicts(c.db, p, next, c.now);
  if (conflicts.length && !c.body.force) fail(409, 'El nuevo horario coincide con visitas de Chachat ya confirmadas. No cancelamos nada: revísalas o guarda igualmente.', { code: 'home_conflicts', conflicts });
  Object.assign(h, next, { updatedAt: c.now });
  return { home: proHomeView(c.db, h, c.now), conflicts };
});
route('POST', '/api/pro/homes/:id/skip', (c) => {
  const { h } = homeOf(c);
  const d = String(c.body.date || '');
  if (!occursOn({ ...h, skips: [] }, d)) fail(400, 'Ese día no tenías esta casa');
  h.skips = c.body.undo ? h.skips.filter((x) => x !== d) : [...new Set([...(h.skips || []), d])];
  return { home: proHomeView(c.db, h, c.now) };
});
route('POST', '/api/pro/homes/:id/pause', (c) => {
  const { h } = homeOf(c);
  if (c.body.resume) { h.pausedFrom = null; h.pausedUntil = null; }
  else {
    const from = c.body.from || localParts(c.now).date;
    if (c.body.until && c.body.until < from) fail(400, 'La fecha de vuelta tiene que ser posterior');
    h.pausedFrom = from; h.pausedUntil = c.body.until || null;
  }
  return { home: proHomeView(c.db, h, c.now) };
});
route('POST', '/api/pro/homes/:id/end', (c) => {
  const { h } = homeOf(c);
  const today = localParts(c.now).date;
  const end = c.body.date || addDays(today, -1);
  if (end < h.schedule.startDate) h.status = 'archivada';
  else h.schedule.endDate = end;
  return { home: proHomeView(c.db, h, c.now) };
});
route('DELETE', '/api/pro/homes/:id', (c) => {
  const { h } = homeOf(c);
  h.status = 'archivada'; h.archivedAt = c.now; // se conserva para el historial de ingresos externos
  return { ok: true };
});
// Estado del pago de una casa externa: lo apunta la profesional; Chachat no cobra ni transfiere nada.
route('POST', '/api/pro/homes/:id/payment', (c) => {
  const { h } = homeOf(c);
  const d = String(c.body.date || '');
  if (!occursOn({ ...h, skips: [], pausedFrom: null }, d)) fail(400, 'Ese día no tenías esta casa');
  const status = PAY_STATES.includes(c.body.status) ? c.body.status : fail(400, 'Estado no válido');
  h.payments = { ...(h.payments || {}), [d]: { status, amountCents: c.body.amountCents != null ? Math.max(0, Math.round(Number(c.body.amountCents)) || 0) : (h.priceCents ?? null), at: c.now } };
  return { home: proHomeView(c.db, h, c.now) };
});
// Notas privadas de la profesional sobre un hogar de Chachat. El hogar nunca las ve.
route('PUT', '/api/pro/client-notes/:clientId', (c) => {
  needPro(c);
  const has = everLinked(c.db, c.params.clientId, c.db.profiles.find((p) => p.userId === c.user.id)?.id) || c.db.visits.some((v) => v.proUserId === c.user.id && v.clientId === c.params.clientId) || c.db.requests.some((r) => r.clientId === c.params.clientId && profileOf(c.db, r.profileId)?.userId === c.user.id);
  if (!has) fail(404, 'No trabajas con este hogar');
  c.db.proNotes = c.db.proNotes || [];
  const n = c.db.proNotes.find((x) => x.proUserId === c.user.id && x.clientId === c.params.clientId);
  const text = String(c.body.text || '').slice(0, 1000);
  if (n) Object.assign(n, { text, updatedAt: c.now }); else c.db.proNotes.push({ id: uid('pn'), proUserId: c.user.id, clientId: c.params.clientId, text, updatedAt: c.now });
  return { ok: true, text };
});

// Plan de un día: visitas de Chachat, casas externas y tiempo personal en orden, con el trayecto
// estimado y el tiempo libre entre una casa y la siguiente.
function dayPlan(db, p, date, now) {
  const items = [];
  for (const v of db.visits.filter((x) => x.profileId === p.id && x.date === date && !x.historical && !['cancelada', 'pausada'].includes(x.status))) {
    const r = db.requests.find((x) => x.id === v.requestId);
    const hm0 = db.homes.find((h) => h.id === v.homeId), where = hm0 && homeVisibleToPro(db, { id: v.proUserId }, hm0, now) ? { address: hm0.address, floor: hm0.floor || '', cp: hm0.cp || '' } : {};
    items.push({ kind: 'chachat', ...where, id: v.id, start: v.start, end: v.start + v.dur, dur: v.dur, status: v.status, zoneId: r?.zoneId || null, zone: zoneById(r?.zoneId)?.name || hm0?.town, name: firstName(db, v.clientId), place: placeOf(db, v.clientId, v.profileId), direct: !!v.direct, requestId: v.requestId, relationId: relId(v.clientId, v.profileId), conversationId: r?.conversationId, proCents: v.breakdown.proReceives, tasks: r?.tasks || [], ...(() => { const pl = planForVisit(db, v); return { firstTask: pl.first ? planItem(pl.first)?.name : null, todo: pl.tasks.map((t) => planItem(t)?.name).filter(Boolean) }; })() });
  }
  for (const h of (db.proHomes || []).filter((x) => x.profileId === p.id)) {
    const o = occursOn(h, date);
    if (!o) continue;
    const pay = h.payments?.[date] || null;
    const cents = h.priceCents == null ? null : h.priceKind === 'hora' ? Math.round(h.priceCents * o.dur / 60) : h.priceCents;
    items.push({ kind: h.kind === 'personal' ? 'personal' : 'externa', id: h.id, start: o.start, end: o.start + o.dur, dur: o.dur, zoneId: h.zoneId, zone: zoneById(h.zoneId)?.name, name: h.name, priceCents: cents, payment: pay?.status || (cents != null ? 'pendiente' : null), tasks: h.tasks });
  }
  for (const b of db.blocks.filter((x) => x.profileId === p.id && x.date === date)) items.push({ kind: 'bloqueo', id: b.id, start: b.start, end: b.end, dur: b.end - b.start, name: b.note || 'Tiempo bloqueado' });
  items.sort((a, b) => a.start - b.start);
  const nowP = localParts(now);
  let prev = null;
  for (const it of items) {
    const done = date < nowP.date || (date === nowP.date && it.end <= nowP.min) || ['completada', 'pendiente_cierre', 'no_realizada'].includes(it.status);
    const now_ = date === nowP.date && it.start <= nowP.min && nowP.min < it.end;
    it.state = it.status === 'en_curso' ? 'en_curso' : done && it.status === 'confirmada' ? 'sin_cerrar' : done ? 'hecha' : now_ && it.kind !== 'chachat' ? 'ahora' : 'pendiente';
    if (prev && it.kind !== 'bloqueo' && it.kind !== 'personal') {
      const gap = gapNeeded(p, prev.zoneId, it.zoneId);
      const free = it.start - prev.end;
      it.before = { travelMin: gap.travel, neededMin: gap.minutes, estimated: gap.estimated, freeMin: free - (gap.travel ?? 0), tight: free < gap.minutes, sameZone: prev.zoneId && prev.zoneId === it.zoneId };
    }
    if (it.kind !== 'bloqueo' && it.kind !== 'personal') prev = it;
  }
  const work = items.filter((i) => i.kind === 'chachat' || i.kind === 'externa');
  return {
    date, items, windows: windowsFor(p, date), exception: (p.exceptions || []).find((e) => e.date === date) || null,
    totals: { visits: work.length, minutes: work.reduce((a, i) => a + i.dur, 0), chachatCents: work.reduce((a, i) => a + (i.proCents || 0), 0), externalCents: work.reduce((a, i) => a + (i.priceCents || 0), 0) },
  };
}
const pendingFor = (db, p, date, now) => {
  const out = [];
  for (const r of db.requests.filter((x) => x.profileId === p.id && ['enviada', 'contrapropuesta'].includes(x.status))) {
    for (const s of versionOf(r).slots) if (s.date === date) {
      const chk = checkSlot(db, p, s, { now, tasks: r.tasks, ignoreNotice: true, zoneId: r.zoneId, excludeHomeIds: ownHomes(db, r.clientId, r.profileId) });
      out.push({ requestId: r.id, start: s.start, dur: s.dur, clientName: firstName(db, r.clientId), place: placeOf(db, r.clientId, r.profileId), zone: zoneById(r.zoneId)?.name, pendingWith: r.pendingWith, conversationId: r.conversationId || null, conflict: !chk.ok, reasons: chk.reasons });
    }
  }
  return out;
};
route('GET', '/api/pro/agenda/month', (c) => {
  const p = needPro(c);
  const month = /^\d{4}-\d{2}$/.test(c.query.month || '') ? c.query.month : localParts(c.now).date.slice(0, 7);
  const first = `${month}-01`;
  const days = [];
  const sum = { visits: 0, minutes: 0, chachatCents: 0, externalCents: 0, pending: 0 };
  for (let d = first; d.slice(0, 7) === month; d = addDays(d, 1)) {
    const plan = dayPlan(c.db, p, d, c.now);
    const pend = pendingFor(c.db, p, d, c.now).length;
    const ex = plan.exception;
    days.push({ date: d, visits: plan.totals.visits, minutes: plan.totals.minutes, pending: pend, blocked: plan.items.some((i) => i.kind === 'bloqueo' || i.kind === 'personal'), off: !!ex && !(ex.windows || []).length, works: plan.windows.length > 0 });
    for (const k of ['visits', 'minutes', 'chachatCents', 'externalCents']) sum[k] += plan.totals[k];
    sum.pending += pend;
  }
  return { month, days, summary: sum };
});

// ── Dinero de quien presta el servicio: lo que muestra sale del libro contable conciliado.
const EARN_STATE = { pendiente: 'pendiente', retenido: 'en_revision', disponible: 'disponible', anulado: 'anulado' };
function earnings(db, proUserId, now) {
  const rows = [];
  const totals = { previsto: 0, pendiente: 0, disponible: 0, transferido: 0, en_revision: 0, efectivo: 0, directo: 0, por_cobrar: 0 };
  for (const v of db.visits.filter((x) => x.proUserId === proUserId && !x.historical)) {
    const list = db.payouts.filter((x) => x.visitId === v.id);
    const r = db.requests.find((x) => x.id === v.requestId);
    const base = { visitId: v.id, requestId: v.requestId, date: v.date, start: v.start, dur: v.dur, clientName: firstName(db, v.clientId), place: placeOf(db, v.clientId, v.profileId), direct: !!v.direct, zone: zoneById(r?.zoneId)?.name };
    if (v.cash?.status === 'confirmado') {
      if (v.direct) { totals.directo += v.cash.cents; base.how = v.cash.how || 'efectivo'; }
      if (!v.direct || base.how === 'efectivo') totals.efectivo += v.cash.cents;
      rows.push({ ...base, kind: 'visita', gross: v.cash.cents, commission: 0, acquisition: 0, fees: 0, adjustments: [], amount: v.cash.cents, state: 'efectivo' });
      continue;
    }
    if (!list.length) {
      let state = null;
      if (v.status === 'confirmada' || v.status === 'en_curso') state = 'previsto';
      else if (v.direct && ['pendiente_cierre', 'completada'].includes(v.status)) { state = 'por_cobrar'; totals.por_cobrar += v.breakdown.proReceives; if (v.cash?.status === 'declarado') base.said = v.cash.cents; }
      else if (v.status === 'pendiente_cierre' || v.status === 'incidencia') state = 'pendiente_cobro';
      if (!state) continue;
      if (state === 'previsto') totals.previsto += v.breakdown.proReceives;
      rows.push({ ...base, kind: 'visita', gross: v.breakdown.service, commission: v.breakdown.commission, acquisition: v.breakdown.acquisition, fees: v.breakdown.commissionTotal, adjustments: [], amount: v.breakdown.proReceives, state, estimated: true });
      continue;
    }
    for (const po of list) {
      const state = EARN_STATE[po.status] || po.status;
      if (totals[state] != null) totals[state] += po.amountCents;
      rows.push({ ...base, kind: po.kind || 'visita', gross: po.grossCents, commission: po.commissionCents ?? po.feesCents, acquisition: po.acquisitionCents || 0, fees: po.feesCents, adjustments: po.adjustments || [], amount: po.amountCents, state, availableAt: po.availableAt, payout: { id: po.id, status: po.status, availableAt: po.availableAt } });
    }
  }
  const bal = proBalances(db, proUserId);
  totals.pendiente = bal.pending; totals.disponible = bal.withdrawable; totals.en_revision = bal.held;
  totals.transferido = (db.withdrawals || []).filter((w) => w.proUserId === proUserId && ['enviada', 'confirmada'].includes(w.status)).reduce((a, w) => a + w.netCents, 0);
  rows.sort((a, b) => b.date.localeCompare(a.date) || b.start - a.start);
  return { rows, totals, balances: bal };
}
route('GET', '/api/pro/earnings', (c) => {
  needPro(c);
  const e = earnings(c.db, c.user.id, c.now);
  const from = c.query.from, to = c.query.to;
  if (from || to) e.rows = e.rows.filter((r) => (!from || r.date >= from) && (!to || r.date <= to));
  return e;
});
const MOVE_LABEL = { cobro: 'Servicio cobrado', liberacion: 'Pasa a disponible', retencion: 'Retenido por incidencia', liberacion_retencion: 'Incidencia resuelta', devolucion: 'Devolución al cliente', cobro_cancelacion: 'Compensación por cancelación', anulacion_cobro: 'Cobro anulado por cancelación', retirada: 'Retirada a tu banco', retirada_devuelta: 'Transferencia devuelta', compensacion: 'Compensación de Chachat', ajuste: 'Ajuste' };
route('GET', '/api/pro/balance', (c) => {
  needPro(c);
  const e = earnings(c.db, c.user.id, c.now);
  const t = activeTariff(c.db, c.now);
  const mine = (c.db.ledger || []).filter((x) => x.account.startsWith(`pro:${c.user.id}:`));
  const byTx = {};
  for (const x of mine) { const k = x.txId; (byTx[k] ||= { txId: k, at: x.at, kind: x.kind, label: MOVE_LABEL[x.kind] || x.kind, memo: x.memo, refs: x.refs, lines: [] }).lines.push({ account: x.account.split(':')[2], cents: -x.cents }); }
  const movements = Object.values(byTx).sort((a, b) => b.at - a.at).slice(0, 200);
  const acct = payoutAccountOf(c.db, c.user.id);
  return {
    balances: e.balances, totals: e.totals, upcomingCents: e.totals.previsto, movements, rows: e.rows.slice(0, 100),
    withdrawals: (c.db.withdrawals || []).filter((w) => w.proUserId === c.user.id).sort((a, b) => b.createdAt - a.createdAt),
    account: acct ? publicAccount(acct) : null, payouts: t.params.payouts, provider: prov(c.db).name,
    explain: { pending: `Servicios hechos y cobrados que esperan el periodo de seguridad (${t.params.schedule.holdHours} h desde que terminas) o la resolución de una incidencia.`, available: 'Dinero que puedes transferir ya a tu banco.', upcoming: 'Lo que recibirás por visitas futuras ya confirmadas (estimado).' },
  };
});
// Cuenta de cobro. Con el proveedor simulado solo se guarda el IBAN enmascarado y se marca
// como verificación simulada. Con un proveedor real, el alta (identidad, IBAN) la hace el
// proveedor en su propio formulario y Chachat solo guarda su estado.
const ibanValid = (iban) => {
  const s = String(iban || '').replace(/\s+/g, '').toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{10,30}$/.test(s)) return null;
  const re = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (ch) => String(ch.charCodeAt(0) - 55));
  let m = 0;
  for (const d of re) m = (m * 10 + Number(d)) % 97;
  return m === 1 ? s : null;
};
const publicAccount = (a) => ({ status: a.status, holderName: a.holderName, ibanMasked: a.ibanLast4 ? `${a.country} •••• ${a.ibanLast4}` : null, simulated: !!a.simulated, requirements: a.requirements || [], updatedAt: a.updatedAt, history: a.history || [] });
route('GET', '/api/pro/payout-account', (c) => {
  needPro(c);
  const a = payoutAccountOf(c.db, c.user.id);
  return { account: a ? publicAccount(a) : null, provider: prov(c.db).name, needs: ['Nombre y apellidos del titular (debe ser tu nombre: no se puede cobrar en cuentas de terceros)', 'IBAN de una cuenta a tu nombre', 'Con el proveedor real: documento de identidad, fecha de nacimiento, dirección y datos fiscales, que se envían directamente al proveedor'] };
});
route('POST', '/api/pro/payout-account', (c) => {
  const p = needPro(c);
  if (prov(c.db).name !== 'simulado') fail(409, 'El alta de cobros se completa en el formulario seguro del proveedor de pagos', { code: 'provider_onboarding' });
  if (!demoAllowed()) fail(503, 'El alta de cuentas de cobro está pendiente de activar con el proveedor de pagos.');
  const holder = String(c.body.holderName || '').trim();
  if (holder.length < 4) fail(400, 'Escribe el nombre completo del titular', { field: 'holderName' });
  const iban = ibanValid(c.body.iban) || fail(400, 'El IBAN no es válido. Revisa que esté completo', { field: 'iban' });
  if (!c.body.ownAccount) fail(400, 'Confirma que la cuenta está a tu nombre', { field: 'ownAccount' });
  c.db.payoutAccounts = c.db.payoutAccounts || [];
  let a = payoutAccountOf(c.db, c.user.id);
  if (!a) { a = { id: uid('pa'), userId: c.user.id, providerRef: uid('acct_sim'), history: [] }; c.db.payoutAccounts.push(a); }
  Object.assign(a, { holderName: holder, country: iban.slice(0, 2), ibanLast4: iban.slice(-4), status: 'verificada', simulated: true, requirements: [], updatedAt: c.now });
  a.history.push({ at: c.now, status: 'verificada', note: 'Verificación simulada (sin proveedor real)' });
  syncPayoutVerification(c.db, a);
  p.verifications.simulated = true;
  return { account: publicAccount(a), missing: missingForPublish(p) };
});
// Retirada de saldo: idempotente, nunca por encima de lo disponible ni dos veces el mismo dinero.
route('POST', '/api/pro/withdrawals', (c) => {
  needPro(c);
  const u = c.user;
  const key = c.body.idempotencyKey ? `${u.id}:wd:${c.body.idempotencyKey}` : null;
  if (key && c.db.idempotency[key]) { const w0 = c.db.withdrawals.find((w) => w.id === c.db.idempotency[key]); if (w0) return { withdrawal: w0, duplicate: true }; }
  const acct = payoutAccountOf(c.db, u.id);
  if (!acct || acct.status !== 'verificada') fail(409, 'Configura y verifica tu cuenta bancaria antes de retirar', { code: 'payout_account' });
  const t = activeTariff(c.db, c.now);
  const method = c.body.method === 'instant' ? 'instant' : 'standard';
  if (method === 'instant' && !t.params.payouts.instantEnabled) fail(409, 'La transferencia instantánea no está disponible');
  const bal = proBalances(c.db, u.id);
  const amount = Math.round(Number(c.body.amountCents));
  if (!(amount > 0)) fail(400, 'Indica cuánto quieres retirar');
  if (amount > bal.withdrawable) fail(409, `Solo puedes retirar hasta ${fmtMoney(bal.withdrawable)}`, { code: 'insufficient' });
  if (amount < t.params.payouts.minWithdrawalCents) fail(400, `La retirada mínima es de ${fmtMoney(t.params.payouts.minWithdrawalCents)}`);
  const q = payoutQuote(t.params, amount, method);
  if (q.netCents <= 0) fail(400, 'El importe no cubre el coste de la transferencia');
  if (c.body.preview) return { quote: { ...q, account: publicAccount(acct) } };
  if (!c.body.confirm) fail(400, 'Confirma la retirada');
  const w = { id: uid('wd'), ref: ref('RET'), proUserId: u.id, amountCents: amount, feeCents: q.feeCents, netCents: q.netCents, method, ibanMasked: `${acct.country} •••• ${acct.ibanLast4}`, status: 'solicitada', idemKey: key, createdAt: c.now, history: [{ status: 'solicitada', at: c.now }], estimate: q.label };
  c.db.withdrawals = c.db.withdrawals || [];
  c.db.withdrawals.push(w);
  if (key) c.db.idempotency[key] = w.id;
  post(c.db, { key: `withdraw:${w.id}`, at: c.now, kind: 'retirada', memo: `Retirada ${w.ref}`, refs: { proUserId: u.id, withdrawalId: w.id }, lines: [{ account: `pro:${u.id}:available`, cents: amount }, { account: 'cash:provider', cents: -q.netCents }, { account: 'rev:payout_fee', cents: -q.feeCents }] });
  const res = prov(c.db).payout(c.now, { amountCents: q.netCents, ibanLast4: acct.ibanLast4, method, idemKey: `payout:${w.id}` });
  w.providerRef = res.id; w.status = 'enviada'; w.history.push({ status: 'procesando', at: c.now }, { status: 'enviada', at: c.now });
  return { withdrawal: w, balances: proBalances(c.db, u.id) };
});
route('GET', '/api/pro/withdrawals/:id', (c) => {
  needPro(c);
  const w = (c.db.withdrawals || []).find((x) => x.id === c.params.id && x.proUserId === c.user.id) || fail(404, 'Retirada no encontrada');
  return { withdrawal: w };
});

// ── Mi nivel en Chachat
route('GET', '/api/pro/level', (c) => {
  const p = needPro(c);
  const li = refreshLevel(c.db, p, c.now);
  const params = li.tariff.params;
  const cur = params.levels[li.level];
  const nxt = li.next ? params.levels[li.next] : null;
  const avgVisit = (() => {
    const mine = c.db.visits.filter((v) => v.profileId === p.id && v.status === 'completada' && !v.historical);
    return mine.length ? Math.round(mine.reduce((a, v) => a + (v.breakdown.service || v.breakdown.base), 0) / mine.length) : Math.round((p.rateCents * Math.max(p.minDurationMin, 120)) / 60);
  })();
  const monthVisits = Math.max(4, c.db.visits.filter((v) => v.profileId === p.id && v.status === 'completada' && !v.historical && c.now - (v.completedAt || 0) < 30 * 86400000).length);
  const saving = nxt ? Math.round((avgVisit * (cur.commissionPct - nxt.commissionPct)) / 100) : 0;
  return {
    level: li.level, label: LEVEL_LABEL[li.level], computed: li.computed, override: li.override, next: li.next, nextLabel: li.next ? LEVEL_LABEL[li.next] : null,
    commissionPct: cur.commissionPct, acquisitionPct: cur.acquisitionPct, nextCommissionPct: nxt?.commissionPct ?? null, nextAcquisitionPct: nxt?.acquisitionPct ?? null,
    stats: li.stats, pending: li.pending, history: p.levelHistory || [], tariff: { version: li.tariff.version, name: li.tariff.name, scenario: li.tariff.scenario },
    levels: LEVELS.map((l) => ({ id: l, label: LEVEL_LABEL[l], commissionPct: params.levels[l].commissionPct, acquisitionPct: params.levels[l].acquisitionPct, rules: params.levelRules[l] || null })),
    savings: { avgVisitCents: avgVisit, perVisitCents: saving, perMonthCents: saving * monthVisits, monthVisits, acquisitionSavingPerNewClientCents: nxt ? Math.round((avgVisit * (cur.acquisitionPct - nxt.acquisitionPct)) / 100) : 0 },
    benefits: ['Cuanto más repites con tus clientes, menos comisión pagas: la de captación solo se cobra una vez por cliente.', 'Las nuevas reservas usan siempre tu nivel del momento de la solicitud.', 'Las incidencias solo cuentan si soporte las confirma tras escuchar a las dos partes. Nunca te obligamos a aceptar encargos.'],
    appeal: (c.db.tickets || []).filter((t) => t.userId === c.user.id && t.topic === 'nivel').map((t) => ({ ref: t.ref, status: t.status, at: t.createdAt })),
  };
});
route('POST', '/api/pro/level/appeal', (c) => {
  needPro(c);
  const text = String(c.body.text || '').trim();
  if (text.length < 10) fail(400, 'Cuéntanos qué quieres que revisemos (mínimo 10 caracteres)');
  const t = { id: uid('tk'), ref: ref('SOP'), topic: 'nivel', message: text.slice(0, 2000), replyTo: c.user.contact, userId: c.user.id, status: 'abierta', createdAt: c.now, history: [{ status: 'abierta', at: c.now }], notes: [] };
  c.db.tickets.push(t);
  return { ticket: { ref: t.ref, status: t.status } };
});
// Calculadora transparente: cuánto recibe quien presta el servicio con una tarifa antes de publicarla.
route('POST', '/api/pro/calculator', (c) => {
  const p = needPro(c);
  const t = activeTariff(c.db, c.now);
  const rate = Math.round(Number(c.body.rateCents) || p.rateCents);
  const dur = Math.round(Number(c.body.durMin) || Math.max(p.minDurationMin, 120));
  const level = p.level || 'bronce';
  const mk = (first) => quote(t.params, { rateCents: rate, durMin: dur, level, first, minBookingCents: Number(c.body.minBookingCents) || p.minBookingCents || 0 });
  const a = mk(true), b = mk(false);
  return { rateCents: rate, durMin: dur, level, levelLabel: LEVEL_LABEL[level], firstVisit: a, repeatVisit: b, tariff: { version: t.version, name: t.name, scenario: t.scenario } };
});
// Resúmenes y documentos (justificantes: no son facturas fiscales).
route('GET', '/api/pro/statement', (c) => {
  needPro(c);
  const period = String(c.query.period || localParts(c.now).date.slice(0, 7));
  const inP = (ms) => localParts(ms).date.startsWith(period);
  const mine = (c.db.ledger || []).filter((x) => x.refs.proUserId === c.user.id && inP(x.at));
  const services = c.db.payouts.filter((po) => po.proUserId === c.user.id && c.db.ledger.some((x) => x.refs.paymentId === po.paymentId && (x.kind === 'cobro' || x.kind === 'cobro_cancelacion') && inP(x.at)));
  const gross = services.reduce((a, po) => a + po.grossCents, 0);
  const commission = services.reduce((a, po) => a + (po.commissionCents ?? po.feesCents), 0);
  const acquisition = services.reduce((a, po) => a + (po.acquisitionCents || 0), 0);
  const refunds = mine.filter((x) => x.kind === 'devolucion' && x.account.startsWith(`pro:${c.user.id}`)).reduce((a, x) => a + x.cents, 0);
  const withdrawals = (c.db.withdrawals || []).filter((w) => w.proUserId === c.user.id && inP(w.createdAt));
  const out = {
    period, issuer: CONFIG.brand.issuer, proName: c.user.name, services: services.map((po) => { const v = c.db.visits.find((x) => x.id === po.visitId); return { date: v?.date, kind: po.kind, gross: po.grossCents, commission: po.commissionCents ?? po.feesCents, acquisition: po.acquisitionCents || 0, net: po.amountCents }; }),
    totals: { gross, commission, acquisition, commissionTotal: services.reduce((a, po) => a + po.feesCents, 0), refunds, net: services.reduce((a, po) => a + po.amountCents, 0), withdrawn: withdrawals.filter((w) => ['enviada', 'confirmada'].includes(w.status)).reduce((a, w) => a + w.netCents, 0), withdrawalFees: withdrawals.reduce((a, w) => a + w.feeCents, 0) },
    withdrawals, notice: 'Resumen informativo. No es una factura. Las facturas de las comisiones de Chachat se emitirán cuando estén definidos el emisor y el tratamiento fiscal aplicable.',
  };
  if (c.query.format === 'pdf') {
    const ext = (c.db.proHomes || []).filter((h) => h.proUserId === c.user.id).reduce((a, h) => a + Object.entries(h.payments || {}).filter(([d, x]) => d.startsWith(period) && x.status === 'pagado').reduce((s, [, x]) => s + (x.amountCents || 0), 0), 0);
    const monthLabel = new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${period}-01T12:00:00Z`));
    return { __raw: statementPdf(out, { monthLabel, externalCents: ext }), type: 'application/pdf', filename: `resumen-${period}.pdf` };
  }
  if (c.query.format === 'csv') return { __raw: utf8(toCsv([['Fecha', 'Tipo', 'Servicio', 'Comisión', 'Captación', 'Recibes'], ...out.services.map((s) => [s.date, s.kind, cents(s.gross), cents(s.commission), cents(s.acquisition), cents(s.net)]), [], ['Total', '', cents(gross), cents(commission), cents(acquisition), cents(out.totals.net)]])), type: 'text/csv; charset=utf-8', filename: `resumen-${period}.csv` };
  return { statement: out };
}, { allowQueryToken: true });
const cents = (n) => (Math.round(n || 0) / 100).toFixed(2).replace('.', ',');
const toCsv = (rows) => '\ufeff' + rows.map((r) => r.map((x) => { const v = String(x ?? ''); return /[;"\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v; }).join(';')).join('\r\n');
route('GET', '/api/pro/reputation', (c) => {
  const p = needPro(c);
  const st = stats(c.db, p.id);
  const reviews = c.db.reviews.filter((r) => r.profileId === p.id).sort((a, b) => b.at - a.at).map((r) => ({ ...reviewView(r), hidden: !!r.hidden }));
  const byMonth = {};
  for (const v of c.db.visits.filter((x) => x.profileId === p.id && x.status === 'completada')) {
    const k = v.date.slice(0, 7);
    byMonth[k] = byMonth[k] || { visits: 0, hh: new Set() };
    byMonth[k].visits++; byMonth[k].hh.add(v.clientId);
  }
  const months = Object.keys(byMonth).sort().slice(-6).map((k) => ({ month: k, visits: byMonth[k].visits, households: byMonth[k].hh.size }));
  const tips = [];
  if (!(p.gallery || []).some((g) => g.src)) tips.push('Sube dos o tres fotos de trabajos terminados (sin personas ni objetos personales): ayudan a confiar antes de abrir la puerta.');
  if ((p.howIWork || '').length < 60) tips.push('Cuenta en «Así trabajo» qué haces al llegar y cómo decides el orden. Por ejemplo: «Empiezo por la estancia que más te preocupa».');
  if (!p.photo) tips.push('Sube un retrato con luz natural. Si prefieres no hacerlo, mostraremos tus iniciales.');
  return { stats: st, reviews, months, tips, card: publicProfile(c.db, p) };
});

// ── Relación estable (continuidad)
function weeklyMinutes(terms) {
  return Object.values(terms.days || {}).reduce((a, d) => a + Math.max(0, (d.end || 0) - (d.start || 0)), 0);
}
function contView(db, user, ct) {
  const p = profileOf(db, ct.profileId);
  const role = ct.clientId === user.id ? 'client' : ct.proUserId === user.id ? 'pro' : 'support';
  return { ...ct, role, profile: publicProfile(db, p), clientName: firstName(db, ct.clientId), versions: ct.versions.map((v) => ({ ...v, weeklyMinutes: weeklyMinutes(v.terms) })), current: ct.versions[ct.versions.length - 1].v };
}
const contFor = (c) => {
  const u = needUser(c);
  const ct = c.db.continuity.find((x) => x.id === c.params.id) || fail(404, 'Propuesta no encontrada');
  if (ct.clientId !== u.id && ct.proUserId !== u.id && !u.roles.includes('support')) fail(403, 'No tienes acceso');
  return ct;
};
function validTerms(t) {
  if (!t || !t.startDate) fail(400, 'Indica la fecha de incorporación');
  const days = Object.entries(t.days || {}).filter(([, d]) => d && d.end > d.start);
  if (!days.length) fail(400, 'Elige al menos un día con horario');
  return { startDate: t.startDate, days: Object.fromEntries(days), tasks: t.tasks || ['habitual'], durationMonths: Number(t.durationMonths) || null, payCents: Number(t.payCents) || 0, payUnit: t.payUnit === 'mes' ? 'mes' : 'hora', flexible: !!t.flexible, notes: String(t.notes || '').slice(0, 600), zoneId: t.zoneId };
}
route('POST', '/api/continuity', (c) => {
  const u = needUser(c);
  const p = profileOf(c.db, c.body.profileId) || fail(404, 'Perfil no encontrado');
  if (!p.acceptsStable) fail(409, `${p.firstName} no está abierta a relaciones estables por ahora`);
  const terms = validTerms(c.body.terms);
  const conv = ensureConversation(c.db, c.now, u.id, p);
  const ct = { id: uid('ct'), ref: ref('EST'), clientId: u.id, proUserId: p.userId, profileId: p.id, conversationId: conv.id, versions: [{ v: 1, terms, by: 'client', at: c.now, comment: String(c.body.comment || '') }], agreements: {}, comments: [], status: 'en_revision', history: [{ status: 'en_revision', at: c.now, by: 'client' }], createdAt: c.now, charges: 0 };
  c.db.continuity.push(ct);
  sysMessage(c.db, c.now, conv.id, `Propuesta de condiciones v1 · ${weeklyMinutes(terms) / 60} h semanales`);
  notify(c.db, c.now, p.userId, `${u.name.split(' ')[0]} te envía una propuesta de relación estable (${weeklyMinutes(terms) / 60} h/semana)`, `/continuidad/${ct.id}`, { kind: 'action', group: ct.id });
  return { continuity: contView(c.db, u, ct) };
});
route('GET', '/api/continuity', (c) => {
  const u = needUser(c);
  return { list: c.db.continuity.filter((x) => x.clientId === u.id || x.proUserId === u.id).map((x) => contView(c.db, u, x)) };
});
route('GET', '/api/continuity/:id', (c) => ({ continuity: contView(c.db, c.user, contFor(c)) }));
route('POST', '/api/continuity/:id/versions', (c) => {
  const ct = contFor(c);
  if (ct.status === 'pendiente_formalizacion') fail(409, 'Ya está acordada. Para cambiarla, vuelve a la conversación.');
  const role = ct.clientId === c.user.id ? 'client' : 'pro';
  const terms = validTerms(c.body.terms);
  const v = ct.versions.length + 1;
  ct.versions.push({ v, terms, by: role, at: c.now, comment: String(c.body.comment || '').slice(0, 400) });
  ct.agreements = {};
  ct.status = 'en_revision';
  ct.history.push({ status: 'nueva_version', at: c.now, by: role, note: `v${v}` });
  sysMessage(c.db, c.now, ct.conversationId, `Nueva versión de la propuesta de condiciones (v${v}) · ${weeklyMinutes(terms) / 60} h semanales${c.body.comment ? ` · «${String(c.body.comment).slice(0, 120)}»` : ''}`);
  notify(c.db, c.now, role === 'client' ? ct.proUserId : ct.clientId, `Nueva versión (v${v}) de la propuesta de condiciones · ${weeklyMinutes(terms) / 60} h semanales`, `/continuidad/${ct.id}`, { kind: 'action', group: ct.id });
  return { continuity: contView(c.db, c.user, ct) };
});
route('POST', '/api/continuity/:id/comment', (c) => {
  const ct = contFor(c);
  const role = ct.clientId === c.user.id ? 'client' : 'pro';
  ct.comments.push({ by: role, text: String(c.body.text || '').slice(0, 600), point: String(c.body.point || ''), v: ct.versions.length, at: c.now });
  ct.agreements = {};
  ct.history.push({ status: 'revisar_punto', at: c.now, by: role, note: c.body.point || '' });
  notify(c.db, c.now, role === 'client' ? ct.proUserId : ct.clientId, `Quieren revisar un punto de la propuesta${c.body.point ? `: ${c.body.point}` : ''}`, `/continuidad/${ct.id}`, { kind: 'action', group: ct.id });
  return { continuity: contView(c.db, c.user, ct) };
});
route('POST', '/api/continuity/:id/agree', (c) => {
  const ct = contFor(c);
  const role = ct.clientId === c.user.id ? 'client' : 'pro';
  const current = ct.versions.length;
  if (Number(c.body.version) !== current) fail(409, 'Hay una versión más reciente. Revísala antes de dar tu acuerdo.');
  ct.agreements[role] = current;
  ct.history.push({ status: 'de_acuerdo', at: c.now, by: role, note: `v${current}` });
  if (ct.agreements.client === current && ct.agreements.pro === current) {
    ct.status = 'pendiente_formalizacion';
    ct.history.push({ status: 'pendiente_formalizacion', at: c.now, by: 'sistema' });
    sysMessage(c.db, c.now, ct.conversationId, `Acuerdo preliminar v${current} aceptado por ambas partes. Pendiente de formalización: no se ha firmado ningún contrato ni se ha cobrado nada.`);
  }
  notify(c.db, c.now, role === 'client' ? ct.proUserId : ct.clientId, `${role === 'client' ? firstName(c.db, ct.clientId) : profileOf(c.db, ct.profileId).firstName} está de acuerdo con la propuesta v${current}`, `/continuidad/${ct.id}`, { group: ct.id });
  return { continuity: contView(c.db, c.user, ct) };
});
route('GET', '/api/continuity/:id/summary', (c) => {
  const ct = contFor(c);
  const v = ct.versions[ct.versions.length - 1];
  const p = profileOf(c.db, ct.profileId);
  const rows = Object.entries(v.terms.days).map(([d, x]) => `<tr><td>${['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'][d]}</td><td>${fmtTime(x.start)}–${fmtTime(x.end)}</td></tr>`).join('');
  const html = `<!doctype html><meta charset="utf-8"><title>BORRADOR · Propuesta de condiciones ${ct.ref}</title><style>body{font-family:system-ui;max-width:640px;margin:40px auto;color:#32152A}h1{color:#C2185B}.b{border:3px solid #C2185B;color:#C2185B;padding:6px 12px;display:inline-block;font-weight:800;transform:rotate(-3deg)}td{padding:4px 12px;border-bottom:1px solid #eee}</style><p class="b">BORRADOR · SIN VALOR CONTRACTUAL</p><h1>Propuesta de condiciones · v${v.v}</h1><p>Referencia ${ct.ref} · ${CONFIG.brand.name} (${CONFIG.demo.label})</p><p><b>Partes:</b> ${firstName(c.db, ct.clientId)} (hogar) y ${proName(p)} (profesional)</p><p><b>Incorporación:</b> ${fmtDateLong(v.terms.startDate)}</p><table>${rows}</table><p><b>Horas semanales:</b> ${weeklyMinutes(v.terms) / 60} h</p><p><b>Tareas:</b> ${v.terms.tasks.map((t) => taskById(t)?.name).join(', ')}</p><p><b>Remuneración propuesta:</b> ${fmtMoney(v.terms.payCents)} por ${v.terms.payUnit}</p><p><b>Flexibilidad:</b> ${v.terms.flexible ? 'Sí' : 'No'}</p><p><b>Estado:</b> ${ct.status === 'pendiente_formalizacion' ? 'Acuerdo preliminar · Pendiente de formalización' : 'En revisión'}</p><p style="color:#6b4a5f">Este documento es un resumen preliminar. No sustituye a un contrato ni a los trámites que correspondan según el país y el modelo de relación, que están pendientes de definir.</p>`;
  return { __raw: utf8(html), type: 'text/html; charset=utf-8', filename: `borrador-${ct.ref}.html` };
}, { allowQueryToken: true });

// ── Operaciones (soporte)
route('GET', '/api/admin/queues', (c) => {
  const u = needSupport(c);
  const db = c.db;
  const can = (p) => staffCan(u, p);
  return {
    role: u.staffRole || 'support',
    perms: STAFF_PERMS[u.staffRole || 'support'],
    tickets: can('tickets') ? db.tickets.filter((t) => t.status !== 'cerrada').slice(-50).reverse() : [],
    incidents: !can('incidents') ? [] : db.incidents.filter((i) => i.status !== 'resuelta').map((i) => ({ id: i.id, ref: i.ref, status: i.status, reason: i.reason, assignee: i.assignee, createdAt: i.createdAt, unsafe: i.unsafe, auto: !!i.auto })),
    verifications: !can('verify') ? [] : db.profiles.filter((p) => ['en_revision', 'pendiente'].includes(p.verifications.identity) && p.status !== 'draft').map((p) => ({ id: p.id, name: proName(p), identity: p.verifications.identity })),
    reports: can('moderate') ? db.reports.filter((r) => r.status === 'abierta') : [],
    failedPayments: !can('payments') ? [] : db.payments.filter((p) => ['fallido', 'requiere_accion'].includes(p.status) || p.checking).map(payView),
    refunds: can('payments') ? db.payments.filter((p) => p.refundedCents > 0).map(payView) : [],
    captured: can('payments') ? db.payments.filter((p) => p.status === 'cobrado').map(payView) : [],
    audit: can('*') ? db.audit.slice(-30).reverse() : db.audit.filter((a) => a.operator === u.id).slice(-30).reverse(),
  };
});
route('GET', '/api/admin/search', (c) => {
  needSupport(c);
  const q = String(c.query.q || '').trim().toUpperCase();
  const db = c.db;
  const hits = [];
  for (const r of db.requests) if (r.ref === q || r.id === c.query.q) hits.push({ kind: 'solicitud', id: r.id, ref: r.ref, status: r.status });
  for (const i of db.incidents) if (i.ref === q) hits.push({ kind: 'incidencia', id: i.id, ref: i.ref, status: i.status });
  for (const rc of db.receipts) if (rc.ref.toUpperCase() === q) hits.push({ kind: 'recibo', id: rc.id, ref: rc.ref, status: rc.status });
  for (const p of db.payments) if (p.ref === q) hits.push({ kind: 'pago', id: p.id, ref: p.ref, status: p.status });
  const qn = String(c.query.q || '').trim().toLowerCase();
  if (qn.length >= 3) for (const p of db.profiles) if (`${p.firstName} ${p.lastInitial}`.toLowerCase().includes(qn) || p.id === c.query.q) hits.push({ kind: 'profesional', id: p.id, ref: `${p.firstName} ${p.lastInitial}.`, status: p.status, level: p.level || 'bronce', levelOverride: p.levelOverride?.level || null });
  return { hits: hits.slice(0, 30) };
});
route('GET', '/api/admin/incidents/:id', (c) => {
  needStaff(c, 'incidents');
  const i = c.db.incidents.find((x) => x.id === c.params.id) || fail(404, 'No encontrada');
  const v = i.visitId ? c.db.visits.find((x) => x.id === i.visitId) : null;
  const pay = v?.paymentId ? c.db.payments.find((p) => p.id === v.paymentId) : null;
  return { incident: incidentView(i, c.user), reporter: userOf(c.db, i.reporterId)?.name || 'Sistema', visit: v ? { id: v.id, date: v.date, start: v.start, dur: v.dur, status: v.status, events: v.events, total: v.breakdown.total } : null, payment: pay ? payView(pay) : null, access: (i.access || []).map((a) => ({ what: a.what, at: a.at, by: a.byName, reason: a.reason })) };
});
route('POST', '/api/admin/incidents/:id/access', (c) => {
  needStaff(c, 'incidents');
  const i = c.db.incidents.find((x) => x.id === c.params.id) || fail(404, 'No encontrada');
  const reason = String(c.body.reason || '').trim();
  if (reason.length < 10) fail(400, 'Justifica el acceso (mínimo 10 caracteres)');
  i.access = i.access || [];
  i.access.push({ what: c.body.what, at: c.now, by: c.user.id, byName: c.user.name, reason });
  audit(c, `acceso_${c.body.what}`, i.ref, reason, 'concedido');
  const r = i.requestId && c.db.requests.find((x) => x.id === i.requestId);
  if (c.body.what === 'conversation' && r) return { messages: c.db.messages.filter((m) => m.convId === r.conversationId).slice(-30) };
  if (c.body.what === 'address' && r) { const h = c.db.homes.find((x) => x.id === r.homeId); return { address: h ? `${[h.address, h.floor].filter(Boolean).join(', ')} (${zoneById(h.zoneId)?.name})` : null }; }
  return {};
});
route('POST', '/api/admin/incidents/:id/update', (c) => {
  needStaff(c, 'incidents');
  const i = c.db.incidents.find((x) => x.id === c.params.id) || fail(404, 'No encontrada');
  const reason = String(c.body.reason || '').trim();
  if (!reason) fail(400, 'Indica el motivo de la decisión');
  if (c.body.assign) i.assignee = c.user.name;
  if (c.body.status) { i.status = c.body.status; i.history.push({ status: c.body.status, at: c.now, by: c.user.id, note: reason }); }
  if (c.body.message) i.messages.push({ by: 'soporte', text: String(c.body.message).slice(0, 1000), at: c.now });
  audit(c, c.body.assign ? 'asignar' : `estado_${c.body.status || 'mensaje'}`, i.ref, reason, 'ok');
  if (i.reporterId !== 'sistema') notify(c.db, c.now, i.reporterId, `Tu incidencia ${i.ref} está ${String(i.status).replace('_', ' ')}`, `/ayuda/${i.id}`, { group: i.id });
  return { incident: incidentView(i, c.user) };
});
route('POST', '/api/admin/payments/:id/refund', (c) => {
  needStaff(c, 'refunds');
  const p = c.db.payments.find((x) => x.id === c.params.id) || fail(404, 'Pago no encontrado');
  const reason = String(c.body.reason || '').trim();
  if (!c.body.confirm) fail(400, 'Confirma la devolución');
  if (!reason) fail(400, 'Indica el motivo');
  if (!['cobrado', 'reembolsado_parcial'].includes(p.status)) fail(409, 'Solo se puede devolver un pago cobrado');
  const amount = Math.round(Number(c.body.amountCents));
  refundPayment(c.db, c.now, p, amount, { reason, by: c.user.id });
  audit(c, 'reembolso', p.ref, reason, `${fmtMoney(amount)} · estado ${p.status}`);
  const rc = c.db.receipts.find((x) => x.paymentId === p.id);
  notify(c.db, c.now, p.userId, `Hemos solicitado la devolución de ${fmtMoney(amount)} (${p.ref}). Suele tardar de 3 a 8 días hábiles en verse en tu banco.`, rc ? `/cuenta/pagos/${rc.id}` : '/cuenta', { group: p.requestId });
  return { payment: payView(p) };
});

// Resolución económica de una incidencia. Cada decisión queda auditada y contabilizada.
route('POST', '/api/admin/incidents/:id/resolve', (c) => {
  needStaff(c, 'incidents');
  const i = c.db.incidents.find((x) => x.id === c.params.id) || fail(404, 'No encontrada');
  if (i.status === 'resuelta') fail(409, 'Esta incidencia ya está resuelta');
  const reason = String(c.body.reason || '').trim();
  if (!reason) fail(400, 'Indica el motivo de la decisión');
  if (!c.body.confirm) fail(400, 'Confirma la decisión');
  const outcome = c.body.outcome;
  const v = i.visitId && c.db.visits.find((x) => x.id === i.visitId);
  const r = v && c.db.requests.find((x) => x.id === v.requestId);
  const pay = v?.paymentId && c.db.payments.find((x) => x.id === v.paymentId);
  const money = ['refund_full', 'refund_partial', 'pay_pro_full', 'no_show', 'justified_cancel', 'compensation'].includes(outcome);
  if (money && !staffCan(c.user, 'refunds') && outcome !== 'pay_pro_full') fail(403, 'Tu rol no permite decisiones con devolución');
  const amount = Math.round(Number(c.body.amountCents) || 0);
  let summary = '';
  if (v) releaseHold(c.db, c.now, v);
  // Una decisión de soporte sobre el dinero sustituye al efectivo que nadie llegó a confirmar.
  if (money && v?.cash?.status === 'declarado') v.cash = { ...v.cash, status: 'anulado' };
  if (outcome === 'refund_full' || outcome === 'refund_partial') {
    if (!pay) fail(409, 'Esta visita no tiene pago');
    if (pay.status === 'autorizado') {
      if (outcome === 'refund_full') { voidPayment(c.db, c.now, pay, 'incidencia: devolución completa'); v.status = 'cancelada'; summary = 'Retención anulada: no se cobra nada'; }
      else {
        // Se cobra solo la parte no devuelta, y se reparte con la misma tarifa.
        const keep = v.breakdown.total - amount;
        if (!(amount > 0 && keep > 0)) fail(400, `El importe debe estar entre 0,01 € y ${fmtMoney(v.breakdown.total - 1)}`);
        const ratio = keep / v.breakdown.total;
        v.breakdown = requote(reqParams(c.db, r, c.now), v.breakdown, { fixedCents: Math.round((v.breakdown.service * ratio)), supplementCents: 0, minBookingCents: 0 });
        settleVisit(c.db, c.now, v, c.user.id); v.status = 'completada'; v.completedAt = c.now;
        summary = `Se cobra ${fmtMoney(v.breakdown.total)} en lugar del total`;
      }
    } else if (pay.status === 'cobrado' || pay.status === 'reembolsado_parcial') {
      const amt = outcome === 'refund_full' ? pay.capturedCents - pay.refundedCents : amount;
      refundPayment(c.db, c.now, pay, amt, { reason, by: c.user.id });
      summary = `Devolución de ${fmtMoney(amt)}`;
    } else fail(409, 'El pago no está en un estado que permita devolver');
  } else if (outcome === 'pay_pro_full') {
    if (pay && pay.status === 'autorizado' && v && ['pendiente_cierre', 'incidencia'].includes(v.status)) { settleVisit(c.db, c.now, v, c.user.id); v.status = 'completada'; v.completedAt = c.now; }
    summary = 'Pago completo a quien presta el servicio';
  } else if (outcome === 'no_show') {
    if (!pay || pay.status !== 'autorizado') fail(409, 'No hay una retención vigente para esta visita');
    const params = reqParams(c.db, r, c.now);
    const cq = cancellationQuote(params, v.breakdown, { hoursBefore: 0, by: 'client', noShow: true });
    const pct = c.body.pct != null ? Math.max(0, Math.min(params.cancellation.noShowPct, Number(c.body.pct))) : params.cancellation.noShowPct;
    const feeCents = Math.round((v.breakdown.service * pct) / 100);
    v.status = 'cancelada'; v.cancel = { by: 'client', at: c.now, reason: 'ausencia del cliente', feeCents };
    chargeCancellation(c.db, c.now, v, pay, { ...cq, pct, feeCents, chargeCents: feeCents, proCompensationCents: feeCents, platformCents: 0, rule: `Ausencia del cliente confirmada: ${pct} % del servicio` });
    summary = `Ausencia confirmada: ${fmtMoney(feeCents)} para quien presta el servicio`;
  } else if (outcome === 'justified_cancel') {
    if (!pay || !['cobrado', 'reembolsado_parcial'].includes(pay.status)) fail(409, 'No hay compensación cobrada que devolver');
    refundPayment(c.db, c.now, pay, pay.capturedCents - pay.refundedCents, { reason: 'cancelación justificada', by: c.user.id });
    summary = 'Cancelación justificada: se devuelve la compensación';
  } else if (outcome === 'compensation') {
    if (!(amount > 0 && amount <= 50000)) fail(400, 'Indica un importe entre 0,01 € y 500 €');
    const to = c.body.to === 'client' ? 'client' : 'pro';
    if (to === 'pro') {
      const who = i.proUserId || v?.proUserId || fail(400, 'No hay profesional asociada');
      post(c.db, { key: `comp:${i.id}:${c.now}`, at: c.now, kind: 'compensacion', memo: reason, refs: { proUserId: who, incidentId: i.id, visitId: v?.id }, lines: [{ account: 'exp:compensations', cents: amount }, { account: `pro:${who}:available`, cents: -amount }] });
      notify(c.db, c.now, who, `Chachat te ha abonado una compensación de ${fmtMoney(amount)}`, '/profesional/saldo', {});
    } else {
      fail(409, 'Las compensaciones al cliente se tramitan como devolución del pago o crédito promocional');
    }
    summary = `Compensación de ${fmtMoney(amount)} a quien presta el servicio`;
  } else if (outcome === 'request_info') {
    i.status = 'pendiente_info'; i.history.push({ status: 'pendiente_info', at: c.now, by: c.user.id, note: reason });
    if (c.body.message) i.messages.push({ by: 'soporte', text: String(c.body.message).slice(0, 1000), at: c.now });
    if (v) holdForIncident(c.db, c.now, v);
    audit(c, 'pedir_informacion', i.ref, reason, 'pendiente_info');
    return { incident: incidentView(i, c.user) };
  } else fail(400, 'Decisión no válida');
  i.resolution = { outcome, amountCents: amount || null, reason, by: c.user.id, at: c.now, faultPro: !!c.body.faultPro, summary };
  i.status = 'resuelta'; i.history.push({ status: 'resuelta', at: c.now, by: c.user.id, note: `${summary}. ${reason}` });
  if (c.body.message) i.messages.push({ by: 'soporte', text: String(c.body.message).slice(0, 1000), at: c.now });
  audit(c, `resolver_${outcome}`, i.ref, reason, summary);
  for (const who of new Set([i.reporterId, v?.clientId, v?.proUserId].filter((x) => x && x !== 'sistema'))) notify(c.db, c.now, who, `Incidencia ${i.ref} resuelta: ${summary}`, `/ayuda/${i.id}`, { group: i.id });
  if (i.proUserId) { const pp = c.db.profiles.find((x) => x.userId === i.proUserId); if (pp) refreshLevel(c.db, pp, c.now); }
  return { incident: incidentView(i, c.user), payment: pay ? payView(pay) : null };
});

// Revisión manual del nivel (con motivo, auditada y recurrible).
route('POST', '/api/admin/profiles/:id/level', (c) => {
  needStaff(c, 'verify');
  const p = profileOf(c.db, c.params.id) || fail(404, 'Perfil no encontrado');
  const reason = String(c.body.reason || '').trim() || fail(400, 'Indica el motivo');
  const level = c.body.level === 'auto' ? null : LEVELS.includes(c.body.level) ? c.body.level : fail(400, 'Nivel no válido');
  const before = p.level;
  p.levelOverride = level ? { level, reason, by: c.user.id, at: c.now } : null;
  refreshLevel(c.db, p, c.now);
  audit(c, 'nivel_profesional', p.id, reason, `${before} → ${p.level}`);
  return { level: p.level };
});

// ── Tarifas versionadas
route('GET', '/api/admin/tariffs', (c) => {
  needStaff(c, 'payments');
  const act = activeTariff(c.db, c.now);
  return { tariffs: [...(c.db.tariffs || [])].sort((a, b) => b.version - a.version), activeId: act.id, production: isProduction(), defaults: TEST_SCENARIO };
});
route('POST', '/api/admin/tariffs', (c) => {
  needStaff(c, '*');
  const reason = String(c.body.reason || '').trim() || fail(400, 'Indica el motivo del cambio');
  let t;
  try { t = createVersion(c.db, c.now, c.user.id, { params: c.body.params || {}, name: c.body.name, note: c.body.note || reason, effectiveFrom: c.body.effectiveFrom, scenario: c.body.scenario }); }
  catch (e) { fail(e.status || 400, e.message); }
  audit(c, 'tarifa_borrador', `v${t.version}`, reason, 'borrador');
  return { tariff: t };
});
route('POST', '/api/admin/tariffs/:id/approve', (c) => {
  needStaff(c, '*');
  const t = (c.db.tariffs || []).find((x) => x.id === c.params.id) || fail(404, 'Tarifa no encontrada');
  const kind = c.body.kind === 'legal' ? 'legal' : 'commercial';
  const reason = String(c.body.reason || '').trim() || fail(400, 'Indica quién aprueba y con qué documento');
  t.approvals[kind] = { by: c.user.id, name: c.user.name, at: c.now, reason };
  audit(c, `tarifa_aprobacion_${kind}`, `v${t.version}`, reason, 'aprobada');
  return { tariff: t };
});
route('POST', '/api/admin/tariffs/:id/activate', (c) => {
  needStaff(c, '*');
  const t = (c.db.tariffs || []).find((x) => x.id === c.params.id) || fail(404, 'Tarifa no encontrada');
  const reason = String(c.body.reason || '').trim() || fail(400, 'Indica el motivo');
  if (!c.body.confirm) fail(400, 'Confirma la activación: las nuevas reservas usarán esta tarifa. Las ya hechas conservan la suya.');
  try { activateTariff(c.db, c.now, t); } catch (e) { fail(e.status || 400, e.message); }
  PRICING.params = activeTariff(c.db, c.now).params;
  audit(c, 'tarifa_activar', `v${t.version}`, reason, t.status);
  return { tariff: t };
});

// ── Promociones (desactivadas por defecto)
route('GET', '/api/admin/promotions', (c) => { needStaff(c, 'payments'); return { promotions: c.db.promotions || [], enabled: activeTariff(c.db, c.now).params.promotionsEnabled }; });
route('POST', '/api/admin/promotions', (c) => {
  needStaff(c, '*');
  const b = c.body;
  const code = String(b.code || '').trim().toUpperCase();
  if (!/^[A-Z0-9-]{3,20}$/.test(code)) fail(400, 'Código de 3 a 20 letras, números o guiones');
  c.db.promotions = c.db.promotions || [];
  if (c.db.promotions.some((x) => x.code === code && x.id !== b.id)) fail(409, 'Ya existe un código igual');
  const type = b.type === 'fixed' ? 'fixed' : 'pct';
  const value = Math.round(Number(b.value));
  if (type === 'pct' ? !(value > 0 && value <= 50) : !(value > 0 && value <= 10000)) fail(400, type === 'pct' ? 'Porcentaje entre 1 y 50' : 'Importe entre 0,01 € y 100 €');
  const fundedBy = ['platform', 'pro', 'shared'].includes(b.fundedBy) ? b.fundedBy : 'platform';
  const reason = String(b.reason || '').trim() || fail(400, 'Indica el motivo');
  const pr = { id: uid('promo'), code, name: String(b.name || code).slice(0, 60), kind: b.kind || 'codigo', type, value, startsAt: b.startsAt ? Number(b.startsAt) : null, endsAt: b.endsAt ? Number(b.endsAt) : null, budgetCents: Math.round(Number(b.budgetCents) || 0), maxUses: Math.round(Number(b.maxUses) || 0), perClient: Math.round(Number(b.perClient) || 1), minCents: Math.round(Number(b.minCents) || 0), firstBookingOnly: !!b.firstBookingOnly, zones: b.zones || [], conditions: String(b.conditions || '').slice(0, 300), fundedBy, proSharePct: Number(b.proSharePct) || 50, proOptIn: [], status: 'borrador', approvedAt: null, uses: 0, usedCents: 0, usedBy: [], createdAt: c.now, createdBy: c.user.id };
  c.db.promotions.push(pr);
  audit(c, 'promocion_crear', code, reason, 'borrador');
  return { promotion: pr };
});
route('POST', '/api/admin/promotions/:id/status', (c) => {
  needStaff(c, '*');
  const pr = (c.db.promotions || []).find((x) => x.id === c.params.id) || fail(404, 'Promoción no encontrada');
  const reason = String(c.body.reason || '').trim() || fail(400, 'Indica el motivo');
  if (c.body.approve) pr.approvedAt = c.now;
  if (c.body.status) {
    if (c.body.status === 'activa' && isProduction() && !pr.approvedAt) fail(409, 'En producción una promoción necesita aprobación antes de activarse');
    pr.status = ['borrador', 'activa', 'pausada', 'finalizada'].includes(c.body.status) ? c.body.status : pr.status;
  }
  audit(c, 'promocion_estado', pr.code, reason, pr.status);
  return { promotion: pr };
});

// ── Panel financiero: cifras calculadas con los movimientos reales del libro contable.
function financeReport(db, now, q) {
  const DAY = 86400000;
  const to = q.to ? localToMs(q.to, 24 * 60) : now + 1;
  const from = q.from ? localToMs(q.from, 0) : to - 30 * DAY;
  const keep = (e) => (!q.zoneId || e.refs.zoneId === q.zoneId) && (!q.proUserId || e.refs.proUserId === q.proUserId) && (!q.clientId || e.refs.clientId === q.clientId);
  const L = (db.ledger || []).filter((e) => e.at >= from && e.at < to && keep(e));
  const sum = (pred) => L.filter(pred).reduce((a, e) => a + e.cents, 0);
  const acct = (a, kinds) => -sum((e) => e.account === a && (!kinds || kinds.includes(e.kind)));
  const capturedPays = db.payments.filter((p) => p.capturedAt >= from && p.capturedAt < to && (!q.proUserId || p.proUserId === q.proUserId) && (!q.clientId || p.userId === q.clientId) && (!q.zoneId || db.requests.find((r) => r.id === p.requestId)?.zoneId === q.zoneId));
  const visitsSettled = capturedPays.filter((p) => p.kind !== 'cancelacion').map((p) => db.visits.find((v) => v.id === p.visitId)).filter(Boolean).filter((v) => !q.kind || db.requests.find((r) => r.id === v.requestId)?.kind === q.kind);
  const gmv = visitsSettled.reduce((a, v) => a + v.breakdown.service, 0);
  const processed = sum((e) => e.account === 'cash:provider' && ['cobro', 'cobro_cancelacion'].includes(e.kind));
  const refunds = -sum((e) => e.account === 'cash:provider' && ['devolucion', 'anulacion_cobro'].includes(e.kind));
  const feeRev = acct('rev:client_fee');
  const commRev = acct('rev:commission');
  const acqRev = acct('rev:acquisition');
  const cancelRev = acct('rev:cancellation');
  const payoutFeeRev = acct('rev:payout_fee');
  const promo = sum((e) => e.account === 'exp:promotions');
  const comp = sum((e) => e.account === 'exp:compensations');
  const tax = acct('tax:payable');
  const gross = feeRev + commRev + acqRev + cancelRev + payoutFeeRev;
  const visitsFor = (pays) => pays.reduce((a, p) => { const r = db.requests.find((x) => x.id === p.requestId); const P = r?.tariff?.params || activeTariff(db, now).params; return a + (p.capturedCents ? Math.round((p.capturedCents * (P.processing?.pct || 0)) / 100) + (P.processing?.fixedCents || 0) : 0); }, 0);
  const processingCost = visitsFor(capturedPays);
  const includedTax = visitsSettled.reduce((a, v) => a + (v.breakdown.includedTax || 0), 0);
  const net = gross - promo - comp - includedTax;
  const contribution = net - processingCost;
  const compensations = sum((e) => e.kind === 'cobro_cancelacion' && e.account.startsWith('pro:')) * -1;
  const proPending = db.users.reduce((a, u) => a + (u.roles.includes('pro') ? proBalances(db, u.id).pending + proBalances(db, u.id).held : 0), 0);
  const proAvailable = db.users.reduce((a, u) => a + (u.roles.includes('pro') ? proBalances(db, u.id).available : 0), 0);
  const wds = (db.withdrawals || []).filter((w) => w.createdAt >= from && w.createdAt < to && (!q.proUserId || w.proUserId === q.proUserId));
  const reqs = db.requests.filter((r) => r.createdAt >= from && r.createdAt < to && (!q.zoneId || r.zoneId === q.zoneId) && (!q.proUserId || r.proUserId === q.proUserId) && (!q.kind || r.kind === q.kind));
  const accepted = reqs.filter((r) => r.status === 'aceptada');
  const clients = [...new Set(visitsSettled.map((v) => v.clientId))];
  const firstAt = {};
  for (const v of db.visits.filter((x) => x.status === 'completada' && !x.historical)) firstAt[v.clientId] = Math.min(firstAt[v.clientId] ?? Infinity, v.completedAt || 0);
  const newClients = clients.filter((cid) => firstAt[cid] >= from);
  const repeatClients = clients.filter((cid) => visitsSettled.filter((v) => v.clientId === cid).length > 1 || firstAt[cid] < from);
  const visitsInRange = db.visits.filter((v) => !v.historical && localToMs(v.date, v.start) >= from && localToMs(v.date, v.start) < to);
  const searches = Object.entries(db.metrics?.searchesByDay || {}).filter(([d]) => localToMs(d, 0) >= from && localToMs(d, 0) < to).reduce((a, [, n]) => a + n, 0);
  const activePros = new Set(visitsSettled.map((v) => v.proUserId)).size;
  return {
    range: { from, to, fromDate: localParts(from).date, toDate: localParts(to - 1).date }, filters: q,
    volume: { gmvCents: gmv, processedCents: processed, refundsCents: refunds, netProcessedCents: processed - refunds, visits: visitsSettled.length, avgBookingCents: visitsSettled.length ? Math.round(gmv / visitsSettled.length) : 0 },
    revenue: { clientFeeCents: feeRev, commissionCents: commRev, acquisitionCents: acqRev, cancellationCents: cancelRev, payoutFeeCents: payoutFeeRev, grossCents: gross, promotionsCents: promo, compensationsCents: comp, taxCents: tax + includedTax, processingCostCents: processingCost, processingIsEstimate: true, netCents: net, contributionCents: contribution },
    pros: { pendingCents: proPending, availableCents: proAvailable, cancellationCompensationsCents: compensations, active: activePros },
    payouts: { count: wds.length, sentCents: wds.filter((w) => ['enviada', 'confirmada'].includes(w.status)).reduce((a, w) => a + w.netCents, 0), failed: wds.filter((w) => ['fallida', 'devuelta'].includes(w.status)).length },
    risk: { failedPayments: db.payments.filter((p) => p.status === 'fallido' && p.createdAt >= from && p.createdAt < to).length, inReview: db.incidents.filter((i) => i.status !== 'resuelta' && i.visitId).length, disputes: db.payments.filter((p) => p.disputed).length },
    customers: { active: clients.length, new: newClients.length, repeat: repeatClients.length, repeatPct: clients.length ? Math.round((repeatClients.length / clients.length) * 100) : null, revenuePerClientCents: clients.length ? Math.round(gross / clients.length) : 0, revenuePerProCents: activePros ? Math.round(gross / activePros) : 0, visitsPerClient: clients.length ? Math.round((visitsSettled.length / clients.length) * 10) / 10 : 0, activeRecurring: db.requests.filter((r) => r.kind === 'series' && r.status === 'aceptada' && db.visits.some((v) => v.requestId === r.id && ACTIVE_VISIT.has(v.status))).length },
    funnel: { searches, requests: reqs.length, accepted: accepted.length, conversionPct: searches ? Math.round((accepted.length / searches) * 1000) / 10 : null, acceptancePct: reqs.length ? Math.round((accepted.length / reqs.length) * 100) : null, cancelRatePct: visitsInRange.length ? Math.round((visitsInRange.filter((v) => v.status === 'cancelada').length / visitsInRange.length) * 100) : null },
    reconciliation: reconcile(db), provider: prov(db).name, tariff: (() => { const t = activeTariff(db, now); return { version: t.version, name: t.name, scenario: t.scenario }; })(),
    notice: 'El dinero procesado no son ingresos de Chachat: los ingresos son gastos de gestión y comisiones. El coste de procesamiento es una estimación con la tarifa de cada reserva hasta conectar los informes del proveedor.',
  };
}
route('GET', '/api/admin/finance', (c) => {
  needStaff(c, 'payments');
  const q = { from: c.query.from, to: c.query.to, zoneId: c.query.zoneId || null, proUserId: c.query.proUserId || null, clientId: c.query.clientId || null, kind: c.query.kind || null };
  const rep = financeReport(c.db, c.now, q);
  if (c.query.format === 'csv' || c.query.format === 'xls') {
    audit(c, 'exportar_finanzas', c.query.format, `${rep.range.fromDate} → ${rep.range.toDate}`, 'ok');
    const rows = [['Concepto', 'Importe (€)'], ['Desde', rep.range.fromDate], ['Hasta', rep.range.toDate],
      ['Volumen de servicios (GMV)', cents(rep.volume.gmvCents)], ['Dinero procesado', cents(rep.volume.processedCents)], ['Devoluciones', cents(rep.volume.refundsCents)],
      ['Gastos de gestión', cents(rep.revenue.clientFeeCents)], ['Comisiones', cents(rep.revenue.commissionCents)], ['Captación', cents(rep.revenue.acquisitionCents)], ['Cancelaciones (Chachat)', cents(rep.revenue.cancellationCents)], ['Comisiones de retirada', cents(rep.revenue.payoutFeeCents)],
      ['Ingresos brutos', cents(rep.revenue.grossCents)], ['Promociones', cents(rep.revenue.promotionsCents)], ['Compensaciones', cents(rep.revenue.compensationsCents)], ['Impuestos', cents(rep.revenue.taxCents)], ['Coste de procesamiento (estimado)', cents(rep.revenue.processingCostCents)], ['Ingresos netos', cents(rep.revenue.netCents)], ['Margen de contribución', cents(rep.revenue.contributionCents)],
      ['Saldo pendiente de profesionales', cents(rep.pros.pendingCents)], ['Saldo disponible de profesionales', cents(rep.pros.availableCents)], ['Transferencias enviadas', cents(rep.payouts.sentCents)],
      [], ['Movimientos del libro contable'], ['Fecha', 'Tipo', 'Cuenta', 'Importe (€)', 'Pago', 'Visita'],
      ...(c.db.ledger || []).filter((e) => e.at >= rep.range.from && e.at < rep.range.to).map((e) => [fmtStampIso(e.at), e.kind, e.account.replace(/^pro:([^:]+):/, 'pro:…:'), cents(e.cents), e.refs.paymentId || '', e.refs.visitId || ''])];
    if (c.query.format === 'csv') return { __raw: utf8(toCsv(rows)), type: 'text/csv; charset=utf-8', filename: `finanzas-${rep.range.fromDate}-${rep.range.toDate}.csv` };
    return { __raw: utf8(toXls(rows)), type: 'application/vnd.ms-excel', filename: `finanzas-${rep.range.fromDate}-${rep.range.toDate}.xls` };
  }
  return { report: rep };
}, { allowQueryToken: true });
const fmtStampIso = (ms) => { const p = localParts(ms); return `${p.date} ${String(Math.floor(p.min / 60)).padStart(2, '0')}:${String(p.min % 60).padStart(2, '0')}`; };
// Hoja de cálculo XML (SpreadsheetML), se abre con Excel sin dependencias.
const xesc = (s) => String(s ?? '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));
const toXls = (rows) => `<?xml version="1.0" encoding="UTF-8"?>\n<?mso-application progid="Excel.Sheet"?>\n<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Worksheet ss:Name="Finanzas"><Table>${rows.map((r) => `<Row>${r.map((x) => { const n = /^-?\d+,\d{2}$/.test(String(x)); return `<Cell><Data ss:Type="${n ? 'Number' : 'String'}">${xesc(n ? String(x).replace(',', '.') : x)}</Data></Cell>`; }).join('')}</Row>`).join('')}</Table></Worksheet></Workbook>`;
route('GET', '/api/admin/reconcile', (c) => { needStaff(c, 'payments'); return reconcile(c.db); });
route('GET', '/api/admin/operations/:ref', (c) => {
  needStaff(c, 'payments');
  const key = c.params.ref;
  const r = c.db.requests.find((x) => x.id === key || x.ref === key);
  if (!r) fail(404, 'Operación no encontrada');
  const pays = c.db.payments.filter((p) => p.requestId === r.id);
  return { request: requestSummary(c.db, c.user, r), visits: c.db.visits.filter((v) => v.requestId === r.id), payments: pays.map(payView), ledger: (c.db.ledger || []).filter((e) => e.refs.requestId === r.id), earnings: c.db.payouts.filter((po) => pays.some((p) => p.id === po.paymentId)), receipts: c.db.receipts.filter((x) => x.requestId === r.id), relationship: relationship(c.db, r.clientId, r.profileId), tariff: r.tariff };
});

route('POST', '/api/admin/profiles/:id/verify', (c) => {
  needStaff(c, 'verify');
  const p = profileOf(c.db, c.params.id) || fail(404, 'Perfil no encontrado');
  if (!c.body.reason) fail(400, 'Indica el motivo');
  p.verifications.identity = c.body.result === 'valida' ? 'valida' : 'rechazada';
  audit(c, 'verificacion_identidad', p.id, c.body.reason, p.verifications.identity);
  return { ok: true };
});
route('POST', '/api/admin/profiles/:id/suspend', (c) => {
  needStaff(c, 'verify');
  const p = profileOf(c.db, c.params.id) || fail(404, 'Perfil no encontrado');
  if (!c.body.confirm || !c.body.reason) fail(400, 'Confirma la suspensión e indica el motivo');
  p.status = c.body.lift ? (p.private ? 'privado' : 'published') : 'suspended';
  audit(c, c.body.lift ? 'levantar_suspension' : 'suspender', p.id, c.body.reason, p.status);
  return { ok: true };
});
route('POST', '/api/admin/reports/:id/resolve', (c) => {
  needStaff(c, 'moderate');
  const r = c.db.reports.find((x) => x.id === c.params.id) || fail(404, 'No encontrada');
  if (!c.body.reason) fail(400, 'Indica el motivo');
  r.status = 'resuelta';
  if (c.body.hide && r.kind === 'review') { const rv = c.db.reviews.find((x) => x.id === r.targetId); if (rv) rv.hidden = true; }
  audit(c, c.body.hide ? 'ocultar_contenido' : 'desestimar_denuncia', r.targetId, c.body.reason, 'resuelta');
  return { ok: true };
});

// ── Contacto con soporte (también sin cuenta: p. ej. quien perdió el acceso a su correo o teléfono)
route('POST', '/api/support/tickets', (c) => {
  const topic = ['acceso', 'cuenta', 'pago', 'perfil', 'seguridad', 'otro'].includes(c.body.topic) ? c.body.topic : 'otro';
  const message = String(c.body.message || '').trim().slice(0, 2000);
  if (message.length < 10) fail(400, 'Cuéntanos un poco más (mínimo 10 caracteres)');
  const replyTo = c.user ? c.user.contact : normalizeContact(c.body.replyTo)?.value || fail(400, 'Indica un correo o teléfono para responderte');
  const recent = c.db.tickets.filter((t) => t.replyTo === replyTo && c.now - t.createdAt < 3600000).length;
  if (recent >= 3) fail(429, 'Ya hemos recibido tus mensajes. Te responderemos lo antes posible.');
  const t = { id: uid('tk'), ref: ref('SOP'), topic, message, replyTo, userId: c.user?.id || null, status: 'abierta', createdAt: c.now, history: [{ status: 'abierta', at: c.now }], notes: [] };
  c.db.tickets.push(t);
  return { ticket: { ref: t.ref, status: t.status } };
});
route('POST', '/api/admin/tickets/:id', (c) => {
  needStaff(c, 'tickets');
  const t = c.db.tickets.find((x) => x.id === c.params.id) || fail(404, 'Consulta no encontrada');
  if (!c.body.note) fail(400, 'Escribe una nota o la respuesta enviada');
  t.notes.push({ by: c.user.name, at: c.now, text: String(c.body.note).slice(0, 2000) });
  if (c.body.close) { t.status = 'cerrada'; t.history.push({ status: 'cerrada', at: c.now }); }
  audit(c, c.body.close ? 'cerrar_consulta' : 'nota_consulta', t.ref, String(c.body.note).slice(0, 120), t.status);
  return { ticket: t };
});

// ── Panel: métricas reales calculadas de la base (sin datos inventados)
route('GET', '/api/admin/dashboard', (c) => {
  const u = needSupport(c);
  const db = c.db;
  const real = (x) => !x.demoLabel;
  const users = db.users.filter((x) => !x.deletedAt);
  const pros = db.profiles.filter((p) => p.status === 'published');
  const since = c.now - 30 * 86400000;
  const req30 = db.requests.filter((r) => r.createdAt >= since);
  const accepted30 = req30.filter((r) => ['aceptada', 'confirmada', 'en_curso', 'completada', 'finalizada'].includes(r.status) || db.visits.some((v) => v.requestId === r.id && v.status !== 'cancelada'));
  const convs30 = db.conversations.filter((cv) => (cv.createdAt || 0) >= since);
  const money = staffCan(u, 'payments');
  const captured = db.payments.filter((p) => p.status === 'cobrado' || p.status.startsWith('reembolsado'));
  return {
    users: { total: users.length, clients: users.filter((x) => x.roles.includes('client')).length, pros: users.filter((x) => x.roles.includes('pro')).length, last30: users.filter((x) => x.createdAt >= since).length, examples: users.filter((x) => !real(x)).length },
    profiles: { published: pros.length, paused: db.profiles.filter((p) => p.status === 'paused').length, drafts: db.profiles.filter((p) => p.status === 'draft').length, suspended: db.profiles.filter((p) => p.status === 'suspended').length, pendingIdentity: db.profiles.filter((p) => p.verifications?.identity === 'en_revision').length },
    activity: { conversations30: convs30.length, requests30: req30.length, accepted30: accepted30.length, conversion: req30.length ? Math.round((accepted30.length / req30.length) * 100) : null, visitsDone: db.visits.filter((v) => v.status === 'completada').length, cancelled: db.visits.filter((v) => v.status === 'cancelada').length, openIncidents: db.incidents.filter((i) => i.status !== 'resuelta').length, openTickets: db.tickets.filter((t) => t.status !== 'cerrada').length },
    money: money ? { capturedCents: captured.reduce((a, p) => a + p.capturedCents, 0), refundedCents: db.payments.reduce((a, p) => a + (p.refundedCents || 0), 0), commissionCents: db.payouts.reduce((a, p) => a + (p.feesCents || 0), 0), payoutsPendingCents: db.payouts.filter((p) => ['pendiente', 'disponible'].includes(p.status)).reduce((a, p) => a + p.amountCents, 0), provider: CONFIG.payments.provider, realCharges: CONFIG.payments.realCharges } : null,
  };
});

// ── Ajustes de negocio editables desde el panel (solo admin). Se guardan en la base y se
// aplican sobre CONFIG al arrancar y en cada cambio; /api/config los devuelve a la app.
// Las condiciones económicas viven en las versiones de tarifa (/api/admin/tariffs).
const EDITABLE = {
  'booking.closeReviewHours': { min: 1, max: 168, label: 'Plazo para revisar una visita sin cobro automático (horas)' },
  'booking.extensionExpiryMin': { min: 5, max: 60, label: 'Tiempo para responder a una ampliación (minutos)' },
};
const getPath = (o, k) => k.split('.').reduce((a, x) => a?.[x], o);
const setPath = (o, k, v) => { const ks = k.split('.'); const last = ks.pop(); ks.reduce((a, x) => a[x], o)[last] = v; };
const DEFAULTS = Object.fromEntries(Object.keys(EDITABLE).map((k) => [k, getPath(CONFIG, k)]));
// Organizar la relación desde el chat (huecos, semanas, tarjetas, pagos por periodo): ver organizar.js.
const ORG = registerOrganizar({
  route, fail, uid, needPro, convFor, profileOf, firstName, notify, sysMessage, relationFor, relId, dayStarts, freeIv, versionOf, homeLabel, publicReason, monthSummary, termsOf, planForVisit, pendingTasks, periodOf: periodEnd, PAY_PLANS, ensureConversation, absencesOf, covers, isDirect, waitingPays,
  // Diferencia de importe de un cambio, según quién mira.
  reqMoney: (c, r, ch, role) => {
    if (role === 'client') return { before: ch.beforeCents, after: ch.afterCents };
    if (ch.status !== 'pendiente') return null;
    const p = profileOf(c.db, r.profileId);
    return { before: ch.visitIds.reduce((a, id) => a + (c.db.visits.find((v) => v.id === id)?.breakdown.proReceives || 0), 0), after: ch.items.reduce((a, it) => a + changedPrices(c, r, p, it.to).reduce((x, b) => x + b.proReceives, 0), 0) };
  },
});
const INV = registerInvitar({ route, fail, uid, needUser, needPro, meView, profileOf, userOf, firstName, notify, sysMessage, ensureConversation, relationFor, relId, defaultProfile, addHome, normalizeContact, userByContact, createSession, homeOf, setStatus, ACTIVE_VISIT, HOME_KINDS, CONFIG });
export function applySettings(db) {
  for (const [k, v] of Object.entries(DEFAULTS)) setPath(CONFIG, k, v);
  for (const [k, v] of Object.entries(db.settings || {})) if (EDITABLE[k]) setPath(CONFIG, k, v);

}
route('GET', '/api/admin/settings', (c) => {
  needStaff(c, '*');
  return { settings: Object.entries(EDITABLE).map(([k, d]) => ({ key: k, ...d, value: getPath(CONFIG, k) })) };
});
route('PUT', '/api/admin/settings', (c) => {
  needStaff(c, '*');
  const { key, value, reason } = c.body;
  const d = EDITABLE[key] || fail(400, 'Ajuste no editable');
  const v = Number(value);
  if (!Number.isFinite(v) || v < d.min || v > d.max) fail(400, `Valor entre ${d.min} y ${d.max}`);
  if (!reason) fail(400, 'Indica el motivo del cambio');
  const before = getPath(CONFIG, key);
  c.db.settings = { ...(c.db.settings || {}), [key]: v };
  applySettings(c.db);
  audit(c, 'cambiar_ajuste', key, reason, `${before} → ${v}`);
  return { ok: true };
});
// Alta y cambio de rol del equipo (solo admin).
route('POST', '/api/admin/staff', (c) => {
  needStaff(c, '*');
  const n = normalizeContact(c.body.contact) || fail(400, 'Contacto no válido');
  const target = userByContact(c.db, n.value) || fail(404, 'Esa persona tiene que registrarse antes en Chachat');
  const role = c.body.role;
  if (role === 'none') { target.roles = target.roles.filter((r) => r !== 'support'); delete target.staffRole; if (target.activeMode === 'support') target.activeMode = 'client'; }
  else if (STAFF_PERMS[role]) { if (!target.roles.includes('support')) target.roles.push('support'); target.staffRole = role; }
  else fail(400, 'Rol no válido');
  audit(c, 'rol_equipo', target.id, c.body.reason || 'alta en el equipo', role);
  return { ok: true };
});

// ── Demo
route('GET', '/api/demo/accounts', (c) => {
  if (!demoAllowed()) fail(404, 'No disponible');
  return { accounts: c.db.users.filter((u) => !u.id.startsWith('hh_')).map((u) => ({ id: u.id, name: u.name, roles: u.roles, label: u.demoLabel || '', activeMode: u.activeMode })), refMonday: c.db.demo.refMonday, now: c.now, offsetMs: c.db.demo.offsetMs };
});
route('POST', '/api/demo/login', (c) => {
  if (!demoAllowed()) fail(404, 'No disponible');
  const u = userOf(c.db, c.body.userId) || fail(404, 'Cuenta no encontrada');
  if (c.body.mode && u.roles.includes(c.body.mode)) u.activeMode = c.body.mode;
  const token = createSession(c.db, u.id, c.now, c.ua);
  return { token, user: meView(c.db, u, c.now) };
});
route('POST', '/api/demo/reset', (c) => {
  if (!demoAllowed()) fail(404, 'No disponible');
  c.reset();
  return { ok: true };
});
// Solo en el entorno de pruebas: vuelve a activar el escenario anterior (5 % al hogar + comisión por
// nivel) para comprobar la mecánica del motor con niveles y captación. Las reservas guardan su copia.
route('POST', '/api/demo/tariff', (c) => {
  if (!demoAllowed()) fail(404, 'No disponible');
  const want = c.body.scenario === 'anterior' ? TEST_SCENARIO : HYPOTHESIS_2026;
  for (const o of c.db.tariffs) if (o.status === 'activa') { o.status = 'retirada'; o.retiredAt = c.now; }
  const t = createVersion(c.db, c.now - 1000, 'sistema', { params: want, name: want.name, note: 'Activada desde el entorno de pruebas', effectiveFrom: 0 });
  t.status = 'activa'; t.activatedAt = c.now;
  return { tariff: { id: t.id, version: t.version, name: t.name } };
});
route('POST', '/api/demo/clock', (c) => {
  if (!demoAllowed()) fail(404, 'No disponible');
  const real = Date.now();
  let target = c.now;
  if (c.body.reset) target = real;
  if (c.body.advanceMin) target = c.now + Number(c.body.advanceMin) * 60000;
  if (c.body.visitId) {
    const v = c.db.visits.find((x) => x.id === c.body.visitId) || fail(404, 'Visita no encontrada');
    const phases = { before: -45, start: 0, end: v.dur, after: v.dur + 10 };
    target = localToMs(v.date, v.start + (phases[c.body.phase] ?? 0));
  }
  if (c.body.to) target = localToMs(c.body.to.date, c.body.to.min);
  if (target < c.now && !c.body.reset) fail(400, 'El reloj de demo solo avanza');
  c.db.demo.offsetMs = target - real;
  return { now: target, offsetMs: c.db.demo.offsetMs };
});

// ───────────────────────── despachador ─────────────────────────
// Lo que ofrece esta instalación: con datos de ejemplo es la muestra completa; un servidor de verdad es un grupo
// privado (se entra con invitación y no hay búsqueda ni tarjetas, que siguen siendo de prueba).
// hashKey: huella lenta de la clave (scrypt en servidor). Sin ella no se ofrece entrar con clave.
export function createHandler(store, { seedNow, deliver = testDeliver, seed = demoAllowed(), hashKey = null, codes = true, group = !demoAllowed(), rescue = '', shared = true } = {}) {
  const limit = createLimiter();
  const caps = { cards: demoAllowed(), group, codes, clave: !!hashKey, shared };
  // Las fotos y notas de voz pesan: donde se puede, se guardan aparte y el mensaje solo lleva su referencia.
  const keep = (data) => (store.media ? store.media.put(data) : data), media = (x) => (x?.startsWith('blob:') ? store.media?.get(x) : x);
  const reset = () => { store.db = seed ? buildSeed(seedNow ? seedNow() : Date.now()) : emptyDb(); store.save(); applySettings(store.db); };
  if (!store.load()) reset();
  if (migrate(store.db, { onBeforeMigrate: () => store.backup?.('antes-de-migrar') }).length) store.save();
  applySettings(store.db);
  return async function handle(method, url, headers, body, { ip = '' } = {}) {
    const u = new URL(url, 'http://x');
    const r = routes.find((x) => x.method === method && x.re.test(u.pathname));
    if (!r) return { status: 404, json: { error: 'Ruta no encontrada' } };
    const m = r.re.exec(u.pathname);
    const params = Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])]));
    const query = Object.fromEntries(u.searchParams);
    const db = store.db;
    const now = demoNow(db);
    let token = (headers.authorization || '').replace(/^Bearer\s+/, '') || null;
    if (!token && r.allowQueryToken) token = query.token || null;
    const session = sessionFor(db, token, now);
    const user = session ? db.users.find((x) => x.id === session.userId && !x.deletedAt && !x.blockedAt) || null : null;
    const ctx = { db, now, user, token, session, ua: headers['user-agent'] || '', body: body && typeof body === 'object' ? body : {}, params, query, reset, deliver, caps, hashKey, rescue, ip, keep, media, limit: (key, max, ms) => !ip || limit(key, max, ms, Date.now()) };
    try {
      tick(db, now);
      purgeAuth(db, now); purgeClave(db, now);
      const out = await r.handler(ctx);
      store.save();
      if (out && out.__raw) return { status: 200, raw: out.__raw, type: out.type, filename: out.filename };
      return { status: 200, json: out };
    } catch (e) {
      if (e instanceof HttpError) { store.save(); return { status: e.status, json: { error: e.message, ...e.extra } }; }
      console.error(e);
      store.revert?.(); // nada a medias: se vuelve a lo último guardado
      return { status: 500, json: { error: 'Algo ha fallado en el servidor. Tus datos no se han perdido; vuelve a intentarlo.' } };
    }
  };
}
