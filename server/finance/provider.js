// Proveedor de pagos SIMULADO para desarrollo y pruebas. Imita el comportamiento de un
// proveedor de marketplace (retención con captura manual, captura parcial, anulación,
// reembolso, cuentas de cobro y transferencias) sin mover dinero real. Lleva su propio
// registro de movimientos (db.providerLedger) para poder conciliarlo con el libro de Chachat
// y emite eventos (db.simEvents) que llegan por el mismo camino que los webhooks reales.
//
// Tarjetas de prueba (últimos 4 dígitos):
//   4242 autoriza · 3155 pide autenticación bancaria · 0002 rechazada
//   9995 fondos insuficientes · 1117 respuesta asíncrona (llega por evento)
// Cuentas de cobro: un IBAN que termina en 0002 hace fallar las transferencias.
import { uid } from '../uid.js';

export const SIM_CARDS = { '4242': 'autoriza', '3155': 'pide autenticación', '0002': 'rechazada', '9995': 'fondos insuficientes', '1117': 'respuesta asíncrona' };

export function simulatedProvider(db) {
  db.sim = db.sim || { intents: {}, idem: {}, payouts: {}, refunds: {} };
  db.providerLedger = db.providerLedger || [];
  db.simEvents = db.simEvents || [];
  const S = db.sim;
  const once = (key, fn) => { if (key && S.idem[key]) return S.idem[key]; const r = fn(); if (key) S.idem[key] = r; return r; };
  const emit = (now, type, data, delayMs = 0) => db.simEvents.push({ id: uid('evt'), type, data, created: now, deliverAt: now + delayMs, delivered: false });
  // Un cargo con respuesta asíncrona del banco queda autorizado al cabo de un minuto.
  const settle = (now, pi) => { if (pi && pi.status === 'processing' && pi.settlesAt && now >= pi.settlesAt) { pi.status = 'requires_capture'; pi.capturable = pi.amountCents; } return pi; };
  const move = (now, cents, kind, ref) => db.providerLedger.push({ id: uid('pl'), at: now, cents, kind, ref });

  return {
    name: 'simulado',
    sync: true,
    authorize(now, { amountCents, last4, idemKey, metadata }) {
      return once(idemKey, () => {
        const id = uid('pi_sim');
        const outcome = { '3155': 'requires_action', '0002': 'card_declined', '9995': 'insufficient_funds', '1117': 'processing' }[last4] || 'requires_capture';
        S.intents[id] = { id, amountCents, capturable: outcome === 'requires_capture' ? amountCents : 0, captured: 0, refunded: 0, status: outcome === 'card_declined' || outcome === 'insufficient_funds' ? 'failed' : outcome, declineCode: outcome === 'card_declined' || outcome === 'insufficient_funds' ? outcome : null, metadata, createdAt: now };
        if (outcome === 'processing') { S.intents[id].settlesAt = now + 60000; emit(now, 'payment_intent.amount_capturable_updated', { id, amount: amountCents, metadata }, 60000); }
        return { ...S.intents[id] };
      });
    },
    confirmAction(now, id) {
      const pi = settle(now, S.intents[id]);
      if (!pi) throw new Error('Operación desconocida en el proveedor');
      if (pi.status === 'requires_action') { pi.status = 'requires_capture'; pi.capturable = pi.amountCents; }
      return { ...pi };
    },
    // Aumentar una retención ya hecha (p. ej. ampliación aceptada): el proveedor real lo
    // permite con «incremental authorization»; aquí se simula siempre como aceptado.
    increment(now, id, newAmount) {
      const pi = settle(now, S.intents[id]);
      if (!pi || pi.status !== 'requires_capture') return { ok: false };
      pi.amountCents = newAmount; pi.capturable = newAmount;
      return { ok: true };
    },
    capture(now, id, amountCents, idemKey) {
      return once(idemKey, () => {
        const pi = settle(now, S.intents[id]);
        if (!pi) throw new Error('Operación desconocida en el proveedor');
        if (pi.status === 'succeeded') return { ...pi, already: true };
        if (pi.status !== 'requires_capture') return { ...pi, error: 'not_capturable' };
        if (amountCents > pi.capturable) return { ...pi, error: 'amount_too_large' };
        pi.captured = amountCents; pi.capturable = 0; pi.status = 'succeeded';
        move(now, amountCents, 'cobro', id);
        emit(now, 'payment_intent.succeeded', { id, amount_received: amountCents });
        return { ...pi };
      });
    },
    cancel(now, id) {
      const pi = settle(now, S.intents[id]);
      if (!pi) return { status: 'canceled' };
      if (['requires_capture', 'requires_action', 'processing'].includes(pi.status)) { pi.status = 'canceled'; pi.capturable = 0; emit(now, 'payment_intent.canceled', { id }); }
      return { ...pi };
    },
    refund(now, id, amountCents, idemKey) {
      return once(idemKey, () => {
        const pi = settle(now, S.intents[id]);
        if (!pi || pi.status !== 'succeeded') return { error: 'not_refundable' };
        if (pi.refunded + amountCents > pi.captured) return { error: 'amount_too_large' };
        pi.refunded += amountCents;
        const rid = uid('re_sim');
        S.refunds[rid] = { id: rid, intent: id, amountCents, status: 'succeeded' };
        move(now, -amountCents, 'reembolso', rid);
        emit(now, 'charge.refunded', { id, refund: rid, amount: amountCents });
        return { id: rid, status: 'succeeded' };
      });
    },
    payout(now, { amountCents, ibanLast4, method, idemKey }) {
      return once(idemKey, () => {
        const id = uid('po_sim');
        S.payouts[id] = { id, amountCents, status: 'pending', method, fail: ibanLast4 === '0002' };
        move(now, -amountCents, 'transferencia', id);
        emit(now, S.payouts[id].fail ? 'payout.failed' : 'payout.paid', { id, amount: amountCents }, method === 'instant' ? 30 * 60000 : 3 * 86400000);
        return { id, status: 'pending' };
      });
    },
    // El banco devuelve una transferencia fallida: el dinero vuelve a la cuenta del proveedor.
    payoutReturned(now, id) {
      const po = S.payouts[id];
      if (po && po.status !== 'returned') { po.status = 'returned'; move(now, po.amountCents, 'transferencia_devuelta', id); }
    },
    dispute(now, id, amountCents) {
      emit(now, 'charge.dispute.created', { id, amount: amountCents });
    },
  };
}

// Entrega los eventos simulados cuya hora ha llegado. Devuelve los eventos entregados.
export function dueSimEvents(db, now) {
  return (db.simEvents || []).filter((e) => !e.delivered && e.deliverAt <= now);
}
