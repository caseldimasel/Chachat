// Motor único de precios, comisiones, gastos, impuestos y cancelaciones.
// Funciones puras: reciben los parámetros de una versión de tarifa y devuelven importes
// en céntimos enteros. El servidor es la única fuente de verdad; el navegador usa este
// mismo código solo para estimaciones que siempre se vuelven a calcular en servidor.

export const LEVELS = ['bronce', 'plata', 'oro', 'diamante'];
export const LEVEL_LABEL = { bronce: 'Bronce', plata: 'Plata', oro: 'Oro', diamante: 'Diamante' };

// Escenario de pruebas propuesto por Chachat (no atribuible a ninguna otra plataforma).
// No se activa en producción sin aprobación comercial y jurídica.
export const TEST_SCENARIO = {
  name: 'Escenario de pruebas Chachat',
  clientFee: { pct: 5, minCents: 0, maxCents: 0 },
  levels: {
    bronce: { commissionPct: 8, acquisitionPct: 7 },
    plata: { commissionPct: 8, acquisitionPct: 5 },
    oro: { commissionPct: 7, acquisitionPct: 3 },
    diamante: { commissionPct: 6, acquisitionPct: 0 },
  },
  kindAdjustPct: { single: 0, series: 0 },
  commission: { minCents: 0, maxCents: 0 },
  minBookingCents: 0,
  tax: { mode: 'none', vatPct: 21 },
  processing: { pct: 1.5, fixedCents: 25 },
  payouts: { minWithdrawalCents: 1000, standardFeeCents: 0, standardLabel: '3 a 8 días hábiles', instantEnabled: true, instantPct: 1.5, instantFixedCents: 0, instantLabel: 'unos 30 minutos' },
  cancellation: {
    tiers: [{ fromHours: 24, pct: 0 }, { fromHours: 12, pct: 25 }, { fromHours: 2, pct: 50 }, { fromHours: 0, pct: 75 }],
    noShowPct: 100,
    commissionOnCompensation: false,
    refundClientFee: true,
  },
  schedule: { captureMode: 'after_service', captureAfterEndHours: 2, recurringAuthorizeBeforeHours: 48, maxAuthorizationDays: 6, holdHours: 24, requestExpiryHours: 24, proposalExpiryHours: 48 },
  levelRules: {
    plata: { completedVisits: 10, avgRating: 4.5, distinctClients: 3, repeatClients: 1, monthsActive: 1, maxConfirmedIncidents: 1 },
    oro: { completedVisits: 40, avgRating: 4.7, distinctClients: 8, repeatClients: 3, monthsActive: 3, maxConfirmedIncidents: 1 },
    diamante: { completedVisits: 100, avgRating: 4.8, distinctClients: 15, repeatClients: 8, monthsActive: 6, maxConfirmedIncidents: 0 },
  },
  promotionsEnabled: false,
};

// Hipótesis económica de diciembre de 2026 (sustituye al escenario anterior, que no estaba aprobado).
// Solo para desarrollo y simulación: no se activa en producción sin aprobación comercial y jurídica.
// · 0 % para quien trabaja: recibe el importe íntegro del servicio.
// · Servicio de Chachat que paga el hogar: 5 % en la primera visita entre dos personas y 3 % en las
//   siguientes, con un máximo de 3,99 € por visita y un mínimo de 0 €.
// · Transferencias ordinarias gratuitas, sin suscripción.
export const HYPOTHESIS_2026 = {
  ...TEST_SCENARIO,
  name: 'Hipótesis 2026 · 0 % profesional · hogar 5 % / 3 % (máx. 3,99 €)',
  clientFee: { pct: 5, repeatPct: 3, minCents: 0, maxCents: 399 },
  levels: Object.fromEntries(LEVELS.map((l) => [l, { commissionPct: 0, acquisitionPct: 0 }])),
  commission: { minCents: 0, maxCents: 0 },
  payouts: { ...TEST_SCENARIO.payouts, standardFeeCents: 0, instantEnabled: false },
  cancellation: { ...TEST_SCENARIO.cancellation },
};

