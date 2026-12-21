# Pruebas de experiencia de usuario (buscador y textos)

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
