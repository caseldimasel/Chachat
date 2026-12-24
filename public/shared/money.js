// Dinero en céntimos y duración en minutos. Una sola fuente para tarjeta, chat,
// resumen, agenda, cobro y recibo.
import { CONFIG } from './config.js';

const nf0 = new Intl.NumberFormat(CONFIG.locale, { style: 'currency', currency: CONFIG.currency, minimumFractionDigits: 0, maximumFractionDigits: 0 });
const nf2 = new Intl.NumberFormat(CONFIG.locale, { style: 'currency', currency: CONFIG.currency, minimumFractionDigits: 2, maximumFractionDigits: 2 });

// Muestra decimales solo cuando son significativos: 32 € · 14,50 €
export function fmtMoney(cents) {
  const c = Math.round(cents || 0);
  return (c % 100 === 0 ? nf0 : nf2).format(c / 100);
}
export const fmtRate = (cents) => `${fmtMoney(cents)}/h`;

// Regla única de redondeo: cada concepto se redondea al céntimo (mitad hacia arriba).
const r = (x) => Math.round(x);

// Solo para vistas previas («unos 47 €»). Los importes que se cobran los calcula el servidor con la
// tarifa vigente (public/shared/pricing.js · quote) y se guardan en la reserva.
export function visitBreakdown({ rateCents, durMin, supplementCents = 0, discountCents = 0, feeCents = null, commissionPct = CONFIG.money.commissionPct }) {
  const base = r((rateCents * durMin) / 60);
  const supplement = r(supplementCents);
  const fee = r(feeCents ?? ((base + supplement) * (CONFIG.money.clientFeePct || 0)) / 100 + (CONFIG.money.clientFeeCents || 0));
  const discount = r(discountCents);
  const total = base + supplement + fee - discount;
  const commission = r(((base + supplement) * commissionPct) / 100);
  const proReceives = base + supplement - commission;
  return { rateCents, durMin, base, supplement, fee, discount, total, commission, proReceives };
}

export function sumBreakdowns(list) {
  const out = { base: 0, supplement: 0, fee: 0, discount: 0, total: 0, commission: 0, proReceives: 0, count: list.length, minutes: 0 };
  for (const b of list) {
    for (const k of ['base', 'supplement', 'fee', 'discount', 'total', 'commission', 'proReceives']) out[k] += b[k];
    out.minutes += b.durMin;
  }
  return out;
}
