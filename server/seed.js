// Perfiles de ejemplo (personas inventadas): sirven para ver la aplicación con contenido.
// Datos ficticios. Las fechas se generan relativas al próximo lunes.
import { addDays, localParts, nextMonday, localToMs } from '../public/shared/time.js';
import { CONFIG } from '../public/shared/config.js';
import { SCHEMA_VERSION } from './migrations.js';
import { seedTariffs } from './finance/tariffs.js';

const W = (days, wins) => Object.fromEntries(days.map((d) => [d, wins]));
const H = (h, m = 0) => h * 60 + m;
const svc = (taskId, rateCents, extra = {}) => ({ taskId, rateCents, minDurationMin: extra.min || 0, supplementCents: extra.supp || 0, materials: extra.materials || 'cliente', limits: extra.limits || '' });

const REVIEW_TEXTS = [
  ['Muy puntual y cuidadosa. Dejó la casa impecable y la ropa doblada y guardada.', 'habitual'],
  ['Nos explicó al llegar cómo iba a organizar las dos horas. Todo claro y sin sorpresas.', 'habitual'],
  ['Con el perro fue un amor: preguntó antes de pasar la aspiradora.', 'habitual'],
  ['Repetimos cada semana desde hace meses. Se nota que conoce la casa.', 'habitual'],
  ['La plancha quedó perfecta y dobló todo por tipo de prenda.', 'plancha'],
  ['Comunicación muy buena por el chat; avisó de un pequeño retraso con tiempo.', 'habitual'],
  ['Limpieza a fondo de la cocina tras una obra pequeña. Muy recomendable.', 'fondo'],
  ['Trabaja rápido pero sin dejarse nada. El baño brillaba.', 'habitual'],
  ['Nos ayudó a ordenar el cuarto de los niños con mucha paciencia.', 'orden'],
  ['Trajo sus productos y preguntó por alergias antes de usarlos.', 'habitual'],
  ['Todo bien. La próxima vez reservaré media hora más para la plancha.', 'habitual'],
  ['Amable, discreta y muy organizada.', 'habitual'],
  ['Cristales interiores impecables, sin marcas.', 'cristales'],
  ['Dejó una nota con lo que no le dio tiempo a hacer. Muy de agradecer.', 'habitual'],
];
const RESPONSES = ['¡Gracias! Me alegra que todo quedara a tu gusto.', 'Gracias por contarlo. La próxima vez empiezo por los dormitorios.', 'Un placer trabajar en tu casa.'];

const DEMO_PHOTOS = { ana: 'demo:ana', diego: 'demo:diego', carmen: 'demo:carmen', lorena: 'demo:lorena', yolanda: 'demo:yolanda', mercedes: 'demo:mercedes' };

// Base vacía (producción): sin cuentas ni perfiles de ejemplo.
export function emptyDb(nowMs = Date.now()) {
  return {
    meta: { version: 1, schema: SCHEMA_VERSION, createdAt: nowMs },
    demo: { offsetMs: 0, refMonday: null, seededAt: null },
    users: [], sessions: {}, authCodes: {}, profiles: [], homes: [], favorites: [], conversations: [], messages: [],
    requests: [], visits: [], changes: [], payMethods: [], payments: [], payouts: [], receipts: [],
    reviews: [], incidents: [], notifications: [], continuity: [], blocks: [], reports: [], audit: [],
    processedEvents: [], idempotency: {}, blockedUsers: [], tickets: [],
    ledger: [], ledgerKeys: {}, tariffs: [], withdrawals: [], payoutAccounts: [], relationships: {}, proHomes: [], proNotes: [], promotions: [], simEvents: [], providerLedger: [], metrics: { searchesByDay: {} },
    links: [], invites: [], resets: [], secrets: {}, guard: {},
  };
}

