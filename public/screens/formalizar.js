// Guía para dar de alta a la persona como empleada de hogar. Solo informa y ayuda a preparar:
// Chachat no hace el alta, no la marca como hecha y no decide la situación de nadie.
// Texto pendiente de revisión jurídica (ver BLOQUEOS-PRODUCCION.md).
import { route, act, api, navigate, S, esc, icon, toast } from '../core.js';
import { fmtTime, daysLabel, durLabel } from '../shared/time.js';

const OFFICIAL = 'https://www.seg-social.es';

route('/relacion/:id/alta', async ({ params }) => {
  if (!S.me) { navigate('/acceso'); return { body: '' }; }
  const { relation: R } = await api(`/relations/${encodeURIComponent(params.id)}`);
  const isClient = R.role === 'client';
  const other = isClient ? R.profile.firstName : R.clientName;
  const spec = R.habitual?.spec;
  const perWeek = spec ? Math.round(((spec.days?.length || 0) * spec.dur) / (spec.interval === 2 ? 2 : 1)) : 0;
  const agreed = spec ? `<div class="card flat section"><p class="xs muted bold">LO QUE HABÉIS ACORDADO EN CHACHAT</p><p class="bold" style="margin-top:4px">${esc(daysLabel(spec.days || []))}${spec.interval === 2 ? ' (cada dos semanas)' : ''} · ${fmtTime(spec.start)}–${fmtTime(spec.start + spec.dur)}</p><p class="small">Unas ${esc(durLabel(perWeek))} a la semana${spec.interval === 2 ? ' de media' : ''}. Pago ${esc(R.habitual.payPlanText.toLowerCase())}.</p></div>` : `<div class="card flat section"><p class="small">Todavía no habéis organizado visitas habituales. Esta guía es para cuando la relación es estable.</p></div>`;
  const msg = `Hola, ${other}. Quiero darte de alta como empleada de hogar en la Seguridad Social. ¿Me pasas tu DNI o NIE y tu número de la Seguridad Social? Si trabajas como autónoma o con una empresa, dímelo y lo vemos. Gracias.`;
  const body = isClient ? `<div class="pad section"><h1>Dar de alta a ${esc(other)}</h1>
    <div class="note warn section">${icon('info')}<div>Chachat no hace el alta ni la marca como hecha. Esta guía te ayuda a prepararla. <b>Texto pendiente de revisión jurídica.</b></div></div>
    ${agreed}
    <div class="section"><h2 class="h3">¿Te toca a ti?</h2><p class="small" style="margin-top:4px">Cuando un hogar contrata directamente a una persona para el trabajo de casa, normalmente el hogar es quien la emplea: tiene que darla de alta y cotizar en el Sistema Especial para Empleados de Hogar antes de que empiece. No es así si ${esc(other)} trabaja como autónoma con su propia alta o a través de una empresa.</p><p class="small" style="margin-top:6px">Chachat no decide cuál es vuestro caso. Habladlo y, si tenéis dudas, consultad a la Seguridad Social o a una asesoría.</p></div>
    <div class="section"><h2 class="h3">Qué vas a necesitar</h2><ul class="alta-list">
      <li>Tu DNI o NIE.</li><li>El DNI o NIE de ${esc(other)} y su número de la Seguridad Social.</li><li>Los días, las horas y el salario que acordéis, mejor por escrito.</li><li>Una cuenta bancaria para pagar las cotizaciones.</li><li>Una forma de identificarte en internet: certificado digital, Cl@ve o DNI electrónico.</li></ul></div>
    <div class="section"><h2 class="h3">Pasos</h2><ol class="alta-steps">
      <li><b>Hablad de las condiciones</b>: horas, salario, vacaciones y qué pasa si una semana no hay visita.</li>
      <li><b>Pide sus datos a ${esc(other)}</b> por el chat. Tienes el mensaje preparado abajo; lo envías tú.</li>
      <li><b>Haz el alta antes del primer día</b> en la web oficial de la Seguridad Social.</li>
      <li><b>Guarda el justificante.</b> Chachat no lo recibe ni lo comprueba.</li></ol></div>
    <div class="card section"><p class="xs muted bold">MENSAJE PARA ${esc(other.toUpperCase())}</p><p class="small" style="margin-top:4px" id="altaMsg">${esc(msg)}</p>
      <div class="stack" style="margin-top:10px"><button type="button" class="btn secondary block" data-act="altaCopy">Copiar el mensaje</button>${R.conversationId ? `<a class="btn ghost block" href="/mensajes/${R.conversationId}">Abrir el chat con ${esc(other)}</a>` : ''}</div></div>
    <div class="section"><a class="btn primary block" href="${OFFICIAL}" target="_blank" rel="noopener" data-native="1">Ir a la web de la Seguridad Social</a><p class="xs muted" style="margin-top:6px">Se abre la web oficial (seg-social.es) en otra pestaña.</p></div>
    <div class="section"><h2 class="h3">¿Y los pagos por Chachat?</h2><p class="small" style="margin-top:4px">Hoy los pagos por Chachat son por visita, como servicio. Si das de alta a ${esc(other)}, su salario es una relación laboral: antes de seguir pagando por aquí, consúltalo con una asesoría. Chachat no aplica comisiones a salarios.</p></div>
  </div>` : `<div class="pad section"><h1>Alta como empleada de hogar</h1>
    <div class="note warn section">${icon('info')}<div>Chachat no hace altas ni las comprueba. <b>Texto pendiente de revisión jurídica.</b></div></div>
    ${agreed}
    <div class="section"><p class="small">Si ${esc(other)} te contrata directamente para el trabajo de casa, normalmente es quien te emplea y quien tiene que darte de alta y cotizar antes de que empieces. Si trabajas como autónoma con tu propia alta, díselo.</p>
    <p class="small" style="margin-top:6px">Para el alta te pedirá tu DNI o NIE y tu número de la Seguridad Social. Compártelos solo con quien vaya a hacerla, nunca en un perfil público.</p></div>
    <div class="section"><a class="btn secondary block" href="${OFFICIAL}" target="_blank" rel="noopener" data-native="1">Información oficial en seg-social.es</a>${R.conversationId ? `<a class="btn ghost block" href="/mensajes/${R.conversationId}">Hablarlo con ${esc(other)}</a>` : ''}</div>
  </div>`;
  return { title: isClient ? 'Alta en la Seguridad Social' : 'Alta', body, backTo: `/relacion/${encodeURIComponent(params.id)}` };
});
act('altaCopy', async () => {
  const t = document.getElementById('altaMsg')?.textContent || '';
  try { await navigator.clipboard.writeText(t); toast('Mensaje copiado. Pégalo en el chat y envíalo tú.'); }
  catch { toast('No se ha podido copiar. Selecciona el texto y cópialo.'); }
});
