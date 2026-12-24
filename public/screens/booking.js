// Acceso, mensajes, reserva, visitas, pagos, ayuda, cuenta y avisos.
import { homeFields, homeBody, fullAddress, mapsHref, addressCard, cashBlock, howText } from './casa.js';
import { accessView, afterLogin, caps } from './invitar.js';
import { route, act, actions, api, navigate, rerender, render, S, store, esc, icon, logo, avatar, portrait, stars, money, toast, panel, announce, nowMs, goBack, setToken, loadMe, busy, ApiError, errorBlock, statusText, fileUrl, defaultHome, uidLocal, confirmDlg, askText, loc, shrinkImage, visitStep } from '../core.js';
import { CONFIG } from '../shared/config.js';
import { zoneById, ZONES, TASKS, taskById, tasksPhrase, tasksText, PRIORITIES } from '../shared/catalog.js';
import { mensajeInicial, sugerencias } from '../shared/mensajes.js';
import { expandSpec, isFlexible } from '../shared/schedule.js';
import { dayShort, parseDate, monthName, mondayOf, fmtTime, fmtSlot, fmtDayNum, durLabel, durShort, daysLabel, addDays, weekday, localParts, fmtDateLong, fmtDateShort, fmtStamp, cap, localToMs, isHoliday, dayNameByIdx, DAY_INITIALS, diffDays } from '../shared/time.js';
import { draft, saveDraft, specOf, refMonday, todayStr, clearSearchCache, proCard, reviewCard, calendarHtml } from './search.js';
import { visitBreakdown } from '../shared/money.js';
import { visitPlanCard } from './tareas.js';
import { uncoveredCards } from './ausencias.js';
import { openMove } from './semana.js';
import { PAY_WHEN } from './fijas.js';

