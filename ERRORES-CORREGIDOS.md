# Errores corregidos

## Chat y calendario (23/12/2026)
- **Una visita sin «Empezar» se quedaba abierta para siempre y no se cobraba.** Ahora se pregunta a las dos partes (D-30).
- **La forma de pago elegida en el chat se perdía** si antes había que poner la dirección o la tarjeta.
- **Una contrapropuesta y un cambio decían a qué hora era otra visita.** Ya no dicen nada de otras casas.
- **La reserva confirmada salía dos veces en el chat**, como tarjeta y como mensaje.
- **«Pendiente: CocinaPendiente: Baños»**, pegado al cerrar la visita. Ahora es una línea.
- **A 320 px**: el panel de horas se salía, las pestañas saltaban de línea, «Pagada» se pegaba al importe y la campana quedaba bajo su número.

# Rediseño del buscador (21/12/2026)

## Segunda parte (buscador, servicios y chat)
7. **El asistente de horas quedaba debajo del buscador** («#hsGo intercepts pointer events»). Se ha corregido la capa (`z-index` del buscador 70, paneles 80), y Escape ya no cierra el buscador si hay un panel abierto.
8. **La propuesta del profesional le nombraba con el nombre del cliente.** Los textos dependen ahora de quién la crea.
9. **«Crear propuesta» desde el menú del chat llamaba al panel sin el perfil**, y la consulta de disponibilidad fallaba. Ahora usa la misma acción que el botón.
10. **Se podían reservar tareas que la persona no ofrece.** La causa estaba en el servidor, que no lo validaba. Ahora `validateBooking` lo comprueba: 409 `task_not_offered`, y 400 para una tarea desconocida.
11. **«Puede 0 de 8 fechas»** se ha sustituido por «Puede venir si cambias la hora».
12. **«0 personas trabajan en…»** con filtros que dejan fuera a todos. El título se oculta y queda la explicación del filtro.
13. **Precio duplicado en el perfil.** Se ha eliminado el de la cabecera.
14. **Sin conexión, enviar un mensaje borraba la conversación de la pantalla** (recorrido 32). Causa: tras el fallo se repintaba la pantalla pidiendo la conversación al servidor, y esa petición también fallaba y mostraba «Algo no ha ido bien». Ahora repintar la misma pantalla sin conexión conserva lo que se ve (`render({ keep })` en `core.js`), la burbuja «No enviado» se añade sin pedir nada al servidor y «Reintentar» no se puede disparar dos veces a la vez.
15. **La solicitud no se actualizaba cuando la profesional respondía** (recorrido 35). Había que salir y volver. Ahora `/solicitudes/:id` y `/reservas/:id` consultan el estado cada 4 s mientras están abiertas y visibles, y se actualizan solas; si estás escribiendo en un campo, solo avisa.

1. **«Probar el {día}» no cambiaba la fecha.** En resultados sin huecos, la alternativa del día siguiente solo copiaba la hora y la búsqueda seguía en el mismo día. Ahora copia la fecha, o la franja si la búsqueda tenía margen.
2. **Precio semanal con «cada dos semanas».** La tarjeta decía «por semana» cuando las visitas eran quincenales. Ahora dice «cada dos semanas» y cuenta las visitas reales por semana cuando se eligió «martes o jueves».
3. **Texto técnico en la cápsula de resultados.** Una búsqueda con franja no tenía hora fija y habría mostrado `NaN:NaN`. La cápsula usa ahora `whenShort`, que resume franjas y fechas.
4. **Al editar una reserva podía guardarse una búsqueda sin concretar.** `syncBookingFromDraft` copiaba la búsqueda sin comprobarla. Ahora solo copia búsquedas concretas, y el servidor concreta cualquier búsqueda con margen que le llegue (`validateBooking`).
5. **El módulo de próxima visita no dejaba «Confirmar y pagar».** En una versión intermedia de este cambio la portada perdió ese atajo; lo detectó el recorrido A12 y está restaurado.
6. **Mensaje de código de acceso.** «El código no es correcto» pasa a «Ese código no coincide. Comprueba el último que has recibido.».

Errores abiertos: ver ERRORES-DETECTADOS.md → «Abiertos».
