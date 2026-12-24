// Envío de correos y SMS (solo servidor Node).
// Proveedores admitidos, por variables de entorno (ver CONFIGURACION.md):
//   Correo: RESEND_API_KEY + MAIL_FROM            → https://api.resend.com
//   SMS:    TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_FROM → https://api.twilio.com
// Sin proveedor:
//   - En desarrollo (NODE_ENV distinto de production) o con CHACHAT_DEV_OUTBOX=1, el mensaje se
//     escribe en data/outbox.log y en la consola, y la respuesta lo marca como «modo de prueba».
//   - En producción se devuelve null y la API responde que el canal no está disponible.
import fs from 'node:fs';
import path from 'node:path';

const env = (k) => process.env[k] || '';
export const providers = () => ({
  email: env('RESEND_API_KEY') && env('MAIL_FROM') ? 'resend' : null,
  phone: env('TWILIO_ACCOUNT_SID') && env('TWILIO_AUTH_TOKEN') && env('TWILIO_FROM') ? 'twilio' : null,
});
const testMode = () => env('CHACHAT_DEV_OUTBOX') === '1' || env('NODE_ENV') !== 'production';

export function createDelivery({ outboxFile } = {}) {
  return async function deliver(kind, to, { subject, text, code }) {
    const p = providers()[kind];
    if (p === 'resend') {
      const r = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: { authorization: `Bearer ${env('RESEND_API_KEY')}`, 'content-type': 'application/json' },
        body: JSON.stringify({ from: env('MAIL_FROM'), to: [to], subject, text }),
      });
      if (!r.ok) throw new Error(`Proveedor de correo: ${r.status}`);
      return { sent: true, channel: 'email' };
    }
    if (p === 'twilio') {
      const sid = env('TWILIO_ACCOUNT_SID');
      const r = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${encodeURIComponent(sid)}/Messages.json`, {
        method: 'POST',
        headers: { authorization: `Basic ${Buffer.from(`${sid}:${env('TWILIO_AUTH_TOKEN')}`).toString('base64')}`, 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ To: to, From: env('TWILIO_FROM'), Body: text }),
      });
      if (!r.ok) throw new Error(`Proveedor de SMS: ${r.status}`);
      return { sent: true, channel: 'phone' };
    }
    if (!testMode()) return null;
    const line = `${new Date().toISOString()} · ${kind} · ${to} · ${subject} · ${text}\n`;
    if (outboxFile) { fs.mkdirSync(path.dirname(outboxFile), { recursive: true }); fs.appendFileSync(outboxFile, line); }
    if (env('CHACHAT_QUIET') !== '1') console.log(`[buzón de pruebas] ${kind} a ${to}: ${text}`);
    return { test: true, code };
  };
}
