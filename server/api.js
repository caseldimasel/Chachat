// API de Chachat. Cada lectura y escritura comprueba permisos en servidor.
import { CONFIG } from '../public/shared/config.js';
import { zoneById, taskById, TASKS, distanceKm } from '../public/shared/catalog.js';
import { expandSpec } from '../public/shared/schedule.js';
import { visitBreakdown, sumBreakdowns, fmtMoney } from '../public/shared/money.js';
import { localParts, localToMs, addDays, fmtSlot, fmtTime, fmtDayNum, durLabel, weekday, mondayOf, fmtDateLong } from '../public/shared/time.js';
import { checkSlot, matchProfile, coversZone, rateFor, minFor, priceSlot, changeSentence, busyFor, ACTIVE_VISIT, windowsFor } from './availability.js';
import { buildSeed, demoNow, emptyDb } from './seed.js';
import { migrate } from './migrations.js';
import { uid } from './uid.js';
import { AUTH, normalizeContact, maskContact, issueCode, checkCode, createSession, sessionFor, purgeAuth } from './auth.js';
import { fromBase64, toBase64, utf8, concat } from './bytes.js';
import { receiptPdf } from './pdf.js';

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
  const done = db.visits.filter((v) => v.profileId === profileId && v.status === 'completada');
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
    isNew: isNewProfile(db, p, st), stats: st, photos: (p.gallery || []).filter((g) => g.src).length, example: !!p.example, badges: badges(p),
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

function card(db, p, ctx, m) {
  const pub = publicProfile(db, p);
  const cov = coversZone(p, ctx.zoneId, ctx.radiusKm);
  const rate = rateFor(p, ctx.tasks);
  const slots = ctx.slots;
  const perVisit = slots.length ? priceSlot(p, ctx.tasks, slots[0].dur) : priceSlot(p, ctx.tasks, Math.max(minFor(p, ctx.tasks), 120));
  const okSlots = m ? m.per.filter((x) => x.ok) : [];
  const total = slots.length ? sumBreakdowns(slots.map((s) => priceSlot(p, ctx.tasks, s.dur))).total : null;
  const why = [];
  if (m) why.push(m.okCount === m.total ? `Puede venir ${m.total === 1 ? 'en la fecha elegida' : `las ${m.total} fechas`}` : `Puede venir ${m.okCount} de ${m.total} fechas`);
  why.push(cov.inZone ? `Trabaja en ${zoneById(ctx.zoneId)?.name}` : `Su zona está a unos ${Math.round(cov.km * 10) / 10} km del centro de tu búsqueda`);
  why.push(`Ofrece ${ctx.tasks.map((t) => taskById(t)?.name.toLowerCase()).join(' y ')}`);
  if (pub.isNew) why.push('Es un perfil nuevo que cumple tus requisitos: le damos visibilidad');
  return {
    ...pub, rateCents: rate, perVisitCents: perVisit.total, perVisitDur: perVisit.durMin, totalCents: total, zone: cov, coverage: m ? { ok: m.okCount, flex: m.flexCount, total: m.total } : null,
    next: !slots.length ? nextFreeSlot(db, p, ctx.now) : null,
    per: m ? m.per.map((x) => ({ date: x.date, start: x.start, dur: x.dur, ok: x.ok, reasons: x.reasons.map((r) => r.text), alt: x.alt ? { ...x.alt, totalCents: priceSlot(p, ctx.tasks, x.alt.dur).total } : null, withinFlex: x.withinFlex, totalCents: priceSlot(p, ctx.tasks, x.dur).total })) : [],
    sentence: m && m.okCount < m.total ? changeSentence(p, m) : null, why, okDates: okSlots.length,
  };
}

function runSearch(db, body, now) {
  const zoneId = body.zoneId;
  if (!zoneById(zoneId)) fail(400, 'Elige una zona para buscar');
  const radiusKm = Number(body.radiusKm) || CONFIG.booking.defaultRadiusKm;
  const tasks = body.tasks?.length ? body.tasks : ['habitual'];
  const slots = expandSpec(body.spec);
  const f = body.filters || {};
  const ctx = { zoneId, radiusKm: f.radiusKm || radiusKm, tasks, slots, now };
  const flexMin = Number(body.flexMin) || 0;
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
      const st = stats(db, p.id);
      if (filters.minRating && !(st.avg >= filters.minRating)) continue;
      const m = slots.length ? matchProfile(db, p, { slots, tasks, flexMin, now }) : null;
      const c = card(db, p, { ...ctx, radiusKm: filters.radiusKm || radiusKm }, m);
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
    if (spec.type === 'once' || spec.type === 'weekly') {
      const s3 = { ...spec, start: (spec.start || 0) + 60 };
      const r = runSearchCount(db, { ...body, spec: s3, filters: {} }, now);
      if (r) actions.push({ count: r, spec: s3, label: 'Probar una hora más tarde' });
    }
    const daysTxt = spec.type === 'weekly' ? (spec.days?.length === 5 ? 'los cinco días' : `los ${spec.days?.length} días`) : 'esa fecha';
    empty = {
      title: causes.length ? 'Tus filtros dejan fuera a todo el mundo' : spec.type ? `Nadie cubre ${daysTxt} en este horario` : 'No hay profesionales en esta zona',
      causes, actions, slots: n,
    };
  }
  return { slots, exact: res.exact, flex: res.flex, partial: res.partial, total: res.exact.length, empty, zone: zoneById(zoneId), radiusKm };
}
function runSearchCount(db, body, now) {
  try { return runSearch(db, { ...body, _inner: true, filters: {} }, now).exact.length; } catch { return 0; }
}
// Evita recursión infinita en sugerencias
const _runSearch = runSearch;

function notify(db, now, userId, text, link, { kind = 'info', group = null, dedupe = null } = {}) {
  if (dedupe && db.notifications.some((n) => n.dedupe === dedupe && n.userId === userId)) return;
  db.notifications.push({ id: uid('nt'), userId, text, link, kind, group, dedupe, read: false, at: now });
}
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
function makeVersion(profile, tasks, slots, v, by, now, note = '') {
  const priced = slots.map((s) => ({ date: s.date, start: s.start, dur: s.dur, breakdown: priceSlot(profile, tasks, s.dur) }));
  const sum = sumBreakdowns(priced.map((s) => s.breakdown));
  return { v, slots: priced, totalCents: sum.total, proTotalCents: sum.proReceives, minutes: sum.minutes, by, at: now, note };
}
function setStatus(r, status, by, now, note = '') {
  r.status = status;
  r.history.push({ status, at: now, by, note });
}

function homeVisibleToPro(db, user, home, now) {
  return db.visits.some((v) => v.homeId === home.id && v.proUserId === user.id && ACTIVE_VISIT.has(v.status) && now >= localToMs(v.date, v.start) - 24 * 3600000 && now <= localToMs(v.date, v.start + v.dur) + 12 * 3600000);
}
function homeView(db, user, homeId, now) {
  const h = db.homes.find((x) => x.id === homeId);
  if (!h) return null;
  const z = zoneById(h.zoneId);
  const pub = { id: h.id, zone: z?.name, lift: h.lift, pets: h.pets, products: h.products, alias: null };
  if (h.userId === user.id) return { ...h, zone: z?.name };
  if (homeVisibleToPro(db, user, h, now)) return { ...pub, address: h.address, cp: h.cp, access: h.access, notes: h.notes, addressVisible: true };
  return { ...pub, addressVisible: false, addressHint: 'La dirección exacta se muestra 24 h antes de una visita confirmada y hasta 12 h después.' };
}

// ───────────────────────── pagos simulados ─────────────────────────
function pmOutcome(pm) {
  if (!pm) return 'requiere_accion';
  if (pm.last4 === '0002') return 'fallido';
  if (pm.last4 === '3155') return 'requiere_accion';
  if (pm.last4 === '1117') return 'comprobando';
  return 'autorizado';
}
function authorizeVisit(db, now, visit, r) {
  if (visit.paymentId) return db.payments.find((p) => p.id === visit.paymentId);
  const pm = db.payMethods.find((m) => m.id === r.payMethodId);
  const out = pmOutcome(pm);
  const pay = {
    id: uid('pay'), ref: ref('PAG'), visitId: visit.id, requestId: r.id, userId: r.clientId, proUserId: r.proUserId,
    amountCents: visit.breakdown.total, authorizedCents: out === 'autorizado' ? visit.breakdown.total : 0, capturedCents: 0, refundedCents: 0,
    status: out === 'comprobando' ? 'sin_iniciar' : out, checking: out === 'comprobando', methodId: pm?.id || null, methodMasked: pm ? `${pm.label} •••• ${pm.last4}` : null,
    events: [{ type: out === 'comprobando' ? 'enviado_al_proveedor' : out, at: now, amount: visit.breakdown.total }], createdAt: now,
  };
  db.payments.push(pay);
  visit.paymentId = pay.id;
  if (out === 'requiere_accion' || out === 'fallido') notify(db, now, r.clientId, out === 'fallido' ? 'No se ha podido reservar el importe de tu visita. No se ha hecho ningún cargo.' : 'Necesitamos que revises el pago de tu próxima visita', `/reservas/${r.id}`, { kind: 'action', group: r.id });
  return pay;
}
function capture(db, now, visit, by) {
  const pay = db.payments.find((p) => p.id === visit.paymentId);
  if (!pay) fail(402, 'Esta visita no tiene un pago preparado');
  if (pay.status === 'cobrado' || pay.status.startsWith('reembolsado')) return pay;
  if (pay.status !== 'autorizado') fail(402, pay.status === 'requiere_accion' ? 'Falta completar la comprobación del pago' : pay.status === 'fallido' ? 'El pago falló. No se ha cobrado nada. Cambia de método y vuelve a intentarlo.' : 'Estamos comprobando el pago');
  pay.amountCents = visit.breakdown.total;
  pay.capturedCents = visit.breakdown.total;
  pay.status = 'cobrado';
  pay.capturedAt = now;
  pay.events.push({ type: 'cobrado', at: now, amount: pay.capturedCents, by });
  const p = profileOf(db, visit.profileId);
  const r = db.requests.find((x) => x.id === visit.requestId);
  const rc = {
    id: uid('rc'), ref: `CH-${localParts(now).date.slice(0, 4)}-${String(db.receipts.length + 1).padStart(6, '0')}`, paymentId: pay.id, visitId: visit.id, requestId: visit.requestId,
    clientId: visit.clientId, clientName: userOf(db, visit.clientId)?.name, proName: proName(p), issuer: CONFIG.brand.issuer, issuedAt: now,
    service: (r?.tasks || ['habitual']).map((t) => taskById(t)?.name).join(', '), date: visit.date, start: visit.start, dur: visit.dur,
    rateCents: visit.breakdown.rateCents, extras: visit.extensions?.filter((e) => e.status === 'aceptada').map((e) => ({ label: `Tiempo adicional ${e.minutes} min`, cents: e.priceDelta })) || [],
    breakdown: visit.breakdown, totalCents: pay.capturedCents, methodMasked: pay.methodMasked, status: 'cobrado', test: true, refunds: [],
  };
  db.receipts.push(rc);
  pay.receiptId = rc.id;
  db.payouts.push({ id: uid('po'), visitId: visit.id, paymentId: pay.id, proUserId: visit.proUserId, grossCents: visit.breakdown.base + visit.breakdown.supplement, feesCents: visit.breakdown.commission, adjustments: [], amountCents: visit.breakdown.proReceives, status: 'pendiente', availableAt: now + CONFIG.booking.payoutHoldHours * 3600000, history: [{ status: 'pendiente', at: now }] });
  notify(db, now, visit.clientId, 'Ya puedes descargar tu recibo', `/cuenta/pagos/${rc.id}`, { group: visit.requestId });
  return pay;
}

