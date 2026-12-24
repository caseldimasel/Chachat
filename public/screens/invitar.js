// Compartir Chachat entre dos teléfonos: entrar con clave, invitar con un enlace y unirse.
// El enlace lo manda cada persona por donde quiera. Desde aquí no se envía nada a nadie.
import { homeFields, homeBody } from './casa.js';
import { route, act, api, navigate, rerender, S, store, esc, icon, money, toast, panel, announce, setToken, busy, LOCAL, hrefOf, defaultHome, loadMe, confirmDlg, loc, logo } from '../core.js';
import { fmtTime, DAY_INITIALS, dayNameByIdx } from '../shared/time.js';

export const caps = () => S.config?.caps || {};
const first = (n) => String(n || '').split(' ')[0];
const err = (id) => `<p id="${id}" class="small err" role="alert"></p>`;
const showErr = (f, e) => { const el = f.querySelector('.err'); if (el) { el.textContent = e.message; el.scrollIntoView({ block: 'nearest' }); } announce(e.message); };
export const euros = (raw) => { const s = String(raw || '').trim().replace(/\s|€/g, '').replace(',', '.'); return /^\d+(\.\d{1,2})?$/.test(s) ? Math.round(Number(s) * 100) : null; };
export const eurIn = (cents) => (cents ? (cents / 100).toFixed(2).replace('.', ',').replace(/,00$/, '') : '');
export const afterLogin = () => {
  const intent = store.sget('ch.intent');
  const after = store.sget('ch.after') || (intent === 'pro' ? '/profesional' : defaultHome());
  store.sdel('ch.after'); store.sdel('ch.intent'); store.sdel('ch.testCode');
  navigate(after, { replace: true });
};

// ───────── Campos comunes ─────────
const contactField = (v = '') => `<label class="field"><span class="lbl">Móvil o correo</span><input class="input" name="contact" autocomplete="username" inputmode="email" autocapitalize="none" required value="${esc(v)}" placeholder="600 000 000"/></label>`;
const claveField = (label, name, auto, hint = '') => `<label class="field"><span class="lbl">${label}</span><span class="pw"><input class="input" type="password" name="${name}" autocomplete="${auto}" autocapitalize="none" required ${auto === 'new-password' ? 'minlength="8"' : ''} maxlength="200"/><button type="button" class="pw-b" data-act="pwShow" aria-pressed="false">Ver</button></span>${hint ? `<span class="hint">${hint}</span>` : ''}</label>`;
const nameField = `<label class="field"><span class="lbl">Tu nombre</span><input class="input" name="name" autocomplete="name" required minlength="2" maxlength="60"/></label>`;
const terms = '<p class="xs muted" style="margin-top:10px">Al continuar aceptas las <a href="/legal/terminos">condiciones</a> y la <a href="/legal/privacidad">privacidad</a>.</p>';
act('pwShow', (el) => { const i = el.parentNode.querySelector('input'), on = i.type === 'password'; i.type = on ? 'text' : 'password'; el.textContent = on ? 'Ocultar' : 'Ver'; el.setAttribute('aria-pressed', String(on)); i.focus(); });
const priceField = (cents) => `<label class="field"><span class="lbl">Precio por hora</span><span class="euro-in" style="max-width:150px"><input class="input num" name="eur" inputmode="decimal" required value="${eurIn(cents)}" placeholder="14"/><i aria-hidden="true">€</i></span></label>`;

