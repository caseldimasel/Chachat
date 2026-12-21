# Errores corregidos (rediseño del buscador, 21/12/2026)

1. **«Probar el {día}» no cambiaba la fecha.** En resultados sin huecos, la alternativa del día siguiente solo copiaba la hora y la búsqueda seguía en el mismo día. Ahora copia la fecha, o la franja si la búsqueda tenía margen.
2. **Precio semanal con «cada dos semanas».** La tarjeta decía «por semana» cuando las visitas eran quincenales. Ahora dice «cada dos semanas» y cuenta las visitas reales por semana cuando se eligió «martes o jueves».
3. **Texto técnico en la cápsula de resultados.** Una búsqueda con franja no tenía hora fija y habría mostrado `NaN:NaN`. La cápsula usa ahora `whenShort`, que resume franjas y fechas.
4. **Al editar una reserva podía guardarse una búsqueda sin concretar.** `syncBookingFromDraft` copiaba la búsqueda sin comprobarla. Ahora solo copia búsquedas concretas, y el servidor concreta cualquier búsqueda con margen que le llegue (`validateBooking`).
5. **El módulo de próxima visita no dejaba «Confirmar y pagar».** En una versión intermedia de este cambio la portada perdió ese atajo; lo detectó el recorrido A12 y está restaurado.
6. **Mensaje de código de acceso.** «El código no es correcto» pasa a «Ese código no coincide. Comprueba el último que has recibido.».

Errores abiertos: ver ERRORES-DETECTADOS.md → «Abiertos».
