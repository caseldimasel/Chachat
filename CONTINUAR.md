# Continuar desde aquí

> **Al empezar una sesión nueva**: lee este archivo, después ESTADO-CHACHAT.md, LANZAMIENTO.md y TAREAS-PENDIENTES.md. Ejecuta `npm test` (debe dar 26/26) antes de tocar nada.

## Estado actual (21/12/2026)
- Rama `claude/great-wright-lqehsy` con el PR #1 abierto contra `main`. La versión de pruebas está publicada en GitHub Pages: https://caseldimasel.github.io/Chachat/ (solo en el navegador; los datos se quedan en cada dispositivo).
- Funcionan en desarrollo, con cuentas nuevas e independientes:
  - registro y acceso con código real;
  - perfil profesional publicado y encontrado por otra cuenta;
  - chat, propuesta, solicitud, aceptación y agendas;
  - concurrencia, permisos, pausa, recuperación de acceso, incidencias en el panel, reinicio, eliminación de cuenta;
  - todo el flujo de reservas, cambios, cancelaciones, ampliaciones, recibos y opiniones.
- Bloqueado por dependencias externas: envío real de códigos (Resend/Twilio), pagos reales (Stripe) y servidor de producción.

## Última tarea completada
La auditoría y la base real:
- acceso con código de un solo uso, sesiones y dispositivos;
- roles del equipo, métricas, ajustes y consultas en el panel;
- bloqueo de datos de contacto en el chat;
- web pública y borradores legales;
- migraciones y copias de seguridad;
- cliente Stripe preparado;
- Dockerfile y render.yaml;
- 26 pruebas automáticas y 18 pasos del recorrido en el navegador, todos en verde.

## Archivos tocados en esta sesión
`server/auth.js`, `server/delivery.js`, `server/migrations.js` y `server/payments/stripe.js` son nuevos. Se modificaron `server/api.js`, `server/db.js`, `server/index.js` y `server/seed.js`. En el cliente, `public/screens/info.js` y `public/shared/legal.js` son nuevos, y se modificaron `public/screens/booking.js`, `public/screens/ops.js`, `public/screens/search.js`, `public/app.js`, `public/core.js`, `public/styles.css` y `public/shared/config.js`. Pruebas y scripts: `scripts/admin.mjs`, `tests/plataforma.test.js`, `tests/produccion.test.js` y `tests/stripe.test.js` son nuevos, y se modificaron `tests/scenarios.test.js` y `scripts/e2e.mjs`. Además, `Dockerfile`, `render.yaml`, los 8 documentos de seguimiento y `docs/WEBEL-ANALISIS.md`.

## Decisiones tomadas
- Acceso sin contraseña (código por correo o SMS). No hay códigos universales fuera de la versión de pruebas.
- Una cuenta sirve para los dos papeles. Solo pueden anunciarse personas particulares, no equipos.
- El cobro se hace por visita al terminar, por el tiempo real, con retención previa (Stripe Connect con captura manual).
- Hasta que hay una visita aceptada no se comparten datos de contacto en el chat.
- Se mantienen la base JSON y el proceso único para el lanzamiento; se pasará a PostgreSQL al escalar.
- Los vídeos siguen retirados (decisión anterior del usuario). Si se recuperan, hay que almacenarlos fuera de la base.
- La versión de GitHub Pages es la vista previa de pruebas; la real es el servidor.

## Próxima tarea exacta
**Conectar Stripe al flujo de visitas.** Pasos:
1. En `server/api.js`, crear `paymentsProvider()` que devuelva `'stripe'` si `stripeConfigured()` y `'simulado'` en caso contrario, y poner `CONFIG.payments.provider` y `realCharges`.
2. `POST /api/paymethods/setup`: crear el Customer (si no existe, guardar `user.stripeCustomerId`) y el SetupIntent, y devolver `client_secret`. En el cliente, cargar `https://js.stripe.com/v3` y montar el Payment Element en `/reservar/pago` y en `Cuenta → Pagos`. Al confirmar, guardar `payMethods` con `{ stripePm, brand, last4 }` (lo que devuelve Stripe, nunca el número).
3. `POST /api/pro/payout/onboard`: crear la cuenta Express (`user.stripeAccountId`) y el enlace de alta; el webhook `account.updated` con `charges_enabled`/`payouts_enabled` pone `verifications.payout='valida'` (y la identidad).
4. Sustituir `authorizeVisit`/`capture` por una cola: `tick` marca `pay.status='pendiente_proveedor'` y un trabajador asíncrono, solo en el servidor (`setInterval` en index.js), llama a `authorizeVisit`/`captureVisit` con sus claves idempotentes y actualiza el estado. Con el simulado se sigue como ahora.
5. `index.js`: pasar el cuerpo en crudo a `/api/payments/stripe-webhook`, verificarlo con `verifyWebhook`, deduplicar por `event.id` en `processedEvents` y gestionar `payment_intent.amount_capturable_updated|succeeded|payment_failed|canceled`, `charge.refunded` y `account.updated`.
6. Reembolsos del panel con `refund()`.
7. Pruebas: unitarias con un `fetchImpl` falso, y de principio a fin en modo test con la clave `sk_test_` (tarjetas 4242…, 4000 0025 0000 3155 con 3DS y 4000 0000 0000 9995 que falla).

## Comandos
```bash
npm test                                  # 26 pruebas
node scripts/e2e.mjs --capturas           # navegador con servidor (18 pasos)
node scripts/e2e.mjs --web                # navegador sin servidor (18 pasos)
node scripts/build-web.mjs                # dist/ para Pages (el flujo lo publica al hacer push)
PORT=3311 DB_FILE=/tmp/x/db.json node server/index.js
gh api -X POST repos/caseldimasel/Chachat/actions/workflows/pages.yml/dispatches -f ref=claude/great-wright-lqehsy
```

## Errores conocidos
Ver ERRORES-DETECTADOS.md → «Abiertos».