// Días y horas de trabajo: se tocan los días y se ajusta con − y +.
let W = null;
const hoursBox = () => {
  const one = (k, l, t) => `<div class="hs"><span class="hs-l">${l}</span><div class="hs-c"><button type="button" data-act="wkMove" data-k="${k}" data-d="-30" aria-label="${l} antes">${icon('minus', 'sm')}</button><b class="num" aria-live="polite">${fmtTime(t)}</b><button type="button" data-act="wkMove" data-k="${k}" data-d="30" aria-label="${l} después">${icon('plus', 'sm')}</button></div></div>`;
  return `<div id="wk"><div class="wkd" role="group" aria-label="Días que trabajas">${DAY_INITIALS.map((x, i) => `<button type="button" class="hr-chip ${W.days.has(i + 1) ? 'on' : ''}" aria-pressed="${W.days.has(i + 1)}" aria-label="${dayNameByIdx(i + 1)}" data-act="wkDay" data-d="${i + 1}">${x}</button>`).join('')}</div><div class="hs-row">${one('start', 'Desde', W.start)}${one('end', 'Hasta', W.end)}</div></div>`;
};
const hoursField = () => { W ||= { days: new Set([1, 2, 3, 4, 5]), start: 8 * 60, end: 20 * 60 }; return `<fieldset class="field"><legend class="lbl">¿Cuándo puedes trabajar?</legend>${hoursBox()}<span class="hint">Luego puedes cambiarlo día a día.</span></fieldset>`; };
const weekly = () => ({ days: [...W.days], start: W.start, end: W.end });
const repaintW = () => { document.getElementById('wk').outerHTML = hoursBox(); };
act('wkDay', (el) => { const d = Number(el.dataset.d); W.days.has(d) ? W.days.delete(d) : W.days.add(d); repaintW(); });
act('wkMove', (el) => {
  const k = el.dataset.k, v = W[k] + Number(el.dataset.d);
  if (k === 'start' ? v < 0 || W.end - v < 60 : v > 24 * 60 || v - W.start < 60) return;
  W[k] = v; repaintW();
});
// Qué sitio es: los que ya tiene o uno nuevo.
const placePick = (homes, legend) => `${homes.length ? `<fieldset class="field"><legend class="lbl">${legend}</legend><div class="chips">${homes.map((h, i) => `<label class="chip-opt"><input type="radio" name="homeId" value="${h.id}" data-change="placePick" ${i ? '' : 'checked'}/> ${esc(h.alias || h.name)}</label>`).join('')}<label class="chip-opt"><input type="radio" name="homeId" value="" data-change="placePick"/> Otro sitio</label></div></fieldset>` : ''}<div id="newPlace" ${homes.length ? 'hidden' : ''}>${homeFields({}, { free: true, short: true })}</div>`;
const syncPlace = () => { const box = document.getElementById('newPlace'); if (box) for (const i of box.querySelectorAll('input')) i.disabled = box.hidden; };
act('placePick', (el) => { document.getElementById('newPlace').hidden = !!el.value; syncPlace(); });

// ───────── Entrar ─────────
export function accessView(query) {
  if (query.next) store.sset('ch.after', query.next);
  const body = caps().setup && !query.entrar ? `<div class="pad section">
    <div style="margin-bottom:18px">${logo({ white: false, width: 150 })}</div>
    <h1>Pon en marcha tu Chachat</h1><p class="muted" style="margin-top:6px">Crea tu cuenta y luego invita a la otra persona con un enlace.</p>
    <form data-submit="claveNew" data-setup="1" novalidate>
      <fieldset class="field"><legend class="lbl">¿Qué necesitas?</legend><div class="opts"><label class="opt-r"><input type="radio" name="side" value="client" checked/><span><b>Organizar mi casa o local</b></span></label><label class="opt-r"><input type="radio" name="side" value="pro"/><span><b>Organizar las casas que limpio</b></span></label></div></fieldset>
      ${nameField}${contactField()}${claveField('Clave', 'clave', 'new-password', 'Mínimo 8 letras o números.')}${err('ae')}${terms}<button class="btn primary block xl" style="margin-top:12px">Crear mi cuenta</button></form></div>`
    : `<div class="pad section"><div style="margin-bottom:18px">${logo({ white: false, width: 150 })}</div><h1>${esc(query.motivo || 'Entrar')}</h1>
    <form data-submit="claveIn" novalidate>${contactField(store.get('ch.contact') || '')}${claveField('Clave', 'clave', 'current-password')}${err('ae')}<button class="btn primary block xl" style="margin-top:12px">Entrar</button></form>
    <div class="section small"><p><b>¿Es tu primera vez?</b> Abre el enlace que te han mandado.</p><p style="margin-top:8px"><b>¿Has olvidado la clave?</b> Pide un enlace nuevo a quien puso en marcha Chachat.</p></div></div>`;
  return { title: 'Entrar', body, tabs: false, header: '' };
}
async function enter(r, contact) { if (contact) store.set('ch.contact', contact); if (S.config?.caps) S.config.caps.setup = false; await setToken(r.token, r.user); }
act('claveIn', async (f, data) => {
  try {
    const r = await busy(f.querySelector('button.primary'), () => api('/auth/entrar', { method: 'POST', body: { contact: data.contact, clave: data.clave } }));
    if (!r) return;
    await enter(r, data.contact.trim());
    if (f.dataset.stay) return rerender();
    afterLogin();
  } catch (e) { showErr(f, e); }
});
act('claveNew', async (f, data) => {
  try {
    const r = await busy(f.querySelector('button.primary'), () => api('/auth/crear', { method: 'POST', body: { name: data.name, contact: data.contact, clave: data.clave, invite: f.dataset.invite || undefined } }));
    if (!r) return;
    await enter(r, data.contact.trim());
    if (f.dataset.invite) return rerender();
    if (data.side === 'pro') { await api('/pro/enable', { method: 'POST' }); await loadMe(); }
    navigate(data.side === 'pro' ? '/invitar?limpio=1' : '/invitar', { replace: true });
  } catch (e) { showErr(f, e); }
});

