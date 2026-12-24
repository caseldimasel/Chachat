# Buscador de Chachat

> **Actualización (21/12/2026, segunda parte).** Los tres desplegables de la portada se han sustituido por una **barra compacta** («¿Dónde necesitas ayuda?» / «Cualquier día · Cualquier horario»). La barra abre un **buscador a pantalla completa** (`.hso`, `openOverlay`):
> - **¿Dónde?** Viviendas guardadas, búsquedas recientes y zonas cercanas.
> - **¿Cuándo?** «Una vez», «Cada semana» o «Cada dos semanas», más «Todavía no tengo fecha».
> - **¿Qué necesitas?** Varias tareas a la vez, «Otras tareas», un contador de horas y «No sé cuántas horas necesito» (con «Ayúdame a calcularlo» o «Prefiero hablarlo con el profesional»).
>
> La barra inferior tiene «Borrar todo» (con Deshacer) y «Ver N profesionales» con el recuento real. Se puede buscar solo con la ubicación. Cerrar con la X o con el botón Atrás conserva el borrador; buscar nunca reserva. Con búsqueda hecha, la barra de la portada muestra el resumen. El resto del documento describe la lógica de fechas y franjas, que no ha cambiado.

La portada (`/buscar`, `public/screens/home.js`) abre con **«¿Quién te ayuda en casa?»** y un único buscador. El buscador tiene tres filas desplegables dentro de un contenedor blanco: **¿Dónde? · ¿Cuándo? · ¿Qué necesitas?**. Debajo hay un solo botón, que muestra el recuento real.

## Comportamiento general
- **Una fila abierta cada vez.** Cada fila es un `button` con `aria-expanded` y `aria-controls`. Su panel es una `region` con `aria-labelledby`.
- **Fila cerrada.** Muestra el resumen de lo elegido, por ejemplo «Chamberí, Madrid», «Viernes 25 de junio · A las 10:00» o «Limpieza habitual · 3 horas · De 10:00 a 13:00».
- **Avance automático.** Al terminar una fila se abre la siguiente que falta, y el foco pasa a su cabecera.
- **Sin recargas.** Solo se vuelve a pintar el buscador (`paintHS`), no la página entera, y el foco se conserva.
- **Nada preseleccionado.** La frecuencia y el tipo de limpieza empiezan vacíos. El borrador se guarda en `localStorage` (`ch.search`), así que si la persona vuelve encuentra lo que dejó.
- **Sin cambios por nuestra cuenta.** Nunca se cambian la fecha, la hora, la duración, la zona ni el presupuesto sin que la persona lo elija. Si algo no encaja, se explica y se ofrecen botones.

## ¿Dónde?
- Pregunta «¿Dónde necesitas la limpieza?» con la ayuda «Con el barrio o el código postal nos basta para empezar.». El campo dice «Ciudad, barrio o código postal».
- **Sugerencias mientras se escribe**, sin necesidad de tildes («chamberi» encuentra Chamberí). Vienen de `suggestPlaces`, que busca ciudades, municipios, barrios y códigos postales (28001–28055 → Madrid).
- **Sin texto escrito**, se muestran las casas guardadas (solo con sesión iniciada) y los 3 últimos lugares (`ch.recentPlaces`).
- **«Usar mi ubicación»** pide la ubicación solo al pulsar y elige el barrio de referencia más cercano. Si la persona deniega el permiso: «Puedes escribir tu barrio o código postal para continuar.». A más de 25 km de Madrid: «Todavía no tenemos profesionales en esta zona.».
- **Mensajes cuando no hay resultado:**
  - Lugar que no reconocemos: «No encontramos esa zona. Prueba a añadir el municipio o comprueba el código postal.»
  - Lugar reconocido sin cobertura (`SIN_COBERTURA` o un CP 28xxx fuera de nuestras zonas): «Todavía no tenemos profesionales en esta zona.»

## ¿Cuándo?
**«¿Con qué frecuencia necesitas ayuda?»** se responde con radios verticales con descripción:

| Opción | Borrador |
|---|---|
| Una sola vez | `freq: 'once'` |
| Cada semana | `freq: 'weekly'`, `interval: 1` |
| Cada dos semanas | `freq: 'weekly'`, `interval: 2` |
| Todavía no lo sé | `freq: 'none'`, `explore: true` (perfiles de la zona con su próxima franja libre) |