// Tarifa sin comisiones: la que rige cuando no hay ninguna versión activa.
export const ZERO_TARIFF = {
  ...TEST_SCENARIO,
  name: 'Sin tarifa activa (sin comisiones)',
  clientFee: { pct: 0, minCents: 0, maxCents: 0 },
  levels: Object.fromEntries(LEVELS.map((l) => [l, { commissionPct: 0, acquisitionPct: 0 }])),
  cancellation: { ...TEST_SCENARIO.cancellation },
};
// Pago directo entre dos personas que se organizan juntas: sin gastos, sin tarjeta y sin coste al cancelar.
export const DIRECT_TARIFF = {
  ...ZERO_TARIFF,
  name: 'Pago directo (sin comisiones)',
  minBookingCents: 0,
  cancellation: { ...ZERO_TARIFF.cancellation, tiers: [{ fromHours: 0, pct: 0 }], noShowPct: 0 },
};

// Redondeo único: cada concepto se redondea al céntimo, mitad hacia arriba.
export const roundCents = (x) => Math.round(x + 1e-9);
const pctOf = (cents, pct) => roundCents((cents * (Number(pct) || 0)) / 100);
const clamp = (v, min, max) => Math.max(min || 0, max ? Math.min(max, v) : v);

// Calcula una visita. `first` indica si, según la relación cliente-profesional, esta
// visita sería la primera válida (comisión de captación). La captación definitiva se
// decide al confirmar el cobro, nunca antes.
export function quote(params, input) {
  const P = params || ZERO_TARIFF;
  const rateCents = Math.max(0, Math.round(input.rateCents || 0));
  const durMin = Math.max(0, Math.round(input.durMin || 0));
  const level = LEVELS.includes(input.level) ? input.level : 'bronce';
  const kind = input.kind === 'series' ? 'series' : 'single';
  const base = input.fixedCents != null ? Math.round(input.fixedCents) : roundCents((rateCents * durMin) / 60);
  const supplement = Math.max(0, Math.round(input.supplementCents || 0));
  const minBooking = Math.max(P.minBookingCents || 0, input.minBookingCents || 0);
  const minTopUp = Math.max(0, minBooking - (base + supplement));
  const service = base + supplement + minTopUp;

  // Primera visita entre estas dos personas o visita siguiente (si la tarifa distingue).
  const feePct = input.first || P.clientFee.repeatPct == null ? P.clientFee.pct : P.clientFee.repeatPct;
  const fee = service ? clamp(pctOf(service, feePct), P.clientFee.minCents, P.clientFee.maxCents) : 0;
  const tax = P.tax || { mode: 'none', vatPct: 0 };
  const feeTax = tax.mode === 'added' ? pctOf(fee, tax.vatPct) : 0;

  const lv = P.levels[level] || { commissionPct: 0, acquisitionPct: 0 };
  const commissionPct = Math.max(0, (lv.commissionPct || 0) + (P.kindAdjustPct?.[kind] || 0));
  const commission = service ? clamp(pctOf(service, commissionPct), P.commission?.minCents, P.commission?.maxCents) : 0;
  const acquisitionPct = input.first ? lv.acquisitionPct || 0 : 0;
  const acquisition = pctOf(service, acquisitionPct);
  const commissionTax = tax.mode === 'added' ? pctOf(commission + acquisition, tax.vatPct) : 0;

  // Descuento al cliente y quién lo financia.
  const d = input.discount || null;
  const discount = d ? Math.min(Math.round(d.cents || 0), service + fee) : 0;
  const proShare = d && discount ? (d.fundedBy === 'pro' ? discount : d.fundedBy === 'shared' ? pctOf(discount, d.proSharePct ?? 50) : 0) : 0;
  const platformShare = discount - proShare;

  const total = service + fee + feeTax - discount;
  const proReceives = service - commission - acquisition - commissionTax - proShare;
  const platformGross = fee + commission + acquisition - platformShare;
  const includedTax = tax.mode === 'included' ? roundCents(((fee + commission + acquisition) * tax.vatPct) / (100 + tax.vatPct)) : 0;
  const taxCents = feeTax + commissionTax + includedTax;
  const processing = total > 0 ? pctOf(total, P.processing?.pct) + (P.processing?.fixedCents || 0) : 0;

  return {
    inputs: { rateCents, durMin, supplementCents: supplement, fixedCents: input.fixedCents ?? null, minBookingCents: input.minBookingCents || 0, level, kind, first: !!input.first, discount: d ? { cents: d.cents, fundedBy: d.fundedBy, proSharePct: d.proSharePct, code: d.code || null, promoId: d.promoId || null } : null },
    rateCents, durMin, level, kind, first: !!input.first, feePct,
    base, supplement, minTopUp, service, fee, feeTax, discount, discountFundedBy: d?.fundedBy || null, discountProCents: proShare, discountPlatformCents: platformShare, promoCode: d?.code || null,
    total, commissionPct, commission, acquisitionPct, acquisition, commissionTax, commissionTotal: commission + acquisition + commissionTax,
    proReceives, proReceivesIfRepeat: service - commission - (tax.mode === 'added' ? pctOf(commission, tax.vatPct) : 0) - proShare,
    platformGross, taxMode: tax.mode, taxCents, includedTax, processingEstimate: processing, platformNet: platformGross - includedTax - processing,
    // Compatibilidad con pantallas anteriores
    feeCents: fee,
  };
}

