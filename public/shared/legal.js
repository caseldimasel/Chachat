// Textos públicos de Chachat: centro de ayuda y borradores legales.
// IMPORTANTE: los documentos legales son BORRADORES pendientes de revisión jurídica (ver LANZAMIENTO.md).
// Los datos de la empresa están marcados como pendientes: no se inventan.
// Las cifras (plazos, porcentajes) se leen de CONFIG para que coincidan con lo que hace el sistema.
import { CONFIG } from './config.js';

const C = () => CONFIG;
const PEND = '[pendiente: datos de la sociedad titular]';

export const HELP = [
  { cat: 'Empezar', items: [
    { slug: 'como-funciona', q: '¿Cómo funciona Chachat?', a: () => [
      'Buscas por barrio o código postal, eliges día, hora y horas, y ves solo a las personas que de verdad pueden ir.',
      'Le escribes gratis para conoceros. Cuando te convenza, pulsas «Contratar» y le envías la solicitud.',
      'Ella la acepta o te propone otro horario. Hasta que acepta no se cobra nada.',
      'Después de cada visita pagas por el tiempo real trabajado y puedes dejar tu opinión.'] },
    { slug: 'registro', q: '¿Cómo me registro?', a: () => [
      'Con tu correo o tu móvil. Te enviamos un código de 6 cifras que caduca a los 10 minutos. No hay contraseñas.',
      'La misma cuenta sirve para contratar y para ofrecer tus servicios: cambias de modo desde «Cuenta».'] },
    { slug: 'sin-acceso', q: 'He perdido el acceso a mi correo o teléfono', a: () => [
      'Escríbenos desde «Contacto» con el correo o teléfono antiguo y uno nuevo donde responderte. Comprobaremos que la cuenta es tuya antes de cambiar nada.'] },
  ] },
  { cat: 'Reservas', items: [
    { slug: 'recurrente', q: '¿Puedo tener a la misma persona varios días a la semana?', a: () => [
      'Sí. En «Cuándo» elige «Cada semana», marca los días, la hora y durante cuánto tiempo (1, 2 o 3 meses o sin fecha final).',
      'Si alguna fecha no le viene bien, te decimos cuál y te proponemos otra. Nunca cambiamos tu petición sin preguntarte.'] },
    { slug: 'antelacion', q: '¿Con cuánta antelación tengo que reservar?', a: () => [
      'Cada profesional indica su antelación mínima (normalmente 12 horas). Si lo necesitas antes, escríbele: ella puede enviarte una propuesta en el chat aunque falte menos tiempo.'] },
    { slug: 'cambiar', q: '¿Cómo cambio la fecha o la hora?', a: () => [
      'Desde la reserva pulsa «Cambiar esta visita» o «Cambiar toda la serie». La otra persona tiene que aceptarlo; mientras tanto sigue valiendo lo acordado.'] },
    { slug: 'cancelar', q: '¿Puedo cancelar?', a: () => [C().cancellation.text, 'En reservas recurrentes puedes cancelar una sola visita o todas las siguientes.'] },
    { slug: 'mas-tiempo', q: '¿Y si la casa necesita más o menos tiempo?', a: () => [
      'Si necesita más tiempo, te lo pide desde la app y tú decides. Si aceptas, se suma al precio; si no, se queda como estaba.',
      'Si termina antes, pagas solo el tiempo trabajado (redondeado a la media hora, con el mínimo de la profesional).'] },
  ] },
  { cat: 'Pagos', items: [
    { slug: 'cuando-pago', q: '¿Cuándo se me cobra?', a: () => [
      `Antes de cada visita se reserva el importe en tu tarjeta (unas ${C().booking.authorizeBeforeHours} h antes). Es una retención, no un cargo.`,
      'El cargo se hace al terminar la visita, por el tiempo real. Si la visita se cancela a tiempo, la retención se anula.',
      'Un mensaje en el chat nunca activa un cobro: solo los botones de aceptar.'] },
    { slug: 'comisiones', q: '¿Cuánto se queda Chachat?', a: () => [
      C().money.commissionPct || C().money.clientFeeCents ? `Comisión de ${C().money.commissionPct} % sobre el importe de la profesional y ${(C().money.clientFeeCents / 100).toFixed(2).replace('.', ',')} € de gestión por visita para el cliente. Lo ves desglosado antes de aceptar.` : 'Ahora mismo no cobramos comisión. Si cambia, lo verás desglosado antes de aceptar y te avisaremos.'] },
    { slug: 'recibos', q: '¿Dónde están mis recibos?', a: () => ['En «Cuenta» → «Pagos y recibos». Cada visita cobrada tiene su recibo descargable.'] },
    { slug: 'cobro-profesional', q: 'Soy profesional: ¿cuándo cobro?', a: () => [
      `El importe de cada visita queda pendiente ${C().booking.closeReviewHours} h por si hay una reclamación. Después pasa a «Disponible» y se transfiere a tu cuenta bancaria verificada.`,
      'No hacemos pagos en efectivo ni a cuentas de otras personas.'] },
  ] },
  { cat: 'Confianza y seguridad', items: [
    { slug: 'quien-entra', q: '¿Quién entra en mi casa?', a: () => [
      'Siempre la persona del perfil. En Chachat solo se anuncian particulares que limpian personalmente: no hay empresas, agencias ni equipos.'] },
    { slug: 'datos-contacto', q: '¿Por qué no puedo enviar mi teléfono en el chat?', a: () => [
      'Hasta que hay una visita aceptada, el chat no deja compartir teléfonos, correos ni enlaces. Protege a las dos partes: los pagos, las opiniones y la ayuda de soporte solo funcionan dentro de Chachat.'] },
    { slug: 'opiniones', q: '¿Las opiniones son reales?', a: () => [
      'Solo puede opinar quien ha tenido una visita completada y pagada con esa persona, una vez por visita. No borramos opiniones negativas; solo las que incumplen las normas, tras revisarlas.'] },
    { slug: 'problema', q: 'Ha habido un problema en una visita', a: () => [
      `Abre una incidencia desde la visita en las ${C().booking.closeReviewHours} h siguientes. Mientras la revisamos, el pago queda retenido. En una emergencia llama al 112.`] },
    { slug: 'empleo-hogar', q: '¿Tengo que dar de alta a la persona en la Seguridad Social?', a: () => [
      'Depende de la relación. Si contratas de forma continuada a una persona para tu hogar, puede existir una relación laboral de empleo del hogar en la que el hogar tiene obligaciones (alta y cotización). Si la profesional es autónoma, ella gestiona su cotización.',
      'Chachat intermedia y no gestiona altas. Te recomendamos consultarlo con la Seguridad Social o una asesoría. (Texto pendiente de validación jurídica.)'] },
  ] },
];