### Una sola vez
- **«¿Qué día te viene bien?»**
  - Hoy (se desactiva cuando ya no da tiempo), Mañana.
  - Este fin de semana: sábado y domingo; si ya es sábado, hoy y mañana.
  - Elegir otra fecha: calendario, hasta 90 días.
  - Tengo flexibilidad: los próximos 7 días.
- **«¿A qué hora te viene bien?»**
  - Por la mañana: 8:00–14:00.
  - Por la tarde: 14:00–20:00.
  - A una hora concreta: rejilla de 30 min, sin horas pasadas.
  - Tengo flexibilidad: «¿Entre qué horas podría venir?», con un desde y un hasta.
- Las franjas están en `FRANJAS` (`public/screens/search.js`).
- **La visita tiene que caber entera en la franja.** Con 2 h entre 9:00 y 13:00, la última hora de inicio es 11:00.

### Cada semana o cada dos semanas
1. **«¿Qué días quieres que venga?»** con los botones L M X J V S D y los atajos «De lunes a viernes», «Fines de semana» y «Me adapto a su disponibilidad».
   - «Me adapto» guarda lunes a viernes y pregunta «¿Cuántas veces por semana?».
2. **Si se eligen varios días:** «¿Quieres que venga los dos días o cualquiera de ellos?». Con más de dos días la pregunta es «…los N días o solo algunos?», y se elige cuántas visitas por semana. Esto se guarda como `weekly.anyOf = k`.
3. **«¿Cuándo quieres empezar?»**: Esta semana, La semana que viene o Elegir fecha.
4. **«¿Qué horario te viene bien?»**:
   - A la misma hora todos los días.
   - Distinto según el día (solo cuando vienen todos los días elegidos).
   - Tengo flexibilidad (franja).
   - Prefiero que me propongan horario (8:00–20:00).
5. **«¿Durante cuánto tiempo?»**: 4, 8 o 12 semanas, o Sin fecha final (bloques de 4 semanas).
6. **Resumen** (`resumenSemanal`), por ejemplo: «Martes y jueves, de 10:00 a 12:00. 2 visitas por semana. Primera visita el martes 8 de junio. 8 visitas durante las próximas cuatro semanas.». Debajo, el botón **Guardar horario**.

## ¿Qué necesitas?
- **«¿Qué tipo de limpieza necesitas?»**
  - Limpieza habitual. Tarea `habitual`.
  - Limpieza a fondo. Tarea `fondo`.
  - Limpieza de entrada o mudanza. Usa los perfiles que ofrecen `fondo`; el estimador la trata aparte.
  - Limpieza personalizada. Se marcan tareas. «Cristales» y «Orden» son servicios propios y filtran perfiles; el resto se guarda como prioridades para hablarlas.
  - No estoy seguro. Abre el asistente y mientras tanto busca limpieza habitual.
- **Plancha y colada no aparecen en el buscador.** Siguen existiendo como servicios del perfil profesional.
- **«¿Cuánto tiempo necesitas por visita?»** se elige con un control −/+ en pasos de 30 min (de 1 h a 8 h), con texto natural («2 horas y media»). Si ya hay hora de inicio, se muestra «De 10:00 a 13:00».
- **«¿No sabes cuántas horas necesitas?»** tiene dos botones: «Ayúdame a calcularlo» abre el asistente y «Prefiero preguntarlo por chat» explica que se puede preguntar desde el perfil.
- **Si la duración no cabe en la franja** (`whenIssue`), aparece este aviso y nada se cambia por nuestra cuenta:
  - «Has elegido 3 horas de limpieza, pero entre las 10:00 y las 12:00 solo hay 2 horas.»
  - **Ampliar horario** alarga la franja hasta que quepa.
  - **Cambiar duración** ajusta la duración a la franja.
- **«Añadir preferencias»**:
  - Quién pone los productos («Que los traiga la persona» filtra `products: profesional`).
  - Mascotas (filtra quien las acepta).
  - Presupuesto máximo por hora (`filters.maxRate`).
  - Qué es lo más importante: el orden de los resultados.
  - Una nota de hasta 300 caracteres, con el aviso de no escribir la dirección.

## Asistente «Vamos a calcularlo juntos»
- Se abre en un panel con el subtítulo «Cuéntanos un poco sobre tu casa y lo que quieres dejar hecho.».
- **Preguntas:**
  - tipo de vivienda;
  - tamaño (<50, 50–80, 80–120, 120–180, >180 m² o «No lo sé»);
  - dormitorios y baños;
  - tareas extra;
  - estado actual;
  - por dónde empezar.