// ───────── Invitar ─────────
route('/invitar', async ({ query }) => {
  if (!S.me) { store.sset('ch.after', loc().pathname + loc().search); navigate('/acceso?motivo=Entra para invitar', { replace: true }); return { body: '' }; }
  const pro = !!(query.limpio || query.propia || (S.me.activeMode === 'pro' && !query.casa));
  const [mine, ext, { homes }] = await Promise.all([api('/invites'), query.propia ? api('/pro/homes') : null, pro ? { homes: [] } : api('/homes')]);
  const own = ext?.homes.find((h) => h.id === query.propia);
  const rate = own?.priceCents ? (own.priceKind === 'hora' ? own.priceCents : own.schedule.dur % 60 === 0 || own.priceCents * 60 % own.schedule.dur === 0 ? Math.round(own.priceCents * 60 / own.schedule.dur) : null) : pro ? mine.rateCents : null;
  if (query.casa) homes.sort((a, b) => (b.id === query.casa) - (a.id === query.casa));
  const title = own ? `Invitar a ${own.name}` : pro ? 'Invitar a una casa o local' : 'Invitar a quien limpia';
  const body = `<div class="pad section">
    <form data-submit="inviteNew" data-side="${pro ? 'pro' : 'client'}" data-own="${esc(own?.id || '')}" novalidate>
      ${pro ? '' : placePick(homes, '¿Dónde va a limpiar?')}
      <label class="field"><span class="lbl">¿Cómo se llama?</span><input class="input" name="name" maxlength="40" autocomplete="off" required value="${esc(own?.contactName || '')}" placeholder="${pro ? 'Carmen' : 'Rosa'}"/></label>
      ${priceField(rate)}${pro && !mine.hours ? hoursField() : ''}${err('ie')}
      <button class="btn primary block xl" style="margin-top:14px">Crear enlace</button></form></div>`;
  return { title, body, backTo: defaultHome(), mount: syncPlace };
});
act('inviteNew', async (f, data) => {
  const side = f.dataset.side, cents = euros(data.eur);
  try {
    if (!data.name.trim()) throw new Error('Escribe su nombre');
    if (!cents) throw new Error('Escribe el precio por hora, por ejemplo 14');
    const r = await busy(f.querySelector('button.primary'), async () => {
      let homeId = data.homeId;
      if (side === 'client' && !homeId) homeId = f.dataset.made = f.dataset.made || (await api('/homes', { method: 'POST', body: homeBody(data) })).home.id;
      return api('/invites', { method: 'POST', body: { side, homeId, proHomeId: f.dataset.own || undefined, name: data.name, rateCents: cents, ...(f.querySelector('#wk') ? { weekly: weekly() } : {}) } });
    });
    if (!r) return;
    try { S.me = (await api('/me/mode', { method: 'POST', body: { mode: side } })).user; } catch {}
    navigate(defaultHome(), { replace: true });
    shareBox(r);
  } catch (e) { showErr(f, e); }
});
const absolute = (path) => (LOCAL ? location.href.split('#')[0] : location.origin) + hrefOf(path);
// El enlace, listo para que lo mande la propia persona.
export function shareBox(r) {
  const url = absolute(r.path), text = `${r.text} ${url}`, who = r.invite?.name ? first(r.invite.name) : 'la otra persona';
  const p = panel(`<h2>Envía el enlace a ${esc(who)}</h2><p class="small muted" style="margin-top:4px">${caps().shared === false ? 'Versión de muestra: el enlace solo se abre en este navegador.' : `Solo sirve para ${esc(who)} y caduca en 7 días.`}</p>
    <p class="msg-prev">${esc(r.text)}<br><span class="link-t">${esc(url)}</span></p>
    <a class="btn primary block" href="https://wa.me/?text=${encodeURIComponent(text)}" target="_blank" rel="noopener" data-native="1">Enviar por WhatsApp</a>
    <div class="row" style="gap:8px;margin-top:8px"><button type="button" class="btn secondary grow" data-copy>Copiar</button>${navigator.share ? '<button type="button" class="btn secondary grow" data-share>Compartir</button>' : ''}</div>`, { label: 'Enviar el enlace' });
  p.el.querySelector('[data-copy]').onclick = async () => { try { await navigator.clipboard.writeText(text); toast('Copiado'); } catch { getSelection().selectAllChildren(p.el.querySelector('.msg-prev')); toast('Mantén pulsado el texto para copiarlo'); } };
  const sh = p.el.querySelector('[data-share]'); if (sh) sh.onclick = () => navigator.share({ text: r.text, url }).catch(() => {});
}
// Invitaciones enviadas que nadie ha abierto todavía.
export async function pendingInvites(side) {
  const { invites } = await api('/invites').catch(() => ({ invites: [] }));
  return invites.filter((i) => i.side === side).map((i) => `<div class="card inv" style="margin-top:8px"><div class="row between" style="gap:8px"><span class="grow"><b>${i.state === 'caducada' ? `El enlace de ${esc(first(i.name) || 'esa persona')} ha caducado` : `Esperando a ${esc(first(i.name) || 'la otra persona')}`}</b><br><span class="small muted">${esc([i.place?.name, `${money(i.rateCents)}/h`].filter(Boolean).join(' · '))}</span></span></div>
    <div class="row" style="gap:8px;margin-top:10px"><button type="button" class="btn secondary grow" data-act="inviteAgain" data-id="${i.id}">Enviar enlace</button><button type="button" class="btn ghost" data-act="inviteDrop" data-id="${i.id}">Anular</button></div></div>`).join('');
}
act('inviteAgain', async (el) => { shareBox(await api(`/invites/${el.dataset.id}/link`, { method: 'POST' })); });
act('inviteDrop', async (el) => { if (!await confirmDlg('¿Anular la invitación? El enlace dejará de funcionar.', { ok: 'Anular', cancel: 'Volver' })) return; await api(`/invites/${el.dataset.id}`, { method: 'DELETE' }); toast('Anulada'); rerender(); });