// Vuelve a calcular una visita con su misma tarifa cambiando solo algunos datos.
export const requote = (params, b, overrides = {}) => quote(params, { ...(b.inputs || { rateCents: b.rateCents, durMin: b.durMin, supplementCents: b.supplement }), ...overrides });

// Lo que ve el cliente: sin las comisiones internas de quien presta el servicio.
export function clientView(b) {
  if (!b) return b;
  const { commission, commissionPct, acquisition, acquisitionPct, commissionTax, commissionTotal, proReceives, proReceivesIfRepeat, platformGross, processingEstimate, platformNet, discountProCents, discountPlatformCents, inputs, ...rest } = b;
  return rest;
}

export function sumQuotes(list) {
  const keys = ['base', 'supplement', 'minTopUp', 'service', 'fee', 'feeTax', 'discount', 'total', 'commission', 'acquisition', 'commissionTax', 'commissionTotal', 'proReceives', 'platformGross', 'taxCents', 'processingEstimate', 'platformNet'];
  const out = Object.fromEntries(keys.map((k) => [k, 0]));
  out.count = list.length; out.minutes = 0;
  for (const b of list) { for (const k of keys) out[k] += b[k] || 0; out.minutes += b.durMin || 0; }
  return out;
}

// Coste de cancelación según la antelación, quién cancela y en qué punto está la reserva.
// Devuelve qué recupera el cliente y qué compensación recibe quien presta el servicio.
export function cancellationQuote(params, b, { hoursBefore, by, accepted = true, noShow = false, justified = false }) {
  const C = (params || ZERO_TARIFF).cancellation;
  let pct = 0, rule;
  if (!accepted) rule = 'Antes de que se acepte la solicitud: sin coste';
  else if (C.tiers.every((x) => !x.pct) && !C.noShowPct) rule = 'Sin coste';
  else if (by === 'pro') rule = 'Cancela quien presta el servicio: recuperas el importe íntegro';
  else if (justified) rule = 'Cancelación justificada aprobada: sin coste';
  else if (noShow) { pct = C.noShowPct; rule = `Ausencia del cliente: hasta el ${pct} % del precio del servicio, tras revisión`; }
  else {
    const tiers = [...C.tiers].sort((a, b2) => b2.fromHours - a.fromHours);
    const t = tiers.find((x) => hoursBefore >= x.fromHours) || tiers[tiers.length - 1];
    pct = t.pct;
    const next = tiers[tiers.indexOf(t) - 1];
    const span = !next ? `${t.fromHours} h o más` : t.fromHours === 0 ? `Menos de ${next.fromHours} h` : `Entre ${t.fromHours} y menos de ${next.fromHours} h`;
    rule = `${span} de antelación: ${pct === 0 ? 'sin coste' : `${pct} % del precio del servicio`}`;
  }
  const feeCents = pctOf(b.service, pct);
  const commissionOnFee = feeCents && C.commissionOnCompensation ? pctOf(feeCents, b.commissionPct) : 0;
  const clientFeeKept = feeCents && !C.refundClientFee ? b.fee + b.feeTax : 0;
  const charge = feeCents + clientFeeKept;
  return { pct, rule, feeCents, chargeCents: charge, proCompensationCents: feeCents - commissionOnFee, platformCents: commissionOnFee + clientFeeKept, refundCents: Math.max(0, b.total - charge), clientFeeRefunded: !clientFeeKept };
}

