# Configuración

## Ejecutar en local
```bash
npm start                         # http://localhost:3000, con datos de ejemplo y buzón de pruebas
CHACHAT_SEED=empty npm start      # base vacía sin ejemplos
npm test                          # pruebas contra el servidor real
node scripts/e2e.mjs --capturas   # recorrido en Chromium (arranca su propio servidor temporal)
node scripts/build-web.mjs        # versión web estática de pruebas (dist/) para GitHub Pages
```
En desarrollo los códigos de acceso **no se envían**: se escriben en `data/outbox.log` y en la consola, y la pantalla los muestra con la etiqueta «Modo de prueba».

## Compartir entre teléfonos (preparado, sin activar)
Un grupo privado: la dueña de una casa o un local y quien limpia, cada una con su teléfono y su cuenta. Nadie más entra sin un enlace. No hay búsqueda pública, tarjetas ni comisiones.

### Activarlo gratis en Cloudflare
1. En GitHub, fusiona el PR en `main`.
2. Crea una cuenta en cloudflare.com (plan gratuito).
3. **Workers & Pages → Create application → Import a repository** → `Chachat`. Rama de producción: `main`. Sin orden de compilación; la de despliegue es `npx wrangler deploy`. Pulsa **Save and Deploy**.
4. Abre la dirección que te da (`https://chachat.<tu-cuenta>.workers.dev`) y **crea tu cuenta en ese momento**: la primera que se crea es la que lleva el grupo. Después solo se entra con invitación.
5. **Invitar** → envía el enlace por WhatsApp. En el móvil, «Añadir a pantalla de inicio».

A partir de ahí, cada fusión en `main` actualiza la app; el trabajo en otras ramas no la toca.

- Los datos se piden en la **Unión Europea** (`ZONA: "eu"` en `wrangler.jsonc`). No se ha podido confirmar que el plan gratuito lo admita: si no, la app responderá «El servidor no responde» y habrá que decidir si se quita **antes** de meter datos. Cambiarla después abre una base de datos vacía.
- Límites gratuitos: 100.000 filas escritas al día. Un mensaje escribe 2.
- Cloudflare guarda 30 días de historial de la base de datos, pero todavía no hay una pantalla para volver atrás.

### Con Docker o Render
`Dockerfile` y `render.yaml`. Hay que guardar **entera** la carpeta `/data`: `db.json` y `media/` (fotos y audios). Detrás de un proxy, `TRUST_PROXY=1`.

### Si alguien olvida la clave
Quien lleva el grupo: Cuenta → Personas con cuenta → Clave nueva, y le manda el enlace. Si la olvida quien lleva el grupo: añade el secreto `CHACHAT_RECUPERAR` (16 caracteres o más, inventados) en el proveedor, abre `/clave/<ese texto>` y elige otra. Sirve una sola vez.

### Probarlo en este ordenador
```bash
npm run compartir                                              # dos teléfonos a la vez, 390 y 320 px
npx wrangler dev --var ZONA: --port 8791                       # el servidor de Cloudflare, en local
SERVIDOR=http://localhost:8791 npm run compartir               # y los dos teléfonos contra él
```

## Variables de entorno
| Variable | Obligatoria en producción | Para qué |
|---|---|---|
| `NODE_ENV=production` | Sí | Base vacía, sin rutas ni cuentas de demo, sin mostrar códigos |
| `PORT` | No (3000) | Puerto HTTP |
| `DB_FILE` | Sí (`/data/db.json`) | Archivo de datos en un disco persistente |
| `RESEND_API_KEY`, `MAIL_FROM` | No: sin ellas se entra con clave | Envío de códigos por correo (resend.com). `MAIL_FROM` con un dominio verificado, p. ej. `Chachat <acceso@chachat.es>` |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Recomendable | SMS (twilio.com). Número o remitente alfanumérico autorizado en España |
| `STRIPE_SECRET_KEY` | Sí, para cobrar | `sk_test_…` en pruebas. Fuera de producción el código rechaza las claves `sk_live_` |
| `STRIPE_WEBHOOK_SECRET` | Sí, para cobrar | `whsec_…` del endpoint `/api/payments/stripe-webhook` (pendiente de conectar) |
| `TRUST_PROXY=1` | Sí, detrás de un proxy (Render) | Para que el límite de intentos cuente por persona |
| `CHACHAT_RECUPERAR` | No | Recuperar la clave de quien lleva el grupo (una sola vez) |
| `CHACHAT_DEV_OUTBOX=1` | No | Fuerza el buzón de pruebas (nunca en producción real) |
| `CHACHAT_SEED=empty` | No | Desarrollo sin datos de ejemplo |
| `CHACHAT_DOMAIN` | No | Dominio propio para la versión estática (CNAME) |

Las claves **nunca** se escriben en el repositorio: se guardan en el panel del proveedor de alojamiento.

## El primer administrador
1. La persona se registra en la app con su correo.
2. Con el servidor **parado**: `DB_FILE=/data/db.json node scripts/admin.mjs staff persona@correo.es admin`
3. Al resto del equipo lo nombra desde el panel: Gestión → Equipo (roles: soporte, finanzas, administración).

## Copias y restauración
```bash
node scripts/admin.mjs backup                         # copia manual en data/backups/
node scripts/admin.mjs restore data/backups/<archivo> # guarda la actual y restaura
node scripts/admin.mjs info                           # esquema y recuentos
```
Además, el servidor hace una copia cada hora (se guardan las últimas 72) y otra antes de cada migración. **Recomendación**: copiar también `data/backups/` fuera del servidor cada día (almacenamiento del proveedor).

## Despliegue (preparado, no realizado)
- `Dockerfile`: imagen con Node 22, usuario sin privilegios, `/healthz` y datos en `/data`.
- `render.yaml`: servicio web con disco persistente de 1 GB. Las claves se introducen en el panel.
- Cualquier proveedor con Docker y disco persistente sirve: Render, Railway, Fly.io o un VPS.
- **No se despliega sin la autorización expresa de la empresa.**

## Ajustes de negocio
Se cambian en Gestión → Ajustes de negocio (solo administración), con un motivo que queda registrado: comisión, gastos de gestión, cancelación gratuita, cargo tardío, caducidad de solicitudes, plazo de reclamación y retención antes de pagar a la profesional. Los valores por defecto están en `public/shared/config.js`.
