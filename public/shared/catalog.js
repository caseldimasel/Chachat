// Catálogo de zonas públicas de referencia y tareas. Las coordenadas son puntos
// públicos aproximados (centro del barrio), nunca domicilios.
export const ZONES = [
  { id: 'chamberi', name: 'Chamberí', city: 'Madrid', kind: 'barrio', cps: ['28010', '28003', '28015'], lat: 40.4340, lng: -3.7030 },
  { id: 'malasana', name: 'Malasaña', city: 'Madrid', kind: 'barrio', cps: ['28004'], lat: 40.4262, lng: -3.7052 },
  { id: 'arguelles', name: 'Argüelles', city: 'Madrid', kind: 'barrio', cps: ['28008'], lat: 40.4300, lng: -3.7180 },
  { id: 'salamanca', name: 'Salamanca', city: 'Madrid', kind: 'barrio', cps: ['28001', '28006'], lat: 40.4290, lng: -3.6780 },
  { id: 'retiro', name: 'Retiro', city: 'Madrid', kind: 'barrio', cps: ['28009', '28007'], lat: 40.4110, lng: -3.6760 },
  { id: 'chamartin', name: 'Chamartín', city: 'Madrid', kind: 'barrio', cps: ['28002', '28016'], lat: 40.4580, lng: -3.6770 },
  { id: 'tetuan', name: 'Tetuán', city: 'Madrid', kind: 'barrio', cps: ['28020', '28039'], lat: 40.4600, lng: -3.6980 },
  { id: 'lavapies', name: 'Lavapiés', city: 'Madrid', kind: 'barrio', cps: ['28012'], lat: 40.4085, lng: -3.7010 },
  { id: 'arganzuela', name: 'Arganzuela', city: 'Madrid', kind: 'barrio', cps: ['28045', '28005'], lat: 40.3980, lng: -3.6960 },
  { id: 'centro-mad', name: 'Centro', city: 'Madrid', kind: 'barrio', cps: ['28013'], lat: 40.4168, lng: -3.7038 },
  { id: 'centro-alc', name: 'Centro', city: 'Alcobendas', kind: 'barrio', cps: ['28100'], lat: 40.5410, lng: -3.6370 },
  { id: 'pozuelo', name: 'Pozuelo de Alarcón', city: 'Pozuelo de Alarcón', kind: 'municipio', cps: ['28223', '28224'], lat: 40.4350, lng: -3.8140 },
  { id: 'pozuelo-estacion', name: 'Pozuelo Estación', city: 'Pozuelo de Alarcón', kind: 'barrio', cps: ['28224'], lat: 40.4465, lng: -3.7990 },
  { id: 'somosaguas', name: 'Somosaguas', city: 'Pozuelo de Alarcón', kind: 'barrio', cps: ['28223'], lat: 40.4300, lng: -3.7890 },
  { id: 'aravaca', name: 'Aravaca', city: 'Madrid', kind: 'barrio', cps: ['28023'], lat: 40.4560, lng: -3.7840 },
  { id: 'majadahonda', name: 'Majadahonda', city: 'Majadahonda', kind: 'municipio', cps: ['28220', '28221', '28222'], lat: 40.4730, lng: -3.8720 },
  { id: 'carabanchel', name: 'Carabanchel', city: 'Madrid', kind: 'barrio', cps: ['28025', '28019'], lat: 40.3830, lng: -3.7280 },
];

