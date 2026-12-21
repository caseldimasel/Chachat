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

export const TASKS = [
  { id: 'habitual', name: 'Limpieza habitual', short: 'Limpieza', icon: 'broom', includes: ['Suelos (barrer y fregar)', 'Polvo de superficies a mano', 'Superficies de cocina', 'Baño: lavabo, inodoro y ducha'], excludes: ['Interior del horno (se solicita específicamente)', 'Interior de armarios', 'Cristales exteriores'] },
  { id: 'fondo', name: 'Limpieza a fondo', short: 'A fondo', icon: 'sparkle', includes: ['Todo lo de la limpieza habitual', 'Azulejos y juntas', 'Interior de electrodomésticos si se acuerda', 'Rodapiés y puertas'], excludes: ['Fachadas y zonas en altura', 'Tapicerías con máquina'] },
  { id: 'plancha', name: 'Plancha', short: 'Plancha', icon: 'iron', includes: ['Planchado de ropa', 'Doblado y colocación'], excludes: ['Prendas delicadas sin indicaciones', 'Tintorería'] },
  { id: 'colada', name: 'Colada', short: 'Colada', icon: 'shirt', includes: ['Poner y tender lavadoras', 'Recoger ropa seca'], excludes: ['Lavado a mano de prendas delicadas'] },
  { id: 'orden', name: 'Orden', short: 'Orden', icon: 'box', includes: ['Ordenar zonas comunes', 'Armarios a la vista', 'Recoger juguetes y objetos'], excludes: ['Mudanzas y cargas pesadas'] },
  { id: 'cristales', name: 'Cristales accesibles', short: 'Cristales', icon: 'window', includes: ['Cristales interiores', 'Ventanas accesibles desde dentro sin riesgo'], excludes: ['Cristales exteriores en altura', 'Escaleras de más de dos peldaños'] },
];
export const taskById = (id) => TASKS.find((t) => t.id === id);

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