- **Cálculo:** `estimar()` en `public/shared/estimator.js`. Todos los parámetros están en `ESTIMADOR`:
  1. Base por tamaño. Ya incluye los dormitorios y baños típicos de ese tamaño, así que solo suman los que haya de más; así no se cuentan dos veces.
  2. Factor por tipo de vivienda y por tipo de limpieza.
  3. Minutos por cada tarea extra. Cocina y baño ya están en la base.
  4. Factor por estado actual.
  5. Redondeo a 30 min, con un mínimo de 1 h y un máximo de 8 h.
- **Sin tamaño** («No lo sé») devuelve un **rango** («entre 2 y 4 horas»), no una cifra.
- **Resultado:** «Te recomendamos empezar con unas 3 horas.», con los motivos y la nota «Es una orientación… no un presupuesto». Los botones son «Elegir 3 horas», «Cambiar duración» y «Prefiero consultarlo por chat». La duración solo cambia si la persona pulsa «Elegir».

## Botón con recuento real
- **Etiquetas:**
  - «Ver 1 profesional disponible» o «Ver 12 profesionales disponibles».
  - «Ver perfiles en mi zona» con «Todavía no lo sé».
  - «Ver otras opciones» cuando nadie cubre la búsqueda, que lleva a las alternativas.
  - «Buscar profesionales» mientras falta algo.
- **Recuento seguro:** se hace con `POST /api/search` y una espera de 250 ms. Cada petición lleva un número de secuencia y se descartan las respuestas viejas, así que dos búsquedas seguidas no se pisan. **Nunca se muestra un 0 provisional**: mientras calcula, el botón conserva la etiqueta neutra.
- **Al pulsar sin haber terminado**, se abre la fila que falta y se dice qué falta en una región `role=status`.

## Búsquedas con margen (servidor)
- **Campos opcionales del `spec`** (`public/shared/schedule.js`):
  - `dates: [..]`: cualquiera de esas fechas, una visita.
  - `window: {from,to}`: la visita tiene que caber dentro.
  - `anyOf: k`: k visitas por semana entre `days`.
- **Funciones:**
  - `candidateSpecs(spec)` genera las variantes concretas, de la fecha y la hora más tempranas a las más tardías. Hay un tope de 160.
  - `expandSpec` de una búsqueda con margen usa la primera variante, que sirve para contar visitas.
- **Variante por perfil.** En `runSearch` y en `/api/profiles/:id/match`, `resolveSpecFor` elige para cada perfil la primera variante que puede cubrir entera (o la que más cubre). Primero hace un recuento barato y solo después el encaje completo. La tarjeta devuelve `spec` con esa variante concreta.
- **Del resultado a la reserva.** El enlace al perfil lleva `?spec=` y el botón «Solicitar visita» lleva `data-spec`, así que **la reserva usa la hora concreta que se ha enseñado**. La búsqueda guardada no cambia.
- **Si llega una solicitud con margen**, `validateBooking` la concreta igual, siempre dentro de lo que la persona eligió.

## Portada personal (un solo módulo)
Se muestra solo uno, por este orden de prioridad:
1. **Tu próxima limpieza**: Ver visita o Confirmar y pagar, y Escribir a {nombre}.
2. **«¿Seguimos con tu búsqueda?»**: Retomar búsqueda o Empezar otra.
3. **«¿Quieres que vuelva {nombre}?»**: Ver cuándo puede venir o Buscar a otra persona.

## Resultados
- **Titular:** «6 personas tienen libre tu horario», con un subtítulo que repite el día y la hora o el resumen semanal.
- **Sin fecha:** «N personas trabajan en {zona}».
- **Error técnico:** «No hemos podido comprobar los horarios. Tu búsqueda sigue aquí.» con el botón «Volver a buscar».
- **Sin conexión:** «Parece que has perdido la conexión. Hemos conservado tu búsqueda.»
- **Sin resultados**, se mantienen las alternativas de antes:
  - el día siguiente;
  - una hora más tarde, que con franja desplaza la franja;
  - un día menos;
  - el filtro que deja fuera a todos, con «Quitar filtro», que cubre también el presupuesto;
  - «Todavía no hay profesionales en esta zona».

## Lo que no hace
- No ordena ni filtra perfiles por género, edad, origen ni aspecto.
- No inventa disponibilidad: cada hueco se comprueba contra el horario, las visitas y la antelación de cada perfil.
