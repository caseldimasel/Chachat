# Estado del proyecto

> **Para retomar en otra sesión**: lee este archivo, después AUDITORIA-CHACHAT.md y PLAN-DE-TRABAJO.md. Ejecuta `npm test` (117/117) antes de tocar nada. Para dejar `docs/evidencias/` como estaba después de las pruebas: `git checkout docs/evidencias`.

- **Última actualización**: 22-12-2026
- **Rama**: `claude/great-wright-lqehsy` (PR #1 contra `main`). GitHub Pages se despliega solo con cada envío a esta rama.
- **Fase actual**: 1 (estabilización), con los diez errores comunicados corregidos.
- **Siguiente tarea exacta**: Fase 4, paso 1. Modelo de datos de tareas en tres niveles (preferencias, habituales con rutinas por día, tareas de cada visita con prioridad) y la ruta `/visitas/:id/preparar` para el hogar. Ver PLAN-DE-TRABAJO.md.

## Hecho en esta etapa (comprobado)
| Cambio | Cómo se ha comprobado |
|---|---|
| Errores 02–05: navegación en GitHub Pages | Rastreador `npm run rutas`: 299 pantallas con cuatro cuentas, más clics y recargas en agenda y Mis casas. Falla con el código anterior |
| Error 06: un solo precio | `tests/precios-unicos.test.js` con 53,55 / 52,53 / 106,08 / 105,06 / 421,26 €, sin sesión y con sesión. Tarjeta y perfil vistos en el navegador |
| Error 07: precios públicos y niveles | Página `/precios`, ayuda y condiciones vistas en el navegador; E2E C2 comprueba que «Tu nivel» ya no aparece |
| Error 08: plazo de respuesta | Prueba: una solicitud el jueves a las 22:00 para el viernes a las 16:00 caduca el viernes a las 14:00 |
| Errores 09 y 10 | Revisión del código y rastreador; no hay prueba automática del texto del mapa con un solo resultado |
| Pausa y reanudación de series | `tests/pausa.test.js` y comprobación en el navegador |

## Resultados de la última ejecución
- `npm test`: 117 de 117.
- `node scripts/e2e.mjs`: 21 de 21.
- `node scripts/recorridos.mjs`: 11 de 11.
- `node scripts/movil-320.mjs`: todas las pantallas caben en 320 px.
- `RUTAS_MAX=80 node scripts/rutas-pages.mjs`: 299 pantallas sin errores.

## Qué es simulado
Pagos, verificación de identidad y de cuenta, correos y SMS, notificaciones push, mapa y tiempos de trayecto. Todo está señalado en pantalla. Ver BLOQUEOS-PRODUCCION.md.

## Documentos anteriores
ESTADO-CHACHAT.md, CONTINUAR.md, TAREAS-PENDIENTES.md y SEGUIMIENTO-POSTRESERVA.md recogen las etapas anteriores. Desde el 22-12 este archivo es la referencia.