export function buildSeed(nowMs) {
  const today = localParts(nowMs).date;
  const refMonday = nextMonday(today);
  const secondThursday = addDays(refMonday, 10);
  const db = emptyDb(nowMs);
  db.demo = { offsetMs: 0, refMonday, seededAt: nowMs };

  const user = (id, name, contact, roles, extra = {}) => db.users.push({ id, name, contact, roles, activeMode: roles.includes('pro') ? 'pro' : roles.includes('support') ? 'support' : 'client', createdAt: nowMs, demoLabel: extra.demoLabel || '', marketing: false, ...extra });

  user('u_marina', 'Marina López', 'marina@ejemplo.test', ['client'], { demoLabel: 'Cliente principal' });
  user('u_jorge', 'Jorge Ruiz', 'jorge@ejemplo.test', ['client'], { demoLabel: 'Segundo cliente (pruebas de conflicto)' });
  user('u_nora', 'Nora Vidal', 'nora@ejemplo.test', ['client'], { demoLabel: 'Sin perfil profesional (Prueba F)' });
  user('u_soporte', 'Equipo de soporte', 'soporte@ejemplo.test', ['support'], { demoLabel: 'Administración (todos los permisos)', staffRole: 'admin' });
  user('u_operador', 'Operador de soporte', 'operador@ejemplo.test', ['support'], { demoLabel: 'Soporte: incidencias y moderación', staffRole: 'support' });
  user('u_finanzas', 'Responsable financiero', 'finanzas@ejemplo.test', ['support'], { demoLabel: 'Finanzas: pagos y devoluciones', staffRole: 'finance' });

  db.homes.push({ id: 'home_marina', userId: 'u_marina', alias: 'Casa', address: 'Calle Ficticia 12, 3.º B', zoneId: 'chamberi', cp: '28010', lift: true, pets: 'Un gato tranquilo', products: 'cliente', notes: '', access: 'Portero automático: pulsar 3B', createdAt: nowMs });
  db.homes.push({ id: 'home_jorge', userId: 'u_jorge', alias: 'Piso', address: 'Plaza Inventada 4, 1.º A', zoneId: 'chamberi', cp: '28010', lift: false, pets: '', products: 'cliente', notes: '', access: '', createdAt: nowMs });
  db.payMethods.push({ id: 'pm_marina', userId: 'u_marina', label: 'Tarjeta de prueba', last4: '4242', test: true, createdAt: nowMs });

  const P = [
    { id: 'elena', userId: 'u_elena', name: 'Elena Ramos', firstName: 'Elena', lastInitial: 'R', areas: ['chamberi'], rate: 1600, min: 60,
      weekly: W([1, 2, 3, 4, 5], [[H(9), H(14)]]), petsOk: true, products: 'cliente', series: true, stable: false, oneHour: true,
      years: 6, langs: ['Español', 'Portugués'], age: null, joined: '2024-03-04', hue: 330,
      quote: 'Me gusta conocer cómo se organiza cada casa para adaptarme a lo que necesita.',
      howIWork: 'Al llegar repasamos qué te urge. Si hay un perro, dime si se asusta con la aspiradora y organizo el orden. Dejo una nota con lo hecho y lo pendiente.',
      bio: 'Trabajo por Chamberí desde hace seis años en casas con niños y mascotas. Soy ordenada y me gusta acordar prioridades antes de empezar.',
      services: [svc('habitual', 1600), svc('plancha', 1600), svc('orden', 1600), svc('cristales', 1600)],
      history: { visits: 92, households: 24, repeaters: 10, stars: [...Array(34).fill(5), ...Array(4).fill(4)] },
      verif: { contact: 'valida', identity: 'valida', payout: 'valida' }, refs: ['Familia de Chamberí con la que trabajó cuatro años (referencia aportada por Elena, no verificada por la plataforma)'] },
    { id: 'lucia', userId: 'u_lucia', name: 'Lucía Molina', firstName: 'Lucía', lastInitial: 'M', areas: ['chamberi', 'malasana'], rate: 1500, min: 120,
      weekly: W([1, 2, 3, 4, 5], [[H(9), H(14)]]), exceptions: [{ date: secondThursday, windows: [[H(11), H(14)]], note: 'Cita médica a primera hora' }], petsOk: true, products: 'cliente', series: true, stable: true, oneHour: false,
      years: 9, langs: ['Español'], joined: '2024-06-10', hue: 300,
      quote: 'Prefiero visitas de dos horas: da tiempo a dejar la casa como a ti te gusta.',
      howIWork: 'Vengo cada semana el mismo día para que no tengas que pensar en la casa. Si un día necesitas algo distinto, me lo dices por el chat.',
      bio: 'Llevo nueve años limpiando casas en el centro de Madrid. Me gustan las rutinas semanales.',
      services: [svc('habitual', 1500), svc('fondo', 1700, { min: 180 }), svc('colada', 1500)],
      history: { visits: 41, households: 14, repeaters: 6, stars: [...Array(13).fill(5), 4, 4] },
      verif: { contact: 'valida', identity: 'valida', payout: 'valida' } },
    { id: 'ana', userId: 'u_ana', name: 'Ana Prieto', firstName: 'Ana', lastInitial: 'P', areas: ['chamberi'], rate: 1800, min: 60,
      weekly: W([5], [[H(16), H(20)]]), petsOk: false, products: 'profesional', series: true, stable: false, oneHour: true,
      years: 4, langs: ['Español', 'Inglés'], joined: '2024-09-15', hue: 350,
      quote: 'Traigo mis productos, así solo tienes que abrirme la puerta.',
      howIWork: 'Llego con mis productos. Además de la limpieza, puedo encargarme de la colada, la plancha y el cambio de sábanas, así vuelves a una casa lista.',
      bio: 'Trabajo por las tardes después de mi otro empleo. Visitas cortas y bien aprovechadas.',
      services: [svc('habitual', 1800, { materials: 'profesional' }), svc('cristales', 1800, { materials: 'profesional' }), svc('colada', 1800), svc('plancha', 1800), svc('camas', 1800)],
      history: { visits: 30, households: 15, repeaters: 5, stars: [...Array(10).fill(5), 4, 3] },
      verif: { contact: 'valida', identity: 'valida', payout: 'valida' } },
    { id: 'diego', userId: 'u_diego', name: 'Diego Sanz', firstName: 'Diego', lastInitial: 'S', areas: ['chamberi'], rate: 1400, min: 120,
      weekly: W([1, 2, 3, 4, 5], [[H(15), H(20)]]), petsOk: true, products: 'cliente', series: true, stable: false, oneHour: false,
      years: 2, langs: ['Español', 'Rumano'], joined: null, hue: 320,
      quote: 'Soy nuevo en la plataforma, pero no en esto: dos años en una empresa de limpieza.',
      howIWork: 'Trabajo por zonas: primero recojo, luego polvo y por último suelos. Te pregunto por los productos que prefieres.',
      bio: 'Tardes de lunes a viernes. Visitas de dos horas o más.',
      services: [svc('habitual', 1400), svc('orden', 1400)],
      history: { visits: 0, households: 0, repeaters: 0, stars: [] },
      verif: { contact: 'valida', identity: 'pendiente', payout: 'valida' } },
    { id: 'sara', userId: 'u_sara', name: 'Sara Vela', firstName: 'Sara', lastInitial: 'V', areas: ['retiro', 'salamanca'], rate: 1700, min: 120,
      weekly: W([1, 2, 3, 4, 5], [[H(8), H(14)]]), petsOk: true, products: 'cliente', series: true, stable: true, oneHour: false,
      years: 11, langs: ['Español', 'Tagalo', 'Inglés'], joined: '2024-02-01', hue: 340,
      quote: 'Busco familias con las que trabajar muchos años.',
      howIWork: 'La primera semana anoto cómo te gusta cada cosa. A partir de ahí no tienes que repetírmelo.',
      bio: 'Plancha, limpieza habitual y organización de armarios. Abierta a relaciones estables.',
      services: [svc('habitual', 1700), svc('plancha', 1700), svc('colada', 1700), svc('orden', 1700)],
      history: { visits: 26, households: 9, repeaters: 5, stars: [...Array(8).fill(5), 4] },
      verif: { contact: 'valida', identity: 'valida', payout: 'valida' } },
    { id: 'ines', userId: 'u_ines', name: 'Inés Gil', firstName: 'Inés', lastInitial: 'G', areas: ['chamberi'], rate: 2000, min: 180,
      weekly: W([6], [[H(9), H(14)]]), petsOk: false, products: 'profesional', series: false, stable: false, oneHour: false,
      years: 7, langs: ['Español'], joined: '2024-11-20', hue: 310,
      quote: 'Limpiezas a fondo los sábados: entradas a piso nuevo, después de obras o antes de una visita.',
      howIWork: 'Antes de venir te pido fotos de nada: solo que me cuentes qué estancias son y si hay obra reciente.',
      bio: 'Especialista en limpiezas a fondo de tres horas o más.',
      services: [svc('fondo', 2000, { min: 180, materials: 'profesional' }), svc('especiales', 2000, { min: 180, materials: 'profesional' })],
      history: { visits: 18, households: 10, repeaters: 3, stars: [...Array(6).fill(5), 4] },
      verif: { contact: 'valida', identity: 'valida', payout: 'valida' } },
    { id: 'carmen', userId: 'u_carmen', name: 'Carmen Lozano', firstName: 'Carmen', lastInitial: 'L', areas: ['salamanca'], rate: 1600, min: 120,
      weekly: W([1, 3, 5], [[H(9), H(13)]]), petsOk: true, products: 'cliente', series: true, stable: true, oneHour: false,
      years: 15, langs: ['Español'], joined: '2024-01-15', hue: 335,
      quote: 'Llevo quince años cuidando casas como si fueran la mía.', howIWork: 'Me gusta una lista corta de prioridades en la nevera.', bio: 'Lunes, miércoles y viernes por la mañana en Salamanca.',
      services: [svc('habitual', 1600), svc('plancha', 1600)], history: { visits: 50, households: 18, repeaters: 8, stars: [...Array(17).fill(5), 4, 4, 4] }, verif: { contact: 'valida', identity: 'valida', payout: 'valida' } },
    { id: 'marta', userId: 'u_marta', name: 'Marta Benítez', firstName: 'Marta', lastInitial: 'B', areas: ['arguelles'], rate: 1500, min: 120,
      weekly: W([2, 4], [[H(15), H(19)]]), petsOk: false, products: 'cliente', series: true, stable: false, oneHour: false,
      years: 3, langs: ['Español', 'Francés'], joined: '2025-05-02', hue: 325,
      quote: 'Martes y jueves por la tarde en Argüelles.', howIWork: 'Primero ventilo y recojo, luego limpio de arriba abajo.', bio: 'Estudio por las mañanas y trabajo por las tardes.',
      services: [svc('habitual', 1500), svc('colada', 1500)], history: { visits: 12, households: 6, repeaters: 2, stars: [5, 5, 5, 4, 5] }, verif: { contact: 'valida', identity: 'valida', payout: 'valida' } },
    { id: 'julia', userId: 'u_julia', name: 'Julia Ferrer', firstName: 'Julia', lastInitial: 'F', areas: ['malasana', 'centro-mad'], rate: 1700, min: 60,
      weekly: W([1, 2, 3, 4], [[H(10), H(14)]]), petsOk: true, products: 'cliente', series: true, stable: false, oneHour: true,
      years: 5, langs: ['Español', 'Inglés', 'Francés'], joined: '2024-10-01', hue: 345,
      quote: 'Visitas de una hora para que la casa no se te vaya de las manos.', howIWork: 'En una hora dejo la casa al día. Si necesitas algo concreto, me lo cuentas antes por el chat.', bio: 'Mañanas de lunes a jueves.',
      services: [svc('habitual', 1700), svc('orden', 1700)], history: { visits: 22, households: 10, repeaters: 4, stars: [5, 5, 5, 5, 4, 5, 5, 4] }, verif: { contact: 'valida', identity: 'valida', payout: 'valida' } },
    { id: 'pilar', userId: 'u_pilar', name: 'Pilar Navas', firstName: 'Pilar', lastInitial: 'N', areas: ['chamartin', 'tetuan'], rate: 1600, min: 120,
      weekly: W([1, 2, 3, 4, 5], [[H(8), H(12)]]), petsOk: true, products: 'cliente', series: true, stable: true, oneHour: false,
      years: 12, langs: ['Español', 'Portugués'], joined: '2024-04-20', hue: 315,
      quote: 'Primera hora de la mañana, antes de que la casa se despierte del todo.', howIWork: 'Trabajo a primera hora y me adapto a lo que necesite cada casa.', bio: 'Mañanas en Chamartín y Tetuán.',
      services: [svc('habitual', 1600), svc('plancha', 1600), svc('colada', 1600)], history: { visits: 35, households: 12, repeaters: 6, stars: [...Array(12).fill(5), 4, 4] }, verif: { contact: 'valida', identity: 'valida', payout: 'valida' } },
    { id: 'tomas', userId: 'u_tomas', name: 'Tomás Herrera', firstName: 'Tomás', lastInitial: 'H', areas: ['lavapies', 'centro-mad'], rate: 1500, min: 120,
      weekly: W([3, 4, 5, 6], [[H(9), H(14)]]), petsOk: true, products: 'cliente', series: true, stable: false, oneHour: false,
      years: 4, langs: ['Español', 'Árabe'], joined: '2025-02-11', hue: 305,
      quote: 'Orden y limpieza en pisos pequeños del centro.', howIWork: 'Me adapto a pisos pequeños: sé aprovechar cada rincón.', bio: 'De miércoles a sábado por la mañana.',
      services: [svc('habitual', 1500), svc('orden', 1500)], history: { visits: 9, households: 5, repeaters: 2, stars: [5, 5, 4, 5] }, verif: { contact: 'valida', identity: 'valida', payout: 'valida' } },
    { id: 'rosa', userId: 'u_rosa', name: 'Rosa Díaz', firstName: 'Rosa', lastInitial: 'D', areas: ['arganzuela'], rate: 1450, min: 120,
      weekly: W([1, 2, 3, 4, 5], [[H(16), H(20)]]), petsOk: true, products: 'cliente', series: true, stable: false, oneHour: false,
      years: 8, langs: ['Español'], joined: '2024-07-07', hue: 328,
      quote: 'Tardes en Arganzuela, con calma y buen ritmo.', howIWork: 'Me adapto a vuestro ritmo: si un día hay más ropa o más desorden, lo organizamos entre las dos.', bio: 'Tardes entre semana.',
      services: [svc('habitual', 1450), svc('plancha', 1450)], history: { visits: 15, households: 8, repeaters: 3, stars: [5, 5, 4, 5, 5, 4] }, verif: { contact: 'valida', identity: 'valida', payout: 'valida' } },
  ];

  // ── Perfiles de ejemplo en Pozuelo, Aravaca, Majadahonda y otros barrios de Madrid.
  // Variedad a propósito: con muchas y pocas opiniones, nuevas, en pausa, con verificación pendiente,
  // de mañana, tarde o fin de semana, con productos propios o del hogar, visitas de 1 hora o mínimos largos.
  const st = (n5, n4 = 0, n3 = 0) => [...Array(n5).fill(5), ...Array(n4).fill(4), ...Array(n3).fill(3)];
  const ok = { contact: 'valida', identity: 'valida', payout: 'valida' };
  P.push(
    { id: 'lorena', userId: 'u_lorena', name: 'Lorena Castillo', firstName: 'Lorena', lastInitial: 'C', areas: ['pozuelo', 'pozuelo-estacion'], rate: 1700, min: 120,
      weekly: W([1, 2, 3, 4, 5], [[H(9), H(14)]]), petsOk: true, products: 'cliente', series: true, stable: true, oneHour: false,
      years: 10, langs: ['Español'], joined: '2024-02-12',
      quote: 'Diez años en casas de Pozuelo: sé lo que cuesta una casa grande con jardín.',
      howIWork: 'La primera visita la dedico a conocer la casa y tus prioridades. Después trabajo siempre en el mismo orden para que no se quede nada atrás.',
      bio: 'Mañanas de lunes a viernes en Pozuelo pueblo y Estación. Me gustan las familias con las que repetir cada semana.',
      services: [svc('habitual', 1700), svc('plancha', 1700), svc('cristales', 1800), svc('colada', 1700)],
      history: { visits: 74, households: 20, repeaters: 9, stars: st(27, 3) }, verif: ok },
    { id: 'patricia', userId: 'u_patricia', name: 'Patricia Moreno', firstName: 'Patricia', lastInitial: 'M', areas: ['somosaguas', 'pozuelo'], rate: 1900, min: 180,
      weekly: W([1, 3, 5], [[H(9), H(15)]]), petsOk: true, products: 'profesional', series: true, stable: true, oneHour: false,
      years: 14, langs: ['Español', 'Inglés'], joined: '2024-01-08',
      quote: 'Casas grandes, visitas largas y productos incluidos.',
      howIWork: 'Traigo productos profesionales y microfibras por colores. En visitas de tres horas hago una estancia a fondo cada semana, rotando.',
      bio: 'Especializada en chalets y casas grandes de Somosaguas. Lunes, miércoles y viernes.',
      services: [svc('habitual', 1900, { materials: 'profesional' }), svc('fondo', 2100, { min: 180, materials: 'profesional' }), svc('cristales', 1900, { materials: 'profesional' })],
      history: { visits: 96, households: 16, repeaters: 11, stars: st(31, 2) }, verif: ok, refs: ['Dos familias de Somosaguas (referencias aportadas por Patricia, no verificadas por la plataforma)'] },
    { id: 'daniela', userId: 'u_daniela', name: 'Daniela Rojas', firstName: 'Daniela', lastInitial: 'R', areas: ['aravaca', 'pozuelo-estacion'], rate: 1500, min: 60,
      weekly: W([1, 2, 3, 4], [[H(16), H(20)]]), petsOk: true, products: 'cliente', series: true, stable: false, oneHour: true,
      years: 3, langs: ['Español'], joined: null,
      quote: 'Acabo de llegar a Chachat: visitas de una hora por la tarde.',
      howIWork: 'Visitas cortas y bien aprovechadas. Cuéntame por el chat qué necesitas y lo organizamos.',
      bio: 'Tardes de lunes a jueves en Aravaca y Pozuelo Estación.',
      services: [svc('habitual', 1500), svc('orden', 1500)],
      history: { visits: 0, households: 0, repeaters: 0, stars: [] }, verif: ok },
    { id: 'gabriela', userId: 'u_gabriela', name: 'Gabriela Torres', firstName: 'Gabriela', lastInitial: 'T', areas: ['pozuelo'], rate: 1600, min: 120,
      weekly: { ...W([2, 4], [[H(16), H(20)]]), ...W([6], [[H(9), H(14)]]) }, petsOk: true, products: 'cliente', series: true, stable: false, oneHour: false,
      years: 6, langs: ['Español'], joined: '2024-08-19',
      quote: 'Plancha y ropa los sábados por la mañana.',
      howIWork: 'Plancho por tipo de prenda y lo dejo doblado o colgado según me digas. Si hay camisas, cuéntame cuántas para calcular el tiempo.',
      bio: 'Martes y jueves por la tarde, y sábados por la mañana.',
      services: [svc('plancha', 1600), svc('colada', 1600), svc('habitual', 1600)],
      history: { visits: 33, households: 11, repeaters: 5, stars: st(11, 3) }, verif: ok },
    { id: 'yolanda', userId: 'u_yolanda', name: 'Yolanda Prieto', firstName: 'Yolanda', lastInitial: 'P', areas: ['majadahonda', 'pozuelo'], rate: 1650, min: 120,
      weekly: W([1, 2, 3, 4, 5], [[H(8), H(13)]]), petsOk: false, products: 'cliente', series: true, stable: true, oneHour: false,
      years: 20, langs: ['Español'], joined: '2024-03-27',
      quote: 'Veinte años de oficio, mañanas tempranas.',
      howIWork: 'Empiezo a las ocho. Recojo, limpio polvo de arriba abajo y termino con suelos.',
      bio: 'Majadahonda y Pozuelo. Prefiero casas sin mascotas por alergia.',
      services: [svc('habitual', 1650), svc('plancha', 1650)],
      history: { visits: 58, households: 19, repeaters: 7, stars: st(14, 6, 2) }, verif: ok },
    { id: 'nadia', userId: 'u_nadia', name: 'Nadia El Amrani', firstName: 'Nadia', lastInitial: 'E', areas: ['aravaca'], rate: 1500, min: 120,
      weekly: W([1, 2, 3, 4, 5], [[H(10), H(16)]]), petsOk: false, products: 'cliente', series: true, stable: false, oneHour: false,
      years: 3, langs: ['Español', 'Árabe', 'Francés'], joined: '2025-03-03',
      quote: 'Hablo español, árabe y francés.',
      howIWork: 'La primera vez hablamos de cómo te gusta la casa. A partir de ahí trabajo con calma y sin que tengas que repetírmelo.',
      bio: 'Mañanas y primeras horas de la tarde en Aravaca.',
      services: [svc('habitual', 1500), svc('colada', 1500)],
      history: { visits: 8, households: 4, repeaters: 2, stars: st(3, 1) }, verif: ok },
    { id: 'irina', userId: 'u_irina', name: 'Irina Popescu', firstName: 'Irina', lastInitial: 'P', areas: ['pozuelo-estacion', 'aravaca'], rate: 1800, min: 180,
      weekly: W([2, 4, 6], [[H(9), H(15)]]), petsOk: true, products: 'profesional', series: false, stable: false, oneHour: false,
      years: 8, langs: ['Español', 'Rumano', 'Inglés'], joined: '2024-05-14',
      quote: 'Limpiezas a fondo y cristales: mudanzas, obras y cambios de temporada.',
      howIWork: 'Pido que me cuentes cuántas ventanas hay y si son de acceso fácil. Traigo escalera pequeña y productos.',
      bio: 'Martes, jueves y sábados. Visitas de tres horas o más.',
      services: [svc('fondo', 1900, { min: 180, materials: 'profesional' }), svc('cristales', 1800, { materials: 'profesional' }), svc('especiales', 1900, { min: 180, materials: 'profesional' })],
      history: { visits: 21, households: 17, repeaters: 2, stars: st(9, 2) }, verif: ok },
    { id: 'silvia', userId: 'u_silvia', name: 'Silvia Ortega', firstName: 'Silvia', lastInitial: 'O', areas: ['pozuelo'], rate: 1400, min: 120,
      weekly: W([1, 2, 3, 4, 5], [[H(15), H(19)]]), petsOk: true, products: 'cliente', series: true, stable: false, oneHour: false,
      years: 2, langs: ['Español', 'Portugués'], joined: null,
      quote: 'Tardes en Pozuelo. Me estoy dando de alta, ten paciencia con mi perfil.',
      howIWork: 'Trabajo por estancias y te mando un mensaje al terminar con lo que he hecho.',
      bio: 'Recién llegada a la plataforma. Identidad en revisión.',
      services: [svc('habitual', 1400)],
      history: { visits: 0, households: 0, repeaters: 0, stars: [] }, verif: { contact: 'valida', identity: 'pendiente', payout: 'pendiente' } },
    { id: 'mercedes', userId: 'u_mercedes', name: 'Mercedes Alonso', firstName: 'Mercedes', lastInitial: 'A', areas: ['pozuelo', 'somosaguas', 'majadahonda'], rate: 1750, min: 120,
      weekly: W([1, 2, 3, 4, 5], [[H(8), H(13)], [H(15), H(20)]]), petsOk: true, products: 'cliente', series: true, stable: true, oneHour: false,
      years: 25, langs: ['Español'], joined: '2023-11-02',
      quote: 'Mañana y tarde, toda la semana. Si me necesitas, me organizo.',
      howIWork: 'Llevo una libreta por casa con lo que le gusta a cada familia. Hago colada y plancha mientras limpio para aprovechar el tiempo.',
      bio: 'Veinticinco años en la zona oeste. Muchas familias repiten conmigo desde hace años.',
      services: [svc('habitual', 1750), svc('plancha', 1750), svc('colada', 1750), svc('orden', 1750), svc('camas', 1750)],
      history: { visits: 140, households: 22, repeaters: 14, stars: st(38, 4) }, verif: ok },
    { id: 'valentina', userId: 'u_valentina', name: 'Valentina Ruiz', firstName: 'Valentina', lastInitial: 'R', areas: ['carabanchel'], rate: 1450, min: 120,
      weekly: W([1, 2, 3, 4, 5], [[H(9), H(13)]]), petsOk: true, products: 'cliente', series: true, stable: false, oneHour: false,
      years: 5, langs: ['Español'], joined: '2024-09-01', paused: true,
      quote: 'Ahora mismo tengo la agenda completa.',
      howIWork: 'Primero ventilo, recojo y luego limpio de arriba abajo.',
      bio: 'Carabanchel, mañanas. Perfil en pausa hasta que tenga huecos.',
      services: [svc('habitual', 1450)],
      history: { visits: 27, households: 9, repeaters: 4, stars: st(8, 2) }, verif: ok },
    { id: 'camila', userId: 'u_camila', name: 'Camila Herrera', firstName: 'Camila', lastInitial: 'H', areas: ['carabanchel', 'arganzuela'], rate: 1350, min: 120,
      weekly: { ...W([6], [[H(9), H(15)]]), ...W([7], [[H(10), H(14)]]) }, petsOk: true, products: 'cliente', series: true, stable: false, oneHour: false,
      years: 1, langs: ['Español', 'Inglés'], joined: null,
      quote: 'Solo fines de semana: sábados y domingos por la mañana.',
      howIWork: 'Entre semana estudio. Los fines de semana me organizo por bloques de dos o tres horas.',
      bio: 'Nueva en Chachat. Fines de semana en Carabanchel y Arganzuela.',
      services: [svc('habitual', 1350), svc('orden', 1350)],
      history: { visits: 0, households: 0, repeaters: 0, stars: [] }, verif: ok },
  );

  P.forEach((p, i) => { p.hue ??= 300 + ((i * 17) % 60); });
  for (const p of P) {
    user(p.userId, p.name, `${p.id}@ejemplo.test`, ['client', 'pro'], { demoLabel: `Profesional · ${p.areas.join(', ')}` });
    const u = db.users.find((x) => x.id === p.userId);
    u.proProfileId = p.id;
    const joinedAt = p.joined ? localToMs(p.joined, 600) : nowMs - 5 * 86400000;
    db.profiles.push({
      id: p.id, userId: p.userId, firstName: p.firstName, lastInitial: p.lastInitial, hue: p.hue ?? 330,
      areas: p.areas, radiusKm: 2, rateCents: p.rate, minDurationMin: p.min, weekly: p.weekly, exceptions: p.exceptions || [],
      minNoticeHours: 12, bufferMin: 30, petsOk: p.petsOk, products: p.products, acceptsSeries: p.series, acceptsStable: p.stable, acceptsOneHour: p.oneHour,
      experienceYears: p.years, languages: p.langs, age: p.age ?? null, quote: p.quote, howIWork: p.howIWork, bio: p.bio,
      services: p.services, gallery: [],
      // Solo cuentas ficticias de demostración: retrato incluido en public/fotos/ (o iniciales si falta)
      photo: DEMO_PHOTOS[p.id] || null,
      status: p.paused ? 'paused' : 'published', joinedAt, example: true, verifications: { ...p.verif, simulated: true }, references: p.refs || [],
      draftStep: 'done', updatedAt: nowMs,
    });
    genHistory(db, p, nowMs, refMonday);
    if (p.verif?.payout === 'valida') db.payoutAccounts.push({ id: `pa_${p.id}`, userId: p.userId, providerRef: `acct_sim_${p.id}`, holderName: p.name, country: 'ES', ibanLast4: '1332', status: 'verificada', simulated: true, requirements: [], updatedAt: nowMs, history: [{ at: nowMs, status: 'verificada', note: 'Cuenta simulada de ejemplo' }] });
  }
  // Mercedes ya trabaja en dos casas fuera de Chachat (datos de ejemplo): se ven como «Ocupado» en su
  // calendario público, sin decir dónde ni con quién.
  for (const [id, name, zoneId, days, start, dur] of [['ph_merc_1', 'Casa de Pilar', 'pozuelo', [1], H(8) + 30, 240], ['ph_merc_2', 'Casa de Luis', 'majadahonda', [4], H(15), 180]]) {
    db.proHomes.push({ id, profileId: 'mercedes', proUserId: 'u_mercedes', kind: 'casa', name, zoneId, contactName: '', address: '', priceCents: null, priceKind: 'visita', tasks: [], shared: {}, schedule: { freq: 'weekly', startDate: addDays(refMonday, -28), days, start, dur }, skips: [], payments: {}, status: 'activa', createdAt: nowMs, invite: null, example: true });
  }
  // Escenario de pruebas de comisiones (solo datos de ejemplo; nunca en producción).
  seedTariffs(db, nowMs);
  return db;
}

