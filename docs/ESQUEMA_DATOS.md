# Esquema de datos

Persistencia en un único documento JSON (`data/db.json`), escrito de forma atómica (archivo temporal + renombrado) al final de cada petición. Node atiende cada petición de forma síncrona, así que cada operación de escritura es atómica respecto a las demás: dos aceptaciones del mismo hueco no pueden intercalarse. **En producción** este almacén debe sustituirse por una base de datos con transacciones y restricciones de unicidad (ver integraciones pendientes).

Convenciones:

- **Dinero en céntimos** (enteros). Una única regla de redondeo: `Math.round(tarifa × minutos / 60)` por visita (`public/shared/money.js`).
- **Duraciones y horas en minutos** desde medianoche. Una visita se guarda como **fecha local + minuto de inicio + duración**, en la zona `Europe/Madrid`; la hora de reloj se mantiene igual al cambiar el horario de verano (`localToMs` en `public/shared/time.js`).
- **Estados independientes** para solicitud, visita, pago, incidencia y transferencia; cada transición queda en `history`/`events`.
- Referencias legibles para soporte: `SOL-…`, `PAG-…`, `INC-…`, `CH-2026-000001`.

## Colecciones

| Colección | Campos principales | Notas |
|---|---|---|
| `users` | `id, name, contact, roles[client, pro, support], activeMode, marketing` | Una cuenta puede tener los dos modos; `activeMode` siempre visible |
| `sessions` | `token → userId` | |
| `profiles` | `id, userId, firstName, lastInitial, areas[], radiusKm, rateCents, minDurationMin, services[{taskId, rateCents, minDurationMin, materials, supplementCents, limits}], weekly{1..7: [[inicio, fin]]}, exceptions[{date, windows}], minNoticeHours, bufferMin, petsOk, products, acceptsSeries, acceptsStable, acceptsOneHour, experienceYears, languages, bio, howIWork, quote, photo, gallery[{id, src (data URL JPG/PNG), caption, at}] (máx. 6), example (perfil de ejemplo), verifications{contact, identity, payout, simulated}, references[], status(draft/published/paused/suspended)` | El perfil público nunca incluye `userId` ni contacto |
| `homes` | `id, userId, alias, kind, address, floor, zoneId, cp, lift, pets, products, notes, access` | Para la profesional: dirección desde que se confirma la visita y acceso desde 24 h antes; ambos hasta 12 h después |
| `payMethods` | `id, userId, last4, test` | Solo tarjetas de prueba |
| `conversations` / `messages` | `clientId, proUserId, profileId, blockedBy[], lastRead` / `convId, senderId, kind(text/proposal/system), text, clientMsgId, at` | `clientMsgId` evita duplicados al reintentar |
| `requests` | `id, ref, clientId, profileId, kind(single/series), spec, tasks, priorities, homeId, zoneId, payMethodId, versions[{v, slots[], totalCents, proTotalCents, by, note}], currentVersion, status(enviada/contrapropuesta/aceptada/rechazada/retirada/caducada), pendingWith, expiresAt, history[]` | Cada contrapropuesta crea una versión; aceptar exige la versión vigente |
| `visits` | `id, requestId, clientId, profileId, date, start, dur, status(confirmada/en_curso/pendiente_cierre/completada/cancelada), breakdown{rateCents, durMin, base, supplement, fee, discount, total, commission, proReceives}, paymentId, events[], extensions[], tasksDone[], cancel` | `breakdown` se versiona con la visita: un cambio de tarifa no altera lo pactado |
| `changes` | `requestId, visitIds[], proposedBy, items[{from, to, ok}], beforeCents, afterCents, status(pendiente/aceptado/rechazado/retirado/no_disponible)` | La cita original se mantiene hasta que se acepta |
| `payments` | `id, ref, visitId, userId, status(sin_iniciar/requiere_accion/autorizado/cobrado/fallido/anulado/reembolsado_parcial/reembolsado), checking, amountCents, authorizedCents, capturedCents, refundedCents, events[], receiptId` | Autorización 24 h antes; cobro al confirmar la clienta |
| `processedEvents` | ids de eventos del proveedor | Un evento repetido no se aplica dos veces |
| `idempotency` | `usuario:clave → id` | Doble toque en «Enviar solicitud» o «Confirmar y pagar» |
| `receipts` | `id, ref, paymentId, breakdown, extras[], totalCents, refunds[], issuer` | «Recibo de prueba · Sin valor fiscal» |
| `payouts` | `visitId, proUserId, amountCents, status(pendiente/disponible/enviada/confirmada/fallida), availableAt, adjustments[]` | Las devoluciones generan un ajuste visible en Ingresos |
| `reviews` | `profileId, unitKey(visit:… o request:…), stars, categories, text, tip, response, fictitious, verified, hidden` | Una opinión por visita puntual o por bloque recurrente |
| `incidents` | `ref, reporterId, visitId, reason, description, unsafe, status(abierta/en_revision/pendiente_info/resuelta), files[], messages[], history[], access[]` | Archivos JPG/PNG/PDF con límite de tamaño; se eliminan los metadatos EXIF/IPTC de los JPG |
| `continuity` | `ref, clientId, profileId, versions[{v, terms{startDate, days{1..7:{start,end}}, tasks, durationMonths, payCents, payUnit, flexible, notes}}], agreements{client, pro}, comments[], status(en_revision/pendiente_formalizacion), charges: 0` | Nunca genera cobros ni contratos |
| `blocks` | `profileId, date, start, end` | Huecos bloqueados por la profesional |
| `notifications` | `userId, text, link, kind(action/info), group, read` | Se agrupan por reserva |
| `reports`, `audit`, `blockedUsers` | Denuncias, registro de actuaciones de soporte (operador, motivo, resultado) y bloqueos | |
| `demo` | `offsetMs, refMonday` | Reloj de demo y lunes de referencia |

