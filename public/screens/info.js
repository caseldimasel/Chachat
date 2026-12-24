// Web pública: cómo funciona, centro de ayuda, contacto, seguridad, precios, zonas y textos legales.
import { route, act, api, navigate, S, esc, icon, toast, loc, money } from '../core.js';
import { quote } from '../shared/pricing.js';
import { CONFIG } from '../shared/config.js';
import { ZONES, zoneLabel } from '../shared/catalog.js';
import { HELP, LEGAL, feeText, proFeeText } from '../shared/legal.js';

const page = (title, inner, { back = true } = {}) => ({ title, tabs: true, body: `<div class="pad section info-page">${inner}</div>`, ...(back ? {} : {}) });
const paras = (arr) => arr.map((p) => `<p style="margin-top:10px">${esc(p)}</p>`).join('');
const footer = () => `<nav class="info-links section" aria-label="Información">
  <a href="/como-funciona">Cómo funciona</a><a href="/ayuda">Ayuda</a><a href="/seguridad">Seguridad</a><a href="/precios">Precios</a><a href="/zonas">Zonas</a><a href="/contacto">Contacto</a><a href="/sobre-nosotros">Sobre nosotros</a><a href="/legal">Legal</a></nav>`;

route('/como-funciona', () => page('Cómo funciona', `<h1>La confianza empieza con un chat</h1>
  <p class="muted" style="margin-top:8px">Antes de reservar, puedes hablar con la persona que vendrá a casa. Cuéntale qué necesitas en casa y resuelve tus dudas.</p>
  <ol class="steps-big section">
    <li><b>Encuentra</b><span>Elige el servicio, si es un día o cada semana y dónde. Solo verás a quien de verdad puede ir.</span></li>
    <li><b>Habla</b><span>Escribe gratis a quien te encaje: «¿Te vendría bien los martes por la mañana?». Acordad tareas y horario.</span></li>
    <li><b>Reserva</b><span>Ves el total antes de enviar la solicitud. Quien viene a casa acepta o propone otra hora.</span></li>
    <li><b>Paga por el tiempo real</b><span>Hasta que termina la visita solo se retiene el importe. Después, recibo y la opción de repetir con la misma persona.</span></li>
  </ol>
  <div class="section"><h2>¿Ayudas en casas?</h2><p class="muted" style="margin-top:6px">Elige tu zona, tu horario, tus tareas y tu tarifa.</p></div>
  <div class="btns col section"><a class="btn primary xl block" href="/buscar">Buscar profesionales</a><a class="btn secondary block" href="/profesional">Ofrecer mis servicios</a></div>${footer()}`));

route('/ayuda', ({ query }) => {
  const q = (query.q || '').toLowerCase();
  const hit = (it) => !q || it.q.toLowerCase().includes(q) || it.a().join(' ').toLowerCase().includes(q);
  const cats = HELP.map((c) => ({ ...c, items: c.items.filter(hit) })).filter((c) => c.items.length);
  return page('Ayuda', `<h1>¿En qué te ayudamos?</h1>
    <form class="section" data-submit="helpSearch" role="search"><label class="sr-only" for="hq">Buscar en la ayuda</label><input id="hq" class="input" name="q" value="${esc(query.q || '')}" placeholder="Buscar: cancelar, pagos, recurrente…"/></form>
    ${cats.map((c) => `<h2 class="h3 section">${esc(c.cat)}</h2><div class="card" style="padding-top:4px;padding-bottom:4px">${c.items.map((it) => `<a class="list-item" href="/ayuda/articulo/${it.slug}"><span class="grow">${esc(it.q)}</span>${icon('chev')}</a>`).join('')}</div>`).join('') || '<p class="muted section">No hay resultados. Escríbenos desde Contacto.</p>'}
    <div class="card section row">${icon('chat')}<span class="grow"><b>¿No lo encuentras?</b><br><span class="small muted">Te respondemos personas, no robots.</span></span><a class="btn secondary sm" href="/contacto">Contacto</a></div>${footer()}`);
});
act('helpSearch', (f, data) => navigate(`/ayuda?q=${encodeURIComponent(data.q || '')}`, { replace: true }));
route('/ayuda/articulo/:slug', ({ params }) => {
  const it = HELP.flatMap((c) => c.items).find((x) => x.slug === params.slug);
  if (!it) return page('Ayuda', '<p>Artículo no encontrado. <a href="/ayuda">Volver a la ayuda</a></p>');
  return page(it.q, `<h1>${esc(it.q)}</h1>${paras(it.a())}<p class="section"><a href="/ayuda">← Toda la ayuda</a></p><div class="card section row"><span class="grow small">¿Te ha resuelto la duda?</span><a class="btn secondary sm" href="/contacto">Escribir a soporte</a></div>`);
});
route('/ayuda/acceso', () => { navigate('/contacto?tema=acceso', { replace: true }); return { body: '' }; });

