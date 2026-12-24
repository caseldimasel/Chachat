// Organizar la relación desde el chat: huecos compartidos, semana a semana, tarjetas con botones,
// agenda por casas y pagos por periodo. No guarda copias: todo se calcula de las visitas, solicitudes,
// cambios y pagos que ya existen, con el mismo motor de disponibilidad que el resto de la aplicación.
import { localParts, localToMs, addDays, weekday, mondayOf, fmtTime, fmtDayNum, fmtDateLong, durLabel } from '../public/shared/time.js';
import { zoneById, PLAN_ITEMS } from '../public/shared/catalog.js';
import { fmtMoney } from '../public/shared/money.js';
import { gapNeeded, occursOn } from '../public/shared/agenda.js';
import { checkSlot, checkSlots, findAlternative, coversZone, busyFor, windowsFor, ACTIVE_VISIT } from './availability.js';
import { linkFor, everLinked, openTo, ownHomes, placeOf } from './links.js';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const OPEN_REQ = ['enviada', 'contrapropuesta'];
const DEAD = ['cancelada', 'pausada', 'no_presentado'];
export const MODES = {
  fijo: { name: 'Días fijos', text: () => 'Siempre los mismos días y a la misma hora' },
  excepciones: { name: 'Días fijos, con cambios', text: () => 'Los mismos días, y los cambiamos cuando haga falta' },
  flexible: { name: 'Cada semana lo vemos', text: () => 'Cada semana elegimos los días' },
  horas_semana: { name: 'Horas a la semana', text: (m) => `${durLabel(m)} a la semana, en los días que acordemos`, hours: true },
  horas_mes: { name: 'Horas al mes', text: (m) => `${durLabel(m)} al mes, en los días que acordemos`, hours: true },
  marcha: { name: 'Sobre la marcha', text: () => 'Sobre la marcha, cuando haga falta' },
};

const PLAN_NAMES = Object.fromEntries(PLAN_ITEMS.map((x) => [x.id, x.name]));

