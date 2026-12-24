# Pruebas de experiencia de usuario (buscador y textos)

## Segunda parte: buscador, servicios y chat (21/12/2026)

**Automáticas.** `npm test` da **86 de 86**: hay 14 nuevas en `tests/servicios.test.js`, descritas en SERVICIOS-HOGAR.md. El recorrido `node scripts/e2e.mjs` da **21 de 21**, con A1 y A2 reescritas para la barra y el buscador a pantalla completa.

**Capturas en 8 anchuras.** Se tomaron a 320, 360, 375, 390, 393, 414, 430 y 768 px, en la portada, ¿Dónde?, ¿Cuándo?, ¿Qué necesitas?, resultados, filtros, perfil (arriba y en medio), el primer mensaje y Mensajes. Las 80 capturas dieron **0 px de desbordamiento horizontal**, **0 errores de JavaScript** y **ningún** `undefined`, `null`, `NaN`, `Invalid Date` ni `[object Object]`. Se revisaron a ojo las de 320, 390 y 768. Las fuentes de Google no cargan en este entorno, así que las capturas usan la fuente de reserva.

### Los 40 recorridos pedidos
✓ = ejecutado y superado · ◐ = ejecutado en parte · ✗ = no ejecutado. «e2e» = `scripts/e2e.mjs`; «recorridos» = `scripts/recorridos.mjs` (`npm run recorridos`, 11 de 11, cuentas nuevas creadas por la pantalla de acceso y un navegador independiente por persona); «manual» = scripts de Playwright de esta sesión que no están en el repositorio.

**Resultado: los 40 recorridos ejecutados y superados**; el 33 con el teclado emulado.

