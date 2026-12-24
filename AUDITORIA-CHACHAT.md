# Auditoría integral de Chachat

Fecha: 22-12-2026. Rama: `claude/great-wright-lqehsy`. La auditoría se ha hecho sobre el código y probando la web publicada (https://caseldimasel.github.io/Chachat/) con Playwright. No se ha deducido de la documentación anterior.

## Arquitectura (lo que hay de verdad)
- **Pila**: Node 22 sin dependencias de ejecución, módulos ES y un almacén JSON (`data/`). Servidor HTTP propio (`server/index.js`) con una API en un solo módulo (`server/api.js`, unas 170 rutas).
- **Interfaz**: JavaScript sin framework (`public/`). Enrutador propio (`public/core.js`), una pantalla por fichero en `public/screens/` y textos y reglas compartidos en `public/shared/`.
- **Web estática (GitHub Pages)**: `scripts/build-web.mjs` copia la interfaz y la API a `dist/`. En el navegador, `public/local.js` ejecuta la misma API sobre `localStorage`; la navegación usa almohadilla (`#/ruta`). **Consecuencia importante**: en GitHub Pages cada navegador tiene su propia base de datos. Hogar y profesional solo comparten datos dentro del mismo navegador (cambiando de cuenta de demostración). Para un uso real multiusuario hace falta el servidor (`render.yaml`, `Dockerfile`) con almacenamiento persistente. Ver BLOQUEOS-PRODUCCION.md.
- **Pagos**: proveedor simulado (`server/finance/provider.js`) con la misma forma que Stripe (preautorizar, capturar, anular, reembolsar y webhooks). Libro contable de doble entrada (`server/finance/ledger.js`) y tarifas versionadas con copia por reserva (`server/finance/tariffs.js`). Precios calculados en un solo motor en céntimos (`public/shared/pricing.js`).
- **Pruebas**: 117 pruebas de `node --test` (`tests/`), E2E de 21 pasos (`scripts/e2e.mjs`), 11 recorridos (`scripts/recorridos.mjs`), comprobación a 320 px (`scripts/movil-320.mjs`) y el rastreador de rutas de GitHub Pages (`scripts/rutas-pages.mjs`).

## Errores comunicados (sección 06)
| # | Error | ¿Seguía presente? | Causa raíz | Estado |
|---|---|---|---|---|
| 01 | /mi-hogar no existe | No: en la web publicada del 22-12 funciona. La pantalla se añadió el 21-12; la prueba del informe fue anterior al despliegue | — | Comprobado con el rastreador |
| 02 | Agenda semanal → página inexistente | Sí | Enlaces relativos `?vista=semana`: en modo `#` el navegador los resolvía contra `/Chachat/` y la app navegaba a `#/Chachat/?vista=semana` | Corregido: `routeOf()` único en `core.js`; prueba de clic y recarga |
| 03 | Agenda en lista | Sí | La misma | Corregido |
| 04 | Avanzar en el calendario | Sí | La misma (flechas con `?vista=dia&dia=`) | Corregido |
| 05 | Mis casas inutilizable | Sí | La misma (`?tipo=casa`, `?editar=`) | Corregido |
| 06 | Precios contradictorios (107,10 frente a 106,08; 428,40 frente a 421,26) | Sí | Cinco cálculos: tarjeta, perfil y barra sumaban cada visita como si fuera la primera (5 %); el resumen sumaba primera semana × días | Corregido: `planPrices()` en el servidor es la única fuente; prueba con el caso 17 €/h × 3 h × 8 |
| 07 | Página de precios con 5 % y cuatro niveles | Sí | `/precios` leía un porcentaje fijo; ayuda y condiciones describían niveles | Corregido: texto generado desde la tarifa vigente con el mismo motor; niveles retirados de la interfaz de usuarios |
| 08 | Plazo de 24 h mayor que el tiempo hasta la visita | Sí | `expiresAt = ahora + 24 h` sin mirar la fecha | Corregido: `answerBy()` termina antes del inicio, con un margen de hasta 2 h; el resumen dice hasta cuándo |
| 09 | Portada frente a resultados | Sí | La portada titulaba «Disponibles en X» una lista que solo filtra por zona | Corregido: «Trabajan en X», con aviso de que los días se comprueban en resultados |
| 10 | Mapa con un resultado pide deslizar | Sí | Texto y flechas sin condición | Corregido |

## Otros problemas encontrados en esta auditoría
- Las tarjetas sin plan de precios (guardados, vista previa del perfil) rompían la pantalla tras unificar los precios. Lo detectaron los recorridos y está corregido.
- La prueba financiera del profesional de prueba usaba los días 0–6, cuando en la app el domingo es el 7, y fallaba los días en que la fecha caía en domingo. Corregido el 22-12.
- Los niveles siguen existiendo en el esquema interno de tarifas y en la pantalla de administración (todos al 0 % en la hipótesis 2026). Se mantienen por compatibilidad con las reservas antiguas, que guardan su copia de la tarifa. Pendiente de limpieza interna (PLAN-DE-TRABAJO.md).
- El mapa es un esquema SVG propio, no cartografía real. Integrar un proveedor exige revisar costes, licencias y claves (BLOQUEOS-PRODUCCION.md).
- Hay una acción `editSearch` duplicada (home.js y search.js) desde antes; la segunda sustituye a la primera. No hay ningún fallo visible.

## Inventario por funcionalidad
Estados: 1 terminada y comprobada · 2 implementada, pendiente de pruebas · 3 parcial · 4 solo visual · 5 con errores reproducibles · 6 bloqueada por una integración externa · 7 pendiente de desarrollo · 8 pendiente de validación comercial o jurídica.

| Área | Estado | Notas y pruebas que lo comprueban |
|---|---|---|
| Registro y acceso con código (sin contraseña) | 1 / 6 | Correos y SMS en un buzón de pruebas (6). Pruebas de plataforma |
| Cambio entre modo hogar y modo profesional | 1 | Menús por modo; E2E |
| Perfil profesional, publicación y tareas con tarifas | 1 | Recorridos 21 y 22 |
| Buscador (dónde, cuándo, qué, duración estimada) | 1 | `buscador.test.js`, E2E A y B. «Prefiero contártelo» con interpretación automática: 7 |
| Resultados y perfil con precio único | 1 | `precios-unicos.test.js` |
| Calendario público del perfil (Fase A) | 1 | `disponibilidad.test.js`, `npm run calendario` |
| Mapa | 3 | Esquema SVG con agrupación y tarjeta; cartografía real: 6 |
| Chat y mensajes sugeridos editables | 1 | Recorridos 32 y 33; nunca se envían solos |
| Solicitud, aceptación, rechazo y contrapropuesta | 1 | Plataforma y finanzas |
| Series, cambios con alcance, pausa y reanudación | 1 | `pausa.test.js`, `escenarios24` |
| Cancelaciones y reembolsos | 1 / 8 | Política configurable, pendiente de aprobación (8) |
| Mi hogar (viviendas, ficha, persona habitual, gastos) | 3 | Varias viviendas sí; miembros autorizados con permisos: 7 |
| **Preparar la visita (tareas por visita, prioridades, nota)** | **7** | Solo hay tareas de la reserva y una «nota para el hogar» al terminar |
| Tareas habituales del hogar | 3 | `habitualTasks` en la ficha; sin rutinas por día ni copia a cada visita |
| Lista de tareas durante la visita | 7 | |
| Llegada, retraso y «No consigo entrar» | 2 | Eventos de visita existentes; faltan flujos guiados y pruebas E2E dedicadas |
| Profesional que no acude / revisión de ausencia | 3 | `cliente_ausente` e incidencias; falta el flujo del hogar «todavía no ha llegado» |
| Ampliación de tiempo | 1 | Propuesta, aceptación y caducidad sin aceptar solo |
| Terminar antes y corrección de horas olvidadas | 7 | |
| Pagos gestionados (preautorización, captura, recibos) | 1 / 6 | Proveedor simulado |
| Pagos en efectivo, externos o parciales en visitas de Chachat | 7 | Solo existe el cobro manual de casas externas |
| Ingresos y envíos a cuenta | 1 / 6 | Envíos simulados |
| Agenda (día, semana, mes, lista), bloqueos, vacaciones | 1 | `agenda.test.js` y rastreador de rutas |
| Mis casas y trabajos externos, invitación manual | 1 | `escenarios24` |
| Desplazamientos y propuesta de hora | 1 | Estimación por distancia, sin mapas (6) |
| Notificaciones con preferencias y horas de silencio | 2 | Notificaciones del sistema solo con la pestaña abierta; sin envío push real (6) |
| Reseñas verificadas y actualizables por serie | 1 | |
| Incidencias con estados y mensajes | 1 | |
| Administración, finanzas, conciliación y métricas | 1 | Métricas solo agregadas |
| Accesibilidad y 320 px | 2 | `movil-320`; falta una auditoría WCAG completa con lector de pantalla |
| Modelo laboral y documentos | 8 | RELACIONES-Y-LEGAL.md |
