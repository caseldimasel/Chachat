// Versiones de tarifa. Las condiciones económicas no están en el código: viven en la base
// de datos, tienen fecha de entrada en vigor, aprobaciones y estado. Cada reserva guarda
// una copia inmutable de la versión que aceptó.
import { TEST_SCENARIO, HYPOTHESIS_2026, ZERO_TARIFF, LEVELS } from '../../public/shared/pricing.js';
import { uid } from '../uid.js';

const clone = (o) => JSON.parse(JSON.stringify(o));
export const isProduction = () => typeof process !== 'undefined' && process.env?.NODE_ENV === 'production';

export function seedTariffs(db, now, { testScenario = true } = {}) {
  db.tariffs = db.tariffs || [];
  if (db.tariffs.length || !testScenario) return;
  db.tariffs.push({
    id: uid('tar'), version: 1, name: TEST_SCENARIO.name, scenario: 'prueba', params: clone(TEST_SCENARIO), status: 'retirada',
    effectiveFrom: 0, createdAt: now, createdBy: 'sistema', approvals: { commercial: null, legal: null }, retiredAt: now,
    note: 'Escenario anterior (5 % al hogar + comisión por nivel a quien trabaja). Sustituido por la hipótesis 2026. Se conserva para las reservas que lo aceptaron.',
  });
  addHypothesis2026(db, now);
}
// Hipótesis 2026 como nueva versión de pruebas. Las reservas ya aceptadas conservan su copia.
export function addHypothesis2026(db, now) {
  if ((db.tariffs || []).some((t) => t.params?.clientFee?.repeatPct != null && t.name === HYPOTHESIS_2026.name)) return null;
  const version = Math.max(0, ...db.tariffs.map((t) => t.version)) + 1;
  for (const o of db.tariffs) if (o.status === 'activa') { o.status = 'retirada'; o.retiredAt = now; }
  const t = {
    id: uid('tar'), version, name: HYPOTHESIS_2026.name, scenario: 'prueba', params: clone(HYPOTHESIS_2026), status: 'activa',
    effectiveFrom: 0, createdAt: now, createdBy: 'sistema', approvals: { commercial: null, legal: null },
    note: 'Hipótesis de desarrollo y simulación. Pendiente de aprobación comercial y jurídica: en producción rige la tarifa sin comisiones.',
  };
  db.tariffs.push(t);
  return t;
}

export function activeTariff(db, now) {
  const list = (db.tariffs || []).filter((t) => (t.status === 'activa' || t.status === 'programada') && t.effectiveFrom <= now);
  list.sort((a, b) => b.effectiveFrom - a.effectiveFrom || b.version - a.version);
  const t = list[0];
  if (!t) return { id: null, version: 0, name: ZERO_TARIFF.name, scenario: 'ninguna', params: ZERO_TARIFF, approvals: {} };
  // En producción solo rige una tarifa con aprobación comercial y jurídica.
  if (isProduction() && !(t.approvals?.commercial && t.approvals?.legal)) return { id: null, version: 0, name: ZERO_TARIFF.name, scenario: 'ninguna', params: ZERO_TARIFF, approvals: {}, blocked: t.id };
  return t;
}

export function snapshot(t) {
  return { tariffId: t.id, version: t.version, name: t.name, scenario: t.scenario, params: clone(t.params) };
}

const num = (v, min, max, label) => {
  const n = Number(v);
  if (!Number.isFinite(n) || n < min || n > max) throw Object.assign(new Error(`${label}: valor entre ${min} y ${max}`), { status: 400 });
  return n;
};
const int = (v, min, max, label) => Math.round(num(v, min, max, label));