| # | Recorrido | Estado | Cómo |
|---|---|---|---|
| 01 | Busca sin registrarse | ✓ | e2e A1–A6 |
| 02 | Solo ubicación | ✓ | manual: «Ver 10 profesionales» → resultados |
| 03 | Limpieza puntual | ✓ | e2e A2–A3 |
| 04 | Limpieza y colada | ✓ | manual (limpieza + colada + plancha) y `servicios.test` |
| 05 | Solo plancha | ✓ | manual: el asistente solo pregunta por la plancha; `servicios.test` |
| 06 | Limpieza, orden, colada, plancha y sábanas | ✓ | API: nadie ofrece las cinco en la demo → 0 completos y 6 parciales que dicen qué falta |
| 07 | No sabe cuántas horas | ✓ | manual (asistente por tareas → «Usar») |
| 08 | Sin fecha | ✓ | manual: «Todavía no tengo fecha» → resultados que avisan de que no se comprobó la disponibilidad |
| 09 | Lunes a viernes | ✓ | `scenarios.test` C |
| 10 | Dos visitas semanales | ✓ | e2e B1 |
| 11 | Martes o jueves, una vez por semana | ✓ | `buscador.test` |
| 12 | Cada dos semanas | ✓ | `recorridos`: martes por la mañana cada dos semanas → «Próximas visitas» y resultados «cada dos semanas»; `buscador.test` |
| 13 | Cambia la ubicación tras elegir tareas | ✓ | manual: las tareas se conservan |
| 14 | Modifica una búsqueda | ✓ | e2e B2 |
| 15 | Vuelve desde el mapa | ✓ | `recorridos`: con Atrás del navegador y con «Lista», misma búsqueda |
| 16 | Vuelve desde un perfil | ✓ | manual |
| 17 | Escribe y se registra sin perder el mensaje | ✓ | e2e A7 |
| 18 | Usa el mensaje sugerido | ✓ | manual (captura) |
| 19 | Edita el mensaje sugerido | ✓ | manual (captura) |
| 20 | Recibe una propuesta | ✓ | `recorridos`: usa el mensaje propuesto, la profesional envía una propuesta y la clienta ve la tarjeta con el total y «Revisar y reservar»; `plataforma.test` P4–P5 |
| 21 | Profesional solo con limpieza | ✓ | `recorridos`: alta por la pantalla de acceso, «¿En qué puedes ayudar?» solo con limpieza, publicación |
| 22 | Profesional con limpieza, colada y plancha | ✓ | `recorridos`: ídem con tres tareas y la plancha a 19 €/h |
| 23 | Tarea no ofrecida | ✓ | `recorridos` (aparece como parcial «falta colada»; la solicitud da 409) y `servicios.test` |
| 24 | Tarifas distintas por tarea | ✓ | `recorridos`: limpieza 16 € + plancha 19 € → 19 €/h; `servicios.test` |
| 25 | Varias tareas sin duplicar el precio | ✓ | `recorridos`: 2 h → 39,90 € (no 35 €/h); `servicios.test` |
| 26 | Profesional acepta | ✓ | e2e A9 |
| 27 | Profesional propone un cambio | ✓ | `scenarios.test` C y H |
| 28 | Acepta una ampliación | ✓ | `scenarios.test` D |
| 29 | Rechaza una ampliación | ✓ | `scenarios.test` D; `finanzas.test` 18 |
| 30 | Cancela una visita | ✓ | `finanzas.test` 11; `scenarios.test` H |
| 31 | Modifica una reserva recurrente | ✓ | `scenarios.test` H |
| 32 | Chat sin conexión | ✓ | `recorridos`: la burbuja queda «No enviado» sin perder la conversación, reintentar sin conexión la conserva y al reconectar llega una sola copia (**fallaba: corregido**) |
| 33 | Mensajes largos con teclado abierto | ✓ (emulado) | `recorridos`: ventana de 390 × 420 px para simular el teclado; el cuadro crece hasta 140 px, el botón de enviar queda a la vista y la burbuja no se sale. **No probado en un móvil real.** |
| 34 | Nombres largos y sin fotos | ✓ | `recorridos` a 320 px: «María de los Dolores» sin foto (iniciales) en resultados, perfil y primer mensaje, 0 px de desbordamiento y sin imágenes rotas |
| 35 | Cambio de estado mientras se usa | ✓ | `recorridos`: la clienta mira su solicitud, la profesional acepta y la pantalla pasa sola a la reserva confirmada sin recargar (**no existía: añadido**) |
| 36 | Sin exactos y con alternativas | ✓ | `scenarios.test` B; manual |
| 37 | Sin ningún resultado | ✓ | manual: se explica el filtro y se propone ampliar el presupuesto sin cambiarlo |
| 38 | Dos dispositivos | ✓ | `plataforma.test` P3 y P20 |
| 39 | Recarga sin perder datos | ✓ | e2e A14; manual |
| 40 | De la búsqueda al pago de prueba, la opinión y la repetición | ✓ | e2e A1–A13 (pago simulado); `scenarios.test` A y H |


Ejecutadas el 21/12/2026 en este entorno. Solo se marca como superado lo que se ha ejecutado.

## Pruebas automáticas · `npm test` (72 de 72)
En `tests/buscador.test.js` hay 17 pruebas nuevas.

| Prueba | Resultado |
|---|---|
| Semanal martes y jueves durante 4 semanas → 8 visitas | ✓ |
| Martes **o** jueves, una vez por semana, 4 semanas → 4 visitas (dos variantes) | ✓ |
| Cada dos semanas con cambio de mes (22/06 → 06/07 → 20/07) | ✓ |
| Franja 9:00–13:00 con 2 h → última hora de inicio 11:00 | ✓ |
| Franja más corta que la duración → ninguna hora posible | ✓ |
| Varias fechas con franja: orden por fecha y hora; cuenta una sola visita | ✓ |
| Días alternativos con franja: variantes combinadas (3 horas × 2 días) | ✓ |
| Plurales («1 persona», «2 personas», «1 visita»…) y duraciones («1 hora y media») | ✓ |
| `NaN` nunca llega al texto | ✓ |
| Importes «1.250,75 €», «18,90 €», «32 €» | ✓ |
| Listas con «y» y con «o», `texto()` sin `undefined`/`null`/`NaN` | ✓ |
| Resumen semanal completo y con «cualquiera de ellos» | ✓ |
| Estimador: 50–80 m², habitual → 2 h | ✓ |
| Estimador: sin doble recuento de dormitorios y baños típicos | ✓ |
| Estimador: a fondo, extras y estado suben; sin tamaño → rango; tope 8 h; múltiplos de 30 min | ✓ |
| Servidor: «miércoles o viernes por la tarde» → Ana el viernes a las 16:00 (búsqueda y ficha) | ✓ |
| Servidor: «viernes por la mañana» → Ana no aparece | ✓ |
| Servidor: martes o jueves, una vez por semana → cada perfil con 1 día y 4 visitas | ✓ |
| Servidor: una solicitud con margen se guarda con la hora concreta de Ana (viernes, sin franja) | ✓ |