// Coste de una retirada de saldo.
export function payoutQuote(params, amountCents, method) {
  const P = (params || ZERO_TARIFF).payouts;
  const fee = method === 'instant' ? pctOf(amountCents, P.instantPct) + (P.instantFixedCents || 0) : P.standardFeeCents || 0;
  return { amountCents, feeCents: fee, netCents: amountCents - fee, method, label: method === 'instant' ? P.instantLabel : P.standardLabel };
}

// Nivel según la trayectoria. Solo cuentan incidencias confirmadas tras revisión.
export function computeLevel(rules, s) {
  const meets = (r) => r && s.completedVisits >= r.completedVisits && (s.avgRating == null ? r.avgRating <= 0 : s.avgRating >= r.avgRating) && s.distinctClients >= r.distinctClients && s.repeatClients >= r.repeatClients && s.monthsActive >= r.monthsActive && s.confirmedIncidents <= r.maxConfirmedIncidents;
  let level = 'bronce';
  for (const l of ['plata', 'oro', 'diamante']) { if (meets(rules[l])) level = l; else break; }
  const next = LEVELS[LEVELS.indexOf(level) + 1] || null;
  const req = next ? rules[next] : null;
  const pending = !req ? [] : [
    ['completedVisits', 'servicios completados', s.completedVisits, req.completedVisits, '>='],
    ['avgRating', 'valoración media', s.avgRating ?? 0, req.avgRating, '>='],
    ['distinctClients', 'clientes diferentes', s.distinctClients, req.distinctClients, '>='],
    ['repeatClients', 'clientes que repiten', s.repeatClients, req.repeatClients, '>='],
    ['monthsActive', 'meses en Chachat', s.monthsActive, req.monthsActive, '>='],
    ['confirmedIncidents', 'incidencias confirmadas como máximo', s.confirmedIncidents, req.maxConfirmedIncidents, '<='],
  ].map(([key, label, have, need, op]) => ({ key, label, have, need, ok: op === '>=' ? have >= need : have <= need }));
  return { level, next, pending };
}

// Simulador de rentabilidad (independiente de los datos reales).
export function simulate(v) {
  const n = (x) => Number(x) || 0;
  const visitsMonth = n(v.clients) * n(v.visitsPerWeek) * (52 / 12);
  const visitValue = roundCents(n(v.rateCents) * n(v.hoursPerVisit));
  const gmv = roundCents(visitsMonth * visitValue);
  const kept = 1 - n(v.cancelPct) / 100 - n(v.refundPct) / 100;
  const effective = roundCents(gmv * Math.max(0, kept));
  const newShare = 1 - n(v.recurringPct) / 100;
  const feeRev = pctOf(effective, v.clientFeePct);
  const commRev = pctOf(effective, v.commissionPct);
  // La captación solo se cobra en la primera visita de cada relación nueva:
  // se aproxima como clientes nuevos del mes × valor de una visita.
  const newClients = n(v.clients) * newShare * (n(v.monthlyChurnPct ?? 10) / 100) || n(v.clients) * newShare / 12;
  const acqRev = pctOf(roundCents(newClients * visitValue), v.acquisitionPct);
  const processed = effective + feeRev;
  const processing = pctOf(processed, v.processingPct) + roundCents(visitsMonth * kept * n(v.processingFixedCents));
  const gross = feeRev + commRev + acqRev;
  const variable = processing + n(v.promoCents);
  const contribution = gross - variable;
  const operating = contribution - n(v.opexCents);
  const perClient = n(v.clients) ? contribution / n(v.clients) : 0;
  const breakEvenClients = perClient > 0 ? Math.ceil(n(v.opexCents) / perClient) : null;
  const target = n(v.targetCents);
  const clientsForTarget = perClient > 0 && target ? Math.ceil((target + n(v.opexCents)) / perClient) : null;
  return { visitsMonth: Math.round(visitsMonth), visitValue, gmv, processed, gross, grossYear: gross * 12, feeRev, commRev, acqRev, processing, variable, contribution, operating, operatingYear: operating * 12, breakEvenClients, clientsForTarget, perClient: roundCents(perClient), perPro: n(v.pros) ? roundCents(gross / n(v.pros)) : 0 };
}
