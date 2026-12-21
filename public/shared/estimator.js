// Asistente «Vamos a calcularlo juntos»: orientación de horas por visita.
// Es una estimación, no un presupuesto ni una garantía. Todos los parámetros están aquí
// (ESTIMADOR) para poder ajustarlos sin tocar la pantalla. Ver docs/BUSCADOR-CHACHAT.md.
//
// Cómo calcula, sin contar dos veces lo mismo:
//  1. Base por tamaño (m²): ya incluye cocina, salón, pasillos y los dormitorios y baños
//     habituales de ese tamaño (TIPICO). Solo se suman los dormitorios y baños que superen lo típico.
//  2. Tipo de limpieza: multiplica la base (a fondo, entrada o mudanza).
//  3. Tareas extra que no están en la base (plancha, cristales, interior de horno o nevera, armarios):
//     minutos fijos cada una. «Cocina» y «baños» ya están en la base: no suman.
//  4. Estado actual: multiplica el total.
//  5. Se redondea a tramos de 30 min, con mínimo y máximo por visita.
// Si falta el tamaño («No lo sé»), devuelve un rango amplio en lugar de una cifra.
export const ESTIMADOR = {
  base: { '<50': 90, '50-80': 120, '80-120': 165, '120-180': 225, '>180': 300 },
  tipico: { '<50': { dorm: 1, banos: 1 }, '50-80': { dorm: 2, banos: 1 }, '80-120': { dorm: 3, banos: 2 }, '120-180': { dorm: 4, banos: 2 }, '>180': { dorm: 5, banos: 3 } },
  porDormExtra: 20,
  porBanoExtra: 25,
  vivienda: { piso: 1, casa: 1.1, estudio: 0.9 }, // casa: escaleras y más superficie de paso
  tipo: { habitual: 1, fondo: 1.6, mudanza: 1.8, personalizada: 1, nose: 1 },
  extras: { plancha: 45, cristales: 40, horno: 30, nevera: 30, armarios: 45, terraza: 30 },
  estado: { mantenido: 0.9, normal: 1, necesita: 1.25, mucho: 1.5 },
  paso: 30,
  min: 60,
  max: 480,
  sinTamano: { min: 120, max: 240 },
};

export const TAMANOS = [
  ['<50', 'Menos de 50 m²'], ['50-80', 'Entre 50 y 80 m²'], ['80-120', 'Entre 80 y 120 m²'],
  ['120-180', 'Entre 120 y 180 m²'], ['>180', 'Más de 180 m²'], ['nose', 'No lo sé'],
];
export const VIVIENDAS = [['piso', 'Piso'], ['casa', 'Casa o chalé'], ['estudio', 'Estudio o apartamento']];
export const EXTRAS = [['plancha', 'Plancha'], ['cristales', 'Cristales accesibles'], ['horno', 'Interior del horno'], ['nevera', 'Interior de la nevera'], ['armarios', 'Interior de armarios'], ['terraza', 'Terraza o balcón']];
export const ESTADOS = [['mantenido', 'Está bastante bien'], ['normal', 'Lo normal de una semana'], ['necesita', 'Necesita un repaso a fondo'], ['mucho', 'Hace tiempo que no se limpia']];

const roundStep = (m, p) => Math.round(m / p) * p;
const clamp = (m, c) => Math.max(c.min, Math.min(c.max, m));

// datos: { vivienda, tamano, dorm, banos, tipo, extras:[], estado }
// → { min, max, recomendado, exacto:boolean, motivos:[texto] }  (minutos)
export function estimar(datos = {}, c = ESTIMADOR) {
  const motivos = [];
  const tipoF = c.tipo[datos.tipo] ?? 1;
  const estF = c.estado[datos.estado] ?? 1;
  const vivF = c.vivienda[datos.vivienda] ?? 1;
  const extras = (datos.extras || []).filter((x) => c.extras[x]);
  const extraMin = extras.reduce((a, x) => a + c.extras[x], 0);
  if (!c.base[datos.tamano]) {
    const lo = clamp(roundStep(c.sinTamano.min * tipoF * estF + extraMin, c.paso), c);
    const hi = clamp(roundStep(c.sinTamano.max * tipoF * estF + extraMin, c.paso), c);
    motivos.push('Sin el tamaño de la casa solo podemos darte un rango.');
    return { min: lo, max: hi, recomendado: lo, exacto: false, motivos };
  }
  const t = c.tipico[datos.tamano];
  let m = c.base[datos.tamano];
  const dormExtra = Math.max(0, (Number(datos.dorm) || t.dorm) - t.dorm);
  const banosExtra = Math.max(0, (Number(datos.banos) || t.banos) - t.banos);
  m += dormExtra * c.porDormExtra + banosExtra * c.porBanoExtra;
  if (dormExtra || banosExtra) motivos.push('Tienes más dormitorios o baños de lo habitual para ese tamaño.');
  m = m * vivF * tipoF;
  if (tipoF > 1) motivos.push(datos.tipo === 'mudanza' ? 'Una limpieza de entrada o mudanza lleva más tiempo.' : 'Una limpieza a fondo dedica más tiempo a cada zona.');
  m += extraMin;
  if (extras.length) motivos.push(`Has añadido ${extras.length === 1 ? 'una tarea extra' : `${extras.length} tareas extra`}.`);
  m *= estF;
  if (estF > 1) motivos.push('Según cómo está ahora, la primera visita puede necesitar más tiempo.');
  const rec = clamp(roundStep(m, c.paso), c);
  return { min: clamp(rec - c.paso, c), max: clamp(rec + c.paso, c), recomendado: rec, exacto: true, motivos };
}

