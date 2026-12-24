# Auditoría UX de Chachat (21/12/2026)

## Segunda auditoría (rediseño de buscador, servicios y chat)
Hallazgos y lo que se ha hecho:
1. **La portada tenía demasiados bloques antes de los perfiles.** Ahora hay cabecera, una barra y los perfiles justo debajo.
2. **Los tres desplegables obligaban a recorrer pantallas.** Ahora un buscador a pantalla completa con resumen de cada apartado; cerrar conserva el borrador.
3. **Solo se podía buscar «limpieza».** Ahora se puede elegir varias tareas, y quien ofrece una parte aparece aparte.
4. **Ejemplos de chat sobre el orden de las habitaciones** («empieza por el baño»). Se han quitado de la interfaz, las sugerencias y los datos de demostración.
5. **El chat parecía un formulario.** Ahora tiene burbujas, agrupación, una fila con la reserva y un compositor estándar.
6. **El primer mensaje en blanco frenaba.** Ahora se propone un mensaje con la búsqueda, que se puede usar, editar o sustituir. Nunca se envía solo.
7. **El perfil repetía el precio** (arriba a la derecha y en la línea de tarifa). Ahora aparece solo en la línea de tarifa.
8. **«0 personas trabajan en…»** aparecía cuando los filtros dejaban fuera a todo el mundo. Ahora se explica qué filtro lo provoca y cuánto habría que ampliar.
9. **Se podía pedir una tarea que la persona no ofrece.** El servidor ahora lo rechaza con un mensaje claro (409).

## Alcance y materiales
- **Revisado:**
  - la portada, el buscador y los resultados;
  - el perfil, la reserva, los guardados y el acceso;
  - los textos de error y de estado.
- **Base:** el documento «PROMPT DEFINITIVO — REDISEÑO INTEGRAL DE LA EXPERIENCIA DE USUARIO» y el manual de marca de 12 páginas (`docs/marca/Chachat-Manual-Marca.pdf`).
- **Materiales citados en el encargo que no tenemos:**
  - `Chachat-Manual-Marca-v7.pdf` y su zip de marca;
  - `Chachat-Copies.md` y `Chachat-Textos.json`;
  - `Chachat-Prompt-UX.md` y `Funciones.md`;
  - las 39 pantallas de referencia.
- No se ha inventado su contenido. Cuando lleguen, habrá que contrastar con ellos esta auditoría y los textos.

## Hallazgos y decisión

| # | Hallazgo | Gravedad | Decisión |
|---|---|---|---|
| 1 | La portada pedía servicio, frecuencia y lugar en un orden distinto al mental («¿dónde?» primero) y mandaba a otra pantalla para la fecha. | Alta | Buscador en tres desplegables en la portada, sin cambiar de pantalla (BUSCADOR-CHACHAT.md). |
| 2 | Solo se podía buscar día y hora exactos. Quien tiene margen veía menos opciones. | Alta | Franjas («por la mañana», «entre las 9 y las 13»), varias fechas (fin de semana, 7 días) y «martes o jueves». El servidor elige la variante de cada perfil. |
| 3 | Nadie ayudaba a saber cuántas horas pedir. | Media | Asistente «Vamos a calcularlo juntos», configurable y con rango cuando falta información. |
| 4 | Plancha y colada en la primera decisión distraían de lo principal. | Media | Fuera del buscador; siguen disponibles en los perfiles. |
| 5 | El botón «Buscar» no decía qué iba a encontrar. | Media | El botón muestra el recuento real, protegido frente a respuestas desordenadas y sin «0» provisional. |
| 6 | El párrafo largo bajo el título de la portada. | Baja | Eliminado. El lema pasa a la banda rosa. |
| 7 | No había salida clara para quien ofrece servicios ni para quien ya es profesional. | Media | «Ofrecer mis servicios» en la cabecera; a quien tiene perfil profesional, «Modo profesional». |
| 8 | Los resultados abrían con «N profesionales disponibles». | Baja | «6 personas tienen libre tu horario», con el horario repetido. |
| 9 | Fallo técnico en resultados: error genérico. | Media | «No hemos podido comprobar los horarios. Tu búsqueda sigue aquí.» con «Volver a buscar». |
| 10 | Textos de estado fríos («Pendiente de respuesta», «El código no es correcto», «Sin conexión»). | Baja | Reescritos según el encargo (SISTEMA-DE-TEXTOS.md). |
| 11 | «Hablar con» frente a «Escribir a»: el encargo pide «Escribir a». | Baja | Vuelve a «Escribir a {nombre}». |
| 12 | Las tarjetas de la portada no se podían guardar. | Baja | Corazón en cada tarjeta, valoración con número de reseñas y «Ver más perfiles». |
| 13 | Los mensajes de reserva o visita, la búsqueda guardada y «repetir con» competían en la portada. | Baja | Un solo módulo personal, con prioridad: próxima limpieza, después seguir la búsqueda, después repetir. |

## Qué no se ha cambiado (a propósito)
- El modelo económico, los importes, las tarifas y las condiciones de contratación.
- Las reservas, el chat, las cuentas profesionales, el soporte y las finanzas.
- Las pantallas `/buscar/zona`, `/buscar/frecuencia` y `/buscar/cuando`. Se siguen usando al editar desde una reserva o al repetir con alguien, y son compatibles con el nuevo borrador.

## Pendiente de auditoría
- Prueba con un lector de pantalla real (VoiceOver y TalkBack). Hoy solo se han comprobado los atributos ARIA y el foco con Playwright.
- Revisar con las 39 pantallas de referencia cuando estén disponibles.
