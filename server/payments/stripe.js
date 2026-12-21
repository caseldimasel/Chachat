// Cliente mínimo de Stripe (API REST, sin dependencias) para un marketplace con Stripe Connect.
// Modelo previsto (ver ARQUITECTURA.md → Pagos):
//   - Cliente: Customer + SetupIntent (la tarjeta la recoge Stripe.js; aquí nunca llega el número).
//   - Profesional: cuenta conectada Express + enlace de alta (identidad y cuenta bancaria los verifica Stripe).
//   - Cada visita: PaymentIntent con capture_method=manual (retención), off_session, application_fee_amount
//     (comisión) y transfer_data.destination (cuenta de la profesional). Se captura al terminar por el
//     tiempo real (amount_to_capture ≤ retenido) o se cancela si la visita no se hace.
//   - Reembolsos totales o parciales con Refund. Todas las escrituras llevan Idempotency-Key.
//   - Webhooks firmados (Stripe-Signature, HMAC-SHA256) para confirmar estados de forma asíncrona.
// Estado: implementado y probado sin red (firma y codificación). PENDIENTE: clave de pruebas de Stripe
// para probar contra la API y conectar estas funciones al flujo de visitas (CONTINUAR.md).
import crypto from 'node:crypto';

const API = 'https://api.stripe.com/v1';
export const stripeConfigured = () => !!process.env.STRIPE_SECRET_KEY;
export const stripeTestMode = () => String(process.env.STRIPE_SECRET_KEY || '').startsWith('sk_test_');

// Codificación application/x-www-form-urlencoded con objetos anidados (a[b][c]=v), como espera Stripe.
export function formEncode(obj, prefix = '', out = new URLSearchParams()) {
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) v.forEach((x, i) => (typeof x === 'object' ? formEncode(x, `${key}[${i}]`, out) : out.append(`${key}[${i}]`, String(x))));
    else if (typeof v === 'object') formEncode(v, key, out);
    else out.append(key, String(v));
  }
  return out;
}

export async function stripe(method, path, params, { idempotencyKey, fetchImpl = fetch } = {}) {
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) throw Object.assign(new Error('Stripe no está configurado'), { code: 'not_configured' });
  if (process.env.NODE_ENV !== 'production' && !key.startsWith('sk_test_')) throw new Error('Fuera de producción solo se admiten claves de prueba de Stripe');
  const headers = { authorization: `Bearer ${key}`, 'stripe-version': '2024-06-20' };
  let url = API + path;
  let body;
  if (method === 'GET') { const q = formEncode(params).toString(); if (q) url += `?${q}`; }
  else { headers['content-type'] = 'application/x-www-form-urlencoded'; body = formEncode(params).toString(); if (idempotencyKey) headers['idempotency-key'] = idempotencyKey; }
  const r = await fetchImpl(url, { method, headers, body });
  const data = await r.json();
  if (!r.ok) throw Object.assign(new Error(data?.error?.message || `Stripe ${r.status}`), { status: r.status, stripe: data?.error });
  return data;
}

export const createCustomer = ({ userId, name }) => stripe('POST', '/customers', { name, metadata: { userId } }, { idempotencyKey: `cus:${userId}` });
export const createSetupIntent = ({ customer, userId }) => stripe('POST', '/setup_intents', { customer, usage: 'off_session', automatic_payment_methods: { enabled: true }, metadata: { userId } });
export const createConnectedAccount = ({ userId, email }) => stripe('POST', '/accounts', { type: 'express', country: 'ES', email, business_type: 'individual', capabilities: { transfers: { requested: true } }, metadata: { userId } }, { idempotencyKey: `acct:${userId}` });
export const accountLink = ({ account, returnUrl, refreshUrl }) => stripe('POST', '/account_links', { account, type: 'account_onboarding', return_url: returnUrl, refresh_url: refreshUrl });
// Retención antes de la visita.
export const authorizeVisit = ({ visitId, amountCents, feeCents, customer, paymentMethod, destination }) => stripe('POST', '/payment_intents', {
  amount: amountCents, currency: 'eur', customer, payment_method: paymentMethod, off_session: true, confirm: true, capture_method: 'manual',
  application_fee_amount: feeCents, transfer_data: { destination }, metadata: { visitId },
}, { idempotencyKey: `pi:${visitId}` });
// Cobro al terminar, por el tiempo real (nunca más de lo retenido).
export const captureVisit = ({ paymentIntent, amountCents, feeCents, visitId }) => stripe('POST', `/payment_intents/${paymentIntent}/capture`, { amount_to_capture: amountCents, application_fee_amount: feeCents }, { idempotencyKey: `cap:${visitId}:${amountCents}` });
export const cancelAuthorization = ({ paymentIntent, visitId }) => stripe('POST', `/payment_intents/${paymentIntent}/cancel`, {}, { idempotencyKey: `cancel:${visitId}` });
export const refund = ({ paymentIntent, amountCents, refundKey }) => stripe('POST', '/refunds', { payment_intent: paymentIntent, amount: amountCents, reverse_transfer: true, refund_application_fee: true }, { idempotencyKey: `re:${refundKey}` });

// Verificación de la cabecera Stripe-Signature: t=timestamp,v1=firma (HMAC-SHA256 de «t.cuerpo»).
export function verifyWebhook(rawBody, header, secret, { toleranceSec = 300, nowSec = Math.floor(Date.now() / 1000) } = {}) {
  const parts = Object.fromEntries(String(header || '').split(',').map((kv) => kv.split('=')).filter((x) => x.length === 2).map(([k, v]) => [k.trim(), v]));
  const sigs = String(header || '').split(',').filter((x) => x.startsWith('v1=')).map((x) => x.slice(3));
  const t = Number(parts.t);
  if (!t || !sigs.length) return { ok: false, reason: 'cabecera incompleta' };
  if (Math.abs(nowSec - t) > toleranceSec) return { ok: false, reason: 'fuera de plazo' };
  const expected = crypto.createHmac('sha256', secret).update(`${t}.${rawBody}`).digest('hex');
  const match = sigs.some((s) => s.length === expected.length && crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected)));
  return match ? { ok: true, event: JSON.parse(rawBody) } : { ok: false, reason: 'firma no válida' };
}
