# Estado del proyecto

> **Para retomar en otra sesión**: lee este archivo, después AUDITORIA-CHACHAT.md y PLAN-DE-TRABAJO.md. Ejecuta `npm test` (124/124) antes de tocar nada. Para dejar `docs/evidencias/` como estaba después de las pruebas: `git checkout docs/evidencias`.

- **Última actualización**: 22-12-2026
- **Rama**: `claude/great-wright-lqehsy` (PR #1 contra `main`). GitHub Pages se despliega solo con cada envío a esta rama.
- **Encargo vigente**: documento maestro (secciones 01–61) ampliado el 22-12 con la visión de la relación completa (secciones 01–44, fases A–K).
- **Fase actual**: A (calendario público) terminada y comprobada.
- **Siguiente tarea exacta**: Fase C/E. Espacio privado de cada relación («Con Carmen» / «Casa de Jaime») con próxima visita, chat y tareas por niveles; después «Preparar la visita». Ver PLAN-DE-TRABAJO.md.

## Hecho en esta etapa (comprobado)
| Cambio | Cómo se ha comprobado |
|---|---|
| Errores 02–05: navegación en GitHub Pages | Rastreador `npm run rutas`: 299 pantallas con cuatro cuentas, más clics y recargas en agenda y Mis casas. Falla con el código anterior |
| Error 06: un solo precio | `tests/precios-unicos.test.js` con 53,55 / 52,53 / 106,08 / 105,06 / 421,26 €, sin sesión y con sesión. Tarjeta y perfil vistos en el navegador |
| Error 07: precios públicos y niveles | Página `/precios`, ayuda y condiciones vistas en el navegador; E2E C2 comprueba que «Tu nivel» ya no aparece |
| Error 08: plazo de respuesta | Prueba: una solicitud el jueves a las 22:00 para el viernes a las 16:00 caduca el viernes a las 14:00 |
| Errores 09 y 10 | Revisión del código y rastreador; no hay prueba automática del texto del mapa con un solo resultado |
| Fase A: calendario público en el perfil (estados de día, duración, horas por mañana y tarde, precio real, reserva directa, repetir horario con 7 de 8 y la fecha ocupada resuelta, primer hueco, festivos) | `tests/disponibilidad.test.js` (pruebas 131–145) y `npm run calendario` en 320 y 390 px: 10/10 |
| Pausa y reanudación de series | `tests/pausa.test.js` y comprobación en el navegador |

## Resultados de la última ejecución
- `npm test`: 124 de 124.
- `npm run calendario`: 10 de 10 (320 y 390 px).
- `node scripts/e2e.mjs`: 21 de 21.
- `node scripts/recorridos.mjs`: 11 de 11.
- `node scripts/movil-320.mjs`: todas las pantallas caben en 320 px.
- `RUTAS_MAX=60 node scripts/rutas-pages.mjs`: 239 pantallas sin errores.

## Qué es simulado
Pagos, verificación de identidad y de cuenta, correos y SMS, notificaciones push, mapa y tiempos de trayecto. Todo está señalado en pantalla. Ver BLOQUEOS-PRODUCCION.md.

## Documentos anteriores
ESTADO-CHACHAT.md, CONTINUAR.md, TAREAS-PENDIENTES.md y SEGUIMIENTO-POSTRESERVA.md recogen las etapas anteriores. Desde el 22-12 este archivo es la referencia.