// ───────── Unirse ─────────
route('/unirse/:token', async ({ params, query }) => {
  let i;
  try { i = await api(`/invitation/${encodeURIComponent(params.token)}`); } catch (e) {
    if (e.status !== 410) throw e;
    return { title: 'Invitación', tabs: false, body: `<div class="pad section"><div class="empty"><p class="big">Este enlace ya no vale</p><p class="small muted">Solo se usa una vez y caduca a los 7 días. Pide otro a quien te lo mandó.</p><a class="btn secondary" style="margin-top:16px" href="${S.me ? defaultHome() : '/acceso'}">${S.me ? 'Volver a Chachat' : 'Ya tengo cuenta'}</a></div></div>` };
  }
  const cleaner = i.side === 'client'; // quien se une viene a limpiar
  const head = `<div style="margin-bottom:18px">${logo({ white: false, width: 130 })}</div><h1>${esc(i.from)} te invita</h1>
    <div class="card" style="margin-top:12px"><p class="bold">${esc(i.place ? i.place.name : cleaner ? 'Su casa' : 'Limpieza')}</p><p class="small muted">${esc([i.place && i.place.name !== i.place.kindText ? i.place.kindText : null, `${money(i.rateCents)} por hora`].filter(Boolean).join(' · '))}</p></div>`;
  const lead = `<p class="small muted" style="margin-top:10px">Los días, las tareas y los pagos, en un solo sitio.</p>`;
  if (i.mine) return { title: 'Invitación', backTo: defaultHome(), body: `<div class="pad section"><h1>Este enlace es para ${esc(first(i.name) || 'la otra persona')}</h1><p class="muted" style="margin-top:6px">Tiene que abrirlo en su teléfono.</p>
    <div class="stack section" style="gap:8px"><button type="button" class="btn primary block" data-act="inviteThis" data-name="${esc(i.name)}" data-from="${esc(i.from)}">Enviárselo</button><button type="button" class="btn ghost block" data-act="joinOther">Entrar con otra cuenta</button></div></div>` };
  if (!i.user) {
    if (!caps().clave) return { title: 'Invitación', tabs: false, header: '', body: `<div class="pad section">${head}${lead}<button type="button" class="btn primary block xl section" data-act="joinLogin">Entrar y unirme</button></div>` };
    const have = !!query.cuenta;
    return { title: 'Invitación', tabs: false, header: '', body: `<div class="pad section">${head}${have ? '' : lead}
      <form data-submit="${have ? 'claveIn' : 'claveNew'}" data-stay="1" data-invite="${esc(params.token)}" novalidate style="margin-top:10px">${have ? '' : nameField}${contactField()}${have ? claveField('Clave', 'clave', 'current-password') : claveField('Crea una clave', 'clave', 'new-password', 'Mínimo 8 letras o números.')}${err('je')}${have ? '' : terms}<button class="btn primary block xl" style="margin-top:12px">${have ? 'Entrar' : 'Crear cuenta'}</button></form>
      <a class="btn ghost block" style="margin-top:8px" href="${have ? '?' : '?cuenta=1'}">${have ? 'No tengo cuenta' : 'Ya tengo cuenta'}</a></div>` };
  }
  return { title: 'Invitación', tabs: false, header: '', mount: syncPlace, body: `<div class="pad section">${head}
    <form data-submit="joinInvite" data-token="${esc(params.token)}" style="margin-top:16px" novalidate>${i.needs.hours ? hoursField() : ''}${i.needs.homes ? placePick(i.needs.homes, '¿Dónde va a limpiar?') : ''}${err('je')}<button class="btn primary block xl" style="margin-top:16px">Unirme</button></form>
    <p class="small muted center" style="margin-top:10px">Entras como ${esc(i.user.name)}. <button type="button" class="link-btn small" data-act="joinOther">Cambiar</button></p></div>` };
});
act('joinLogin', () => { store.sset('ch.after', loc().pathname); navigate('/acceso?motivo=Entra para unirte'); });
act('joinOther', async () => { try { await api('/auth/logout', { method: 'POST' }); } catch {} store.del('ch.token'); S.me = null; rerender(); });
act('inviteThis', (el) => shareBox({ path: loc().pathname, invite: { name: el.dataset.name }, text: `Hola${el.dataset.name ? ` ${first(el.dataset.name)}` : ''}, soy ${el.dataset.from}. Vamos a organizarnos con Chachat: los días, las horas, qué hay que hacer y los pagos. Entra aquí:` }));
act('joinInvite', async (f, data) => {
  const body = {};
  if (f.querySelector('#wk')) body.weekly = weekly();
  if (f.querySelector('#newPlace')) { if (data.homeId) body.homeId = data.homeId; else body.home = homeBody(data); }
  try {
    const r = await busy(f.querySelector('button.primary'), () => api(`/invitation/${encodeURIComponent(f.dataset.token)}/join`, { method: 'POST', body }));
    if (!r) return;
    S.me = r.user; navigate(`/mensajes/${r.conversationId}`, { replace: true });
  } catch (e) { showErr(f, e); }
});

