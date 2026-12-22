# Estado del proyecto

> **Para retomar en otra sesión**: lee este archivo, después AUDITORIA-CHACHAT.md y PLAN-DE-TRABAJO.md. Ejecuta `npm test` (137/137) antes de tocar nada. Para dejar `docs/evidencias/` como estaba después de las pruebas: `git checkout docs/evidencias`.

- **Última actualización**: 22-12-2026
- **Rama**: `claude/great-wright-lqehsy` (PR #1 contra `main`). GitHub Pages se despliega solo con cada envío a esta rama.
- **Encargo vigente**: documento maestro (secciones 01–61) ampliado el 22-12 con la visión de la relación completa (secciones 01–44, fases A–K).
- **Fase actual**: A, C (primera parte) y G (pago semanal o mensual, simulado) comprobadas. Flujo acordado el 22-12: primero una visita para conoceros; si os gusta, la relación se organiza en «Con Sara».
- **Siguiente tarea exacta**: bloque 4 de `docs/PROMPT-MAESTRO.md`: «Lo que hemos acordado» con historial de cambios y registro de horas por mes; después vacaciones, ausencias y sustituciones (bloque 5).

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
| Pausa y reanudación de series | `tests/pausa.test.js` y comprobación en el navegador |

## Resultados de la última ejecución
- `npm test`: 130 de 130.
- `npm run calendario`: 14 de 14 (320 y 390 px).
- `node scripts/e2e.mjs`: 21 de 21.
- `node scripts/recorridos.mjs`: 11 de 11.
- `node scripts/movil-320.mjs`: todas las pantallas caben en 320 px.
- `RUTAS_MAX=60 node scripts/rutas-pages.mjs`: 238 pantallas sin errores.

## Qué es simulado
Pagos, verificación de identidad y de cuenta, correos y SMS, notificaciones push, mapa y tiempos de trayecto. Todo está señalado en pantalla. Ver BLOQUEOS-PRODUCCION.md.

## Documentos anteriores
ESTADO-CHACHAT.md, CONTINUAR.md, TAREAS-PENDIENTES.md y SEGUIMIENTO-POSTRESERVA.md recogen las etapas anteriores. Desde el 22-12 este archivo es la referencia.
