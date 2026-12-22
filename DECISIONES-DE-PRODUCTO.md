# Decisiones de producto

Cada decisión indica el porqué y si es reversible. Las que dependen de negocio o de asesoría quedan marcadas como **pendientes** y no se activan en producción.

| # | Decisión | Por qué | Reversible |
|---|---|---|---|
| D-01 | El servidor calcula todos los importes (`planPrices`, `/api/quote`) y la interfaz no recalcula | El error 06 venía de cinco cálculos paralelos | Sí |
| D-02 | Solo la primera visita con una persona lleva la comisión de primera visita; deja de serlo si hay una visita cobrada o una reserva aceptada en curso con ella. Una cancelación no le quita esa condición | Encargo, secciones 41 y 42; coherente con el presupuesto definitivo | Sí |
| D-03 | Retirar los niveles Bronce, Plata, Oro y Diamante de la interfaz. Internamente se mantiene el esquema para no alterar reservas antiguas | Sin diferencias económicas reales en la hipótesis 2026; complejidad innecesaria | Sí |
| D-04 | El plazo de respuesta termina antes del inicio de la visita, con un margen de la mitad del tiempo restante y como mucho 2 h | Error 08: el plazo no puede pasar del inicio | Sí, configurable |
| D-05 | La portada no dice «disponibles» si no ha comprobado fechas | Error 09: no prometer lo que no se ha comprobado | Sí |
| D-06 | Pausar una serie no tiene coste fuera del plazo de cancelación; dentro de ese plazo no se pausa y se explica por qué | Evita usar la pausa para esquivar la política de cancelación | Sí |
| D-07 | **Pendiente**: aceptar pagos en efectivo o externos en visitas reservadas por Chachat | Afecta a los gastos de gestión (¿se cobran si se paga fuera?), a la conciliación y al riesgo de doble cobro. Hasta que se decida, solo se registran cobros manuales de casas externas, que no pasan por Chachat | — |
| D-08 | **Pendiente**: hipótesis 5 % / 3 % con tope de 3,99 € | La simulación muestra pérdidas en visitas repetidas de 15–60 € con pago por visita y en visitas de unos 200 € (ECONOMIA-HIPOTESIS-2026.md). Necesita decisión de negocio | — |
| D-09 | Las tareas por visita se guardan en la visita (nivel 3) y no modifican las visitas pasadas | Sección 16: el historial no cambia | — (por construir) |
| D-11 | Una solicitud pendiente no oculta la hora a otros hogares. El servidor vuelve a comprobar todas las fechas al aceptar, de forma atómica: nunca se confirman dos visitas en el mismo hueco | Una solicitud aún puede rechazarse o caducar; ocultarla dejaría a la profesional sin otras opciones y permitiría bloquear agendas sin compromiso (sección 07: «no permitas que visualizar un horario bloquee indefinidamente») | Sí |
| D-12 | Lo que ve un hogar de por qué una fecha no encaja nunca dice a qué hora ni dónde está otra visita: «Ese hueco ya está ocupado», «No le daría tiempo a llegar desde otra visita. Podría empezar a partir de las 17:30» | Sección 05: el calendario público no revela información de otras reservas | Sí |
| D-13 | Los festivos de Madrid se respetan si la profesional marca «No trabajo los días festivos». Por defecto se mantiene su horario habitual para no cambiar la agenda de nadie sin su decisión | Sección 07 (festivos configurados) sin alterar reservas existentes | Sí |
| D-14 | En el calendario público un día con todo ocupado se ve tachado y, al pulsarlo, explica que no hay hueco para esa duración. Los días que solo fallan por antelación se ven apagados, no «completos» | Sección 05: estados que no dependan solo del color y que no confundan | Sí |
| D-15 | El perfil reserva solo una primera visita, con dos desplegables (llegada y salida) en lugar de botones por duración. Las visitas habituales se organizan después, en el espacio de la relación | Petición del 22-12: «probar con una primera visita… y si te gusta ya crear una relación en Chachat» | Sí |
| D-16 | Formas de pago por relación: después de cada visita, cada semana (viernes) o cada mes (último día). En las agrupadas no hay retención antes de cada visita: se cobra al cerrar el periodo, cada visita con su pago y recibo, y nunca por adelantado. Una visita ya cobrada o con pago en curso no vuelve a entrar | Secciones 14–16 del documento del 22-12; «No generes un cobro duplicado» | Sí, como hipótesis con el proveedor simulado |
| D-17 | La profesional ve lo pendiente del periodo como «pendiente de pago», no como dinero cobrado, hasta que el cobro se confirma | «No marques un dinero como recibido…» | Sí |
| D-10 | «Visto» solo cuando la profesional abre la visita con las tareas; nunca se infiere de «guardado» | Sección 15: no afirmar lecturas que no se han producido | — (por construir) |
