# Pruebas de Chachat

Solo figuran pruebas que existen y se ejecutan. Las de la sección 55 del encargo que aún no existen están en la tabla final como **pendientes**.

## Cómo ejecutarlas
| Orden | Qué comprueba | Resultado (24-12-2026) |
|---|---|---|
| `npm test` | 210 pruebas de API, economía y reglas | 210/210 |
| `npm run portada` | Entrada con el logo (dibujo, encaje con la cabecera, salto con un toque, una vez por sesión, movimiento reducido) y portada: categorías, precios, «Libre…», charla y seis anchos de 320 a 1280 px | 13/13 |
| `npm run compartir` | Dos teléfonos aislados contra un servidor real, en 390 y 320 px: invitar, semana, tareas, fotos, visita, pago, reinicio y todas las pantallas enlazadas | Todo correcto |
| `node scripts/organizar.mjs` | Los 15 recorridos de chat y calendario | 40/40 |
| `node scripts/e2e.mjs` | 21 pasos en el navegador: búsqueda, reserva, aceptación, agenda, saldo y calculadora | 21/21 |
| `node scripts/recorridos.mjs` | 11 recorridos: altas profesionales, tareas, chat sin conexión, teclado abierto, nombre largo | 11/11 |
| `node scripts/movil-320.mjs` | Que las pantallas principales caben en 320 px | Sin desbordes |
| `npm run calendario` | Calendario del perfil en 320 y 390 px: mes siguiente, día completo, 3 h, precio, martes y jueves con una fecha ocupada y llegada a la reserva | 14/14 |
| `npm run rutas` | Rastrea la web de GitHub Pages (con `#`) con cuatro cuentas y repite clics y recargas en agenda y Mis casas | 566 pantallas sin errores |

## Pruebas por fichero
| Fichero | Pruebas | Qué cubre |
|---|---|---|
| tests/compartir.test.js | 17 | Primera cuenta, invitaciones, quién ve qué, semana, horas, pagos confirmados por quien cobra, claves y personas sin acceso |
| tests/nube.test.js | 7 | Guardado por filas de Cloudflare: solo lo que cambia, vuelta atrás si falla, textos enormes, fotos aparte y la aplicación entera encima |
| tests/disponibilidad.test.js | 8 | Categorías de la portada; pruebas 131–145: estados del día, mes siguiente, 3 h seguidas, reserva directa, doble reserva, 7 de 8 con fecha resuelta, primer hueco, día libre y festivos, privacidad |
| tests/relacion.test.js | 6 | Semana pública con libre y ocupado sin revelar casas; Desplegables de horas sin saltar huecos ocupados; espacio de la relación igual para las dos personas y cerrado a terceros; aplazar y cancelar desde él; visitas habituales con pago semanal cobradas juntas el viernes una sola vez; pago semanal rechazado sin cargo y cobrado al cambiar la tarjeta |
| tests/precios-unicos.test.js | 5 | Caso obligatorio 17 €/h × 3 h × 8; misma cifra en resultados, perfil y presupuesto; tarifa pública; plazo de respuesta (error 08) |
| tests/finanzas.test.js | 29 | Preautorización, captura, cancelaciones, reembolsos, libro contable, retiradas, conciliación, idempotencia |
| tests/buscador.test.js | 17 | Búsqueda por tareas, duración, cobertura, alternativas |
| tests/servicios.test.js | 14 | Tarifas por tarea, nunca sumadas |
| tests/plataforma.test.js | 12 | Acceso, chat, solicitudes, reseñas, privacidad |
| tests/scenarios.test.js | 10 | Escenarios de negocio |
| tests/agenda.test.js | 8 | Agenda, bloqueos, desplazamientos |
| tests/economia.test.js | 7 | Motor de tarifas |
| tests/escenarios24.test.js | 7 | Los 24 escenarios post-reserva |
| tests/pausa.test.js | 4 | Pausar y reanudar series sin coste ni cobros |
| tests/stripe.test.js | 3 | Forma de la integración con Stripe (sin claves reales) |
| tests/produccion.test.js | 1 | Configuración de producción sin secretos |

## Sección 55 del encargo: pendientes
Sin prueba todavía, porque la funcionalidad no existe o está a medias (ver AUDITORIA-CHACHAT.md):
- Preparar la visita, tareas habituales con rutinas, tareas de una visita, prioridades, «visto», lista durante la visita (55: 39–56).
- Retraso con opciones, «Todavía no ha llegado», «No consigo entrar» guiado, terminar antes, corrección de horas (55: 61–68).
- Pagos en efectivo, externos y parciales con confirmación de la otra parte (55: 74–84).
- Miembros del hogar con permisos (55: 30–33).
- Vacaciones del hogar con opciones y sustitución temporal sin compartir accesos (55: 95–100).
