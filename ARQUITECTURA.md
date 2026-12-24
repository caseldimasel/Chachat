# Arquitectura de Chachat

## Visión general
```
Navegador / PWA (public/)  ──HTTP JSON──▶  server/index.js (node:http, sin dependencias)
   app.js · core.js (router, UI)               └─ server/api.js  (rutas, permisos, dominio)
   screens/*.js (pantallas)                         ├─ auth.js         códigos, sesiones, hashes
   shared/*.js (config, tiempo, dinero,             ├─ availability.js disponibilidad y choques
      catálogo, calendario, textos legales)         ├─ migrations.js   esquema versionado
                                                    ├─ delivery.js     correo (Resend) y SMS (Twilio)
                                                    ├─ payments/stripe.js  Stripe Connect (preparado)
                                                    ├─ pdf.js          recibos
                                                    └─ db.js           almacén JSON atómico y copias
```
- **Una sola lógica**: `server/api.js` se ejecuta en el servidor y también, sin cambios, dentro del navegador en la versión de pruebas de GitHub Pages (`public/local.js`, datos en localStorage). La versión real es la del servidor.
- **Sin dependencias** de npm: Node 22 (`node:http`, `node:crypto`, `fetch`).

## Datos
- `data/db.json`: un documento con colecciones (`users`, `sessions`, `authCodes`, `profiles`, `homes`, `conversations`, `messages`, `requests`, `visits`, `changes`, `payMethods`, `payments`, `payouts`, `receipts`, `reviews`, `incidents`, `notifications`, `tickets`, `reports`, `audit`, `settings`, `idempotency`, `processedEvents`). El esquema completo está en `docs/ESQUEMA_DATOS.md`.
- **Atomicidad**: Node atiende las peticiones de una en una. Los manejadores que reservan huecos son síncronos, así que la comprobación de choque y la escritura no se pueden intercalar (pruebas E y P10). La escritura del archivo es atómica (archivo temporal + `rename`).
- **Migraciones**: `server/migrations.js`. Cada migración tiene un número, se aplica una sola vez al arrancar y antes se hace una copia. Para revertirla se restaura esa copia (`scripts/admin.mjs restore`).
- **Copias**: automáticas cada hora en `data/backups/` (se guardan las últimas 72) y manuales con `node scripts/admin.mjs backup`.
- **Límite conocido**: un solo proceso y la base entera en memoria. Sirve para el lanzamiento en Madrid (miles de usuarios). Para escalar: PostgreSQL con restricciones de unicidad por profesional y franja (exclusión de rangos), con la misma API. Es la siguiente evolución prevista.

## Seguridad
- Acceso sin contraseña con un código de 6 cifras aleatorio y equiprobable, guardado como SHA-256 de `contacto:código`. Caduca a los 10 min, admite 5 intentos, exige 30 s entre envíos y permite 5 envíos por hora.
- Sesiones con un token aleatorio de 256 bits, guardado como hash, de 60 días renovables, con dispositivo y última actividad. Se pueden cerrar en remoto.
- Permisos en el servidor en cada ruta (`needUser`, `needPro`, `needStaff(perm)`), con roles del equipo `admin`, `support` y `finance`. Las acciones sensibles quedan en `audit`.
- Privacidad: la dirección exacta solo la ve la profesional de una visita aceptada. Los mapas muestran puntos de barrio. Las fotos se guardan sin metadatos EXIF/GPS. El acceso de soporte a datos privados se justifica y queda registrado.
- Chat: se bloquean los datos de contacto hasta que hay una visita aceptada.

## Pagos (diseño de Stripe Connect)
1. **Cliente**: `Customer` + `SetupIntent`. La tarjeta se introduce en Stripe.js / Payment Element (js.stripe.com), así que el número nunca llega a Chachat.
2. **Profesional**: cuenta conectada **Express** (ES) con su enlace de alta. Stripe verifica la identidad y el IBAN, y esa es la insignia «Cobros configurados».
3. **Visita**: unas `authorizeBeforeHours` antes se crea un `PaymentIntent` con `capture_method=manual`, `off_session`, `application_fee_amount` (comisión) y `transfer_data.destination`. Clave idempotente `pi:<visitId>`.
4. **Al terminar**: `capture` con `amount_to_capture` = tiempo real (nunca más de lo retenido). Las ampliaciones aceptadas se suman con un segundo cobro o retención. Clave `cap:<visitId>:<importe>`.
5. **Cancelación**: anula la retención o cobra el porcentaje tardío. **Devolución**: `Refund` con `reverse_transfer` y `refund_application_fee`.
6. **Webhooks** firmados (`payment_intent.*`, `charge.refunded`, `account.updated`), deduplicados por `event.id` en `processedEvents`.
- Hoy el flujo usa `pmOutcome/authorizeVisit/capture` (simulados, en `api.js`). La sustitución pendiente está descrita en CONTINUAR.md.

## Frontend
- SPA sin framework. `route(pattern, view)` y `act(name, fn)` con `data-act`, `data-submit` y `data-change`. Rutas con `history` en el servidor y con `#` en la versión sin servidor.
- La identidad visual está en `public/styles.css`: rosa #DA1163 (un solo tono), DM Sans, márgenes de 20 px y botones de 52 px.
- PWA: `scripts/build-web.mjs` genera `dist/` (manifest y service worker con precarga y nombre de caché por hash).

## Web nativa o app nativa
| | PWA actual | App nativa futura |
|---|---|---|
| Instalación | Desde el navegador (Android completa; iOS con «Añadir a inicio») | Tiendas |
| Notificaciones push | Web Push (en iOS solo con la app instalada; pendiente de servidor VAPID) | APNs/FCM |
| Pagos | Stripe Payment Element en web | Stripe SDK nativo, Apple Pay y Google Pay más integrados |
| Cámara y fotos | Selector de archivos | Acceso nativo |
| Actualizaciones | Inmediatas | Revisión de las tiendas |
| Recomendación | Lanzar con la PWA; empaquetar con Capacitor cuando haya tracción | |
