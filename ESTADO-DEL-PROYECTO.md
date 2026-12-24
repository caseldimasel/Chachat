# Estado del proyecto

> **Para retomar en otra sesión**: lee este archivo, después AUDITORIA-CHACHAT.md y PLAN-DE-TRABAJO.md. Ejecuta `npm test` (185/185) antes de tocar nada. Para dejar `docs/evidencias/` como estaba después de las pruebas: `git checkout docs/evidencias`.

- **Última actualización**: 23-12-2026
- **Rama**: `claude/great-wright-lqehsy` (PR #1 contra `main`). GitHub Pages se despliega solo con cada envío a esta rama.
- **Encargo vigente**: chat, calendario y organización de la semana (23-12). Progreso, situaciones y recorridos en [PLAN-CHAT-Y-CALENDARIO.md](PLAN-CHAT-Y-CALENDARIO.md). Antes: documento maestro (secciones 01–61) ampliado el 22-12 con la visión de la relación completa (secciones 01–44, fases A–K).
- **Fase actual**: fases 1–8 y 10 hechas con dinero de prueba; la 9 (contratación) solo prepara. Flujo acordado el 22-12: primero una visita para conoceros; si os gusta, la relación se organiza en «Con Sara».
- **Siguiente tarea exacta**: poner en marcha el servidor para que dos móviles compartan datos (B-01; necesita autorización) o entrada y salida de huéspedes en pisos turísticos. Bloques 1–6 de `docs/PROMPT-MAESTRO.md` hechos. El 7 (pagos reales y facturas) y el 8 (modo empresa) necesitan decisiones y cuentas externas: ver BLOQUEOS-PRODUCCION.md.

## Hecho en esta etapa (comprobado)
| Cambio | Cómo se ha comprobado |
|---|---|
| Errores 02–05: navegación en GitHub Pages | Rastreador `npm run rutas`: 299 pantallas con cuatro cuentas, más clics y recargas en agenda y Mis casas. Falla con el código anterior |
| Error 06: un solo precio | `tests/precios-unicos.test.js` con 53,55 / 52,53 / 106,08 / 105,06 / 421,26 €, sin sesión y con sesión. Tarjeta y perfil vistos en el navegador |
| Error 07: precios públicos y niveles | Página `/precios`, ayuda y condiciones vistas en el navegador; E2E C2 comprueba que «Tu nivel» ya no aparece |
| Error 08: plazo de respuesta | Prueba: una solicitud el jueves a las 22:00 para el viernes a las 16:00 caduca el viernes a las 14:00 |
| Errores 09 y 10 | Revisión del código y rastreador; no hay prueba automática del texto del mapa con un solo resultado |
| Fase A: calendario público en el perfil (estados de día, duración, horas por mañana y tarde, precio real, reserva directa, repetir horario con 7 de 8 y la fecha ocupada resuelta, primer hueco, festivos) | `tests/disponibilidad.test.js` (pruebas 131–145) y `npm run calendario` en 320 y 390 px: 10/10 |
| Horas con desplegables «Llegada» y «Salida» (todas las horas posibles, sin saltar huecos ocupados) y el perfil reserva solo una primera visita | `tests/relacion.test.js` (endpoint `/api/profiles/:id/day`) y `npm run calendario` |
| Espacio de la relación `/relacion/:id` («Con Sara» / «Casa de Jorge»): próxima visita, chat, aplazar y cancelar cada visita, visitas anteriores, «Organizar visitas habituales» (días, horas, desde cuándo, durante cuánto y forma de pago) | `tests/relacion.test.js` (acceso solo de las dos personas, misma visita en ambas cuentas, aplazar mantiene la original hasta aceptar) y `npm run calendario` en 320 y 390 px |
| Pago cada semana o cada mes con el proveedor simulado: cada visita se confirma, queda pendiente del periodo y se cobra el viernes (o el último día del mes) a las 20:00, una sola vez, con su pago y recibo; si falla, no se cobra nada, se avisa a las dos personas y se cobra al cambiar la tarjeta | `tests/relacion.test.js` |
| Calendario público por semanas: una barra por día con lo libre (rosa), lo ocupado (gris: visitas y casas fuera de Chachat, sin decir dónde) y lo no reservable; vista por meses aparte. Un solo botón «Reservar la primera visita» en la barra inferior y botones apilados con separación | `GET /api/profiles/:id/week` probado en `tests/relacion.test.js` (Mercedes, lunes 8:30–12:30 ocupado por otra casa de ejemplo) y `npm run calendario` (comprueba que el botón no se duplica al cambiar la hora) |
| «Qué hacer cada día»: plan de tareas por día de la semana en `/relacion/:id/tareas`, «Preparar esta visita» para una sola visita, tarjeta en la visita para los dos, casillas que quien limpia marca durante la visita y cierre con lo no marcado como pendiente | `tests/tareas.test.js` (5 pruebas) y `npm run tareas` (12/12 a 320 y 390 px, capturas revisadas) |
| Resumen del mes `/resumen` (hogar y profesional): pagado, pendiente, programado y horas, por persona y por vivienda; «Mi hogar» usa el mismo cálculo | `tests/resumen.test.js` y paso 147 de `npm run tareas`, capturas a 320 px |
| Guía de alta como empleada de hogar `/relacion/:id/alta` (solo informa y prepara; enlace a seg-social.es) | Paso 148 de `npm run tareas` (sin casillas de «hecho», avisos y enlace oficial) |
| «Lo que hemos acordado», otros acuerdos con aceptación, historial y horas del mes en PDF | `tests/acuerdo.test.js` y `npm run acuerdo` |
| Ausencias de quien limpia, visitas sin cubrir y «No vamos a estar» | `tests/ausencias.test.js` y `npm run ausencias` |
| Varias viviendas: tareas, visitas, resumen y propuestas por casa | `tests/recordatorios.test.js` y `npm run casas` |
| Recordatorios y «Seguir cuatro semanas más» | `tests/recordatorios.test.js` y `npm run casas` |
| Dirección exacta con «Cómo llegar», pago en efectivo confirmado por quien cobra, un solo estilo de desplegable y mucho menos texto | `tests/efectivo.test.js` y `npm run efectivo` |
| Chat para organizarse (compartir horas, semanas, repetir, aceptar parte, mover, dividir, juntar), agenda por casas, espacio compartido e imprevistos | `tests/organizar.test.js` y `npm run organizar` (dos cuentas, 390 y 320 px) |
| Pausa y reanudación de series | `tests/pausa.test.js` y comprobación en el navegador |

## Resultados de la última ejecución
Ejecutado el 23-12-2026:
- `npm test`: 185 de 185.
- `npm run organizar`: 40 de 40 (15 recorridos y 5 imprevistos, a 390 y 320 px).
- `npm run acuerdo`: 10 de 10. `npm run ausencias`: 10 de 10. `npm run casas`: 14 de 14. `npm run efectivo`: 12 de 12. `npm run tareas`: 16 de 16 (320 y 390 px).
- `npm run calendario`: 14 de 14. `npm run e2e`: 21 de 21. `npm run recorridos`: 11 de 11.
- `npm run movil-320`: todas las pantallas caben en 320 px.
- `npm run rutas`: 566 pantallas sin errores.

## Qué es simulado
Pagos, verificación de identidad y de cuenta, correos y SMS, notificaciones push, mapa y tiempos de trayecto. Todo está señalado en pantalla. Ver BLOQUEOS-PRODUCCION.md.

## Documentos anteriores
ESTADO-CHACHAT.md, CONTINUAR.md, TAREAS-PENDIENTES.md y SEGUIMIENTO-POSTRESERVA.md recogen las etapas anteriores. Desde el 22-12 este archivo es la referencia.
