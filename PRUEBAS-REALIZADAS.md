# Pruebas realizadas

> **Última ejecución: 23/12/2026.** `npm test` 185/185 · `npm run organizar` 40/40 (dos cuentas, 390 y 320 px). El resto de recorridos y sus resultados están en ESTADO-DEL-PROYECTO.md. Los 15 casos de chat y calendario, uno a uno, en PLAN-CHAT-Y-CALENDARIO.md. Lo que sigue es la primera etapa (21/12).

Todas las pruebas de esta lista **se han ejecutado de verdad** contra el servidor HTTP real con una base de datos temporal (`npm test`), o en un navegador Chromium (`node scripts/e2e.mjs`). Ninguna se ha dado por buena solo con leer el código.

- Salida completa de la última ejecución: [`docs/evidencias/npm-test.txt`](docs/evidencias/npm-test.txt). Resultado: **26 de 26 correctas** (21/12/2026).
- Recorrido en el navegador: **18 de 18** con servidor (`--capturas`) y **18 de 18** en la versión web sin servidor (`--web`). Capturas en `docs/capturas/`.
- Sin desbordamiento horizontal a 320, 360, 390 y 430 px, y con el teclado abierto (Enviar sigue visible): pasos del e2e.

## Las 24 pruebas obligatorias

| # | Prueba | Resultado | Dónde |
|---|---|---|---|
| 1 | Registro de cliente con verificación y acceso | ✅ Con cuenta nueva y código real de un solo uso | `plataforma` P1 |
| 2 | Registro de profesional, perfil, tarifa y publicación | ✅ Cuenta nueva por teléfono. La cuenta de cobro es **simulada** (falta Stripe) | P2 |
| 3 | La clienta encuentra a la nueva profesional desde otro navegador | ✅ Sin sesión y con otra cuenta | P3 |
| 4 | Conversación: la profesional recibe el mensaje | ✅ Mensaje sin leer en su bandeja | P4–P5 |
| 5 | La profesional responde y envía una propuesta | ✅ | P4–P5 |
| 6 | Visita de 1 h a 18 €/h = 18 € sin gastos | ✅ 1800 céntimos | P4–P5, P6, escenario A |
| 7 | Aceptar y que las dos agendas se actualicen | ✅ | P6–P7 |
| 8 | Martes y jueves, 2 h, 4 semanas, 16 €/h → 8 visitas, 16 h, 32 €, 64 €/semana, 256 € | ✅ | escenario B, e2e B1 |
| 9 | Solo puede 7 de 8 → identifica la fecha y ofrece una alternativa | ✅ «7 de 8 fechas», alternativa a las 11:00 | escenario B, e2e B2–B3 |
| 10 | Dos clientes, el mismo horario: solo uno lo consigue | ✅ 200 / 409 | escenario E, P10 |
| 11 | Cambiar una visita sin tocar las demás | ✅ | escenario H |
| 12 | Cancelar con la política (gratis con antelación; 50 % con menos de 24 h) | ✅ 0 € y 16 € | escenario H |
| 13 | Ampliación de 30 min: 32 → 40 € si se acepta y 32 € si se rechaza | ✅ (y no se ofrece si choca con otra visita) | escenario D |
| 14 | Pago en el entorno de pruebas del proveedor | ⚠️ Solo con el **proveedor simulado** (retención, cobro, fallo, requiere acción). Stripe en modo de pruebas: **no ejecutado**, falta la clave | escenarios A, E2 |
| 15 | Corte de conexión durante el pago: sin cobro duplicado | ✅ Con el simulado: claves idempotentes y eventos repetidos del proveedor | escenario E (Stripe: claves idempotentes en `tests/stripe.test.js`) |
| 16 | Servicio completado con justificante | ✅ PDF «Recibo de prueba · Sin valor fiscal» | escenario A |
| 17 | Valoración que actualiza la reputación | ✅ Una por visita | escenario A |
| 18 | Volver a contratar a la misma persona | ✅ | escenario H |
| 19 | Pausar el perfil: deja de salir en las búsquedas | ✅ Y vuelve al reactivarlo | P19 |
| 20 | Recuperar el acceso desde otro dispositivo | ✅ Dos sesiones y cierre remoto de la antigua | P20 |
| 21 | Acceso a información privada de otra cuenta, denegado | ✅ 403/404/401 | P21 |
| 22 | Incidencia gestionada desde el panel | ✅ Con roles: finanzas no puede, administración sí | P22 |
| 23 | Distintos dispositivos y tamaños | ✅ 320–430 px, teclado y escritorio (capturas) | e2e |
| 24 | Reiniciar el servidor y que todo siga ahí | ✅ Incluida la sesión | P24 |