route('/contacto', ({ query }) => {
  const topic = query.tema || 'otro';
  const opts = [['acceso', 'No puedo entrar en mi cuenta'], ['cuenta', 'Mi cuenta'], ['pago', 'Un pago o un cobro'], ['perfil', 'Mi perfil profesional'], ['seguridad', 'Seguridad o una denuncia'], ['otro', 'Otra consulta']];
  return page('Contacto', `<h1>Escríbenos</h1><p class="muted" style="margin-top:6px">Te respondemos al correo o teléfono que indiques. Para una visita concreta, abre una incidencia desde la propia visita: es más rápido.</p>
    <form class="section" data-submit="sendTicket">
      <label class="field"><span class="lbl">Tema</span><select class="input" name="topic">${opts.map(([v, l]) => `<option value="${v}" ${v === topic ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
      ${S.me ? `<p class="small muted" style="margin-top:8px">Te responderemos a ${esc(S.me.contact)}.</p>` : `<label class="field"><span class="lbl">Correo o teléfono para responderte</span><input class="input" name="replyTo" required autocomplete="email"/></label>`}
      <label class="field"><span class="lbl">Cuéntanos qué pasa</span><textarea class="input" name="message" rows="5" required minlength="10" placeholder="${topic === 'acceso' ? 'Correo o teléfono antiguo de la cuenta y qué ha pasado' : ''}"></textarea></label>
      <button class="btn primary block xl" style="margin-top:12px">Enviar</button></form>
    <p class="small muted section">Emergencias: llama al 112.</p>${footer()}`);
});
act('sendTicket', async (f, data) => {
  try { const r = await api('/support/tickets', { method: 'POST', body: data }); f.innerHTML = `<div class="note ok" role="status">${icon('check')}<div><b>Recibido</b><p class="small">Referencia ${esc(r.ticket.ref)}. Te responderemos lo antes posible.</p></div></div>`; } catch (e) { toast(e.message); }
});

route('/seguridad', () => page('Seguridad y confianza', `<h1>Seguridad y confianza</h1>
  ${[['Siempre la misma persona', 'Solo se anuncian particulares que limpian personalmente. Sabes quién entra en tu casa.'],
    ['Hablad antes', 'El chat es privado. Hasta que hay una visita aceptada no se comparten teléfonos ni direcciones.'],
    ['Tu dirección, protegida', 'Solo la ve quien viene a casa de una visita aceptada. En los mapas mostramos zonas aproximadas, nunca domicilios.'],
    ['Opiniones de verdad', 'Solo opina quien ha tenido una visita completada y pagada.'],
    ['Pagos dentro de la app', 'Retención antes, cargo al terminar, con recibo. Nunca se paga por un mensaje.'],
    ['Ayuda cuando la necesitas', 'Incidencias desde la visita, con seguimiento. Bloquea o denuncia desde el chat.']].map(([t, d]) => `<div class="list-item">${icon('shield')}<span class="grow"><b>${t}</b><br><span class="small muted">${d}</span></span></div>`).join('')}
  <p class="small muted section">Chachat no ofrece seguros ni comprueba antecedentes penales. Lo que no comprobamos, no lo mostramos.</p>${footer()}`));

route('/precios', () => {
  // El ejemplo lo calcula el mismo motor que se usa al reservar: no hay porcentajes escritos a mano.
  const t = CONFIG.tariff || {};
  const P = { clientFee: { pct: t.clientFeePct || 0, ...(t.clientFeeRepeatPct != null ? { repeatPct: t.clientFeeRepeatPct } : {}), minCents: t.clientFeeMinCents || 0, maxCents: t.clientFeeMaxCents || 0 }, levels: { bronce: { commissionPct: t.proPct || 0, acquisitionPct: t.proFirstPct || 0 } }, commission: {}, tax: t.tax || {} };
  const q1 = quote(P, { rateCents: 1700, durMin: 180, first: true }), q2 = quote(P, { rateCents: 1700, durMin: 180, first: false });
  const e = (c) => money(c);
  const total8 = q1.total + q2.total * 7;
  return page('Precios', `<h1>Precios claros</h1>
  <div class="list-item section">${icon('check')}<span class="grow"><b>Gratis</b><br><span class="small muted">Registrarte, tu perfil, el chat, la agenda y las casas que ya organizas por tu cuenta.</span></span></div>
  <div class="list-item">${icon('euro')}<span class="grow"><b>Quien trabaja pone su precio</b><br><span class="small muted">${esc(proFeeText())}</span></span></div>
  <div class="list-item">${icon('home')}<span class="grow"><b>Gastos de gestión del hogar</b><br><span class="small muted">${esc(feeText())}</span></span></div>
  <h2 class="h3 section">Un ejemplo</h2>
  <p class="small">Martes y jueves, 3 horas a 17 €/h durante cuatro semanas (8 visitas):</p>
  <table class="table" style="margin-top:6px"><tbody>
    <tr><td>Servicio por visita (3 h × 17 €)</td><td class="r num">${e(q1.service)}</td></tr>
    <tr><td>Primera visita</td><td class="r num">${e(q1.total)}</td></tr>
    ${q2.total !== q1.total ? `<tr><td>Cada visita siguiente</td><td class="r num">${e(q2.total)}</td></tr>` : ''}
    <tr class="bold"><td>Las 8 visitas</td><td class="r num">${e(total8)}</td></tr>
  </tbody></table>
  <p class="xs muted">Antes de enviar una solicitud ves siempre el desglose completo. Cada visita se paga por separado: nunca cobramos varias semanas por adelantado.</p>
  ${t.scenario === 'prueba' ? '<p class="xs muted section">Estas condiciones están en pruebas y pendientes de aprobación: no se aplican a cobros reales.</p>' : ''}
  ${paras([CONFIG.cancellation.text, 'Pagas por el tiempo acordado. Si hace falta más tiempo, se te pide y tú decides antes de que cambie nada.'])}
  <a class="btn primary block xl section" href="/buscar">Ver quién puede venir</a>${footer()}`);
});

route('/zonas', () => {
  const by = {};
  for (const z of ZONES) (by[z.city] = by[z.city] || []).push(z);
  return page('Zonas', `<h1>Dónde estamos</h1><p class="muted" style="margin-top:6px">Empezamos en Madrid y alrededores.</p>
    ${Object.entries(by).map(([city, zs]) => `<h2 class="h3 section">${esc(city)}</h2><div class="row wrap" style="gap:8px;margin-top:8px">${zs.map((z) => `<a class="chip line" href="/limpieza/${z.id}">${esc(z.name)}</a>`).join('')}</div>`).join('')}
    <p class="small muted section">¿No estamos en tu zona? <a href="/contacto">Cuéntanoslo</a>.</p>${footer()}`);
});
// Páginas locales: solo para zonas con cobertura real (profesionales publicadas).
route('/limpieza/:zone', async ({ params }) => {
  const z = ZONES.find((x) => x.id === params.zone);
  if (!z) return page('Zona', '<p>Zona no encontrada. <a href="/zonas">Ver zonas</a></p>');
  let people = [];
  try { people = (await api(`/featured?zone=${z.id}&limit=6`)).profiles || []; } catch {}
  return page(`Limpieza en ${z.name}`, `<h1>Limpieza del hogar en ${esc(zoneLabel(z))}</h1>
    <p class="muted" style="margin-top:6px">${people.length ? `${people.length} ${people.length === 1 ? 'persona trabaja' : 'personas trabajan'} cerca. Escríbeles gratis.` : 'Todavía no hay perfiles publicados aquí.'}</p>
    ${people.map((p) => `<a class="list-item" href="/p/${p.id}"><span class="grow"><b>${esc(p.firstName)}</b><br><span class="small muted">${p.rateCents ? `${(p.rateCents / 100).toFixed(2).replace('.', ',').replace(',00', '')} €/h` : ''}</span></span>${icon('chev')}</a>`).join('')}
    <a class="btn primary block xl section" href="/buscar">Buscar en ${esc(z.name)}</a>${footer()}`);
});

route('/sobre-nosotros', () => page('Sobre nosotros', `<h1>Chachat: muchacha + chat</h1>
  ${paras(['Creemos que dejar entrar a alguien en tu casa empieza por conocerle. Por eso en Chachat hablas directamente con la persona que va a limpiar, antes de contratarla.', 'Nos dedicamos solo a la limpieza del hogar, con personas particulares que trabajan por su cuenta. Queremos que encuentres a alguien de confianza y sigas con ella durante años.'])}${footer()}`));

route('/legal', () => page('Legal', `<h1>Información legal</h1><p class="note warn small" style="margin-top:10px">${icon('alert')} ${esc(CONFIG.legal.status)}.</p>
  <div class="card section" style="padding-top:4px;padding-bottom:4px">${Object.entries(LEGAL).map(([k, d]) => `<a class="list-item" href="/legal/${k}"><span class="grow">${esc(d.title)}</span>${icon('chev')}</a>`).join('')}</div>${footer()}`));
route('/legal/:doc', ({ params }) => {
  const d = LEGAL[params.doc];
  if (!d) return page('Legal', '<p>Documento no encontrado. <a href="/legal">Ver todos</a></p>');
  return page(d.title, `<h1>${esc(d.title)}</h1><p class="xs muted" style="margin-top:4px">Versión ${esc(CONFIG.legal.version)} · ${esc(CONFIG.legal.status)}</p>
    ${d.body().map(([h, t]) => `<h2 class="h3 section">${esc(h)}</h2><p style="margin-top:6px">${esc(t)}</p>`).join('')}<p class="section"><a href="/legal">← Todos los documentos</a></p>`);
});