// ───────────────────────── reloj y tareas periódicas ─────────────────────────
export function tick(db, now) {
  for (const r of db.requests) {
    if ((r.status === 'enviada' || r.status === 'contrapropuesta') && r.expiresAt < now) {
      setStatus(r, 'caducada', 'sistema', now);
      notify(db, now, r.clientId, `Tu solicitud a ${proName(profileOf(db, r.profileId))} ha caducado. Te mostramos otros perfiles compatibles.`, `/solicitudes/${r.id}`, { kind: 'action', group: r.id });
    }
  }
  for (const v of db.visits) {
    if (v.historical) continue;
    for (const e of v.extensions || []) if (e.status === 'pendiente' && e.expiresAt < now) { e.status = 'caducada'; v.events.push({ type: 'ampliacion_caducada', at: now, by: 'sistema' }); }
    const startMs = localToMs(v.date, v.start);
    if (v.status === 'confirmada' && !v.paymentId && startMs - now <= CONFIG.booking.authorizeBeforeHours * 3600000) {
      const r = db.requests.find((x) => x.id === v.requestId);
      if (r) authorizeVisit(db, now, v, r);
    }
    if (v.status === 'confirmada' && startMs - now > 0 && startMs - now <= 30 * 3600000) {
      const txt = `${startMs - now <= 24 * 3600000 ? 'Mañana' : 'Pronto'} tienes una visita de ${durLabel(v.dur)} · ${fmtDayNum(v.date)} a las ${fmtTime(v.start)}`;
      notify(db, now, v.clientId, txt, `/visitas/${v.id}`, { group: v.requestId, dedupe: `rem:${v.id}` });
      notify(db, now, v.proUserId, txt, `/visitas/${v.id}`, { group: v.requestId, dedupe: `rem:${v.id}` });
    }
    if (v.status === 'pendiente_cierre' && v.finishedAt && now - v.finishedAt > CONFIG.booking.closeReviewHours * 3600000 && !db.incidents.some((i) => i.visitId === v.id && i.auto)) {
      db.incidents.push(newIncident(db, now, { reporterId: 'sistema', visitId: v.id, requestId: v.requestId, reason: 'sin_confirmacion', description: 'El cliente no ha confirmado la visita en el plazo configurado. Pasa a revisión manual.', auto: true, status: 'en_revision' }));
    }
  }
  for (const po of db.payouts) {
    if (po.status === 'pendiente' && now >= po.availableAt) { po.status = 'disponible'; po.history.push({ status: 'disponible', at: now }); }
    if (po.status === 'enviada' && now - po.sentAt > 3600000) { po.status = 'confirmada'; po.history.push({ status: 'confirmada', at: now }); }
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
route('GET', '/api/config', (c) => ({ config: CONFIG, tasks: TASKS, demo: demoAllowed() ? { refMonday: c.db.demo.refMonday, now: c.now, offsetMs: c.db.demo.offsetMs } : null }));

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
  if (!u) {
    const name = String(c.body.name || '').trim().slice(0, 60);
    u = { id: uid('u'), name: name || '', contact: n.value, contactKind: n.kind, contactVerifiedAt: c.now, roles: ['client'], activeMode: 'client', createdAt: c.now, marketing: !!c.body.marketing, consents: [{ kind: 'terminos', version: CONFIG.legal.version, at: c.now }, ...(c.body.marketing ? [{ kind: 'novedades', at: c.now }] : [])] };
    c.db.users.push(u);
    notify(c.db, c.now, u.id, `Te damos la bienvenida a ${CONFIG.brand.name}. La confianza empieza con un chat.`, '/buscar', { dedupe: `welcome:${u.id}` });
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
  return { id: u.id, name: u.name, contact: u.contact, roles: u.roles, activeMode: u.activeMode, marketing: u.marketing, proProfile: prof ? { id: prof.id, status: prof.status, draftStep: prof.draftStep } : null, unreadNotifs, unreadMsgs };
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
  for (const [k, s] of Object.entries(c.db.sessions)) if (s.userId === u.id) delete c.db.sessions[k];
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
route('POST', '/api/search', (c) => _runSearch(c.db, c.body, c.now));

// Portada: profesionales publicadas, primero las de la zona elegida y las que tienen foto.
route('GET', '/api/featured', (c) => {
  const zone = zoneById(c.query?.zone);
  const list = c.db.profiles.filter((p) => p.status === 'published').map((p) => {
    const near = zone ? Math.min(...p.areas.map((a) => (zoneById(a) ? distanceKm(zone, zoneById(a)) : 99))) : 0;
    return { p, near, pub: publicProfile(c.db, p) };
  });
  list.sort((a, b) => (zone ? Math.round(a.near) - Math.round(b.near) : 0) || (b.p.photo ? 1 : 0) - (a.p.photo ? 1 : 0) || b.pub.stats.reviewCount - a.pub.stats.reviewCount);
  return { profiles: list.slice(0, Number(c.query?.limit) || 8).map((x) => ({ ...x.pub, nearKm: zone ? Math.round(x.near * 10) / 10 : null })) };
});

// ── Perfiles públicos
route('GET', '/api/profiles/:id', (c) => {
  const p = profileOf(c.db, c.params.id);
  if (!p || (p.status === 'draft' && p.userId !== c.user?.id)) fail(404, 'Este perfil no existe o ya no está publicado');
  const reviews = c.db.reviews.filter((r) => r.profileId === p.id && !r.hidden).sort((a, b) => b.at - a.at).slice(0, 3).map(reviewView);
  return { profile: publicProfile(c.db, p, { full: true }), reviews, next: nextFreeSlot(c.db, p, c.now) };
});
// Calendario de una profesional: para cada día, las horas de inicio libres con esa duración.
route('GET', '/api/profiles/:id/availability', (c) => {
  const p = profileOf(c.db, c.params.id);
  if (!p || p.status !== 'published') fail(404, 'Este perfil no está disponible');
  const dur = Math.max(Number(c.query.dur) || 120, p.minDurationMin || 60);
  const days = Math.min(Number(c.query.days) || 42, 120);
  const today = localParts(c.now).date;
  const out = {};
  for (let i = 0; i < days; i++) {
    const date = addDays(today, i);
    const starts = [];
    for (const [a, b] of windowsFor(p, date)) for (let st = a; st + dur <= b; st += 30) if (checkSlot(c.db, p, { date, start: st, dur }, { now: c.now }).ok) starts.push(st);
    out[date] = starts;
  }
  return { dur, minDur: p.minDurationMin || 60, rateCents: p.rateCents, days: out };
});
route('POST', '/api/profiles/:id/match', (c) => {
  const p = profileOf(c.db, c.params.id);
  if (!p) fail(404, 'Perfil no encontrado');
  const slots = expandSpec(c.body.spec);
  const tasks = c.body.tasks?.length ? c.body.tasks : ['habitual'];
  const m = matchProfile(c.db, p, { slots, tasks, flexMin: c.body.flexMin || 0, now: c.now });
  return { ...card(c.db, p, { zoneId: c.body.zoneId || p.areas[0], radiusKm: c.body.radiusKm || 3, tasks, slots, now: c.now }, slots.length ? m : null), paused: p.status !== 'published' };
});
function reviewView(r) {
  return { id: r.id, stars: r.stars, categories: r.categories, text: r.text, task: taskById(r.task)?.name || r.task, kind: r.kind, verified: r.verified, fictitious: r.fictitious, response: r.response, at: r.at, authorName: r.authorName };
}
route('GET', '/api/profiles/:id/reviews', (c) => {
  const p = profileOf(c.db, c.params.id);
  if (!p) fail(404, 'Perfil no encontrado');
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
route('GET', '/api/homes', (c) => ({ homes: c.db.homes.filter((h) => h.userId === needUser(c).id).map((h) => ({ ...h, zone: zoneById(h.zoneId)?.name })) }));
route('POST', '/api/homes', (c) => {
  const u = needUser(c);
  const b = c.body;
  if (!b.address || String(b.address).trim().length < 5) fail(400, 'Escribe la dirección completa', { field: 'address' });
  if (!zoneById(b.zoneId)) fail(400, 'Elige el barrio de la vivienda', { field: 'zoneId' });
  if (b.profileId) {
    const p = profileOf(c.db, b.profileId);
    const cov = p && coversZone(p, b.zoneId, p.radiusKm || 2);
    if (!cov?.ok) fail(409, `${p?.firstName || 'Esta persona'} no trabaja en ${zoneById(b.zoneId).name}. Puedes elegir otra dirección o buscar a alguien de esa zona.`, { field: 'zoneId', code: 'coverage' });
  }
  const h = { id: uid('home'), userId: u.id, alias: String(b.alias || 'Casa').slice(0, 30), address: String(b.address).slice(0, 120), cp: String(b.cp || ''), zoneId: b.zoneId, lift: !!b.lift, pets: String(b.pets || ''), products: b.products === 'profesional' ? 'profesional' : 'cliente', notes: String(b.notes || '').slice(0, 500), access: String(b.access || '').slice(0, 300), createdAt: c.now };
  c.db.homes.push(h);
  return { home: h };
});
route('PUT', '/api/homes/:id', (c) => {
  const u = needUser(c);
  const h = c.db.homes.find((x) => x.id === c.params.id && x.userId === u.id) || fail(404, 'Vivienda no encontrada');
  for (const k of ['alias', 'lift', 'pets', 'products', 'notes', 'access']) if (k in c.body) h[k] = c.body[k];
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
  const last4 = ['4242', '3155', '0002', '1117'].includes(c.body.last4) ? c.body.last4 : '4242';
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
    last: last ? { text: last.kind === 'proposal' ? 'Propuesta enviada' : last.kind === 'image' ? 'Foto' : last.text, at: last.at, mine: last.senderId === user.id, status: last.status || 'enviado' } : null,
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
const hasBooking = (db, cv) => db.requests.some((r) => r.clientId === cv.clientId && r.proUserId === cv.proUserId && db.visits.some((v) => v.requestId === r.id && v.status !== 'cancelada'));
function postMessage(c, cv, text, clientMsgId, image) {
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
  if (!t && !img) fail(400, 'Escribe un mensaje');
  // Hasta que haya una visita aceptada entre ambas personas no se comparten teléfonos, correos
  // ni enlaces: protege a las dos partes (pagos, seguridad y opiniones verificadas).
  if (t && containsContact(t) && !hasBooking(c.db, cv)) fail(422, 'Por seguridad, los teléfonos, correos y enlaces se pueden compartir cuando haya una visita aceptada. Mientras tanto, habla aquí: el chat es privado.', { code: 'contact_blocked' });
  if (clientMsgId) {
    const dup = c.db.messages.find((m) => m.convId === cv.id && m.clientMsgId === clientMsgId);
    if (dup) return dup;
  }
  const m = { id: uid('msg'), convId: cv.id, senderId: u.id, text: t.slice(0, 2000), kind: img ? 'image' : 'text', image: img, at: c.now, clientMsgId: clientMsgId || null, status: 'enviado' };
  c.db.messages.push(m);
  const other = cv.clientId === u.id ? cv.proUserId : cv.clientId;
  notify(c.db, c.now, other, `Nuevo mensaje de ${cv.clientId === u.id ? firstName(c.db, u.id) : proName(profileOf(c.db, cv.profileId))}`, `/mensajes/${cv.id}`, { group: cv.id, dedupe: `msg:${cv.id}:${Math.floor(c.now / 600000)}` });
  return m;
}
route('GET', '/api/conversations/:id', (c) => {
  const cv = convFor(c);
  const u = c.user;
  cv.lastRead = cv.lastRead || {};
  cv.lastRead[u.id] = c.now;
  const p = profileOf(c.db, cv.profileId);
  const messages = c.db.messages.filter((m) => m.convId === cv.id).map((m) => ({ ...m, mine: m.senderId === u.id }));
  const reqIds = [...new Set(messages.filter((m) => m.requestId).map((m) => m.requestId))];
  const requests = Object.fromEntries(reqIds.map((id) => [id, requestSummary(c.db, u, c.db.requests.find((r) => r.id === id))]));
  const latest = c.db.requests.filter((r) => r.clientId === cv.clientId && r.profileId === cv.profileId).sort((a, b) => b.createdAt - a.createdAt)[0];
  return { conversation: convView(c.db, u, cv), messages, requests, summary: latest ? requestSummary(c.db, u, latest) : null, profile: publicProfile(c.db, p) };
});
route('POST', '/api/conversations/:id/messages', (c) => ({ message: postMessage(c, convFor(c), c.body.text, c.body.clientMsgId, c.body.image) }));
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
route('POST', '/api/conversations/:id/proposals', (c) => {
  const cv = convFor(c);
  const p = profileOf(c.db, cv.profileId);
  const byPro = cv.proUserId === c.user.id;
  const slots = expandSpec(c.body.spec);
  if (!slots.length) fail(400, 'Indica al menos una fecha');
  const tasks = c.body.tasks?.length ? c.body.tasks : ['habitual'];
  for (const s of slots) {
    const chk = checkSlot(c.db, p, s, { now: c.now, tasks });
    if (!chk.ok) fail(409, `${fmtSlot(s)}: ${chk.reasons.map((r) => r.text).join('. ')}`);
  }
  const home = c.db.homes.find((h) => h.userId === cv.clientId);
  const r = createRequestRecord(c, { client: userOf(c.db, cv.clientId), profile: p, slots, tasks, spec: c.body.spec, priorities: c.body.priorities || [], homeId: home?.id || null, zoneId: home?.zoneId || p.areas[0], payMethodId: byPro ? null : c.db.payMethods.find((m) => m.userId === cv.clientId)?.id || null, by: byPro ? 'pro' : 'client', conv: cv, note: c.body.note || '' });
  return { request: requestSummary(c.db, c.user, r) };
});

// ── Solicitudes
function createRequestRecord(c, { client, profile, slots, tasks, spec, priorities, homeId, zoneId, payMethodId, by, conv, details = {}, note = '' }) {
  const r = {
    id: uid('req'), ref: ref('SOL'), clientId: client.id, profileId: profile.id, proUserId: profile.userId, kind: slots.length > 1 ? 'series' : 'single',
    spec, tasks, priorities, details, homeId, zoneId, payMethodId, versions: [makeVersion(profile, tasks, slots, 1, by, c.now, note)], currentVersion: 1,
    status: by === 'pro' ? 'contrapropuesta' : 'enviada', pendingWith: by === 'pro' ? 'client' : 'pro', createdAt: c.now, deliveredAt: c.now,
    expiresAt: c.now + CONFIG.booking.requestExpiryHours * 3600000, history: [{ status: by === 'pro' ? 'contrapropuesta' : 'enviada', at: c.now, by }], conversationId: conv.id,
  };
  c.db.requests.push(r);
  const v = versionOf(r);
  const txt = `${slots.length === 1 ? fmtSlot(slots[0]) : `${slots.length} visitas`} · ${fmtMoney(v.totalCents)}`;
  c.db.messages.push({ id: uid('msg'), convId: conv.id, senderId: by === 'pro' ? profile.userId : client.id, kind: 'proposal', requestId: r.id, text: txt, at: c.now });
  if (by === 'pro') notify(c.db, c.now, client.id, `${profile.firstName} te propone ${txt}`, `/solicitudes/${r.id}`, { kind: 'action', group: r.id });
  else notify(c.db, c.now, profile.userId, `Nueva solicitud de ${client.name.split(' ')[0]} · ${zoneById(zoneId)?.name || ''} · ${txt}`, `/profesional/solicitudes/${r.id}`, { kind: 'action', group: r.id });
  return r;
}

function requestSummary(db, user, r) {
  if (!r) return null;
  const p = profileOf(db, r.profileId);
  const v = versionOf(r);
  const prev = r.currentVersion > 1 ? versionOf(r, r.currentVersion - 1) : null;
  const role = roleIn(user, r) || (user.roles.includes('support') ? 'support' : null);
  const visits = db.visits.filter((x) => x.requestId === r.id).sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start);
  return {
    id: r.id, ref: r.ref, kind: r.kind, status: r.status, pendingWith: r.pendingWith, role, createdAt: r.createdAt, expiresAt: r.expiresAt, deliveredAt: r.deliveredAt,
    profile: { id: p.id, displayName: proName(p), firstName: p.firstName, hue: p.hue, photo: p.photo || null },
    clientName: firstName(db, r.clientId), zone: zoneById(r.zoneId)?.name, tasks: r.tasks, priorities: r.priorities, details: r.details,
    version: v, previous: prev, versions: r.versions.map((x) => ({ v: x.v, by: x.by, at: x.at, totalCents: x.totalCents, count: x.slots.length, note: x.note })), history: r.history,
    visits: visits.map((x) => visitLite(db, x)), conversationId: r.conversationId, hasPayMethod: !!r.payMethodId, homeId: role === 'client' ? r.homeId : undefined,
  };
}
function visitLite(db, v) {
  const pay = v.paymentId ? db.payments.find((p) => p.id === v.paymentId) : null;
  return { id: v.id, date: v.date, start: v.start, dur: v.dur, status: v.status, totalCents: v.breakdown.total, proCents: v.breakdown.proReceives, payment: pay ? { id: pay.id, status: pay.status, checking: pay.checking, receiptId: pay.receiptId || null } : null, pendingChange: db.changes.find((ch) => ch.visitIds.includes(v.id) && ch.status === 'pendiente')?.id || null };
}

route('POST', '/api/requests', (c) => {
  const u = needUser(c);
  const b = c.body;
  const key = b.idempotencyKey && `${u.id}:${b.idempotencyKey}`;
  if (key && c.db.idempotency[key]) {
    const prev = c.db.requests.find((r) => r.id === c.db.idempotency[key]);
    if (prev) return { request: requestSummary(c.db, u, prev), duplicate: true };
  }
  const p = profileOf(c.db, b.profileId) || fail(404, 'Perfil no encontrado');
  if (p.status !== 'published') fail(409, `${p.firstName} ha pausado su perfil y no acepta nuevas reservas`);
  if (p.userId === u.id) fail(400, 'No puedes reservarte a ti misma');
  const tasks = b.tasks?.length ? b.tasks : ['habitual'];
  const slots = expandSpec(b.spec);
  if (!slots.length) fail(400, 'Elige al menos una fecha');
  if (slots.length > CONFIG.booking.maxWeeks * 7) fail(400, 'Demasiadas fechas para una sola solicitud');
  const home = c.db.homes.find((h) => h.id === b.homeId && h.userId === u.id);
  if (!home) fail(400, 'Indica dónde será la visita', { step: 'hogar' });
  const cov = coversZone(p, home.zoneId, p.radiusKm || 2);
  if (!cov.ok) fail(409, `${p.firstName} no trabaja en ${zoneById(home.zoneId)?.name}`, { step: 'hogar' });
  const pm = c.db.payMethods.find((m) => m.id === b.payMethodId && m.userId === u.id);
  if (!pm) fail(400, 'Guarda un método de prueba antes de enviar la solicitud', { step: 'pago' });
  const per = slots.map((s) => ({ ...s, check: checkSlot(c.db, p, s, { now: c.now, tasks }) }));
  const bad = per.filter((x) => !x.check.ok);
  if (bad.length) fail(409, bad.length === 1 ? `Ha cambiado una fecha: ${fmtSlot(bad[0])}. ${bad[0].check.reasons.map((r) => r.text).join('. ')}` : `Han cambiado ${bad.length} fechas`, { conflicts: bad.map((x) => ({ date: x.date, start: x.start, dur: x.dur, reasons: x.check.reasons.map((r) => r.text) })) });
  const conv = ensureConversation(c.db, c.now, u.id, p);
  const r = createRequestRecord(c, { client: u, profile: p, slots, tasks, spec: b.spec, priorities: b.priorities || [], homeId: home.id, zoneId: home.zoneId, payMethodId: pm.id, by: 'client', conv, details: b.details || {}, note: b.note || '' });
  if (key) c.db.idempotency[key] = r.id;
  return { request: requestSummary(c.db, u, r) };
});
route('GET', '/api/requests/:id', (c) => {
  const u = needUser(c);
  const r = c.db.requests.find((x) => x.id === c.params.id) || fail(404, 'Solicitud no encontrada');
  if (!canSeeRequest(c.db, u, r)) fail(403, 'No tienes acceso a esta reserva');
  const s = requestSummary(c.db, u, r);
  const p = profileOf(c.db, r.profileId);
  const v = versionOf(r);
  const conflicts = v.slots.map((sl) => ({ date: sl.date, start: sl.start, dur: sl.dur, ...checkSlot(c.db, p, sl, { now: c.now, tasks: r.tasks, excludeVisitIds: c.db.visits.filter((x) => x.requestId === r.id).map((x) => x.id) }) }));
  const payments = c.db.payments.filter((x) => x.requestId === r.id);
  const changes = c.db.changes.filter((x) => x.requestId === r.id);
  const completed = c.db.visits.filter((x) => x.requestId === r.id && x.status === 'completada');
  const reviewKey = r.kind === 'single' ? (completed[0] ? `visit:${completed[0].id}` : null) : completed.length ? `request:${r.id}` : null;
  const reviewed = reviewKey ? c.db.reviews.find((x) => x.unitKey === reviewKey) : null;
  const captured = payments.some((x) => x.status === 'cobrado' || x.status.startsWith('reembolsado'));
  const alternatives = r.status === 'caducada' || r.status === 'rechazada' ? runSearch(c.db, { zoneId: r.zoneId, tasks: r.tasks, spec: r.spec }, c.now).exact.filter((x) => x.id !== r.profileId).slice(0, 3) : [];
  return {
    request: s, conflicts: s.role === 'pro' ? conflicts.map((x) => ({ date: x.date, start: x.start, dur: x.dur, ok: x.ok, reasons: x.reasons.map((y) => y.text) })) : undefined,
    home: r.homeId ? homeView(c.db, u, r.homeId, c.now) : null, payments: payments.map(payView), changes, alternatives,
    review: { eligible: !!reviewKey && !reviewed && s.role === 'client' && (r.kind === 'series' || captured), done: !!reviewed, reviewId: reviewed?.id, rule: 'Una opinión por visita puntual y una por bloque recurrente con al menos una visita completada.' },
    profile: publicProfile(c.db, p), payMethod: s.role === 'client' ? c.db.payMethods.find((m) => m.id === r.payMethodId) || null : undefined,
  };
});
function payView(p) {
  return { id: p.id, ref: p.ref, visitId: p.visitId, status: p.status, checking: !!p.checking, amountCents: p.amountCents, authorizedCents: p.authorizedCents, capturedCents: p.capturedCents, refundedCents: p.refundedCents, pendingCents: Math.max(0, p.amountCents - p.capturedCents), methodMasked: p.methodMasked, receiptId: p.receiptId || null, events: p.events };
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
  if (r.pendingWith !== role) fail(409, role === 'pro' ? 'Estás esperando la respuesta del cliente' : 'Estás esperando la respuesta del profesional');
  if (c.body.version && Number(c.body.version) !== r.currentVersion) fail(409, 'La propuesta ha cambiado. Revisa la nueva versión antes de aceptar.', { code: 'version' });
  if (role === 'client') {
    if (c.body.homeId) { const h = c.db.homes.find((x) => x.id === c.body.homeId && x.userId === c.user.id); if (h) { r.homeId = h.id; r.zoneId = h.zoneId; } }
    if (c.body.payMethodId) { const pm = c.db.payMethods.find((x) => x.id === c.body.payMethodId && x.userId === c.user.id); if (pm) r.payMethodId = pm.id; }
    if (!r.homeId) fail(400, 'Falta indicar dónde será la visita', { step: 'hogar' });
    if (!r.payMethodId) fail(400, 'Falta un método de pago de prueba', { step: 'pago' });
  }
  const p = profileOf(c.db, r.profileId);
  const v = versionOf(r);
  // Validación atómica de todas las fechas: o todas o ninguna.
  const per = v.slots.map((s) => ({ ...s, check: checkSlot(c.db, p, s, { now: c.now, tasks: r.tasks, ignoreNotice: true }) }));
  const bad = per.filter((x) => !x.check.ok);
  if (bad.length) fail(409, `No se puede confirmar: ${bad.map((x) => fmtSlot(x)).join('; ')} ya no está libre. No se ha reservado ninguna fecha.`, { conflicts: bad.map((x) => ({ date: x.date, start: x.start, reasons: x.check.reasons.map((y) => y.text) })) });
  const created = v.slots.map((s, i) => ({ id: uid('vis'), requestId: r.id, index: i + 1, clientId: r.clientId, profileId: r.profileId, proUserId: r.proUserId, homeId: r.homeId, date: s.date, start: s.start, dur: s.dur, breakdown: s.breakdown, agreedVersion: v.v, status: 'confirmada', events: [{ type: 'confirmada', at: c.now, by: role }], extensions: [], tasksDone: [] }));
  c.db.visits.push(...created);
  setStatus(r, 'aceptada', role, c.now);
  r.acceptedAt = c.now;
  r.pendingWith = null;
  authorizeVisit(c.db, c.now, created[0], r);
  for (const vis of created.slice(1)) if (localToMs(vis.date, vis.start) - c.now <= CONFIG.booking.authorizeBeforeHours * 3600000) authorizeVisit(c.db, c.now, vis, r);
  const txt = `${created.length === 1 ? fmtSlot(created[0]) : `${created.length} visitas`} · ${fmtMoney(v.totalCents)}`;
  sysMessage(c.db, c.now, r.conversationId, `Reserva confirmada: ${txt}`);
  notify(c.db, c.now, r.clientId, `${p.firstName} ha aceptado: ${txt}`, `/reservas/${r.id}`, { group: r.id });
  notify(c.db, c.now, r.proUserId, `Reserva confirmada con ${firstName(c.db, r.clientId)}: ${txt}`, `/profesional/solicitudes/${r.id}`, { group: r.id });
  return { request: requestSummary(c.db, c.user, r) };
});
route('POST', '/api/requests/:id/counter', (c) => {
  const r = reqFor(c);
  const role = roleIn(c.user, r);
  if (!['enviada', 'contrapropuesta'].includes(r.status)) fail(409, 'Ya no se puede proponer un cambio en esta solicitud');
  if (r.pendingWith !== role) fail(409, 'Espera la respuesta de la otra parte');
  const p = profileOf(c.db, r.profileId);
  const slots = (c.body.slots || []).map((s) => ({ date: s.date, start: Number(s.start), dur: Number(s.dur) }));
  if (!slots.length) fail(400, 'La propuesta necesita al menos una fecha');
  for (const s of slots) {
    const chk = checkSlot(c.db, p, s, { now: c.now, tasks: r.tasks, ignoreNotice: true });
    if (!chk.ok) fail(409, `${fmtSlot(s)}: ${chk.reasons.map((x) => x.text).join('. ')}`);
  }
  const nv = makeVersion(p, r.tasks, slots, r.currentVersion + 1, role, c.now, String(c.body.note || '').slice(0, 300));
  r.versions.push(nv);
  r.currentVersion = nv.v;
  r.pendingWith = role === 'pro' ? 'client' : 'pro';
  r.expiresAt = c.now + CONFIG.booking.requestExpiryHours * 3600000;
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
  sysMessage(c.db, c.now, r.conversationId, 'Propuesta rechazada');
  notify(c.db, c.now, role === 'pro' ? r.clientId : r.proUserId, role === 'pro' ? `${profileOf(c.db, r.profileId).firstName} no puede aceptar tu solicitud` : `${firstName(c.db, r.clientId)} ha rechazado la propuesta`, role === 'pro' ? `/solicitudes/${r.id}` : `/profesional/solicitudes/${r.id}`, { group: r.id });
  return { request: requestSummary(c.db, c.user, r) };
});
route('POST', '/api/requests/:id/withdraw', (c) => {
  const r = reqFor(c);
  if (roleIn(c.user, r) !== 'client') fail(403, 'Solo quien envía la solicitud puede retirarla');
  if (!['enviada', 'contrapropuesta'].includes(r.status)) fail(409, 'Esta solicitud ya no está pendiente');
  setStatus(r, 'retirada', 'client', c.now);
  r.pendingWith = null;
  notify(c.db, c.now, r.proUserId, `${firstName(c.db, r.clientId)} ha retirado su solicitud`, `/profesional/solicitudes/${r.id}`, { group: r.id });
  return { request: requestSummary(c.db, c.user, r) };
});
// Cancelar o pausar fechas concretas de una reserva confirmada
route('POST', '/api/requests/:id/cancel-dates', (c) => {
  const r = reqFor(c);
  const role = roleIn(c.user, r);
  const ids = c.body.visitIds || [];
  const vis = c.db.visits.filter((v) => v.requestId === r.id && ids.includes(v.id) && v.status === 'confirmada');
  if (!vis.length) fail(400, 'Elige al menos una visita confirmada');
  const lines = vis.map((v) => {
    const hours = (localToMs(v.date, v.start) - c.now) / 3600000;
    const late = role === 'client' && hours < CONFIG.cancellation.freeUntilHours;
    const fee = late ? Math.round((v.breakdown.total * CONFIG.cancellation.lateFeePct) / 100) : 0;
    return { visitId: v.id, date: v.date, start: v.start, dur: v.dur, totalCents: v.breakdown.total, feeCents: fee, refundCents: 0 };
  });
  const remaining = c.db.visits.filter((v) => v.requestId === r.id && v.status === 'confirmada' && !ids.includes(v.id));
  const preview = { lines, feeCents: lines.reduce((a, l) => a + l.feeCents, 0), remainingCount: remaining.length, remainingCents: remaining.reduce((a, v) => a + v.breakdown.total, 0) };
  if (c.body.preview) return { preview };
  for (const v of vis) {
    const l = lines.find((x) => x.visitId === v.id);
    v.status = 'cancelada';
    v.cancel = { by: role, at: c.now, reason: c.body.reason || (c.body.pause ? 'pausa' : 'cancelación'), feeCents: l.feeCents };
    v.events.push({ type: 'cancelada', at: c.now, by: role, note: v.cancel.reason });
    const pay = v.paymentId && c.db.payments.find((p) => p.id === v.paymentId);
    if (pay && pay.status === 'autorizado') {
      if (l.feeCents) { pay.capturedCents = l.feeCents; pay.status = 'cobrado'; pay.events.push({ type: 'cobro_cancelacion', at: c.now, amount: l.feeCents }); }
      else { pay.status = 'anulado'; pay.events.push({ type: 'anulado', at: c.now }); }
    }
  }
  const other = role === 'client' ? r.proUserId : r.clientId;
  const desc = vis.length === 1 ? `la visita del ${fmtDayNum(vis[0].date).toLowerCase()}` : `${vis.length} visitas`;
  notify(c.db, c.now, other, `${role === 'client' ? firstName(c.db, r.clientId) : profileOf(c.db, r.profileId).firstName} ha cancelado ${desc}`, role === 'client' ? `/profesional/solicitudes/${r.id}` : `/reservas/${r.id}`, { kind: role === 'pro' ? 'action' : 'info', group: r.id });
  sysMessage(c.db, c.now, r.conversationId, `Cancelada ${desc}`);
  return { preview, request: requestSummary(c.db, c.user, r), replacement: role === 'pro' ? { zoneId: r.zoneId, tasks: r.tasks, slots: vis.map((v) => ({ date: v.date, start: v.start, dur: v.dur })) } : null };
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
    if (['enviada', 'contrapropuesta'].includes(r.status) || payIssue || toClose) tab = 'pendientes';
    else if (r.status === 'aceptada' && next) tab = 'proximas';
    return { ...s, next, tab, payIssue, toClose, receipts: s.visits.filter((v) => v.payment?.receiptId).map((v) => v.payment.receiptId) };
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
  const buf = p.bufferMin ?? 30;
  const end = v.start + v.dur + minutes;
  const busy = busyFor(db, v.profileId, v.date, { excludeVisitIds: [v.id] });
  const clash = busy.find((b) => v.start < b.end + buf && b.start - buf < end);
  return clash ? { ok: false, reason: `No cabe: tiene otra visita a las ${fmtTime(clash.start)} y necesita ${buf} min para desplazarse` } : { ok: true };
}
route('GET', '/api/visits/:id', (c) => {
  const v = visitFor(c);
  const u = c.user;
  const r = c.db.requests.find((x) => x.id === v.requestId);
  const p = profileOf(c.db, v.profileId);
  const role = v.clientId === u.id ? 'client' : v.proUserId === u.id ? 'pro' : 'support';
  const pay = v.paymentId ? c.db.payments.find((x) => x.id === v.paymentId) : null;
  const ext = canExtend(c.db, v, 30);
  return {
    visit: { ...v, historical: undefined }, role, request: requestSummary(c.db, u, r), profile: publicProfile(c.db, p), clientName: firstName(c.db, v.clientId),
    home: v.homeId ? homeView(c.db, u, v.homeId, c.now) : null, payment: pay ? payView(pay) : null,
    extendCheck: { ...ext, minutes: 30, priceDelta: visitBreakdown({ rateCents: v.breakdown.rateCents, durMin: 30 }).base },
    change: c.db.changes.find((ch) => ch.visitIds.includes(v.id) && ch.status === 'pendiente') || null,
    incidents: c.db.incidents.filter((i) => i.visitId === v.id && (i.reporterId === u.id || role === 'support')).map((i) => ({ id: i.id, ref: i.ref, status: i.status, reason: i.reason })),
    startMs: localToMs(v.date, v.start), endMs: localToMs(v.date, v.start + v.dur),
  };
});
route('POST', '/api/visits/:id/event', (c) => {
  const v = visitFor(c);
  const role = v.clientId === c.user.id ? 'client' : 'pro';
  const type = c.body.type;
  const proTypes = ['de_camino', 'he_llegado', 'empezar', 'terminar', 'no_consigo_entrar', 'retraso'];
  const clientTypes = ['retraso', 'no_consigo_entrar', 'aviso'];
  if (!(role === 'pro' ? proTypes : clientTypes).includes(type)) fail(400, 'Acción no disponible');
  const startMs = localToMs(v.date, v.start);
  if (['de_camino', 'he_llegado', 'empezar'].includes(type)) {
    if (v.status !== 'confirmada' && !(type !== 'empezar' && v.status === 'en_curso')) fail(409, 'La visita no está confirmada');
    if (c.now < startMs - 3 * 3600000) fail(409, 'Podrás usar esta acción el mismo día de la visita');
  }
  if (type === 'empezar') { v.status = 'en_curso'; v.startedAt = c.now; }
  if (type === 'terminar') {
    if (v.status !== 'en_curso') fail(409, 'Primero empieza la visita');
    v.status = 'pendiente_cierre'; v.finishedAt = c.now; v.tasksDone = c.body.tasksDone || []; v.tasksPending = c.body.tasksPending || [];
    // Si termina antes de lo reservado, se paga el tiempo real (en tramos de 30 min y respetando su mínimo).
    const worked = Number(c.body.workedMin);
    if (worked && worked < v.dur) {
      const p = profileOf(c.db, v.profileId);
      const real = Math.max(Math.ceil(worked / 30) * 30, p.minDurationMin || 60);
      if (real < v.dur) {
        v.bookedDur = v.bookedDur || v.dur; v.dur = real;
        v.breakdown = visitBreakdown({ rateCents: v.breakdown.rateCents, durMin: real, supplementCents: v.breakdown.supplement, discountCents: v.breakdown.discount, feeCents: v.breakdown.fee });
        v.events.push({ type: 'tiempo_real', at: c.now, by: 'pro', note: `${durLabel(real)} en lugar de ${durLabel(v.bookedDur)}` });
      }
    }
    for (const e of v.extensions) if (e.status === 'pendiente') e.status = 'caducada';
    notify(c.db, c.now, v.clientId, `¿Todo bien con la visita? Confirma y paga ${fmtMoney(v.breakdown.total)}`, `/visitas/${v.id}/cierre`, { kind: 'action', group: v.requestId });
  }
  const labels = { de_camino: 'va de camino', he_llegado: 'ha llegado', empezar: 'ha empezado la visita', terminar: 'ha terminado la visita', no_consigo_entrar: 'no consigue entrar', retraso: 'avisa de un retraso', aviso: 'ha dejado un aviso' };
  v.events.push({ type, at: c.now, by: role, note: String(c.body.note || '').slice(0, 300) });
  const other = role === 'pro' ? v.clientId : v.proUserId;
  const who = role === 'pro' ? profileOf(c.db, v.profileId).firstName : firstName(c.db, v.clientId);
  if (type !== 'terminar') notify(c.db, c.now, other, `${who} ${labels[type]}${c.body.note ? `: «${String(c.body.note).slice(0, 80)}»` : ''}`, `/visitas/${v.id}`, { kind: type === 'no_consigo_entrar' ? 'action' : 'info', group: v.requestId });
  return { ok: true, status: v.status };
});
route('POST', '/api/visits/:id/extension', (c) => {
  const v = visitFor(c);
  if (v.proUserId !== c.user.id) fail(403, 'Solo el profesional puede proponer tiempo adicional');
  if (v.status !== 'en_curso') fail(409, 'Solo se puede ampliar una visita en curso');
  if (v.extensions.some((e) => e.status === 'pendiente')) fail(409, 'Ya hay una ampliación pendiente');
  const minutes = Number(c.body.minutes) || 30;
  const fit = canExtend(c.db, v, minutes);
  if (!fit.ok) fail(409, fit.reason);
  const priceDelta = visitBreakdown({ rateCents: v.breakdown.rateCents, durMin: minutes }).base;
  const e = { id: uid('ext'), minutes, priceDelta, newEnd: v.start + v.dur + minutes, newTotal: v.breakdown.total + priceDelta, previousTotal: v.breakdown.total, status: 'pendiente', at: c.now, expiresAt: c.now + CONFIG.booking.extensionExpiryMin * 60000 };
  v.extensions.push(e);
  v.events.push({ type: 'ampliacion_propuesta', at: c.now, by: 'pro', note: `+${minutes} min · ${fmtMoney(priceDelta)}` });
  notify(c.db, c.now, v.clientId, `${profileOf(c.db, v.profileId).firstName} propone añadir ${minutes} min · ${fmtMoney(priceDelta)}`, `/visitas/${v.id}`, { kind: 'action', group: v.requestId });
  return { extension: e };
});
route('POST', '/api/visits/:id/extension/respond', (c) => {
  const v = visitFor(c);
  if (v.clientId !== c.user.id) fail(403, 'Solo el cliente puede aceptar el cambio de precio');
  const e = v.extensions.find((x) => x.status === 'pendiente') || fail(409, 'La propuesta ya no está pendiente: se mantiene la hora de fin acordada');
  if (c.body.accept) {
    const fit = canExtend(c.db, v, e.minutes);
    if (!fit.ok) { e.status = 'no_cabe'; fail(409, fit.reason); }
    if (c.body.expectedTotal && Number(c.body.expectedTotal) !== e.newTotal) fail(409, 'El importe ha cambiado. Revísalo de nuevo.');
    e.status = 'aceptada'; e.respondedAt = c.now;
    v.dur += e.minutes;
    v.breakdown = visitBreakdown({ rateCents: v.breakdown.rateCents, durMin: v.dur, supplementCents: v.breakdown.supplement });
    const pay = v.paymentId && c.db.payments.find((p) => p.id === v.paymentId);
    if (pay && pay.status === 'autorizado') { pay.amountCents = v.breakdown.total; pay.authorizedCents = v.breakdown.total; pay.events.push({ type: 'autorizacion_ampliada', at: c.now, amount: v.breakdown.total }); }
    v.events.push({ type: 'ampliacion_aceptada', at: c.now, by: 'client', note: `Nuevo total ${fmtMoney(v.breakdown.total)}` });
  } else {
    e.status = 'rechazada'; e.respondedAt = c.now;
    v.events.push({ type: 'ampliacion_rechazada', at: c.now, by: 'client' });
  }
  notify(c.db, c.now, v.proUserId, c.body.accept ? `${firstName(c.db, v.clientId)} acepta ${e.minutes} min más · nuevo total ${fmtMoney(v.breakdown.total)}` : `${firstName(c.db, v.clientId)} prefiere mantener la hora de fin`, `/visitas/${v.id}`, { group: v.requestId });
  return { visit: v };
});
route('POST', '/api/visits/:id/confirm', (c) => {
  const v = visitFor(c);
  if (v.clientId !== c.user.id) fail(403, 'Solo el cliente confirma la visita');
  const key = c.body.idempotencyKey && `${c.user.id}:confirm:${c.body.idempotencyKey}`;
  if (v.status === 'completada') { const pay = c.db.payments.find((p) => p.id === v.paymentId); return { ok: true, already: true, payment: pay && payView(pay) }; }
  if (v.status !== 'pendiente_cierre') fail(409, 'La visita todavía no ha terminado');
  if (c.body.expectedTotal && Number(c.body.expectedTotal) !== v.breakdown.total) fail(409, `El importe ha cambiado a ${fmtMoney(v.breakdown.total)}. Revísalo antes de confirmar.`);
  const pay = capture(c.db, c.now, v, 'client');
  v.status = 'completada'; v.completedAt = c.now;
  v.events.push({ type: 'completada', at: c.now, by: 'client' });
  if (key) c.db.idempotency[key] = v.id;
  notify(c.db, c.now, v.proUserId, `${firstName(c.db, v.clientId)} ha confirmado la visita · ${fmtMoney(v.breakdown.proReceives)} pendiente de transferencia`, `/profesional/ingresos`, { group: v.requestId });
  return { ok: true, payment: payView(pay) };
});
route('POST', '/api/visits/:id/help', (c) => {
  const v = visitFor(c);
  const inc = newIncident(c.db, c.now, { reporterId: c.user.id, visitId: v.id, requestId: v.requestId, reason: c.body.reason || 'desacuerdo', description: String(c.body.description || 'Necesito ayuda con esta visita').slice(0, 2000), status: 'en_revision' });
  c.db.incidents.push(inc);
  v.events.push({ type: 'ayuda_solicitada', at: c.now, by: c.user.id === v.clientId ? 'client' : 'pro' });
  notify(c.db, c.now, c.user.id, `Hemos abierto la incidencia ${inc.ref}. No se cobrará la visita hasta revisarla.`, `/ayuda/${inc.id}`, { group: v.requestId });
  return { incident: { id: inc.id, ref: inc.ref } };
});

// ── Cambios de horario (reprogramar)
route('POST', '/api/changes', (c) => {
  const u = needUser(c);
  const ids = c.body.visitIds || [];
  const vis = c.db.visits.filter((v) => ids.includes(v.id));
  if (!vis.length) fail(400, 'Elige las visitas que quieres cambiar');
  const r = c.db.requests.find((x) => x.id === vis[0].requestId);
  const role = roleIn(u, r) || fail(403, 'No tienes acceso a esta reserva');
  if (vis.some((v) => v.requestId !== r.id || v.status !== 'confirmada')) fail(409, 'Solo se pueden cambiar visitas confirmadas de la misma reserva');
  if (c.db.changes.some((ch) => ch.status === 'pendiente' && ch.visitIds.some((id) => ids.includes(id)))) fail(409, 'Ya hay un cambio pendiente para alguna de esas visitas');
  const p = profileOf(c.db, r.profileId);
  const to = vis.map((v) => ({ visitId: v.id, date: c.body.date && vis.length === 1 ? c.body.date : v.date, start: c.body.start != null ? Number(c.body.start) : v.start, dur: c.body.dur ? Number(c.body.dur) : v.dur }));
  const checks = to.map((t) => ({ ...t, check: checkSlot(c.db, p, t, { now: c.now, tasks: r.tasks, excludeVisitIds: ids, ignoreNotice: true }) }));
  const bad = checks.filter((x) => !x.check.ok);
  const before = vis.reduce((a, v) => a + v.breakdown.total, 0);
  const after = to.reduce((a, t) => a + priceSlot(p, r.tasks, t.dur).total, 0);
  const preview = { items: vis.map((v, i) => ({ visitId: v.id, from: { date: v.date, start: v.start, dur: v.dur }, to: to[i], ok: checks[i].check.ok, reasons: checks[i].check.reasons.map((x) => x.text) })), beforeCents: before, afterCents: after };
  if (c.body.preview) return { preview };
  if (bad.length) fail(409, `No está disponible: ${bad.map((b) => fmtSlot(b)).join('; ')}`, { preview });
  const ch = { id: uid('chg'), requestId: r.id, visitIds: ids, proposedBy: role, by: u.id, items: preview.items, beforeCents: before, afterCents: after, status: 'pendiente', at: c.now, note: String(c.body.note || '').slice(0, 300) };
  c.db.changes.push(ch);
  const first = preview.items[0];
  const desc = ids.length === 1 ? `mover el ${fmtDayNum(first.from.date).toLowerCase()} a las ${fmtTime(first.to.start)}` : `cambiar ${ids.length} visitas`;
  notify(c.db, c.now, role === 'client' ? r.proUserId : r.clientId, `${role === 'client' ? firstName(c.db, r.clientId) : p.firstName} propone ${desc}`, role === 'client' ? `/profesional/solicitudes/${r.id}` : `/reservas/${r.id}`, { kind: 'action', group: r.id });
  sysMessage(c.db, c.now, r.conversationId, `Propuesta de cambio: ${desc}. La cita original se mantiene hasta que se acepte.`);
  return { change: ch };
});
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
    const bad = ch.items.filter((it) => !checkSlot(c.db, p, it.to, { now: c.now, tasks: r.tasks, excludeVisitIds: ch.visitIds, ignoreNotice: true }).ok);
    if (bad.length) { ch.status = 'no_disponible'; fail(409, 'La alternativa ya no está disponible. Se mantiene el acuerdo anterior.'); }
    for (const it of ch.items) {
      const v = c.db.visits.find((x) => x.id === it.visitId);
      v.date = it.to.date; v.start = it.to.start; v.dur = it.to.dur;
      v.breakdown = priceSlot(p, r.tasks, v.dur);
      v.events.push({ type: 'reprogramada', at: c.now, by: role, note: `${fmtSlot(it.from)} → ${fmtSlot(it.to)}` });
      const pay = v.paymentId && c.db.payments.find((x) => x.id === v.paymentId);
      if (pay && pay.status === 'autorizado') { pay.amountCents = v.breakdown.total; pay.authorizedCents = v.breakdown.total; }
    }
    ch.status = 'aceptado';
  } else ch.status = 'rechazado';
  ch.resolvedAt = c.now;
  sysMessage(c.db, c.now, r.conversationId, ch.status === 'aceptado' ? 'Cambio de horario aceptado' : 'Cambio de horario rechazado: se mantiene la hora original');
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
route('POST', '/api/payments/:id/complete-check', (c) => {
  const p = payFor(c);
  if (p.status !== 'requiere_accion') return { payment: payView(p) };
  const pm = c.db.payMethods.find((m) => m.id === p.methodId);
  if (!pm) fail(400, 'Elige un método de pago de prueba');
  p.status = 'autorizado'; p.authorizedCents = p.amountCents;
  p.events.push({ type: 'comprobacion_completada', at: c.now });
  return { payment: payView(p) };
});
route('POST', '/api/payments/:id/retry', (c) => {
  const p = payFor(c);
  if (!['fallido', 'requiere_accion'].includes(p.status)) return { payment: payView(p) };
  const pm = c.db.payMethods.find((m) => m.id === c.body.methodId && m.userId === p.userId) || fail(400, 'Elige un método de pago');
  const out = pmOutcome(pm);
  p.methodId = pm.id; p.methodMasked = `${pm.label} •••• ${pm.last4}`;
  p.status = out === 'comprobando' ? 'sin_iniciar' : out; p.checking = out === 'comprobando';
  if (out === 'autorizado') p.authorizedCents = p.amountCents;
  p.events.push({ type: `reintento_${out}`, at: c.now });
  const r = c.db.requests.find((x) => x.id === p.requestId);
  if (r) r.payMethodId = pm.id;
  return { payment: payView(p) };
});
// Evento del proveedor (simulado). Idempotente por eventId.
function applyProviderEvent(db, now, ev) {
  if (!ev.eventId) fail(400, 'Falta eventId');
  if (db.processedEvents.includes(ev.eventId)) return { duplicate: true };
  const p = db.payments.find((x) => x.id === ev.paymentId) || fail(404, 'Pago no encontrado');
  db.processedEvents.push(ev.eventId);
  if (ev.type === 'payment.authorized' && ['sin_iniciar', 'requiere_accion'].includes(p.status)) { p.status = 'autorizado'; p.authorizedCents = p.amountCents; p.checking = false; }
  if (ev.type === 'payment.failed' && ['sin_iniciar', 'requiere_accion'].includes(p.status)) { p.status = 'fallido'; p.checking = false; }
  if (ev.type === 'payment.captured' && p.status === 'autorizado') {
    const v = db.visits.find((x) => x.id === p.visitId);
    if (v && v.status === 'pendiente_cierre') { capture(db, now, v, 'proveedor'); v.status = 'completada'; v.completedAt = now; }
  }
  p.events.push({ type: `evento:${ev.type}`, at: now, eventId: ev.eventId });
  return { duplicate: false, payment: payView(p) };
}
route('POST', '/api/payments/webhook', (c) => {
  if (!demoAllowed()) fail(404, 'No disponible');
  return applyProviderEvent(c.db, c.now, c.body);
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
  const completed = c.db.visits.filter((v) => v.requestId === r.id && v.status === 'completada');
  if (!completed.length) fail(409, 'Podrás opinar cuando haya al menos una visita completada');
  const unitKey = r.kind === 'single' ? `visit:${completed[0].id}` : `request:${r.id}`;
  if (c.db.reviews.some((x) => x.unitKey === unitKey)) fail(409, r.kind === 'single' ? 'Ya has publicado una opinión para esta visita' : 'Ya has publicado una opinión para este bloque de visitas');
  const stars = Number(c.body.stars);
  if (!(stars >= 1 && stars <= 5)) fail(400, 'Elige de 1 a 5 estrellas');
  const cats = c.body.categories || {};
  const rv = { id: uid('rv'), profileId: r.profileId, clientId: u.id, authorName: u.name.split(' ')[0], unitKey, visitId: completed[completed.length - 1].id, requestId: r.id, kind: r.kind, stars, categories: { puntualidad: Number(cats.puntualidad) || stars, comunicacion: Number(cats.comunicacion) || stars, calidad: Number(cats.calidad) || stars }, text: String(c.body.text || '').slice(0, 1200), tip: String(c.body.tip || '').slice(0, 400), task: r.tasks[0], verified: true, fictitious: false, response: null, at: c.now, reports: [] };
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
  const inc = newIncident(c.db, c.now, { reporterId: u.id, visitId: b.visitId || null, requestId: b.visitId ? c.db.visits.find((x) => x.id === b.visitId).requestId : null, reason: b.reason, description: String(b.description || '').slice(0, 2000), unsafe: !!b.unsafe, files });
  c.db.incidents.push(inc);
  if (b.unsafe && b.visitId) {
    const v = c.db.visits.find((x) => x.id === b.visitId);
    v.events.push({ type: 'situacion_insegura', at: c.now, by: v.clientId === u.id ? 'client' : 'pro' });
  }
  notify(c.db, c.now, u.id, `Incidencia ${inc.ref} registrada. Te avisaremos aquí del siguiente paso.`, `/ayuda/${inc.id}`, { group: inc.id });
  return { incident: incidentView(inc, u) };
});
function incidentView(i, u) {
  return { id: i.id, ref: i.ref, status: i.status, reason: i.reason, description: i.description, unsafe: i.unsafe, visitId: i.visitId, createdAt: i.createdAt, history: i.history, messages: i.messages, files: i.files.map((f) => ({ id: f.id, name: f.name, type: f.type, size: f.size })), nextStep: { abierta: 'Soporte revisará tu caso. Te avisaremos en Avisos.', en_revision: 'Una persona del equipo está revisando el caso.', pendiente_info: 'Necesitamos que añadas información.', resuelta: 'Caso resuelto. Puedes responder si necesitas algo más.' }[i.status], mine: i.reporterId === u.id };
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
  if (!p) { p = defaultProfile(u, c.now); c.db.profiles.push(p); u.proProfileId = p.id; }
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
  if (p.verifications.payout !== 'valida') m.push({ field: 'payout', label: 'Método de cobro', link: '/profesional/publicar' });
  return m;
}
route('PUT', '/api/pro/profile', (c) => {
  const p = needPro(c);
  const b = c.body;
  const next = { ...p, ...pick(b, ['firstName', 'lastInitial', 'experienceYears', 'languages', 'age', 'quote', 'howIWork', 'bio', 'areas', 'radiusKm', 'rateCents', 'minDurationMin', 'weekly', 'exceptions', 'minNoticeHours', 'bufferMin', 'petsOk', 'products', 'acceptsSeries', 'acceptsStable', 'acceptsOneHour', 'services', 'draftStep', 'video', 'hue']) };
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
  if (b.exceptions) {
    const conflicts = [];
    for (const e of b.exceptions) {
      for (const v of c.db.visits.filter((x) => x.profileId === p.id && x.date === e.date && ACTIVE_VISIT.has(x.status))) {
        if (!(e.windows || []).some(([a, z]) => a <= v.start && v.start + v.dur <= z)) conflicts.push(visitLite(c.db, v));
      }
    }
    if (conflicts.length) fail(409, 'Tienes visitas confirmadas en esas fechas. Gestiónalas por separado antes de bloquear el día.', { conflicts });
  }
  if (b.photo && !String(b.photo).startsWith('demo:')) { const f = parseFile({ name: 'foto', dataUrl: b.photo }); if (!f.type.startsWith('image/')) fail(400, 'La foto debe ser JPG o PNG'); next.photo = `data:${f.type};base64,${f.data}`; }
  if (b.photo === null) next.photo = null;
  delete next.video;
  next.updatedAt = c.now;
  Object.assign(p, next);
  return { profile: p, missing: missingForPublish(p) };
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
  else {
    // Cuenta de cobro: la verifica el proveedor de pagos. Sin proveedor solo existe en pruebas, señalada como simulada.
    if (CONFIG.payments.realCharges) fail(409, 'Completa el alta de cobros con el proveedor de pagos', { code: 'payout_onboarding' });
    if (!demoAllowed()) fail(503, 'El alta de cuentas de cobro está pendiente de activar con el proveedor de pagos. Te avisaremos en cuanto puedas completarla.');
    p.verifications.payout = 'valida';
    p.verifications.simulated = true;
  }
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
  const m = missingForPublish(p);
  if (m.length) fail(400, 'Faltan algunos datos para publicar', { missing: m });
  p.status = 'published';
  if (!p.joinedAt) p.joinedAt = c.now;
  p.draftStep = 'done';
  return { profile: p };
});
route('POST', '/api/pro/pause', (c) => {
  const p = needPro(c);
  if (c.body.resume) { if (missingForPublish(p).length) fail(400, 'Completa tu perfil para reactivarlo'); p.status = 'published'; }
  else p.status = 'paused';
  const active = c.db.visits.filter((v) => v.profileId === p.id && ACTIVE_VISIT.has(v.status)).length;
  return { profile: p, keptVisits: active };
});
route('GET', '/api/pro/today', (c) => {
  const p = needPro(c);
  const mine = c.db.visits.filter((v) => v.profileId === p.id && !v.historical);
  const upcoming = mine.filter((v) => ACTIVE_VISIT.has(v.status)).sort((a, b) => localToMs(a.date, a.start) - localToMs(b.date, b.start));
  const today = localParts(c.now).date;
  const wkStart = mondayOf(today);
  const weekMin = mine.filter((v) => ACTIVE_VISIT.has(v.status) && v.date >= wkStart && v.date <= addDays(wkStart, 6)).reduce((a, v) => a + v.dur, 0);
  const requests = c.db.requests.filter((r) => r.profileId === p.id && r.pendingWith === 'pro' && ['enviada', 'contrapropuesta'].includes(r.status)).map((r) => requestSummary(c.db, c.user, r));
  const earn = earnings(c.db, c.user.id, c.now);
  const next = upcoming[0] ? { ...visitLite(c.db, upcoming[0]), zone: zoneById(c.db.requests.find((r) => r.id === upcoming[0].requestId)?.zoneId)?.name, clientName: firstName(c.db, upcoming[0].clientId), startMs: localToMs(upcoming[0].date, upcoming[0].start), requestId: upcoming[0].requestId, conversationId: c.db.requests.find((r) => r.id === upcoming[0].requestId)?.conversationId } : null;
  const openSlots = [];
  for (let i = 0; i < 7 && openSlots.length < 4; i++) {
    const d = addDays(today, i);
    for (const [a, b] of windowsFor(p, d)) if (checkSlot(c.db, p, { date: d, start: a, dur: p.minDurationMin }, { now: c.now }).ok) openSlots.push({ date: d, start: a, end: b });
  }
  return { profile: publicProfile(c.db, p), status: p.status, next, upcoming: upcoming.slice(0, 5).map((v) => visitLite(c.db, v)), requests, weekMinutes: weekMin, earnings: earn.totals, openSlots };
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
    const visits = c.db.visits.filter((v) => v.profileId === p.id && v.date === date && !v.historical && v.status !== 'cancelada').sort((a, b) => a.start - b.start).map((v) => ({ ...visitLite(c.db, v), clientName: firstName(c.db, v.clientId), zone: zoneById(c.db.requests.find((r) => r.id === v.requestId)?.zoneId)?.name, requestId: v.requestId }));
    const pending = [];
    for (const r of c.db.requests.filter((x) => x.profileId === p.id && ['enviada', 'contrapropuesta'].includes(x.status))) {
      for (const s of versionOf(r).slots) if (s.date === date) pending.push({ requestId: r.id, start: s.start, dur: s.dur, clientName: firstName(c.db, r.clientId), pendingWith: r.pendingWith, conflict: !checkSlot(c.db, p, s, { now: c.now, tasks: r.tasks, ignoreNotice: true }).ok });
    }
    out.push({ date, windows: windowsFor(p, date), visits, pending, blocks: c.db.blocks.filter((b) => b.profileId === p.id && b.date === date), buffer: p.bufferMin, exception: (p.exceptions || []).find((e) => e.date === date) || null });
  }
  return { days: out };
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
function earnings(db, proUserId, now) {
  const vis = db.visits.filter((v) => v.proUserId === proUserId && !v.historical);
  const rows = [];
  const totals = { previsto: 0, pendiente: 0, disponible: 0, transferido: 0 };
  for (const v of vis) {
    const po = db.payouts.find((x) => x.visitId === v.id);
    let state;
    if (po) state = po.status === 'disponible' ? 'disponible' : ['enviada', 'confirmada'].includes(po.status) ? 'transferido' : po.status === 'fallida' ? 'fallida' : 'pendiente';
    else if (v.status === 'confirmada' || v.status === 'en_curso') state = 'previsto';
    else if (v.status === 'pendiente_cierre') state = 'pendiente';
    else continue;
    const amount = po ? po.amountCents : v.breakdown.proReceives;
    if (totals[state] != null) totals[state] += amount;
    rows.push({ visitId: v.id, requestId: v.requestId, date: v.date, start: v.start, dur: v.dur, clientName: firstName(db, v.clientId), gross: v.breakdown.base + v.breakdown.supplement, fees: v.breakdown.commission, adjustments: po?.adjustments || [], amount, state, payout: po ? { id: po.id, status: po.status, availableAt: po.availableAt } : null });
  }
  rows.sort((a, b) => b.date.localeCompare(a.date) || b.start - a.start);
  return { rows, totals };
}
route('GET', '/api/pro/earnings', (c) => {
  needPro(c);
  const e = earnings(c.db, c.user.id, c.now);
  const from = c.query.from, to = c.query.to;
  if (from || to) e.rows = e.rows.filter((r) => (!from || r.date >= from) && (!to || r.date <= to));
  return e;
});
route('POST', '/api/pro/payouts/transfer', (c) => {
  needPro(c);
  if (!demoAllowed()) fail(404, 'No disponible');
  const list = c.db.payouts.filter((po) => po.proUserId === c.user.id && po.status === 'disponible');
  for (const po of list) { po.status = 'enviada'; po.sentAt = c.now; po.history.push({ status: 'enviada', at: c.now }); }
  return { sent: list.length, amountCents: list.reduce((a, p) => a + p.amountCents, 0) };
});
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
  return { hits };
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
  if (c.body.what === 'address' && r) { const h = c.db.homes.find((x) => x.id === r.homeId); return { address: h ? `${h.address} (${zoneById(h.zoneId)?.name})` : null }; }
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
  const amount = Math.round(Number(c.body.amountCents));
  const reason = String(c.body.reason || '').trim();
  if (!c.body.confirm) fail(400, 'Confirma la devolución');
  if (!reason) fail(400, 'Indica el motivo');
  if (!['cobrado', 'reembolsado_parcial'].includes(p.status)) fail(409, 'Solo se puede devolver un pago cobrado');
  if (!(amount > 0) || amount > p.capturedCents - p.refundedCents) fail(400, `El importe debe estar entre 0,01 € y ${fmtMoney(p.capturedCents - p.refundedCents)}`);
  p.refundedCents += amount;
  p.status = p.refundedCents >= p.capturedCents ? 'reembolsado' : 'reembolsado_parcial';
  p.events.push({ type: 'reembolso', at: c.now, amount, by: c.user.id, reason });
  const rc = c.db.receipts.find((x) => x.paymentId === p.id);
  if (rc) rc.refunds.push({ ref: ref('DEV'), amountCents: amount, at: c.now, reason });
  const po = c.db.payouts.find((x) => x.paymentId === p.id);
  if (po) { po.adjustments.push({ amountCents: -amount, reason: 'Devolución al cliente', at: c.now }); po.amountCents -= amount; }
  audit(c, 'reembolso', p.ref, reason, `${fmtMoney(amount)} · estado ${p.status}`);
  notify(c.db, c.now, p.userId, `Te hemos devuelto ${fmtMoney(amount)} (${p.ref})`, rc ? `/cuenta/pagos/${rc.id}` : '/cuenta', { group: p.requestId });
  return { payment: payView(p) };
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
  p.status = c.body.lift ? 'published' : 'suspended';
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
const EDITABLE = {
  'money.commissionPct': { min: 0, max: 40, label: 'Comisión sobre el importe de la profesional (%)' },
  'money.clientFeeCents': { min: 0, max: 1000, label: 'Gastos de gestión por visita para el cliente (céntimos)' },
  'cancellation.freeUntilHours': { min: 0, max: 168, label: 'Cancelación gratuita hasta (horas antes)' },
  'cancellation.lateFeePct': { min: 0, max: 100, label: 'Cargo por cancelación tardía (%)' },
  'booking.requestExpiryHours': { min: 1, max: 72, label: 'Caducidad de una solicitud sin respuesta (horas)' },
  'booking.closeReviewHours': { min: 1, max: 168, label: 'Plazo para reclamar tras la visita (horas)' },
  'booking.payoutHoldHours': { min: 0, max: 336, label: 'Retención antes de pagar a la profesional (horas)' },
};
const getPath = (o, k) => k.split('.').reduce((a, x) => a?.[x], o);
const setPath = (o, k, v) => { const ks = k.split('.'); const last = ks.pop(); ks.reduce((a, x) => a[x], o)[last] = v; };
const DEFAULTS = Object.fromEntries(Object.keys(EDITABLE).map((k) => [k, getPath(CONFIG, k)]));
export function applySettings(db) {
  for (const [k, v] of Object.entries(DEFAULTS)) setPath(CONFIG, k, v);
  for (const [k, v] of Object.entries(db.settings || {})) if (EDITABLE[k]) setPath(CONFIG, k, v);
  CONFIG.cancellation.text = `Cancelación gratuita hasta ${CONFIG.cancellation.freeUntilHours} h antes. Después se cobra el ${CONFIG.cancellation.lateFeePct} % de la visita.`;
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
export function createHandler(store, { seedNow, deliver = testDeliver, seed = demoAllowed() } = {}) {
  const reset = () => { store.db = seed ? buildSeed(seedNow ? seedNow() : Date.now()) : emptyDb(); store.save(); applySettings(store.db); };
  if (!store.load()) reset();
  if (migrate(store.db, { onBeforeMigrate: () => store.backup?.('antes-de-migrar') }).length) store.save();
  applySettings(store.db);
  return async function handle(method, url, headers, body) {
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
    const user = session ? db.users.find((x) => x.id === session.userId && !x.deletedAt) || null : null;
    const ctx = { db, now, user, token, session, ua: headers['user-agent'] || '', body: body || {}, params, query, reset, deliver };
    try {
      tick(db, now);
      purgeAuth(db, now);
      const out = await r.handler(ctx);
      store.save();
      if (out && out.__raw) return { status: 200, raw: out.__raw, type: out.type, filename: out.filename };
      return { status: 200, json: out };
    } catch (e) {
      if (e instanceof HttpError) { store.save(); return { status: e.status, json: { error: e.message, ...e.extra } }; }
      console.error(e);
      return { status: 500, json: { error: 'Algo ha fallado en el servidor. Tus datos no se han perdido; vuelve a intentarlo.' } };
    }
  };
}
