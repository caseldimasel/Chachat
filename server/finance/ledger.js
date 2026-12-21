// Libro contable de partida doble. Cada movimiento económico es una transacción con
// apuntes que suman cero (debe positivo, haber negativo). Nunca se edita ni se borra
// un apunte: las correcciones se hacen con transacciones compensatorias.
//
// Cuentas:
//   cash:provider            fondos en la cuenta del proveedor de pagos (activo)
//   client:<uid>             importes autorizados/cobrados a un cliente (memoria)
//   pro:<uid>:pending        ganado, pendiente del periodo de seguridad
//   pro:<uid>:held           retenido por una incidencia
//   pro:<uid>:available      disponible para retirar
//   pro:<uid>:in_transit     retirada solicitada, aún no confirmada por el banco
//   pro:<uid>:receivable     saldo negativo (devolución tras haber transferido)
//   rev:client_fee | rev:commission | rev:acquisition | rev:payout_fee | rev:cancellation
//   exp:promotions           descuentos financiados por Chachat
//   tax:payable              impuestos repercutidos (si la tarifa los aplica)
//   payout:bank              dinero que ya salió hacia el banco de la profesional
import { uid } from '../uid.js';

export function post(db, { key, at, kind, memo = '', refs = {}, lines }) {
  db.ledger = db.ledger || [];
  db.ledgerKeys = db.ledgerKeys || {};
  if (key && db.ledgerKeys[key]) return { duplicate: true, txId: db.ledgerKeys[key] };
  const clean = lines.filter((l) => l.cents);
  const sum = clean.reduce((a, l) => a + l.cents, 0);
  if (sum !== 0) throw new Error(`Transacción descuadrada (${sum}) en ${kind}`);
  if (clean.some((l) => !Number.isInteger(l.cents))) throw new Error('Los importes deben ser céntimos enteros');
  const txId = uid('tx');
  for (const l of clean) db.ledger.push({ id: uid('le'), txId, at, kind, account: l.account, cents: l.cents, memo, refs });
  if (key) db.ledgerKeys[key] = txId;
  return { duplicate: false, txId };
}

// Saldo de una cuenta en su sentido natural: activos en debe, pasivos e ingresos en haber.
export function balance(db, account, { asOf = Infinity } = {}) {
  let s = 0;
  for (const e of db.ledger || []) if (e.account === account && e.at <= asOf) s += e.cents;
  return account.startsWith('cash:') || account.startsWith('exp:') || account.endsWith(':receivable') || account === 'payout:bank' ? s : -s;
}

export function proBalances(db, userId) {
  const a = (k) => balance(db, `pro:${userId}:${k}`);
  const out = { pending: a('pending'), held: a('held'), available: a('available'), inTransit: a('in_transit'), receivable: a('receivable') };
  out.withdrawable = Math.max(0, out.available - out.receivable);
  return out;
}

export function sumBy(db, prefix, { from = -Infinity, to = Infinity, filter } = {}) {
  let s = 0;
  for (const e of db.ledger || []) if (e.account.startsWith(prefix) && e.at >= from && e.at < to && (!filter || filter(e))) s += e.cents;
  return s;
}

// Comprueba la coherencia interna y contra los registros de pagos y retiradas.
export function reconcile(db) {
  const issues = [];
  const txs = {};
  for (const e of db.ledger || []) txs[e.txId] = (txs[e.txId] || 0) + e.cents;
  for (const [tx, s] of Object.entries(txs)) if (s !== 0) issues.push({ kind: 'descuadre', tx, cents: s });
  // Dinero neto recibido por el proveedor según pagos = cobrado − devuelto.
  const net = (db.payments || []).reduce((a, p) => a + (p.capturedCents || 0) - (p.refundedCents || 0), 0);
  const paidOut = (db.withdrawals || []).filter((w) => w.status === 'confirmada' || w.status === 'enviada').reduce((a, w) => a + w.netCents, 0);
  const cash = balance(db, 'cash:provider');
  const expected = net - paidOut;
  if (cash !== expected) issues.push({ kind: 'caja', expected, ledger: cash, diff: cash - expected });
  for (const p of db.payments || []) {
    const captured = (db.ledger || []).filter((e) => e.refs.paymentId === p.id && e.account === 'cash:provider').reduce((a, e) => a + e.cents, 0);
    const exp2 = (p.capturedCents || 0) - (p.refundedCents || 0);
    if (captured !== exp2) issues.push({ kind: 'pago', ref: p.ref, expected: exp2, ledger: captured });
    if ((p.refundedCents || 0) > (p.capturedCents || 0)) issues.push({ kind: 'reembolso_excesivo', ref: p.ref });
  }
  for (const w of db.withdrawals || []) {
    const n = (db.withdrawals || []).filter((x) => x.idemKey && x.idemKey === w.idemKey).length;
    if (n > 1) issues.push({ kind: 'retirada_duplicada', ref: w.ref });
  }
  // Proveedor (simulado o real): sus movimientos registrados frente a los nuestros.
  const prov = db.providerLedger || [];
  const provNet = prov.reduce((a, m) => a + m.cents, 0);
  if (prov.length && provNet !== cash) issues.push({ kind: 'proveedor', provider: provNet, ledger: cash, diff: cash - provNet });
  return { ok: !issues.length, issues, cash, expected, providerNet: provNet, checkedAt: Date.now() };
}
