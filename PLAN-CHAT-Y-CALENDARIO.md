# Chat, calendario y organización de la semana

Encargo: [docs/PROMPT-CHAT-Y-CALENDARIO.md](docs/PROMPT-CHAT-Y-CALENDARIO.md) (23-12-2026).
Idea guía: el buscador encuentra, **el chat organiza**, el calendario controla, los pagos tranquilizan.

## 1. Auditoría (antes de tocar nada)

| Pieza | Qué había | Qué fallaba | Decisión |
|---|---|---|---|
| Disponibilidad en el perfil | Vista de semana en barras + mes, y dos desplegables | Dos vistas, leyendas, desplegables | Un solo calendario mensual y franjas que se tocan |
| Motor de huecos | `checkSlot`, el mismo para todo | Nada: funciona | Se conserva. Se añade comprobar varias visitas a la vez |
| Chat | Mensajes, foto, tarjeta de propuesta que lleva a otra pantalla | «+» solo adjuntaba fotos. No se veía la próxima visita. Los cambios de hora y el tiempo extra no tenían botones en el chat | Se rehace |
| Propuestas | Una fecha o una serie semanal | Todo o nada. No se podía decir «estos dos sí, este no» | Aceptar parte, sin cambiar el precio propuesto |
| Semana a semana | No existía | Había que crear visitas una a una | «Organizar la semana» y «Repetir la semana pasada» |
| Cambiar una visita | Formulario con casillas y campos de hora | Difícil. Sin dividir visita. No decía si cambia el precio | El mismo selector que para organizar |
| Agenda | Hoy, día, semana, mes, lista | Un hueco libre solo se podía bloquear. No decía qué casas faltan por organizar | Acciones en el hueco y «Organizar mi semana» |
| Tareas | Por día o por visita, con prioridad | Sin «si queda tiempo» ni tareas del mes | Se añaden |
| Pagos | Por visita, semana o mes | Sin «cada dos semanas». El resumen no llegaba al chat | Se añade |
| Privacidad | Los motivos públicos no dicen qué ocupa la agenda | Dos rutas (contrapropuesta y cambio) sí contaban a qué hora era la otra visita | Corregido |
| Tiempo extra | Solo lo pedía quien limpia, 30 min | — | Lo pide cualquiera: 15, 30, 45 min o 1 h |

## 2. Un solo registro por cada cosa

- **Una visita** es una fila en `visits`. Chat, las dos agendas, calendario público, tareas, avisos e importes la leen; nadie la copia.
- **Una propuesta** es una solicitud con versiones. La tarjeta del chat solo guarda su número.
- **Compartir huecos** guarda las fechas, no las horas: las horas se calculan al mirarlas, así que nunca enseñan un hueco ya ocupado.
- **Un cambio** no toca la visita hasta que la otra parte lo acepta.