// ───────── Estimación por tareas (buscador «¿Con qué necesitas ayuda?») ─────────
// Solo pregunta lo que importa para las tareas elegidas: el tamaño de la casa solo si hay limpieza;
// la cantidad de ropa solo si hay plancha; las lavadoras solo si hay colada.
// Colada: se cuenta el tiempo de trabajo (poner, tender, doblar), nunca el del ciclo de la máquina.
// Tareas sin un modelo probado (limpiezas especiales, otras tareas): no se inventan tiempos;
// se devuelven en «sinModelo» para que la persona lo consulte con el profesional.
export const ESTIMADOR_TAREAS = {
  limpieza: ['habitual', 'fondo'],
  plancha: { poca: 30, normal: 60, mucha: 90 },
  colada: { porLavadora: 20, cicloTipico: 150 }, // minutos de trabajo por lavadora; lavado + secado típico (solo para avisar)
  camas: { porCama: 10 },
  orden: { poco: 30, habitacion: 60, varias: 120 },
  sinModelo: ['especiales', 'otras', 'cristales'],
};
export const PLANCHA = [['poca', 'Poca (algunas prendas)'], ['normal', 'Lo de una semana'], ['mucha', 'Mucha (varias semanas)']];
export const ORDEN = [['poco', 'Algún rincón'], ['habitacion', 'Una habitación'], ['varias', 'Varias habitaciones']];
// Qué preguntas tienen sentido para estas tareas.
export function preguntasPara(tasks = []) {
  const t = new Set(tasks);
  const c = ESTIMADOR_TAREAS;
  return {
    casa: c.limpieza.some((x) => t.has(x)),
    plancha: t.has('plancha'),
    colada: t.has('colada'),
    camas: t.has('camas'),
    orden: t.has('orden'),
    sinModelo: c.sinModelo.filter((x) => t.has(x)),
  };
}
// datos: { tasks:[], vivienda, tamano, dorm, banos, extras:[], estado, plancha, lavadoras, camas, orden }
// → { recomendado|null, min, max, exacto, motivos:[], avisos:[], sinModelo:[ids] }
export function estimarTareas(datos = {}, c = ESTIMADOR, ct = ESTIMADOR_TAREAS) {
  const q = preguntasPara(datos.tasks);
  const motivos = [], avisos = [];
  let min = 0, max = 0, rec = 0, exacto = true, alguno = false;
  if (q.casa) {
    const tipo = (datos.tasks || []).includes('fondo') ? 'fondo' : 'habitual';
    const e = estimar({ ...datos, tipo, extras: (datos.extras || []).filter((x) => x !== 'plancha') }, c);
    min += e.min; max += e.max; rec += e.recomendado; exacto = e.exacto; motivos.push(...e.motivos); alguno = true;
  }
  const add = (m, txt) => { min += m; max += m; rec += m; motivos.push(txt); alguno = true; };
  if (q.plancha) { const m = ct.plancha[datos.plancha] ?? ct.plancha.normal; add(m, `Plancha: unos ${m} min según la cantidad de ropa.`); }
  if (q.colada) {
    const n = Math.max(1, Math.min(4, Number(datos.lavadoras) || 1));
    add(n * ct.colada.porLavadora, `Colada: contamos el tiempo de poner, tender y doblar (unos ${ct.colada.porLavadora} min por lavadora), no lo que tarda la máquina.`);
  }
  if (q.camas) { const n = Math.max(1, Math.min(8, Number(datos.camas) || 1)); add(n * ct.camas.porCama, `Camas: unos ${ct.camas.porCama} min por cama.`); }
  if (q.orden) { const m = ct.orden[datos.orden] ?? ct.orden.habitacion; add(m, 'Orden: depende de cuánto haya que ordenar.'); }
  if (!alguno) return { recomendado: null, min: null, max: null, exacto: false, motivos, avisos, sinModelo: q.sinModelo };
  const r = (m) => clamp(roundStep(m, c.paso), c);
  const out = { recomendado: r(rec), min: r(min), max: r(max), exacto, motivos, avisos, sinModelo: q.sinModelo };
  if (q.colada && out.recomendado < ct.colada.cicloTipico) avisos.push('Un lavado y secado completos suelen durar más que esta visita: la persona podrá poner y tender la ropa, pero quizá no recogerla seca.');
  if (q.sinModelo.length) avisos.push('Algunas tareas no las podemos calcular: pregúntale a la persona cuánto tiempo necesita para ellas.');
  return out;
}