Campos que añade la organización desde el chat (sin colecciones nuevas):

- `conversations.skips{lunes: {by, at}}`: «Esta semana no».
- `messages.kind`: `availability` (guarda `from`–`to`, o `gaps[]` si ofrece un hueco concreto; las horas se calculan al mirar), `change`, `extension`, `term`, `audio`. La tarjeta guarda solo el identificador.
- `requests.payPlan`: `visita`, `semana`, `quincena` o `mes`.
- `changes.items[].to.extra` (dividir) y `items[].to.join` + `also` (juntar).
- `visits.joinedTo`: visita en la que se ha unido. `visits.needsYes`: cerrada sin marcar el inicio; solo se cobra si el hogar lo confirma.
- «Cómo os organizáis» es un acuerdo aceptado con `topic: 'organizacion'`.

## Compartir entre teléfonos (esquema 5)
- `links[]`: `clientId, profileId, homeId, rateCents, proHomeId?, endedAt?`. Pareja conectada: visitas directas, sin comisión.
- `invites[]`: `userId, side, homeId?, proHomeId?, rateCents, hash, expiresAt, usedAt?`. Solo se guarda la huella del enlace.
- `secrets{userId: {salt, hash}}`: huella con sal (scrypt), nunca la clave. `users[].owner`: quien puso en marcha el grupo.
- `requests.direct`, `visits.direct`, `visits.billing = 'directo'`: se paga fuera; `visits.cash` lleva quién lo dijo y quién lo confirmó.
- Fotos y audios: `blob:<id>` en el mensaje y el archivo aparte (`data/media/` o la tabla `media`).
- En Cloudflare (`server/filas.js`): tablas `col`, `item` y `media`; cada petición escribe solo las filas que cambian.

## Reglas de disponibilidad (`server/availability.js`)

Una fecha es válida si: la duración cumple el mínimo general y el del servicio; respeta la antelación mínima; cae dentro de una ventana semanal o de la excepción de ese día (las excepciones sustituyen al horario semanal); no choca con visitas activas ni bloqueos, contando el margen de desplazamiento; y la zona está cubierta (barrio propio o dentro del radio desde su punto público). Para cada fecha no válida se guarda el motivo y se busca la alternativa más cercana ese mismo día (máximo ±2 h).