// Valida y normaliza unos parámetros recibidos del panel.
export function validateParams(p) {
  const out = clone(TEST_SCENARIO);
  out.name = String(p.name || out.name).slice(0, 80);
  out.clientFee = { pct: num(p.clientFee?.pct ?? 0, 0, 30, 'Servicio de Chachat, primera visita (%)'), ...(p.clientFee?.repeatPct != null && p.clientFee?.repeatPct !== '' ? { repeatPct: num(p.clientFee.repeatPct, 0, 30, 'Servicio de Chachat, visitas siguientes (%)') } : {}), minCents: int(p.clientFee?.minCents ?? 0, 0, 5000, 'Gastos mínimos'), maxCents: int(p.clientFee?.maxCents ?? 0, 0, 50000, 'Gastos máximos') };
  for (const l of LEVELS) out.levels[l] = { commissionPct: num(p.levels?.[l]?.commissionPct ?? 0, 0, 40, `Comisión ${l}`), acquisitionPct: num(p.levels?.[l]?.acquisitionPct ?? 0, 0, 40, `Captación ${l}`) };
  out.kindAdjustPct = { single: num(p.kindAdjustPct?.single ?? 0, -20, 20, 'Ajuste puntual'), series: num(p.kindAdjustPct?.series ?? 0, -20, 20, 'Ajuste periódica') };
  out.commission = { minCents: int(p.commission?.minCents ?? 0, 0, 5000, 'Comisión mínima'), maxCents: int(p.commission?.maxCents ?? 0, 0, 100000, 'Comisión máxima') };
  out.minBookingCents = int(p.minBookingCents ?? 0, 0, 20000, 'Importe mínimo por contratación');
  out.tax = { mode: ['none', 'included', 'added'].includes(p.tax?.mode) ? p.tax.mode : 'none', vatPct: num(p.tax?.vatPct ?? 21, 0, 30, 'IVA') };
  out.processing = { pct: num(p.processing?.pct ?? 0, 0, 10, 'Coste de procesamiento (%)'), fixedCents: int(p.processing?.fixedCents ?? 0, 0, 200, 'Coste fijo de procesamiento') };
  out.payouts = { ...out.payouts, minWithdrawalCents: int(p.payouts?.minWithdrawalCents ?? 1000, 0, 100000, 'Retirada mínima'), standardFeeCents: int(p.payouts?.standardFeeCents ?? 0, 0, 1000, 'Coste de transferencia estándar'), instantEnabled: !!(p.payouts?.instantEnabled ?? true), instantPct: num(p.payouts?.instantPct ?? 0, 0, 10, 'Coste de retirada instantánea (%)'), instantFixedCents: int(p.payouts?.instantFixedCents ?? 0, 0, 500, 'Coste fijo instantánea') };
  const tiers = (p.cancellation?.tiers || out.cancellation.tiers).map((t) => ({ fromHours: num(t.fromHours, 0, 336, 'Tramo (horas)'), pct: num(t.pct, 0, 100, 'Tramo (%)') }));
  if (!tiers.some((t) => t.fromHours === 0)) tiers.push({ fromHours: 0, pct: tiers[tiers.length - 1]?.pct ?? 0 });
  out.cancellation = { tiers: tiers.sort((a, b) => b.fromHours - a.fromHours), noShowPct: num(p.cancellation?.noShowPct ?? 100, 0, 100, 'Ausencia del cliente (%)'), commissionOnCompensation: !!p.cancellation?.commissionOnCompensation, refundClientFee: p.cancellation?.refundClientFee !== false };
  const s = p.schedule || {};
  out.schedule = {
    captureMode: s.captureMode === 'on_accept' ? 'on_accept' : 'after_service',
    captureAfterEndHours: num(s.captureAfterEndHours ?? 2, 0, 72, 'Cobro tras finalizar (horas)'),
    recurringAuthorizeBeforeHours: num(s.recurringAuthorizeBeforeHours ?? 48, 1, 144, 'Preautorización previa (horas)'),
    maxAuthorizationDays: num(s.maxAuthorizationDays ?? 6, 1, 7, 'Validez de una preautorización (días)'),
    holdHours: num(s.holdHours ?? 24, 0, 336, 'Periodo de seguridad (horas)'),
    requestExpiryHours: num(s.requestExpiryHours ?? 24, 1, 72, 'Caducidad de solicitud (horas)'),
    proposalExpiryHours: num(s.proposalExpiryHours ?? 48, 1, 168, 'Caducidad de propuesta (horas)'),
  };
  for (const l of ['plata', 'oro', 'diamante']) {
    const r = p.levelRules?.[l] || out.levelRules[l];
    out.levelRules[l] = { completedVisits: int(r.completedVisits, 0, 10000, 'Servicios'), avgRating: num(r.avgRating, 0, 5, 'Valoración'), distinctClients: int(r.distinctClients, 0, 10000, 'Clientes'), repeatClients: int(r.repeatClients, 0, 10000, 'Repetición'), monthsActive: int(r.monthsActive, 0, 120, 'Antigüedad'), maxConfirmedIncidents: int(r.maxConfirmedIncidents, 0, 100, 'Incidencias') };
  }
  out.promotionsEnabled = !!p.promotionsEnabled;
  return out;
}

export function createVersion(db, now, by, { params, name, note, effectiveFrom, scenario }) {
  const version = Math.max(0, ...(db.tariffs || []).map((t) => t.version)) + 1;
  const t = { id: uid('tar'), version, name: String(name || params.name).slice(0, 80), scenario: scenario === 'produccion' ? 'produccion' : 'prueba', params: validateParams(params), status: 'borrador', effectiveFrom: Number(effectiveFrom) || now, createdAt: now, createdBy: by, approvals: { commercial: null, legal: null }, note: String(note || '').slice(0, 400) };
  db.tariffs.push(t);
  return t;
}

export function activate(db, now, t) {
  if (isProduction() && !(t.approvals.commercial && t.approvals.legal)) throw Object.assign(new Error('En producción una tarifa necesita aprobación comercial y jurídica antes de activarse'), { status: 409 });
  if (t.status !== 'borrador') throw Object.assign(new Error('Solo se activa una versión en borrador'), { status: 409 });
  t.status = t.effectiveFrom > now ? 'programada' : 'activa';
  t.activatedAt = now;
  // Las versiones anteriores siguen guardadas: las reservas que las aceptaron las conservan.
  if (t.status === 'activa') for (const o of db.tariffs) if (o !== t && o.status === 'activa' && o.effectiveFrom <= t.effectiveFrom) { o.status = 'retirada'; o.retiredAt = now; }
  return t;
}