// Lugares para el buscador de la portada: ciudad o municipio, nunca un barrio.
// Un perfil profesional «trabaja en» un lugar si alguna de sus zonas pertenece a esa ciudad.
const EXTRA_PLACES = [
  { id: 'madrid', name: 'Madrid', city: 'Madrid', kind: 'ciudad', cps: [], lat: 40.4168, lng: -3.7038 },
  { id: 'alcobendas', name: 'Alcobendas', city: 'Alcobendas', kind: 'municipio', cps: ['28100', '28108', '28109'], lat: 40.5410, lng: -3.6370 },
];
export const PLACE_IDS = ['madrid', 'pozuelo', 'majadahonda', 'alcobendas'];
export const zoneById = (id) => ZONES.find((z) => z.id === id) || EXTRA_PLACES.find((z) => z.id === id);
export const PLACES = PLACE_IDS.map(zoneById);
// Ciudad o municipio por nombre, barrio o código postal (28001–28055 → Madrid).
export function findPlaces(q) {
  const n = norm(q);
  if (!n) return PLACES;
  const out = new Set();
  for (const p of PLACES) if (norm(p.name).includes(n)) out.add(p);
  for (const z of findZones(q)) { const p = PLACES.find((x) => x.city === z.city); if (p) out.add(p); }
  if (/^\d{2,5}$/.test(n) && n.startsWith('280') && (n.length < 5 || Number(n) <= 28055)) out.add(zoneById('madrid'));
  return [...out];
}
export const placeOf = (zoneId) => { const z = zoneById(zoneId); return z ? PLACES.find((p) => p.city === z.city) || z : null; };
export const zoneLabel = (z) => (z ? (z.kind === 'municipio' ? z.name : `${z.name}, ${z.city}`) : '');

export function findZones(q) {
  const n = norm(q);
  if (!n) return [];
  return ZONES.filter((z) => norm(z.name).includes(n) || norm(z.city).includes(n) || z.cps.some((cp) => cp.startsWith(n)));
}

