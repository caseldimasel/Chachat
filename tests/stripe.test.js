// Integración con Stripe sin red: codificación de parámetros, claves idempotentes y firma de webhooks.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { formEncode, verifyWebhook, stripe } from '../server/payments/stripe.js';

test('codifica parámetros anidados como Stripe', () => {
  const q = formEncode({ amount: 3200, transfer_data: { destination: 'acct_1' }, metadata: { visitId: 'v1' }, list: ['a', 'b'] }).toString();
  assert.equal(decodeURIComponent(q), 'amount=3200&transfer_data[destination]=acct_1&metadata[visitId]=v1&list[0]=a&list[1]=b');
});
test('verifica la firma del webhook y rechaza firmas falsas o antiguas', () => {
  const secret = 'whsec_prueba', body = JSON.stringify({ id: 'evt_1', type: 'payment_intent.succeeded' }), t = 1_800_000_000;
  const sig = crypto.createHmac('sha256', secret).update(`${t}.${body}`).digest('hex');
  assert.equal(verifyWebhook(body, `t=${t},v1=${sig}`, secret, { nowSec: t + 10 }).ok, true);
  assert.equal(verifyWebhook(body, `t=${t},v1=${'0'.repeat(64)}`, secret, { nowSec: t }).ok, false);
  assert.equal(verifyWebhook(body, `t=${t},v1=${sig}`, secret, { nowSec: t + 3600 }).reason, 'fuera de plazo');
  assert.equal(verifyWebhook(body.replace('succeeded', 'failed'), `t=${t},v1=${sig}`, secret, { nowSec: t }).ok, false);
});
test('envía la clave idempotente y nunca acepta claves reales fuera de producción', async () => {
  process.env.STRIPE_SECRET_KEY = 'sk_live_x';
  await assert.rejects(stripe('POST', '/refunds', {}), /claves de prueba/);
  process.env.STRIPE_SECRET_KEY = 'sk_test_x';
  let seen;
  const fake = async (url, init) => { seen = { url, init }; return { ok: true, json: async () => ({ id: 'pi_1' }) }; };
  await stripe('POST', '/payment_intents', { amount: 1800 }, { idempotencyKey: 'pi:v1', fetchImpl: fake });
  assert.equal(seen.init.headers['idempotency-key'], 'pi:v1');
  assert.equal(seen.init.body, 'amount=1800');
  delete process.env.STRIPE_SECRET_KEY;
});