// ───────── 13 · Acceso ─────────
// Un solo camino para registrarse y entrar: correo o teléfono + código de un solo uso.
// Lo que la persona estaba haciendo se guarda (ch.after) y se vuelve allí al terminar.
route('/acceso', ({ query }) => {
  if (S.me && !query.paso) { navigate(store.sget('ch.after') || defaultHome(), { replace: true }); return { body: '' }; }
  if (caps().clave) return accessView(query);
  const step = query.paso === 'codigo' ? 'code' : query.paso === 'nombre' ? 'name' : 'contact';
  const contact = store.sget('ch.contact') || '';
  if (query.next) store.sset('ch.after', query.next);
  if (query.quiero) store.sset('ch.intent', query.quiero);
  const intent = store.sget('ch.intent') || '';
  const motivo = query.motivo || (intent === 'pro' ? 'Empieza a ofrecer tus servicios' : intent === 'cliente' ? 'Encuentra a alguien para tu casa' : 'Entra o crea tu cuenta');
  const testCode = store.sget('ch.testCode');
  let body;
  if (step === 'contact') body = `<div class="pad section">
    <h1>${esc(motivo)}</h1><p class="muted" style="margin-top:6px">Te enviamos un código. Sin contraseñas.</p>
    <form data-submit="authStart" style="margin-top:8px" novalidate><label class="field"><span class="lbl">Correo o teléfono móvil</span><input id="contact" class="input" name="contact" autocomplete="username" inputmode="email" required value="${esc(contact)}" placeholder="tu@correo.es o 600 000 000" aria-describedby="contact-err"/></label><p id="contact-err" class="small err" role="alert"></p>
      <label class="check"><input type="checkbox" name="marketing"/> <span class="small">Quiero recibir novedades</span></label>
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

// ───────── Borrador de reserva ─────────
// La primera frase de las condiciones vigentes: «Cancelar: sin coste hasta 24 h antes.»
const cancelShort = () => { const t = CONFIG.cancellation.text.split('. ')[0].replace(/\.$/, ''); return /^Cancel/.test(t) ? `${t}.` : `Cancelar: ${t[0].toLowerCase()}${t.slice(1)}.`; };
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
  const body = `<div class="pad section"><h1>¿Dónde será la visita?</h1><p class="muted small" style="margin-top:4px">${esc(m.firstName)} verá la dirección cuando acepte.</p>
    ${homes.length ? `<div role="radiogroup" aria-label="Vivienda" style="margin-top:12px">${homes.map((x) => `<button class="option" role="radio" aria-checked="${x.id === sel}" data-act="pickHome" data-id="${x.id}"><span class="ic">${icon('door')}</span><span><b>${esc(x.alias)}</b><br><span class="small muted">${esc(fullAddress(x))} · ${esc(x.zone)}</span></span></button>`).join('')}
      <button class="option" role="radio" aria-checked="${sel === 'new'}" data-act="pickHome" data-id="new"><span class="ic">${icon('plus')}</span><span><b>Otra dirección</b></span></button></div>` : ''}
    ${sel === 'new' ? `<form id="homeForm" data-submit="saveHome" style="margin-top:18px">
      ${homeFields({ pets: d.details.pets || '' }, { zoneId: b.zoneId || d.zoneId || m.zone?.id })}
      <div id="homeErr"></div></form>` : ''}
  </div>`;
  return { title: 'Dónde', body, actionBar: bookingBar(b, m, sel === 'new' ? '<button class="btn primary" form="homeForm">Continuar</button>' : `<button class="btn primary" data-act="homeNext" data-home="${esc(sel)}">Continuar</button>`) };
});
act('pickHome', (el) => { const b = booking(); b.homeId = el.dataset.id === 'new' ? null : el.dataset.id; if (el.dataset.id === 'new') b.homeId = 'new'; saveBooking(b); rerender(); });
act('saveHome', async (f, data) => {
  const b = booking();
  try {
    const r = await api('/homes', { method: 'POST', body: { ...homeBody(data), products: b.details?.products, profileId: b.profileId } });
    b.homeId = r.home.id; saveBooking(b); navigate('/reservar/resumen');
  } catch (e) {
    document.getElementById('homeErr').innerHTML = `<div class="note bad" role="alert" style="margin-top:12px">${icon('alert')}<div>${esc(e.message)}</div></div>`;
    document.getElementById('homeErr').scrollIntoView({ block: 'center' });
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
  try { qt = await api('/quote', { method: 'POST', body: { profileId: b.profileId, spec: b.spec, tasks: b.tasks, payPlan: b.payPlan, promoCode: b.promoCode || undefined } }); }
  catch (e) { quoteErr = e.message; if (b.promoCode && e.status === 409) { quoteErr = `${e.message} Hemos quitado el código.`; delete b.promoCode; saveBooking(b); try { qt = await api('/quote', { method: 'POST', body: { profileId: b.profileId, spec: b.spec, tasks: b.tasks, payPlan: b.payPlan } }); } catch { qt = null; } } }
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
      <hr><p class="small">${esc(qt?.answer?.text || `${m.firstName} tiene ${CONFIG.booking.requestExpiryHours} h para responder.`)} ${esc(cancelShort())}</p>
      <details style="margin-top:6px"><summary class="small bold">Cancelación y qué no incluye</summary><p class="small muted" style="margin-top:6px">${esc(CONFIG.cancellation.text)}</p>${excludes.length ? `<p class="small muted" style="margin-top:6px">No incluye: ${esc(excludes.join('; ').toLowerCase())}.</p>` : ''}</details>
    </div>
    ${qt ? economicSummary(qt, { isSeries: isSeries || qt.totals.count > 1, firstName: m.firstName }) : `<div class="note warn" role="alert">${icon('alert')}<div>No hemos podido calcular el precio: ${esc(quoteErr)}. No se enviará nada hasta que lo veas.</div></div>`}
    <div class="card section"><div class="row between"><h2 class="h3">Pago</h2><a class="small" href="/reservar/pago">${pm ? 'Cambiar' : 'Elegir'}</a></div><p class="small" style="margin-top:4px">${pm ? `${esc(pm.label)} •••• ${pm.last4} · <span class="muted">simulado</span>` : 'Sin tarjeta todavía'}</p>
      <form data-submit="applyPromo" class="row" style="margin-top:8px;gap:8px"><label class="grow"><span class="sr-only">Código promocional</span><input name="code" placeholder="Código promocional" value="${esc(b.promoCode || '')}" autocomplete="off"/></label><button class="btn ghost">Aplicar</button></form></div>
  </div>`;
  const nowCents = qt?.authorize?.cents || 0;
  const main = pm ? `<button class="btn primary" data-act="sendRequest" data-total="${qt ? qt.totals.total : ''}" ${!ok.length || !qt ? 'disabled' : ''}>${nowCents ? `Autorizar ${money(nowCents)} y solicitar` : 'Solicitar · hoy no se retiene nada'}</button>` : `<a class="btn primary" href="/reservar/pago">Elegir cómo pagar</a>`;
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
    ${series ? `<h2 class="h3" style="margin-top:12px">Todas las visitas</h2><table class="table" style="margin-top:4px"><tbody>${series}</tbody></table>${differs ? `<p class="xs muted">Los gastos bajan a partir de la segunda visita.</p>` : ''}` : ''}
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
      const r = await api('/requests', { method: 'POST', body: { profileId: b.profileId, spec: b.spec, tasks: b.tasks, priorities: b.priorities, details: b.details, homeId: b.homeId, payMethodId: b.payMethodId, payPlan: b.payPlan, idempotencyKey: b.key, promoCode: b.promoCode || undefined, expectedTotal: el.dataset.total ? Number(el.dataset.total) : undefined } });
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
  const add = !methods.length || query.nueva;
  const sel = b?.payMethodId || methods[0]?.id, first = m?.per.find((x) => x.ok);
  // Una sola acción abajo: guardar la tarjeta o seguir con la elegida.
  const body = `<div class="pad section">
    <h1>¿Cómo quieres pagar?</h1>
    <p class="muted" style="margin-top:4px">${esc(PAY_WHEN[b?.payPlan] || CONFIG.tariff?.captureText || 'Se cobra cuando la visita está hecha.')}</p>
    ${add ? `<form id="pmForm" data-submit="savePm" style="margin-top:16px"><p class="bold">Tarjeta de prueba <span class="chip xs">simulado</span></p><p class="small muted">No pongas datos reales: no se cobra nada.</p>
      ${pmTest('4242', true)}<details style="margin-top:6px"><summary class="small bold">Probar otros casos</summary>${['3155', '0002', '9995', '1117'].map((v) => pmTest(v)).join('')}</details></form>`
    : `<div role="radiogroup" aria-label="Tarjetas" style="margin-top:12px">${methods.map((x) => `<button class="option" role="radio" aria-checked="${x.id === sel}" data-act="pickPm" data-id="${x.id}"><span class="ic">${icon('lock')}</span><span><b>${esc(x.label)} •••• ${x.last4}</b><br><span class="small muted">${pmHint(x.last4)}</span></span></button>`).join('')}</div><a class="btn ghost block" style="margin-top:8px" href="/reservar/pago?nueva=1">${icon('plus', 'sm')} Otra tarjeta</a>`}
  </div>`;
  const btn = add ? '<button class="btn primary" form="pmForm">Guardar y seguir</button>' : b ? '<a class="btn primary" href="/reservar/resumen">Seguir</a>' : '';
  const bar = b ? bookingBar(b, m, btn) : btn ? `<div class="btns">${btn}</div>` : null;
  return { title: 'Pago', body, actionBar: bar };
});
const pmTest = (v, on) => `<label class="check"><input type="radio" name="last4" value="${v}" ${on ? 'checked' : ''}/> <span>•••• ${v} · ${pmHint(v)}</span></label>`;
const pmHint = (l4) => ({ '4242': 'Funciona normalmente', '3155': 'Pedirá una comprobación adicional', '0002': 'Será rechazada', '9995': 'Fondos insuficientes', '1117': 'Respuesta con retraso' })[l4] || '';
act('pickPm', (el) => { const b = booking(); if (b) { b.payMethodId = el.dataset.id; saveBooking(b); } rerender(); });
act('savePm', async (f, data) => { const r = await api('/paymethods', { method: 'POST', body: { last4: data.last4 } }); const b = booking(); if (b) { b.payMethodId = r.method.id; saveBooking(b); } if (b) return navigate('/reservar/resumen'); toast('Tarjeta de prueba guardada'); navigate('/reservar/pago', { replace: true }); });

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
  else head = `<h1>Solicitud ${esc(statusText.request[q.status].toLowerCase())}</h1>${q.status === 'caducada' ? `<p class="small muted">${esc(name)} no respondió a tiempo. No se ha cobrado nada.</p>` : ['rechazada', 'retirada'].includes(q.status) ? `<p class="small muted">No se ha cobrado nada. Tu banco puede tardar unos días en quitar la retención.</p>` : ''}`;
  const alts = r.alternatives?.length ? `<div class="section"><h2 class="h3">Perfiles compatibles con los mismos datos</h2>${r.alternatives.map((c) => `<div style="margin-top:8px">${proCard(c, draft(), { compact: true })}</div>`).join('')}</div>` : '';
  const body = `<div class="pad section">${head}${extra}
    <ol class="timeline section">${steps.map(([l, st]) => `<li class="${st}"><span class="dotc">${st === 'done' ? icon('check', 'sm') : ''}</span><div><b>${l}</b></div></li>`).join('')}</ol>
    <div class="card">${q.version.slots.length === 1 ? `<p class="bold">${esc(fmtSlot(q.version.slots[0]))}</p>` : `<p class="bold">${q.version.slots.length} visitas · desde el ${esc(fmtDateLong(q.version.slots[0].date))}</p>`}<p class="small">${esc(q.tasks.map((t) => taskById(t)?.name).join(', '))} · ${esc(q.zone || '')}</p><p class="num bold" style="margin-top:6px">${money(q.version.totalCents)}${q.version.slots.length > 1 ? ' en total' : ''}</p>${pre ? `<p class="small" style="margin-top:4px">${pre.status === 'autorizado' ? `${money(pre.authorizedCents)} preautorizados. <b>No es un cobro</b>: se anula si no te aceptan.` : pre.status === 'anulado' ? 'Preautorización anulada. No se ha cobrado nada.' : esc(statusText.payment[pre.status] || pre.status)}</p>` : q.paymentPlan === 'retener_mas_tarde' ? `<p class="small" style="margin-top:4px">Hoy no se retiene nada.</p>` : ''}</div>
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
  const seriesLine = (b) => { if (b.kind !== 'series' || b.status !== 'aceptada') return ''; const left = b.visits.filter((v) => ['confirmada', 'en_curso'].includes(v.status)).length; const days = [...new Set(b.visits.map((v) => weekday(v.date)))].sort(); return `<p class="small muted" style="margin-top:6px">${esc(cap(days.map((d) => dayNameByIdx(d)).join(' y ')))}${left ? ` · ${left === 1 ? 'queda 1' : `quedan ${left}`}` : ''}</p>`; };
  const hero = tab === 'proximas' && nextB ? `<a class="card link section" href="/reservas/${nextB.id}" style="border:2px solid var(--marca)"><p class="xs bold" style="color:var(--marca)">${icon('target', 'sm')} Próxima visita${/>Confirmada</.test(word(nextB)) ? ' · Confirmada' : ''}</p><div class="row" style="margin-top:6px">${avatar(nextB.profile, 48)}<div class="grow"><p class="h3">${esc(cap(fmtDayNum(nextB.next.date)))} · ${fmtTime(nextB.next.start)}–${fmtTime(nextB.next.start + nextB.next.dur)}</p><p class="small">${esc(nextB.profile.displayName)}${homes.length ? ` · ${esc(homes.find((h) => h.id === nextB.homeId)?.alias || '')}` : ''}</p>${seriesLine(nextB)}${word(nextB).replace('<span class="chip ok">Confirmada</span>', '')}</div></div></a>` : '';
  const cards = list.filter((b) => !(hero && b.id === nextB.id)).map((b) => {
    const v = b.next || b.visits[b.visits.length - 1] || b.version.slots[0];
    const href = b.status === 'aceptada' ? `/reservas/${b.id}` : `/solicitudes/${b.id}`;
    return `<article class="card" style="margin-top:12px"><a href="${href}" class="row" style="color:inherit;text-decoration:none">${avatar(b.profile, 48)}<div class="grow"><p class="bold">${esc(b.profile.displayName)}</p><p class="small">${b.next ? 'Próxima: ' : ''}${esc(fmtSlot(v))}</p><p class="small muted">${esc(homes.find((h) => h.id === b.homeId)?.alias || b.zone || '')} · <span class="num">${money(b.version.totalCents)}</span></p></div>${icon('chev')}</a>
      ${seriesLine(b)}<div class="row wrap" style="margin-top:8px">${word(b)}</div>
      ${b.tab === 'historial' ? `<div class="row wrap" style="margin-top:8px">` : ''}${b.tab === 'historial' && !b.direct ? `<button class="btn soft sm" data-act="repeatBooking" data-id="${b.profile.id}" data-dur="${v.dur}" data-tasks="${b.tasks.join(',')}">Repetir</button>` : ''}${b.receipts.length ? `<a class="btn soft sm" href="/cuenta/pagos/${b.receipts[b.receipts.length - 1]}">Recibo</a>` : ''}${b.tab === 'historial' ? '</div>' : ''}</article>`;
  }).join('');
  const body = `<div class="pad" style="padding-top:12px"><div class="seg" role="tablist" aria-label="Reservas">${[['proximas', 'Próximas'], ['pendientes', 'Pendientes'], ['historial', 'Historial']].map(([k, l]) => `<a role="tab" href="/reservas?tab=${k}${keep}" aria-selected="${tab === k}" ${tab === k ? 'aria-current="page"' : ''}>${l}${((n) => (n ? ` (${n})` : ''))(bookings.filter((b) => b.tab === k).length)}</a>`).join('')}</div>
    ${homes.length ? `<nav class="plan-tabs" style="margin-top:12px" aria-label="Vivienda">${[{ id: null, alias: 'Todas' }, ...homes].map((h) => `<a class="plan-tab ${h.id === (casa?.id || null) ? 'on' : ''}" ${h.id === (casa?.id || null) ? 'aria-current="page"' : ''} href="/reservas?tab=${tab}${h.id ? `&casa=${h.id}` : ''}">${esc(h.alias)}</a>`).join('')}</nav>` : ''}${tab === 'historial' ? '' : uncoveredCards(casa ? uncovered.filter((v) => v.homeId === casa.id) : uncovered)}${hero}${cards || (hero ? ' ' : '') || `<div class="empty"><p class="big">${tab === 'proximas' ? 'No tienes visitas próximas' : tab === 'pendientes' ? 'Nada pendiente' : 'Sin historial todavía'}</p>${caps().group ? '' : '<a class="btn secondary" href="/buscar" style="margin-top:12px">Buscar profesionales</a>'}</div>`}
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
    return `<div class="card section" style="border:2px solid var(--ambar)"><p class="bold">${mine ? 'Has propuesto un cambio' : `${esc(ch.proposedBy === 'client' ? q.clientName : q.profile.firstName)} propone un cambio`}</p>${ch.items.map((it) => `<p class="small">${esc(fmtDayNum(it.from.date))}: <s class="muted">${fmtTime(it.from.start)}–${fmtTime(it.from.start + it.from.dur)}</s> → <b>${it.to.date !== it.from.date ? esc(fmtDayNum(it.to.date)) + ' ' : ''}${fmtTime(it.to.start)}–${fmtTime(it.to.start + it.to.dur)}</b></p>`).join('')}${ch.afterCents !== ch.beforeCents ? `<p class="small num">Importe: <s>${money(ch.beforeCents)}</s> → <b>${money(ch.afterCents)}</b></p>` : ''}
      ${mine ? `<button class="btn ghost sm" data-act="changeRespond" data-id="${ch.id}" data-w="1">Retirar propuesta</button>` : `<div class="row" style="margin-top:8px"><button class="btn primary sm grow" data-act="changeRespond" data-id="${ch.id}" data-a="1">Aceptar cambio</button><button class="btn secondary sm grow" data-act="changeRespond" data-id="${ch.id}">Rechazar</button></div>`}</div>`;
  }).join('');
  const payIssue = r.payments.find((p) => ['requiere_accion', 'fallido'].includes(p.status) || p.checking);
  const payBlock = !isPro && payIssue ? `<div class="note ${payIssue.status === 'fallido' ? 'bad' : 'warn'} section" role="alert">${icon('alert')}<div>${payIssue.checking ? `<b>Estamos comprobando el pago.</b> No lo repitas: te avisaremos con el resultado. <button class="link-btn" data-act="reload">Consultar ahora</button>` : payIssue.status === 'fallido' ? `<b>El pago ha fallado. No se ha cobrado nada.</b> Cambia de método para reservar el importe.` : `<b>Necesitamos que revises el pago.</b> Falta una comprobación adicional.`}
    ${!payIssue.checking ? `<div class="row wrap" style="margin-top:8px">${payIssue.status === 'requiere_accion' && payIssue.methodMasked ? `<button class="btn primary sm" data-act="completeCheck" data-id="${payIssue.id}">Pagar ${money(payIssue.amountCents)}</button>` : ''}<button class="btn secondary sm" data-act="changePm" data-id="${payIssue.id}">Cambiar método</button></div>` : ''}</div></div>` : '';
  const series = q.kind === 'series';
  const visitList = q.visits.map((v) => `<li class="row between" style="padding:8px 0;border-bottom:1px solid var(--linea)"><a href="/visitas/${v.id}" class="grow" style="color:inherit;text-decoration:none"><span class="small ${['cancelada', 'pausada'].includes(v.status) ? 'muted' : ''}" style="${v.status === 'cancelada' ? 'text-decoration:line-through' : ''}">${esc(fmtSlot(v))}</span><br><span class="xs">${esc(statusText.visit[v.status])}${v.status === 'confirmada' && ['autorizado', 'pendiente'].includes(v.payment?.status) ? '' : v.cash ? ` · ${v.cash.status === 'confirmado' ? `${q.direct ? 'pagada ' : ''}${howText(v.cash.how)}` : `${q.direct ? 'pago' : 'efectivo'} por confirmar`}` : v.payment ? ` · ${esc(statusText.payment[v.payment.status])}` : ''}${v.pendingChange ? ' · cambio pendiente' : ''}</span></a><span class="small bold num">${money(amount(v))}</span>${!isPro && v.status === 'confirmada' ? `<input type="checkbox" class="sel-visit" value="${v.id}" aria-label="Seleccionar ${esc(fmtDayNum(v.date))}" style="width:24px;height:24px;margin-left:8px;accent-color:var(--frambuesa)"/>` : ''}</li>`).join('');
  const confirmedCount = q.visits.filter((v) => !['cancelada', 'pausada'].includes(v.status)).length;
  const pausedAhead = q.visits.filter((v) => v.status === 'pausada' && localToMs(v.date, v.start) > nowMs());
  const pausedBlock = series && pausedAhead.length && q.status === 'aceptada' ? `<div class="card section" style="border:2px solid var(--ambar)"><p class="bold">${icon('pause')} ${pausedAhead.length === 1 ? 'Hay 1 visita en pausa' : `Hay ${pausedAhead.length} visitas en pausa`}</p><p class="small">${pausedAhead.length === 1 ? esc(fmtDayNum(pausedAhead[0].date)) : `Del ${esc(fmtDayNum(pausedAhead[0].date).toLowerCase())} al ${esc(fmtDayNum(pausedAhead.at(-1).date).toLowerCase())}`}. ${q.direct ? 'No se pagan' : 'No se cobra nada por ellas'}${isPro ? ' y ese tiempo está libre en tu agenda' : ''}.</p>${upcoming.length ? '<p class="xs muted">Las demás fechas siguen como estaban.</p>' : ''}<button class="btn primary block" style="margin-top:8px" data-act="resumeSeries" data-req="${q.id}">Reanudar visitas</button></div>` : '';
  const totalActive = q.visits.filter((v) => !['cancelada', 'pausada'].includes(v.status)).reduce((a, v) => a + amount(v), 0);
  const body = `<div class="pad section">
    <a class="list-item" href="/relacion/${encodeURIComponent(q.relationId)}" style="margin-bottom:8px">${icon(isPro ? 'home' : 'user')}<span class="grow"><b>${esc(isPro ? q.place : `Con ${q.profile.firstName}`)}</b></span>${icon('chev', 'sm')}</a>
    <div class="card"><div class="row">${isPro ? avatar({ displayName: who, hue: 200 }, 52) : avatar(q.profile, 52)}<div class="grow"><p class="h3">${esc(who)}</p></div><a class="btn soft sm" href="/mensajes/${q.conversationId}">Escribir</a></div>
      <hr><p class="bold">${next ? esc(fmtSlot(next)) : q.visits.length ? 'Sin visitas próximas' : esc(fmtSlot(q.version.slots[0]))}</p>${series ? `<p class="small muted">${q.version.slots.length} visitas${confirmedCount !== q.version.slots.length ? ` · ${confirmedCount} en pie` : ''}</p>` : ''}
      <hr><p class="small">${esc(q.tasks.map((t) => taskById(t)?.name).join(', '))} · ${esc(q.zone || '')}</p><p class="num"><b style="font-size:18px">${money(totalActive)}</b> <span class="small muted">${isPro ? 'que recibirás' : `en total${q.payPlan !== 'visita' && !q.direct ? ` · ${esc(q.payPlanText.toLowerCase())}` : ''}`}</span></p></div>
    ${payBlock}${changeCards}
    ${q.priorities?.length ? `<div class="section"><h2 class="h3">Prioridades</h2><ol class="small" style="padding-left:20px;margin:6px 0 0">${q.priorities.map((p) => `<li>${esc(p)}</li>`).join('')}</ol></div>` : ''}
    ${r.home ? `<div class="section"><h2 class="h3">Dónde</h2><p class="small">${esc([r.home.address ? fullAddress(r.home) : '', r.home.zone, r.home.pets].filter(Boolean).join(' · '))}${r.home.address && isPro ? ` · <a href="${mapsHref(r.home)}" target="_blank" rel="noopener" data-native="1">Cómo llegar</a>` : ''}</p>${r.home.addressVisible === false ? `<p class="xs muted">${esc(r.home.addressHint)}</p>` : ''}${r.home.access && isPro ? `<p class="small"><b>Acceso:</b> ${esc(r.home.access)}</p>` : ''}</div>` : ''}
    ${pausedBlock}
    <div class="section"><h2 class="h3">${series ? 'Calendario de visitas' : 'Visita'}</h2><ul style="list-style:none;padding:0;margin:6px 0 0">${visitList}</ul>
      ${!isPro && upcoming.length && q.status === 'aceptada' ? `<div class="stack" style="margin-top:12px"><button class="btn secondary block" data-act="changeVisit" data-req="${q.id}">Cambiar esta visita</button>${series ? `<button class="btn secondary block" data-act="pauseSeries" data-req="${q.id}">${icon('pause')} Pausar visitas</button><button class="btn danger block" data-act="cancelDates" data-req="${q.id}" data-mode="end">Terminar la serie</button>` : `<button class="btn danger block" data-act="cancelDates" data-req="${q.id}" data-mode="end">Cancelar visita</button>`}</div>${series ? '<p class="xs muted" style="margin-top:6px">Marca visitas en la lista para cambiar solo esas.</p>' : ''}` : ''}
      ${isPro && upcoming.length ? `<div class="stack" style="margin-top:12px"><button class="btn secondary block" data-act="changeVisit" data-req="${q.id}">Proponer cambio de horario</button>${series ? `<button class="btn secondary block" data-act="pauseSeries" data-req="${q.id}">${icon('pause')} Pausar visitas</button>` : ''}<button class="btn danger block" data-act="cancelDatesPro" data-req="${q.id}">No puedo ir a una visita</button></div>` : ''}
    </div>
    ${!isPro && r.review.eligible ? `<a class="btn primary block section" href="/visitas/${q.visits.find((v) => v.status === 'completada').id}/cierre">Valorar a ${esc(q.profile.firstName)}</a>` : ''}
    ${!isPro && r.review.done ? `<p class="small muted section">Ya has opinado.${r.review.updatable ? ` <a href="/visitas/${q.visits.filter((v) => v.status === 'completada').at(-1).id}/cierre?actualizar=1">Actualizar mi opinión</a>` : ''}</p>` : ''}
    ${q.direct ? `<a class="list-item section" href="/relacion/${encodeURIComponent(q.relationId)}/pagos">${icon('euroCircle')}<span class="grow"><b>Pagos</b></span>${icon('chev', 'sm')}</a>` : `<details class="fold section"><summary>Pagos</summary>${r.payments.length ? r.payments.map((p) => `<p class="small">${esc(fmtDayNum(q.visits.find((v) => v.id === p.visitId)?.date || ''))}: <b>${esc(statusText.payment[p.status])}</b> · reservado ${money(p.authorizedCents)} · cobrado ${money(p.capturedCents)}${p.refundedCents ? ` · reembolsado ${money(p.refundedCents)}` : ''}${p.receiptId && !isPro ? ` · <a href="/cuenta/pagos/${p.receiptId}">Recibo</a>` : ''}</p>`).join('') : '<p class="small muted">Ninguno todavía.</p>'}</details>`}
    <details class="fold"><summary>Qué ha pasado</summary><ul class="timeline" style="margin-top:8px">${q.history.map((h) => `<li class="done"><span class="dotc">${icon('check', 'sm')}</span><div><b class="small">${esc(statusText.request[h.status] || h.status)}</b><p class="xs muted">${esc(fmtStamp(h.at))} · ${esc(h.by === 'client' ? q.clientName : h.by === 'pro' ? q.profile.firstName : h.by)}${h.note ? ` · ${esc(h.note)}` : ''}</p></div></li>`).join('')}</ul></details>
    ${q.direct ? '' : `<a class="btn ghost block" href="/ayuda/nueva?solicitud=${q.id}">${icon('help')} Necesito ayuda</a>`}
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
// Con varias visitas se elige una; al proponer el cambio se pregunta si es solo esa o también las siguientes.
act('changeVisit', async (el) => {
  const r = (await api(`/requests/${el.dataset.req}`)).request;
  const opts = r.visits.filter((v) => v.status === 'confirmada'), pick = opts.find((v) => selectedVisits().includes(v.id));
  if (!opts.length) return toast('No quedan visitas por cambiar');
  if (opts.length === 1 || pick) return openMove({ requestId: r.id, visitId: (pick || opts[0]).id });
  const p = panel(`<h2>¿Qué visita?</h2>${opts.slice(0, 12).map((v) => `<button type="button" class="list-item wk-pick" data-v="${v.id}"><span class="grow">${esc(fmtSlot(v))}</span>${icon('chev', 'sm')}</button>`).join('')}<button type="button" class="btn ghost block" data-close>Ahora no</button>`, { label: 'Qué visita cambiar' });
  p.el.addEventListener('click', (e) => { const b = e.target.closest('[data-v]'); if (b) { p.close(); openMove({ requestId: r.id, visitId: b.dataset.v }); } });
});
export async function cancelPanel(reqId, role, mode, preselect = null) {
  const r = await api(`/requests/${reqId}`);
  const opts = r.request.visits.filter((v) => v.status === 'confirmada');
  let sel = preselect || (role === 'client' ? selectedVisits() : []);
  if (mode === 'end') sel = opts.map((v) => v.id);
  if (!sel.length) sel = [opts[0]?.id];
  const p = panel(`<h2>${mode === 'end' ? (opts.length > 1 ? 'Terminar la serie' : 'Cancelar visita') : role === 'pro' ? 'No puedo ir' : 'Pausar próximas fechas'}</h2>
    <form data-x><fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">Fechas afectadas</legend>${opts.map((v) => `<label class="check" style="min-height:40px;padding:4px 0"><input type="checkbox" name="v" value="${v.id}" ${sel.includes(v.id) ? 'checked' : ''}/> ${esc(fmtSlot(v))}</label>`).join('')}</fieldset>
    <div id="cxPrev" aria-live="polite"></div>
    ${role === 'client' && !r.request.direct ? `<label class="check" style="margin-top:8px"><input type="checkbox" name="justified"/> <span class="small">Tengo una causa justificada (enfermedad grave, urgencia familiar…) y quiero que el equipo lo revise. Se cancela igual; si se acepta, te devolvemos el coste.</span></label>` : ''}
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
    if (r.request.direct) {
      document.getElementById('cxPrev').innerHTML = `<p class="small" style="margin-top:8px">${ids.length === 1 ? 'No se paga esta visita.' : 'No se pagan estas visitas.'} ${pv.remainingCount ? `${pv.remainingCount === 1 ? 'Queda 1 visita' : `Quedan ${pv.remainingCount} visitas`}.` : ''}</p>`;
      btn.disabled = false; btn.textContent = ids.length === 1 ? 'Cancelar la visita' : `Cancelar ${ids.length} visitas`; return;
    }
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
    <p class="small muted">No se cobra nada. La reanudáis cuando queráis, con el mismo precio.</p>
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
    ${pv.resume.length ? `<p class="small bold">Vuelven ${pv.resume.length === 1 ? '1 visita' : `${pv.resume.length} visitas`}</p>${pv.resume.map((x) => `<p class="small">${esc(fmtSlot(x))}</p>`).join('')}<p class="xs muted">Con el mismo precio.</p>` : ''}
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
  const evLabels = { confirmada: 'Visita confirmada', de_camino: 'Va de camino', he_llegado: 'Ha llegado', empezar: 'Visita empezada', terminar: 'Visita terminada', no_consigo_entrar: 'No consigue entrar', no_ha_venido: 'El hogar dice que no ha venido', ha_venido: 'El hogar confirma que se hizo', retraso: 'Aviso de retraso', aviso: 'Aviso', ampliacion_propuesta: 'Propone tiempo adicional', ampliacion_aceptada: 'Tiempo adicional aceptado', ampliacion_rechazada: 'Se mantiene la hora de fin', ampliacion_caducada: 'La propuesta de tiempo caducó: se mantiene lo acordado', completada: 'Confirmada y pagada', reprogramada: 'Horario cambiado', cancelada: 'Cancelada', pausada: 'Visita en pausa (sin coste)', reanudada: 'Visita reanudada', ayuda_solicitada: 'Ayuda solicitada', efectivo: 'Pago en efectivo confirmado', efectivo_dicho: 'Dice que ha pagado en efectivo', efectivo_no: 'Pago no recibido', efectivo_deshecho: 'Pago deshecho', situacion_insegura: 'Situación insegura notificada' };
  if (v.direct) Object.assign(evLabels, { completada: 'Confirmada', efectivo: 'Pago confirmado', efectivo_dicho: 'Dice que ha pagado' });
  const evs = v.events.map((e) => `<li class="done"><span class="dotc">${icon('check', 'sm')}</span><div><b class="small">${esc(evLabels[e.type] || e.type)}</b><p class="xs muted">${esc(fmtStamp(e.at))}${e.note ? ` · ${esc(e.note)}` : ''}</p></div></li>`).join('');
  const now = nowMs();
  const sent = new Set(v.events.map((e) => e.type));
  const cashed = v.cash?.status === 'confirmado', grouped = v.direct || (r.request?.payPlan && r.request.payPlan !== 'visita');
  const btn = (attrs, label, cls) => `<button type="button" class="btn ${cls}" data-id="${v.id}" ${attrs}>${label}</button>`;
  const manage = `<button type="button" class="btn secondary block" data-act="visitManage" data-req="${r.request.id}" data-v="${v.id}" data-role="${r.role}" data-dur="${v.dur}" data-label="${esc(fmtSlot(v))}">Cambiar o cancelar</button>`;
  // Más tiempo: lo puede pedir cualquiera de las dos partes y solo vale si la otra acepta.
  const name = isPro ? r.clientName : r.profile.firstName, extMine = ext && (ext.by || 'pro') === r.role;
  const paysMore = (x) => (isPro ? `recibes ${money(x.proDelta ?? x.priceDelta)} más` : `${money(x.priceDelta)} más`);
  const extHtml = !ext ? '' : extMine ? `<div class="note" style="margin-bottom:12px">${icon('clock')}<div>Has pedido ${durLabel(ext.minutes)} más, hasta las ${fmtTime(ext.newEnd)}. Esperando a ${esc(name)}.</div></div>`
    : `<div class="card" style="border:2px solid var(--marca);margin-bottom:12px" role="alert"><p class="bold">${esc(name)} pide ${durLabel(ext.minutes)} más</p><p>Hasta las <b>${fmtTime(ext.newEnd)}</b> · <b class="num">${paysMore(ext)}</b></p><div class="stack" style="margin-top:10px"><button class="btn primary block" data-act="respondExt" data-id="${v.id}" data-a="1" data-total="${ext.newTotal}">Aceptar</button><button class="btn secondary block" data-act="respondExt" data-id="${v.id}">Terminar a su hora</button></div><p class="xs muted" style="margin-top:6px">Si no respondes, termina a su hora.</p></div>`;
  const more = ext ? '' : btn(`data-act="moreTime" data-name="${esc(name)}"`, `${icon('clock', 'sm')} ${isPro ? 'Necesito más tiempo' : 'Pedir más tiempo'}`, 'secondary block');
  const ask = (t, label) => btn(`data-act="notDone" data-t="${t}" data-name="${esc(name)}"`, label, 'secondary block');
  let actionsHtml = '';
  if (r.noShow) {
    actionsHtml = isPro ? `<div class="card" style="border-color:var(--marca)"><p class="bold">${esc(r.clientName)} dice que no has venido</p><p class="small muted">${v.direct ? 'No se paga' : 'No se cobra'} mientras se aclara.</p><div class="stack" style="margin-top:12px"><a class="btn primary block" href="/mensajes/${r.request.conversationId}">Escribir</a>${ask('no_fui', 'No pude ir')}</div></div>`
      : `<div class="card"><p class="bold">Has dicho que ${esc(name)} no ha venido</p><p class="small muted">${v.direct ? 'No se paga.' : 'No se cobra nada.'}</p><div class="stack" style="margin-top:12px"><button type="button" class="btn primary block" data-act="weekOpen" data-conv="${r.request.conversationId}">Buscar otro día</button>${btn('data-act="itCame"', 'Al final sí ha venido', 'secondary block')}</div></div>`;
  } else if (r.leftOpen) {
    actionsHtml = isPro ? `${extHtml}<div class="stack"><a class="btn primary block" href="/visitas/${v.id}/cierre">He terminado</a>${v.status === 'confirmada' ? ask('no_fui', 'No se hizo') : ''}</div>`
      : `<div class="card"><p class="bold">¿Ha venido ${esc(name)}?</p><div class="stack" style="margin-top:12px">${btn('data-act="itCame"', 'Sí, ya ha terminado', 'primary block')}${v.status === 'confirmada' ? ask('no_ha_venido', 'No ha venido') : ''}</div></div>`;
  } else if (isPro) {
    if (v.status === 'confirmada') {
      // Un paso cada vez, y solo cuando toca: antes del día de la visita no hay nada que pulsar.
      const near = now >= r.startMs - 6 * 3600000, onTime = now >= r.startMs - 30 * 60000;
      const step = sent.has('he_llegado') ? null : sent.has('de_camino') ? ['he_llegado', `${icon('door', 'sm')} He llegado`] : ['de_camino', `${icon('walk', 'sm')} Voy de camino`];
      actionsHtml = near ? `<div class="stack">${onTime || !step ? btn('data-act="visitEvent" data-t="empezar"', 'Empezar visita', 'primary block') : ''}${step ? btn(`data-act="visitEvent" data-t="${step[0]}"`, step[1], onTime ? 'secondary block' : 'primary block') : ''}${btn(`data-act="visitTrouble" data-req="${r.request.id}" data-label="${esc(fmtSlot(v))}"`, 'Tengo un problema', 'ghost block')}</div>` : manage;
    } else if (v.status === 'en_curso') actionsHtml = `${extHtml}<div class="stack"><a class="btn primary block" href="/visitas/${v.id}/cierre">He terminado</a>${more}</div>`;
    else if (v.status === 'pendiente_cierre' && v.cash?.status !== 'declarado') actionsHtml = `<div class="note">${icon('clock')}<div>Falta que ${esc(r.clientName)} confirme.</div></div>`;
  } else {
    actionsHtml = extHtml;
    if (v.status === 'pendiente_cierre' && v.cash?.status !== 'declarado') actionsHtml += `<a class="btn primary block" href="/visitas/${v.id}/cierre">${grouped ? 'Confirmar la visita' : `Confirmar y pagar ${money(v.breakdown.total)}`}</a>`;
    if (v.status === 'confirmada' && now >= r.startMs + 30 * 60000) actionsHtml += `<div class="stack"><a class="btn primary block" href="/mensajes/${r.request.conversationId}">Escribir</a>${ask('no_ha_venido', 'No ha venido')}</div>`;
    else if (v.status === 'confirmada') actionsHtml += `<div class="stack">${manage}${btn('data-act="visitNote" data-t="aviso"', 'Dejar un aviso', 'ghost block')}</div>`;
    else if (v.status === 'en_curso') actionsHtml += more;
  }
  const extras = v.extensions?.filter((e) => e.status === 'aceptada') || [];
  const body = `<div class="pad section">
    <div class="card"><div class="row">${isPro ? avatar({ displayName: r.clientName, hue: 200 }, 48) : avatar(r.profile, 48)}<div class="grow"><p class="h3">${esc(isPro ? r.place : r.profile.displayName)}</p><p class="small" style="margin-top:4px"><span class="chip ${v.status === 'completada' ? 'ok' : v.status === 'cancelada' ? 'bad' : 'warn'} xs">${esc(statusText.visit[v.status])}</span></p></div></div>
      <hr>${v.status === 'en_curso' ? `<p class="h2">Hasta las ${fmtTime(v.start + v.dur)}</p>${r.endMs > now ? `<p class="small">Quedan ${durShort(Math.max(1, Math.ceil((r.endMs - now) / 60000)))}</p>` : ''}` : `<p class="bold">${esc(fmtSlot(v))}</p>`}${r.after ? `<p class="small">Después: <b>${esc(r.after.name)}</b>, ${fmtTime(r.after.start)}${r.after.travelMin ? ` · ${r.after.travelMin} min de camino` : ''}</p>` : ''}<p class="small muted">${esc(r.request.tasks.map((t) => (v.direct && t === 'habitual' ? 'Limpieza' : taskById(t)?.name)).join(', '))}</p>
      <table class="table small" style="margin-top:8px"><tr><td>${durLabel(v.breakdown.durMin)} × ${money(v.breakdown.rateCents)}/h${extras.length ? ` · ${extras.reduce((a, e) => a + e.minutes, 0)} min añadidos` : ''}</td><td class="r">${money(v.breakdown.base)}</td></tr><tr class="total"><td>${isPro ? 'Recibes' : 'Total'}</td><td class="r">${money(isPro ? v.breakdown.proReceives : v.breakdown.total)}</td></tr></table>
      ${r.payment && !isPro && !cashed ? `<p class="xs muted">Pago: ${esc(statusText.payment[r.payment.status])}${r.payment.checking ? ' · comprobando' : ''}</p>` : ''}</div>
    ${actionsHtml ? `<div class="section">${actionsHtml}</div>` : ''}${cashBlock(r)}
    ${isPro ? addressCard(v.status === 'confirmada' ? r.home : { ...r.home, accessLater: false }) : ''}
    ${visitPlanCard(r)}
    ${v.tasksDone?.length || v.tasksPending?.length ? `<div class="section"><h2 class="h3">Tareas</h2>${tasksSum(v)}</div>` : ''}
    <div class="row section" style="gap:8px"><a class="btn secondary grow" href="/mensajes/${r.request.conversationId}">${icon('chat', 'sm')} Escribir</a>${v.direct ? '' : `<a class="btn secondary grow" href="/ayuda/nueva?visita=${v.id}">${icon('help', 'sm')} Ayuda</a>`}</div>
    ${isPro && r.home ? `<details class="fold section"><summary>Mis notas${r.proNote ? ' · 1' : ''}</summary><form data-submit="saveProNote" data-client="${v.clientId}"><textarea class="input" name="text" rows="3" maxlength="1000" aria-label="Notas privadas sobre esta casa" placeholder="Solo las ves tú. Sin claves.">${esc(r.proNote || '')}</textarea><button class="btn secondary sm" style="margin-top:8px">Guardar</button></form></details>` : ''}
    <details class="fold${isPro && r.home ? '' : ' section'}" ${['en_curso', 'pendiente_cierre'].includes(v.status) ? 'open' : ''}><summary>Qué ha pasado</summary><ul class="timeline" style="margin-top:8px">${evs}</ul></details>
    ${isPro ? '' : `<a class="list-item" href="/reservas/${r.request.id}"><span class="grow">Ver la reserva completa</span>${icon('chev', 'sm')}</a>`}
    ${S.demo && ['confirmada', 'en_curso'].includes(v.status) ? `<div class="card flat section" style="border:1px dashed var(--linea)"><p class="xs bold">Reloj de prueba</p><div class="row wrap" style="margin-top:8px"><button class="btn soft sm" data-act="demoClock" data-id="${v.id}" data-phase="before">45 min antes</button><button class="btn soft sm" data-act="demoClock" data-id="${v.id}" data-phase="start">Hora de inicio</button><button class="btn soft sm" data-act="demoClock" data-id="${v.id}" data-phase="end">Hora de fin</button></div></div>` : ''}
  </div>`;
  return { title: 'Visita', body, backTo: isPro ? '/profesional/hoy' : '/reservas' };
});
// Lo hecho y lo que no dio tiempo, en dos líneas.
const tasksSum = (v) => `${v.tasksDone?.length ? `<p class="small">${icon('check', 'sm')} Hecho: ${esc(v.tasksDone.join(', '))}</p>` : ''}${v.tasksPending?.length ? `<p class="small">Pendiente: ${esc(v.tasksPending.join(', '))}</p>` : ''}`;
const SAVED = 'Guardado. Se envía al volver la conexión.';
act('visitEvent', async (el) => {
  try {
    const r = await visitStep(el.dataset.id, { type: el.dataset.t });
    toast(r.queued ? SAVED : 'Registrado. Hemos avisado.');
    if (r.queued) { el.disabled = true; el.textContent = 'Pendiente de enviar'; return; }
  } catch (e) { toast(e.message); }
  rerender();
});
// Nadie la cerró: se pregunta a cada parte lo que sabe.
act('itCame', async (el) => { try { const r = await visitStep(el.dataset.id, { type: 'ha_venido' }); if (r.queued) return toast(SAVED); if (r.status === 'pendiente_cierre') navigate(`/visitas/${el.dataset.id}/cierre`); else rerender(); } catch (e) { toast(e.message); } });
act('notDone', (el) => {
  const { id, name, t } = el.dataset, pro = t === 'no_fui';
  const p = panel(pro ? `<h2>¿Qué pasó?</h2><div class="stack"><button type="button" class="btn secondary block" data-act="clientAbsent" data-id="${id}" data-close>No había nadie en casa</button><button type="button" class="btn secondary block" data-ok>No pude ir</button></div><p class="small muted" style="margin-top:8px">Si no fuiste, no se cobra.</p>`
    : `<h2>¿No ha venido ${esc(name)}?</h2><p class="small muted">No pagas nada mientras se aclara.</p><div class="stack" style="margin-top:12px"><button type="button" class="btn primary block" data-ok>No ha venido</button><button type="button" class="btn ghost block" data-close>Volver</button></div>`, { label: 'La visita no se ha hecho' });
  p.el.querySelector('[data-ok]').onclick = async () => {
    try { await api(`/visits/${id}/event`, { method: 'POST', body: { type: t } }); p.close(); toast(pro ? 'Anotado. No se cobra.' : 'Anotado. No se cobra nada.'); navigate(`/visitas/${id}`, { replace: true }); }
    catch (e) { p.close(); toast(e.message); }
  };
});
// Lo que puede salir mal el día de la visita, en un solo sitio.
act('visitTrouble', (el) => {
  const { id, req, label } = el.dataset;
  const o = (act_, t, l) => `<button type="button" class="btn secondary block" data-act="${act_}" data-id="${id}" data-t="${t}" data-close>${l}</button>`;
  panel(`<h2>¿Qué pasa?</h2><div class="stack">${o('visitNote', 'retraso', 'Voy con retraso')}${o('visitNote', 'no_consigo_entrar', 'No consigo entrar')}${o('clientAbsent', '', `No hay nadie (tras ${CONFIG.tariff?.schedule?.noShowWaitMin || 30} min de espera)`)}<button type="button" class="btn secondary block" data-act="visitManage" data-req="${req}" data-v="${id}" data-role="pro" data-label="${esc(label)}" data-close>No puedo ir</button></div>`, { label: 'Tengo un problema' });
});
act('visitNote', (el) => {
  const labels = { retraso: 'Avisar de un retraso', no_consigo_entrar: 'No consigo entrar', aviso: 'Dejar un aviso' };
  const p = panel(`<h2>${labels[el.dataset.t]}</h2><form><label class="field"><span class="lbl">Mensaje (opcional)</span><input class="input" name="note" placeholder="${el.dataset.t === 'retraso' ? 'Llego 15 min tarde' : el.dataset.t === 'no_consigo_entrar' ? 'Estoy en el portal y nadie abre' : 'Escribe tu aviso'}"/></label>${el.dataset.t === 'no_consigo_entrar' ? '<p class="small muted" style="margin-top:8px">Queda anotada la hora.</p>' : ''}<button class="btn primary block" style="margin-top:12px">Enviar aviso</button></form>`, { label: labels[el.dataset.t] });
  p.el.querySelector('form').onsubmit = async (e) => { e.preventDefault(); try { await api(`/visits/${el.dataset.id}/event`, { method: 'POST', body: { type: el.dataset.t, note: new FormData(e.target).get('note') } }); p.close(); toast('Aviso enviado y registrado'); rerender(); } catch (err) { toast(err.message); } };
});
act('respondExt', async (el) => { await busy(el, async () => { try { await api(`/visits/${el.dataset.id}/extension/respond`, { method: 'POST', body: { accept: !!el.dataset.a, expectedTotal: el.dataset.total ? Number(el.dataset.total) : undefined } }); toast(el.dataset.a ? 'Aceptado. Nuevo total actualizado.' : 'Se mantiene la hora de fin acordada'); } catch (e) { toast(e.message); } }); rerender(); });