export function norm(s) {
  return String(s || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
}

export function distanceKm(a, b) {
  const R = 6371;
  const toR = (d) => (d * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat);
  const dLng = toR(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

// Catálogo único de tareas del hogar (docs: SERVICIOS-HOGAR.md). Los ids son estables: las reservas
// antiguas guardan estos ids. `search: false` = se mantiene para perfiles y reservas existentes, pero
// no se ofrece en el buscador. Cada profesional elige qué tareas ofrece; nunca se le atribuyen.
export const TASKS = [
  { id: 'habitual', name: 'Limpieza de casa', short: 'Limpieza', label: 'la limpieza', icon: 'broom', desc: 'La limpieza habitual del día a día.', search: true, includes: ['Cocina', 'Baños', 'Habitaciones', 'Salón', 'Suelos', 'Polvo', 'Superficies'], excludes: ['Interior del horno y de la nevera (se acuerda aparte)', 'Interior de armarios', 'Cristales exteriores en altura'] },
  { id: 'fondo', name: 'Limpieza a fondo', short: 'A fondo', label: 'la limpieza a fondo', icon: 'sparkle', desc: 'Para cuando necesitas una limpieza más completa.', search: true, includes: ['Todo lo de la limpieza de casa', 'Azulejos y juntas', 'Rodapiés y puertas', 'Rincones y zonas que se limpian menos', 'Otros trabajos detallados que se acuerden'], excludes: ['Fachadas y zonas en altura', 'Tapicerías con máquina'] },
  { id: 'orden', name: 'Orden y organización', short: 'Orden', label: 'el orden', icon: 'box', desc: 'Para dejar la casa recogida y en orden.', search: true, includes: ['Recoger habitaciones', 'Ordenar espacios', 'Colocar objetos', 'Organizar armarios si se acuerda', 'Mantener recogidas las zonas comunes'], excludes: ['Mudanzas y cargas pesadas'] },
  { id: 'colada', name: 'Colada y ropa', short: 'Colada', label: 'la colada', icon: 'shirt', desc: 'Lavar, tender, doblar y guardar la ropa.', search: true, includes: ['Separar prendas', 'Poner lavadoras', 'Tender', 'Secadora cuando corresponda', 'Recoger la ropa seca', 'Doblar y guardar'], excludes: ['Lavado a mano de prendas delicadas sin indicaciones'], note: 'Un lavado y un secado pueden tardar más que la visita: se acuerda qué queda tendido o pendiente.' },
  { id: 'plancha', name: 'Plancha', short: 'Plancha', label: 'la plancha', icon: 'iron', desc: 'Para tener la ropa lista para usar.', search: true, includes: ['Camisas', 'Pantalones', 'Prendas de uso habitual', 'Ropa de hogar', 'Otras prendas acordadas'], excludes: ['Prendas delicadas sin indicaciones', 'Tintorería'] },
  { id: 'camas', name: 'Camas y ropa de hogar', short: 'Camas', label: 'las camas y la ropa de hogar', icon: 'bed', desc: 'Hacer las camas y cambiar sábanas y toallas.', search: true, includes: ['Hacer camas', 'Cambiar sábanas', 'Cambiar fundas', 'Renovar toallas', 'Preparar habitaciones'], excludes: [] },
  { id: 'especiales', name: 'Limpiezas especiales', short: 'Especiales', label: 'una limpieza especial', icon: 'sparkle', desc: 'Para una mudanza, una casa nueva o una ocasión especial.', search: true, includes: ['Antes o después de una mudanza', 'Preparar la casa para invitados', 'Zonas acordadas', 'Interior de electrodomésticos', 'Cristales accesibles'], excludes: ['Obras y restos de obra', 'Zonas en altura sin seguridad'] },
  { id: 'cristales', name: 'Cristales accesibles', short: 'Cristales', label: 'los cristales', icon: 'window', desc: 'Cristales interiores y ventanas accesibles desde dentro.', search: false, includes: ['Cristales interiores', 'Ventanas accesibles desde dentro sin riesgo'], excludes: ['Cristales exteriores en altura', 'Escaleras de más de dos peldaños'] },
];
export const SEARCH_TASKS = TASKS.filter((t) => t.search);
// «Otras tareas del hogar»: texto libre que se habla por chat; no filtra perfiles.
export const OTRAS = { id: 'otras', name: 'Otras tareas del hogar', icon: 'dots', desc: 'Cuéntanos qué necesitas y encuentra a alguien que pueda ayudarte.' };
// Fuera del alcance de Chachat (se explica si alguien lo escribe en «Otras tareas»).
export const FUERA_DE_ALCANCE = ['cuidado de personas', 'niños', 'mayores', 'reparaciones', 'fontanería', 'electricidad', 'tratamientos'];
// «Limpieza, colada y plancha» · «Limpieza, colada y 2 tareas más»
export function tasksText(ids, { max = 3 } = {}) {
  const names = (ids || []).map((t) => taskById(t)?.short).filter(Boolean).map((n, i) => (i ? n.toLowerCase() : n));
  if (names.length <= max) return names.length > 1 ? `${names.slice(0, -1).join(', ')} y ${names[names.length - 1]}` : names[0] || '';
  const rest = names.length - (max - 1);
  return `${names.slice(0, max - 1).join(', ')} y ${rest} ${rest === 1 ? 'tarea más' : 'tareas más'}`;
}
// «la limpieza, la colada y la plancha» (para frases)
export function tasksPhrase(ids) {
  const l = (ids || []).map((t) => taskById(t)?.label).filter(Boolean);
  return l.length > 1 ? `${l.slice(0, -1).join(', ')} y ${l[l.length - 1]}` : l[0] || '';
}
export const taskById = (id) => TASKS.find((t) => t.id === id);

// Plan de cada día: qué hacer dentro del tiempo acordado. No cambia el precio (se paga por tiempo).
export const PLAN_ITEMS = [
  { id: 'cocina', name: 'Cocina' },
  { id: 'banos', name: 'Baños' },
  { id: 'dormitorios', name: 'Dormitorios' },
  { id: 'salon', name: 'Salón' },
  { id: 'suelos', name: 'Suelos' },
  { id: 'polvo', name: 'Polvo' },
  { id: 'cristales', name: 'Cristales por dentro' },
  { id: 'colada', name: 'Colada' },
  { id: 'plancha', name: 'Plancha' },
  { id: 'camas', name: 'Camas y sábanas' },
  { id: 'orden', name: 'Ordenar' },
  { id: 'nevera', name: 'Nevera por dentro' },
  { id: 'horno', name: 'Horno por dentro' },
  { id: 'terraza', name: 'Terraza' },
  { id: 'comida', name: 'Preparar la comida', ask: true },
  { id: 'mesas', name: 'Mesas y mostrador', work: true },
  { id: 'papeleras', name: 'Papeleras', work: true },
  { id: 'almacen', name: 'Almacén', work: true },
];
// En un local u oficina no hay dormitorios ni plancha; en una casa no hay mostrador. Lo ya elegido se sigue viendo.
const AT_WORK = ['banos', 'suelos', 'polvo', 'mesas', 'papeleras', 'cristales', 'orden', 'almacen', 'cocina'];
export const isWork = (kind) => kind === 'local' || kind === 'oficina';
export const planItemsFor = (kinds, keep = []) => {
  const work = kinds.some(isWork), home = !kinds.length || kinds.some((k) => !isWork(k));
  const ids = [...new Set([...(home ? PLAN_ITEMS.filter((x) => !x.work).map((x) => x.id) : []), ...(work ? AT_WORK : [])])];
  return [...ids, ...keep.filter((id) => !ids.includes(id))].map(planItem).filter(Boolean);
};
export const planItem = (id) => PLAN_ITEMS.find((x) => x.id === id);
export const WEEKDAY_NAMES = ['', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado', 'Domingo'];

export const PRIORITIES = ['Baño', 'Cocina', 'Suelos', 'Polvo', 'Dormitorios', 'Plancha', 'Cristales', 'Orden'];

export const LANGUAGES = ['Español', 'Inglés', 'Francés', 'Portugués', 'Rumano', 'Árabe', 'Tagalo'];

// Lugares que reconocemos pero donde todavía no hay perfiles. Sirve para distinguir
// «No encontramos esa zona» de «Todavía no tenemos profesionales en esta zona».
export const SIN_COBERTURA = ['Las Rozas', 'Boadilla del Monte', 'Alcorcón', 'Móstoles', 'Getafe', 'Leganés', 'Fuenlabrada', 'Torrejón de Ardoz', 'Alcalá de Henares', 'San Sebastián de los Reyes', 'Tres Cantos', 'Collado Villalba', 'Villaviciosa de Odón', 'Rivas-Vaciamadrid', 'Parla', 'Coslada', 'Barcelona', 'Valencia', 'Sevilla', 'Bilbao', 'Zaragoza', 'Málaga'];
// Sugerencias del buscador: ciudades, municipios y barrios (sin tildes, por nombre o código postal).
export function suggestPlaces(q, limit = 8) {
  const n = norm(q);
  if (!n) return [];
  const out = [];
  const add = (z) => { if (z && !out.includes(z)) out.push(z); };
  for (const p of PLACES) if (norm(p.name).startsWith(n)) add(p);
  for (const z of ZONES) if (norm(z.name).startsWith(n)) add(z);
  for (const p of PLACES) if (norm(p.name).includes(n)) add(p);
  for (const z of findZones(q)) add(z);
  if (/^\d{2,5}$/.test(n) && n.startsWith('280') && (n.length < 5 || Number(n) <= 28055)) add(zoneById('madrid'));
  return out.slice(0, limit);
}
export function sinCobertura(q) {
  const n = norm(q);
  if (!n) return false;
  if (/^28\d{3}$/.test(n)) return true; // código postal de la Comunidad de Madrid fuera de nuestras zonas
  return SIN_COBERTURA.some((x) => norm(x).startsWith(n) || n.startsWith(norm(x)));
}
// «Chamberí, Madrid» · «Pozuelo de Alarcón, Madrid» · «Madrid»
export function placeLabel(z) {
  if (!z) return '';
  if (z.kind === 'ciudad') return z.name;
  if (z.kind === 'municipio') return `${z.name}, Madrid`;
  return `${z.name}, ${z.city}`;
}