export function registerOrganizar(x) {
  const { route, fail, uid, needPro, convFor, profileOf, firstName, notify, sysMessage, relationFor, relId, dayStarts, freeIv, versionOf, homeLabel, publicReason, reqMoney, monthSummary, termsOf, planForVisit, pendingTasks, periodOf, PAY_PLANS, ensureConversation, absencesOf, covers, isDirect, waitingPays } = x;

  const pairVisits = (db, clientId, profileId) => db.visits.filter((v) => v.clientId === clientId && v.profileId === profileId && !v.historical);
  const pairReqs = (db, clientId, profileId) => db.requests.filter((r) => r.clientId === clientId && r.profileId === profileId).sort((a, b) => b.createdAt - a.createdAt);
  const byTime = (a, b) => a.date.localeCompare(b.date) || a.start - b.start;
  const inRange = (from, n = 7) => (v) => v.date >= from && v.date <= addDays(from, n - 1);
  const slotOf = (v) => ({ date: v.date, start: v.start, dur: v.dur });
  const reqById = (db, id) => db.requests.find((r) => r.id === id);
  const kid = (v) => (v ? { id: v.id, date: v.date, start: v.start, dur: v.dur, status: v.status } : null);
  const payPlanOf = (db, clientId, profileId) => { const l = pairReqs(db, clientId, profileId); return (l.find((r) => r.status === 'aceptada') || l[0])?.payPlan || 'visita'; };
  // El precio por hora de la pareja: el que acordaron al conectarse o en la última propuesta aceptada.
  const rateOf = (db, clientId, p) => linkFor(db, clientId, p.id)?.rateCents ?? p.rateCents;
  // La casa que ella ya llevaba en su agenda y con la que ahora se organiza aquí: sus visitas de siempre esa semana.
  const usualFrom = (db, clientId, profileId, from, today) => {
    const l = linkFor(db, clientId, profileId), h = l?.proHomeId && (db.proHomes || []).find((y) => y.id === l.proHomeId && y.status !== 'archivada');
    if (!h) return null;
    const out = [];
    for (let k = 0; k < 7; k++) { const d = addDays(from, k), o = d >= today && occursOn(h, d); if (o) out.push({ date: d, start: o.start, dur: o.dur }); }
    return out.length ? out : null;
  };
  // Un hogar nunca ve qué ocupa la agenda de ella: solo lo libre.
  const freeOn = (c, p, date, zoneId, opts) => (date < localParts(c.now).date ? [] : freeIv(dayStarts(c, p, date, zoneId, opts)));

  // ── Cómo se organizan (lo acordado por las dos partes)
  function cleanArrangement(d = {}) {
    const M = MODES[d?.mode] || fail(400, 'Elige cómo os organizáis');
    const minutes = M.hours ? Math.round(Number(d.minutes)) : null;
    if (M.hours && !(minutes >= 60 && minutes <= (d.mode === 'horas_semana' ? 40 : 160) * 60 && minutes % 30 === 0)) fail(400, 'Di cuántas horas');
    return { data: { mode: d.mode, ...(minutes ? { minutes } : {}) }, text: M.text(minutes) };
  }
  function arrangement(db, relationId) {
    const t = termsOf(db, relationId).find((y) => y.topic === 'organizacion' && y.status === 'aceptado' && !y.remove);
    const waiting = termsOf(db, relationId).find((y) => y.topic === 'organizacion' && y.status === 'propuesto');
    return { mode: t?.data?.mode || null, minutes: t?.data?.minutes || null, text: t?.text || null, waiting: waiting ? { id: waiting.id, text: waiting.text, by: waiting.by } : null, modes: Object.fromEntries(Object.entries(MODES).map(([k, m]) => [k, { name: m.name, hours: !!m.hours, text: m.hours ? null : m.text() }])) };
  }
  // «6 de 8 h organizadas»: lo acordado por semana o por mes y lo que ya hay en la agenda.
  function target(db, clientId, profileId, from) {
    const a = arrangement(db, relId(clientId, profileId));
    if (!a.minutes) return null;
    const month = a.mode === 'horas_mes';
    const ok = month ? (v) => v.date.slice(0, 7) === from.slice(0, 7) : inRange(from);
    return { unit: month ? 'mes' : 'semana', minutes: a.minutes, done: pairVisits(db, clientId, profileId).filter((v) => ok(v) && !DEAD.includes(v.status)).reduce((s, v) => s + v.dur, 0) };
  }

  // ── Una semana de la pareja: lo libre, lo que ya hay y lo que está esperando respuesta
  function lastWeek(c, p, visits, from, checkOpts) {
    const past = visits.filter((v) => v.date < from && !DEAD.includes(v.status) && v.status !== 'incidencia').sort(byTime);
    if (!past.length) return null;
    const mon = mondayOf(past[past.length - 1].date);
    const move = Math.round((Date.parse(from) - Date.parse(mon)) / 86400000);
    if (move > 42) return null;
    const already = visits.filter((v) => inRange(from)(v) && !DEAD.includes(v.status));
    const slots = past.filter((v) => v.date >= mon).map((v) => ({ date: addDays(v.date, move), start: v.start, dur: v.dur, had: slotOf(v) }));
    const per = checkSlots(c.db, p, slots, checkOpts);
    return { from: mon, slots: per.map((s) => { const have = already.some((v) => v.date === s.date && v.start < s.start + s.dur && s.start < v.start + v.dur); const alt = !s.check.ok && !have ? findAlternative(c.db, p, s, { ...checkOpts, maxShift: 600 }) : null; return { date: s.date, start: s.start, dur: s.dur, had: s.had, have, ok: s.check.ok, alt: alt && { date: alt.date, start: alt.start, dur: alt.dur } }; }) };
  }
  const cvRole = (c, cv) => (cv.proUserId === c.user.id ? 'pro' : 'client');
  const zoneOf = (db, clientId, reqs, homeId) => db.homes.find((h) => h.id === homeId && h.userId === clientId)?.zoneId || reqs.find((r) => r.zoneId)?.zoneId || null;
  route('GET', '/api/conversations/:id/week', (c) => {
    const cv = convFor(c), db = c.db, role = cvRole(c, cv), p = profileOf(db, cv.profileId);
    const today = localParts(c.now).date;
    const from = mondayOf(DATE.test(String(c.query.from || '')) ? c.query.from : addDays(today, 7));
    const reqs = pairReqs(db, cv.clientId, p.id), visits = pairVisits(db, cv.clientId, p.id);
    const homes = role === 'client' ? db.homes.filter((h) => h.userId === cv.clientId).map((h) => ({ id: h.id, name: h.alias || 'Casa', covered: covers(db, p, cv.clientId, h.zoneId) })) : [];
    const lastReq = reqs.find((r) => r.homeId && r.status === 'aceptada') || reqs.find((r) => r.homeId);
    const homeId = (role === 'client' && homes.some((h) => h.id === c.query.home) ? c.query.home : null) || lastReq?.homeId || linkFor(db, cv.clientId, p.id)?.homeId || homes.find((h) => h.covered)?.id || null;
    const zoneId = zoneOf(db, cv.clientId, reqs, homeId);
    const ignore = String(c.query.ignore || '').split(',').filter((id) => visits.some((v) => v.id === id));
    const opts = { ignoreNotice: role === 'pro', excludeVisitIds: ignore, excludeHomeIds: ownHomes(db, cv.clientId, p.id) }, direct = isDirect(db, cv.clientId, p.id);
    const waiting = reqs.filter((r) => OPEN_REQ.includes(r.status));
    const days = [];
    for (let k = 0; k < 7; k++) {
      const date = addDays(from, k);
      days.push({
        date, past: date < today, works: windowsFor(p, date).length > 0, free: freeOn(c, p, date, zoneId, opts),
        visits: visits.filter((v) => v.date === date && !DEAD.includes(v.status)).sort(byTime).map(kid),
        waiting: waiting.flatMap((r) => versionOf(r).slots.filter((s) => s.date === date).map((s) => ({ requestId: r.id, start: s.start, dur: s.dur, mine: r.pendingWith !== role }))),
      });
    }
    const durs = visits.filter((v) => !DEAD.includes(v.status)).map((v) => v.dur);
    const often = [...new Set(durs)].sort((a, b) => durs.filter((d) => d === b).length - durs.filter((d) => d === a).length || b - a)[0];
    const last = reqs.find((r) => r.status === 'aceptada') || reqs[0], usual = usualFrom(db, cv.clientId, p.id, from, today);
    return {
      conversationId: cv.id, role, firstName: p.firstName, clientName: firstName(db, cv.clientId), profileId: p.id, from, today, minDur: p.minDurationMin || 60, usualDur: Math.max(often || usual?.[0].dur || 180, p.minDurationMin || 60), days,
      last: lastWeek(c, p, visits, from, { now: c.now, zoneId, ...opts }), target: target(db, cv.clientId, p.id, from), homes, homeId, zoneId,
      offers: (p.services || []).map((y) => y.taskId), rateCents: rateOf(db, cv.clientId, p), direct, usual: usual && !visits.some((v) => inRange(from)(v) && !DEAD.includes(v.status)) ? usual : null, place: placeOf(db, cv.clientId, p.id), tasks: last?.tasks || ['habitual'], payPlan: payPlanOf(db, cv.clientId, p.id), payPlans: PAY_PLANS, hasCard: role === 'pro' || direct || db.payMethods.some((m) => m.userId === c.user.id), known: visits.length > 0,
      weekVisits: visits.filter((v) => inRange(from)(v) && !DEAD.includes(v.status)).length, skip: !!cv.skips?.[from],
    };
  });

  // ── «Esta semana no»: lo dice cualquiera de las dos partes. Deja de salir como pendiente y no se avisa más. Proponer visitas lo deshace.
  route('POST', '/api/conversations/:id/skip', (c) => {
    const cv = convFor(c), db = c.db, role = cvRole(c, cv), from = String(c.body.from || '');
    if (!DATE.test(from) || mondayOf(from) !== from || from < mondayOf(localParts(c.now).date)) fail(400, 'Elige una semana que no haya pasado');
    const week = inRange(from);
    if (pairVisits(db, cv.clientId, cv.profileId).some((v) => week(v) && !DEAD.includes(v.status))) fail(409, 'Esa semana ya tenéis visitas. Cámbialas o cancélalas en el calendario.');
    if (pairReqs(db, cv.clientId, cv.profileId).some((r) => OPEN_REQ.includes(r.status) && versionOf(r).slots.some(week))) fail(409, 'Hay una propuesta por responder para esa semana');
    if (cv.skips?.[from]) return { ok: true };
    cv.skips = { ...(cv.skips || {}), [from]: { by: role, at: c.now } };
    const who = role === 'pro' ? profileOf(db, cv.profileId).firstName : firstName(db, cv.clientId), when = `del ${fmtDayNum(from).toLowerCase()}`;
    sysMessage(db, c.now, cv.id, `La semana ${when} no hay visita`);
    notify(db, c.now, role === 'pro' ? cv.clientId : cv.proUserId, `${who}: la semana ${when} no hay visita.`, `/mensajes/${cv.id}`, { group: cv.id });
    return { ok: true };
  });

  // ── Compartir disponibilidad: guarda qué días, nunca las horas; las horas se calculan al mirarlas
  route('POST', '/api/conversations/:id/availability', (c) => {
    const cv = convFor(c), db = c.db;
    if (cvRole(c, cv) !== 'pro') fail(403, 'Solo puede compartir sus huecos quien trabaja');
    if (cv.blockedBy.length) fail(403, 'Esta conversación está bloqueada');
    const p = profileOf(db, cv.profileId), today = localParts(c.now).date;
    if (!openTo(db, p, cv.clientId)) fail(409, 'Tu perfil está en pausa. Actívalo para compartir huecos.');
    const zoneId = zoneOf(db, cv.clientId, pairReqs(db, cv.clientId, p.id), null);
    const m = { id: uid('msg'), convId: cv.id, senderId: c.user.id, kind: 'availability', at: c.now };
    if (Array.isArray(c.body.gaps) && c.body.gaps.length) {
      m.gaps = c.body.gaps.slice(0, 10).map((g) => ({ date: String(g.date), start: Number(g.start), end: Number(g.end) }));
      for (const g of m.gaps) {
        if (!DATE.test(g.date) || !(g.end > g.start)) fail(400, 'Ese hueco no es válido');
        if (!cut(freeOn(c, p, g.date, zoneId, { ignoreNotice: true, excludeHomeIds: ownHomes(db, cv.clientId, p.id) }), g, p).length) fail(409, 'Ese hueco ya no está libre');
      }
      m.from = m.gaps.map((g) => g.date).sort()[0]; m.to = m.gaps.map((g) => g.date).sort().at(-1);
      m.text = m.gaps.length === 1 ? `Hueco libre: ${fmtDayNum(m.gaps[0].date).toLowerCase()}, ${fmtTime(m.gaps[0].start)}–${fmtTime(m.gaps[0].end)}` : 'Huecos libres';
    } else {
      const from = DATE.test(String(c.body.from || '')) ? (c.body.from < today ? today : c.body.from) : fail(400, 'Elige qué días quieres compartir');
      const to = DATE.test(String(c.body.to || '')) ? c.body.to : addDays(from, 6);
      if (to < from || (Date.parse(to) - Date.parse(from)) / 86400000 > 31) fail(400, 'Comparte como mucho un mes');
      m.from = from; m.to = to; m.text = 'Mis horas libres';
      let any = false;
      for (let d = from; d <= to && !any; d = addDays(d, 1)) any = freeOn(c, p, d, zoneId, { ignoreNotice: true, excludeHomeIds: ownHomes(db, cv.clientId, p.id) }).length > 0;
      if (!any) fail(409, 'No tienes huecos libres esos días');
    }
    if (c.body.preview) return { preview: availabilityCard(c, cv, m, 'pro') };
    db.messages.push(m);
    notify(db, c.now, cv.clientId, `${p.firstName} te enseña sus horas libres`, `/mensajes/${cv.id}`, { group: cv.id });
    return { message: m };
  });
  // Parte de un hueco libre que cae dentro del ofrecido (si queda sitio para su visita mínima).
  function cut(free, g, p) { return free.map((f) => ({ start: Math.max(f.start, g.start), end: Math.min(f.end, g.end) })).filter((f) => f.end - f.start >= (p.minDurationMin || 60)); }
  function availabilityCard(c, cv, m, role) {
    const p = profileOf(c.db, cv.profileId), today = localParts(c.now).date;
    const zoneId = zoneOf(c.db, cv.clientId, pairReqs(c.db, cv.clientId, p.id), null);
    const days = [], excludeHomeIds = ownHomes(c.db, cv.clientId, p.id);
    if (m.gaps) for (const g of m.gaps) { const f = cut(freeOn(c, p, g.date, zoneId, { ignoreNotice: true, excludeHomeIds }), g, p); if (f.length) days.push({ date: g.date, free: f }); }
    else for (let d = m.from < today ? today : m.from; d <= m.to; d = addDays(d, 1)) { const f = freeOn(c, p, d, zoneId, { excludeHomeIds }); if (f.length) days.push({ date: d, free: f }); }
    return { type: 'availability', from: m.from, to: m.to, days, offer: !!m.gaps, over: m.to < today, canPick: role === 'client' };
  }

  // ── Tarjetas del chat: cada una se pinta con lo que pasa ahora, no con lo que se escribió
  function cards(c, cv, messages) {
    const db = c.db, role = cvRole(c, cv), out = {};
    const cost = (b) => (role === 'client' ? b.total : b.proReceives);
    const avail = messages.filter((m) => m.kind === 'availability').slice(-3).map((m) => m.id);
    for (const m of messages) {
      if (m.kind === 'availability') out[m.id] = avail.includes(m.id) ? availabilityCard(c, cv, m, role) : { type: 'availability', from: m.from, to: m.to, days: [], old: true };
      else if (m.kind === 'change') {
        const ch = db.changes.find((y) => y.id === m.changeId);
        if (!ch) continue;
        const r = reqById(db, ch.requestId);
        const money = ch.beforeCents === ch.afterCents ? null : reqMoney(c, r, ch, role);
        out[m.id] = { type: 'change', id: ch.id, requestId: ch.requestId, status: ch.status, mine: ch.proposedBy === role, canAnswer: ch.status === 'pendiente' && ch.proposedBy !== role, items: ch.items.map(({ visitId, from, also, to }) => ({ visitId, from, ...(also ? { also } : {}), to })), note: ch.note, samePrice: ch.beforeCents === ch.afterCents, money };
      } else if (m.kind === 'extension') {
        const v = db.visits.find((y) => y.id === m.visitId), e = v?.extensions?.find((y) => y.id === m.extId);
        if (!e) continue;
        const by = e.by || 'pro';
        out[m.id] = { type: 'extension', visitId: v.id, minutes: e.minutes, newEnd: e.newEnd, cents: role === 'client' ? e.priceDelta : e.proDelta, newTotal: e.newTotal, status: e.status, by, canAnswer: e.status === 'pendiente' && by !== role };
      } else if (m.kind === 'tasks') {
        const v = db.visits.find((y) => y.id === m.visitId);
        if (!v) continue;
        const newest = [...messages].reverse().find((y) => y.kind === 'tasks' && y.visitId === m.visitId)?.id === m.id;
        out[m.id] = { type: 'tasks', visitId: v.id, date: v.date, start: v.start, dur: v.dur, status: v.status, old: !newest, plan: newest ? { ...planForVisit(db, v), names: PLAN_NAMES } : null };
      } else if (m.kind === 'term') {
        const t = (db.agreements || []).find((y) => y.id === m.termId);
        if (t) out[m.id] = { type: 'term', id: t.id, relationId: t.relationId, topic: t.topic, text: t.text, status: t.status, remove: !!t.remove, mine: t.by === role, canAnswer: t.status === 'propuesto' && t.by !== role };
      } else if (m.kind === 'period') {
        const vs = m.visitIds.map((id) => db.visits.find((v) => v.id === id)).filter(Boolean);
        out[m.id] = { type: 'period', plan: m.plan, periodEnd: m.periodEnd, count: vs.length, minutes: vs.reduce((a, v) => a + v.dur, 0), cents: vs.reduce((a, v) => a + cost(v.breakdown), 0), serviceCents: vs.reduce((a, v) => a + v.breakdown.service, 0), failed: vs.filter((v) => v.billing === 'fallido').length, days: vs.sort(byTime).map((v) => ({ id: v.id, date: v.date, start: v.start, dur: v.dur })) };
      } else if (m.kind === 'paid') {
        const vs = db.visits.filter((v) => v.cash?.batch === m.batch).sort(byTime), st = [...new Set(vs.map((v) => v.cash.status))];
        out[m.id] = { type: 'paid', batch: m.batch, relationId: relId(cv.clientId, cv.profileId), cents: vs.reduce((a, v) => a + v.cash.cents, 0), how: vs[0]?.cash.how || 'efectivo', status: !vs.length ? 'deshecho' : st.length > 1 ? 'mixto' : st[0], mine: role === 'client', canAnswer: role === 'pro' && st.includes('declarado'), days: vs.map((v) => ({ id: v.id, date: v.date })) };
      } else if (m.kind === 'proposal') {
        // Una propuesta de hace días puede haberse quedado sin hueco: se dice y se ofrece otra hora.
        const r = reqById(db, m.requestId);
        if (!r || !OPEN_REQ.includes(r.status)) continue;
        const p = profileOf(db, r.profileId), o = { now: c.now, tasks: r.tasks, ignoreNotice: true, zoneId: r.zoneId, excludeHomeIds: ownHomes(db, r.clientId, r.profileId) };
        const gone = checkSlots(db, p, versionOf(r).slots, o).filter((s) => !s.check.ok).map((s) => { const alt = findAlternative(db, p, s, { ...o, maxShift: 600 }); return { date: s.date, start: s.start, dur: s.dur, reason: s.check.reasons.map(role === 'pro' ? (y) => y.text : publicReason)[0], alt: alt && { date: alt.date, start: alt.start, dur: alt.dur } }; });
        out[m.id] = { type: 'proposal', gone };
      }
    }
    return out;
  }
  // Lo que cambia algo de lo que se ve en el chat. Si es igual, no se vuelve a pedir la conversación.
  function rev(c, cv) {
    const db = c.db, a = [];
    let n = 0, lastAt = 0;
    for (const m of db.messages) if (m.convId === cv.id) { n++; lastAt = Math.max(lastAt, m.at); }
    a.push(n, lastAt);
    for (const r of pairReqs(db, cv.clientId, cv.profileId)) { a.push(r.status, r.currentVersion); for (const ch of db.changes) if (ch.requestId === r.id) a.push(ch.status); }
    for (const v of pairVisits(db, cv.clientId, cv.profileId)) a.push(v.status, v.date, v.start, v.dur, v.billing || '', v.cash?.status || '', (v.extensions || []).map((e) => e.status).join());
    for (const t of termsOf(db, relId(cv.clientId, cv.profileId))) a.push(t.status);
    const l = linkFor(db, cv.clientId, cv.profileId); if (l) a.push(l.rateCents, l.homeId || '');
    let h = 5381;
    for (const ch of a.join('|')) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
    return `${n}.${h.toString(36)}`;
  }
  // Lo que necesita la cabecera y el botón «+»: qué hay ahora entre las dos personas.
  function facts(c, cv) {
    const db = c.db, role = cvRole(c, cv), p = profileOf(db, cv.profileId), today = localParts(c.now).date;
    const visits = pairVisits(db, cv.clientId, cv.profileId).sort(byTime), reqs = pairReqs(db, cv.clientId, cv.profileId);
    const live = visits.find((v) => v.status === 'en_curso' && localToMs(v.date, v.start + v.dur) > c.now) || null;
    const next = visits.find((v) => v.status === 'confirmada' && localToMs(v.date, v.start + v.dur) > c.now) || null;
    const ended = visits.filter((v) => v.status === 'pendiente_cierre').at(-1) || null;
    const done = visits.filter((v) => ['completada', 'pendiente_cierre'].includes(v.status)).at(-1) || null;
    const from = mondayOf(addDays(today, 7));
    const week = visits.filter((v) => inRange(from)(v) && !DEAD.includes(v.status));
    const nextWeek = { from, skip: !!cv.skips?.[from], visits: week.length, minutes: week.reduce((a, v) => a + v.dur, 0), waiting: reqs.filter((r) => OPEN_REQ.includes(r.status)).flatMap((r) => versionOf(r).slots).filter(inRange(from)).length };
    const recent = visits.filter((v) => v.date < from && v.date >= addDays(from, -42) && !DEAD.includes(v.status) && v.status !== 'incidencia');
    const cost = (v) => (role === 'client' ? v.breakdown.total : v.breakdown.proReceives);
    const direct = isDirect(db, cv.clientId, cv.profileId), pair = linkFor(db, cv.clientId, cv.profileId);
    const owed = visits.filter((v) => v.billing === 'pendiente_periodo' || (v.billing === 'directo' && !['declarado', 'confirmado'].includes(v.cash?.status))), failed = visits.filter((v) => v.billing === 'fallido');
    const left = role === 'client' && done && !done.carriedTo && next && next.homeId === done.homeId ? pendingTasks(db, done) : [];
    return {
      relationId: reqs.length || visits.length || everLinked(db, cv.clientId, cv.profileId) ? relId(cv.clientId, cv.profileId) : null, known: !!pair || visits.some((v) => !DEAD.includes(v.status)), published: openTo(db, p, cv.clientId),
      direct, linked: !!pair, wasLinked: !pair && everLinked(db, cv.clientId, cv.profileId), place: placeOf(db, cv.clientId, cv.profileId), waitingPay: waitingPays(db, { visits }).reduce((a, b) => a + b.cents, 0) || null,
      usual: pair && !visits.some((v) => !DEAD.includes(v.status)) && !reqs.some((r) => OPEN_REQ.includes(r.status)) ? usualFrom(db, cv.clientId, cv.profileId, from, today) : null,
      next: kid(next), live: live && { ...kid(live), startedAt: live.startedAt, waiting: (live.extensions || []).some((e) => e.status === 'pendiente') }, ended: kid(ended), open: kid(visits.filter((v) => ['confirmada', 'en_curso'].includes(v.status) && localToMs(v.date, v.start + v.dur) <= c.now).at(-1) || null), last: done && { ...kid(done), left },
      canRepeat: recent.length > 0 && !week.length, nextWeek, target: target(db, cv.clientId, cv.profileId, from), arrangement: arrangement(db, relId(cv.clientId, cv.profileId)),
      owed: owed.length ? { count: owed.length, cents: owed.reduce((a, v) => a + cost(v), 0), on: owed.map((v) => v.periodEnd).sort()[0] } : null, failed: failed.length,
      upcoming: visits.filter((v) => v.status === 'confirmada' && localToMs(v.date, v.start) > c.now).slice(0, 12).map((v) => ({ ...kid(v), requestId: v.requestId, changing: db.changes.some((ch) => ch.status === 'pendiente' && ch.visitIds.includes(v.id)) })),
    };
  }

  // ── «Organizar mi semana»: qué casas están y cuáles faltan
  route('GET', '/api/pro/organize', (c) => organize(c, needPro(c)));
  function organize(c, p) {
    const db = c.db, today = localParts(c.now).date;
    const from = mondayOf(DATE.test(String(c.query.from || '')) ? c.query.from : addDays(today, 7));
    const week = inRange(from), out = [];
    const clients = new Set([...db.visits.filter((v) => v.profileId === p.id && !v.historical).map((v) => v.clientId), ...db.requests.filter((r) => r.profileId === p.id && OPEN_REQ.includes(r.status)).map((r) => r.clientId), ...(db.links || []).filter((l) => l.profileId === p.id && !l.endedAt).map((l) => l.clientId)]);
    for (const clientId of clients) {
      const visits = pairVisits(db, clientId, p.id).sort(byTime), reqs = pairReqs(db, clientId, p.id);
      const cv = db.conversations.find((y) => y.clientId === clientId && y.profileId === p.id), pair = linkFor(db, clientId, p.id);
      if (!pair && everLinked(db, clientId, p.id) && !visits.some((v) => week(v) && !DEAD.includes(v.status))) continue;
      if (cv?.blockedBy.length || db.users.find((u) => u.id === clientId)?.deletedAt) continue;
      const mine = visits.filter((v) => week(v) && !DEAD.includes(v.status));
      const waiting = reqs.filter((r) => OPEN_REQ.includes(r.status)).flatMap((r) => versionOf(r).slots.filter(week).map((s) => ({ requestId: r.id, date: s.date, start: s.start, dur: s.dur, mine: r.pendingWith === 'pro' })));
      const a = arrangement(db, relId(clientId, p.id));
      const usual = visits.filter((v) => !DEAD.includes(v.status) && v.date < from);
      // Casas con las que sigue trabajando: han tenido visita hace poco, tienen alguna por delante o lo acordaron.
      if (!mine.length && !waiting.length && !(pair && a.mode !== 'marcha' && !visits.length) && !visits.some((v) => v.date > today && !DEAD.includes(v.status)) && !(usual.length && usual[usual.length - 1].date >= addDays(from, -35)) && !(a.mode && a.mode !== 'marcha' && usual.length)) continue;
      const paused = visits.some((v) => week(v) && v.status === 'pausada');
      const t = target(db, clientId, p.id, from);
      const minutes = mine.reduce((s, v) => s + v.dur, 0);
      const state = waiting.length ? (waiting.some((w) => w.mine) ? 'responder' : 'esperando') : mine.length ? (t?.unit === 'semana' && minutes < t.minutes ? 'faltan' : 'confirmada') : paused ? 'pausa' : cv?.skips?.[from] ? 'no' : 'pendiente';
      const lw = usual.length ? usual.filter((v) => v.date >= mondayOf(usual[usual.length - 1].date)) : [];
      out.push({ kind: 'chachat', clientId, name: firstName(db, clientId), place: placeOf(db, clientId, p.id), zone: zoneById(reqs.find((r) => r.zoneId)?.zoneId)?.name || null, relationId: relId(clientId, p.id), conversationId: cv?.id || null, state, visits: mine.map(kid), waiting, minutes, target: t, usual: lw.length ? { count: lw.length, minutes: lw.reduce((s, v) => s + v.dur, 0) } : null });
    }
    const outside = [];
    for (const h of db.proHomes || []) {
      if (h.profileId !== p.id || h.kind === 'personal') continue;
      const occ = [];
      for (let k = 0; k < 7; k++) { const o = occursOn(h, addDays(from, k)); if (o) occ.push({ date: addDays(from, k), start: o.start, dur: o.dur }); }
      if (occ.length) outside.push({ kind: 'externa', id: h.id, name: h.name, state: 'confirmada', visits: occ, minutes: occ.reduce((s, v) => s + v.dur, 0) });
    }
    const order = { responder: 0, pendiente: 1, faltan: 2, esperando: 3, confirmada: 4, pausa: 5, no: 6 };
    out.sort((a, b) => order[a.state] - order[b.state] || (a.visits[0]?.date || '9').localeCompare(b.visits[0]?.date || '9') || a.name.localeCompare(b.name));
    const gaps = [];
    for (let k = 0; k < 7; k++) { const date = addDays(from, k); for (const f of freeOn(c, p, date, null, { ignoreNotice: true })) gaps.push({ date, start: f.start, end: f.end }); }
    const all = [...out, ...outside];
    return {
      from, today, firstName: p.firstName, homes: out, outside, gaps,
      totals: { confirmed: all.reduce((s, h) => s + h.visits.length, 0), confirmedMin: all.reduce((s, h) => s + h.minutes, 0), waiting: out.reduce((s, h) => s + h.waiting.length, 0), waitingMin: out.reduce((s, h) => s + h.waiting.reduce((x2, w) => x2 + w.dur, 0), 0), toOrganize: out.filter((h) => ['pendiente', 'faltan'].includes(h.state)).length },
    };
  }
  // A quién ofrecer un hueco: familias con las que ya trabaja y a las que le da tiempo a llegar.
  route('GET', '/api/pro/gap', (c) => {
    const p = needPro(c), db = c.db, date = String(c.query.date || ''), start = Number(c.query.start), end = Number(c.query.end);
    if (!DATE.test(date) || !(end > start)) fail(400, 'Ese hueco no es válido');
    const from = mondayOf(date), seen = new Set(), families = [];
    const linked = (db.links || []).filter((l) => l.profileId === p.id && !l.endedAt).map((l) => ({ clientId: l.clientId, homeId: l.homeId, date: from }));
    for (const v of [...db.visits.filter((y) => y.profileId === p.id && !y.historical && !DEAD.includes(y.status)), ...linked].sort((a, b) => b.date.localeCompare(a.date))) {
      if (seen.has(v.clientId) || v.date < addDays(from, -60) || !openTo(db, p, v.clientId)) continue;
      seen.add(v.clientId);
      const zoneId = zoneOf(db, v.clientId, pairReqs(db, v.clientId, p.id), v.homeId);
      const fit = cut(freeOn(c, p, date, zoneId, { ignoreNotice: true, excludeHomeIds: ownHomes(db, v.clientId, p.id) }), { start, end }, p);
      if (!fit.length || db.conversations.find((y) => y.clientId === v.clientId && y.profileId === p.id)?.blockedBy.length) continue;
      const n = pairVisits(db, v.clientId, p.id).filter((y) => inRange(from)(y) && !DEAD.includes(y.status)).length;
      families.push({ clientId: v.clientId, name: firstName(db, v.clientId), place: placeOf(db, v.clientId, p.id), relationId: relId(v.clientId, p.id), fit, thisWeek: n });
    }
    families.sort((a, b) => a.thisWeek - b.thisWeek || a.name.localeCompare(b.name));
    return { date, start, end, families };
  });
  // Cambiar el horario solo unos días (o devolverles el de siempre). Las visitas confirmadas no se tocan.
  route('POST', '/api/pro/day-hours', (c) => {
    const p = needPro(c), today = localParts(c.now).date;
    const dates = [...new Set((c.body.dates || []).map(String))].filter((d) => DATE.test(d) && d >= today).slice(0, 7);
    if (!dates.length) fail(400, 'Elige un día');
    if ((p.exceptions || []).some((e) => e.absenceId && dates.includes(e.date))) fail(409, 'Ese día está en tus vacaciones. Cámbialo ahí.');
    const usual = c.body.usual === true;
    const windows = usual ? null : (Array.isArray(c.body.windows) ? c.body.windows : []).slice(0, 4).map(([a, b]) => [Number(a), Number(b)]).sort((x2, y2) => x2[0] - y2[0]);
    if (windows?.some(([a, b], i) => !(a >= 0 && b <= 24 * 60 && b - a >= 30 && a % 15 === 0 && b % 15 === 0) || (i && a < windows[i - 1][1]))) fail(400, 'Ese horario no es válido');
    p.exceptions = [...(p.exceptions || []).filter((e) => !dates.includes(e.date)), ...(usual ? [] : dates.map((date) => ({ date, windows, note: '' })))].sort((x2, y2) => x2.date.localeCompare(y2.date));
    const out = c.db.visits.filter((v) => v.profileId === p.id && dates.includes(v.date) && ACTIVE_VISIT.has(v.status) && !windowsFor(p, v.date).some(([a, b]) => a <= v.start && v.start + v.dur <= b));
    return { days: dates.map((date) => ({ date, windows: windowsFor(p, date) })), outside: out.map((v) => ({ ...kid(v), name: firstName(c.db, v.clientId) })) };
  });
  // La conversación de una casa (se abre si aún no la hay).
  route('POST', '/api/relations/:id/chat', (c) => {
    const rel = relationFor(c, c.params.id);
    return { conversationId: ensureConversation(c.db, c.now, rel.clientId, rel.p).id };
  });

  // ── Pagos de la relación por periodos: «Esta semana con Carmen»
  route('GET', '/api/relations/:id/payments', (c) => {
    const rel = relationFor(c, c.params.id), db = c.db, id = relId(rel.clientId, rel.p.id), today = localParts(c.now).date;
    const m0 = today.slice(0, 7), shift = (k) => { const [y, m] = m0.split('-').map(Number); return new Date(Date.UTC(y, m - 1 + k, 1)).toISOString().slice(0, 7); };
    const rows = [-3, -2, -1, 0, 1].flatMap((k) => monthSummary(c, c.user, rel.role, shift(k), { relationId: id }).rows);
    const groups = new Map();
    for (const row of rows) {
      const v = db.visits.find((y) => y.id === row.id), r = reqById(db, v.requestId), plan = r?.payPlan || 'visita';
      if (row.kind === 'pausada' || (row.kind === 'cancelada' && !row.cents)) continue;
      const chargeOn = plan === 'visita' ? null : periodOf(r, v.date);
      const how = v.cash?.how || 'efectivo';
      const key = plan === 'visita' ? `w${mondayOf(v.date)}` : `${plan}${chargeOn}`;
      const g = groups.get(key) || groups.set(key, { key, plan, chargeOn, from: v.date, to: v.date, visits: [] }).get(key);
      const state = v.cash?.status === 'confirmado' ? 'efectivo' : v.cash?.status === 'declarado' ? 'efectivo_por_confirmar' : v.billing === 'fallido' ? 'fallido' : row.kind === 'programada' ? 'prevista' : row.kind === 'pendiente' ? (v.status === 'pendiente_cierre' ? 'por_confirmar' : 'pendiente') : row.kind;
      g.visits.push({ id: v.id, date: v.date, start: v.start, dur: v.dur, cents: row.cents, state, ...(v.cash ? { how } : {}), ...(v.direct ? { direct: true } : {}), serviceCents: state === 'cancelada' ? 0 : state.startsWith('efectivo') ? row.cents : v.breakdown.service });
      if (v.date < g.from) g.from = v.date; if (v.date > g.to) g.to = v.date;
    }
    const PAID = ['pagada', 'efectivo', 'devuelta', 'cancelada'];
    const list = [...groups.values()].map((g) => {
      g.visits.sort(byTime);
      const real = g.visits.filter((v) => v.state !== 'cancelada'), sum = (l, k) => l.reduce((a, v) => a + v[k], 0);
      const cents = sum(g.visits, 'cents'), serviceCents = sum(real, 'serviceCents');
      return { ...g, count: real.length, minutes: sum(real, 'dur'), cents, serviceCents, feeCents: rel.role === 'client' ? Math.max(0, sum(real, 'cents') - serviceCents) : 0, cashCents: sum(g.visits.filter((v) => v.state === 'efectivo'), 'cents'), hows: [...new Set(g.visits.filter((v) => v.state === 'efectivo').map((v) => v.how))], paidCents: sum(g.visits.filter((v) => PAID.includes(v.state)), 'cents'), failed: g.visits.filter((v) => v.state === 'fallido').length, state: g.visits.some((v) => v.state === 'fallido') ? 'fallido' : g.visits.every((v) => PAID.includes(v.state)) ? 'pagado' : g.visits.every((v) => v.state === 'prevista') ? 'previsto' : 'pendiente', current: g.visits.some((v) => mondayOf(v.date) === mondayOf(today)) };
    }).sort((a, b) => b.from.localeCompare(a.from));
    return { id, role: rel.role, direct: isDirect(db, rel.clientId, rel.p.id), place: placeOf(db, rel.clientId, rel.p.id), firstName: rel.p.firstName, clientName: firstName(db, rel.clientId), payPlan: payPlanOf(db, rel.clientId, rel.p.id), payPlans: PAY_PLANS, periods: list, today };
  });
  // Mes de la relación: sus visitas en un calendario.
  route('GET', '/api/relations/:id/month', (c) => {
    const rel = relationFor(c, c.params.id), today = localParts(c.now).date;
    const month = /^\d{4}-(0[1-9]|1[0-2])$/.test(String(c.query.month || '')) ? c.query.month : today.slice(0, 7);
    const cv = ensureConversation(c.db, c.now, rel.clientId, rel.p);
    const several = new Set(rel.visits.map((v) => v.homeId)).size > 1;
    return {
      id: relId(rel.clientId, rel.p.id), role: rel.role, conversationId: cv.id, month, today, firstName: rel.p.firstName, clientName: firstName(c.db, rel.clientId), place: placeOf(c.db, rel.clientId, rel.p.id),
      visits: rel.visits.filter((v) => v.date.startsWith(month) && !['cancelada', 'no_presentado'].includes(v.status)).sort(byTime).map((v) => ({ ...kid(v), requestId: v.requestId, home: several ? homeLabel(c.db, v.homeId, rel.role) : null, changing: c.db.changes.some((ch) => ch.status === 'pendiente' && ch.visitIds.includes(v.id)) })),
      waiting: rel.reqs.filter((r) => OPEN_REQ.includes(r.status)).flatMap((r) => versionOf(r).slots.filter((s) => s.date.startsWith(month)).map((s) => ({ requestId: r.id, ...slotOf(s), mine: r.pendingWith !== rel.role }))),
      away: absencesOf(c.db, rel.p.id, `${month}-01`).map((a) => ({ from: a.from, until: a.until })),
    };
  });

  // ── Avisos para organizarse: uno por semana, solo si hace falta y sin escribir a nadie en nombre de otra persona
  function reminders(db, now, say) {
    const { date: today, min } = localParts(now), wd = weekday(today);
    if (min < 18 * 60) return;
    const from = mondayOf(addDays(today, 7)), week = inRange(from);
    const pending = new Map();
    for (const cv of db.conversations) {
      if (cv.blockedBy.length) continue;
      const a = arrangement(db, relId(cv.clientId, cv.profileId));
      const visits = pairVisits(db, cv.clientId, cv.profileId), reqs = pairReqs(db, cv.clientId, cv.profileId);
      const weekly = visits.some((v) => v.date >= addDays(today, -13) && v.date <= addDays(today, 6) && !DEAD.includes(v.status) && reqById(db, v.requestId)?.spec?.type === 'list');
      if (cv.skips?.[from] || a.mode === 'marcha' || !(['flexible', 'horas_semana', 'horas_mes'].includes(a.mode) || weekly)) continue;
      if (visits.some((v) => week(v)) || reqs.some((r) => OPEN_REQ.includes(r.status) && versionOf(r).slots.some(week))) continue;
      const p = profileOf(db, cv.profileId);
      if (!openTo(db, p, cv.clientId) || absencesOf(db, p.id, from).some((y) => y.from <= from && y.until >= addDays(from, 6))) continue;
      if (wd === 4) say(cv.clientId, `¿Organizamos la próxima semana con ${p.firstName}?`, `/mensajes/${cv.id}?semana=${from}`, `org:${cv.id}:${from}`, { group: cv.id });
      if (wd === 7) (pending.get(cv.proUserId) || pending.set(cv.proUserId, []).get(cv.proUserId)).push(cv);
    }
    for (const [userId, list] of pending) say(userId, list.length === 1 ? `Te falta organizar la semana con ${firstName(db, list[0].clientId)}.` : `Todavía tienes ${list.length} casas pendientes de organizar.`, `/profesional/organizar?semana=${from}`, `orgp:${from}`);
  }
  const toOrganize = (c, p) => organize(c, p).homes.filter((h) => ['pendiente', 'faltan'].includes(h.state)).length;
  return { cards, facts, rev, payPlanOf, arrangement, cleanArrangement, reminders, freeOn, toOrganize };
}
