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


## 3. Fases y estado (23-12-2026)

| Fase | Estado | Dónde |
|---|---|---|
| 1 · Calendario público | Hecha | `disponibilidad.js`: mes, días con horas libres, franjas que se tocan. Sin leyendas ni desplegables |
| 2 · Agenda profesional | Hecha | `agenda.js` (Hoy, día y mes) y `semana-pro.js` (semana en cuadrícula). Tocar un hueco: bloquear, apuntar una casa u ofrecerlo |
| 3 · Chat y propuestas | Hecha | `chat.js`: próxima visita arriba, «+» según lo que toque, tarjetas con botones |
| 4 · Semanas completas | Hecha | `semana.js` (el mismo panel para proponer, mover, dividir y juntar), y `semana-pro.js` («Organizar mi semana») |
| 5 · Espacio compartido | Hecha | `espacio.js`, `relacion.js`: Chat, Resumen, Calendario, Tareas y Pagos |
| 6 · Tareas | Hecha | Habituales, por visita, «si queda tiempo» y una vez al mes |
| 7 · Horas, cambios e imprevistos | Hecha | Tabla del apartado 4 |
| 8 · Pagos | Hecha con dinero de prueba | Por visita, semana, dos semanas o mes. Sin proveedor real (B-02, B-13) |
| 9 · Contratación | Solo preparación | «Gestionar la contratación», aparte. No hace altas (B-12) |
| 10 · Pruebas y revisión | Hecha | Apartados 5 y 6 |

## 4. Las 24 situaciones

Ninguna aparece en un recorrido normal: salen cuando hacen falta.

| Situación | Qué se hace | Prueba |
|---|---|---|
| Dos días una semana, tres otra | «Organizar semana» en el chat | casos 4 y 6 |
| Seis horas una semana, ocho otra | «Horas a la semana»: se ve cuántas faltan | caso 4 |
| Solo cambia la hora de entrada | «Cambiar día u hora» | caso 6 |
| Una visita en dos días | «Dividir en dos días» | `organizar.test.js` |
| Dos visitas en una | «Juntar con otra visita» | i3 |
| Una visita más | «Organizar semana», sin tocar las otras | caso 2 |
| Esa semana nadie puede | «Esta semana no»: no se avisa más | i4 |
| Vacaciones de quien limpia | Ve qué casas afecta; cada hogar elige | caso 12 |
| El hogar cambia de planes | Cambiar, cancelar o «No vamos a estar» | `ausencias.test.js` |
| Propuesta sin respuesta | Se recuerda una vez y caduca. El silencio no acepta | `recordatorios.test.js`, caso 14 |
| Dos hogares, el mismo hueco | Se confirma una; a la otra se le ofrecen horas | caso 11 |
| Alargar pisa la siguiente casa | No deja más tiempo del que cabe con el trayecto | caso 8, `organizar.test.js` |
| De fijo a flexible y al revés | «Cómo os organizáis». Las visitas confirmadas no cambian | `organizar.test.js` |
| Quien limpia no aparece | «No ha venido»: sin cobro y otro día | i2 |
| El hogar no abre | «No había nadie»: no se cobra solo, lo mira soporte | `organizar.test.js` |
| Llega tarde | «Voy con retraso» | `organizar.test.js` |
| El hogar añade tareas | Las ve en la agenda y recibe un aviso | caso 7 |
| No da tiempo | Lo no marcado pasa a la siguiente visita | `organizar.test.js`, `tareas.test.js` |
| Efectivo | Cuenta cuando lo confirma quien lo recibe | `efectivo.test.js` |
| Desacuerdo por las horas | «Algo no ha ido bien»: el cobro se para | `organizar.test.js` |
| Sustitución temporal | El hogar busca a otra persona; nunca automática | `ausencias.test.js` |
| Sin conexión en la visita | El paso se guarda en el teléfono y llega con su hora | i5 |
| Olvida empezar o terminar | Se le pregunta. Si nadie marcó el inicio, solo se cobra si el hogar dice que sí | i1 |

«Empezar» y «terminar» sin conexión están comprobados cortando la red en el navegador, no en un móvil real.

## 5. Los 15 recorridos con dos cuentas

`npm run organizar` abre un navegador por persona, a 390 y a 320 px, y toca los botones. Cada grupo usa su propia base de datos.
Resultado del 23-12-2026: **40 de 40** (15 casos y 5 imprevistos, en los dos anchos).

| # | Recorrido | Resultado |
|---|---|---|
| 1 | Encontrarse, calendario, mensaje, tres horas, primera visita | Correcto |
| 2 | Ella comparte horas y él elige dos días | Correcto |
| 3 | Martes y jueves fijos; una semana, miércoles | Correcto |
| 4 | Ocho horas a la semana en tres días | Correcto |
| 5 | Ocho casas en una semana sin pisarse | Correcto |
| 6 | Repetir la semana pasada cambiando dos visitas | Correcto |
| 7 | Tareas de mañana vistas desde la agenda | Correcto |
| 8 | Media hora más durante la visita | Correcto |
| 9 | Un pago por la semana, con sus visitas | Correcto |
| 10 | Pago mensual con varios cambios de horario | Correcto |
| 11 | Dos personas, la misma hora a la vez | Correcto |
| 12 | Vacaciones y visitas afectadas | Correcto |
| 13 | Una casa de fuera ocupa su hora | Correcto |
| 14 | Propuesta antigua que ya no cabe | Correcto |
| 15 | Tres meses de relación: 24 visitas, 72,5 h | Correcto |
| i1–i5 | Olvido, plantón, juntar, «esta semana no», sin conexión | Correcto |

Capturas: diez en `docs/capturas/chat-y-calendario/`; todas, con `node scripts/organizar.mjs carpeta`.

## 6. Dos móviles de verdad (24-12-2026)

Hecho y probado en local; **no está activado**. Pasos: CONFIGURACION.md → «Compartir entre teléfonos».

| Qué | Cómo queda |
|---|---|
| Entrar | Móvil o correo y una clave. Quien se conoce se une con un enlace de un solo uso |
| Datos | Los mismos en los dos teléfonos: semana, tareas, horas, fotos y pagos. Cloudflare (SQLite) o un servidor con disco |
| Fotos y audios | Aparte de la base de datos; se cargan al verlos |
| Novedades | La pantalla pregunta cada pocos segundos si hay algo nuevo |
| Avisos con la app cerrada | No llegan todavía (B-04, B-05) |
| La web de prueba | Sigue igual: todo en el navegador de cada persona, con datos inventados que no se migran |

Comprobado con `npm run compartir`: dos teléfonos aislados en 390 y 320 px, empezando la dueña y empezando quien limpia. También contra el motor de Cloudflare en local, incluido un reinicio. **Sin probar**: en teléfonos físicos y en Cloudflare real.

## 7. Qué es simulado

Pagos, transferencias, verificación de identidad y de cuenta, correos y SMS. Está dicho en pantalla. No se ha cobrado nada, ni se ha escrito a nadie, ni se ha hecho ningún trámite.
