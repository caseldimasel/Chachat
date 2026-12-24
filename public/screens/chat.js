// Mensajes. El chat es donde se organizan las dos personas: arriba, la próxima visita; abajo, el botón «+»
// con lo que toca en ese momento; en medio, los mensajes y las propuestas, que se responden sin salir.
// Las tarjetas se pintan con lo que pasa ahora (server/organizar.js): nunca enseñan una hora que ya no vale.
import { route, act, api, navigate, rerender, S, store, esc, icon, avatar, portrait, money, toast, panel, announce, nowMs, statusText, uidLocal, confirmDlg, askText, loc, shrinkImage, busy } from '../core.js';
import { tasksPhrase } from '../shared/catalog.js';
import { mensajeInicial, sugerencias } from '../shared/mensajes.js';
import { expandSpec } from '../shared/schedule.js';
import { fmtTime, fmtDayNum, fmtDateLong, fmtStamp, durLabel, durShort, addDays, weekday, mondayOf, localParts, cap, daysLabel } from '../shared/time.js';
import { draft, specOf } from './search.js';
import { openWeek, openMove, dayTime, dayTimeShort, weekTitle } from './semana.js';
import { openFixed } from './fijas.js';
import { openTasks } from './tareas.js';
import { span, chip, rangeText } from './horas.js';
import { canRecord, recordVoice, voiceBubble } from './voz.js';
import { mediaAttr, fillMedia } from './medios.js';
import { openPay, payFoot, payDays, howText } from './pagar.js';
import { caps } from './invitar.js';

