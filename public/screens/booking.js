// Acceso, mensajes, reserva, visitas, pagos, ayuda, cuenta y avisos.
import { route, act, actions, api, navigate, rerender, render, S, store, esc, icon, logo, avatar, portrait, stars, money, toast, panel, announce, nowMs, goBack, setToken, loadMe, busy, ApiError, errorBlock, statusText, fileUrl, defaultHome, uidLocal, confirmDlg, askText, loc, shrinkImage } from '../core.js';
import { CONFIG } from '../shared/config.js';
import { zoneById, ZONES, TASKS, taskById, tasksPhrase, tasksText, PRIORITIES } from '../shared/catalog.js';
import { mensajeInicial, sugerencias } from '../shared/mensajes.js';
import { expandSpec, isFlexible } from '../shared/schedule.js';
import { dayShort, parseDate, monthName, mondayOf, fmtTime, fmtSlot, fmtDayNum, durLabel, durShort, daysLabel, addDays, weekday, localParts, fmtDateLong, fmtDateShort, fmtStamp, cap, localToMs, isHoliday, dayNameByIdx, DAY_INITIALS, diffDays } from '../shared/time.js';
import { draft, saveDraft, specOf, refMonday, todayStr, clearSearchCache, proCard, reviewCard, calendarHtml } from './search.js';
import { visitBreakdown } from '../shared/money.js';
import { visitPlanCard } from './tareas.js';
import { uncoveredCards } from './ausencias.js';

// ───────── 13 · Acceso ─────────
// Un solo camino para registrarse y entrar: correo o teléfono + código de un solo uso.
// Lo que la persona estaba haciendo se guarda (ch.after) y se vuelve allí al terminar.
route('/acceso', ({ query }) => {
  const step = query.paso === 'codigo' ? 'code' : query.paso === 'nombre' ? 'name' : 'contact';
  const contact = store.sget('ch.contact') || '';
  if (query.next) store.sset('ch.after', query.next);
  if (query.quiero) store.sset('ch.intent', query.quiero);
  const intent = store.sget('ch.intent') || '';
  const motivo = query.motivo || (intent === 'pro' ? 'Empieza a ofrecer tus servicios' : intent === 'cliente' ? 'Encuentra a alguien para tu casa' : 'Entra o crea tu cuenta');
  const testCode = store.sget('ch.testCode');
  let body;
  if (step === 'contact') body = `<div class="pad section">
    <h1>${esc(motivo)}</h1><p class="muted" style="margin-top:6px">Te enviamos un código. Sin contraseñas. Si aún no tienes cuenta, se crea al entrar.</p>
    <form data-submit="authStart" style="margin-top:8px" novalidate><label class="field"><span class="lbl">Correo o teléfono móvil</span><input id="contact" class="input" name="contact" autocomplete="username" inputmode="email" required value="${esc(contact)}" placeholder="tu@correo.es o 600 000 000" aria-describedby="contact-err"/></label><p id="contact-err" class="small err" role="alert"></p>
      <label class="check"><input type="checkbox" name="marketing"/> <span class="small">Quiero recibir novedades (opcional). Los avisos de mis reservas llegan siempre.</span></label>
      <p class="xs muted" style="margin-top:8px">Al continuar aceptas las <a href="/legal/terminos">condiciones de uso</a> y la <a href="/legal/privacidad">política de privacidad</a>.</p>
      <button class="btn primary block xl" style="margin-top:12px">Recibir código</button></form>
    <p class="small muted section"><a href="/ayuda/acceso">No tengo acceso a mi correo o teléfono</a></p>
    ${S.demo ? `<div class="note info section">${icon('info')}<div class="small">Versión de pruebas: no se envían correos ni SMS, el código aparecerá en pantalla. <button type="button" class="link-btn small" style="min-height:0;padding:0" data-act="openDemo">Ver la app con una cuenta de ejemplo</button>.</div></div>` : ''}
  </div>`;
  else if (step === 'code') body = `<div class="pad section"><h1>Escribe el código</h1><p class="muted" style="margin-top:6px">Lo hemos enviado a <b>${esc(store.sget('ch.masked') || contact)}</b>. Caduca en 10 minutos. <a href="/acceso">Cambiar</a></p>
    ${testCode ? `<div class="note info" style="margin-top:12px">${icon('info')}<div class="small"><b>Modo de prueba</b>: no se ha enviado ningún mensaje. Tu código es <b class="num" id="test-code">${esc(testCode)}</b>.</div></div>` : ''}
    <form data-submit="authVerify" novalidate><label class="field"><span class="lbl">Código de 6 cifras</span><input id="code" class="input num" name="code" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required style="letter-spacing:.4em;font-size:24px;text-align:center" aria-describedby="code-err"/></label><p id="code-err" class="small err" role="alert"></p>
      <button class="btn primary block xl" style="margin-top:12px">Entrar</button></form>
    <button class="link-btn" id="resend" data-act="resendCode" disabled>Reenviar código (30 s)</button></div>`;
  else body = `<div class="pad section"><h1>¿Cómo te llamas?</h1><p class="muted" style="margin-top:6px">${intent === 'pro' ? 'Es el nombre que verán tus clientes. Tus apellidos no se publican.' : 'Es lo que verá la persona con la que hables.'}</p>
    <form data-submit="authName"><label class="field"><span class="lbl">Nombre y apellidos</span><input id="name" class="input" name="name" autocomplete="name" required minlength="2" maxlength="60"/></label><button class="btn primary block xl" style="margin-top:12px">Continuar</button></form></div>`;
  return { title: step === 'name' ? 'Tu nombre' : 'Acceso', body, tabs: false, mount: () => {
    if (step === 'code') {
      let s = 30; const b = document.getElementById('resend');
      const t = setInterval(() => { if (!b.isConnected) return clearInterval(t); s--; b.textContent = s > 0 ? `Reenviar código (${s} s)` : 'Reenviar código'; if (s <= 0) { b.disabled = false; clearInterval(t); } }, 1000);
      document.getElementById('code')?.focus();
    }
  } };
});
const fieldErr = (id, msg) => { const i = document.getElementById(id); const e = document.getElementById(`${id}-err`); if (i) i.setAttribute('aria-invalid', 'true'); if (e) e.textContent = msg; announce(msg); };
act('authStart', async (f, data) => {
  try {
    const r = await busy(f.querySelector('button'), () => api('/auth/start', { method: 'POST', body: { contact: data.contact } }));
    if (!r) return;
    store.sset('ch.contact', data.contact.trim());
    store.sset('ch.masked', r.masked);
    store.sset('ch.marketing', !!data.marketing);
    if (r.testCode) store.sset('ch.testCode', r.testCode); else store.sdel('ch.testCode');
    const q = new URLSearchParams(loc().search); q.set('paso', 'codigo');
    navigate(`/acceso?${q}`, { replace: true });
  } catch (e) { fieldErr('contact', e.message); }
});
const afterLogin = () => {
  const intent = store.sget('ch.intent');
  const after = store.sget('ch.after') || (intent === 'pro' ? '/profesional' : defaultHome());
  store.sdel('ch.after'); store.sdel('ch.intent'); store.sdel('ch.testCode');
  navigate(after, { replace: true });
};
act('authVerify', async (f, data) => {
  try {
    const r = await busy(f.querySelector('button'), () => api('/auth/verify', { method: 'POST', body: { contact: store.sget('ch.contact'), code: data.code, marketing: store.sget('ch.marketing') } }));
    if (!r) return;
    await setToken(r.token, r.user);
    if (r.needsName) return navigate('/acceso?paso=nombre', { replace: true });
    toast(`Hola, ${r.user.name.split(' ')[0]}`);
    afterLogin();
  } catch (e) { fieldErr('code', e.message); }
});
act('authName', async (f, data) => {
  try {
    const r = await busy(f.querySelector('button'), () => api('/me', { method: 'PUT', body: { name: data.name } }));
    if (!r) return;
    S.me = r.user;
    toast(`Ya tienes tu cuenta en Chachat, ${r.user.name.split(' ')[0]}.`);
    afterLogin();
  } catch (e) { fieldErr('name', e.message); }
});
act('resendCode', async () => {
  try {
    const r = await api('/auth/start', { method: 'POST', body: { contact: store.sget('ch.contact') } });
    if (r.testCode) store.sset('ch.testCode', r.testCode);
    toast('Código reenviado'); rerender();
  } catch (e) { toast(e.message); }
});
function requireLogin(motivo, next = loc().pathname + loc().search) {
  if (S.me) return true;
  store.sset('ch.after', next);
  navigate(`/acceso?motivo=${encodeURIComponent(motivo)}`);
  return false;
}