// ───────── Claves ─────────
route('/clave/:token', async ({ params }) => {
  const r = await api(`/clave/${encodeURIComponent(params.token)}`);
  if (!r.ok) return { title: 'Clave nueva', tabs: false, body: `<div class="pad section"><div class="empty"><p class="big">Este enlace ya no vale</p><p class="small muted">Pide otro.</p><a class="btn secondary" href="/acceso">Entrar</a></div></div>` };
  return { title: 'Clave nueva', tabs: false, header: '', body: `<div class="pad section"><h1>Hola, ${esc(r.name)}</h1><p class="muted" style="margin-top:6px">Elige una clave nueva.</p><form data-submit="claveSet" data-token="${esc(params.token)}" novalidate>${claveField('Clave nueva', 'clave', 'new-password', 'Mínimo 8 letras o números.')}${err('ce')}<button class="btn primary block xl" style="margin-top:12px">Guardar y entrar</button></form></div>` };
});
act('claveSet', async (f, data) => {
  try { const r = await busy(f.querySelector('button.primary'), () => api(`/clave/${encodeURIComponent(f.dataset.token)}`, { method: 'POST', body: { clave: data.clave } })); if (!r) return; await enter(r); toast('Clave guardada'); navigate(defaultHome(), { replace: true }); } catch (e) { showErr(f, e); }
});
route('/cuenta/clave', () => {
  if (!S.me) { navigate('/acceso', { replace: true }); return { body: '' }; }
  return { title: 'Cambiar la clave', backTo: '/cuenta', body: `<div class="pad section"><form data-submit="claveChange" novalidate><input type="text" name="u" autocomplete="username" value="${esc(S.me.contact)}" hidden/>${claveField('Clave de ahora', 'actual', 'current-password')}${claveField('Clave nueva', 'nueva', 'new-password', 'Mínimo 8 letras o números.')}${err('cc')}<button class="btn primary block" style="margin-top:14px">Guardar</button></form><p class="small muted section">Se cerrará la sesión en tus otros dispositivos.</p></div>` };
});
act('claveChange', async (f, data) => { try { await busy(f.querySelector('button.primary'), () => api('/me/clave', { method: 'POST', body: { actual: data.actual, nueva: data.nueva } })); toast('Clave cambiada'); navigate('/cuenta', { replace: true }); } catch (e) { showErr(f, e); } });
// Quien puso en marcha Chachat: quién tiene cuenta, enlace para una clave nueva y quitar el acceso. No ve lo que hablan.
route('/cuenta/personas', async () => {
  const { people } = await api('/grupo');
  return { title: 'Personas con cuenta', backTo: '/cuenta', body: `<div class="pad section">${people.map((p) => `<div class="card" style="margin-top:8px"><p class="bold">${esc(p.name)}${p.me ? ' <span class="chip xs">Tú</span>' : p.blocked ? ' <span class="chip warn xs">Sin acceso</span>' : ''}</p><p class="small muted">${p.pro ? 'Limpia' : 'Casa o local'}</p>${p.me ? '' : `<div class="row" style="gap:8px;margin-top:10px">${p.blocked ? '' : `<button type="button" class="btn secondary grow" data-act="grupoClave" data-id="${p.id}">Clave nueva</button>`}<button type="button" class="btn ghost ${p.blocked ? 'grow' : ''}" data-act="grupoAcceso" data-id="${p.id}" data-on="${p.blocked ? 1 : ''}" data-name="${esc(first(p.name))}">${p.blocked ? 'Devolver el acceso' : 'Quitar acceso'}</button></div>`}</div>`).join('')}
    <p class="small muted section">Solo ves quién tiene cuenta, no lo que hablan.</p></div>` };
});
act('grupoClave', async (el) => { const r = await api(`/grupo/${el.dataset.id}/clave`, { method: 'POST' }); shareBox({ path: r.path, invite: { name: r.name }, text: `Hola ${first(r.name)}, aquí puedes poner tu clave nueva de Chachat (vale 24 horas):` }); });
act('grupoAcceso', async (el) => {
  const on = !!el.dataset.on;
  if (!on && !await confirmDlg(`¿Quitar el acceso a ${el.dataset.name}? Sus visitas y pagos se conservan.`, { ok: 'Quitar acceso' })) return;
  await api(`/grupo/${el.dataset.id}/acceso`, { method: 'POST', body: { on } }); toast(on ? 'Ya puede entrar' : 'Ya no puede entrar'); rerender();
});
// Dejar de organizarse con alguien.
act('pairEnd', async (el) => {
  if (!await confirmDlg(`¿Dejar de organizarte con ${el.dataset.name}? Los mensajes y los pagos se guardan.`, { ok: 'Sí, dejarlo', cancel: 'Volver' })) return;
  await api(`/relations/${encodeURIComponent(el.dataset.rel)}/end`, { method: 'POST' }); toast('Hecho'); rerender();
});