// ───────── Lista de conversaciones ─────────
route('/mensajes', async () => {
  if (!S.me) return { title: 'Mensajes', header: `<header class="appbar"><h1 style="margin-left:12px">Mensajes</h1></header>`, body: `<div class="pad empty"><p class="big">Tus conversaciones aparecerán aquí</p><p class="muted">Puedes explorar sin cuenta. Para escribir te pediremos entrar.</p><a class="btn primary" style="margin-top:16px" href="/acceso?motivo=${encodeURIComponent('Entra para ver tus mensajes')}&next=/mensajes">Entrar</a></div>` };
  const { conversations } = await api('/conversations');
  const body = `<div class="pad">${conversations.length ? conversations.map((c) => `<a class="list-item" href="/mensajes/${c.id}">${avatar(c, 52)}<span class="grow"><span class="row between"><b>${esc(c.title)}</b><span class="xs muted">${c.last ? fmtStamp(c.last.at) : ''}</span></span><span class="small ${c.unread ? 'bold' : 'muted'}" style="display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${c.last ? `${c.last.mine ? 'Tú: ' : ''}${esc(c.last.text)}` : 'Sin mensajes'}</span>${c.blocked ? '<span class="chip bad xs">Bloqueada</span>' : ''}</span>${c.unread ? `<span class="chip" style="background:var(--frambuesa);color:#fff" aria-label="${c.unread} sin leer">${c.unread}</span>` : ''}</a>`).join('') : `<div class="empty"><p class="big">${caps().group ? 'Todavía no hay nadie' : 'Aún no has escrito a nadie'}</p><p class="muted">${caps().group ? 'Invita a la otra persona con un enlace.' : 'Elige a una persona y escríbele para conoceros. Es gratis y no te compromete.'}</p>${caps().group ? '<a class="btn primary" style="margin-top:16px" href="/invitar">Invitar</a>' : ''}${S.me.activeMode === 'pro' ? '' : '<a class="btn primary" style="margin-top:16px" href="/buscar">Ver quién limpia cerca de ti</a>'}</div>`}</div>`;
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
  <form class="cmp ${draftTxt ? 'has' : ''}" data-submit="sendMsg" data-key="${esc(key)}" data-conv="${esc(convId || '')}" data-profile="${esc(profileId || '')}">${convId ? `<button type="button" class="cmp-att" data-act="chatPlus" data-conv="${esc(convId)}" aria-label="Organizar, compartir y más">${icon('plus')}</button><input type="file" id="chatFile" accept="image/jpeg,image/png" class="sr-only" tabindex="-1" aria-hidden="true" data-change="sendPhoto" data-conv="${esc(convId)}"/>` : ''}<label class="sr-only" for="msg">Mensaje</label><textarea id="msg" name="text" rows="1" placeholder="Mensaje" data-input="draftSave" data-key="${esc(key)}">${esc(draftTxt)}</textarea>${convId && canRecord() ? `<button type="button" class="cmp-mic" data-act="voice" data-conv="${esc(convId)}" aria-label="Grabar una nota de voz">${icon('mic')}</button>` : ''}<button class="cmp-send" aria-label="Enviar">${icon('send')}</button></form></div>`;
}
act('sendPhoto', async (el) => {
  const file = el.files[0]; if (!file) return;
  try {
    const image = await shrinkImage(file, 1000);
    await api(`/conversations/${el.dataset.conv}/messages`, { method: 'POST', body: { image, text: '', clientMsgId: uidLocal() } });
    rerender();
  } catch (e) { toast(e.message || 'No hemos podido enviar la foto'); }
});
act('voice', (el) => recordVoice(el.closest('.composer'), async (audio) => { await api(`/conversations/${el.dataset.conv}/messages`, { method: 'POST', body: { audio, clientMsgId: uidLocal() } }); rerender(); }));
act('viewPhoto', (el) => { if (!el.querySelector('img')?.src) return; panel(`<img src="${esc(el.querySelector('img').src)}" alt="Foto del chat" style="width:100%;border-radius:14px"/><button class="btn secondary block" data-close style="margin-top:12px">Cerrar</button>`, { label: 'Foto' }); });
act('suggest', (el) => { const t = document.getElementById('msg'); t.value = el.dataset.t; t.focus(); store.set(`ch.draft.${t.dataset.key}`, t.value); t.form?.classList.add('has'); announce('Pregunta copiada. Pulsa Enviar para mandarla.'); });
const genText = () => document.getElementById('genCard')?.dataset.t || '';
const fillMsg = (t, { focusSend = false } = {}) => {
  const ta = document.getElementById('msg'); if (!ta) return;
  ta.value = t; store.set(`ch.draft.${ta.dataset.key}`, t); ta.form?.classList.toggle('has', !!t);
  ta.style.height = 'auto'; ta.style.height = Math.min(140, ta.scrollHeight) + 'px';
  document.getElementById('genCard')?.remove();
  document.querySelector('.composer .suggest')?.remove();
  if (focusSend) { document.querySelector('.cmp-send')?.focus(); announce('Mensaje preparado. Pulsa Enviar para mandarlo.'); } else { ta.focus(); ta.setSelectionRange(t.length, t.length); }
};
act('genUse', () => fillMsg(genText(), { focusSend: true }));
act('genEdit', () => fillMsg(genText()));
act('genOwn', () => fillMsg(''));
act('draftSave', (el) => { store.set(`ch.draft.${el.dataset.key}`, el.value); el.form?.classList.toggle('has', !!el.value.trim()); el.style.height = 'auto'; el.style.height = Math.min(140, el.scrollHeight) + 'px'; });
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
      if (list) { list.insertAdjacentHTML('beforeend', pendingHtml(f.dataset.conv, m)); const ta = f.querySelector('textarea'); if (ta) { ta.value = ''; ta.style.height = 'auto'; ta.form.classList.remove('has'); } window.scrollTo(0, document.body.scrollHeight); }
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
        <p class="xs muted">Cámbialo como quieras antes de enviarlo.</p></div>` : ''}
      <p class="xs muted center" style="margin-top:12px">No compartas tu teléfono ni tu dirección.</p></div>`;
  const head = `<header class="appbar"><button class="icon-btn" data-act="back" data-fallback="/p/${p.id}" aria-label="Volver">${icon('back')}</button><a class="chat-head" href="/p/${p.id}">${portrait(p, 40)}<span><b>${esc(p.firstName)}</b><span class="small">Ver perfil</span></span></a><button class="icon-btn" data-act="chatMenu" aria-label="Más opciones">${icon('more')}</button></header>`;
  return { title: p.displayName, header: head, body, tabs: false, footer: composer(`p.${p.id}`, null, p.id, { suggest: !gen }), mainClass: 'with-action' };
});

// ───────── Conversación ─────────
const LAST = {}; // lo último que se ha pintado de cada conversación (para el «+» y los paneles)
const NEAR = new Set(['text', 'image', 'audio', undefined]);
const other = (r) => (r.conversation.isClient ? r.profile.firstName : r.conversation.title);
const rel = (id) => `/relacion/${encodeURIComponent(id)}`;

route('/mensajes/:id', async ({ params, query }) => {
  // Un aviso puede pedir que se abra ya la semana: se guarda y se limpia la dirección para no repetirlo.
  if (query.semana) { store.sset('ch.openWeek', { conv: params.id, from: query.semana === '1' ? null : query.semana }); navigate(`/mensajes/${params.id}`, { replace: true }); return { body: '' }; }
  const r = await api(`/conversations/${params.id}`);
  const c = r.conversation, N = r.now, name = other(r);
  LAST[c.id] = r; lookAt(c.id);
  const list = r.messages;
  const near = (a, b) => a && b && NEAR.has(a.kind) && NEAR.has(b.kind) && a.mine === b.mine && Math.abs(b.at - a.at) < 5 * 60000;
  const lastMine = [...list].reverse().find((m) => m.mine && NEAR.has(m.kind))?.id;
  // De cada propuesta solo cuenta la última tarjeta: las anteriores quedan en una línea.
  const newest = {}; list.forEach((m) => { if (m.kind === 'proposal') newest[m.requestId] = m.id; });
  let day = '';
  const msgs = list.map((m, i) => {
    const d = localParts(m.at).date, sep = d !== day ? `<p class="day-sep">${esc(dayName(d))}</p>` : ''; day = d;
    return sep + msgHtml(m, r, { cont: !sep && near(list[i - 1], m), meta: !near(m, list[i + 1]), sent: m.id === lastMine, old: m.kind === 'proposal' && newest[m.requestId] !== m.id });
  }).join('') + (pendingMsgs[c.id] || []).map((m) => pendingHtml(c.id, m)).join('');
  const recovered = store.get(`ch.draft.c.${c.id}`) && !list.length;
  const saved = query.propuesta && store.sget('ch.booking');
  const body = `<div data-pname="${esc(name)}"></div><div class="chat" id="chatList" aria-live="polite">${msgs || `<p class="sys">${N.linked ? 'Ya podéis organizaros.' : 'Pregunta lo que necesites.'}</p>`}${N.wasLinked ? '<p class="sys">Ya no os organizáis juntos. Para volver, enviad otra invitación.</p>' : ''}${recovered ? '<p class="sys">Tu mensaje sigue en el cuadro. Pulsa «Enviar» para mandarlo.</p>' : ''}
    ${saved ? `<div class="msg-card mine"><p class="mc-k">Propuesta guardada</p><p class="mc-t">${expandSpec(saved.spec).length} ${expandSpec(saved.spec).length === 1 ? 'visita' : 'visitas'}</p><p class="small muted">No se envía hasta que lo pidas.</p><div class="mc-b"><button class="btn primary block" data-act="sendSavedProposal" data-conv="${c.id}">Enviar como propuesta</button></div></div>` : ''}
    ${c.blocked ? `<p class="sys">Conversación bloqueada${c.blockedByMe ? ` por ti. <button class="link-btn" data-act="unblock" data-conv="${c.id}">Desbloquear</button>` : ''}</p>` : ''}</div>`;
  const profileHref = N.relationId && (!c.isClient || N.linked || N.wasLinked) ? rel(N.relationId) : c.isClient ? `/p/${c.profileId}` : null;
  const face = c.isClient ? portrait(r.profile, 40) : avatar(c, 40);
  const inner = `${face}<span><b>${esc(name)}</b><span class="small">${N.linked ? esc(c.isClient ? N.place.replace(` de ${S.me.name.split(' ')[0]}`, '') : N.place) : c.isClient ? 'Ver perfil' : N.relationId ? 'Ver su casa' : 'Hogar'}</span></span>`;
  const head = `<div class="chat-top"><header class="appbar"><button class="icon-btn" data-act="back" data-fallback="/mensajes" aria-label="Volver">${icon('back')}</button>${profileHref ? `<a class="chat-head" href="${profileHref}">${inner}</a>` : `<span class="chat-head">${inner}</span>`}<button class="icon-btn" data-act="chatMenu" data-conv="${c.id}" aria-label="Más opciones">${icon('more')}</button></header>${subHead(r)}</div>`;
  return { title: name, header: head, body, tabs: false, footer: c.blocked ? '' : composer(`c.${c.id}`, c.id, null, { pro: !c.isClient, cta: cta(r), suggest: !list.length && !N.linked }), mainClass: 'with-action', noFocus: true, ownScroll: true, mount: () => mountChat(c.id, r.rev) };
});
const dayName = (d) => { const t = localParts(nowMs()).date; return d === t ? 'Hoy' : d === addDays(t, -1) ? 'Ayer' : fmtDayNum(d); };
// Debajo del nombre: qué toca ahora y los tres sitios a los que se va desde aquí.
function subHead(r) {
  const N = r.now, s = r.summary, c = r.conversation;
  if (!N.relationId) return '';
  const v = N.live || N.next;
  const line = N.open ? `<a class="chat-next" href="/visitas/${N.open.id}"><span>${esc(cap(fmtDayNum(N.open.date)))}</span><b>${c.isClient ? `¿Ha venido ${esc(other(r))}?` : '¿Has terminado?'}</b>${icon('chev', 'sm')}</a>`
    : N.live ? `<a class="chat-next" href="/visitas/${v.id}"><span>Ahora</span><b>Hasta las ${fmtTime(v.start + v.dur)}</b>${icon('chev', 'sm')}</a>`
    : v ? `<a class="chat-next" href="/visitas/${v.id}"><span>Próxima<i class="w-l"> visita</i></span><b>${esc(dayTimeShort(v))}</b>${icon('chev', 'sm')}</a>`
      : s && ['enviada', 'contrapropuesta'].includes(s.status) ? `<p class="chat-next"><span>${s.pendingWith === (c.isClient ? 'client' : 'pro') ? 'Te toca responder' : `Esperando a ${esc(other(r))}`}</span></p>` : '';
  const L = (p, l) => `<a href="${rel(N.relationId)}/${p}">${l}</a>`;
  return `${line}<nav class="chat-links" aria-label="Con ${esc(other(r))}">${L('calendario', 'Calendario')}${L('tareas', 'Tareas')}${L('pagos', 'Pagos')}</nav>`;
}
// Como mucho, un botón encima del teclado: lo más útil en este momento.
function cta(r) {
  const N = r.now, c = r.conversation, s = r.summary, d = `data-conv="${c.id}"`;
  const one = (inner) => `<div class="chat-cta">${inner}</div>`;
  const open = s && ['enviada', 'contrapropuesta', 'pendiente_pago', 'pago_fallido'].includes(s.status);
  if (c.isClient) {
    if (N.failed) return one(`<a class="btn primary" href="/cuenta/pagos">No se ha podido cobrar · Revisar</a>`);
    if (N.ended && r.requests) return one(`<a class="btn primary" href="/visitas/${N.ended.id}/cierre">Confirmar la visita del ${esc(fmtDayNum(N.ended.date).toLowerCase())}</a>`);
    if (N.direct && N.owed && !N.live) return one(`<button type="button" class="btn secondary" data-act="payOpen" data-rel="${esc(N.relationId)}">Falta pagar ${money(N.owed.cents)}</button>`);
    if (N.last?.left?.length) return one(`<button type="button" class="btn secondary" data-act="carry" data-id="${N.last.id}">Pasar lo pendiente a la próxima visita</button>`);
  } else if (N.live) return one(`<a class="btn primary" href="/visitas/${N.live.id}">Ver la visita de hoy</a>`);
  if (!N.published || open || N.live) return '';
  if (N.usual) return one(`<button type="button" class="btn primary" data-act="weekUsual" ${d}>${icon('calendar', 'sm')} Poner las visitas de siempre</button>`);
  if (!N.known) return c.isClient ? one(`<button type="button" class="btn primary" data-act="weekOpen" ${d}>${icon('calendar', 'sm')} Pedir una visita</button>`) : one(`<button type="button" class="btn primary" data-act="shareHours" ${d}>${icon('calendar', 'sm')} Compartir mis horas libres</button>`);
  if (!N.nextWeek.visits && !N.nextWeek.waiting && !N.nextWeek.skip && N.arrangement.mode !== 'marcha') return one(`<button type="button" class="btn secondary" data-act="weekOpen" ${d} data-from="${N.nextWeek.from}">Organizar la próxima semana</button>`);
  return '';
}
// Se abre por el último mensaje. Al repintar, si se estaba leyendo más arriba, no se mueve, salvo que se acabe de enviar algo.
let VIEW = { id: null, last: null, y: null };
const lookAt = (id) => { const same = VIEW.id === id && document.getElementById('chatList'); VIEW.y = same && window.scrollY + window.innerHeight < document.body.scrollHeight - 160 ? window.scrollY : null; };
function mountChat(id, rev) {
  const o = store.sget('ch.openWeek');
  const m = LAST[id]?.messages.at(-1), sentNow = m && m.id !== VIEW.last && m.mine;
  const y = VIEW.id === id && !sentNow ? VIEW.y : null, go = () => window.scrollTo(0, y ?? document.body.scrollHeight);
  VIEW = { id, last: m?.id || null, y: null };
  fillMedia(document.getElementById('chatList'));
  go(); requestAnimationFrame(go);
  if (o && o.conv === id) { store.sdel('ch.openWeek'); openWeek({ conv: id, from: o.from || undefined }); }
  const iv = setInterval(async () => {
    if (!document.getElementById('chatList') || loc().pathname !== `/mensajes/${id}`) return clearInterval(iv);
    if (document.hidden || document.querySelector('.backdrop, .rec')) return; // no se mueve nada mientras se está eligiendo o grabando
    try {
      const n = await api(`/conversations/${id}/rev`);
      if (n.rev === rev || !document.getElementById('chatList') || document.querySelector('.backdrop, .rec')) return;
      clearInterval(iv);
      const had = document.activeElement?.id === 'msg';
      await rerender();
      if (had) document.getElementById('msg')?.focus({ preventScroll: true });
    } catch { /* sin conexión: se vuelve a mirar en unos segundos */ }
  }, 4000);
}

// ───────── Mensajes y tarjetas ─────────
const li = (html) => `<ul class="mc-l">${html}</ul>`;
// Fechas de una propuesta: hasta cuatro, una por línea; si son más, se resumen por día y hora.
function dates(slots, gone = []) {
  const off = (s) => gone.some((g) => g.date === s.date && g.start === s.start);
  if (slots.length <= 4) return li(slots.map((s) => `<li>${off(s) ? `<s>${esc(dayTime(s))}</s>` : esc(dayTime(s))}</li>`).join(''));
  const by = new Map();
  for (const s of slots) { const k = `${s.start}|${s.dur}`; (by.get(k) || by.set(k, new Set()).get(k)).add(weekday(s.date)); }
  const lines = [...by].slice(0, 3).map(([k, d]) => { const [a, m] = k.split('|').map(Number); return `<li>${esc(cap(daysLabel([...d].sort())))}, ${fmtTime(a)}–${fmtTime(a + m)}</li>`; }).join('');
  return `${li(lines)}<p class="small muted">Del ${esc(fmtDayNum(slots[0].date).toLowerCase())} al ${esc(fmtDayNum(slots.at(-1).date).toLowerCase())}</p>`;
}
const card = (mine, k, inner, cls = '') => `<div class="msg-card ${mine ? 'mine' : ''} ${cls}"><p class="mc-k">${esc(k)}</p>${inner}</div>`;
const btns = (...b) => { const l = b.filter(Boolean); return l.length ? `<div class="mc-b">${l.join('')}</div>` : ''; };
const B = (act_, cls, label, data = '') => `<button type="button" class="btn ${cls}" data-act="${act_}" ${data}>${label}</button>`;
const ended = (t) => `<p class="mc-st">${t}</p>`;

function proposalCard(m, r, old) {
  const q = r.requests[m.requestId], c = r.conversation, role = c.isClient ? 'client' : 'pro', name = other(r);
  if (!q) return '';
  if (old) return `<p class="sys">${m.mine ? 'Propusiste' : `${esc(name)} propuso`} otras horas</p>`;
  const v = q.version, open = ['enviada', 'contrapropuesta'].includes(q.status), mineNow = open && q.pendingWith === role;
  const by = v.by ? v.by === role : m.mine;
  const gone = r.cards[m.id]?.gone || [];
  const total = c.isClient ? v.totalCents : v.proTotalCents, prev = q.previous ? (c.isClient ? q.previous.totalCents : q.previous.proTotalCents) : null;
  const min = v.slots.reduce((a, s) => a + s.dur, 0), n = v.slots.length;
  const fee = c.isClient ? v.slots.reduce((a, s) => a + (s.breakdown?.fee || 0) + (s.breakdown?.feeTax || 0), 0) : 0;
  const href = c.isClient ? (q.status === 'aceptada' ? `/reservas/${q.id}` : `/solicitudes/${q.id}`) : `/profesional/solicitudes/${q.id}`;
  const sum = `<div class="mc-sum"><span>${n === 1 ? '1 visita' : `${n} visitas`} · ${durShort(min)}</span><b class="num">${prev != null && prev !== total && open ? `<s class="muted">${money(prev)}</s> ` : ''}${money(total)}</b></div>${fee ? `<p class="xs muted">Incluye ${money(fee)} de gestión</p>` : c.isClient ? '' : '<p class="xs muted">Lo que recibirás</p>'}`;
  const note = v.note ? `<p class="small">«${esc(v.note)}»</p>` : '';
  const D = `data-req="${q.id}" data-conv="${c.id}"`;
  const alt = gone.length ? `<div class="mc-gone">${gone.slice(0, 3).map((g) => `<div><p class="small">${icon('alert', 'sm')} <b>${esc(fmtDayNum(g.date))}:</b> ${esc(g.reason || 'ya no está libre')}</p>${g.alt ? `<button type="button" class="hr-chip" data-act="propAlt" ${D} data-old="${g.date}|${g.start}" data-new="${g.alt.date}|${g.alt.start}|${g.alt.dur}">${esc(g.alt.date === g.date ? `A las ${fmtTime(g.alt.start)}` : dayTime(g.alt))}</button>` : ''}</div>`).join('')}</div>` : '';
  let foot;
  if (mineNow) foot = btns(!gone.length ? B('propYes', 'primary', n > 1 ? `Aceptar todo · ${money(total)}` : `Aceptar · ${money(total)}`, `${D} data-v="${v.v}" data-total="${total}"`) : '', B('propEdit', gone.length ? 'primary' : 'secondary', n > 1 ? 'Cambiar horas' : 'Proponer otra hora', D), n > 1 && gone.length < n ? B('propSome', 'secondary', 'Aceptar algunas', D) : '', B('rejectReq', 'ghost', 'No puedo', `data-id="${q.id}"`));
  else if (open) foot = `${ended(`Esperando a ${esc(name)}`)}${btns(B('propEdit', 'secondary', 'Cambiar horas', D), `<a class="btn ghost" href="${href}">Ver detalle</a>`)}`;
  else foot = `${ended(q.status === 'aceptada' ? `${icon('check', 'sm')} ${n === 1 ? 'Visita confirmada' : 'Visitas confirmadas'}` : esc(statusText.request[q.status]))}<a class="small mc-a" href="${href}">Ver detalle</a>`;
  return card(by, by ? 'Tu propuesta' : `${name} propone`, `${dates(v.slots, gone)}<p class="small muted">${esc(cap(tasksPhrase(q.tasks)))}</p>${note}${open ? alt : ''}${sum}${foot}`);
}
function changeCard(m, r) {
  const x = r.cards[m.id], name = other(r);
  if (!x) return '';
  const one = x.items.length === 1;
  const lines = li(x.items.slice(0, 4).map((i) => `<li><s class="muted">${esc(dayTime(i.from))}</s><br>${i.also ? `<s class="muted">${esc(dayTime(i.also))}</s><br>` : ''}<b>${esc(dayTime(i.to))}</b>${i.to.extra ? `<br><b>${esc(dayTime(i.to.extra))}</b>` : ''}</li>`).join('')) + (x.items.length > 4 ? `<p class="small muted">Y ${x.items.length - 4} más</p>` : '');
  const price = x.samePrice ? '<p class="small">El precio se mantiene.</p>' : x.money ? `<p class="small">Antes ${money(x.money.before)} · Ahora <b>${money(x.money.after)}</b></p>` : '';
  const ST = { aceptado: `${icon('check', 'sm')} Aceptado`, rechazado: 'No aceptado. Sigue como estaba.', retirado: 'Retirado', caducado: 'Sin respuesta. Sigue como estaba.', sustituido: 'Sustituido por otra propuesta' };
  const foot = x.canAnswer ? btns(B('chgYes', 'primary', 'Aceptar cambio', `data-id="${x.id}"`), one && !x.items[0].to.extra && !x.items[0].also ? B('chgOther', 'secondary', 'Proponer otra hora', `data-id="${x.id}" data-req="${x.requestId}" data-v="${x.items[0].visitId}"`) : '', B('chgNo', 'ghost', 'No puedo', `data-id="${x.id}"`))
    : x.status === 'pendiente' ? `${ended(`Esperando a ${esc(name)}. Hasta entonces sigue como estaba.`)}${btns(B('chgNo', 'ghost', 'Retirar', `data-id="${x.id}" data-w="1"`))}` : ended(ST[x.status] || esc(x.status));
  return card(x.mine, x.mine ? 'Tu cambio' : `${name} propone un cambio`, `${lines}${price}${x.note ? `<p class="small">«${esc(x.note)}»</p>` : ''}${foot}`);
}
function extCard(m, r) {
  const x = r.cards[m.id], name = other(r), c = r.conversation;
  if (!x) return '';
  const D = `data-id="${x.visitId}"`;
  const foot = x.canAnswer ? btns(B('respondExt', 'primary', `Aceptar · ${money(x.cents)}`, `${D} data-a="1"${c.isClient ? ` data-total="${x.newTotal}"` : ''}`), B('respondExt', 'secondary', 'Mantener la hora prevista', D))
    : ended(x.status === 'pendiente' ? `Esperando a ${esc(name)}` : x.status === 'aceptada' ? `${icon('check', 'sm')} Aceptado` : 'Se mantiene la hora prevista');
  return card(m.mine, m.mine ? 'Has pedido más tiempo' : `${name} ${x.by === 'pro' ? 'necesita más tiempo' : 'te pide más tiempo'}`, `<p class="mc-t">${durLabel(x.minutes)} más, hasta las ${fmtTime(x.newEnd)}</p><p class="small muted">${money(x.cents)} más</p>${foot}`);
}
function taskCard(m, r) {
  const x = r.cards[m.id], c = r.conversation;
  if (!x || x.old || !x.plan) return `<p class="sys">${m.mine ? 'Cambiaste' : `${esc(other(r))} cambió`} las tareas</p>`;
  const P = x.plan, list = (ids) => ids.map((id) => esc(P.names?.[id] || id));
  const first = P.first ? [P.first, ...P.tasks.filter((t) => t !== P.first)] : P.tasks;
  return card(m.mine, `Tareas · ${fmtDayNum(x.date)}`, `${li(list(first).map((t, i) => `<li>${P.first && i === 0 ? `<b>Primero, ${t.toLowerCase()}</b>` : t}</li>`).join(''))}${P.ifTime?.length ? `<p class="small"><b>Si queda tiempo:</b> ${list(P.ifTime).join(', ').toLowerCase()}</p>` : ''}${P.note ? `<p class="small">«${esc(P.note)}»</p>` : ''}${btns(c.isClient && x.status === 'confirmada' ? B('prepVisit', 'secondary', 'Cambiar', `data-id="${x.visitId}"`) : `<a class="btn secondary" href="/visitas/${x.visitId}">Ver la visita</a>`)}`);
}
function termCard(m, r) {
  const x = r.cards[m.id], name = other(r);
  if (!x) return '';
  const D = `data-id="${esc(x.relationId)}" data-t="${x.id}"`;
  const foot = x.canAnswer ? btns(B('termAnswer', 'primary', 'Aceptar', `${D} data-v="yes"`), B('termAnswer', 'ghost', 'No', `${D} data-v="no"`)) : ended(x.status === 'propuesto' ? `Esperando a ${esc(name)}` : x.status === 'aceptado' ? `${icon('check', 'sm')} Acordado` : 'No acordado');
  return card(m.mine, x.topic === 'organizacion' ? 'Cómo os organizáis' : m.mine ? 'Tu propuesta de acuerdo' : `${name} propone un acuerdo`, `<p class="mc-t">${x.remove ? 'Quitar: ' : ''}${esc(x.text)}</p>${foot}`);
}
const PERIOD = { semana: 'Esta semana', quincena: 'Estas dos semanas', mes: 'Este mes', visita: 'Visita' };
function periodCard(m, r) {
  const x = r.cards[m.id], N = r.now, c = r.conversation;
  if (!x) return '';
  return card(false, `${PERIOD[x.plan]} con ${other(r)}`, `<div class="mc-sum"><span>${x.count === 1 ? '1 visita' : `${x.count} visitas`} · ${durShort(x.minutes)}</span><b class="num">${money(x.cents)}</b></div><p class="mc-st">${x.failed ? 'No se ha podido cobrar' : `${icon('check', 'sm')} ${c.isClient ? 'Pagado' : 'Cobrado'} <span class="chip xs">simulado</span>`}</p>${N.relationId ? `<a class="small mc-a" href="${rel(N.relationId)}/pagos">Ver visitas y pagos</a>` : ''}`, 'center');
}
// Un pago anotado: lo dice quien paga y lo confirma quien lo recibe.
function paidCard(m, r) {
  const x = r.cards[m.id], c = r.conversation, name = other(r);
  if (!x) return '';
  return card(x.mine, x.mine ? 'Tu pago' : `${name} te ha pagado`, `<p class="mc-t"><b class="num">${money(x.cents)}</b> ${howText(x.how)}</p>${x.days.length ? `<p class="small muted">${esc(payDays(x.days))}</p>` : ''}${payFoot(x, x.relationId, c.isClient ? 'client' : 'pro', name)}`);
}
function availCard(m, r) {
  const x = r.cards[m.id], c = r.conversation, name = other(r);
  if (!x || x.old || x.over) return `<p class="sys">${m.mine ? 'Compartiste' : `${esc(name)} compartió`} sus horas libres</p>`;
  const k = m.mine ? 'Tus horas libres' : `Horas libres de ${name}`;
  if (!x.days.length) return card(m.mine, k, ended('Ya no queda ningún hueco'));
  const short = x.days.length > 7 ? x.days.slice(0, 7) : x.days;
  const rows = short.map((d) => `<li><span class="mc-d">${esc(fmtDayNum(d.date).split(' ').slice(0, 2).join(' ').replace(/^(\S{3})\S*/, '$1'))}</span><span class="hr-list">${d.free.map((f) => (x.canPick ? `<button type="button" class="hr-chip" data-act="weekPick" data-conv="${c.id}" data-d="${d.date}" data-s="${f.start}" aria-label="${esc(`${fmtDateLong(d.date)}, ${rangeText(f)}`)}">${rangeText(f)}</button>` : `<span class="hr-chip flat">${rangeText(f)}</span>`)).join('')}</span></li>`).join('');
  return card(m.mine, k, `<ul class="mc-av">${rows}</ul>${x.days.length > 7 ? `<p class="small muted">Y ${x.days.length - 7} días más</p>` : ''}${x.canPick ? btns(B('weekOpen', 'primary', 'Elegir horarios', `data-conv="${c.id}" data-from="${x.days[0].date}"`)) : ''}`);
}
const CARDS = { change: changeCard, extension: extCard, tasks: taskCard, term: termCard, period: periodCard, availability: availCard, paid: paidCard };
function msgHtml(m, r, { cont = false, meta = true, sent = false, old = false } = {}) {
  if (m.kind === 'proposal') return proposalCard(m, r, old);
  if (CARDS[m.kind]) return CARDS[m.kind](m, r);
  if (m.kind === 'system' && m.requestId && r.messages.some((x) => x.kind === 'proposal' && x.requestId === m.requestId)) return ''; // la tarjeta ya lo dice
  if (m.kind === 'system') return `<p class="sys">${esc(m.text)}</p>`;
  const t = meta ? `<div class="meta">${fmtTime(localParts(m.at).min)}${sent ? ' · Enviado' : ''}</div>` : '';
  const cls = `${m.mine ? 'mine' : 'theirs'} ${cont ? 'cont' : ''} ${meta ? '' : 'mid'}`;
  if (m.kind === 'audio') return voiceBubble(m, cls, t);
  if (m.kind === 'image') return `<div class="bubble photo ${cls}"><button class="ph" data-act="viewPhoto" aria-label="Ver la foto en grande"><img ${mediaAttr(m, m.image)} alt="Foto enviada"/></button>${m.text ? esc(m.text) : ''}${t}</div>`;
  return `<div class="bubble ${cls}">${esc(m.text)}${t}</div>`;
}

// ───────── Responder desde la tarjeta ─────────
async function acceptProposal(id, body) {
  try {
    const { request: q } = await api(`/requests/${id}/accept`, { method: 'POST', body });
    if (['pago_fallido', 'pendiente_pago'].includes(q.status)) return navigate(`/solicitudes/${id}`);
    toast(q.visits.filter((v) => v.status === 'confirmada').length === 1 ? 'Visita confirmada' : 'Visitas confirmadas');
  } catch (e) {
    if (e.data?.step) return navigate(`/solicitudes/${id}`); // falta la dirección o la tarjeta
    toast(e.message);
    if (e.data?.code === 'payout_onboarding' || /cuenta de cobro/i.test(e.message)) return navigate('/profesional/cobros');
  }
  return rerender();
}
act('propYes', (el) => busy(el, () => acceptProposal(el.dataset.req, { version: Number(el.dataset.v), ...(LAST[el.dataset.conv]?.conversation.isClient ? { expectedTotal: Number(el.dataset.total) } : {}) })));
act('propSome', (el) => {
  const r = LAST[el.dataset.conv], q = r.requests[el.dataset.req], client = r.conversation.isClient;
  const gone = Object.entries(r.cards).filter(([id]) => r.messages.find((m) => m.id === id)?.requestId === q.id).flatMap(([, x]) => x.gone || []);
  const cost = (s) => (client ? s.breakdown.total : s.breakdown.proReceives);
  const p = panel(`<h2>¿Cuáles te vienen bien?</h2><form>${q.version.slots.map((s, i) => { const off = gone.some((g) => g.date === s.date && g.start === s.start); return `<label class="check"><input type="checkbox" name="s" value="${i}" ${off ? 'disabled' : 'checked'}/> <span class="grow">${esc(dayTime(s))}${off ? '<br><span class="small muted">Ya no está libre</span>' : ''}</span><span class="num">${money(cost(s))}</span></label>`; }).join('')}<button class="btn primary block" style="margin-top:12px"></button><button type="button" class="btn ghost block" data-close>Ahora no</button></form>`, { label: 'Aceptar algunas visitas' });
  const f = p.el.querySelector('form'), b = f.querySelector('.primary');
  const picked = () => new FormData(f).getAll('s').map((i) => q.version.slots[i]);
  const paint = () => { const l = picked(); b.disabled = !l.length; b.textContent = l.length ? `Aceptar ${l.length} · ${money(l.reduce((a, s) => a + cost(s), 0))}` : 'Elige alguna'; };
  f.addEventListener('change', paint); paint();
  f.onsubmit = (e) => { e.preventDefault(); const l = picked(); p.close(); const all = l.length === q.version.slots.length; acceptProposal(q.id, { version: q.version.v, ...(all ? {} : { only: l.map((s) => `${s.date}|${s.start}`) }), ...(client ? { expectedTotal: l.reduce((a, s) => a + cost(s), 0) } : {}) }); };
});
act('propEdit', (el) => { const q = LAST[el.dataset.conv].requests[el.dataset.req]; openWeek({ conv: el.dataset.conv, mode: 'counter', requestId: q.id, preset: q.version.slots }); });
act('propAlt', (el) => {
  const q = LAST[el.dataset.conv].requests[el.dataset.req], [od, os] = el.dataset.old.split('|'), [d, s, m] = el.dataset.new.split('|');
  openWeek({ conv: el.dataset.conv, mode: 'counter', requestId: q.id, preset: q.version.slots.map((x) => (x.date === od && x.start === Number(os) ? { date: d, start: Number(s), dur: Number(m) } : x)) });
});
act('rejectReq', async (el) => { if (!await confirmDlg('¿Decir que no a esta propuesta?')) return; try { await api(`/requests/${el.dataset.id}/reject`, { method: 'POST', body: {} }); } catch (e) { toast(e.message); } rerender(); });
const answerChange = async (id, body, ok) => { try { await api(`/changes/${id}/respond`, { method: 'POST', body }); toast(ok); } catch (e) { toast(e.message); } rerender(); };
act('chgYes', (el) => busy(el, () => answerChange(el.dataset.id, { accept: true }, 'Cambio aceptado')));
act('chgNo', (el) => answerChange(el.dataset.id, el.dataset.w ? { withdraw: true } : { accept: false }, el.dataset.w ? 'Retirado' : 'Sigue como estaba'));
act('chgOther', (el) => openMove({ requestId: el.dataset.req, visitId: el.dataset.v, replaces: el.dataset.id }));
act('carry', async (el) => { try { const r = await api(`/visits/${el.dataset.id}/carry`, { method: 'POST', body: {} }); toast(`Añadido a la visita del ${fmtDayNum(r.date).toLowerCase()}`); } catch (e) { toast(e.message); } rerender(); });
act('weekPick', (el) => openWeek({ conv: el.dataset.conv, from: el.dataset.d, pick: { date: el.dataset.d, start: Number(el.dataset.s) } }));

// ───────── «+»: lo que se puede hacer, empezando por lo de ahora ─────────
act('chatPlus', (el) => {
  const r = LAST[el.dataset.conv]; if (!r) return;
  const N = r.now, c = r.conversation, client = c.isClient, conv = c.id, name = other(r), R = N.relationId;
  const go = (href) => () => navigate(href), vis = N.live || N.next;
  const L = [];
  const add = (when, ic, label, run) => { if (when) L.push({ ic, label, run }); };
  add(N.live && !N.live.waiting, 'clock', 'Más tiempo', () => moreTime(N.live.id, name));
  add(!client, 'calendar', 'Compartir horas libres', () => shareHours(conv, name));
  add(N.published && N.known, 'agenda', 'Organizar semana', () => openWeek({ conv, from: N.nextWeek.from }));
  add(N.published && !N.known, 'agenda', client ? 'Pedir visita' : 'Proponer visita', () => openWeek({ conv }));
  add(N.published && N.canRepeat, 'swap', 'Repetir semana', () => openWeek({ conv, from: N.nextWeek.from, repeat: true }));
  add(N.upcoming.length, 'edit', 'Cambiar una visita', () => pickVisit(r));
  add(client && N.next, 'list', 'Tareas', () => openTasks(N.next.id));
  add(!client && vis, 'list', 'Ver tareas', go(`/visitas/${vis?.id}`));
  add(N.direct && N.owed, 'euro', client ? 'Pagar' : 'Me ha pagado', () => openPay(R));
  add(!N.direct && client && (N.ended || N.owed || N.failed), 'euro', 'Pagar', go(N.ended ? `/visitas/${N.ended.id}/cierre` : N.failed ? '/cuenta/pagos' : `${rel(R)}/pagos`));
  add(true, 'image', 'Foto', () => document.getElementById('chatFile')?.click());
  add(N.published, 'repeat', 'Días fijos', () => openFixed({ conv }));
  add(R && N.known, 'sun', 'Vacaciones', go(client ? '/mi-hogar/fuera' : '/profesional/ausencias'));
  add(R, 'file', 'Acuerdos', go(`${rel(R)}/acuerdo`));
  add(R && !N.direct, 'help', 'Algo no va bien', go(`/ayuda/nueva${vis || N.ended ? `?visita=${(N.ended || vis).id}` : ''}`));
  const first = 6, cell = (x, i) => `<button type="button" class="plus-i" data-i="${i}" ${i >= first && L.length > first + 1 ? 'hidden' : ''}><span>${icon(x.ic)}</span>${esc(x.label)}</button>`;
  const p = panel(`<h2 class="sr-only">¿Qué quieres hacer?</h2><div class="plus-g">${L.map(cell).join('')}</div>${L.length > first + 1 ? '<button type="button" class="btn ghost block" data-more>Ver más</button>' : ''}`, { label: 'Organizar, compartir y más' });
  p.el.addEventListener('click', (e) => {
    if (e.target.closest('[data-more]')) { p.el.querySelectorAll('[hidden]').forEach((x) => { x.hidden = false; }); e.target.closest('[data-more]').remove(); p.el.querySelectorAll('.plus-i')[first]?.focus(); return; }
    const b = e.target.closest('[data-i]'); if (!b) return;
    p.close(); L[Number(b.dataset.i)].run();
  });
});
function pickVisit(r) {
  const c = r.conversation, L = r.now.upcoming;
  panel(`<h2>¿Qué visita?</h2>${L.map((v) => (v.changing ? `<p class="list-item"><span class="grow">${esc(dayTime(v))}<br><span class="small muted">Cambio por responder</span></span></p>` : `<button type="button" class="list-item wk-pick" data-close data-act="visitManage" data-req="${v.requestId}" data-v="${v.id}" data-role="${c.isClient ? 'client' : 'pro'}" data-dur="${v.dur}" data-label="${esc(dayTime(v))}"><span class="grow">${esc(dayTime(v))}</span>${icon('chev', 'sm')}</button>`)).join('')}<button type="button" class="btn ghost block" data-close>Ahora no</button>`, { label: 'Elegir visita' });
}
// Compartir horas libres: se elige qué días y se ve tal cual le va a llegar.
act('shareHours', (el) => shareHours(el.dataset.conv, LAST[el.dataset.conv] ? other(LAST[el.dataset.conv]) : ''));
export function shareHours(conv, name, from = null) {
  const today = localParts(nowMs()).date, mon = mondayOf(today), next = addDays(mon, 7);
  const O = [['Esta semana', today, addDays(mon, 6)], ['La próxima', next, addDays(next, 6)], ['Próximas dos semanas', today, addDays(mon, 13)], ['Elegir fechas', null, null]];
  const st = { k: 1, from: next, to: addDays(next, 6), pv: null, err: '' };
  if (from && from !== next) Object.assign(st, from <= today ? { k: 0, from: today, to: addDays(mon, 6) } : { k: 3, from, to: addDays(from, 6) });
  const html = () => `<h2>Compartir horas libres</h2><div class="hr-list">${O.map(([l], i) => chip(l, st.k === i, `data-o="${i}"`)).join('')}</div>
    ${st.k === 3 ? `<div class="row" style="gap:10px;margin-top:12px"><label class="field grow" style="margin-top:0"><span class="lbl">Desde</span><input class="input" type="date" name="from" min="${today}" value="${st.from}"/></label><label class="field grow" style="margin-top:0"><span class="lbl">Hasta</span><input class="input" type="date" name="to" min="${st.from}" value="${st.to}"/></label></div>` : ''}
    <div aria-live="polite" style="margin-top:12px">${st.err ? `<p class="small">${esc(st.err)}</p>` : !st.pv ? '<p class="small muted">Mirando tu agenda…</p>' : `<ul class="mc-av">${st.pv.days.map((d) => `<li><span class="mc-d">${esc(fmtDayNum(d.date).replace(/^(\S{3})\S*/, '$1'))}</span><span class="hr-list">${d.free.map((f) => `<span class="hr-chip flat">${rangeText(f)}</span>`).join('')}</span></li>`).join('')}</ul>`}</div>
    <button type="button" class="btn primary block" data-go style="margin-top:14px" ${st.pv ? '' : 'disabled'}>Enviar a ${esc(name)}</button><p class="xs muted center" style="margin-top:6px">Solo ve las horas libres.</p>`;
  const p = panel(html(), { label: 'Compartir horas libres' }), pn = p.el.querySelector('.panel');
  let turn = 0;
  const load = async (focus) => {
    const mine = ++turn; st.pv = null; st.err = ''; pn.innerHTML = html(); if (focus) pn.querySelector(focus)?.focus();
    try { const r = await api(`/conversations/${conv}/availability`, { method: 'POST', body: { from: st.from, to: st.to, preview: true } }); if (mine !== turn) return; st.pv = r.preview; } catch (e) { if (mine !== turn) return; st.err = e.message; }
    pn.innerHTML = html(); if (focus) pn.querySelector(focus)?.focus();
  };
  pn.addEventListener('click', async (e) => {
    const o = e.target.closest('[data-o]');
    if (o) { st.k = Number(o.dataset.o); if (st.k !== 3) [, st.from, st.to] = O[st.k]; return load(`[data-o="${st.k}"]`); }
    if (e.target.closest('[data-go]')) { try { await api(`/conversations/${conv}/availability`, { method: 'POST', body: { from: st.from, to: st.to } }); p.close(); toast(`Enviado a ${name}`); rerender(); } catch (err) { toast(err.message); } }
  });
  pn.addEventListener('change', (e) => { if (!e.target.name || !e.target.value) return; st[e.target.name] = e.target.value; if (st.to < st.from) st.to = st.from; load(`[name=${e.target.name}]`); });
  load();
}
// Más tiempo: cuánto, hasta cuándo y cuánto cuesta. Lo pide cualquiera; vale cuando la otra persona acepta.
act('moreTime', (el) => moreTime(el.dataset.id, el.dataset.name));
export async function moreTime(id, name) {
  let X;
  try { X = await api(`/visits/${id}/extension`); } catch (e) { return toast(e.message); }
  let sel = X.options.find((o) => o.minutes === 30 && o.ok) || X.options.find((o) => o.ok);
  if (!sel) return toast(X.options[0]?.reason || 'No hay más tiempo libre después');
  const html = () => { const no = X.options.find((o) => !o.ok); return `<h2>Más tiempo</h2><p class="small muted">Ahora termina a las ${fmtTime(X.end)}.</p><div class="hr-list" style="margin-top:10px">${X.options.map((o) => chip(durLabel(o.minutes), o === sel, `data-m="${o.minutes}" ${o.ok ? '' : 'disabled'}`)).join('')}</div>${no ? `<p class="small muted" style="margin-top:8px">${esc(no.reason)}</p>` : ''}
    <p class="av-line" aria-live="polite">Hasta las <b>${fmtTime(sel.newEnd)}</b> · <b>${money(sel.cents)}</b> más</p><button type="button" class="btn primary block" data-go>Pedir a ${esc(name)}</button><p class="xs muted center" style="margin-top:6px">Si no responde, termina a su hora.</p>`; };
  const p = panel(html(), { label: 'Más tiempo' }), pn = p.el.querySelector('.panel');
  pn.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-m]');
    if (b && !b.disabled) { sel = X.options.find((o) => o.minutes === Number(b.dataset.m)); pn.innerHTML = html(); pn.querySelector(`[data-m="${sel.minutes}"]`).focus(); return; }
    if (e.target.closest('[data-go]')) { try { await api(`/visits/${id}/extension`, { method: 'POST', body: { minutes: sel.minutes } }); p.close(); toast(`Enviado a ${name}`); rerender(); } catch (err) { toast(err.message); } }
  });
  return p;
}

act('chatMenu', (el) => {
  const conv = el.dataset.conv, N = LAST[conv]?.now, end = N?.linked, sup = !caps().group;
  const p = panel(`<h2>Opciones</h2>
    ${end ? `<button class="option" data-act="pairEnd" data-rel="${esc(N.relationId)}" data-name="${esc(other(LAST[conv]))}" data-close><span class="ic">${icon('close')}</span><span><b>Dejar de organizarnos</b></span></button>` : ''}
    ${conv ? `${sup ? '<button class="option" data-x="report"><span class="ic">' + icon('flag') + '</span><span><b>Denunciar</b></span></button>' : ''}<button class="option" data-x="block"><span class="ic">${icon('ban')}</span><span><b>Bloquear</b><br><span class="small muted">No podréis escribiros. Las visitas confirmadas se mantienen.</span></span></button>` : ''}
    ${sup ? `<a class="option" href="/ayuda/nueva"><span class="ic">${icon('help')}</span><span><b>Hablar con soporte</b></span></a>` : ''}`, { label: 'Opciones de la conversación' });
  p.el.querySelector('[data-x="report"]')?.addEventListener('click', async () => { const reason = await askText('¿Qué ha ocurrido? (lo verá soporte)'); if (reason == null) return; const r = await api(`/conversations/${conv}/report`, { method: 'POST', body: { reason } }); p.close(); toast(r.message); });
  p.el.querySelector('[data-x="block"]')?.addEventListener('click', async () => { if (!await confirmDlg('¿Bloquear esta conversación?')) return; await api(`/conversations/${conv}/block`, { method: 'POST' }); p.close(); rerender(); });
});
act('unblock', async (el) => { await api(`/conversations/${el.dataset.conv}/block`, { method: 'POST', body: { unblock: true } }); rerender(); });
act('sendSavedProposal', async (el) => {
  const b = store.sget('ch.booking');
  try { await api(`/conversations/${el.dataset.conv}/proposals`, { method: 'POST', body: { spec: b.spec, tasks: b.tasks, priorities: b.priorities, homeId: b.homeId === 'new' ? undefined : b.homeId } }); navigate(`/mensajes/${el.dataset.conv}`, { replace: true }); }
  catch (e) { toast(e.message); }
});