// ───────── 14 · Mensajes ─────────
route('/mensajes', async () => {
  if (!S.me) return { title: 'Mensajes', header: `<header class="appbar"><h1 style="margin-left:12px">Mensajes</h1></header>`, body: `<div class="pad empty"><p class="big">Tus conversaciones aparecerán aquí</p><p class="muted">Puedes explorar sin cuenta. Para escribir te pediremos entrar.</p><a class="btn primary" style="margin-top:16px" href="/acceso?motivo=${encodeURIComponent('Entra para ver tus mensajes')}&next=/mensajes">Entrar</a></div>` };
  const { conversations } = await api('/conversations');
  const body = `<div class="pad">${conversations.length ? conversations.map((c) => `<a class="list-item" href="/mensajes/${c.id}">${avatar(c, 52)}<span class="grow"><span class="row between"><b>${esc(c.title)}</b><span class="xs muted">${c.last ? fmtStamp(c.last.at) : ''}</span></span><span class="small ${c.unread ? 'bold' : 'muted'}" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.last ? `${c.last.mine ? 'Tú: ' : ''}${esc(c.last.text)}` : 'Sin mensajes'}</span>${c.blocked ? '<span class="chip bad xs">Bloqueada</span>' : ''}</span>${c.unread ? `<span class="chip" style="background:var(--frambuesa);color:#fff" aria-label="${c.unread} sin leer">${c.unread}</span>` : ''}</a>`).join('') : `<div class="empty"><p class="big">Aún no has escrito a nadie</p><p class="muted">Elige a una persona y escríbele para conoceros. Es gratis y no te compromete.</p>${S.me.activeMode === 'pro' ? '' : '<a class="btn primary" style="margin-top:16px" href="/buscar">Ver quién limpia cerca de ti</a>'}</div>`}</div>`;
  return { title: 'Mensajes', header: `<header class="appbar"><h1 style="margin-left:12px">Mensajes</h1><a class="icon-btn" href="/avisos" aria-label="Avisos${S.me.unreadNotifs ? `, ${S.me.unreadNotifs} sin leer` : ''}">${icon('bell')}${S.me.unreadNotifs ? `<span class="dot">${S.me.unreadNotifs}</span>` : ''}</a></header>`, body };
});
const pendingMsgs = {};
// Hasta 3 preguntas según lo buscado. Se copian al cuadro: nunca se envían solas.
function chatSuggestions(pro) {
  const d = draft();
  const set = d.tasksSet || d.svc;
  return sugerencias({ pro, spec: specOf(d), tasks: set ? d.tasks : [], durMode: d.durMode, pets: !!d.filters?.pets, products: d.filters?.products });
}
function composer(key, convId, profileId, { pro = false, cta = '', suggest = true } = {}) {
  const draftTxt = store.get(`ch.draft.${key}`) || '';
  const sug = suggest && !draftTxt ? chatSuggestions(pro) : [];
  return `<div class="composer">${cta}${sug.length ? `<div class="suggest" role="group" aria-label="Preguntas sugeridas (se copian al cuadro, no se envían)">${sug.map((t) => `<button type="button" class="chip line" data-act="suggest" data-t="${esc(t)}">${esc(t)}</button>`).join('')}</div>` : ''}
  <form class="cmp" data-submit="sendMsg" data-key="${esc(key)}" data-conv="${esc(convId || '')}" data-profile="${esc(profileId || '')}">${convId ? `<label class="cmp-att" aria-label="Adjuntar una foto">${icon('plus')}<input type="file" accept="image/jpeg,image/png" class="sr-only" data-change="sendPhoto" data-conv="${esc(convId)}"/></label>` : ''}<label class="sr-only" for="msg">Mensaje</label><textarea id="msg" name="text" rows="1" placeholder="Escribe un mensaje…" data-input="draftSave" data-key="${esc(key)}">${esc(draftTxt)}</textarea><button class="cmp-send" aria-label="Enviar">${icon('send')}</button></form></div>`;
}
act('sendPhoto', async (el) => {
  const file = el.files[0]; if (!file) return;
  try {
    const image = await shrinkImage(file, 1000);
    await api(`/conversations/${el.dataset.conv}/messages`, { method: 'POST', body: { image, text: '', clientMsgId: uidLocal() } });
    rerender();
  } catch (e) { toast(e.message || 'No hemos podido enviar la foto'); }
});
act('viewPhoto', (el) => { panel(`<img src="${esc(el.querySelector('img').src)}" alt="Foto del chat" style="width:100%;border-radius:14px"/><button class="btn secondary block" data-close style="margin-top:12px">Cerrar</button>`, { label: 'Foto' }); });
act('suggest', (el) => { const t = document.getElementById('msg'); t.value = el.dataset.t; t.focus(); store.set(`ch.draft.${t.dataset.key}`, t.value); announce('Pregunta copiada. Pulsa Enviar para mandarla.'); });
const genText = () => document.getElementById('genCard')?.dataset.t || '';
const fillMsg = (t, { focusSend = false } = {}) => {
  const ta = document.getElementById('msg'); if (!ta) return;
  ta.value = t; store.set(`ch.draft.${ta.dataset.key}`, t);
  ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px';
  document.getElementById('genCard')?.remove();
  document.querySelector('.composer .suggest')?.remove();
  if (focusSend) { document.querySelector('.cmp-send')?.focus(); announce('Mensaje preparado. Pulsa Enviar para mandarlo.'); } else { ta.focus(); ta.setSelectionRange(t.length, t.length); }
};
act('genUse', () => fillMsg(genText(), { focusSend: true }));
act('genEdit', () => fillMsg(genText()));
act('genOwn', () => fillMsg(''));
act('draftSave', (el) => { store.set(`ch.draft.${el.dataset.key}`, el.value); el.style.height = 'auto'; el.style.height = Math.min(140, el.scrollHeight) + 'px'; });
act('sendMsg', async (f, data) => {
  const text = (data.text || '').trim();
  if (!text) return;
  const key = f.dataset.key;
  if (!S.me) {
    store.set(`ch.draft.${key}`, text);
    const name = document.querySelector('[data-pname]')?.dataset.pname || 'esta persona';
    store.sset('ch.after', loc().pathname + loc().search);
    navigate(`/acceso?motivo=${encodeURIComponent(`Entra para enviar tu mensaje a ${name}`)}`);
    return;
  }
  const clientMsgId = uidLocal();
  try {
    if (f.dataset.conv) await api(`/conversations/${f.dataset.conv}/messages`, { method: 'POST', body: { text, clientMsgId } });
    else {
      const r = await api('/conversations', { method: 'POST', body: { profileId: f.dataset.profile, text, clientMsgId } });
      store.del(`ch.draft.${key}`);
      navigate(`/mensajes/${r.conversation.id}`, { replace: true });
      return;
    }
    store.del(`ch.draft.${key}`);
    rerender();
  } catch (e) {
    if (f.dataset.conv) {
      const m = { text, clientMsgId, failed: true };
      (pendingMsgs[f.dataset.conv] = pendingMsgs[f.dataset.conv] || []).push(m);
      store.del(`ch.draft.${key}`);
      // Sin conexión no se puede volver a pedir la conversación: se añade la burbuja «No enviado» a lo que ya se ve.
      const list = document.getElementById('chatList');
      if (list) { list.insertAdjacentHTML('beforeend', pendingHtml(f.dataset.conv, m)); const ta = f.querySelector('textarea'); if (ta) { ta.value = ''; ta.style.height = 'auto'; } window.scrollTo(0, document.body.scrollHeight); }
      else rerender();
    }
    toast(e.data?.offline ? 'No se ha enviado. Lo reintentaremos cuando pulses «Reintentar».' : e.message);
  }
});
const pendingHtml = (conv, m) => `<div class="bubble mine pending" style="opacity:.75" data-pending="${esc(m.clientMsgId)}">${esc(m.text)}<div class="meta">No enviado · <button class="link-btn" style="color:#fff;min-height:32px;padding:0" data-act="retryMsg" data-conv="${conv}" data-id="${m.clientMsgId}">Reintentar</button></div></div>`;
act('retryMsg', async (el) => {
  const conv = el.dataset.conv;
  const m = pendingMsgs[conv]?.find((x) => x.clientMsgId === el.dataset.id);
  if (!m || m.sending) return;
  m.sending = true; // un segundo toque mientras se envía no lo duplica (y el servidor deduplica por clientMsgId)
  try { await api(`/conversations/${conv}/messages`, { method: 'POST', body: { text: m.text, clientMsgId: m.clientMsgId } }); pendingMsgs[conv] = pendingMsgs[conv].filter((x) => x !== m); rerender(); }
  catch (e) { m.sending = false; toast(e.data?.offline ? 'Sigues sin conexión. Tu mensaje está guardado: vuelve a pulsar «Reintentar» al recuperarla.' : e.message); }
});
route('/mensajes/nuevo', async ({ query }) => {
  const { profile: p } = await api(`/profiles/${query.p}`);
  if (S.me) {
    const { conversations } = await api('/conversations');
    const ex = conversations.find((c) => c.profileId === p.id);
    if (ex) {
      const t = store.get(`ch.draft.p.${p.id}`);
      if (t) { store.set(`ch.draft.c.${ex.id}`, t); store.del(`ch.draft.p.${p.id}`); }
      navigate(`/mensajes/${ex.id}${query.propuesta ? '?propuesta=1' : ''}`, { replace: true }); return { body: '' };
    }
  }
  const recovered = store.get(`ch.draft.p.${p.id}`);
  const st = p.stats || {};
  const d = draft();
  const set = d.tasksSet || d.svc;
  const sp = specOf(d);
  const gen = recovered ? '' : mensajeInicial({ nombre: p.firstName, spec: sp, mode: d.freq === 'once' ? { dayMode: d.once.dayMode, timeMode: d.once.timeMode } : { timeMode: d.weekly.timeMode }, tasks: set ? d.tasks : [], otras: d.otras?.on ? d.otras.text : '' });
  const body = `<div data-pname="${esc(p.firstName)}"></div>
    <div class="chat"><div class="meet">${portrait(p, 88)}
      <p class="small muted">${esc(p.areas.map((a) => a.name).slice(0, 2).join(' · '))} · <b class="num" style="color:var(--tinta)">${money(p.rateCents)}</b> la hora${st.avg ? ` · ★ ${(Math.round(st.avg * 10) / 10).toFixed(1).replace('.', ',')} (${st.reviewCount})` : ''}</p>
      <h2>¿Qué te gustaría preguntarle a ${esc(p.firstName)}?</h2>
      <p class="muted">${recovered ? 'Tu mensaje sigue aquí. Pulsa «Enviar» cuando quieras.' : 'Cuéntale qué necesitas en casa y resuelve cualquier duda antes de reservar.'}</p></div>
      ${gen ? `<div class="gen-card" id="genCard" data-t="${esc(gen)}"><p class="gen-k">Te proponemos este mensaje</p><p class="gen-text">${esc(gen)}</p>
        <div class="gen-btns"><button type="button" class="btn primary sm" data-act="genUse">Usar este mensaje</button><button type="button" class="btn secondary sm" data-act="genEdit">Editar mensaje</button><button type="button" class="btn ghost sm" data-act="genOwn">Escribir el mío</button></div>
        <p class="xs muted">Lo hemos preparado con tu búsqueda. No se envía nada hasta que pulses «Enviar».</p></div>` : ''}
      <p class="xs muted center" style="margin-top:12px">Por seguridad, no compartas teléfono ni dirección hasta tener una visita confirmada.</p></div>`;
  const head = `<header class="appbar"><button class="icon-btn" data-act="back" data-fallback="/p/${p.id}" aria-label="Volver">${icon('back')}</button><a class="chat-head" href="/p/${p.id}">${portrait(p, 40)}<span><b>${esc(p.firstName)}</b><span class="small">Ver perfil</span></span></a><button class="icon-btn" data-act="chatMenu" aria-label="Más opciones">${icon('more')}</button></header>`;
  return { title: p.displayName, header: head, body, tabs: false, footer: composer(`p.${p.id}`, null, p.id, { suggest: !gen }), mainClass: 'with-action' };
});
route('/mensajes/:id', async ({ params, query }) => {
  const r = await api(`/conversations/${params.id}`);
  const c = r.conversation;
  const s = r.summary;
  // Fila compacta con la reserva o propuesta vigente: «Viernes 25 · 10:00–13:00 · 47,25 €». Se toca para verla.
  const pin = s ? (() => {
    const sl = s.version.slots;
    const h = `${fmtTime(sl[0].start)}–${fmtTime(sl[0].start + sl[0].dur)}`;
    const when = sl.length === 1 ? `${cap(dayNameByIdx(weekday(sl[0].date)))} ${Number(sl[0].date.slice(8))}` : `${daysLabel([...new Set(sl.map((x) => weekday(x.date)))])} · ${sl.length} visitas`;
    const href = c.isClient ? (s.status === 'aceptada' ? `/reservas/${s.id}` : `/solicitudes/${s.id}`) : `/profesional/solicitudes/${s.id}`;
    return `<a class="pinned" href="${href}"><span class="pin-t"><b>${esc(`${when} · ${h} · ${money(c.isClient ? s.version.totalCents : s.version.proTotalCents)}`)}</b><span>${esc(statusText.request[s.status])}${c.isClient ? '' : ' · lo que recibirás'}</span></span>${icon('chev', 'sm')}</a>`;
  })() : '';
  const list = r.messages;
  const near = (a, b) => a && b && a.kind !== 'system' && b.kind !== 'system' && a.kind !== 'proposal' && b.kind !== 'proposal' && a.mine === b.mine && Math.abs(b.at - a.at) < 5 * 60000;
  const lastMine = [...list].reverse().find((m) => m.mine && m.kind !== 'system')?.id;
  const msgs = list.map((m, i) => msgHtml(m, r, c, { cont: near(list[i - 1], m), meta: !near(m, list[i + 1]), sent: m.id === lastMine })).join('') + (pendingMsgs[c.id] || []).map((m) => pendingHtml(c.id, m)).join('');
  const recovered = store.get(`ch.draft.c.${c.id}`);
  const saved = query.propuesta && store.sget('ch.booking');
  const body = `<div data-pname="${esc(c.title)}"></div>${pin}<div class="chat" id="chatList" aria-live="polite">${msgs || `<p class="sys">Todavía no os habéis escrito. Pregunta lo que necesites antes de reservar.</p>`}${recovered ? '<p class="sys">Tu mensaje sigue en el cuadro de texto. Pulsa «Enviar» para mandarlo.</p>' : ''}
    ${saved ? `<div class="card" style="margin-top:8px"><p class="bold">Propuesta guardada</p><p class="small">${expandSpec(saved.spec).length} ${expandSpec(saved.spec).length === 1 ? 'visita' : 'visitas'}. No se envía hasta que lo pidas.</p><button class="btn primary sm" style="margin-top:8px" data-act="sendSavedProposal" data-conv="${c.id}">Enviar como propuesta</button></div>` : ''}
    ${c.blocked ? `<p class="sys">Conversación bloqueada${c.blockedByMe ? ' por ti. <button class="link-btn" data-act="unblock" data-conv="' + c.id + '">Desbloquear</button>' : ''}</p>` : ''}</div>`;
  const who = c.isClient ? r.profile : { firstName: c.firstName, lastInitial: '', hue: c.hue };
  const head = `<header class="appbar"><button class="icon-btn" data-act="back" data-fallback="/mensajes" aria-label="Volver">${icon('back')}</button>${c.isClient ? `<a class="chat-head" href="/p/${c.profileId}">${portrait(who, 40)}<span><b>${esc(who.firstName)}</b><span class="small">Ver perfil</span></span></a>` : `<span class="chat-head">${avatar(c, 44)}<span><b>${esc(c.title)}</b><span class="small">Cliente</span></span></span>`}<button class="icon-btn" data-act="chatMenu" data-conv="${c.id}" aria-label="Más opciones">${icon('more')}</button></header>`;
  const open = s && ['enviada', 'contrapropuesta'].includes(s.status);
  const cta = `<div class="chat-cta"><button class="btn ${open ? 'secondary' : 'primary'}" data-act="proposeVisit" data-conv="${c.id}" data-profile="${c.profileId}" data-name="${esc(who.firstName)}" data-client="${c.isClient ? 1 : ''}">${icon('calendar', 'sm')} ${open ? 'Cambiar la solicitud' : c.isClient ? `Contratar a ${esc(who.firstName)}` : 'Proponer una visita'}</button></div>`;
  return { title: c.title, header: head, body, tabs: false, footer: c.blocked ? '' : composer(`c.${c.id}`, c.id, null, { pro: !c.isClient, cta, suggest: !r.messages.length }), mainClass: 'with-action', noFocus: true, mount: () => {
    window.scrollTo(0, document.body.scrollHeight);
    const n = r.messages.length;
    const iv = setInterval(async () => {
      if (!document.getElementById('chatList') || loc().pathname !== `/mensajes/${c.id}`) return clearInterval(iv);
      try { const r2 = await api(`/conversations/${c.id}`); if (r2.messages.length !== n) { clearInterval(iv); const ta = document.getElementById('msg'); const val = ta?.value; await rerender(); const t2 = document.getElementById('msg'); if (t2 && val) t2.value = val; } } catch {}
    }, 4000);
  } };
});
function msgHtml(m, r, c, { cont = false, meta = true, sent = false } = {}) {
  if (m.kind === 'system') return `<p class="sys">${esc(m.text)}</p>`;
  if (m.kind === 'proposal') {
    const req = r.requests[m.requestId];
    if (!req) return '';
    const v = req.version;
    const prev = req.previous;
    const canAnswer = ['enviada', 'contrapropuesta'].includes(req.status) && req.pendingWith === (c.isClient ? 'client' : 'pro');
    const amount = c.isClient ? v.totalCents : v.proTotalCents;
    const prevAmount = prev ? (c.isClient ? prev.totalCents : prev.proTotalCents) : null;
    const author = m.mine ? 'Tu propuesta' : `Propuesta de ${c.isClient ? (r.profile?.firstName || c.title) : c.title}`;
    const sl = v.slots;
    const when = sl.length === 1 ? `${cap(fmtDateLong(sl[0].date))} · ${fmtTime(sl[0].start)}–${fmtTime(sl[0].start + sl[0].dur)}` : `${sl.length} visitas · ${daysLabel([...new Set(sl.map((x) => weekday(x.date)))])} · ${fmtTime(sl[0].start)}–${fmtTime(sl[0].start + sl[0].dur)}`;
    let rows = '';
    if (c.isClient) {
      const sum = (k) => sl.reduce((a, x) => a + (x.breakdown?.[k] || 0), 0);
      const serv = sum('service'), gest = sum('fee') + sum('feeTax'), desc = sum('discount');
      if (serv && serv + gest - desc === v.totalCents) rows = `<div class="prop-row"><span>Servicio</span><span class="num">${money(serv)}</span></div><div class="prop-row"><span>Gestión</span><span class="num">${money(gest)}</span></div>${desc ? `<div class="prop-row"><span>Descuento</span><span class="num">−${money(desc)}</span></div>` : ''}`;
    }
    const total = `<div class="prop-row total"><span>${c.isClient ? 'Total' : 'Recibirás'}</span><span class="num">${prevAmount != null && prevAmount !== amount ? `<s class="muted">${money(prevAmount)}</s> ` : ''}${money(amount)}</span></div>`;
    const reqHref = c.isClient ? `/solicitudes/${req.id}` : `/profesional/solicitudes/${req.id}`;
    return `<div class="prop-card ${m.mine ? 'mine' : ''}"><p class="prop-k">${esc(author)}</p>
      <p class="prop-when">${esc(when)}</p><p class="small muted">${esc(cap(tasksPhrase(req.tasks)))}</p>
      <div class="prop-rows">${rows}${total}</div>
      <p class="xs muted">${esc(statusText.request[req.status])}${req.version.v > 1 ? ` · versión ${req.version.v}` : ''}</p>
      ${canAnswer ? `<div class="prop-btns"><a class="btn primary sm block" href="${reqHref}">${c.isClient ? 'Revisar y reservar' : 'Revisar y aceptar'}</a><a class="btn secondary sm block" href="${reqHref}?cambiar=1">Proponer un cambio</a><button class="btn ghost sm block" data-act="rejectReq" data-id="${req.id}">Rechazar</button></div>` : `<a class="small" href="${c.isClient && req.status === 'aceptada' ? `/reservas/${req.id}` : reqHref}">Ver detalle</a>`}
      <p class="xs muted">Escribir «perfecto» en el chat no reserva ni cobra nada: usa los botones.</p></div>`;
  }
  const t = meta ? `<div class="meta">${fmtTime(localParts(m.at).min)}${sent ? ' · Enviado' : ''}</div>` : '';
  if (m.kind === 'image') return `<div class="bubble photo ${m.mine ? 'mine' : 'theirs'} ${cont ? 'cont' : ''}"><button class="ph" data-act="viewPhoto" aria-label="Ver la foto en grande"><img src="${esc(m.image)}" alt="Foto enviada"/></button>${m.text ? esc(m.text) : ''}${t}</div>`;
  return `<div class="bubble ${m.mine ? 'mine' : 'theirs'} ${cont ? 'cont' : ''} ${meta ? '' : 'mid'}">${esc(m.text)}${t}</div>`;
}
act('chatMenu', (el) => {
  const conv = el.dataset.conv;
  const p = panel(`<h2>Opciones</h2>
    ${conv ? `<button class="option" data-x="proposal"><span class="ic">${icon('calendar')}</span><span><b>Crear propuesta</b><br><span class="small muted">Fecha, duración, tareas y total. La otra parte la acepta con un botón.</span></span></button>` : ''}
    <button class="option" data-x="file"><span class="ic">${icon('file')}</span><span><b>Compartir un archivo</b><br><span class="small muted">Antes de compartir, te explicamos quién podrá verlo.</span></span></button>
    ${conv ? `<button class="option" data-x="report"><span class="ic">${icon('flag')}</span><span><b>Denunciar</b></span></button><button class="option" data-x="block"><span class="ic">${icon('ban')}</span><span><b>Bloquear</b><br><span class="small muted">No podréis escribiros. Las reservas confirmadas se mantienen.</span></span></button>` : ''}
    <a class="option" href="/ayuda/nueva"><span class="ic">${icon('help')}</span><span><b>Contactar con soporte</b></span></a>`, { label: 'Opciones de la conversación' });
  p.el.querySelector('[data-x="proposal"]')?.addEventListener('click', () => { p.close(); document.querySelector('[data-act="proposeVisit"]')?.click(); });
  p.el.querySelector('[data-x="file"]').addEventListener('click', () => { p.close(); panel(`<h2>Compartir archivos</h2><p>En el chat solo os veis vosotras dos y, si abres una incidencia, el equipo de soporte. Para proteger tu casa, en esta versión no se envían archivos por el chat.</p><p class="small muted" style="margin-top:8px">Si necesitas aportar un documento por un problema, hazlo desde Ayuda: allí solo lo verá soporte.</p><a class="btn secondary block" href="/ayuda/nueva" style="margin-top:12px">Ir a Ayuda</a><button class="btn ghost block" data-close>Cerrar</button>`, { label: 'Archivos' }); });
  p.el.querySelector('[data-x="report"]')?.addEventListener('click', async () => { const reason = await askText('¿Qué ha ocurrido? (lo verá soporte)'); if (reason == null) return; const r = await api(`/conversations/${conv}/report`, { method: 'POST', body: { reason } }); p.close(); toast(r.message); });
  p.el.querySelector('[data-x="block"]')?.addEventListener('click', async () => { if (!await confirmDlg('¿Bloquear esta conversación?')) return; await api(`/conversations/${conv}/block`, { method: 'POST' }); p.close(); rerender(); });
});
act('unblock', async (el) => { await api(`/conversations/${el.dataset.conv}/block`, { method: 'POST', body: { unblock: true } }); rerender(); });
act('proposeVisit', (el) => proposalPanel(el.dataset.conv, el.dataset.profile, el.dataset.name, !!el.dataset.client));
const PERIODS_W = [['4', '1 mes'], ['8', '2 meses'], ['12', '3 meses'], ['cont', 'Sin fecha final']];
async function proposalPanel(conv, profileId, name, isClient) {
  const d = draft();
  const today = todayStr();
  const tomorrow = addDays(today, 1);
  const weekStarts = [tomorrow, ...[1, 2, 3].map((k) => addDays(mondayOf(tomorrow), k * 7))];
  const sel = { mode: d.freq === 'weekly' ? 'weekly' : 'once', date: null, start: null, dur: Math.max((d.freq === 'weekly' ? d.weekly.dur : d.once.dur) || 120, 60), tasks: new Set(d.tasks?.length ? d.tasks : ['habitual']), month: null,
    days: new Set(d.freq === 'weekly' ? d.weekly.days : []), wStart: d.freq === 'weekly' ? d.weekly.start : null, startDate: weekStarts[0], period: d.freq === 'weekly' ? (d.weekly.continuous ? 'cont' : String(Math.min(d.weekly.weeks, 12))) : '12' };
  if (!PERIODS_W.some(([v]) => v === sel.period)) sel.period = '12';
  Object.assign(sel, { priceMode: 'rate', rate: '', fixed: '', supp: '', prev: '' });
  // Con varias viviendas se elige cuál: no se da por hecho que es la primera.
  const homes = isClient ? (await api(`/homes?profile=${encodeURIComponent(profileId)}`)).homes : [];
  sel.homeId = (homes.find((h) => h.covered && h.zoneId === d.zoneId) || homes.find((h) => h.covered) || homes[0])?.id;
  // Solo se proponen tareas que esta persona ofrece; lo demás se pregunta por chat.
  let offers = null;
  try { offers = (await api(`/profiles/${profileId}`)).profile.offers || null; } catch {}
  const taskList = TASKS.filter((t) => (offers ? offers.includes(t.id) : t.search));
  const dropped = offers ? [...sel.tasks].filter((t) => !offers.includes(t)) : [];
  dropped.forEach((t) => sel.tasks.delete(t));
  if (!sel.tasks.size && taskList[0]) sel.tasks.add(taskList[0].id);
  let av = null;
  const load = async () => { try { av = await api(`/profiles/${profileId}/availability?dur=${sel.dur}&days=120`); } catch (e) { av = { days: {}, error: e.message }; } if (sel.dur < (av.minDur || 60)) sel.dur = av.minDur; };
  await load();
  const first = Object.keys(av.days).find((k) => av.days[k].length);
  if (d.freq === 'once' && d.once.date && av.days[d.once.date]?.includes(d.once.start)) { sel.date = d.once.date; sel.start = d.once.start; }
  sel.month = (sel.date || first || tomorrow).slice(0, 7);
  // Horas de inicio que encajan en todos los días de la semana elegidos (al menos una semana).
  const wdStarts = (wd) => { const set = new Set(); for (const [date, st] of Object.entries(av.days)) if (weekday(date) === wd && date >= sel.startDate) st.forEach((t) => set.add(t)); return set; };
  const weeklyHours = () => { const ds = [...sel.days]; if (!ds.length) return []; let cur = [...wdStarts(ds[0])]; for (const wd of ds.slice(1)) { const o = wdStarts(wd); cur = cur.filter((t) => o.has(t)); } return cur.sort((a, b) => a - b); };
  const weeklySpec = () => ({ type: 'weekly', startDate: sel.startDate, weeks: sel.period === 'cont' ? CONFIG.booking.renewBlockWeeks : Number(sel.period), continuous: sel.period === 'cont', days: [...sel.days].sort(), start: sel.wStart, dur: sel.dur, interval: 1 });
  const weeklyPlan = () => {
    if (!sel.days.size || sel.wStart == null) return null;
    const slots = expandSpec(weeklySpec());
    const busy = slots.filter((x) => !av.days[x.date]?.includes(x.start)).map((x) => x.date);
    return { slots, busy, ok: slots.length - busy.length };
  };
  const html = () => {
    const price1 = av.rateCents ? visitBreakdown({ rateCents: av.rateCents, durMin: sel.dur }).total : 0;
    let body = '', ready = false, summary = '';
    if (sel.mode === 'once') {
      const starts = sel.date ? av.days[sel.date] || [] : [];
      ready = sel.date && sel.start != null && sel.tasks.size;
      body = `${calendarHtml(sel.month, sel.date, { min: today, max: addDays(today, 59), attr: (kind, v) => kind === 'nav' ? `data-k="month" data-v="${v}"` : `data-k="date" data-v="${v}"`, dayState: (date) => (av.days[date]?.length ? 'dot' : 'off') })}
        <p class="xs muted" style="margin-top:4px">Los días con punto tienen huecos libres.</p>
        ${sel.date ? `<label class="field"><span class="lbl">Hora de llegada</span><select class="input big" data-k2="start">${sel.start == null ? '<option value="">Elige la hora</option>' : ''}${starts.map((t) => `<option value="${t}" ${sel.start === t ? 'selected' : ''}>${fmtTime(t)} a ${fmtTime(t + sel.dur)}</option>`).join('')}</select></label>` : ''}`;
      if (ready) summary = `<p class="bold">${esc(cap(fmtDateLong(sel.date)))} · ${fmtTime(sel.start)} a ${fmtTime(sel.start + sel.dur)}</p>${price1 ? `<p>Unos <b class="num">${money(price1)}</b> por ${durLabel(sel.dur)}</p>` : ''}`;
    } else {
      const hours = weeklyHours();
      if (sel.wStart != null && !hours.includes(sel.wStart)) sel.wStart = null;
      const plan = weeklyPlan();
      ready = plan && plan.ok > 0 && sel.tasks.size;
      body = `<p class="lbl bold" style="margin-top:12px">¿Qué días?</p><div class="wd" role="group" aria-label="Días de la semana">${[1, 2, 3, 4, 5, 6, 7].map((n) => { const can = wdStarts(n).size > 0; return `<button type="button" class="${sel.days.has(n) ? 'on' : ''}" aria-pressed="${sel.days.has(n)}" aria-label="${dayNameByIdx(n)}${can ? '' : ': no trabaja'}" data-k="wd" data-v="${n}" ${can ? '' : 'disabled'}>${DAY_INITIALS[n - 1]}</button>`; }).join('')}</div>
        <p class="xs muted" style="margin-top:4px">${isClient ? `Los días apagados son los que ${esc(name)} no trabaja.` : 'Los días apagados son los que no trabajas.'}</p>
        ${sel.days.size ? `<label class="field"><span class="lbl">Hora de llegada</span><select class="input big" data-k2="wstart">${sel.wStart == null ? `<option value="">${hours.length ? 'Elige la hora' : 'No hay una hora libre común: prueba con otros días'}</option>` : ''}${hours.map((t) => `<option value="${t}" ${sel.wStart === t ? 'selected' : ''}>${fmtTime(t)} a ${fmtTime(t + sel.dur)}</option>`).join('')}</select></label>` : ''}
        <div class="row" style="gap:8px"><label class="field grow"><span class="lbl">Empieza</span><select class="input big" data-k2="wfrom">${weekStarts.map((m, k) => `<option value="${m}" ${sel.startDate === m ? 'selected' : ''}>${k === 0 ? 'Esta semana' : k === 1 ? 'La semana que viene' : `Semana del ${parseDate(m).d} ${esc(monthName(parseDate(m).m).slice(0, 3))}`}</option>`).join('')}</select></label>
        <label class="field grow"><span class="lbl">Durante</span><select class="input big" data-k2="period">${PERIODS_W.map(([v, l]) => `<option value="${v}" ${sel.period === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>`;
      if (plan) {
        const perWeek = price1 * sel.days.size;
        summary = `<p class="bold">${esc(daysLabel([...sel.days].sort()))} · ${fmtTime(sel.wStart)} a ${fmtTime(sel.wStart + sel.dur)}</p>
          <p>${sel.period === 'cont' ? `Primeras ${plan.slots.length} visitas (antes de que acaben te preguntamos si seguís)` : `${plan.slots.length} visitas`}${price1 ? ` · unos <b class="num">${money(perWeek)}</b> por semana` : ''}</p>
          ${plan.busy.length ? `<p class="small" style="margin-top:4px">${icon('alert', 'sm')} ${isClient ? `${esc(name)} puede` : 'Puedes'} ${plan.ok} de ${plan.slots.length}. Quitamos ${plan.busy.length === 1 ? 'el' : 'los'} ${plan.busy.map((x) => `${parseDate(x).d} ${monthName(parseDate(x).m).slice(0, 3)}`).join(', ')} porque ${isClient ? 'ya está ocupada' : 'ya tienes otra visita'}.</p>` : `<p class="small badge-ok">${icon('check', 'sm')} ${isClient ? 'Puede venir' : 'Puedes ir'} todas las semanas</p>`}`;
      }
    }
    return `<div class="grab" aria-hidden="true"></div><h2>${isClient ? `Contratar a ${esc(name)}` : 'Proponer visitas'}</h2>
    <div class="seg2" role="group" aria-label="Frecuencia" style="margin-top:12px"><button type="button" class="${sel.mode === 'once' ? 'on' : ''}" aria-pressed="${sel.mode === 'once'}" data-k="mode" data-v="once">Un día</button><button type="button" class="${sel.mode === 'weekly' ? 'on' : ''}" aria-pressed="${sel.mode === 'weekly'}" data-k="mode" data-v="weekly">Cada semana</button></div>
    <div class="stepper sm" role="group" aria-label="Horas por visita"><span class="lbl">Horas por visita</span><button type="button" class="pick" data-k="dur" data-v="-30" ${sel.dur <= (av.minDur || 60) ? 'disabled' : ''} aria-label="Menos tiempo">${icon('minus')}</button><b class="num">${durLabel(sel.dur)}</b><button type="button" class="pick" data-k="dur" data-v="30" ${sel.dur >= 480 ? 'disabled' : ''} aria-label="Más tiempo">${icon('plus')}</button></div>
    ${homes.length > 1 ? `<label class="field"><span class="lbl">¿En qué casa?</span><select class="input big" data-k2="home">${homes.map((h) => `<option value="${h.id}" ${h.id === sel.homeId ? 'selected' : ''} ${h.covered ? '' : 'disabled'}>${esc(h.alias)} · ${h.covered ? esc(h.zone || '') : 'no trabaja en esa zona'}</option>`).join('')}</select></label>` : ''}
    ${body}
    <h3 class="ask-h">¿Con qué ${isClient ? 'necesitas ayuda' : 'vas a ayudar'}?</h3>${dropped.length ? `<p class="small muted">${esc(isClient ? `${name} no ofrece ${tasksPhrase(dropped)}: pregúntaselo por chat.` : `No ofreces ${tasksPhrase(dropped)}.`)}</p>` : ''}<div class="row wrap">${taskList.map((t) => `<button type="button" class="pick ${sel.tasks.has(t.id) ? 'on' : ''}" aria-pressed="${sel.tasks.has(t.id)}" data-k="task" data-v="${t.id}">${esc(t.short)}</button>`).join('')}</div>
    ${!isClient ? `<h3 class="ask-h">Precio</h3><div class="seg2" role="group" aria-label="Tipo de precio"><button type="button" class="${sel.priceMode === 'rate' ? 'on' : ''}" aria-pressed="${sel.priceMode === 'rate'}" data-k="pmode" data-v="rate">Por horas</button><button type="button" class="${sel.priceMode === 'fixed' ? 'on' : ''}" aria-pressed="${sel.priceMode === 'fixed'}" data-k="pmode" data-v="fixed">Precio cerrado</button></div>
      <div class="row wrap" style="gap:8px">${sel.priceMode === 'rate' ? `<label class="field" style="width:150px"><span class="lbl small">€/hora (vacío = tu tarifa${av.rateCents ? ` ${money(av.rateCents)}` : ''})</span><input class="input num" inputmode="decimal" data-k2="rate" value="${esc(sel.rate)}"/></label>` : `<label class="field" style="width:150px"><span class="lbl small">Precio cerrado por visita €</span><input class="input num" inputmode="decimal" data-k2="fixed" value="${esc(sel.fixed)}"/></label>`}<label class="field" style="width:150px"><span class="lbl small">Suplemento € (productos, etc.)</span><input class="input num" inputmode="decimal" data-k2="supp" value="${esc(sel.supp)}"/></label></div>
      ${ready ? `<button type="button" class="btn soft sm" data-k="preview" style="margin-top:8px">Ver importes antes de enviar</button>` : ''}${sel.prev}
      <p class="xs muted" style="margin-top:4px">La propuesta caduca en ${CONFIG.tariff?.schedule?.proposalExpiryHours || 48} h. Si la cambias, se crea una versión nueva y el cliente ve qué ha cambiado.</p>` : ''}
    ${summary ? `<div class="card flat" style="margin-top:14px">${summary}<p class="small muted" style="margin-top:4px">${isClient ? 'Al enviarla se preautoriza el importe de la primera visita (no es un cobro). Si necesita más tiempo, te lo pide y tú decides.' : 'El cliente verá el total con gastos de gestión y tendrá que aceptarlo.'}</p></div>` : ''}
    <button class="btn primary block" data-k="send" style="margin-top:12px" ${ready ? '' : 'disabled'}>${isClient ? `Enviar solicitud a ${esc(name)}` : 'Enviar propuesta'}</button>
    ${isClient ? `<p class="xs muted center" style="margin-top:6px">${esc(name)} tiene que aceptarla. Te avisamos en cuanto responda.</p>` : ''}<button class="btn ghost block" data-close>Ahora no</button>`;
  };
  const p = panel(html(), { label: isClient ? `Contratar a ${name}` : 'Proponer visitas' });
  const paint = (focusSel) => { const pn = p.el.querySelector('.panel'); const y = pn.scrollTop; pn.innerHTML = html(); pn.scrollTop = y; if (focusSel) p.el.querySelector(focusSel)?.focus({ preventScroll: true }); };
  p.el.addEventListener('change', (e) => {
    const k = e.target.dataset.k2; if (!k) return;
    const v = e.target.value;
    if (k === 'home') sel.homeId = v;
    if (k === 'start' && v) sel.start = Number(v);
    if (k === 'wstart' && v) sel.wStart = Number(v);
    if (k === 'wfrom') sel.startDate = v;
    if (k === 'period') sel.period = v;
    if (['rate', 'fixed', 'supp'].includes(k)) { sel[k] = v; sel.prev = ''; }
    paint(`[data-k2="${k}"]`);
  });
  p.el.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-k]'); if (!b || b.disabled) return;
    const k = b.dataset.k;
    if (k === 'mode') sel.mode = b.dataset.v;
    else if (k === 'month') sel.month = b.dataset.v;
    else if (k === 'date') { sel.date = b.dataset.v; sel.start = null; }
    else if (k === 'wd') { const n = Number(b.dataset.v); if (sel.days.has(n)) sel.days.delete(n); else sel.days.add(n); }
    else if (k === 'task') { if (sel.tasks.has(b.dataset.v)) sel.tasks.delete(b.dataset.v); else sel.tasks.add(b.dataset.v); }
    else if (k === 'dur') { sel.dur = Math.min(480, Math.max(60, sel.dur + Number(b.dataset.v))); await load(); if (sel.date && !av.days[sel.date]?.includes(sel.start)) sel.start = null; }
    else if (k === 'pmode') { sel.priceMode = b.dataset.v; sel.prev = ''; }
    else if (k === 'send' || k === 'preview') {
      let spec;
      if (sel.mode === 'once') spec = { type: 'once', date: sel.date, start: sel.start, dur: sel.dur };
      else { const plan = weeklyPlan(); spec = { ...weeklySpec(), removed: plan.busy }; }
      const c100 = (x) => (x === '' || x == null ? undefined : Math.round(Number(String(x).replace(',', '.')) * 100));
      const terms = isClient ? {} : { rateCents: sel.priceMode === 'rate' ? c100(sel.rate) : undefined, fixedCents: sel.priceMode === 'fixed' ? c100(sel.fixed) : undefined, supplementCents: c100(sel.supp) };
      if (k === 'preview') {
        try {
          const r = await api(`/conversations/${conv}/proposals`, { method: 'POST', body: { spec, tasks: [...sel.tasks], ...terms, preview: true } });
          const v = r.preview.version, f = r.preview.economics?.firstVisit;
          sel.prev = `<div class="card flat" style="margin-top:8px"><p class="small">El cliente pagará <b>${money(v.slots[0].breakdown.total)}</b> por visita${v.slots.length > 1 ? ` (${v.slots.length} visitas · ${money(v.totalCents)})` : ''}.</p>${f ? `<p class="small">Tú recibirás <b>${money(f.proReceives)}</b>${f.acquisition ? ` en la primera visita (incluye captación de ${money(f.acquisition)}); en las siguientes, ${money(f.service - f.commission)}` : ''}.</p>` : ''}</div>`;
        } catch (err) { sel.prev = `<p class="small" role="alert" style="color:var(--rojo)">${esc(err.message)}</p>`; }
        paint('[data-k="preview"]');
        return;
      }
      try { await api(`/conversations/${conv}/proposals`, { method: 'POST', body: { spec, tasks: [...sel.tasks], homeId: sel.homeId, ...terms } }); p.close(); toast(isClient ? `Has enviado tu solicitud a ${name}` : 'Propuesta enviada'); rerender(); }
      catch (err) { toast(err.message); }
      return;
    }
    paint(`[data-k="${k}"][data-v="${b.dataset.v}"]`);
  });
}
act('sendSavedProposal', async (el) => {
  const b = store.sget('ch.booking');
  try { await api(`/conversations/${el.dataset.conv}/proposals`, { method: 'POST', body: { spec: b.spec, tasks: b.tasks, priorities: b.priorities, homeId: b.homeId === 'new' ? undefined : b.homeId } }); navigate(`/mensajes/${el.dataset.conv}`, { replace: true }); }
  catch (e) { toast(e.message); }
});
act('rejectReq', async (el) => { if (!await confirmDlg('¿Rechazar esta propuesta?')) return; await api(`/requests/${el.dataset.id}/reject`, { method: 'POST', body: {} }); rerender(); });

// ───────── Borrador de reserva ─────────
const booking = () => store.sget('ch.booking');
const saveBooking = (b) => store.sset('ch.booking', b);
async function bookingMatch(b) {
  return api(`/profiles/${b.profileId}/match`, { method: 'POST', body: { spec: b.spec, tasks: b.tasks, zoneId: b.zoneId } });
}
function bookingBar(b, m, btn, extra = '') {
  const ok = m.per.filter((x) => x.ok);
  const total = ok.reduce((a, x) => a + x.totalCents, 0);
  return `<div class="sum"><span class="small muted">${esc(m.displayName)} · ${ok.length} ${ok.length === 1 ? 'visita' : 'visitas'}</span><span class="t" id="barTotal">${money(total)}</span></div><div class="btns">${extra}${btn}</div>`;
}

// ───────── 15 · Detalles del hogar ─────────
route('/reservar/hogar', async () => {
  const b = booking();
  if (!b) { navigate('/buscar', { replace: true }); return { body: '' }; }
  if (!requireLogin(`Entra para enviar tu solicitud`)) return { body: '' };
  const [m, { homes }] = await Promise.all([bookingMatch(b), api('/homes')]);
  const d = draft();
  const sel = b.homeId || homes.find((h) => h.zoneId === b.zoneId)?.id || homes[0]?.id || 'new';
  const h = homes.find((x) => x.id === sel);
  const body = `<div class="pad section"><h1>¿Dónde será la visita?</h1><p class="muted small" style="margin-top:4px">La dirección exacta es privada. ${esc(m.firstName)} solo la verá cuando la visita esté confirmada, desde 24 h antes y hasta 12 h después.</p>
    <div role="radiogroup" aria-label="Vivienda" style="margin-top:12px">${homes.map((x) => `<button class="option" role="radio" aria-checked="${x.id === sel}" data-act="pickHome" data-id="${x.id}"><span class="ic">${icon('door')}</span><span><b>${esc(x.alias)}</b><br><span class="small muted">${esc(x.address)} · ${esc(x.zone)}</span></span></button>`).join('')}
      <button class="option" role="radio" aria-checked="${sel === 'new'}" data-act="pickHome" data-id="new"><span class="ic">${icon('plus')}</span><span><b>Otra dirección</b></span></button></div>
    ${sel === 'new' ? `<form id="homeForm" data-submit="saveHome" class="card" style="margin-top:12px">
      <label class="field" style="margin-top:0"><span class="lbl">Nombre para reconocerla</span><input class="input" name="alias" value="Casa" maxlength="30"/></label>
      <label class="field"><span class="lbl">Dirección completa</span><input class="input" name="address" autocomplete="street-address" required placeholder="Calle, número, piso"/><span class="hint">Solo la verá quien viene a casa asignada durante el periodo de la visita confirmada.</span></label>
      <div class="row" style="gap:8px"><label class="field" style="width:120px"><span class="lbl">CP</span><input class="input" name="cp" inputmode="numeric" maxlength="5"/></label><label class="field grow"><span class="lbl">Barrio</span><select class="input" name="zoneId">${ZONES.map((z) => `<option value="${z.id}" ${z.id === b.zoneId ? 'selected' : ''}>${esc(z.name)} (${esc(z.city)})</option>`).join('')}</select></label></div>
      <label class="check"><input type="checkbox" name="lift" checked/> Hay ascensor</label>
      <label class="field"><span class="lbl">Mascotas</span><input class="input" name="pets" value="${esc(d.details.pets || '')}" placeholder="Ej.: un gato tranquilo"/></label>
      <label class="field"><span class="lbl">Instrucciones de acceso (opcional)</span><input class="input" name="access" placeholder="Ej.: portero automático, pulsar 3B"/><span class="hint">Se guardan aparte del chat. No escribas claves de alarma ni envíes fotos de llaves.</span></label>
      <label class="field"><span class="lbl">Notas (opcional)</span><textarea class="input" name="notes" placeholder="Algo que convenga saber"></textarea></label>
      <div id="homeErr"></div>
      <button class="btn primary block" style="margin-top:12px">Guardar esta dirección</button></form>` : h ? `<div class="card flat" style="margin-top:12px"><p class="small bold">Antes de confirmar, ${esc(m.firstName)} verá:</p><ul class="small" style="margin:6px 0 0;padding-left:20px"><li>Barrio: ${esc(h.zone)}</li><li>Ascensor: ${h.lift ? 'sí' : 'no'}</li><li>Mascotas: ${esc(h.pets || 'no hay')}</li><li>Productos: ${b.details?.products === 'profesional' ? 'los trae ella' : 'los pones tú'}</li><li>Desplazamiento estimado: todavía no disponible</li></ul><p class="small muted" style="margin-top:6px">No verá la dirección ni las instrucciones de acceso hasta que la visita esté confirmada.</p></div>` : ''}
  </div>`;
  return { title: 'Dónde', body, actionBar: bookingBar(b, m, `<button class="btn primary" data-act="homeNext" data-home="${esc(sel)}" ${sel === 'new' ? 'disabled' : ''}>Continuar</button>`) };
});
act('pickHome', (el) => { const b = booking(); b.homeId = el.dataset.id === 'new' ? null : el.dataset.id; if (el.dataset.id === 'new') b.homeId = 'new'; saveBooking(b); rerender(); });
act('saveHome', async (f, data) => {
  const b = booking();
  try {
    const r = await api('/homes', { method: 'POST', body: { ...data, lift: !!data.lift, products: b.details?.products, profileId: b.profileId } });
    b.homeId = r.home.id; saveBooking(b); toast('Dirección guardada'); rerender();
  } catch (e) {
    document.getElementById('homeErr').innerHTML = `<div class="note bad" role="alert" style="margin-top:12px">${icon('alert')}<div>${esc(e.message)}</div></div>`;
    if (e.data.field) f.querySelector(`[name="${e.data.field}"]`)?.setAttribute('aria-invalid', 'true');
  }
});
act('homeNext', (el) => { const b = booking(); if ((!b.homeId || b.homeId === 'new') && el.dataset.home !== 'new') { b.homeId = el.dataset.home; saveBooking(b); } if (!b.homeId || b.homeId === 'new') return toast('Elige o guarda una dirección'); navigate('/reservar/resumen'); });

// ───────── 16 · Revisar solicitud ─────────
route('/reservar/resumen', async () => {
  const b = booking();
  if (!b) { navigate('/buscar', { replace: true }); return { body: '' }; }
  if (!requireLogin('Entra para enviar tu solicitud')) return { body: '' };
  const [m, { homes }, { methods }, prof] = await Promise.all([bookingMatch(b), api('/homes'), api('/paymethods'), api(`/profiles/${b.profileId}`)]);
  // Resumen económico calculado en el servidor (mismas reglas que el cobro): nunca en el navegador.
  let qt = null, quoteErr = '';
  try { qt = await api('/quote', { method: 'POST', body: { profileId: b.profileId, spec: b.spec, tasks: b.tasks, promoCode: b.promoCode || undefined } }); }
  catch (e) { quoteErr = e.message; if (b.promoCode && e.status === 409) { quoteErr = `${e.message} Hemos quitado el código.`; delete b.promoCode; saveBooking(b); try { qt = await api('/quote', { method: 'POST', body: { profileId: b.profileId, spec: b.spec, tasks: b.tasks } }); } catch { qt = null; } } }
  const home = homes.find((h) => h.id === b.homeId);
  const ok = m.per.filter((x) => x.ok);
  const bad = m.per.filter((x) => !x.ok);
  const total = ok.reduce((a, x) => a + x.totalCents, 0);
  const isSeries = b.spec.type === 'weekly';
  const s0 = ok[0] || m.per[0];
  const removedCount = isSeries ? (b.spec.removed || []).length : 0;
  const pm = methods.find((x) => x.id === b.payMethodId) || methods[0];
  if (pm && !b.payMethodId) { b.payMethodId = pm.id; saveBooking(b); }
  const excludes = [...new Set(b.tasks.flatMap((t) => taskById(t)?.excludes || []))];
  const prios = b.priorities?.length ? b.priorities : [];
  const body = `<div class="pad section">
    ${bad.length ? `<div class="note warn" role="alert">${icon('alert')}<div><b>Ha cambiado ${bad.length === 1 ? 'una fecha' : `${bad.length} fechas`}.</b> ${bad.map((x) => `${esc(fmtSlot(x))}: ${esc(x.reasons.join('. '))}`).join('; ')}. Conservamos el resto.${isSeries ? ` <button class="link-btn" data-act="dropBad">Quitar ${bad.length === 1 ? 'esa fecha' : 'esas fechas'}</button>` : ''}</div></div>` : ''}
    <div class="card"><div class="row">${avatar(prof.profile, 52)}<div class="grow"><p class="h3">${esc(m.displayName)}</p><p class="small muted">${esc(m.zone?.label || '')}</p></div></div>
      <hr><div class="row between"><p class="bold">Tareas por prioridad</p><a class="small" href="/buscar/tareas?next=/reservar/resumen" data-act="editTasks">Editar</a></div>
      <p class="small">${esc(b.tasks.map((t) => taskById(t)?.name).join(', '))}</p>${prios.length ? `<ol class="small" style="margin:4px 0 0;padding-left:20px">${prios.map((p) => `<li>${esc(p)}</li>`).join('')}</ol>` : ''}
      <hr><div class="row between"><p class="bold">Dónde</p><a class="small" href="/reservar/hogar">Editar</a></div><p class="small">${esc(home?.alias || '')} · ${esc(home?.zone || '')}${home?.pets ? ` · ${esc(home.pets)}` : ''} · ${b.details?.products === 'profesional' ? 'Productos de quien viene a casa' : 'Productos del hogar'}</p>
      <hr><div class="row between"><p class="bold">Cuándo</p><a class="small" href="/buscar/cuando?next=/reservar/resumen" data-act="editWhen">Editar</a></div>
      ${isSeries ? `<p class="small">${esc(daysLabel(b.spec.days))} · ${fmtTime(s0.start)}–${fmtTime(s0.start + s0.dur)} · desde el ${esc(fmtDateLong(b.spec.startDate))}${b.spec.continuous ? ' · bloque renovable de 4 semanas' : ''}</p>${Object.entries(b.spec.overrides || {}).map(([dt, o]) => `<p class="small badge-warn">${esc(fmtDayNum(dt))}: de ${fmtTime(o.start)} a ${fmtTime(o.start + o.dur)} (cambio que has aceptado)</p>`).join('')}
        <details style="margin-top:6px" ${removedCount ? 'open' : ''}><summary class="bold small" style="cursor:pointer;min-height:44px;color:var(--frambuesa);display:flex;align-items:center">Ver las ${ok.length} visitas</summary><ul style="list-style:none;padding:0;margin:0">${m.per.map((x) => `<li class="row between" style="padding:6px 0;border-bottom:1px solid var(--linea)"><span class="small ${x.ok ? '' : 'muted'}">${esc(fmtSlot(x))}${isHoliday(x.date) ? ' <span class="chip warn xs">Festivo</span>' : ''}</span><span class="row"><span class="small num bold">${money(x.totalCents)}</span><button class="icon-btn" data-act="removeDate" data-date="${x.date}" aria-label="Quitar ${esc(fmtDayNum(x.date))}">${icon('close')}</button></span></li>`).join('')}</ul>${removedCount ? `<p class="small muted" style="margin-top:6px">Has quitado ${removedCount} ${removedCount === 1 ? 'fecha' : 'fechas'}. <button class="link-btn small" data-act="restoreDates">Recuperar</button></p>` : ''}</details>` : `<p class="small">${esc(fmtSlot(s0))}</p>`}
      <hr><p class="bold">Qué queda fuera</p><p class="small muted">${esc(excludes.join('; '))}.</p>
      <hr><p class="bold">Condiciones</p><p class="small">${esc(CONFIG.cancellation.text)} ${esc(qt?.answer?.text || `${m.firstName} tiene ${CONFIG.booking.requestExpiryHours} h para responder.`)}</p>
    </div>
    ${qt ? economicSummary(qt, { isSeries: isSeries || qt.totals.count > 1, firstName: m.firstName }) : `<div class="note warn" role="alert">${icon('alert')}<div>No hemos podido calcular el precio: ${esc(quoteErr)}. No se enviará nada hasta que lo veas.</div></div>`}
    <div class="card section"><div class="row between"><h2 class="h3">Pago</h2><a class="small" href="/reservar/pago">${pm ? 'Cambiar' : 'Elegir'}</a></div><p class="small" style="margin-top:4px">${pm ? `${esc(pm.label)} •••• ${pm.last4} · <span class="muted">simulado</span>` : 'Aún no has preparado un método de prueba.'}</p>
      <form data-submit="applyPromo" class="row" style="margin-top:8px;gap:8px"><label class="grow"><span class="sr-only">Código promocional</span><input name="code" placeholder="Código promocional" value="${esc(b.promoCode || '')}" autocomplete="off"/></label><button class="btn ghost">Aplicar</button></form></div>
  </div>`;
  const nowCents = qt?.authorize?.cents || 0;
  const main = pm ? `<button class="btn primary" data-act="sendRequest" data-total="${qt ? qt.totals.total : ''}" ${!ok.length || !qt ? 'disabled' : ''}>${nowCents ? `Autorizar ${money(nowCents)} y solicitar` : 'Solicitar · hoy no se retiene nada'}</button>` : `<a class="btn primary" href="/reservar/pago">Elegir método de pago</a>`;
  return { title: 'Revisa tu solicitud', body: body.replace(/<\/div>$/, `<button class="btn ghost block section" data-act="askFirst">${icon('chat')} Preguntar antes a ${esc(m.firstName)}</button></div>`), actionBar: bookingBar(b, m, main) };
});
act('removeDate', (el) => {
  const b = booking();
  if (b.spec.type !== 'weekly') return toast('Una visita puntual no se puede quitar: cambia la fecha.');
  b.spec.removed = [...new Set([...(b.spec.removed || []), el.dataset.date])];
  saveBooking(b);
  rerender().then(() => announce(document.getElementById('sumLine')?.textContent || ''));
});
act('applyPromo', (f, data) => { const b = booking(); b.promoCode = String(data.code || '').trim().toUpperCase() || undefined; saveBooking(b); rerender(); });
// Resumen económico de la pantalla 7: base, suplementos, gestión, descuentos, impuestos, total,
// lo que se autoriza ahora, cuándo se cobra y qué pasa si cancelas. Todo viene del servidor.
export function economicSummary(qt, { isSeries = false, firstName = 'quien viene a casa' } = {}) {
  const t = qt.totals, pv = qt.perVisit;
  const line = (l, v, cls = '') => `<tr class="${cls}"><td>${l}</td><td class="r num">${v}</td></tr>`;
  const per = [
    line(`Servicio · ${durLabel(pv.durMin)}${pv.rateCents ? ` × ${money(pv.rateCents)}/h` : ''}`, money(pv.base)),
    pv.supplement ? line('Suplementos', money(pv.supplement)) : '',
    pv.minTopUp ? line('Hasta el importe mínimo de reserva', money(pv.minTopUp)) : '',
    pv.fee ? line('Gastos de gestión de Chachat', money(pv.fee)) : '',
    pv.discount ? line(`Descuento${qt.promo ? ` (${esc(qt.promo.code)})` : ''}`, `−${money(pv.discount)}`) : '',
    pv.taxMode === 'added' && pv.taxCents ? line('Impuestos', money(pv.taxCents)) : '',
    line(isSeries ? 'Total de la primera visita' : 'Total', money(pv.total), 'bold'),
  ].join('');
  const nv = qt.nextVisit;
  const differs = nv && nv.total !== pv.total;
  const wk = (w) => `${w.count} ${w.count === 1 ? 'visita' : 'visitas'}`;
  const series = isSeries ? [
    nv ? line(differs ? `Siguientes visitas (gastos de gestión ${money(nv.fee)})` : 'Cada visita', money(nv.total)) : '',
    qt.weekly ? line(`Primera semana (${wk(qt.weekly)})`, money(qt.weekly.total)) : '',
    qt.laterWeek && qt.laterWeek.total !== qt.weekly?.total ? line(`Semanas siguientes (${wk(qt.laterWeek)})`, money(qt.laterWeek.total)) : '',
    line(`Servicios (${t.count} ${t.count === 1 ? 'visita' : 'visitas'})`, money(t.service)),
    t.fee ? line('Gastos de gestión en total', money(t.fee)) : '',
    line(`Total de las ${t.count} visitas`, money(t.total), 'bold'),
  ].join('') : '';
  return `<div class="card section" aria-live="polite"><h2 class="h3">${isSeries ? 'Tu primera visita' : 'Resumen económico'}</h2>
    <table class="table" style="margin-top:4px"><tbody>${per}</tbody></table>
    ${pv.taxMode !== 'added' && pv.includedTax ? `<p class="xs muted">Impuestos incluidos: ${money(pv.includedTax)}.</p>` : ''}
    ${qt.feeExplain ? `<p class="xs muted" style="margin-top:4px">${esc(qt.feeExplain)}</p>` : ''}
    ${series ? `<h2 class="h3" style="margin-top:12px">Todas las visitas</h2><table class="table" style="margin-top:4px"><tbody>${series}</tbody></table>${differs ? `<p class="xs muted">La primera visita con una persona lleva unos gastos de gestión algo mayores; a partir de la segunda son menores.</p>` : ''}` : ''}
    <p class="bold" id="sumLine" style="margin-top:10px">${t.count} ${t.count === 1 ? 'visita' : 'visitas'} · ${money(t.total)}</p>
    <hr><p class="bold">Cuánto se autoriza ahora</p><p class="small">${esc(qt.authorize.text)}</p>
    <p class="bold" style="margin-top:8px">Cuándo se cobra</p><p class="small">${esc(qt.captureText)}${qt.recurringText ? ` ${esc(qt.recurringText)}` : ''}</p>
    <p class="bold" style="margin-top:8px">Si cancelas</p><ul class="small" style="margin:4px 0 0;padding-left:18px">${qt.cancellation.map((x) => `<li>${esc(x.label)}</li>`).join('')}<li>Antes de que ${esc(firstName)} acepte: sin coste. Si cancela ${esc(firstName)}, recuperas todo.</li></ul>
    ${qt.tariff?.scenario === 'prueba' ? `<p class="xs muted" style="margin-top:8px">Tarifa de pruebas (versión ${qt.tariff.version}). Pendiente de aprobación comercial y jurídica: no se aplica a cobros reales.</p>` : ''}
  </div>`;
}
act('restoreDates', () => { const b = booking(); b.spec.removed = []; saveBooking(b); rerender(); });
act('dropBad', async () => { const b = booking(); const m = await bookingMatch(b); b.spec.removed = [...(b.spec.removed || []), ...m.per.filter((x) => !x.ok).map((x) => x.date)]; saveBooking(b); rerender(); });
act('editWhen', () => {
  const b = booking(); const d = draft();
  if (b.spec.type === 'weekly') { d.freq = 'weekly'; Object.assign(d.weekly, { startDate: b.spec.startDate, days: b.spec.days, start: b.spec.start, dur: b.spec.dur, removed: b.spec.removed || [], weeks: b.spec.weeks }); }
  else if (b.spec.type === 'once') { d.freq = 'once'; d.once = { date: b.spec.date, start: b.spec.start, dur: b.spec.dur }; }
  saveDraft(d);
  store.sset('ch.bookingEdit', 1);
  navigate('/buscar/cuando?next=/reservar/resumen');
});
act('editTasks', () => { const b = booking(); const d = draft(); d.tasks = b.tasks; d.priorities = b.priorities || []; saveDraft(d); store.sset('ch.bookingEdit', 1); navigate('/buscar/tareas?next=/reservar/resumen'); });
act('askFirst', async () => {
  const b = booking();
  const r = await api('/conversations', { method: 'POST', body: { profileId: b.profileId } });
  navigate(`/mensajes/${r.conversation.id}?propuesta=1`);
});
act('sendRequest', async (el) => {
  const b = booking();
  await busy(el, async () => {
    el.textContent = 'Comprobando disponibilidad…';
    try {
      const r = await api('/requests', { method: 'POST', body: { profileId: b.profileId, spec: b.spec, tasks: b.tasks, priorities: b.priorities, details: b.details, homeId: b.homeId, payMethodId: b.payMethodId, idempotencyKey: b.key, promoCode: b.promoCode || undefined, expectedTotal: el.dataset.total ? Number(el.dataset.total) : undefined } });
      if (r.paymentFailed || r.needsAction) toast(r.message);
      store.sdel('ch.booking');
      clearSearchCache();
      navigate(`/solicitudes/${r.request.id}`, { replace: true });
    } catch (e) {
      if (e.data?.offline) { toast('Sin conexión. Al reconectar consultaremos si tu solicitud llegó antes de reenviarla.'); return; }
      if (e.status === 409 && (e.data.conflicts || e.data.code === 'price_changed')) { toast(e.message); rerender(); return; }
      if (e.data?.step === 'pago') return navigate('/reservar/pago');
      if (e.data?.step === 'hogar') return navigate('/reservar/hogar');
      toast(e.message);
    }
  });
});
// Al volver a editar desde el resumen, aplicamos los cambios del borrador a la reserva.
window.addEventListener('popstate', syncBookingFromDraft);
export function syncBookingFromDraft() {
  if (!store.sget('ch.bookingEdit')) return;
  const b = booking(); if (!b) return;
  const d = draft();
  const s = specOf(d);
  if (s.type !== 'none' && !isFlexible(s)) b.spec = s;
  b.tasks = d.tasks; b.priorities = d.priorities;
  saveBooking(b);
  store.sdel('ch.bookingEdit');
}

// ───────── 17 · Método de pago ─────────
route('/reservar/pago', async ({ query }) => {
  const b = booking();
  if (!requireLogin('Entra para preparar el pago')) return { body: '' };
  const { methods } = await api('/paymethods');
  const m = b ? await bookingMatch(b) : null;
  const sel = b?.payMethodId || methods[0]?.id;
  const isSeries = b?.spec?.type === 'weekly';
  const first = m?.per.find((x) => x.ok);
  const body = `<div class="pad section">
    <h1>¿Cómo quieres pagar?</h1>
    <div style="margin-top:12px"><div class="option sel" style="display:block"><p class="row bold">${icon('lock')} Pagar en ${esc(CONFIG.brand.name)}</p><p class="small muted" style="margin-top:4px">Mediante ${esc(CONFIG.payments.provider)}. Esta versión no hace cargos reales.</p></div>
      <a class="option" href="#" data-act="askFirst" style="text-decoration:none;color:inherit"><span class="ic">${icon('chat')}</span><span><b>Hablar antes de reservar</b><br><span class="small muted">Abrimos el chat con tu propuesta guardada. No se envía nada hasta que lo pidas.</span></span></a>
      <div class="option" aria-disabled="true" style="opacity:.55"><span class="ic">${icon('euro')}</span><span><b>Pago directo al profesional</b><br><span class="small muted">Modalidad futura con condiciones y registros propios. Desactivada.</span></span></div></div>
    <div class="card section"><h2 class="h3">Así funciona el pago</h2><ol class="timeline" style="margin-top:12px">
      <li class="now"><span class="dotc"></span><div><b>Al enviar la solicitud: preautorización${first ? ` de ${money(first.totalCents)}` : ''}</b><p class="small muted">Tu banco retiene el importe de la ${isSeries ? 'primera visita' : 'visita'}. Retener no es cobrar: si ${esc(m?.firstName || 'quien viene a casa')} no acepta, la solicitud caduca o la retiras, se anula.</p></div></li>
      ${isSeries ? `<li><span class="dotc"></span><div><b>Antes de cada visita siguiente</b><p class="small muted">Se retiene su importe ${CONFIG.booking.authorizeBeforeHours} h antes. Nunca cobramos varias semanas por adelantado.</p></div></li>` : ''}
      <li><span class="dotc"></span><div><b>Después de la visita</b><p class="small muted">${esc(CONFIG.tariff?.captureText || 'Se cobra el importe de esa visita al terminar, salvo que abras una incidencia.')} Recibes el justificante de pago.</p></div></li></ol></div>
    <div class="section"><h2 class="h3">Método de prueba</h2>${methods.length ? `<div role="radiogroup" aria-label="Métodos guardados" style="margin-top:8px">${methods.map((x) => `<button class="option" role="radio" aria-checked="${x.id === sel}" data-act="pickPm" data-id="${x.id}"><span class="ic">${icon('lock')}</span><span><b>${esc(x.label)} •••• ${x.last4}</b><br><span class="small muted">${pmHint(x.last4)}</span></span></button>`).join('')}</div>` : ''}
      <form data-submit="savePm" class="card flat" style="margin-top:12px"><p class="bold">Añadir tarjeta de prueba</p><p class="small muted">No introduzcas datos reales. Elige un comportamiento para probar.</p>
        ${[['4242', 'Funciona normalmente'], ['3155', 'Pide una comprobación adicional'], ['0002', 'El banco la rechaza'], ['9995', 'Fondos insuficientes'], ['1117', 'El proveedor responde con retraso']].map(([v, l], i) => `<label class="check"><input type="radio" name="last4" value="${v}" ${i === 0 ? 'checked' : ''}/> <span>•••• ${v} · ${l}</span></label>`).join('')}
        <button class="btn secondary block" style="margin-top:8px">Guardar método de prueba</button></form></div>
  </div>`;
  const bar = b ? `<div class="sum"><span class="small muted">Se retendrá</span><span class="t">${first ? money(first.totalCents) : '—'}</span></div><div class="btns">${sel ? `<a class="btn primary" href="/reservar/resumen">Revisar el resumen</a>` : `<button class="btn primary" disabled>Guarda un método de prueba</button>`}</div>` : null;
  return { title: 'Pago', body, actionBar: bar };
});
const pmHint = (l4) => ({ '4242': 'Funciona normalmente', '3155': 'Pedirá una comprobación adicional', '0002': 'Será rechazada', '9995': 'Fondos insuficientes', '1117': 'Respuesta con retraso' })[l4] || '';
act('pickPm', (el) => { const b = booking(); if (b) { b.payMethodId = el.dataset.id; saveBooking(b); } rerender(); });
act('savePm', async (f, data) => { const r = await api('/paymethods', { method: 'POST', body: { last4: data.last4 } }); const b = booking(); if (b) { b.payMethodId = r.method.id; saveBooking(b); } toast('Método de prueba guardado. No se ha cobrado nada.'); rerender(); });

// ───────── 18 · Solicitud enviada ─────────
// Si la otra persona responde mientras miras la solicitud o la reserva, la pantalla se actualiza sola.
// Consulta el estado cada pocos segundos solo mientras sigues en esa pantalla y la pestaña está visible;
// si estás escribiendo en un campo no se repinta (avisa y lo verás al terminar).
const reqSig = (q) => [q.status, q.pendingWith, q.version?.v, (q.version?.slots || []).map((x) => x.status || '').join('')].join('|');
function watchRequest(id, sig) {
  const path = loc().pathname;
  let warned = false;
  const iv = setInterval(async () => {
    if (loc().pathname !== path) return clearInterval(iv);
    if (document.hidden || !navigator.onLine) return;
    try {
      const { request: q } = await api(`/requests/${id}`);
      if (reqSig(q) === sig) return;
      const a = document.activeElement;
      if (a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) && a.value) { if (!warned) { warned = true; toast('Hay novedades en esta solicitud. Se actualizará cuando termines.'); } return; }
      clearInterval(iv);
      announce(q.status === 'aceptada' ? 'Reserva confirmada' : 'La solicitud ha cambiado');
      rerender();
    } catch {}
  }, 4000);
}
route('/solicitudes/:id', async ({ params, query }) => {
  const r = await api(`/requests/${params.id}`);
  const q = r.request;
  if (q.role === 'pro') { navigate(`/profesional/solicitudes/${q.id}`, { replace: true }); return { body: '' }; }
  if (q.status === 'aceptada') { navigate(`/reservas/${q.id}`, { replace: true }); return { body: '' }; }
  const myHomes = q.status === 'contrapropuesta' && q.pendingWith === 'client' ? (await api(`/homes?profile=${encodeURIComponent(q.profile.id)}`)).homes : [];
  const name = q.profile.firstName;
  const exp = q.expiresAt;
  const hoursLeft = Math.max(0, Math.round((exp - nowMs()) / 3600000));
  const steps = [['Solicitud', 'done'], ['Aceptación', q.status === 'enviada' ? 'now' : ''], ['Preparación del pago', ''], ['Confirmación', '']];
  let head, extra = '';
  const pre = q.preauth;
  if (q.status === 'pendiente_pago' && pre?.status === 'requiere_accion') {
    head = `<h1>Tu banco pide una confirmación</h1><p class="small" style="margin-top:6px">La solicitud se enviará a ${esc(name)} en cuanto confirmes la preautorización de ${money(pre.amountCents)}. No es un cobro.</p>`;
    extra = `<div class="card section"><p class="small muted">Simulación de la autenticación bancaria (3D Secure). En el proveedor real se abre la ventana de tu banco; la reserva solo se confirma cuando el proveedor lo notifica, nunca por volver a esta página.</p><div class="stack" style="margin-top:10px"><button class="btn primary block" data-act="confirmBank" data-id="${q.id}" data-pay="${pre.id}">Confirmar en mi banco (simulado)</button><a class="btn ghost block" href="/reservar/pago">Usar otra tarjeta</a></div></div>`;
  } else if (q.status === 'pendiente_pago') {
    head = `<h1>Esperando la respuesta del banco</h1><p class="small" style="margin-top:6px">Estamos confirmando la preautorización de ${money(pre?.amountCents || q.version.slots[0].breakdown.total)}. La solicitud llegará a ${esc(name)} cuando el banco responda. No se ha cobrado nada.</p>`;
    extra = `<button class="btn secondary block section" data-act="reloadReq">Comprobar ahora</button>`;
  } else if (q.status === 'pago_fallido') {
    head = `<h1>Tu banco no ha autorizado el importe</h1><p class="small" style="margin-top:6px">${pre?.declineCode === 'insufficient_funds' ? 'Motivo: fondos insuficientes.' : 'El banco ha rechazado la operación.'} No se ha cobrado nada y ${esc(name)} todavía no ha recibido la solicitud.</p>`;
    extra = `<div class="card section"><p class="bold">Prueba con otro método</p><div role="radiogroup" style="margin-top:8px">${(r.methods || []).map((x) => `<button class="option" role="radio" aria-checked="false" data-act="retryPay" data-id="${q.id}" data-pm="${x.id}"><span class="ic">${icon('lock')}</span><span><b>${esc(x.label)} •••• ${x.last4}</b></span></button>`).join('')}</div><a class="btn ghost block" style="margin-top:8px" href="/reservar/pago">Añadir otro método de prueba</a></div>`;
  } else if (q.status === 'enviada') head = `<h1>Has enviado tu solicitud a ${esc(name)}</h1><p style="margin-top:6px"><span class="chip warn">Estamos esperando la respuesta de ${esc(name)}.</span> <span class="small muted">Tiene hasta el ${esc(fmtStamp(exp))} (${hoursLeft} h).</span></p>`;
  else if (q.status === 'contrapropuesta' && q.pendingWith === 'client') {
    const changed = q.version.slots.filter((s) => !q.previous?.slots.some((o) => o.date === s.date && o.start === s.start && o.dur === s.dur));
    const removed = (q.previous?.slots || []).filter((o) => !q.version.slots.some((s) => s.date === o.date));
    head = `<h1>${esc(name)} propone un cambio</h1><p class="small muted" style="margin-top:4px">Solo cambia lo resaltado. El resto se mantiene.</p>`;
    extra = `<div class="card section" style="border:2px solid var(--frambuesa)" aria-live="polite">${changed.map((s) => { const o = q.previous?.slots.find((x) => x.date === s.date); return `<p class="small"><b>${esc(fmtDayNum(s.date))}:</b> ${o ? `<s class="muted">${fmtTime(o.start)}–${fmtTime(o.start + o.dur)}</s> → ` : ''}<b>${fmtTime(s.start)}–${fmtTime(s.start + s.dur)}</b></p>`; }).join('')}${removed.map((o) => `<p class="small"><b>${esc(fmtDayNum(o.date))}:</b> <s>se quita</s></p>`).join('')}
      <p class="num" style="margin-top:8px">${q.version.slots.length} visitas · ${q.previous && q.previous.totalCents !== q.version.totalCents ? `<s class="muted">${money(q.previous.totalCents)}</s> → ` : ''}<b style="font-size:20px">${money(q.version.totalCents)}</b></p>${q.version.note ? `<p class="small muted">«${esc(q.version.note)}»</p>` : ''}
      ${!r.payMethod || !q.homeId ? `<p class="small" style="margin-top:8px">Antes de aceptar te pediremos ${!q.homeId ? 'la dirección' : ''}${!q.homeId && !r.payMethod ? ' y ' : ''}${!r.payMethod ? 'un método de pago de prueba' : ''}.</p>` : ''}
      ${myHomes.length > 1 ? `<label class="field"><span class="lbl">¿En qué casa?</span><select class="input big" data-acchome>${myHomes.map((h) => `<option value="${h.id}" ${h.id === q.homeId ? 'selected' : ''} ${h.covered ? '' : 'disabled'}>${esc(h.alias)} · ${h.covered ? esc(h.zone || '') : 'no trabaja en esa zona'}</option>`).join('')}</select></label>` : ''}
      <div class="stack" style="margin-top:12px"><button class="btn primary block" data-act="acceptCounter" data-id="${q.id}" data-v="${q.version.v}">Aceptar propuesta</button><a class="btn secondary block" href="/mensajes/${q.conversationId}">Volver a hablar</a><button class="btn ghost block" data-act="rejectReq" data-id="${q.id}">Rechazar</button></div></div>`;
  } else if (q.status === 'contrapropuesta') head = `<h1>Has propuesto un cambio</h1><p><span class="chip warn">Esperando a ${esc(name)}</span></p>`;
  else head = `<h1>Solicitud ${esc(statusText.request[q.status].toLowerCase())}</h1>${q.status === 'caducada' ? `<p class="small muted">${esc(name)} no respondió a tiempo. Hemos anulado la preautorización: no se ha cobrado nada.</p>` : ['rechazada', 'retirada'].includes(q.status) ? `<p class="small muted">Hemos anulado la preautorización: no se ha cobrado nada. Según tu banco, la retención puede tardar unos días en desaparecer del extracto.</p>` : ''}`;
  const alts = r.alternatives?.length ? `<div class="section"><h2 class="h3">Perfiles compatibles con los mismos datos</h2>${r.alternatives.map((c) => `<div style="margin-top:8px">${proCard(c, draft(), { compact: true })}</div>`).join('')}</div>` : '';
  const body = `<div class="pad section">${head}${extra}
    <ol class="timeline section">${steps.map(([l, st]) => `<li class="${st}"><span class="dotc">${st === 'done' ? icon('check', 'sm') : ''}</span><div><b>${l}</b></div></li>`).join('')}</ol>
    <div class="card">${q.version.slots.length === 1 ? `<p class="bold">${esc(fmtSlot(q.version.slots[0]))}</p>` : `<p class="bold">${q.version.slots.length} visitas · desde el ${esc(fmtDateLong(q.version.slots[0].date))}</p>`}<p class="small">${esc(q.tasks.map((t) => taskById(t)?.name).join(', '))} · ${esc(q.zone || '')}</p><p class="num bold" style="margin-top:6px">${money(q.version.totalCents)}${q.version.slots.length > 1 ? ' en total' : ''}</p>${pre ? `<p class="small" style="margin-top:4px">${pre.status === 'autorizado' ? `${money(pre.authorizedCents)} preautorizados. <b>No es un cobro</b>: se anula si no te aceptan.` : pre.status === 'anulado' ? 'Preautorización anulada. No se ha cobrado nada.' : esc(statusText.payment[pre.status] || pre.status)}</p>` : q.paymentPlan === 'retener_mas_tarde' ? `<p class="small" style="margin-top:4px">Hoy no se retiene nada: retendremos el importe ${CONFIG.booking.authorizeBeforeHours} h antes de la visita.</p>` : ''}</div>
    <div class="row section"><a class="btn secondary grow" href="/mensajes/${q.conversationId}">${icon('chat')} Escribir</a>${['enviada', 'contrapropuesta'].includes(q.status) ? `<button class="btn ghost" data-act="withdrawReq" data-id="${q.id}">Retirar solicitud</button>` : ''}</div>${alts}</div>`;
  return { title: 'Tu solicitud', body, backTo: '/reservas', mount: () => watchRequest(q.id, reqSig(q)) };
});
act('confirmBank', async (el) => { await busy(el, async () => { try { const r = await api(`/payments/${el.dataset.pay}/complete-check`, { method: 'POST' }); toast(r.payment.status === 'autorizado' ? 'Banco confirmado. Solicitud enviada.' : 'El banco aún no ha confirmado.'); } catch (e) { toast(e.message); } rerender(); }); });
act('reloadReq', () => rerender());
act('retryPay', async (el) => { await busy(el, async () => { try { const r = await api(`/requests/${el.dataset.id}/payment`, { method: 'POST', body: { payMethodId: el.dataset.pm } }); toast(r.paymentFailed ? 'El banco ha vuelto a rechazarla. No se ha cobrado nada.' : r.needsAction ? 'Tu banco pide una confirmación.' : 'Preautorización hecha. Solicitud enviada.'); } catch (e) { toast(e.message); } rerender(); }); });
act('withdrawReq', async (el) => { if (!await confirmDlg('¿Retirar la solicitud? Anularemos la preautorización: no se cobra nada.')) return; await api(`/requests/${el.dataset.id}/withdraw`, { method: 'POST' }); rerender(); });
act('acceptCounter', async (el) => {
  const r = await api(`/requests/${el.dataset.id}`);
  let homeId = document.querySelector('[data-acchome]')?.value || r.request.homeId, payMethodId = r.payMethod?.id;
  if (!homeId) { const { homes } = await api('/homes'); homeId = homes[0]?.id; }
  if (!payMethodId) { const { methods } = await api('/paymethods'); payMethodId = methods[0]?.id; }
  if (!homeId || !payMethodId) { store.sset('ch.booking', { profileId: r.request.profile.id, spec: { type: 'list', slots: r.request.version.slots }, tasks: r.request.tasks, priorities: r.request.priorities, zoneId: null, key: uidLocal() }); toast('Completa la dirección y el método de pago'); return navigate(homeId ? '/reservar/pago' : '/reservar/hogar'); }
  await busy(el, async () => {
    try { await api(`/requests/${el.dataset.id}/accept`, { method: 'POST', body: { version: Number(el.dataset.v), homeId, payMethodId } }); navigate(`/reservas/${el.dataset.id}`, { replace: true }); }
    catch (e) { toast(e.message); rerender(); }
  });
});

// ───────── 20 · Mis reservas ─────────
route('/reservas', async ({ query }) => {
  if (!S.me) return { title: 'Mis visitas', header: `<header class="appbar"><h1 style="margin-left:12px">Mis visitas</h1></header>`, body: `<div class="pad empty"><p class="big">Aquí encontrarás lo acordado</p><a class="btn primary" style="margin-top:16px" href="/acceso?motivo=${encodeURIComponent('Entra para ver tus reservas')}&next=/reservas">Entrar</a></div>` };
  let { bookings } = await api('/bookings');
  // Con varias viviendas, se puede mirar solo una. Todo lo de la pantalla (también los números) es de esa.
  const homes = [...new Set(bookings.map((b) => b.homeId).filter(Boolean))].length > 1 ? (await api('/homes')).homes.filter((h) => bookings.some((b) => b.homeId === h.id)) : [];
  const casa = homes.find((h) => h.id === query.casa) || null;
  if (casa) bookings = bookings.filter((b) => b.homeId === casa.id);
  const keep = casa ? `&casa=${casa.id}` : '';
  const conts = (await api('/continuity')).list.filter((c) => c.role === 'client');
  const { visits: uncovered } = await api('/client/uncovered');
  const tab = query.tab || (bookings.some((b) => b.tab === 'pendientes') && !bookings.some((b) => b.tab === 'proximas') ? 'pendientes' : 'proximas');
  const list = bookings.filter((b) => b.tab === tab);
  const word = (b) => {
    if (b.status === 'enviada') return `<span class="chip warn">${esc(b.profile.firstName)} debe responder</span>`;
    if (b.status === 'contrapropuesta') return b.pendingWith === 'client' ? '<span class="chip warn">Revisa la contrapropuesta</span>' : `<span class="chip warn">${esc(b.profile.firstName)} debe responder</span>`;
    if (b.payIssue) return '<span class="chip bad">Necesitamos que revises el pago</span>';
    if (b.toClose) return '<span class="chip warn">Confirma la visita</span>';
    if (b.status === 'aceptada' && b.pausedAhead && b.next) return `<span class="chip ok">Confirmada</span> <span class="chip warn">${b.pausedAhead} en pausa</span>`;
    if (b.status === 'aceptada' && b.pausedAhead) return '<span class="chip warn">En pausa</span>';
    if (b.status === 'aceptada' && b.next) return '<span class="chip ok">Confirmada</span>';
    return `<span class="chip line">${esc(b.status === 'aceptada' ? 'Terminada' : statusText.request[b.status])}</span>`;
  };
  // La próxima visita, primero y grande. Debajo, cada persona con su resumen.
  const nextB = bookings.filter((b) => b.status === 'aceptada' && b.next).sort((x, y) => (x.next.date + String(x.next.start).padStart(4, '0')).localeCompare(y.next.date + String(y.next.start).padStart(4, '0')))[0];
  const hero = tab === 'proximas' && nextB ? `<a class="card link section" href="/reservas/${nextB.id}" style="border:2px solid var(--marca)"><p class="xs bold" style="color:var(--marca)">${icon('target', 'sm')} Tu próxima visita</p><div class="row" style="margin-top:6px">${avatar(nextB.profile, 48)}<div class="grow"><p class="h3">${esc(cap(fmtDayNum(nextB.next.date)))} · ${fmtTime(nextB.next.start)}–${fmtTime(nextB.next.start + nextB.next.dur)}</p><p class="small">${esc(nextB.profile.displayName)} · ${esc(tasksText(nextB.tasks))}</p></div></div></a>` : '';
  const seriesLine = (b) => { if (b.kind !== 'series' || b.status !== 'aceptada') return ''; const left = b.visits.filter((v) => ['confirmada', 'en_curso'].includes(v.status)).length; const days = [...new Set(b.visits.map((v) => weekday(v.date)))].sort(); return `<p class="xs muted">Se repite: ${esc(days.map((d) => dayNameByIdx(d)).join(' y '))} · ${left ? `quedan ${left} ${left === 1 ? 'visita' : 'visitas'}` : 'sin visitas pendientes'}</p>`; };
  const cards = list.map((b) => {
    const v = b.next || b.visits[b.visits.length - 1] || b.version.slots[0];
    const href = b.status === 'aceptada' ? `/reservas/${b.id}` : `/solicitudes/${b.id}`;
    return `<article class="card" style="margin-top:12px"><a href="${href}" class="row" style="color:inherit;text-decoration:none">${avatar(b.profile, 48)}<div class="grow"><p class="bold">${esc(b.profile.displayName)}${b.kind === 'series' ? ` · <span class="small">serie de ${b.version.slots.length}</span>` : ''}</p><p class="small">${b.next ? 'Próxima: ' : ''}${esc(fmtSlot(v))}</p><p class="small muted">${esc(homes.find((h) => h.id === b.homeId)?.alias || b.zone || '')} · <span class="num">${money(b.version.totalCents)}</span></p></div>${icon('chev')}</a>
      ${seriesLine(b)}<div class="row wrap" style="margin-top:8px">${word(b)}</div>
      <div class="row wrap" style="margin-top:8px"><a class="btn soft sm" href="/mensajes/${b.conversationId}">Escribir</a><a class="btn soft sm" href="${href}">Consultar</a>${b.tab === 'historial' ? `<button class="btn soft sm" data-act="repeatBooking" data-id="${b.profile.id}" data-dur="${v.dur}" data-tasks="${b.tasks.join(',')}">Repetir</button>` : ''}${b.receipts.length ? `<a class="btn soft sm" href="/cuenta/pagos/${b.receipts[b.receipts.length - 1]}">Recibo</a>` : ''}</div></article>`;
  }).join('');
  const body = `<div class="pad" style="padding-top:12px"><div class="seg" role="tablist" aria-label="Reservas">${[['proximas', 'Próximas'], ['pendientes', 'Pendientes'], ['historial', 'Historial']].map(([k, l]) => `<a role="tab" href="/reservas?tab=${k}${keep}" aria-selected="${tab === k}" ${tab === k ? 'aria-current="page"' : ''}>${l} (${bookings.filter((b) => b.tab === k).length})</a>`).join('')}</div>
    ${homes.length ? `<nav class="plan-tabs" style="margin-top:12px" aria-label="Vivienda">${[{ id: null, alias: 'Todas' }, ...homes].map((h) => `<a class="plan-tab ${h.id === (casa?.id || null) ? 'on' : ''}" ${h.id === (casa?.id || null) ? 'aria-current="page"' : ''} href="/reservas?tab=${tab}${h.id ? `&casa=${h.id}` : ''}">${esc(h.alias)}</a>`).join('')}</nav>` : ''}${tab === 'historial' ? '' : uncoveredCards(casa ? uncovered.filter((v) => v.homeId === casa.id) : uncovered)}${hero}${cards || `<div class="empty"><p class="big">${tab === 'proximas' ? 'No tienes visitas próximas' : tab === 'pendientes' ? 'Nada pendiente' : 'Sin historial todavía'}</p><a class="btn secondary" href="/buscar" style="margin-top:12px">Buscar profesionales</a></div>`}
    ${conts.length ? `<div class="section"><h2 class="h3">Relaciones estables</h2>${conts.map((c) => `<a class="card link row" style="margin-top:8px" href="/continuidad/${c.id}">${avatar(c.profile, 40)}<span class="grow"><b>${esc(c.profile.displayName)}</b><br><span class="small muted">v${c.current} · ${c.status === 'pendiente_formalizacion' ? 'Pendiente de formalización' : 'En revisión'}</span></span>${icon('chev')}</a>`).join('')}</div>` : ''}</div>`;
  return { title: 'Mis visitas', header: `<header class="appbar"><h1 style="margin-left:12px">Mis visitas</h1><a class="icon-btn" href="/avisos" aria-label="Avisos">${icon('bell')}${S.me.unreadNotifs ? `<span class="dot">${S.me.unreadNotifs}</span>` : ''}</a></header>`, body };
});
act('repeatBooking', (el) => {
  const d = draft();
  d.repeatWith = el.dataset.id; d.tasks = el.dataset.tasks.split(','); d.freq = 'once'; d.once = { date: null, start: null, dur: Number(el.dataset.dur) };
  saveDraft(d); navigate('/buscar/cuando?next=' + encodeURIComponent(`/p/${el.dataset.id}`));
});

// ───────── 21 · Visita y serie (compartido con el profesional) ─────────
export async function bookingDetail(id, roleHint) {
  const r = await api(`/requests/${id}`);
  const q = r.request;
  const isPro = q.role === 'pro';
  const who = isPro ? q.clientName : q.profile.displayName;
  const upcoming = q.visits.filter((v) => ['confirmada', 'en_curso', 'pendiente_cierre'].includes(v.status));
  const next = upcoming[0];
  const pendingChanges = r.changes.filter((c) => c.status === 'pendiente');
  const amount = (v) => (isPro ? v.proCents : v.totalCents);
  const changeCards = pendingChanges.map((ch) => {
    const mine = ch.proposedBy === q.role;
    return `<div class="card section" style="border:2px solid var(--ambar)"><p class="bold">${mine ? 'Has propuesto un cambio' : `${esc(ch.proposedBy === 'client' ? q.clientName : q.profile.firstName)} propone un cambio`}</p>${ch.items.map((it) => `<p class="small">${esc(fmtDayNum(it.from.date))}: <s class="muted">${fmtTime(it.from.start)}–${fmtTime(it.from.start + it.from.dur)}</s> → <b>${it.to.date !== it.from.date ? esc(fmtDayNum(it.to.date)) + ' ' : ''}${fmtTime(it.to.start)}–${fmtTime(it.to.start + it.to.dur)}</b></p>`).join('')}${ch.afterCents !== ch.beforeCents ? `<p class="small num">Importe: <s>${money(ch.beforeCents)}</s> → <b>${money(ch.afterCents)}</b></p>` : ''}<p class="xs muted">La cita original se mantiene hasta que ambas partes acepten.</p>
      ${mine ? `<button class="btn ghost sm" data-act="changeRespond" data-id="${ch.id}" data-w="1">Retirar propuesta</button>` : `<div class="row" style="margin-top:8px"><button class="btn primary sm grow" data-act="changeRespond" data-id="${ch.id}" data-a="1">Aceptar cambio</button><button class="btn secondary sm grow" data-act="changeRespond" data-id="${ch.id}">Rechazar</button></div>`}</div>`;
  }).join('');
  const payIssue = r.payments.find((p) => ['requiere_accion', 'fallido'].includes(p.status) || p.checking);
  const payBlock = !isPro && payIssue ? `<div class="note ${payIssue.status === 'fallido' ? 'bad' : 'warn'} section" role="alert">${icon('alert')}<div>${payIssue.checking ? `<b>Estamos comprobando el pago.</b> No lo repitas: te avisaremos con el resultado. <button class="link-btn" data-act="reload">Consultar ahora</button>` : payIssue.status === 'fallido' ? `<b>El pago ha fallado. No se ha cobrado nada.</b> Cambia de método para reservar el importe.` : `<b>Necesitamos que revises el pago.</b> Falta una comprobación adicional.`}
    ${!payIssue.checking ? `<div class="row wrap" style="margin-top:8px">${payIssue.status === 'requiere_accion' && payIssue.methodMasked ? `<button class="btn primary sm" data-act="completeCheck" data-id="${payIssue.id}">Pagar ${money(payIssue.amountCents)}</button>` : ''}<button class="btn secondary sm" data-act="changePm" data-id="${payIssue.id}">Cambiar método</button></div>` : ''}</div></div>` : '';
  const series = q.kind === 'series';
  const visitList = q.visits.map((v) => `<li class="row between" style="padding:8px 0;border-bottom:1px solid var(--linea)"><a href="/visitas/${v.id}" class="grow" style="color:inherit;text-decoration:none"><span class="small ${['cancelada', 'pausada'].includes(v.status) ? 'muted' : ''}" style="${v.status === 'cancelada' ? 'text-decoration:line-through' : ''}">${esc(fmtSlot(v))}</span><br><span class="xs">${esc(statusText.visit[v.status])}${v.payment ? ` · ${esc(statusText.payment[v.payment.status])}` : ''}${v.pendingChange ? ' · cambio pendiente' : ''}</span></a><span class="small bold num">${money(amount(v))}</span>${!isPro && v.status === 'confirmada' ? `<input type="checkbox" class="sel-visit" value="${v.id}" aria-label="Seleccionar ${esc(fmtDayNum(v.date))}" style="width:24px;height:24px;margin-left:8px;accent-color:var(--frambuesa)"/>` : ''}</li>`).join('');
  const confirmedCount = q.visits.filter((v) => !['cancelada', 'pausada'].includes(v.status)).length;
  const pausedAhead = q.visits.filter((v) => v.status === 'pausada' && localToMs(v.date, v.start) > nowMs());
  const pausedBlock = series && pausedAhead.length && q.status === 'aceptada' ? `<div class="card section" style="border:2px solid var(--ambar)"><p class="bold">${icon('pause')} ${pausedAhead.length === 1 ? 'Hay 1 visita en pausa' : `Hay ${pausedAhead.length} visitas en pausa`}</p><p class="small">${pausedAhead.length === 1 ? esc(fmtDayNum(pausedAhead[0].date)) : `Del ${esc(fmtDayNum(pausedAhead[0].date).toLowerCase())} al ${esc(fmtDayNum(pausedAhead.at(-1).date).toLowerCase())}`}. No se cobra nada por ellas${isPro ? ' y ese tiempo está libre en tu agenda' : ''}.</p>${upcoming.length ? '<p class="xs muted">Las demás fechas siguen como estaban.</p>' : ''}<button class="btn primary block" style="margin-top:8px" data-act="resumeSeries" data-req="${q.id}">Reanudar visitas</button></div>` : '';
  const totalActive = q.visits.filter((v) => !['cancelada', 'pausada'].includes(v.status)).reduce((a, v) => a + amount(v), 0);
  const body = `<div class="pad section">
    <a class="list-item" href="/relacion/${encodeURIComponent(q.relationId)}" style="margin-bottom:8px">${icon(isPro ? 'home' : 'user')}<span class="grow"><b>${esc(isPro ? `Casa de ${who.split(' ')[0]}` : `Con ${q.profile.firstName}`)}</b><br><span class="xs muted">Todas vuestras visitas, el chat y ${isPro ? 'lo acordado' : 'las visitas habituales'}</span></span>${icon('chev', 'sm')}</a>
    ${q.payPlan !== 'visita' ? `<p class="small" style="margin-bottom:8px">Pago: <b>${esc(q.payPlanText)}</b></p>` : ''}
    <div class="card"><div class="row">${isPro ? avatar({ displayName: who, hue: 200 }, 52) : avatar(q.profile, 52)}<div class="grow"><p class="xs muted bold">${isPro ? 'Hogar' : 'Quién viene'}</p><p class="h3">${esc(who)}</p></div><a class="btn soft sm" href="/mensajes/${q.conversationId}">Escribir</a></div>
      <hr><p class="xs muted bold">Cuándo</p><p class="bold">${next ? esc(fmtSlot(next)) : q.visits.length ? 'Sin visitas próximas' : esc(fmtSlot(q.version.slots[0]))}</p>${series ? `<p class="small muted">Serie de ${q.version.slots.length} visitas${confirmedCount !== q.version.slots.length ? ` · ${confirmedCount} activas` : ''}</p>` : ''}
      <hr><p class="xs muted bold">Qué hemos acordado</p><p class="small">${esc(q.tasks.map((t) => taskById(t)?.name).join(', '))} · ${esc(q.zone || '')}</p><p class="num"><b style="font-size:18px">${money(totalActive)}</b> <span class="small muted">${isPro ? 'que recibirás' : `en total · ${series ? 'cada visita se paga por separado' : 'se paga al terminar'}`}</span></p><p class="xs muted">Acuerdo versión ${q.version.v} · ${esc(statusText.request[q.status])}</p></div>
    ${payBlock}${changeCards}
    ${q.priorities?.length ? `<div class="section"><h2 class="h3">Prioridades</h2><ol class="small" style="padding-left:20px;margin:6px 0 0">${q.priorities.map((p) => `<li>${esc(p)}</li>`).join('')}</ol></div>` : ''}
    ${r.home ? `<div class="section"><h2 class="h3">Hogar</h2><p class="small">${r.home.address ? `${esc(r.home.address)} · ` : ''}${esc(r.home.zone || '')} · Ascensor: ${r.home.lift ? 'sí' : 'no'} · Mascotas: ${esc(r.home.pets || 'no')}</p>${r.home.addressVisible === false ? `<p class="xs muted">${esc(r.home.addressHint)}</p>` : ''}${r.home.access && isPro ? `<p class="small"><b>Acceso:</b> ${esc(r.home.access)}</p>` : ''}</div>` : ''}
    ${pausedBlock}
    <div class="section"><h2 class="h3">${series ? 'Calendario de visitas' : 'Visita'}</h2><ul style="list-style:none;padding:0;margin:6px 0 0">${visitList}</ul>
      ${!isPro && upcoming.length && q.status === 'aceptada' ? `<div class="stack" style="margin-top:12px"><button class="btn secondary block" data-act="changeVisit" data-req="${q.id}">Cambiar esta visita</button>${series ? `<button class="btn secondary block" data-act="pauseSeries" data-req="${q.id}">${icon('pause')} Pausar visitas</button><button class="btn danger block" data-act="cancelDates" data-req="${q.id}" data-mode="end">Terminar la serie</button>` : `<button class="btn danger block" data-act="cancelDates" data-req="${q.id}" data-mode="end">Cancelar visita</button>`}</div><p class="xs muted" style="margin-top:6px">Marca las visitas en la lista para cambiar o cancelar solo esas. Pausar no tiene coste mientras la fecha no esté dentro del plazo de cancelación.</p>` : ''}
      ${isPro && upcoming.length ? `<div class="stack" style="margin-top:12px"><button class="btn secondary block" data-act="changeVisitPro" data-req="${q.id}">Proponer cambio de horario</button>${series ? `<button class="btn secondary block" data-act="pauseSeries" data-req="${q.id}">${icon('pause')} Pausar visitas</button>` : ''}<button class="btn danger block" data-act="cancelDatesPro" data-req="${q.id}">No puedo ir a una visita</button></div>` : ''}
    </div>
    ${!isPro && r.review.eligible ? `<a class="btn primary block section" href="/visitas/${q.visits.find((v) => v.status === 'completada').id}/cierre">Valorar a ${esc(q.profile.firstName)}</a>` : ''}
    ${!isPro && r.review.done ? `<p class="small muted section">Ya has publicado tu opinión. ${esc(r.review.rule)}${r.review.updatable ? ` <a href="/visitas/${q.visits.filter((v) => v.status === 'completada').at(-1).id}/cierre?actualizar=1">Actualizar mi opinión</a>` : ''}</p>` : ''}
    <div class="section"><h2 class="h3">Pago</h2>${r.payments.length ? r.payments.map((p) => `<p class="small">${esc(fmtDayNum(q.visits.find((v) => v.id === p.visitId)?.date || ''))}: <b>${esc(statusText.payment[p.status])}</b> · reservado ${money(p.authorizedCents)} · cobrado ${money(p.capturedCents)}${p.refundedCents ? ` · reembolsado ${money(p.refundedCents)}` : ''}${p.receiptId && !isPro ? ` · <a href="/cuenta/pagos/${p.receiptId}">Recibo</a>` : ''}</p>`).join('') : '<p class="small muted">Aún no se ha reservado ningún importe.</p>'}</div>
    <div class="section"><h2 class="h3">Cronología</h2><ul class="timeline" style="margin-top:8px">${q.history.map((h) => `<li class="done"><span class="dotc">${icon('check', 'sm')}</span><div><b class="small">${esc(statusText.request[h.status] || h.status)}</b><p class="xs muted">${esc(fmtStamp(h.at))} · ${esc(h.by === 'client' ? q.clientName : h.by === 'pro' ? q.profile.firstName : h.by)}${h.note ? ` · ${esc(h.note)}` : ''}</p></div></li>`).join('')}</ul></div>
    <a class="btn ghost block" href="/ayuda/nueva?solicitud=${q.id}">${icon('help')} Necesito ayuda</a>
  </div>`;
  return { r, q, body };
}
route('/reservas/:id', async ({ params }) => {
  const { q, body } = await bookingDetail(params.id);
  if (q.role === 'pro') { navigate(`/profesional/solicitudes/${q.id}`, { replace: true }); return { body: '' }; }
  if (q.status !== 'aceptada') { navigate(`/solicitudes/${q.id}`, { replace: true }); return { body: '' }; }
  return { title: 'Tu reserva', body, backTo: '/reservas', mount: () => watchRequest(q.id, reqSig(q)) };
});
const selectedVisits = () => [...document.querySelectorAll('.sel-visit:checked')].map((x) => x.value);
act('changeRespond', async (el) => {
  try { await api(`/changes/${el.dataset.id}/respond`, { method: 'POST', body: el.dataset.w ? { withdraw: true } : { accept: !!el.dataset.a } }); toast(el.dataset.a ? 'Cambio aceptado' : el.dataset.w ? 'Propuesta retirada' : 'Cambio rechazado: se mantiene la hora original'); }
  catch (e) { toast(e.message); }
  rerender();
});
export function changePanel(reqId, visits, role) {
  const sel = role === 'client' ? selectedVisits() : [];
  const opts = visits.filter((v) => v.status === 'confirmada');
  const p = panel(`<h2>Cambiar horario</h2><p class="small muted">La cita original se mantiene hasta que la otra parte acepte y comprobemos la disponibilidad.</p>
    <form data-c>${opts.length > 1 ? `<fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">¿Qué visitas quieres cambiar?</legend><div class="chips"><label class="chip-opt"><input type="radio" name="scope" value="una" checked/> Solo esta</label><label class="chip-opt"><input type="radio" name="scope" value="siguientes"/> Esta y las siguientes</label><label class="chip-opt"><input type="radio" name="scope" value="todas"/> Toda la serie</label></div></fieldset>` : ''}<fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">Visitas afectadas</legend>${opts.map((v) => `<label class="check" style="min-height:40px;padding:4px 0"><input type="checkbox" name="v" value="${v.id}" ${sel.includes(v.id) || (!sel.length && v === opts[0]) ? 'checked' : ''}/> ${esc(fmtSlot(v))}</label>`).join('')}</fieldset>
    <div class="row" style="gap:8px"><label class="field grow"><span class="lbl">Nueva hora de inicio</span><input class="input" type="time" step="1800" name="start" value="${fmtTime(opts[0]?.start || 600)}" required/></label><label class="field grow"><span class="lbl">Nueva fecha (solo una visita)</span><input class="input" type="date" name="date"/></label></div>
    <div id="chPrev" aria-live="polite" style="margin-top:12px"></div>
    <div class="row" style="margin-top:12px"><button type="button" class="btn secondary grow" data-x="prev">Ver cómo queda</button><button class="btn primary grow">Enviar propuesta</button></div></form>`, { label: 'Cambiar horario' });
  const f = p.el.querySelector('form');
  // Alcance: marca las fechas a partir de la primera elegida. Las visitas ya pasadas nunca cambian.
  f.querySelectorAll('[name=scope]').forEach((r) => r.addEventListener('change', () => {
    const boxes = [...f.querySelectorAll('[name=v]')];
    const first = Math.max(0, boxes.findIndex((b) => b.checked));
    boxes.forEach((b, i) => { b.checked = r.value === 'todas' ? true : r.value === 'siguientes' ? i >= first : i === first; });
    const d = f.querySelector('[name=date]'); if (d) { d.disabled = r.value !== 'una'; if (d.disabled) d.value = ''; }
  }));
  const body = (preview) => { const fd = new FormData(f); const [h, m] = fd.get('start').split(':').map(Number); return { visitIds: fd.getAll('v'), start: h * 60 + m, date: fd.get('date') || undefined, preview }; };
  p.el.querySelector('[data-x="prev"]').onclick = async () => {
    try { const r = await api('/changes', { method: 'POST', body: body(true) }); document.getElementById('chPrev').innerHTML = `<div class="card flat"><p class="small bold">Fechas afectadas (${r.preview.items.length})</p>${r.preview.items.map((it) => `<p class="small">${esc(fmtDayNum(it.from.date))}: ${fmtTime(it.from.start)} → <b>${fmtTime(it.to.start)}</b> ${it.ok ? '<span class="badge-ok">libre</span>' : `<span class="badge-bad">${esc(it.reasons.join('. '))}</span>`}</p>`).join('')}<p class="small num">Presupuesto: ${money(r.preview.beforeCents)} → <b>${money(r.preview.afterCents)}</b></p></div>`; }
    catch (e) { toast(e.message); }
  };
  f.onsubmit = async (e) => { e.preventDefault(); try { await api('/changes', { method: 'POST', body: body(false) }); p.close(); toast('Propuesta enviada. La cita original se mantiene hasta que acepten.'); rerender(); } catch (err) { document.getElementById('chPrev').innerHTML = `<div class="note bad" role="alert">${icon('alert')}<div>${esc(err.message)}</div></div>`; } };
}
act('changeVisit', async (el) => { const r = await api(`/requests/${el.dataset.req}`); changePanel(el.dataset.req, r.request.visits, 'client'); });
act('changeVisitPro', async (el) => { const r = await api(`/requests/${el.dataset.req}`); changePanel(el.dataset.req, r.request.visits, 'pro'); });
export async function cancelPanel(reqId, role, mode, preselect = null) {
  const r = await api(`/requests/${reqId}`);
  const opts = r.request.visits.filter((v) => v.status === 'confirmada');
  let sel = preselect || (role === 'client' ? selectedVisits() : []);
  if (mode === 'end') sel = opts.map((v) => v.id);
  if (!sel.length) sel = [opts[0]?.id];
  const p = panel(`<h2>${mode === 'end' ? (opts.length > 1 ? 'Terminar la serie' : 'Cancelar visita') : role === 'pro' ? 'No puedo ir' : 'Pausar próximas fechas'}</h2>
    <form data-x><fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">Fechas afectadas</legend>${opts.map((v) => `<label class="check" style="min-height:40px;padding:4px 0"><input type="checkbox" name="v" value="${v.id}" ${sel.includes(v.id) ? 'checked' : ''}/> ${esc(fmtSlot(v))}</label>`).join('')}</fieldset>
    <div id="cxPrev" aria-live="polite"></div>
    ${role === 'client' ? `<label class="check" style="margin-top:8px"><input type="checkbox" name="justified"/> <span class="small">Tengo una causa justificada (enfermedad grave, urgencia familiar…) y quiero que el equipo lo revise. Se cancela igual; si se acepta, te devolvemos el coste.</span></label>` : ''}
    <div class="stack" style="margin-top:12px"><button class="btn danger block" data-x="confirm" disabled>Confirmar cancelación</button>
      <button type="button" class="btn secondary block" data-x="keep">Mantener reserva</button>
      ${role === 'client' ? `<button type="button" class="btn ghost block" data-x="change">Cambiar fecha en su lugar</button>` : ''}</div></form>`, { label: 'Cancelar fechas' });
  const f = p.el.querySelector('form');
  const btn = f.querySelector('[data-x="confirm"]');
  f.querySelector('[data-x="keep"]').onclick = () => p.close();
  const ch = f.querySelector('[data-x="change"]'); if (ch) ch.onclick = () => { p.close(); actions.changeVisit?.({ dataset: { req: reqId } }); };
  let last = null;
  const row = (l, v) => `<tr><td>${l}</td><td class="r num">${v}</td></tr>`;
  const prev = async () => {
    const fd = new FormData(f);
    const ids = fd.getAll('v');
    if (!ids.length) { document.getElementById('cxPrev').innerHTML = '<p class="small muted">Elige al menos una fecha.</p>'; btn.disabled = true; return; }
    const res = await api(`/requests/${reqId}/cancel-dates`, { method: 'POST', body: { visitIds: ids, preview: true, justifiedReview: !!fd.get('justified') } });
    const pv = last = res.preview;
    document.getElementById('cxPrev').innerHTML = `<div class="card flat">${pv.lines.map((l) => `<p class="bold small">${esc(fmtSlot(l))} · faltan ${String(l.hoursBefore).replace('.', ',')} h</p><table class="table"><tbody>
        ${row('Importe de la visita', money(l.totalCents))}
        ${l.heldCents ? row('Preautorizado ahora', money(l.heldCents)) : ''}${l.chargedCents ? row('Ya cobrado', money(l.chargedCents)) : ''}
        ${row(role === 'pro' ? 'Coste para el cliente' : `Coste de cancelación${l.pct ? ` (${l.pct} % del servicio)` : ''}`, money(l.chargeCents))}
        ${l.proCompensationCents ? row('Compensación para quien viene a casa', money(l.proCompensationCents)) : ''}
        ${l.releaseCents ? row('Se libera de la retención', money(l.releaseCents)) : ''}${l.refundCents ? row('Se te devuelve', money(l.refundCents)) : ''}
      </tbody></table><p class="xs muted">${esc(l.rule)}. ${esc(l.returnText || '')}${l.method ? ` Método: ${esc(l.method)}.` : ''}</p>`).join('<hr>')}
      <p class="small num" style="margin-top:6px">${pv.feeCents ? `Total a pagar por cancelar: <b>${money(pv.feeCents)}</b>. Los gastos de gestión se devuelven.` : '<b>Sin coste.</b>'}</p>
      <p class="small num">Quedan ${pv.remainingCount} ${pv.remainingCount === 1 ? 'visita' : 'visitas'} · ${money(pv.remainingCents)}</p>
      ${role === 'pro' ? '<p class="small">El hogar recupera todo y le ofreceremos buscar otra fecha contigo u otra persona. Avisar con tiempo le ayuda a organizarse.</p>' : ''}</div>`;
    btn.disabled = false; btn.textContent = pv.feeCents ? `Confirmar cancelación · ${money(pv.feeCents)}` : 'Confirmar cancelación sin coste';
  };
  f.addEventListener('change', prev); prev();
  f.onsubmit = async (e) => {
    e.preventDefault();
    const fd = new FormData(f);
    try {
      const res = await api(`/requests/${reqId}/cancel-dates`, { method: 'POST', body: { visitIds: fd.getAll('v'), pause: mode === 'pause', justifiedReview: !!fd.get('justified'), expectedFee: last?.feeCents } });
      p.close();
      toast(res.reviewOpened ? 'Cancelada. El equipo revisará tu causa y te responderá.' : 'Hecho. Hemos avisado a la otra parte.');
      rerender();
    } catch (err) { toast(err.message); if (err.data?.preview) prev(); }
  };
}
// Pausar y reanudar una serie: sin coste, el hueco queda libre y se puede reanudar cuando se quiera.
export async function pausePanel(reqId) {
  const today = localParts(nowMs()).date;
  const p = panel(`<h2>Pausar visitas</h2>
    <p class="small muted">Pausar no es cancelar: no se cobra nada, la serie se mantiene y la podéis reanudar cuando queráis, con el mismo precio.</p>
    <form data-x>
      <label class="field"><span class="lbl">Desde</span><input type="date" name="from" value="${today}" min="${today}" required/></label>
      <fieldset class="field" style="border:0;padding:0;margin-top:8px"><legend class="lbl" style="font-weight:700">¿Hasta cuándo?</legend>
        <label class="check" style="min-height:40px"><input type="radio" name="mode" value="open" checked/> Hasta que la reanudemos</label>
        <label class="check" style="min-height:40px"><input type="radio" name="mode" value="until"/> Hasta una fecha (después sigue sola)</label>
        <input type="date" name="until" min="${today}" hidden aria-label="Último día de la pausa"/></fieldset>
      <label class="field" style="margin-top:8px"><span class="lbl">Motivo (opcional)</span><input name="reason" maxlength="200" placeholder="Vacaciones, obras…"/></label>
      <div id="psPrev" aria-live="polite" style="margin-top:8px"></div>
      <div class="stack" style="margin-top:12px"><button class="btn primary block" data-x="confirm" disabled>Pausar</button><button type="button" class="btn secondary block" data-x="keep">No pausar</button></div>
    </form>`, { label: 'Pausar visitas' });
  const f = p.el.querySelector('form');
  const btn = f.querySelector('[data-x="confirm"]');
  f.querySelector('[data-x="keep"]').onclick = () => p.close();
  const body = (preview) => { const fd = new FormData(f); return { from: fd.get('from'), until: fd.get('mode') === 'until' ? fd.get('until') || null : null, reason: fd.get('reason') || null, preview }; };
  const prev = async () => {
    f.until.hidden = f.mode.value !== 'until';
    if (f.mode.value === 'until' && !f.until.value) { document.getElementById('psPrev').innerHTML = '<p class="small muted">Elige el último día de la pausa.</p>'; btn.disabled = true; return; }
    try {
      const { preview: pv } = await api(`/requests/${reqId}/pause`, { method: 'POST', body: body(true) });
      document.getElementById('psPrev').innerHTML = `<div class="card flat">${pv.pause.length ? `<p class="small bold">Se pausan ${pv.pause.length === 1 ? '1 visita' : `${pv.pause.length} visitas`}</p>${pv.pause.map((x) => `<p class="small">${esc(fmtSlot(x))}${x.releaseCents ? ` · se libera la retención de ${money(x.releaseCents)}` : ''}</p>`).join('')}` : '<p class="small">No hay visitas que se puedan pausar en esas fechas.</p>'}
        ${pv.keep.length ? `<hr><p class="small bold">Siguen en pie</p>${pv.keep.map((x) => `<p class="small">${esc(fmtSlot(x))}</p><p class="xs muted">${esc(x.reason)}</p>`).join('')}` : ''}
        ${pv.pause.length ? '<p class="small" style="margin-top:6px"><b>Sin coste.</b> Avisaremos a la otra parte.</p>' : ''}</div>`;
      btn.disabled = !pv.pause.length;
      btn.textContent = pv.pause.length ? `Pausar ${pv.pause.length === 1 ? '1 visita' : `${pv.pause.length} visitas`}` : 'Pausar';
    } catch (e) { document.getElementById('psPrev').innerHTML = `<div class="note bad" role="alert">${icon('alert')}<div>${esc(e.message)}</div></div>`; btn.disabled = true; }
  };
  f.addEventListener('change', prev); prev();
  f.onsubmit = async (e) => {
    e.preventDefault();
    try { const r = await api(`/requests/${reqId}/pause`, { method: 'POST', body: body(false) }); p.close(); toast(`${r.paused.length === 1 ? 'Visita pausada' : `${r.paused.length} visitas pausadas`}. No se cobra nada.`); rerender(); }
    catch (err) { toast(err.message); prev(); }
  };
}
export async function resumePanel(reqId) {
  let pv;
  try { pv = (await api(`/requests/${reqId}/resume`, { method: 'POST', body: { preview: true } })).preview; } catch (e) { toast(e.message); return; }
  const p = panel(`<h2>Reanudar visitas</h2>
    ${pv.resume.length ? `<p class="small bold">Vuelven ${pv.resume.length === 1 ? '1 visita' : `${pv.resume.length} visitas`}</p>${pv.resume.map((x) => `<p class="small">${esc(fmtSlot(x))}</p>`).join('')}<p class="xs muted">Con el mismo precio que acordasteis. El importe se reserva unos días antes de cada visita, como siempre.</p>` : ''}
    ${pv.conflicts.length ? `<div class="note warn" style="margin-top:8px">${icon('alert')}<div><b>${pv.conflicts.length === 1 ? 'Esta fecha ya no está libre' : 'Estas fechas ya no están libres'}</b>${pv.conflicts.map((x) => `<p class="small">${esc(fmtSlot(x))}: ${esc(x.reasons.join('. '))}</p>`).join('')}<p class="xs">Siguen en pausa. Podéis proponer otro horario o cancelarlas sin coste.</p></div></div>` : ''}
    <div class="stack" style="margin-top:12px">${pv.resume.length ? `<button class="btn primary block" data-x="ok">Reanudar ${pv.resume.length === 1 ? '1 visita' : `${pv.resume.length} visitas`}</button>` : ''}<button class="btn secondary block" data-x="close">${pv.resume.length ? 'Ahora no' : 'Cerrar'}</button></div>`, { label: 'Reanudar visitas' });
  p.el.querySelector('[data-x="close"]').onclick = () => p.close();
  const ok = p.el.querySelector('[data-x="ok"]');
  if (ok) ok.onclick = async () => {
    try { const r = await api(`/requests/${reqId}/resume`, { method: 'POST', body: { visitIds: pv.resume.map((x) => x.visitId) } }); p.close(); toast(`${r.resumed.length === 1 ? 'Visita reanudada' : `${r.resumed.length} visitas reanudadas`}. Hemos avisado a la otra parte.`); rerender(); }
    catch (e) { toast(e.message); }
  };
}
act('pauseSeries', (el) => pausePanel(el.dataset.req));
act('resumeSeries', (el) => resumePanel(el.dataset.req));
act('cancelDates', (el) => cancelPanel(el.dataset.req, 'client', el.dataset.mode));
act('cancelDatesPro', (el) => cancelPanel(el.dataset.req, 'pro', 'pick'));
act('clientAbsent', async (el) => {
  const note = await askText('Cuéntanos qué ha pasado (llamadas, mensajes, cuánto has esperado). Lo verá el equipo:', { ok: 'Enviar a revisión' });
  if (!note) return;
  try { await api(`/visits/${el.dataset.id}/event`, { method: 'POST', body: { type: 'cliente_ausente', note } }); toast('Enviado a revisión. Te avisaremos de la decisión.'); rerender(); }
  catch (e) { toast(e.message); }
});
act('completeCheck', async (el) => { await api(`/payments/${el.dataset.id}/complete-check`, { method: 'POST' }); toast('Comprobación completada. Importe reservado, no cobrado.'); rerender(); });
act('changePm', async (el) => {
  const { methods } = await api('/paymethods');
  const p = panel(`<h2>Cambiar método</h2>${methods.map((m) => `<button class="option" data-m="${m.id}"><span><b>${esc(m.label)} •••• ${m.last4}</b><br><span class="small muted">${pmHint(m.last4)}</span></span></button>`).join('')}<button class="btn secondary block" data-new style="margin-top:8px">Añadir •••• 4242 (funciona)</button>`, { label: 'Cambiar método' });
  const go = async (mid) => { const r = await api(`/payments/${el.dataset.id}/retry`, { method: 'POST', body: { methodId: mid } }); p.close(); toast(r.payment.status === 'autorizado' ? 'Importe reservado. No se ha cobrado nada todavía.' : `Estado: ${statusText.payment[r.payment.status]}`); rerender(); };
  p.el.querySelectorAll('[data-m]').forEach((b) => (b.onclick = () => go(b.dataset.m)));
  p.el.querySelector('[data-new]').onclick = async () => { const r = await api('/paymethods', { method: 'POST', body: { last4: '4242' } }); go(r.method.id); };
});

// ───────── 22 · Día de la visita ─────────
route('/visitas/:id', async ({ params }) => {
  const r = await api(`/visits/${params.id}`);
  const v = r.visit;
  const isPro = r.role === 'pro';
  const ext = v.extensions?.find((e) => e.status === 'pendiente');
  const evLabels = { confirmada: 'Visita confirmada', de_camino: 'Va de camino', he_llegado: 'Ha llegado', empezar: 'Visita empezada', terminar: 'Visita terminada', no_consigo_entrar: 'No consigue entrar', retraso: 'Aviso de retraso', aviso: 'Aviso', ampliacion_propuesta: 'Propone tiempo adicional', ampliacion_aceptada: 'Tiempo adicional aceptado', ampliacion_rechazada: 'Se mantiene la hora de fin', ampliacion_caducada: 'La propuesta de tiempo caducó: se mantiene lo acordado', completada: 'Confirmada y pagada', reprogramada: 'Horario cambiado', cancelada: 'Cancelada', pausada: 'Visita en pausa (sin coste)', reanudada: 'Visita reanudada', ayuda_solicitada: 'Ayuda solicitada', situacion_insegura: 'Situación insegura notificada' };
  const evs = v.events.map((e) => `<li class="done"><span class="dotc">${icon('check', 'sm')}</span><div><b class="small">${esc(evLabels[e.type] || e.type)}</b><p class="xs muted">${esc(fmtStamp(e.at))}${e.note ? ` · ${esc(e.note)}` : ''}</p></div></li>`).join('');
  const now = nowMs();
  let actionsHtml = '';
  if (isPro) {
    if (v.status === 'confirmada') actionsHtml = `<div class="stack"><button class="btn secondary block" data-act="visitEvent" data-id="${v.id}" data-t="de_camino">${icon('walk')} Voy de camino</button><button class="btn secondary block" data-act="visitEvent" data-id="${v.id}" data-t="he_llegado">${icon('door')} He llegado</button><button class="btn primary block" data-act="visitEvent" data-id="${v.id}" data-t="empezar">Empezar visita</button><button class="btn ghost block" data-act="visitNote" data-id="${v.id}" data-t="retraso">Avisar de retraso</button><button class="btn ghost block" data-act="visitNote" data-id="${v.id}" data-t="no_consigo_entrar">No consigo entrar</button><button class="btn ghost block" data-act="clientAbsent" data-id="${v.id}">No había nadie</button><p class="xs muted">«No había nadie» se puede marcar tras esperar ${CONFIG.tariff?.schedule?.noShowWaitMin || 30} minutos desde la hora de inicio. El equipo lo revisa antes de cobrar nada al cliente.</p></div>`;
    else if (v.status === 'en_curso') actionsHtml = `<div class="stack">${ext ? `<div class="note warn">${icon('clock')}<div>Has propuesto ${ext.minutes} min más por ${money(ext.priceDelta)}. Esperando respuesta; si no responde, se mantiene lo acordado.</div></div>` : r.extendCheck.ok ? `<button class="btn secondary block" data-act="proposeExt" data-id="${v.id}">Añadir 30 min · ${money(r.extendCheck.priceDelta)}</button>` : `<div class="note info">${icon('info')}<div class="small">No puedes ampliar: ${esc(r.extendCheck.reason)}</div></div>`}<a class="btn primary block" href="/visitas/${v.id}/cierre">He terminado</a></div>`;
    else if (v.status === 'pendiente_cierre') actionsHtml = `<div class="note info">${icon('clock')}<div>Esperando a que ${esc(r.clientName)} confirme. Si no responde en ${CONFIG.booking.closeReviewHours} h, soporte lo revisará.</div></div>`;
  } else {
    if (ext) actionsHtml = `<div class="card" style="border:2px solid var(--frambuesa)" role="alert"><p class="bold">${esc(r.profile.firstName)} propone añadir ${ext.minutes} min</p><p class="small">Nuevo final: <b>${fmtTime(ext.newEnd)}</b> · Total: <s class="muted">${money(ext.previousTotal)}</s> → <b class="num">${money(ext.newTotal)}</b></p><p class="xs muted">Si no respondes antes de las ${fmtTime(localParts(ext.expiresAt).min)}, se mantiene lo acordado.</p><div class="row" style="margin-top:8px"><button class="btn primary sm grow" data-act="respondExt" data-id="${v.id}" data-a="1" data-total="${ext.newTotal}">Aceptar por ${money(ext.priceDelta)}</button><button class="btn secondary sm grow" data-act="respondExt" data-id="${v.id}">Mantener la hora de fin</button></div></div>`;
    if (v.status === 'pendiente_cierre') actionsHtml += `<a class="btn primary block section" href="/visitas/${v.id}/cierre">${r.request?.payPlan && r.request.payPlan !== 'visita' ? '¿Todo bien? Confirmar la visita' : `¿Todo bien? Confirmar y pagar ${money(v.breakdown.total)}`}</a>`;
    if (['confirmada', 'en_curso'].includes(v.status)) actionsHtml += `<div class="row section"><button class="btn secondary grow sm" data-act="visitNote" data-id="${v.id}" data-t="retraso">Avisar de un retraso</button><button class="btn secondary grow sm" data-act="visitNote" data-id="${v.id}" data-t="aviso">Dejar un aviso</button></div>`;
  }
  const body = `<div class="pad section">
    <div class="card"><div class="row">${isPro ? avatar({ displayName: r.clientName, hue: 200 }, 48) : avatar(r.profile, 48)}<div class="grow"><p class="xs muted bold">${isPro ? 'Visita en casa de' : 'Quién viene'}</p><p class="h3">${esc(isPro ? r.clientName : r.profile.displayName)}</p></div><span class="chip ${v.status === 'completada' ? 'ok' : v.status === 'cancelada' ? 'bad' : 'warn'}">${esc(statusText.visit[v.status])}</span></div>
      <hr><p class="xs muted bold">Cuándo</p><p class="bold">${esc(fmtSlot(v))}</p>
      <hr><p class="xs muted bold">Qué hemos acordado</p><p class="small">${esc(r.request.tasks.map((t) => taskById(t)?.name).join(', '))}${r.request.priorities?.length ? ` · Prioridad: ${esc(r.request.priorities.join(' > '))}` : ''}</p>
      <table class="table small" style="margin-top:6px"><tr><td>${durLabel(v.breakdown.durMin)} × ${money(v.breakdown.rateCents)}/h</td><td class="r">${money(v.breakdown.base)}</td></tr>${v.extensions?.filter((e) => e.status === 'aceptada').map((e) => `<tr><td>Incluye ${e.minutes} min adicionales aceptados</td><td class="r">${money(e.priceDelta)}</td></tr>`).join('') || ''}<tr class="total"><td>${isPro ? 'Recibirás' : 'Total'}</td><td class="r">${money(isPro ? v.breakdown.proReceives : v.breakdown.total)}</td></tr></table>
      ${r.payment && !isPro ? `<p class="xs muted">Pago: ${esc(statusText.payment[r.payment.status])}${r.payment.checking ? ' · estamos comprobándolo' : ''}</p>` : ''}</div>
    ${visitPlanCard(r)}
    ${r.home && isPro ? `<div class="card flat section"><p class="bold">${icon('door', 'sm')} Dirección</p>${r.home.addressVisible ? `<p>${esc(r.home.address)} · ${esc(r.home.zone)}</p>${r.home.access ? `<p class="small"><b>Acceso:</b> ${esc(r.home.access)}</p>` : ''}<p class="xs muted">Visible solo durante el periodo de esta visita.</p>` : `<p class="small">${esc(r.home.zone)}</p><p class="xs muted">${esc(r.home.addressHint)}</p>`}<a class="btn ghost sm" style="margin-top:6px" href="https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([r.home.addressVisible ? r.home.address : null, r.home.zone, 'Madrid'].filter(Boolean).join(', '))}" target="_blank" rel="noopener" data-native="1">${icon('map', 'sm')} Cómo llegar</a></div>
    <details class="card flat section"><summary class="small bold" style="cursor:pointer;min-height:40px;display:flex;align-items:center">Mis notas privadas${r.proNote ? ' · 1' : ''}</summary><form data-submit="saveProNote" data-client="${v.clientId}"><textarea class="input" name="text" rows="3" maxlength="1000" aria-label="Notas privadas sobre esta casa">${esc(r.proNote || '')}</textarea><p class="xs muted">Solo las ves tú. No apuntes códigos de alarma ni contraseñas.</p><button class="btn soft sm" style="margin-top:6px">Guardar nota</button></form></details>` : ''}
    <div class="section">${actionsHtml}</div>
    <div class="section"><h2 class="h3">Lo registrado</h2><p class="xs muted">Sin seguimiento GPS: solo los avisos que se pulsan.</p><ul class="timeline" style="margin-top:8px">${evs}</ul></div>
    ${v.tasksDone?.length || v.tasksPending?.length ? `<div class="section"><h2 class="h3">Tareas</h2>${(v.tasksDone || []).map((t) => `<p class="small badge-ok">${icon('check', 'sm')} ${esc(t)}</p>`).join('')}${(v.tasksPending || []).map((t) => `<p class="small badge-warn">Pendiente: ${esc(t)}</p>`).join('')}</div>` : ''}
    <div class="row section"><a class="btn soft grow" href="/mensajes/${r.request.conversationId}">${icon('chat')} Escribir</a><a class="btn soft grow" href="/ayuda/nueva?visita=${v.id}">${icon('help')} Ayuda</a></div>
    ${isPro ? '' : `<a class="small" href="/reservas/${r.request.id}">Ver la reserva completa</a>`}
    ${S.demo && ['confirmada', 'en_curso'].includes(v.status) ? `<div class="card flat section" style="border:1px dashed var(--ciruela-suave)"><p class="xs bold">${esc(CONFIG.demo.label)} · Reloj de prueba</p><p class="xs muted">Solo para probar el recorrido. El reloj solo avanza.</p><div class="row wrap" style="margin-top:8px"><button class="btn soft sm" data-act="demoClock" data-id="${v.id}" data-phase="before">45 min antes</button><button class="btn soft sm" data-act="demoClock" data-id="${v.id}" data-phase="start">Hora de inicio</button><button class="btn soft sm" data-act="demoClock" data-id="${v.id}" data-phase="end">Hora de fin</button></div></div>` : ''}
  </div>`;
  return { title: 'Visita', body, backTo: isPro ? '/profesional/hoy' : '/reservas' };
});
act('visitEvent', async (el) => { try { await api(`/visits/${el.dataset.id}/event`, { method: 'POST', body: { type: el.dataset.t } }); toast('Registrado. Hemos avisado.'); } catch (e) { toast(e.message); } rerender(); });
act('visitNote', (el) => {
  const labels = { retraso: 'Avisar de un retraso', no_consigo_entrar: 'No consigo entrar', aviso: 'Dejar un aviso' };
  const p = panel(`<h2>${labels[el.dataset.t]}</h2><form><label class="field"><span class="lbl">Mensaje (opcional)</span><input class="input" name="note" placeholder="${el.dataset.t === 'retraso' ? 'Llego 15 min tarde' : el.dataset.t === 'no_consigo_entrar' ? 'Estoy en el portal y nadie abre' : 'Escribe tu aviso'}"/></label>${el.dataset.t === 'no_consigo_entrar' ? '<p class="small muted" style="margin-top:8px">Queda constancia con la hora. Avisamos a la otra parte y puedes escribirle o pedir ayuda.</p>' : ''}<button class="btn primary block" style="margin-top:12px">Enviar aviso</button></form>`, { label: labels[el.dataset.t] });
  p.el.querySelector('form').onsubmit = async (e) => { e.preventDefault(); try { await api(`/visits/${el.dataset.id}/event`, { method: 'POST', body: { type: el.dataset.t, note: new FormData(e.target).get('note') } }); p.close(); toast('Aviso enviado y registrado'); rerender(); } catch (err) { toast(err.message); } };
});
act('proposeExt', async (el) => { await busy(el, async () => { try { await api(`/visits/${el.dataset.id}/extension`, { method: 'POST', body: { minutes: 30 } }); toast('Propuesta enviada al cliente'); } catch (e) { toast(e.message); } }); rerender(); });
act('respondExt', async (el) => { await busy(el, async () => { try { await api(`/visits/${el.dataset.id}/extension/respond`, { method: 'POST', body: { accept: !!el.dataset.a, expectedTotal: el.dataset.total ? Number(el.dataset.total) : undefined } }); toast(el.dataset.a ? 'Aceptado. Nuevo total actualizado.' : 'Se mantiene la hora de fin acordada'); } catch (e) { toast(e.message); } }); rerender(); });

// ───────── 23 · Cierre y valoración ─────────
route('/visitas/:id/cierre', async ({ params, query }) => {
  const r = await api(`/visits/${params.id}`);
  const v = r.visit;
  if (r.role === 'pro') {
    if (v.status !== 'en_curso') { navigate(`/visitas/${v.id}`, { replace: true }); return { body: '' }; }
    const names = Object.fromEntries((r.planItems || []).map((x) => [x.id, x.name]));
    const planned = (r.plan?.tasks || []).map((id) => ({ name: names[id] || id, done: !!v.checks?.[id] }));
    const tasks = planned.length ? planned : (r.request.priorities?.length ? r.request.priorities : r.request.tasks.map((t) => taskById(t)?.name)).map((name) => ({ name, done: true }));
    const body = `<div class="pad section"><h1>Terminar la visita</h1><p class="muted small">Revisa duración y extras. No hace falta subir fotos de la vivienda.</p>
      <form data-submit="finishVisit" data-id="${v.id}" class="card section"><p class="bold">Duración: ${durLabel(v.dur)} (${fmtTime(v.start)}–${fmtTime(v.start + v.dur)})</p>${v.extensions?.filter((e) => e.status === 'aceptada').map((e) => `<p class="small">Extra aceptado: ${e.minutes} min · ${money(e.priceDelta)}</p>`).join('') || '<p class="small muted">Sin extras aprobados.</p>'}
      <fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">¿Qué has hecho?</legend>${tasks.map((t) => `<label class="check"><input type="checkbox" name="done" value="${esc(t.name)}" ${t.done ? 'checked' : ''}/> ${esc(t.name)}</label>`).join('')}${planned.length ? '<span class="xs muted">Lo que no marques queda como pendiente para otra vez.</span>' : ''}</fieldset>
      <label class="field"><span class="lbl">¿Cuánto tiempo has trabajado?</span><select class="input big" name="workedMin">${Array.from({ length: Math.max(1, (v.dur - 60) / 30 + 1) }, (_, k) => v.dur - k * 30).map((m) => `<option value="${m}">${durLabel(m)}${m === v.dur ? ' (lo reservado)' : ''}</option>`).join('')}</select><span class="hint">Si has terminado antes, el cliente paga solo el tiempo real (con tu mínimo por visita).</span></label>
      <label class="field"><span class="lbl">Pendiente para otra vez (opcional)</span><input class="input" name="pending" placeholder="Ej.: cristales del salón"/></label>
      <label class="field"><span class="lbl">Nota para el hogar (opcional)</span><input class="input" name="note" maxlength="300" placeholder="Ej.: se ha acabado el friegasuelos"/></label>
      <p class="num bold" style="margin-top:12px">Recibirás ${money(v.breakdown.proReceives)} cuando se confirme el cobro y se libere la transferencia.</p>
      <button class="btn primary block" style="margin-top:12px">He terminado</button></form></div>`;
    return { title: 'Cierre', body };
  }
  const done = v.status === 'completada';
  const req = await api(`/requests/${r.request.id}`);
  const body = `<div class="pad section">
    ${!done ? `<h1>¿Todo bien con la visita?</h1><div class="card section"><p class="bold">${esc(fmtSlot(v))}</p><p class="small">${esc(r.profile.displayName)} · ${durLabel(v.dur)}</p>${v.bookedDur && v.bookedDur > v.dur ? `<p class="small badge-ok">${icon('check', 'sm')} Terminó antes: pagas ${durLabel(v.dur)} en lugar de ${durLabel(v.bookedDur)}</p>` : ''}${v.extensions?.filter((e) => e.status === 'aceptada').map((e) => `<p class="small">Incluye ${e.minutes} min adicionales aceptados (${money(e.priceDelta)})</p>`).join('') || ''}${(v.tasksDone || []).map((t) => `<p class="small badge-ok">${icon('check', 'sm')} ${esc(t)}</p>`).join('')}${(v.tasksPending || []).map((t) => `<p class="small badge-warn">Pendiente: ${esc(t)}</p>`).join('')}<p class="num" style="margin-top:8px;font-size:20px;font-weight:700">${money(v.breakdown.total)}</p></div>
      ${v.status === 'pendiente_cierre' ? `<div class="stack section"><button class="btn primary block" data-act="confirmPay" data-id="${v.id}" data-total="${v.breakdown.total}">${r.request?.payPlan && r.request.payPlan !== 'visita' ? `Confirmar la visita · se paga ${esc(r.request.payPlanText.toLowerCase())}` : `Confirmar y pagar ${money(v.breakdown.total)}`}</button><button class="btn secondary block" data-act="needHelp" data-id="${v.id}">Necesito ayuda</button></div><p class="xs muted">Si no respondes en ${CONFIG.booking.closeReviewHours} h, el caso pasa a revisión manual de soporte.</p>` : `<p class="note info">${icon('info')} La visita aún no ha terminado.</p>`}`
    : `<div class="note ok">${icon('checkCircle')}<div><b>Visita confirmada.</b> Cobrado ${money(r.payment?.capturedCents || v.breakdown.total)}. ${r.payment?.receiptId ? `<a href="/cuenta/pagos/${r.payment.receiptId}">Ver recibo</a>` : ''}</div></div>`}
    ${done && (req.review.eligible || (req.review.updatable && query.actualizar)) ? reviewForm(r, req, !!query.actualizar) : ''}
    ${done && req.review.done && !query.actualizar ? `<p class="small muted section">Ya has publicado una opinión. ${esc(req.review.rule)}${req.review.updatable ? ` <a href="?actualizar=1">Actualizar mi opinión</a>` : ''}</p>` : ''}
    ${done ? `<div class="section"><button class="btn secondary block" data-act="repeatBooking" data-id="${r.profile.id}" data-dur="${v.dur}" data-tasks="${r.request.tasks.join(',')}">Volver a reservar con ${esc(r.profile.firstName)}</button><a class="btn ghost block" href="/ayuda/nueva?visita=${v.id}">¿Hubo un problema? Contactar con soporte</a></div>` : ''}
  </div>`;
  return { title: 'Cierre de la visita', body, backTo: `/visitas/${v.id}` };
});
function reviewForm(r, req, update = false) {
  const labels = ['Muy mal', 'Mal', 'Regular', 'Bien', 'Excelente'];
  const cat = (k, l) => `<label class="field"><span class="lbl">${l}</span><select class="input" name="${k}"><option value="">Igual que la general</option>${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${n} · ${labels[n - 1]}</option>`).join('')}</select></label>`;
  return `<form class="card section" data-submit="reviewPreview" data-req="${r.request.id}" ${update ? 'data-update="1"' : ''}><h2 class="h3">${update ? 'Actualiza tu opinión sobre' : 'Valora a'} ${esc(r.profile.firstName)}</h2>${update ? '<p class="small muted">Sustituye a la que publicaste. Solo se muestra la más reciente.</p>' : ''}<p class="xs muted">${esc(req.review.rule)}</p>
    <fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">Valoración general</legend><div class="row wrap" role="radiogroup">${[1, 2, 3, 4, 5].map((n) => `<label class="chip line" style="min-height:44px;cursor:pointer"><input type="radio" name="stars" value="${n}" required ${n === 5 ? '' : ''}/> ${'★'.repeat(n)} <span class="xs">${labels[n - 1]}</span></label>`).join('')}</div></fieldset>
    ${cat('puntualidad', 'Puntualidad')}${cat('comunicacion', 'Comunicación')}${cat('calidad', 'Calidad')}
    <label class="field"><span class="lbl">Comentario (opcional)</span><textarea class="input" name="text" maxlength="1200"></textarea></label>
    <label class="field"><span class="lbl">¿Qué te gustaría que supiera otra persona antes de reservar?</span><textarea class="input" name="tip" maxlength="400"></textarea></label>
    <p class="note warn small" style="margin-top:12px">${icon('info')} El texto será público junto a tu nombre de pila. No incluyas direcciones ni datos personales.</p>
    <button class="btn primary block" style="margin-top:12px">Revisar antes de publicar</button></form>`;
}
act('finishVisit', async (f, data) => {
  const fd = new FormData(f);
  try { await api(`/visits/${f.dataset.id}/event`, { method: 'POST', body: { type: 'terminar', tasksDone: fd.getAll('done'), tasksPending: [...[...f.querySelectorAll('input[name=done]:not(:checked)')].map((x) => x.value), ...(data.pending ? [data.pending] : [])], workedMin: Number(fd.get('workedMin')) || undefined, note: data.note || '' } }); toast('Visita terminada. Hemos pedido al cliente que la confirme.'); navigate(`/visitas/${f.dataset.id}`, { replace: true }); }
  catch (e) { toast(e.message); }
});
act('confirmPay', async (el) => {
  await busy(el, async () => {
    el.textContent = 'Confirmando…';
    try { const r = await api(`/visits/${el.dataset.id}/confirm`, { method: 'POST', body: { expectedTotal: Number(el.dataset.total), idempotencyKey: el.dataset.id } }); toast(r.grouped ? r.message : `Pago de ${money(r.payment.capturedCents)} confirmado`); }
    catch (e) { toast(e.message); }
  });
  rerender();
});
act('needHelp', async (el) => {
  const p = panel(`<h2>Necesito ayuda</h2><p class="small muted">No se cobrará la visita mientras soporte revisa el caso.</p><form><label class="field"><span class="lbl">Motivo</span><select class="input" name="reason"><option value="desacuerdo">No estoy de acuerdo con la duración o el resultado</option><option value="cobro_incorrecto">El importe no es correcto</option><option value="danos">Daños</option><option value="comportamiento">Comportamiento inapropiado</option></select></label><label class="field"><span class="lbl">Cuéntanos qué ha pasado</span><textarea class="input" name="description" required></textarea></label><button class="btn primary block" style="margin-top:12px">Enviar a soporte</button></form>`, { label: 'Necesito ayuda' });
  p.el.querySelector('form').onsubmit = async (e) => { e.preventDefault(); const fd = new FormData(e.target); const r = await api(`/visits/${el.dataset.id}/help`, { method: 'POST', body: { reason: fd.get('reason'), description: fd.get('description') } }); p.close(); navigate(`/ayuda/${r.incident.id}`); };
});
act('reviewPreview', (f, data) => {
  const labels = ['Muy mal', 'Mal', 'Regular', 'Bien', 'Excelente'];
  const p = panel(`<h2>Así se verá tu opinión</h2><div class="card flat"><p class="stars">${'★'.repeat(Number(data.stars))}</p><p class="small muted">${esc(S.me.name.split(' ')[0])} · Visita verificada</p><p style="margin-top:6px">${esc(data.text || '(sin comentario)')}</p>${data.tip ? `<p class="small" style="margin-top:6px"><b>Antes de reservar:</b> ${esc(data.tip)}</p>` : ''}</div><p class="small muted" style="margin-top:8px">Será pública. Podrás seguir contactando con soporte si hubo un problema.</p><div class="row" style="margin-top:12px"><button class="btn secondary grow" data-close>Editar</button><button class="btn primary grow" data-pub>Publicar</button></div>`, { label: 'Revisar opinión' });
  p.el.querySelector('[data-pub]').onclick = async () => {
    try { await api('/reviews', { method: 'POST', body: { requestId: f.dataset.req, stars: Number(data.stars), categories: { puntualidad: data.puntualidad, comunicacion: data.comunicacion, calidad: data.calidad }, text: data.text, tip: data.tip, update: !!f.dataset.update } }); p.close(); toast(f.dataset.update ? 'Opinión actualizada. Gracias.' : 'Opinión publicada. Gracias.'); rerender(); }
    catch (e) { p.close(); toast(e.message); rerender(); }
  };
});

// ───────── 24 · Recibos ─────────
route('/cuenta/pagos', async () => {
  const { payments } = await api('/account/payments');
  const body = `<div class="pad section">${payments.length ? payments.map((p) => `<a class="list-item" href="${p.receiptId ? `/cuenta/pagos/${p.receiptId}` : `/visitas/${p.visitId}`}"><span class="ic">${icon('euroCircle')}</span><span class="grow"><b>${esc(p.proName)}</b> · ${esc(fmtDayNum(p.visit.date))}<br><span class="small muted">${esc(statusText.payment[p.status])}${p.checking ? ' · comprobando' : ''} · reservado ${money(p.authorizedCents)} · cobrado ${money(p.capturedCents)}${p.refundedCents ? ` · reembolsado ${money(p.refundedCents)}` : ''}</span></span>${icon('chev')}</a>`).join('') : '<div class="empty"><p class="big">Sin pagos todavía</p></div>'}</div>`;
  return { title: 'Pagos y recibos', body };
});
route('/cuenta/pagos/:id', async ({ params }) => {
  const { receipt: rc, payment } = await api(`/receipts/${params.id}`);
  const b = rc.breakdown;
  const net = rc.totalCents - rc.refunds.reduce((a, x) => a + x.amountCents, 0);
  const body = `<div class="pad section"><div class="card"><div class="doc-head">${logo({ width: 120, kind: 'chachat-tinta', white: false })}<p class="bold" style="margin-top:8px">Recibo de prueba · Sin valor fiscal</p></div>
    <table class="table small"><tr><td>Referencia</td><td class="r"><b>${esc(rc.ref)}</b></td></tr><tr><td>Fecha</td><td class="r">${esc(fmtStamp(rc.issuedAt))}</td></tr><tr><td>Emisor</td><td class="r" style="white-space:normal">${esc(rc.issuer)}</td></tr><tr><td>Profesional</td><td class="r">${esc(rc.proName)}</td></tr><tr><td>Servicio</td><td class="r" style="white-space:normal">${esc(rc.service)}</td></tr><tr><td>Visita</td><td class="r">${esc(fmtDayNum(rc.date))} · ${fmtTime(rc.start)}–${fmtTime(rc.start + rc.dur)}</td></tr><tr><td>Horas</td><td class="r">${durLabel(rc.dur)}</td></tr><tr><td>Tarifa</td><td class="r">${money(rc.rateCents)}/h</td></tr>
    <tr><td>${durLabel(b.durMin)} × ${money(b.rateCents)}/h</td><td class="r">${money(b.base)}</td></tr>${rc.extras.map((e) => `<tr><td>Incluye: ${esc(e.label)} (aceptado)</td><td class="r">${money(e.cents)}</td></tr>`).join('')}${b.supplement ? `<tr><td>Suplementos</td><td class="r">${money(b.supplement)}</td></tr>` : ''}${b.fee ? `<tr><td>Gastos</td><td class="r">${money(b.fee)}</td></tr>` : ''}${b.discount ? `<tr><td>Descuento</td><td class="r">−${money(b.discount)}</td></tr>` : ''}
    <tr class="total"><td>Total cobrado</td><td class="r">${money(rc.totalCents)}</td></tr>
    ${rc.refunds.map((x) => `<tr><td>Devolución ${esc(x.ref)} · ${esc(fmtStamp(x.at))}</td><td class="r">−${money(x.amountCents)}</td></tr>`).join('')}${rc.refunds.length ? `<tr class="total"><td>Importe neto</td><td class="r">${money(net)}</td></tr>` : ''}
    <tr><td>Método</td><td class="r">${esc(rc.methodMasked || '')}</td></tr><tr><td>Estado</td><td class="r"><b>${esc(statusText.payment[payment.status])}</b></td></tr></table>
    <a class="btn primary block" style="margin-top:16px" href="${fileUrl(`/receipts/${rc.id}/pdf`)}" download="recibo-${esc(rc.ref)}.pdf" data-native="1">${icon('download')} Descargar PDF</a>
    <p class="xs muted" style="margin-top:8px">Justificante de un pago simulado. La facturación formal es una función diferenciada pendiente de integrar.</p></div></div>`;
  return { title: 'Recibo', body, backTo: '/cuenta/pagos' };
});

// ───────── 25 · Ayuda e incidencias ─────────
const REASONS = [['retraso', 'Retraso'], ['ausencia', 'No se presentó / no abrieron'], ['danos', 'Daños'], ['cobro_incorrecto', 'Cobro incorrecto'], ['comportamiento', 'Comportamiento inapropiado'], ['acceso', 'Problema de acceso'], ['otro', 'Otro']];
route('/ayuda/nueva', async ({ query }) => {
  if (!requireLogin('Entra para pedir ayuda')) return { body: '' };
  const body = `<div class="pad section">
    <div class="note bad" role="note">${icon('alert')}<div><b>¿Te sientes en peligro?</b> Puedes irte ahora: no tienes que terminar el servicio. Si hay una emergencia, llama al 112. ${esc(CONFIG.brand.name)} no ofrece vigilancia ni asistencia inmediata.</div></div>
    <form data-submit="sendIncident" class="section">
      <fieldset class="field" style="border:0;padding:0;margin-top:0"><legend class="lbl" style="font-weight:700">¿Qué ha pasado?</legend>${REASONS.map(([v, l], i) => `<label class="check" style="min-height:44px;padding:4px 0"><input type="radio" name="reason" value="${v}" ${i === 0 ? 'required' : ''}/> ${l}</label>`).join('')}</fieldset>
      <label class="check"><input type="checkbox" name="unsafe"/> <span><b>Me he sentido insegura y me he ido</b><br><span class="small muted">Queda registrado en la visita. No se te pedirá completar el servicio.</span></span></label>
      <label class="field"><span class="lbl">Descripción</span><textarea class="input" name="description" required></textarea></label>
      ${query.visita ? `<input type="hidden" name="visitId" value="${esc(query.visita)}"/>` : ''}
      <label class="field"><span class="lbl">Archivos (opcional)</span><input class="input" type="file" name="files" accept="image/jpeg,image/png,application/pdf" multiple/><span class="hint">JPG, PNG o PDF, hasta 2–3 MB. Solo los verá el equipo de soporte. Eliminamos los datos de ubicación de las fotos.</span></label>
      <button class="btn primary block" style="margin-top:16px">Enviar</button></form></div>`;
  return { title: 'Ayuda', body };
});
act('sendIncident', async (f, data) => {
  const input = f.querySelector('input[type=file]');
  const files = await Promise.all([...(input?.files || [])].map((file) => new Promise((res) => { const rd = new FileReader(); rd.onload = () => res({ name: file.name, dataUrl: rd.result }); rd.readAsDataURL(file); })));
  try { const r = await api('/incidents', { method: 'POST', body: { reason: data.reason, description: data.description, visitId: data.visitId, unsafe: !!data.unsafe, files } }); navigate(`/ayuda/${r.incident.id}`, { replace: true }); }
  catch (e) { toast(e.message); }
});
route('/ayuda/:id', async ({ params }) => {
  const { incident: i } = await api(`/incidents/${params.id}`);
  const body = `<div class="pad section"><div class="card"><p class="xs muted bold">Referencia</p><p class="h2">${esc(i.ref)}</p><p style="margin-top:6px"><span class="chip warn">${esc(statusText.incident[i.status])}</span></p><p class="small" style="margin-top:8px"><b>Siguiente paso:</b> ${esc(i.nextStep)}</p><p class="small muted">Seguimiento: en esta pantalla y en Avisos.</p></div>
    <div class="section"><h2 class="h3">Tu mensaje</h2><p class="small">${esc(REASONS.find((r) => r[0] === i.reason)?.[1] || i.reason)}</p><p>${esc(i.description)}</p>${i.files.map((f) => `<p class="small">${icon('file', 'sm')} <a href="${fileUrl(`/incidents/${i.id}/files/${f.id}`)}" data-native="1" target="_blank">${esc(f.name)}</a> <span class="muted">· privado</span></p>`).join('')}</div>
    <div class="section"><h2 class="h3">Conversación con soporte</h2>${i.messages.map((m) => `<div class="bubble ${m.by === 'usuario' ? 'mine' : 'theirs'}" style="margin-top:6px">${esc(m.text)}<div class="meta">${m.by === 'usuario' ? 'Tú' : 'Soporte'} · ${esc(fmtStamp(m.at))}</div></div>`).join('') || '<p class="small muted">Aún sin respuesta.</p>'}
      <form data-submit="incMsg" data-id="${i.id}" style="margin-top:12px"><label class="field"><span class="lbl">Añadir información</span><textarea class="input" name="text" required></textarea></label><button class="btn secondary block" style="margin-top:8px">Enviar</button></form></div>
    <ul class="timeline section">${i.history.map((h) => `<li class="done"><span class="dotc">${icon('check', 'sm')}</span><div><b class="small">${esc(statusText.incident[h.status] || h.status)}</b><p class="xs muted">${esc(fmtStamp(h.at))}${h.note ? ` · ${esc(h.note)}` : ''}</p></div></li>`).join('')}</ul></div>`;
  return { title: 'Incidencia', body };
});
act('incMsg', async (f, data) => { await api(`/incidents/${f.dataset.id}/messages`, { method: 'POST', body: { text: data.text } }); rerender(); });

// ───────── 37 · Cuenta y privacidad ─────────
route('/cuenta', async () => {
  if (!S.me) return { title: 'Cuenta', header: `<header class="appbar"><h1 style="margin-left:12px">Cuenta</h1></header>`, body: `<div class="pad section"><div class="card center"><p class="h3">Explora sin cuenta</p><p class="muted small" style="margin-top:4px">Te pediremos entrar para escribir, sincronizar guardados o enviar una solicitud.</p><a class="btn primary block" style="margin-top:12px" href="/acceso?motivo=${encodeURIComponent('Entra en tu cuenta')}&next=/cuenta">Entrar</a>${S.demo ? '<button class="btn ghost block" data-act="openDemo">Entrar con una cuenta de ejemplo</button>' : ''}</div><a class="card link row section" href="/profesional">${icon('sparkle')}<span class="grow"><b>Ofrecer mis servicios</b></span>${icon('chev')}</a></div>` };
  const me = S.me;
  const isPro = me.activeMode === 'pro';
  const [{ homes }, mine, acct] = await Promise.all([api('/homes'), isPro ? api('/pro/me').catch(() => null) : null, isPro ? api('/pro/payout-account').catch(() => null) : null]);
  const row = (href, ic, t, sub = '') => `<a class="list-item" href="${href}">${icon(ic)}<span class="grow"><b>${t}</b>${sub ? `<br><span class="small muted">${sub}</span>` : ''}</span>${icon('chev')}</a>`;
  const p = mine?.profile;
  // Una sola cuenta para las dos cosas: se elige qué hacer ahora y se conservan reservas, mensajes y datos.
  const modes = me.activeMode === 'support' ? '' : `<div class="card section"><p class="bold">¿Qué quieres hacer ahora?</p>
      <div class="mode-switch" role="radiogroup" aria-label="Modo de uso" style="margin-top:8px">
        <button class="option ${!isPro ? 'on' : ''}" role="radio" aria-checked="${!isPro}" data-act="switchMode" data-m="client"><span class="ic">${icon('home')}</span><span class="stack-t"><b>Buscar ayuda para mi casa</b><span class="small muted">Tus visitas, tu hogar y tus pagos</span></span></button>
        ${me.roles.includes('pro') ? `<button class="option ${isPro ? 'on' : ''}" role="radio" aria-checked="${isPro}" data-act="switchMode" data-m="pro"><span class="ic">${icon('broom')}</span><span class="stack-t"><b>Ofrecer mis servicios</b><span class="small muted">Tu agenda, tus casas y tus ingresos</span></span></button>` : `<a class="option" href="/profesional"><span class="ic">${icon('broom')}</span><span class="stack-t"><b>Ofrecer mis servicios</b><span class="small muted">Crea tu perfil gratis. No necesitas otra cuenta.</span></span></a>`}
      </div>
      <p class="xs muted" style="margin-top:8px">Tus conversaciones, reservas y datos se conservan al cambiar.</p>
      ${me.roles.includes('support') ? `<button class="btn secondary block" style="margin-top:8px" data-act="switchMode" data-m="support">Ir a gestión</button>` : ''}</div>`;
  const proBlock = isPro && p ? `<div class="card section" style="padding-top:4px;padding-bottom:4px">
      <a class="list-item" href="/p/${p.id}">${avatar(p, 48)}<span class="grow"><b>${esc(p.firstName)} ${esc(p.lastInitial)}.</b><br><span class="small muted">${p.status === 'published' ? 'Perfil publicado' : p.status === 'paused' ? 'Perfil pausado' : 'Perfil sin publicar'} · Ver cómo te ven</span></span>${icon('chev')}</a>
      ${row('/profesional/presentacion', 'edit', 'Tu presentación')}
      ${row('/profesional/tarifas', 'euro', 'Servicios y tarifas', `${money(p.rateCents)}/h`)}
      ${row('/profesional/disponibilidad', 'clock', 'Cambiar mis horarios')}
      ${row('/profesional/zonas', 'pin', 'Zonas y desplazamientos')}
      ${row('/profesional/casas', 'home', 'Mis casas')}
      ${row('/profesional/cobros', 'lock', 'Añadir mi cuenta bancaria', acct?.account?.status === 'verificada' ? 'Lista para recibir pagos' : acct?.account ? 'Necesitamos comprobar algunos datos' : 'Falta añadir tu cuenta bancaria')}
      ${row('/profesional/opiniones', 'star', 'Opiniones')}
      ${row('/profesional/publicar', 'shield', 'Comprobaciones y publicación')}
    </div>` : '';
  const clientBlock = !isPro && me.activeMode !== 'support' ? `<div class="card section" style="padding-top:4px;padding-bottom:4px">
      ${row('/mi-hogar', 'home', 'Mi hogar', `${homes.length} ${homes.length === 1 ? 'vivienda' : 'viviendas'}`)}
      ${row('/cuenta/pagos', 'euroCircle', 'Pagos y recibos')}
      ${row('/guardados', 'heart', 'Perfiles guardados')}
    </div>` : '';
  const body = `<div class="pad section">
    <div class="card row">${avatar({ displayName: me.name, hue: 330 }, 56)}<div class="grow"><p class="h3">${esc(me.name)}</p><p class="small muted">${esc(me.contact)}</p></div></div>
    ${modes}${proBlock}${clientBlock}
    <div class="card section" style="padding-top:4px;padding-bottom:4px">
      ${row('/cuenta/datos', 'user', 'Datos personales y acceso', esc(me.contact))}
      ${row('/avisos', 'bell', 'Avisos y notificaciones', me.unreadNotifs ? `${me.unreadNotifs} sin leer` : 'Qué te avisamos y cuándo')}
      ${row('/cuenta/dispositivos', 'lock', 'Dispositivos')}
      ${row('/cuenta/privacidad', 'lock', 'Qué información es pública')}
      ${row('/cuenta/bloqueados', 'ban', 'Perfiles bloqueados')}
      <div class="list-item">${icon('chat')}<span class="grow"><b>Idioma</b><br><span class="small muted">Español (España)</span></span></div>
      ${row('/ayuda/nueva', 'help', 'Ayuda e incidencias')}
    </div>
    <div class="card section" style="padding-top:4px;padding-bottom:4px">
      <button class="list-item" style="width:100%;background:none;border:0;text-align:left;cursor:pointer;font:inherit" data-act="installApp">${icon('download')}<span class="grow"><b>Instalar Chachat</b><br><span class="small muted">Como app en el móvil o el ordenador</span></span>${icon('chev')}</button>
      ${S.demo ? `<button class="list-item" style="width:100%;background:none;border:0;text-align:left;cursor:pointer;font:inherit" data-act="openDemo">${icon('swap')}<span class="grow"><b>Cambiar a otra cuenta de ejemplo</b><br><span class="small muted">Cliente, profesional o soporte</span></span>${icon('chev')}</button>` : ''}
    </div>
    <div class="card section"><p class="bold">Comunicaciones</p><label class="check"><input type="checkbox" data-change="toggleMarketing" ${me.marketing ? 'checked' : ''}/> <span>Novedades y ofertas de ${esc(CONFIG.brand.name)} (opcional)</span></label><p class="xs muted">Los avisos de reservas, pagos y seguridad son necesarios y no dependen de esta opción.</p></div>
    <div class="stack section"><button class="btn secondary block" data-act="logout">${icon('logout')} Cerrar sesión</button><a class="btn ghost block" href="/cuenta/eliminar">Eliminar mi cuenta</a></div>
  </div>`;
  return { title: 'Cuenta', header: `<header class="appbar"><h1 style="margin-left:12px">Cuenta</h1>${me.roles.includes('pro') ? `<span class="mode-pill">${me.activeMode === 'pro' ? 'Modo profesional' : 'Modo cliente'}</span>` : ''}</header>`, body };
});
act('switchMode', async (el) => {
  if (S.me?.activeMode === el.dataset.m) return;
  const r = await api('/me/mode', { method: 'POST', body: { mode: el.dataset.m } });
  S.me = r.user;
  toast(el.dataset.m === 'pro' ? 'Ahora estás en modo profesional' : el.dataset.m === 'support' ? 'Modo soporte' : 'Ahora estás en modo cliente');
  navigate(defaultHome());
});
act('toggleMarketing', async (el) => { const r = await api('/me', { method: 'PUT', body: { marketing: el.checked } }); S.me = r.user; toast('Preferencia guardada'); });
act('logout', async () => { try { await api('/auth/logout', { method: 'POST' }); } catch {} store.del('ch.token'); S.me = null; navigate('/buscar'); });
act('closeAccount', () => navigate('/cuenta/eliminar'));
route('/cuenta/eliminar', async () => {
  if (!requireLogin('Entra para gestionar tu cuenta')) return { body: '' };
  const r = await api('/me/close-preview');
  return { title: 'Eliminar cuenta', body: `<div class="pad section"><h1>Eliminar mi cuenta</h1>
    <p class="muted" style="margin-top:6px">Borramos tu nombre, contacto, viviendas, métodos de pago y avisos. Los recibos se conservan sin tus datos personales el tiempo que exige la ley.</p>
    <div class="card section"><p class="small">Visitas en curso o próximas: <b>${r.activeVisits}</b></p><p class="small">Pagos pendientes: <b>${r.pendingPayments}</b></p><p class="small">Incidencias abiertas: <b>${r.openIncidents}</b></p></div>
    ${r.canClose ? `<form data-submit="doClose" class="section"><label class="field"><span class="lbl">Escribe ELIMINAR para confirmar</span><input class="input" name="confirm" autocomplete="off" required/></label><button class="btn danger block" style="margin-top:12px">Eliminar mi cuenta</button></form>` : `<div class="note warn section">${icon('alert')}<div class="small">Antes hay que cancelar o terminar lo que está en curso. <a href="/reservas">Ver mis reservas</a></div></div>`}
    <p class="small muted section">¿Solo quieres dejar de recibir novedades? Desactívalas en <a href="/cuenta">Cuenta</a>.</p></div>` };
});
act('doClose', async (f, data) => {
  try { await api('/me/close', { method: 'POST', body: { confirm: data.confirm } }); store.del('ch.token'); S.me = null; toast('Cuenta eliminada'); navigate('/buscar', { replace: true }); } catch (e) { toast(e.message); }
});
route('/cuenta/datos', () => {
  if (!requireLogin('Entra para ver tus datos')) return { body: '' };
  const pending = store.sget('ch.newContact');
  const test = store.sget('ch.newTestCode');
  return { title: 'Datos personales', body: `<div class="pad section">
    <form data-submit="saveMe"><label class="field"><span class="lbl">Nombre y apellidos</span><input class="input" name="name" autocomplete="name" value="${esc(S.me?.name)}" required minlength="2"/></label><button class="btn primary block" style="margin-top:12px">Guardar nombre</button></form>
    <h2 class="h3 section">Correo o teléfono de acceso</h2><p class="small muted">Ahora: <b>${esc(S.me?.contact)}</b></p>
    ${pending ? `<form data-submit="contactVerify" style="margin-top:8px"><p class="small">Hemos enviado un código a <b>${esc(pending)}</b>.</p>${test ? `<p class="small note info">Modo de prueba: el código es <b class="num">${esc(test)}</b></p>` : ''}<label class="field"><span class="lbl">Código</span><input class="input num" name="code" inputmode="numeric" maxlength="6" required/></label><button class="btn primary block" style="margin-top:12px">Confirmar cambio</button><button type="button" class="btn ghost block" data-act="contactCancel">Cancelar</button></form>`
    : `<form data-submit="contactStart" style="margin-top:8px"><label class="field"><span class="lbl">Nuevo correo o teléfono</span><input class="input" name="contact" autocomplete="off" required/></label><button class="btn secondary block" style="margin-top:12px">Enviar código</button></form>`}
    <a class="list-item section" href="/cuenta/dispositivos">${icon('lock')}<span class="grow"><b>Dispositivos con sesión abierta</b></span>${icon('chev')}</a></div>` };
});
act('saveMe', async (f, data) => { try { const r = await api('/me', { method: 'PUT', body: { name: data.name } }); S.me = r.user; toast('Guardado'); } catch (e) { toast(e.message); } });
act('contactStart', async (f, data) => {
  try { const r = await api('/me/contact/start', { method: 'POST', body: { contact: data.contact } }); store.sset('ch.newContact', data.contact.trim()); if (r.testCode) store.sset('ch.newTestCode', r.testCode); rerender(); } catch (e) { toast(e.message); }
});
act('contactVerify', async (f, data) => {
  try { const r = await api('/me/contact/verify', { method: 'POST', body: { contact: store.sget('ch.newContact'), code: data.code } }); S.me = r.user; store.sdel('ch.newContact'); store.sdel('ch.newTestCode'); toast('Contacto actualizado'); rerender(); } catch (e) { toast(e.message); }
});
act('contactCancel', () => { store.sdel('ch.newContact'); store.sdel('ch.newTestCode'); rerender(); });
route('/cuenta/dispositivos', async () => {
  if (!requireLogin('Entra para ver tus dispositivos')) return { body: '' };
  const { sessions } = await api('/me/sessions');
  return { title: 'Dispositivos', body: `<div class="pad section"><p class="muted small">Aquí tienes abierta tu cuenta. Si no reconoces alguno, cierra su sesión.</p>
    ${sessions.map((x) => `<div class="list-item">${icon('lock')}<span class="grow"><b>${esc(x.device)}</b>${x.current ? ' <span class="chip xs">Este dispositivo</span>' : ''}<br><span class="xs muted">Último uso: ${esc(fmtStamp(x.lastSeen))}</span></span>${x.current ? '' : `<button class="btn secondary sm" data-act="endSession" data-id="${esc(x.id)}">Cerrar</button>`}</div>`).join('')}
    ${sessions.length > 1 ? '<button class="btn secondary block section" data-act="endOthers">Cerrar sesión en los demás</button>' : ''}</div>` };
});
act('endSession', async (el) => { await api(`/me/sessions/${el.dataset.id}`, { method: 'DELETE' }); toast('Sesión cerrada'); rerender(); });
act('endOthers', async () => { await api('/auth/logout-all', { method: 'POST', body: { keepCurrent: true } }); toast('Sesiones cerradas'); rerender(); });
route('/cuenta/viviendas', async () => {
  const { homes } = await api('/homes');
  return { title: 'Viviendas', body: `<div class="pad section">${homes.map((h) => `<div class="card" style="margin-top:8px"><p class="bold">${esc(h.alias)}</p><p class="small">${esc(h.address)} · ${esc(h.zone)}</p><p class="xs muted">Ascensor: ${h.lift ? 'sí' : 'no'} · Mascotas: ${esc(h.pets || 'no')} · Acceso: ${h.access ? 'guardado (privado)' : 'sin instrucciones'}</p></div>`).join('') || '<p class="muted">No tienes viviendas guardadas. Se añaden al reservar.</p>'}<p class="xs muted section">Solo quien viene a casa asignada ve la dirección exacta, durante el periodo de una visita confirmada.</p></div>` };
});
route('/cuenta/privacidad', async () => {
  const pub = await api('/me/public-data');
  return { title: 'Información pública', body: `<div class="pad section"><div class="card"><p class="bold">Como cliente</p><p class="small" style="margin-top:6px"><b>Ve quien viene a casa antes de aceptar:</b> ${esc(pub.client.visibleToPros.join(', '))}.</p><p class="small" style="margin-top:6px"><b>Privado:</b> ${esc(pub.client.private.join(', '))}.</p></div>${pub.pro ? `<div class="card section"><p class="bold">Como profesional</p><p class="small" style="margin-top:6px"><b>Público:</b> ${esc(pub.pro.public.join(', '))}.</p><p class="small" style="margin-top:6px"><b>Privado:</b> ${esc(pub.pro.private.join(', '))}.</p></div>` : ''}<p class="xs muted section">Los datos privados nunca se incluyen en búsquedas, mapas, analítica ni enlaces compartidos.</p></div>` };
});
route('/cuenta/bloqueados', async () => {
  const { conversations } = await api('/conversations');
  const b = conversations.filter((c) => c.blockedByMe);
  return { title: 'Bloqueados', body: `<div class="pad section">${b.map((c) => `<div class="list-item">${avatar(c, 40)}<span class="grow"><b>${esc(c.title)}</b></span><button class="btn secondary sm" data-act="unblock" data-conv="${c.id}">Desbloquear</button></div>`).join('') || '<p class="muted">No has bloqueado a nadie.</p>'}</div>` };
});

// ───────── 38 · Avisos ─────────
route('/avisos', async () => {
  if (!requireLogin('Entra para ver tus avisos')) return { body: '' };
  const { notifications } = await api('/notifications');
  const action = notifications.filter((n) => n.kind === 'action' && !n.read);
  const info = notifications.filter((n) => !(n.kind === 'action' && !n.read));
  const groups = {};
  for (const n of info) (groups[n.group || n.id] = groups[n.group || n.id] || []).push(n);
  const item = (n) => `<a class="list-item" href="${esc(n.link)}" data-act="openNotif" data-id="${n.id}" data-link="${esc(n.link)}"><span class="ic" style="color:${n.kind === 'action' ? 'var(--frambuesa)' : 'var(--ciruela-suave)'}">${icon(n.kind === 'action' ? 'alert' : 'bell')}</span><span class="grow"><span class="${n.read ? '' : 'bold'}">${esc(n.text)}</span><br><span class="xs muted">${esc(fmtStamp(n.at))}</span></span>${icon('chev')}</a>`;
  const perm = 'Notification' in window ? Notification.permission : 'unsupported';
  const body = `<div class="pad section">
    <div class="row between"><h2 class="h3">Pendiente de ti</h2>${notifications.some((n) => !n.read) ? '<button class="link-btn small" data-act="readAll">Marcar todo como leído</button>' : ''}</div>
    <div class="card" style="margin-top:8px;padding-top:4px;padding-bottom:4px">${action.map(item).join('') || '<p class="small muted" style="padding:12px 0">Nada pendiente.</p>'}</div>
    <h2 class="h3" style="margin-top:24px">Información</h2>${Object.values(groups).map((g) => `<div class="card" style="margin-top:8px;padding-top:4px;padding-bottom:4px">${g.map(item).join('')}</div>`).join('') || '<p class="small muted">Sin avisos.</p>'}
    <div class="card flat section"><p class="bold">Canales</p><p class="small muted">El buzón de la aplicación siempre está activo.</p>${perm === 'denied' ? '<p class="small">Has bloqueado los avisos del navegador. Seguirás viéndolos aquí.</p>' : perm === 'default' ? '<button class="btn secondary sm" data-act="askNotif" style="margin-top:8px">Activar avisos del navegador</button>' : perm === 'granted' ? '<p class="small badge-ok">Avisos del navegador activados.</p>' : ''}<a class="btn ghost block" style="margin-top:8px" href="/avisos/preferencias">${icon('gear', 'sm')} Qué te avisamos y cuándo</a></div></div>`;
  return { title: 'Avisos', body };
});
route('/avisos/preferencias', async () => {
  if (!requireLogin('Entra para elegir tus avisos')) return { body: '' };
  const p = S.me.prefs;
  const cats = [['mensajes', 'Mensajes nuevos'], ['recordatorios', 'Recordatorios: mañana viene alguien o falta tu respuesta'], ['visitas', 'Visitas: llegadas, cierres y cancelaciones'], ['solicitudes', 'Solicitudes nuevas y respuestas'], ['cambios', 'Cambios de horario'], ['pagos', 'Pagos, recibos y transferencias']];
  const opts = (sel) => { let o = ''; for (let t = 0; t < 24 * 60; t += 30) o += `<option value="${t}" ${t === sel ? 'selected' : ''}>${fmtTime(t)}</option>`; return o; };
  const body = `<form class="pad section" data-submit="savePrefs">
    <p class="small muted">El buzón de Avisos guarda siempre todo. Esto decide qué te avisamos fuera de la app (avisos del navegador). El correo y los SMS todavía no están conectados.</p>
    <fieldset class="field"><legend class="lbl">Avisarme de</legend>${cats.map(([k, l]) => `<label class="check"><input type="checkbox" name="cat_${k}" ${p.cats[k] ? 'checked' : ''}/> ${l}</label>`).join('')}</fieldset>
    <fieldset class="field"><legend class="lbl">Horas de descanso</legend><label class="check"><input type="checkbox" name="quiet" ${p.quiet.enabled ? 'checked' : ''}/> No avisarme durante estas horas</label><div class="row" style="gap:8px"><label class="field grow" style="margin-top:0"><span class="lbl small">Desde</span><select class="input" name="from">${opts(p.quiet.from)}</select></label><label class="field grow" style="margin-top:0"><span class="lbl small">Hasta</span><select class="input" name="to">${opts(p.quiet.to)}</select></label></div></fieldset>
    <fieldset class="field"><legend class="lbl">Pantalla de bloqueo</legend><label class="check"><input type="checkbox" name="lockDetail" ${p.lockDetail ? 'checked' : ''}/> Mostrar el detalle (nombres, horas e importes)</label><p class="xs muted">Si no lo marcas, verás solo «Tienes un mensaje nuevo» o «Hay un cambio de horario por revisar».</p></fieldset>
    <div id="formErr"></div><button class="btn primary block section">Guardar</button></form>`;
  return { title: 'Qué te avisamos', body, backTo: '/avisos' };
});
act('savePrefs', async (f, d) => {
  const cats = {}; for (const k of ['mensajes', 'recordatorios', 'visitas', 'solicitudes', 'cambios', 'pagos']) cats[k] = !!d[`cat_${k}`];
  try { const r = await api('/me/prefs', { method: 'PUT', body: { cats, quiet: { enabled: !!d.quiet, from: Number(d.from), to: Number(d.to) }, lockDetail: !!d.lockDetail } }); S.me.prefs = r.prefs; toast('Preferencias guardadas'); navigate('/avisos', { replace: true }); }
  catch (e) { const b = document.getElementById('formErr'); if (b) b.innerHTML = `<div class="note bad" role="alert">${icon('alert')}<div>${esc(e.message)}</div></div>`; }
});
act('openNotif', async (el) => { try { await api('/notifications/read', { method: 'POST', body: { ids: [el.dataset.id] } }); } catch {} navigate(el.dataset.link); loadMe(); });
act('readAll', async () => { await api('/notifications/read', { method: 'POST', body: { all: true } }); await loadMe(); rerender(); });
act('askNotif', async () => { const p = await Notification.requestPermission(); toast(p === 'granted' ? 'Avisos activados' : 'Sin permiso: seguirás viendo los avisos aquí'); rerender(); });