Además siguen pasando las 55 pruebas anteriores: escenarios, plataforma, producción, Stripe simulado y finanzas.

## Recorrido en el navegador · `scripts/e2e.mjs` (21 de 21, con servidor y sin servidor)
- **A1, portada:**
  - título «¿Quién te ayuda en casa?», subtítulo y los tres desplegables;
  - «Ofrecer mis servicios» y el lema en la banda;
  - ningún `undefined`, `NaN` ni `null` visible;
  - «¿Dónde?» abierto al empezar;
  - sin desbordamiento horizontal.
- **A2, búsqueda completa:**
  - «chamberi» sin tilde encuentra Chamberí;
  - tras elegir la zona se abre «¿Cuándo?»;
  - una vez, el viernes por calendario, a las 17:00;
  - limpieza habitual de 1 hora, con «De 17:00 a 18:00»;
  - el botón muestra «Ver N profesional(es) disponible(s)» con un número real.
- **A3, resultados:** «… libre tu horario», con Ana a 18,90 € por visita.
- **A4–A12 y B1–B9**, sin cambios: mapa, guardados, perfil, chat como invitada, solicitud, aceptación, visita, pago y recibo, recurrentes, panel profesional, soporte y finanzas.

## Comprobaciones manuales con capturas (Playwright, 390 × 844 y 1280 × 860)
- **Sugerencias:**
  - «getafe» → «Todavía no tenemos profesionales en esta zona.»
  - «xyzzy» → «No encontramos esa zona…»
- **Una vez, flexible y por la tarde:** el resumen y el botón «Ver 1 profesional disponible». En resultados, cada persona aparece con su hueco concreto (Diego el martes de 15:00 a 17:00, Ana el viernes de 16:00 a 18:00).
- **Duración más larga que la franja:** sale el aviso con «Ampliar horario» y «Cambiar duración», y «¿Cuándo?» indica «Revisa el horario».
- **Asistente:** 50–80 m² → «Te recomendamos empezar con unas 2 horas.». «Elegir» aplica la duración y actualiza el recuento.
- **Semanal martes o jueves, 9:00, 4 semanas:**
  - resumen «Martes o jueves, de 09:00 a 11:00. 1 visita por semana. Primera visita el martes 29 de diciembre o el jueves 31 de diciembre. 4 visitas durante las próximas cuatro semanas.»;
  - el perfil abre con la variante concreta («Puede venir tus 4 días»);
  - «Solicitar» lleva al acceso con esa variante guardada.

## No ejecutadas (y por qué)
- **Geolocalización real.** El navegador sin cabeza no tiene ubicación. Se probó el camino sin permiso solo leyendo el código; no se ejecutó.
- **Lector de pantalla real** (VoiceOver o TalkBack): no está disponible en este entorno.
- **Reserva completa con margen hasta el pago:** el recorrido A cubre la reserva con hora exacta. La concreción en servidor de una solicitud con margen tiene prueba de API (arriba), pero no recorrido de navegador hasta el pago.
- **Las 30 pruebas que enumera el encargo**: se ejecutaron las que dependen del código disponible. Las que piden los materiales que faltan (pantallas de referencia, textos oficiales v7) no se pueden ejecutar.
