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
| D-10 | «Visto» solo cuando la profesional abre la visita con las tareas; nunca se infiere de «guardado» | Sección 15: no afirmar lecturas que no se han producido | — (por construir) |