export const LEGAL = {
  'aviso-legal': { title: 'Aviso legal', body: () => [
    ['Titular', `Sitio y aplicación Chachat. Titular: ${PEND} (razón social, NIF, domicilio, inscripción registral y correo de contacto).`],
    ['Objeto', 'Chachat es una plataforma que pone en contacto a hogares con personas particulares que ofrecen limpieza doméstica. Chachat no presta el servicio de limpieza.'],
    ['Propiedad intelectual', 'La marca, el diseño y el código de Chachat pertenecen a su titular. Los contenidos de los perfiles pertenecen a sus autores, que autorizan su publicación en la plataforma.'],
  ] },
  privacidad: { title: 'Política de privacidad', body: () => [
    ['Responsable', `${PEND}. Delegado de protección de datos: pendiente de decidir si es obligatorio.`],
    ['Qué datos tratamos', 'Cuenta (nombre, correo o teléfono), viviendas y direcciones, conversaciones, reservas y pagos (sin guardar el número completo de la tarjeta: lo custodia el proveedor de pagos), opiniones, incidencias y registros de seguridad (sesiones y dispositivos).'],
    ['Para qué', 'Prestar el servicio de intermediación (ejecución del contrato), cumplir obligaciones legales (facturación, comunicación de información fiscal de plataformas) y la seguridad de la plataforma (interés legítimo). Las novedades comerciales solo con tu consentimiento.'],
    ['Quién los ve', 'La profesional solo ve la dirección exacta de una visita aceptada. Soporte accede a conversaciones solo para resolver una incidencia y queda registrado. Proveedores: alojamiento, envío de códigos y pagos (lista pendiente de cerrar con contratos de encargo).'],
    ['Cuánto tiempo', 'Mientras tengas cuenta. Al eliminarla borramos tus datos personales y conservamos sin identificar los registros económicos durante el plazo legal (plazos pendientes de validar).'],
    ['Tus derechos', 'Acceso, rectificación, supresión, oposición, limitación y portabilidad desde «Cuenta» o escribiendo a soporte. Puedes reclamar ante la Agencia Española de Protección de Datos.'],
  ] },
  cookies: { title: 'Política de cookies', body: () => [
    ['Qué usamos', 'Chachat no usa cookies de publicidad ni de analítica de terceros. Guarda en tu dispositivo la sesión, tu búsqueda en curso y tus borradores (almacenamiento local), que son necesarios para que la aplicación funcione.'],
    ['Cambios', 'Si en el futuro añadimos analítica o publicidad, pediremos tu consentimiento antes.'],
  ] },
  terminos: { title: 'Condiciones de uso', body: () => [
    ['Qué es Chachat', 'Una plataforma de intermediación. El servicio de limpieza lo presta la profesional, que es una persona particular que limpia personalmente. No se admiten empresas, agencias ni perfiles compartidos.'],
    ['Cuenta', 'Una cuenta por persona, verificada con un código enviado a tu correo o teléfono. Puedes usarla como cliente y como profesional.'],
    ['Cómo se contrata', 'El cliente envía una solicitud o acepta una propuesta. El acuerdo queda cerrado cuando la otra parte lo acepta expresamente en la app. Los mensajes no crean compromisos económicos.'],
    ['Precios y pagos', `Precio por hora fijado por la profesional, con su duración mínima. ${C().money.commissionPct ? `Comisión de ${C().money.commissionPct} %.` : 'Sin comisión en este momento.'} Retención antes de la visita y cargo al terminar, por el tiempo real.`],
    ['Fuera de la plataforma', 'No está permitido desviar pagos o servicios fuera de Chachat para eludir la plataforma. Puede suponer la suspensión de la cuenta.'],
    ['Responsabilidad', 'Chachat responde de su servicio de intermediación. No ofrece seguros ni garantías sobre el servicio de limpieza más allá de lo que digan estas condiciones y la ley. (Pendiente de revisión jurídica.)'],
  ] },
  'condiciones-clientes': { title: 'Condiciones para clientes', body: () => [
    ['Tu solicitud', `Caduca si no hay respuesta en ${C().booking.requestExpiryHours} h. Mientras no se acepta no se cobra nada.`],
    ['Durante la visita', 'Facilita el acceso y unas condiciones seguras. No se piden códigos de alarma ni fotos de llaves por el chat.'],
    ['Después', `Tienes ${C().booking.closeReviewHours} h para comunicar un problema. Puedes dejar una opinión por visita.`],
  ] },
  'condiciones-profesionales': { title: 'Condiciones para profesionales', body: () => [
    ['Quién puede anunciarse', 'Personas mayores de edad que realizan personalmente la limpieza. Un perfil por persona, con tu foto real. No se permiten empresas, agencias ni equipos.'],
    ['Tus precios y tu horario', 'Los decides tú. Debes mantener tu disponibilidad al día; las reservas solo entran en los huecos que marcas.'],
    ['Cobros', `Recibes el importe de la visita menos la comisión vigente (${C().money.commissionPct} %), tras ${C().booking.payoutHoldHours} h de retención, en una cuenta bancaria a tu nombre verificada por el proveedor de pagos.`],
    ['Obligaciones fiscales y laborales', 'Eres responsable de tus obligaciones fiscales y de Seguridad Social según tu situación. Las plataformas digitales deben comunicar a la Administración tributaria información sobre los ingresos obtenidos a través de ellas (pendiente de validar alcance y umbrales).'],
  ] },
  cancelacion: { title: 'Política de cancelación y modificaciones', body: () => [
    ['Cliente', C().cancellation.text],
    ['Profesional', 'Si cancelas una visita aceptada, el cliente no paga nada y le avisamos al momento. Las cancelaciones repetidas sin causa justificada pueden suponer la suspensión del perfil.'],
    ['Causas justificadas', 'Fallecimiento de un familiar cercano, enfermedad o accidente, causa grave e imprevista o un riesgo para la seguridad. Soporte puede pedir justificantes. En ese caso no se aplica cargo ni penalización.'],
    ['Modificaciones', 'Cualquier cambio de fecha, hora o duración necesita que la otra persona lo acepte. Hasta entonces se mantiene lo acordado. Puedes cambiar una sola visita o toda la serie.'],
    ['Retrasos y ausencias', 'Si la profesional no llega, avísanos desde la visita: no se cobra. Si el cliente no está, la profesional espera 30 minutos y lo comunica desde la app; soporte decide el importe aplicable según esta política (pendiente de fijar el porcentaje).'],
  ] },
  reembolsos: { title: 'Política de pagos y reembolsos', body: () => [
    ['Cuándo se cobra', `Retención unas ${C().booking.authorizeBeforeHours} h antes de cada visita y cargo al terminarla. Si falla, no se cobra nada y te pedimos otro método.`],
    ['Reembolsos', 'Totales o parciales, tras revisar una incidencia o por una cancelación con derecho a devolución. Vuelven a la misma tarjeta; el plazo depende de tu banco.'],
    ['Cobros duplicados', 'Cada cobro tiene una clave única: aunque se repita la petición (por ejemplo, si se corta la conexión), solo se cobra una vez.'],
  ] },
  resenas: { title: 'Política de opiniones', body: () => [
    ['Quién opina', 'Solo clientes con una visita completada y pagada, una opinión por visita.'],
    ['Respuesta', 'La profesional puede responder una vez, públicamente.'],
    ['Denuncias', 'Cualquiera puede denunciar una opinión. Soporte la revisa y solo la oculta si incumple las normas (insultos, datos personales, contenido falso demostrable).'],
  ] },
  convivencia: { title: 'Normas de convivencia', body: () => [
    ['Respeto', 'Trato respetuoso, sin discriminación ni acoso. Nada de contenido sexual u ofensivo.'],
    ['Seguridad', 'Cualquiera puede bloquear y denunciar una conversación. En una emergencia, llama al 112.'],
    ['Suspensión', 'Desviar pagos fuera de la plataforma, no presentarse, cancelar repetidamente, compartir datos de otras personas o amenazar puede suponer la suspensión de la cuenta, tras revisión.'],
  ] },
  verificacion: { title: 'Verificación de perfiles', body: () => [
    ['Qué comprobamos', 'El contacto (correo o teléfono) con un código. La identidad y la cuenta de cobro las comprueba el proveedor de pagos cuando se active (pendiente de integrar).'],
    ['Qué mostramos', 'Solo lo que se ha comprobado de verdad. Nunca mostramos verificaciones que no existen.'],
  ] },
  reclamaciones: { title: 'Reclamaciones y eliminación de datos', body: () => [
    ['Reclamar', 'Desde la visita o desde «Ayuda». Recibirás una referencia y el seguimiento en «Avisos». Hojas de reclamaciones y resolución alternativa de litigios: pendiente de definir.'],
    ['Eliminar tus datos', 'Desde «Cuenta» → «Eliminar mi cuenta». Se borra al momento lo que no estamos obligados a conservar.'],
  ] },
};