// ───────── 23 · Cierre y valoración ─────────
route('/visitas/:id/cierre', async ({ params, query }) => {
  const r = await api(`/visits/${params.id}`);
  const v = r.visit;
  if (r.role === 'pro') {
    if (v.status !== 'en_curso' && !r.leftOpen) { navigate(`/visitas/${v.id}`, { replace: true }); return { body: '' }; }
    const names = Object.fromEntries((r.planItems || []).map((x) => [x.id, x.name]));
    const planned = (r.plan?.tasks || []).map((id) => ({ name: names[id] || id, done: !Object.keys(v.checks || {}).length || !!v.checks[id] }));
    const tasks = planned.length ? planned : (r.request.priorities?.length ? r.request.priorities : r.request.tasks.map((t) => taskById(t)?.name)).map((name) => ({ name, done: true }));
    const body = `<div class="pad section"><h1>Terminar la visita</h1>
      <form data-submit="finishVisit" data-id="${v.id}" class="card section"><p class="bold">Duración: ${durLabel(v.dur)} (${fmtTime(v.start)}–${fmtTime(v.start + v.dur)})</p>${v.extensions?.filter((e) => e.status === 'aceptada').map((e) => `<p class="small">Extra aceptado: ${e.minutes} min · ${money(e.priceDelta)}</p>`).join('') || ''}
      <fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">¿Qué has hecho?</legend>${tasks.map((t) => `<label class="check"><input type="checkbox" name="done" value="${esc(t.name)}" ${t.done ? 'checked' : ''}/> ${esc(t.name)}</label>`).join('')}</fieldset>
      <label class="field"><span class="lbl">¿Cuánto tiempo has trabajado?</span><select class="input big" name="workedMin">${Array.from({ length: Math.max(1, (v.dur - 60) / 30 + 1) }, (_, k) => v.dur - k * 30).map((m) => `<option value="${m}">${durLabel(m)}${m === v.dur ? ' (lo reservado)' : ''}</option>`).join('')}</select></label>
      <label class="field"><span class="lbl">Queda pendiente (opcional)</span><input class="input" name="pending" placeholder="Ej.: cristales del salón"/></label>
      <label class="field"><span class="lbl">Nota para el hogar (opcional)</span><input class="input" name="note" maxlength="300" placeholder="Ej.: se ha acabado el friegasuelos"/></label>
      <p class="num bold" style="margin-top:12px">Recibes ${money(v.breakdown.proReceives)}</p>
      <button class="btn primary block" style="margin-top:12px">He terminado</button></form></div>`;
    return { title: 'Cierre', body };
  }
  const done = v.status === 'completada';
  const req = await api(`/requests/${r.request.id}`);
  const body = `<div class="pad section">
    ${!done ? `<h1>${v.needsYes ? `¿Ha venido ${esc(r.profile.firstName)}?` : '¿Todo bien con la visita?'}</h1><div class="card section"><p class="bold">${esc(fmtSlot(v))}</p><p class="small">${esc(r.profile.displayName)} · ${durLabel(v.dur)}</p>${v.bookedDur && v.bookedDur > v.dur ? `<p class="small badge-ok">${icon('check', 'sm')} Terminó antes: pagas ${durLabel(v.dur)} en lugar de ${durLabel(v.bookedDur)}</p>` : ''}${v.extensions?.filter((e) => e.status === 'aceptada').map((e) => `<p class="small">Incluye ${e.minutes} min adicionales aceptados (${money(e.priceDelta)})</p>`).join('') || ''}${tasksSum(v)}<p class="num" style="margin-top:8px;font-size:20px;font-weight:700">${money(v.breakdown.total)}</p></div>
      ${v.status === 'pendiente_cierre' ? `${v.cash?.status === 'declarado' ? '' : `<div class="stack section"><button class="btn primary block" data-act="confirmPay" data-id="${v.id}" data-total="${v.breakdown.total}">${v.direct ? 'Sí, todo bien' : r.request?.payPlan && r.request.payPlan !== 'visita' ? 'Confirmar la visita' : `Confirmar y pagar ${money(v.breakdown.total)}`}</button></div>`}${cashBlock(r)}${v.needsYes ? `<button type="button" class="btn secondary block" data-act="notDone" data-t="no_ha_venido" data-id="${v.id}" data-name="${esc(r.profile.firstName)}">No ha venido</button>` : ''}${v.direct ? `<a class="btn ghost block" href="/mensajes/${r.request.conversationId}">Algo no ha ido bien</a>` : `<button class="btn ghost block" data-act="needHelp" data-id="${v.id}">Algo no ha ido bien</button>`}` : `<p class="note info">${icon('info')} La visita aún no ha terminado.</p>`}`
    : v.direct ? `${v.cash ? '' : `<h1>Falta pagarla</h1><p class="num" style="font-size:20px;font-weight:700;margin-top:6px">${money(v.breakdown.total)}</p>`}${cashBlock(r)}<a class="btn secondary block" style="margin-top:12px" href="/mensajes/${r.request.conversationId}">Volver al chat</a>`
    : v.cash?.status === 'confirmado' ? cashBlock(r) : v.billing && v.billing !== 'cobrado' ? `<div class="note ok">${icon('checkCircle')}<div><b>Visita confirmada.</b> Se paga ${esc(r.request.payPlanText.toLowerCase())}.</div></div>${cashBlock(r)}`
    : `<div class="note ok">${icon('checkCircle')}<div><b>Visita confirmada.</b> Cobrado ${money(r.payment?.capturedCents || v.breakdown.total)}. ${r.payment?.receiptId ? `<a href="/cuenta/pagos/${r.payment.receiptId}">Ver recibo</a>` : ''}</div></div>`}
    ${done && !v.direct && (req.review.eligible || (req.review.updatable && query.actualizar)) ? reviewForm(r, req, !!query.actualizar) : ''}
    ${done && !v.direct && req.review.done && !query.actualizar ? `<p class="small muted section">Ya has publicado una opinión. ${esc(req.review.rule)}${req.review.updatable ? ` <a href="?actualizar=1">Actualizar mi opinión</a>` : ''}</p>` : ''}
    ${done && !v.direct ? `<div class="section"><button class="btn secondary block" data-act="repeatBooking" data-id="${r.profile.id}" data-dur="${v.dur}" data-tasks="${r.request.tasks.join(',')}">Volver a reservar con ${esc(r.profile.firstName)}</button><a class="btn ghost block" href="/ayuda/nueva?visita=${v.id}">Algo no ha ido bien</a></div>` : ''}
  </div>`;
  return { title: 'Cierre de la visita', body, backTo: `/visitas/${v.id}` };
});
function reviewForm(r, req, update = false) {
  const labels = ['Muy mal', 'Mal', 'Regular', 'Bien', 'Excelente'];
  const cat = (k, l) => `<label class="field"><span class="lbl">${l}</span><select class="input" name="${k}"><option value="">Igual que la general</option>${[5, 4, 3, 2, 1].map((n) => `<option value="${n}">${n} · ${labels[n - 1]}</option>`).join('')}</select></label>`;
  return `<form class="card section" data-submit="reviewPreview" data-req="${r.request.id}" ${update ? 'data-update="1"' : ''}><h2 class="h3">${update ? 'Actualiza tu opinión sobre' : 'Valora a'} ${esc(r.profile.firstName)}</h2>${update ? '<p class="small muted">Sustituye a la anterior.</p>' : ''}<p class="xs muted">${esc(req.review.rule)}</p>
    <fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">Valoración general</legend><div class="row wrap" role="radiogroup">${[1, 2, 3, 4, 5].map((n) => `<label class="chip line" style="min-height:44px;cursor:pointer"><input type="radio" name="stars" value="${n}" required ${n === 5 ? '' : ''}/> ${'★'.repeat(n)} <span class="xs">${labels[n - 1]}</span></label>`).join('')}</div></fieldset>
    ${cat('puntualidad', 'Puntualidad')}${cat('comunicacion', 'Comunicación')}${cat('calidad', 'Calidad')}
    <label class="field"><span class="lbl">Comentario (opcional)</span><textarea class="input" name="text" maxlength="1200"></textarea></label>
    <label class="field"><span class="lbl">¿Qué te gustaría que supiera otra persona antes de reservar?</span><textarea class="input" name="tip" maxlength="400"></textarea></label>
    <p class="note warn small" style="margin-top:12px">${icon('info')} Será pública. Sin direcciones ni datos personales.</p>
    <button class="btn primary block" style="margin-top:12px">Revisar antes de publicar</button></form>`;
}
act('finishVisit', async (f, data) => {
  const fd = new FormData(f);
  try { const out = await visitStep(f.dataset.id, { type: 'terminar', tasksDone: fd.getAll('done'), tasksPending: [...[...f.querySelectorAll('input[name=done]:not(:checked)')].map((x) => x.value), ...(data.pending ? [data.pending] : [])], workedMin: Number(fd.get('workedMin')) || undefined, note: data.note || '' }); if (out.queued) return toast(SAVED); toast(out.waits && !out.direct ? `Listo. Se cobra cuando lo confirme ${out.waits}.` : 'Visita terminada'); navigate(`/visitas/${f.dataset.id}`, { replace: true }); }
  catch (e) { toast(e.message); }
});
act('confirmPay', async (el) => {
  await busy(el, async () => {
    el.textContent = 'Confirmando…';
    try { const r = await api(`/visits/${el.dataset.id}/confirm`, { method: 'POST', body: { expectedTotal: Number(el.dataset.total), idempotencyKey: el.dataset.id } }); toast(r.direct ? 'Visita confirmada' : r.grouped ? r.message : `Pago de ${money(r.payment.capturedCents)} confirmado`); }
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
  const body = `<div class="pad section">${payments.length ? payments.map((p) => `<a class="list-item" href="${p.receiptId ? `/cuenta/pagos/${p.receiptId}` : `/visitas/${p.visitId}`}"><span class="ic">${icon('euroCircle')}</span><span class="grow"><b>${esc(p.proName)}</b> · ${esc(fmtDayNum(p.visit.date))}<br><span class="small muted">${p.visit.cash?.status === 'confirmado' ? 'En efectivo' : `${esc(statusText.payment[p.status])}${p.checking ? ' · comprobando' : ''}${p.refundedCents ? ` · devuelto ${money(p.refundedCents)}` : ''}`}</span></span><span class="num bold">${money(p.visit.cash?.status === 'confirmado' ? p.visit.cash.cents : p.capturedCents || p.authorizedCents)}</span>${icon('chev', 'sm')}</a>`).join('') : '<div class="empty"><p class="big">Sin pagos todavía</p></div>'}</div>`;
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
    <p class="xs muted" style="margin-top:8px">Pago simulado. No es una factura.</p></div></div>`;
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
  if (!S.me && caps().group) { navigate('/acceso', { replace: true }); return { body: '' }; }
  if (!S.me) return { title: 'Cuenta', header: `<header class="appbar"><h1 style="margin-left:12px">Cuenta</h1></header>`, body: `<div class="pad section"><div class="card center"><p class="h3">Explora sin cuenta</p><p class="muted small" style="margin-top:4px">Te pediremos entrar para escribir, sincronizar guardados o enviar una solicitud.</p><a class="btn primary block" style="margin-top:12px" href="/acceso?motivo=${encodeURIComponent('Entra en tu cuenta')}&next=/cuenta">Entrar</a>${S.demo ? '<button class="btn ghost block" data-act="openDemo">Entrar con una cuenta de ejemplo</button>' : ''}</div><a class="card link row section" href="/profesional">${icon('sparkle')}<span class="grow"><b>Ofrecer mis servicios</b></span>${icon('chev')}</a></div>` };
  const me = S.me;
  const isPro = me.activeMode === 'pro', group = caps().group;
  const [{ homes }, mine, acct] = await Promise.all([api('/homes'), isPro ? api('/pro/me').catch(() => null) : null, isPro && !group ? api('/pro/payout-account').catch(() => null) : null]);
  const row = (href, ic, t, sub = '') => `<a class="list-item" href="${href}">${icon(ic)}<span class="grow"><b>${t}</b>${sub ? `<br><span class="small muted">${sub}</span>` : ''}</span>${icon('chev')}</a>`;
  const p = mine?.profile;
  // Una sola cuenta para las dos cosas: se elige qué hacer ahora y se conservan reservas, mensajes y datos.
  const modes = me.activeMode === 'support' ? '' : group ? (me.roles.includes('pro') && (homes.length || !isPro) ? `<div class="seg section" role="group" aria-label="Qué quieres ver"><button type="button" ${isPro ? '' : 'aria-current="page"'} data-act="switchMode" data-m="client">Mi casa</button><button type="button" ${isPro ? 'aria-current="page"' : ''} data-act="switchMode" data-m="pro">Mi trabajo</button></div>` : '') : `<div class="card section"><p class="bold">¿Qué quieres hacer ahora?</p>
      <div class="mode-switch" role="radiogroup" aria-label="Modo de uso" style="margin-top:8px">
        <button class="option ${!isPro ? 'on' : ''}" role="radio" aria-checked="${!isPro}" data-act="switchMode" data-m="client"><span class="ic">${icon('home')}</span><span class="stack-t"><b>Buscar ayuda para mi casa</b></span></button>
        ${me.roles.includes('pro') ? `<button class="option ${isPro ? 'on' : ''}" role="radio" aria-checked="${isPro}" data-act="switchMode" data-m="pro"><span class="ic">${icon('broom')}</span><span class="stack-t"><b>Ofrecer mis servicios</b></span></button>` : `<a class="option" href="/profesional"><span class="ic">${icon('broom')}</span><span class="stack-t"><b>Ofrecer mis servicios</b></span></a>`}
      </div>
      ${me.roles.includes('support') ? `<button class="btn secondary block" style="margin-top:8px" data-act="switchMode" data-m="support">Ir a gestión</button>` : ''}</div>`;
  const proBlock = isPro && p && group ? `<div class="card section" style="padding-top:4px;padding-bottom:4px">
      ${row('/profesional/casas', 'home', 'Mis casas')}
      ${row('/profesional/disponibilidad', 'clock', 'Mi horario')}
      ${row('/profesional/presentacion', 'edit', 'Mi foto y mi nombre')}
    </div>` : isPro && p ? `<div class="card section" style="padding-top:4px;padding-bottom:4px">
      <a class="list-item" href="/p/${p.id}">${avatar(p, 48)}<span class="grow"><b>${esc(p.firstName)} ${esc(p.lastInitial)}.</b><br><span class="small muted">${p.status === 'published' ? 'Perfil publicado' : p.status === 'paused' ? 'Perfil pausado' : p.status === 'privado' ? 'Perfil privado' : 'Perfil sin publicar'} · Ver cómo te ven</span></span>${icon('chev')}</a>
      ${row('/profesional/presentacion', 'edit', 'Tu presentación')}
      ${row('/profesional/tarifas', 'euro', 'Servicios y tarifas', `${money(p.rateCents)}/h`)}
      ${row('/profesional/disponibilidad', 'clock', 'Cambiar mis horarios')}
      ${row('/profesional/zonas', 'pin', 'Zonas y desplazamientos')}
      ${row('/profesional/casas', 'home', 'Mis casas')}
      ${row('/profesional/cobros', 'lock', 'Mi cuenta bancaria', acct?.account?.status === 'verificada' ? '' : acct?.account ? 'Faltan datos' : 'Sin añadir')}
      ${row('/profesional/opiniones', 'star', 'Opiniones')}
      ${row('/profesional/publicar', 'shield', 'Comprobaciones y publicación')}
    </div>` : '';
  const clientBlock = !isPro && group ? `<div class="card section" style="padding-top:4px;padding-bottom:4px">${row('/invitar?casa=1', 'send', 'Invitar a quien limpia')}</div>` : !isPro && me.activeMode !== 'support' ? `<div class="card section" style="padding-top:4px;padding-bottom:4px">
      ${row('/mi-hogar', 'home', 'Mi hogar', `${homes.length} ${homes.length === 1 ? 'vivienda' : 'viviendas'}`)}
      ${row('/cuenta/pagos', 'euroCircle', 'Pagos y recibos')}
      ${row('/guardados', 'heart', 'Perfiles guardados')}
    </div>` : '';
  const body = `<div class="pad section">
    <div class="card row">${avatar({ displayName: me.name, hue: 330 }, 56)}<div class="grow"><p class="h3">${esc(me.name)}</p><p class="small muted">${esc(me.contact)}</p></div></div>
    ${modes}${proBlock}${clientBlock}
    <div class="card section" style="padding-top:4px;padding-bottom:4px">
      ${row('/cuenta/datos', 'user', group ? 'Mis datos' : 'Datos personales y acceso')}
      ${caps().clave ? row('/cuenta/clave', 'lock', 'Cambiar la clave') : ''}
      ${row('/avisos', 'bell', 'Avisos y notificaciones', me.unreadNotifs ? `${me.unreadNotifs} sin leer` : '')}
      ${me.owner ? row('/cuenta/personas', 'user', 'Personas con cuenta') : ''}
      ${row('/cuenta/dispositivos', 'lock', 'Dispositivos')}
      ${caps().group ? '' : row('/cuenta/privacidad', 'lock', 'Qué información es pública')}
      ${row('/cuenta/bloqueados', 'ban', group ? 'Personas bloqueadas' : 'Perfiles bloqueados')}
      ${group ? '' : row('/ayuda/nueva', 'help', 'Ayuda e incidencias')}
    </div>
    <div class="card section" style="padding-top:4px;padding-bottom:4px">
      <button class="list-item" style="width:100%;background:none;border:0;text-align:left;cursor:pointer;font:inherit" data-act="installApp">${icon('download')}<span class="grow"><b>Instalar Chachat</b></span>${icon('chev')}</button>
      ${S.demo ? `<button class="list-item" style="width:100%;background:none;border:0;text-align:left;cursor:pointer;font:inherit" data-act="openDemo">${icon('swap')}<span class="grow"><b>Cambiar a otra cuenta de ejemplo</b></span>${icon('chev')}</button>` : ''}
    </div>
    ${group ? '' : `<div class="card section"><label class="check"><input type="checkbox" data-change="toggleMarketing" ${me.marketing ? 'checked' : ''}/> <span>Novedades y ofertas de ${esc(CONFIG.brand.name)} </span></label></div>`}
    <div class="stack section"><button class="btn secondary block" data-act="logout">${icon('logout')} Cerrar sesión</button><a class="btn ghost block" href="/cuenta/eliminar">Eliminar mi cuenta</a></div>
  </div>`;
  return { title: 'Cuenta', header: `<header class="appbar"><h1 style="margin-left:12px">Cuenta</h1>${me.roles.includes('pro') && !group ? `<span class="mode-pill">${me.activeMode === 'pro' ? 'Modo profesional' : 'Modo cliente'}</span>` : ''}</header>`, body };
});
act('switchMode', async (el) => {
  if (S.me?.activeMode === el.dataset.m) return;
  const r = await api('/me/mode', { method: 'POST', body: { mode: el.dataset.m } });
  S.me = r.user;
  if (!caps().group) toast(el.dataset.m === 'pro' ? 'Ahora estás en modo profesional' : el.dataset.m === 'support' ? 'Modo soporte' : 'Ahora estás en modo cliente');
  navigate(defaultHome());
});
act('toggleMarketing', async (el) => { const r = await api('/me', { method: 'PUT', body: { marketing: el.checked } }); S.me = r.user; toast('Preferencia guardada'); });
act('logout', async () => { try { await api('/auth/logout', { method: 'POST' }); } catch {} store.del('ch.token'); S.me = null; navigate(defaultHome()); });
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
  try { await api('/me/close', { method: 'POST', body: { confirm: data.confirm } }); store.del('ch.token'); S.me = null; toast('Cuenta eliminada'); navigate(defaultHome(), { replace: true }); } catch (e) { toast(e.message); }
});
route('/cuenta/datos', () => {
  if (!requireLogin('Entra para ver tus datos')) return { body: '' };
  const pending = store.sget('ch.newContact');
  const test = store.sget('ch.newTestCode');
  return { title: 'Datos personales', body: `<div class="pad section">
    <form data-submit="saveMe"><label class="field"><span class="lbl">Nombre y apellidos</span><input class="input" name="name" autocomplete="name" value="${esc(S.me?.name)}" required minlength="2"/></label><button class="btn primary block" style="margin-top:12px">Guardar nombre</button></form>
    <h2 class="h3 section">Correo o teléfono de acceso</h2><p class="small muted">Ahora: <b>${esc(S.me?.contact)}</b></p>
    ${caps().clave && !caps().codes ? '' : pending ? `<form data-submit="contactVerify" style="margin-top:8px"><p class="small">Hemos enviado un código a <b>${esc(pending)}</b>.</p>${test ? `<p class="small note info">Modo de prueba: el código es <b class="num">${esc(test)}</b></p>` : ''}<label class="field"><span class="lbl">Código</span><input class="input num" name="code" inputmode="numeric" maxlength="6" required/></label><button class="btn primary block" style="margin-top:12px">Confirmar cambio</button><button type="button" class="btn ghost block" data-act="contactCancel">Cancelar</button></form>`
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
  return { title: 'Dispositivos', body: `<div class="pad section"><p class="muted small">Si no reconoces alguno, cierra su sesión.</p>
    ${sessions.map((x) => `<div class="list-item">${icon('lock')}<span class="grow"><b>${esc(x.device)}</b>${x.current ? ' <span class="chip xs">Este dispositivo</span>' : ''}<br><span class="xs muted">Último uso: ${esc(fmtStamp(x.lastSeen))}</span></span>${x.current ? '' : `<button class="btn secondary sm" data-act="endSession" data-id="${esc(x.id)}">Cerrar</button>`}</div>`).join('')}
    ${sessions.length > 1 ? '<button class="btn secondary block section" data-act="endOthers">Cerrar sesión en los demás</button>' : ''}</div>` };
});
act('endSession', async (el) => { await api(`/me/sessions/${el.dataset.id}`, { method: 'DELETE' }); toast('Sesión cerrada'); rerender(); });
act('endOthers', async () => { await api('/auth/logout-all', { method: 'POST', body: { keepCurrent: true } }); toast('Sesiones cerradas'); rerender(); });
// Las viviendas se ven y se cambian en un solo sitio.
route('/cuenta/viviendas', async () => { navigate('/mi-hogar', { replace: true }); return { body: '' }; });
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
    <div class="card flat section">${perm === 'denied' ? '<p class="small">Has bloqueado los avisos del navegador. Seguirás viéndolos aquí.</p>' : perm === 'default' ? '<button class="btn secondary sm" data-act="askNotif" style="margin-top:8px">Activar avisos del navegador</button>' : perm === 'granted' ? '<p class="small badge-ok">Avisos del navegador activados.</p>' : ''}<a class="btn ghost block" style="margin-top:8px" href="/avisos/preferencias">${icon('gear', 'sm')} Qué te avisamos y cuándo</a></div></div>`;
  return { title: 'Avisos', body };
});
route('/avisos/preferencias', async () => {
  if (!requireLogin('Entra para elegir tus avisos')) return { body: '' };
  const p = S.me.prefs;
  const cats = [['mensajes', 'Mensajes nuevos'], ['recordatorios', 'Recordatorios'], ['visitas', 'Visitas'], ['solicitudes', 'Solicitudes'], ['cambios', 'Cambios de horario'], ['pagos', 'Pagos']];
  const opts = (sel) => { let o = ''; for (let t = 0; t < 24 * 60; t += 30) o += `<option value="${t}" ${t === sel ? 'selected' : ''}>${fmtTime(t)}</option>`; return o; };
  const body = `<form class="pad section" data-submit="savePrefs">
    <p class="small muted">Avisos del navegador. En la app lo verás siempre todo.</p>
    <fieldset class="field"><legend class="lbl">Avisarme de</legend>${cats.map(([k, l]) => `<label class="check"><input type="checkbox" name="cat_${k}" ${p.cats[k] ? 'checked' : ''}/> ${l}</label>`).join('')}</fieldset>
    <fieldset class="field"><legend class="lbl">Horas de descanso</legend><label class="check"><input type="checkbox" name="quiet" ${p.quiet.enabled ? 'checked' : ''}/> No avisarme durante estas horas</label><div class="row" style="gap:8px"><label class="field grow" style="margin-top:0"><span class="lbl small">Desde</span><select class="input" name="from">${opts(p.quiet.from)}</select></label><label class="field grow" style="margin-top:0"><span class="lbl small">Hasta</span><select class="input" name="to">${opts(p.quiet.to)}</select></label></div></fieldset>
    <fieldset class="field"><legend class="lbl">Pantalla de bloqueo</legend><label class="check"><input type="checkbox" name="lockDetail" ${p.lockDetail ? 'checked' : ''}/> Mostrar nombres, horas e importes</label></fieldset>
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
