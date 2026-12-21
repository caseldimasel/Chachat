// Simulación de rentabilidad de la hipótesis 2026 (5 % / 3 %, máx. 3,99 €, 0 % profesional).
// Ejecuta: npm run rentabilidad   (imprime la tabla en Markdown)
// Costes: tarifas PÚBLICAS de Stripe para España consultadas el 21-12-2026 (stripe.com/es/pricing y
// stripe.com/es/connect/pricing). Confírmalas con el contrato real antes de decidir: pueden cambiar.
// No se incluyen costes que no conocemos (impuestos sobre la comisión, disputas, soporte, fraude).
import { quote, HYPOTHESIS_2026 } from '../public/shared/pricing.js';

export const COSTS = {
  card: { pct: 1.5, fixedCents: 25, note: 'Tarjeta estándar del Espacio Económico Europeo' },
  payout: { pct: 0.25, fixedCents: 10, note: 'Connect, por transferencia a la cuenta de la profesional' },
  activeAccountMonthCents: 200, // Connect: por cuenta con transferencias en el mes
};
const pct = (c, p) => Math.round((c * p) / 100);
export function simulate(serviceCents, first, { visitsPerPayout = 1, visitsPerAccountMonth = 4 } = {}) {
  const q = quote(HYPOTHESIS_2026, { rateCents: serviceCents, durMin: 60, first });
  const card = pct(q.total, COSTS.card.pct) + COSTS.card.fixedCents;
  const payout = pct(q.service, COSTS.payout.pct) + Math.round(COSTS.payout.fixedCents / visitsPerPayout);
  const account = Math.round(COSTS.activeAccountMonthCents / visitsPerAccountMonth);
  return { service: q.service, fee: q.fee, total: q.total, card, payout, account, net: q.fee - card - payout - account };
}
const eur = (c) => `${(c / 100).toFixed(2).replace('.', ',')} €`;
if (import.meta.url === `file://${process.argv[1]}`) {
  const amounts = [1500, 3000, 4500, 6000, 9000, 12000, 20000];
  for (const [title, opt] of [['Una transferencia por visita; cuenta con 4 visitas al mes', {}], ['Transferencias semanales (≈4 visitas por transferencia); cuenta con 12 visitas al mes', { visitsPerPayout: 4, visitsPerAccountMonth: 12 }]]) {
    console.log(`\n### ${title}\n\n| Servicio | Visita | Gastos de gestión | Paga el hogar | Tarjeta | Transferencia | Cuenta activa (parte) | Resultado Chachat |\n|---|---|---|---|---|---|---|---|`);
    for (const a of amounts) for (const first of [true, false]) {
      const s = simulate(a, first, opt);
      console.log(`| ${eur(s.service)} | ${first ? 'primera (5 %)' : 'siguiente (3 %)'} | ${eur(s.fee)} | ${eur(s.total)} | −${eur(s.card)} | −${eur(s.payout)} | −${eur(s.account)} | **${s.net < 0 ? '−' : ''}${eur(Math.abs(s.net))}**${s.net < 0 ? ' pérdida' : ''} |`);
    }
  }
}
