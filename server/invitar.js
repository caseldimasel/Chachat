// Compartir la aplicación entre dos teléfonos: entrar con clave, invitar con un enlace y quedar conectados.
// El enlace lo manda la propia persona por donde quiera; desde aquí no se envía nada a nadie.
import { localParts, addDays, fmtDayNum } from '../public/shared/time.js';
import { TASKS } from '../public/shared/catalog.js';
import { linkFor, openTo, placeOf } from './links.js';
import { sameHash } from './auth.js';
import { CLAVE, newToken, tokenHash, badClave, setClave, checkClave, lockedFor, noteFail, clearFails } from './clave.js';

const OPEN_REQ = ['enviada', 'contrapropuesta', 'pendiente_pago'];

export function registerInvitar(x) {
  const { route, fail, uid, needUser, needPro, meView, profileOf, userOf, firstName, notify, sysMessage, ensureConversation, relationFor, relId, defaultProfile, addHome, normalizeContact, userByContact, createSession, homeOf, setStatus, ACTIVE_VISIT, HOME_KINDS, CONFIG } = x;

  // ───────── Entrar con clave ─────────
  const slow = (c, what, max) => { if (!c.limit(`${what}:${c.ip}`, max, 15 * 60000)) fail(429, 'Demasiados intentos. Espera unos minutos.'); };
  const needClave = (c) => { if (!c.caps.clave) fail(404, 'No disponible'); };
  const contactOf = (c) => normalizeContact(c.body.contact) || fail(400, 'Escribe un móvil o un correo válido', { field: 'contact' });
  route('POST', '/api/auth/entrar', async (c) => {
    needClave(c); slow(c, 'entrar', 30);
    const n = contactOf(c), wait = lockedFor(c.db, n.value, c.now);
    if (wait) fail(429, `Demasiados intentos. Prueba dentro de ${wait} min.`);
    const u = userByContact(c.db, n.value);
    const ok = await checkClave(c.db, u?.id, c.body.clave, c.hashKey);
    if (!ok || u.blockedAt) { noteFail(c.db, n.value, c.now); fail(401, 'El contacto o la clave no coinciden'); }
    clearFails(c.db, n.value);
    return { token: createSession(c.db, u.id, c.now, c.ua), user: meView(c.db, u, c.now) };
  });
  // La primera cuenta la crea quien activa el servidor. Las demás, con una invitación.
  const mayJoin = (c) => !c.caps.group || !c.db.users.some((u) => !u.deletedAt) || !!liveInvite(c, c.body.invite);
  route('POST', '/api/auth/crear', async (c) => {
    needClave(c); slow(c, 'crear', 20);
    const name = String(c.body.name || '').trim().replace(/\s+/g, ' ').slice(0, 60);
    if (name.length < 2) fail(400, 'Escribe tu nombre', { field: 'name' });
    const n = contactOf(c), bad = badClave(c.body.clave, n.value);
    if (bad) fail(400, bad, { field: 'clave' });
    if (!mayJoin(c)) fail(403, 'Para crear una cuenta necesitas una invitación', { code: 'invite' });
    const id = uid('u'), draft = {};
    await setClave(draft, id, c.body.clave, c.hashKey, c.now);
    // Desde aquí todo va seguido: dos altas a la vez no pueden colarse.
    if (!mayJoin(c)) fail(403, 'Para crear una cuenta necesitas una invitación', { code: 'invite' });
    if (userByContact(c.db, n.value)) fail(409, 'Ya hay una cuenta con ese contacto. Entra con tu clave.', { code: 'exists' });
    const first = !c.db.users.some((u) => !u.deletedAt);
    const u = { id, name, contact: n.value, contactKind: n.kind, contactVerifiedAt: null, roles: ['client'], activeMode: 'client', createdAt: c.now, marketing: false, ...(first ? { owner: true } : {}), consents: [{ kind: 'terminos', version: CONFIG.legal.version, at: c.now }] };
    c.db.users.push(u);
    (c.db.secrets ||= {})[id] = draft.secrets[id];
    return { token: createSession(c.db, id, c.now, c.ua), user: meView(c.db, u, c.now), isNew: true };
  });
  const closeSessions = (c, userId, keep) => { for (const [k, s] of Object.entries(c.db.sessions)) if (s.userId === userId && k !== keep) delete c.db.sessions[k]; };
  route('POST', '/api/me/clave', async (c) => {
    needClave(c);
    const u = needUser(c); slow(c, 'clave', 20);
    if (lockedFor(c.db, u.contact, c.now)) fail(429, 'Demasiados intentos. Prueba dentro de un rato.');
    if (!await checkClave(c.db, u.id, c.body.actual, c.hashKey)) { noteFail(c.db, u.contact, c.now); fail(400, 'La clave de ahora no es esa', { field: 'actual' }); }
    const bad = badClave(c.body.nueva, u.contact);
    if (bad) fail(400, bad, { field: 'nueva' });
    await setClave(c.db, u.id, c.body.nueva, c.hashKey, c.now);
    clearFails(c.db, u.contact);
    closeSessions(c, u.id, c.session.key);
    return { ok: true };
  });

  // ───────── Quién tiene cuenta (solo quien activó el servidor) ─────────
  const needOwner = (c) => { const u = needUser(c); return u.owner ? u : fail(403, 'Solo quien puso en marcha Chachat puede verlo'); };
  route('GET', '/api/grupo', (c) => {
    const me = needOwner(c);
    return { people: c.db.users.filter((u) => !u.deletedAt).map((u) => ({ id: u.id, name: u.name, me: u.id === me.id, pro: u.roles.includes('pro'), blocked: !!u.blockedAt, since: u.createdAt })) };
  });
  route('POST', '/api/grupo/:id/clave', (c) => {
    needOwner(c); needClave(c);
    const u = userOf(c.db, c.params.id);
    if (!u || u.deletedAt) fail(404, 'No encontramos a esa persona');
    const t = newToken();
    c.db.resets = [...(c.db.resets || []).filter((r) => r.userId !== u.id), { hash: t.hash, userId: u.id, by: c.user.id, at: c.now, expiresAt: c.now + CLAVE.resetHours * 3600000 }];
    return { path: `/clave/${t.token}`, name: u.name, hours: CLAVE.resetHours };
  });
  route('POST', '/api/grupo/:id/acceso', (c) => {
    const me = needOwner(c), u = userOf(c.db, c.params.id);
    if (!u || u.deletedAt || u.id === me.id) fail(404, 'No encontramos a esa persona');
    if (c.body.on) u.blockedAt = null; else { u.blockedAt = c.now; closeSessions(c, u.id); }
    return { ok: true, blocked: !!u.blockedAt };
  });
  const resetFor = (c) => {
    const h = tokenHash(c.params.token);
    // Llave de rescate del servidor: solo para la primera cuenta y una sola vez.
    if (c.rescue && c.rescue.length >= 16 && sameHash(h, tokenHash(c.rescue)) && !(c.db.usedRescue || []).includes(h)) return { rescue: h, userId: c.db.users.find((u) => u.owner && !u.deletedAt)?.id };
    return (c.db.resets || []).find((r) => r.hash === h && !r.usedAt && c.now < r.expiresAt) || null;
  };
  route('GET', '/api/clave/:token', (c) => { slow(c, 'enlace', 60); const r = resetFor(c); return { ok: !!r?.userId, name: r?.userId ? firstName(c.db, r.userId) : null }; });
  route('POST', '/api/clave/:token', async (c) => {
    needClave(c); slow(c, 'enlace', 60);
    const u = userOf(c.db, resetFor(c)?.userId) || fail(410, 'Este enlace ya no vale. Pide otro.');
    const bad = badClave(c.body.clave, u.contact);
    if (bad) fail(400, bad, { field: 'clave' });
    const draft = {};
    await setClave(draft, u.id, c.body.clave, c.hashKey, c.now);
    const r = resetFor(c) || fail(410, 'Este enlace ya no vale. Pide otro.');
    c.db.secrets[u.id] = draft.secrets[u.id];
    if (r.rescue) (c.db.usedRescue ||= []).push(r.rescue); else r.usedAt = c.now;
    clearFails(c.db, u.contact); closeSessions(c, u.id);
    return { token: createSession(c.db, u.id, c.now, c.ua), user: meView(c.db, u, c.now) };
  });

  // ───────── Invitar ─────────
  const liveInvite = (c, token) => { const h = token && tokenHash(token); return h ? (c.db.invites || []).find((i) => i.hash === h && !i.usedAt && !i.revokedAt && c.now < i.expiresAt) || null : null; };
  const state = (i, now) => (i.usedAt ? 'aceptada' : i.revokedAt ? 'anulada' : now >= i.expiresAt ? 'caducada' : 'pendiente');
  const inviteView = (c, i) => ({ id: i.id, side: i.side, name: i.name, place: i.place, rateCents: i.rateCents, homeId: i.homeId, proHomeId: i.proHomeId, state: state(i, c.now), expiresAt: i.expiresAt, createdAt: i.createdAt });
  const rateOf = (v) => { const n = Math.round(Number(v)); return v != null && v !== '' && n >= 500 && n <= 10000 ? n : fail(400, 'Escribe el precio por hora (entre 5 y 100 €)', { field: 'rate' }); };
  const fresh = (i, now) => { const t = newToken(); i.hash = t.hash; i.expiresAt = now + CLAVE.inviteDays * 86400000; return t.token; };
  const share = (c, i, token) => ({ invite: inviteView(c, i), path: `/unirse/${token}`, text: `Hola${i.name ? ` ${i.name.split(' ')[0]}` : ''}, soy ${firstName(c.db, i.userId)}. Vamos a organizarnos con Chachat: los días, las horas, qué hay que hacer y los pagos. Entra aquí:` });
  route('GET', '/api/invites', (c) => {
    const u = needUser(c);
    return { hours: hasHours(c.db.profiles.find((p) => p.userId === u.id)), rateCents: c.db.profiles.find((p) => p.userId === u.id && p.services?.length)?.rateCents || null, invites: (c.db.invites || []).filter((i) => i.userId === u.id && ['pendiente', 'caducada'].includes(state(i, c.now))).map((i) => inviteView(c, i)).sort((a, b) => b.createdAt - a.createdAt) };
  });
  route('POST', '/api/invites', (c) => {
    const u = needUser(c), b = c.body, side = b.proHomeId || b.side === 'pro' ? 'pro' : 'client';
    if ((c.db.invites || []).filter((i) => i.userId === u.id && state(i, c.now) === 'pendiente').length >= 20) fail(409, 'Tienes muchas invitaciones sin usar. Anula alguna antes.');
    const name = String(b.name || '').trim().replace(/\s+/g, ' ').slice(0, 40), rateCents = rateOf(b.rateCents);
    const i = { id: uid('inv'), userId: u.id, side, name, rateCents, homeId: null, proHomeId: null, place: null, createdAt: c.now };
    if (side === 'client') {
      const h = c.db.homes.find((y) => y.id === b.homeId && y.userId === u.id) || fail(400, 'Elige dónde va a limpiar', { field: 'homeId' });
      i.homeId = h.id; i.place = { name: h.alias || HOME_KINDS[h.kind || 'casa'], kind: h.kind || 'casa', kindText: HOME_KINDS[h.kind || 'casa'] };
    } else {
      const p = proOf(c, u, rateCents, b.weekly);
      if (b.proHomeId) { const { h } = homeOf({ ...c, params: { id: b.proHomeId } }); i.proHomeId = h.id; i.place = { name: h.name, kind: 'casa', kindText: 'Casa' }; }
    }
    const token = fresh(i, c.now);
    (c.db.invites ||= []).push(i);
    return share(c, i, token);
  });
  const myInvite = (c) => { const u = needUser(c); return (c.db.invites || []).find((i) => i.id === c.params.id && i.userId === u.id && !i.usedAt && !i.revokedAt) || fail(404, 'Esa invitación ya no está pendiente'); };
  // Volver a compartir hace un enlace nuevo: el de antes deja de valer.
  route('POST', '/api/invites/:id/link', (c) => { const i = myInvite(c); return share(c, i, fresh(i, c.now)); });
  route('DELETE', '/api/invites/:id', (c) => { myInvite(c).revokedAt = c.now; return { ok: true }; });

  // Lo que ve quien abre el enlace: nombre de pila, sitio y precio. Nunca la dirección.
  const hasHours = (p) => Object.values(p?.weekly || {}).some((w) => w.length);
  route('GET', '/api/invitation/:token', (c) => {
    slow(c, 'enlace', 60);
    const i = liveInvite(c, c.params.token);
    if (!i) fail(410, 'Este enlace ya no vale. Pide otro a quien te lo mandó.');
    const u = c.user, mine = u?.id === i.userId, p = u && c.db.profiles.find((y) => y.userId === u.id);
    return {
      place: i.side === 'client' ? i.place : null, // el nombre con el que ella apunta esa casa en su agenda es solo suyo
      from: firstName(c.db, i.userId), side: i.side, name: i.name, rateCents: i.rateCents, expiresAt: i.expiresAt, mine, user: u ? { name: u.name.split(' ')[0] } : null,
      needs: u && !mine ? { hours: i.side === 'client' && !hasHours(p), homes: i.side === 'pro' ? c.db.homes.filter((h) => h.userId === u.id).map((h) => ({ id: h.id, name: h.alias, address: h.address })) : null } : null,
    };
  });
  function makePrivate(c, p) {
    if (['published', 'paused', 'suspended', 'privado'].includes(p.status)) return;
    p.status = 'privado'; p.private = true;
  }
  const cleanWeekly = (b) => {
    const days = [...new Set((b?.days || []).map(Number))].filter((d) => d >= 1 && d <= 7), start = Number(b?.start), end = Number(b?.end);
    if (!days.length) fail(400, 'Elige al menos un día', { step: 'horario' });
    if (!(Number.isInteger(start) && Number.isInteger(end) && start % 30 === 0 && end % 30 === 0 && start >= 0 && end <= 1440 && end - start >= 60)) fail(400, 'Revisa las horas', { step: 'horario' });
    return Object.fromEntries(days.map((d) => [d, [[start, end]]]));
  };
  // La ficha de quien limpia, privada: nombre, horas y precio. Solo la ve la gente conectada con ella.
  function proOf(c, u, rateCents, w) {
    let p = c.db.profiles.find((y) => y.userId === u.id);
    const weekly = p && hasHours(p) ? null : cleanWeekly(w);
    if (!p) { p = defaultProfile(u, c.now); c.db.profiles.push(p); u.proProfileId = p.id; }
    if (p.status === 'draft' || !p.services?.length) Object.assign(p, { rateCents, minDurationMin: 60, minNoticeHours: 0, bufferMin: 15, services: TASKS.map((t) => ({ taskId: t.id, rateCents, minDurationMin: 0, supplementCents: 0, materials: 'cliente', limits: '' })) });
    if (weekly) p.weekly = weekly;
    makePrivate(c, p);
    if (!u.roles.includes('pro')) u.roles.push('pro');
    return p;
  }
  route('POST', '/api/invitation/:token/join', (c) => {
    const u = needUser(c); slow(c, 'enlace', 60);
    const i = liveInvite(c, c.params.token) || fail(410, 'Este enlace ya no vale. Pide otro a quien te lo mandó.');
    if (i.userId === u.id) fail(409, 'Este enlace es para la otra persona', { code: 'mine' });
    const host = userOf(c.db, i.userId);
    if (!host || host.deletedAt || host.blockedAt) fail(410, 'Este enlace ya no vale');
    let clientId, p, homeId = i.homeId;
    if (i.side === 'client') {
      if (!c.db.homes.some((h) => h.id === homeId && h.userId === i.userId)) fail(410, 'Ese sitio ya no está. Pide otro enlace.');
      p = proOf(c, u, i.rateCents, c.body.weekly);
      u.activeMode = 'pro';
      clientId = i.userId;
    } else {
      p = c.db.profiles.find((y) => y.userId === i.userId) || fail(410, 'Este enlace ya no vale');
      homeId = c.body.homeId ? (c.db.homes.find((h) => h.id === c.body.homeId && h.userId === u.id) || fail(404, 'No encontramos ese sitio')).id : addHome(c, u, c.body.home || {}).id;
      u.activeMode = 'client';
      clientId = u.id;
    }
    c.db.links ||= [];
    let l = linkFor(c.db, clientId, p.id);
    if (l) { l.rateCents = i.rateCents; l.homeId = homeId || l.homeId; } else {
      l = { id: uid('lnk'), clientId, profileId: p.id, homeId, rateCents: i.rateCents, inviteId: i.id, at: c.now, ...(i.proHomeId ? { proHomeId: i.proHomeId } : {}) };
      c.db.links.push(l);
    }
    if (i.proHomeId) l.proHomeId = i.proHomeId;
    i.usedAt = c.now; i.usedBy = u.id;
    const cv = ensureConversation(c.db, c.now, clientId, p);
    cv.blockedBy = [];
    sysMessage(c.db, c.now, cv.id, 'Ya podéis organizaros aquí');
    notify(c.db, c.now, i.userId, `${firstName(c.db, u.id)} ya está dentro. ¿Organizáis la primera visita?`, `/mensajes/${cv.id}`, { kind: 'action', group: cv.id });
    return { conversationId: cv.id, relationId: relId(clientId, p.id), user: meView(c.db, u, c.now) };
  });

  // Dejar de organizarse: antes hay que cerrar lo que queda. El historial sigue para las dos.
  route('POST', '/api/relations/:id/end', (c) => {
    const rel = relationFor(c, c.params.id), l = linkFor(c.db, rel.clientId, rel.p.id) || fail(409, 'Ya lo habíais dejado');
    const left = rel.visits.filter((v) => ACTIVE_VISIT.has(v.status)).length;
    if (left) fail(409, left === 1 ? 'Queda una visita. Cancélala o ciérrala antes.' : `Quedan ${left} visitas. Cancélalas o ciérralas antes.`);
    for (const r of rel.reqs) if (OPEN_REQ.includes(r.status)) { setStatus(r, 'retirada', rel.role, c.now); r.pendingWith = null; }
    l.endedAt = c.now; l.endedBy = rel.role;
    const who = rel.role === 'client' ? firstName(c.db, rel.clientId) : rel.p.firstName;
    sysMessage(c.db, c.now, c.db.conversations.find((y) => y.clientId === rel.clientId && y.profileId === rel.p.id)?.id, `${who} ha dejado de organizarse aquí. Los mensajes y los pagos siguen guardados.`);
    notify(c.db, c.now, rel.role === 'client' ? rel.p.userId : rel.clientId, `${who} ya no organiza visitas contigo en Chachat`, `/relacion/${relId(rel.clientId, rel.p.id)}`);
    return { ok: true };
  });

  // Las visitas de siempre de la casa que ella ya llevaba, listas para proponer. No se propone nada solo.
  function usualOf(db, l, occurrences, now, weeks = 4) {
    const h = l?.proHomeId && (db.proHomes || []).find((y) => y.id === l.proHomeId && y.status !== 'archivada');
    if (!h) return null;
    const from = addDays(localParts(now).date, 1);
    const slots = occurrences(h, from, addDays(from, weeks * 7 - 1)).map(({ date, start, dur }) => ({ date, start, dur }));
    return slots.length ? slots : null;
  }
  return { mayJoin, makePrivate, usualOf, placeOf, openTo, dayText: fmtDayNum };
}