function genHistory(db, p, nowMs, refMonday) {
  const { visits, households, repeaters, stars } = p.history;
  if (!visits) return;
  const end = addDays(refMonday, -10);
  const singles = households - repeaters;
  const remaining = visits - singles;
  const need = Math.max(1, stars.length - singles);
  const blockSize = Math.max(1, Math.min(4, Math.floor(remaining / need)));
  const units = [];
  for (let i = 0; i < singles; i++) units.push({ hh: `hh_${p.id}_${i + 1}`, n: 1, kind: 'single' });
  let left = remaining, r = 0;
  while (left > 0) {
    const n = Math.min(blockSize, left);
    units.push({ hh: `hh_${p.id}_${singles + (r % repeaters) + 1}`, n, kind: 'series' });
    left -= n; r++;
  }
  // Repartir en el tiempo: más antiguo primero
  const order = units.map((u, i) => ({ u, k: (i * 7919) % units.length })).sort((a, b) => a.k - b.k).map((x) => x.u);
  const total = visits;
  let idx = 0;
  const rate = p.rate;
  const unitsOut = [];
  for (const u of order) {
    const reqId = `hist_${p.id}_${unitsOut.length + 1}`;
    const vids = [];
    for (let j = 0; j < u.n; j++) {
      const daysBack = Math.round(((total - idx) / total) * 520) + 1;
      const date = addDays(end, -daysBack);
      const dur = p.min > 120 ? p.min : 120;
      const id = `hv_${p.id}_${idx + 1}`;
      db.visits.push({ id, requestId: reqId, clientId: u.hh, profileId: p.id, proUserId: p.userId, date, start: 600, dur, status: 'completada', historical: true,
        breakdown: { rateCents: rate, durMin: dur, base: Math.round((rate * dur) / 60), supplement: 0, fee: 0, discount: 0, total: Math.round((rate * dur) / 60), commission: 0, proReceives: Math.round((rate * dur) / 60) }, events: [] });
      vids.push({ id, date });
      idx++;
    }
    unitsOut.push({ reqId, kind: u.kind, hh: u.hh, vids });
  }
  // Opiniones: una por visita puntual o por bloque recurrente.
  stars.forEach((s, i) => {
    const u = unitsOut[(i * 3) % unitsOut.length] && !unitsOut[(i * 3) % unitsOut.length].reviewed ? unitsOut[(i * 3) % unitsOut.length] : unitsOut.find((x) => !x.reviewed);
    u.reviewed = true;
    const last = u.vids[u.vids.length - 1];
    const [text, task] = REVIEW_TEXTS[(i + p.hue) % REVIEW_TEXTS.length];
    const cat = (d) => Math.max(3, Math.min(5, s - (i % d === 0 ? 1 : 0)));
    db.reviews.push({
      id: `rv_${p.id}_${i + 1}`, profileId: p.id, clientId: u.hh, authorName: ['Hogar en Chamberí', 'Familia con mascota', 'Pareja con bebé', 'Hogar de una persona', 'Familia numerosa'][i % 5],
      unitKey: u.kind === 'single' ? `visit:${last.id}` : `request:${u.reqId}`, visitId: last.id, requestId: u.reqId, kind: u.kind,
      stars: s, categories: { puntualidad: cat(4), comunicacion: cat(5), calidad: s }, text, task, verified: true, fictitious: true,
      response: i % 6 === 0 ? { text: RESPONSES[i % RESPONSES.length], at: localToMs(addDays(last.date, 3), 700) } : null,
      at: localToMs(addDays(last.date, 1), 1200), reports: [],
    });
  });
}

export function demoNow(db) {
  return Date.now() + (db?.demo?.offsetMs || 0);
}

export const DEMO_INFO = { code: CONFIG.demo.code };