## Otras pruebas
- Producción: base vacía, sin rutas de demo y sin código universal; sin proveedor de envío, el registro responde 503 y lo explica (`tests/produccion.test.js`).
- Stripe sin red: codificación de parámetros, firma de webhooks (válida, falsa, caducada, cuerpo manipulado), clave idempotente y rechazo de claves reales fuera de producción (`tests/stripe.test.js`).
- Chat: detección de teléfonos (también escritos con palabras o con prefijo +34), correos («arroba … punto»), enlaces, y sin falsos positivos con metros, fechas o códigos postales (comprobación manual registrada en la sesión).
- Contraseñas y tokens: el código y el token no aparecen en claro en la base (P1).

## Pendiente de probar
- Envío real de correo y SMS (faltan las claves).
- Stripe en modo de pruebas de principio a fin (falta la clave y conectar el flujo).
- Imagen Docker (no hay Docker en el entorno de desarrollo).
- Notificaciones push.
- Cambio de contacto y respuesta a opiniones: sin prueba automática.


## 22-12-2026 · Qué hacer cada día
- `tests/tareas.test.js`: sin plan se ve lo reservado; plan por día y «Siempre»; «Empieza por» primero; no puede estar en hacer y no hace falta; precio intacto; aviso a quien limpia; versión antigua → 409; solo el hogar edita (403); preparar una visita no cambia las demás y se puede deshacer; casillas solo durante la visita y solo quien limpia; al terminar, lo no marcado queda pendiente.
- `npm run tareas` (pasos 141–146, a 320 y 390 px): de «Con Sara» al plan; elegir tareas, «Empieza por» se rehace, cambiar de día no pierde lo escrito, un solo botón principal; guardar y volver; tarjeta en la visita y «Preparar esta visita»; Sara marca casillas y se mantienen al recargar; cierre con lo marcado hecho y el resto pendiente.
- `tests/resumen.test.js`: una visita pagada, una pendiente de confirmar y una programada en dos viviendas; el hogar ve totales con gestión y la profesional lo que recibe; separa por vivienda; la tarjeta de «Mi hogar» coincide con el resumen; 403 para un hogar que pide el de profesional, 400 con un mes no válido, 401 sin sesión.
- `npm run tareas` pasos 147 (resumen desde Mi hogar) y 148 (guía de alta: avisos, enlace oficial, sin casillas de «hecho»), a 320 y 390 px: 16/16.

## 23-12-2026 · Acuerdos, ausencias, varias viviendas y recordatorios
- `tests/acuerdo.test.js` (6) y `npm run acuerdo` (pasos 149–153).
- `tests/ausencias.test.js` (5) y `npm run ausencias` (154–158): sin cobro, motivo privado, un aviso por casa, el hogar decide, no se crea ninguna reserva sola, volver antes recupera el horario, pausa del hogar por fechas y casas.
- `tests/recordatorios.test.js` (6) y `npm run casas` (159–165): tareas por casa, casa ajena (404) o fuera de zona (409), recordatorios una sola vez, continuidad con una fecha que no puede y aceptación obligatoria.
- Fallos encontrados y corregidos: las propuestas del chat iban siempre a la primera casa guardada; «Sin fecha final» prometía preguntar y no lo hacía; «No puedo ir» prometía alternativas que no existían.

## 23-12-2026 · Dirección exacta, efectivo y menos texto
- `tests/efectivo.test.js` (5) y `npm run efectivo` (166–171, a 320 y 390 px): local con dirección y código postal, dirección y mapa al confirmar, acceso solo el día antes, un paso cada vez, efectivo anotado y confirmado sin tocar la tarjeta ni el saldo, y la misma flecha en todos los desplegables.
- Encontrado y corregido: fechas sin mes («Martes 5»), botón cortado en la página para profesionales, próxima visita repetida en «Mis visitas».
