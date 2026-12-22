# Reglas económicas

**Fuente única**: `public/shared/pricing.js` (`quote`), llamado desde el servidor por `priceSlot` y `planPrices` (`server/api.js`). La interfaz no calcula importes: muestra los que devuelve la API. Todo en céntimos enteros.

## Modelo vigente (hipótesis 2026, en pruebas, pendiente de aprobación)
- **Profesional**: 0 % de comisión. Recibe el servicio completo.
- **Hogar**: gastos de gestión del 5 % en la primera visita con cada persona y del 3 % en las siguientes, con un máximo de 3,99 € por visita y un mínimo de 0 €.
- **Primera visita**: la primera de una solicitud con alguien con quien el hogar no tiene ninguna visita cobrada ni una reserva aceptada en curso. Cancelar no hace perder esa condición.
- **Tarifas por tarea**: si se combinan tareas, se aplica la tarifa más alta. Nunca se suman.
- Cada visita se cobra por separado, después del servicio. Nunca se cobran varias semanas por adelantado.

## Caso obligatorio (prueba automática)
17 €/h × 3 h, martes y jueves durante 4 semanas (8 visitas):
| Concepto | Importe |
|---|---|
| Servicio por visita | 51,00 € |
| Gastos de la primera visita (5 %) | 2,55 € |
| Gastos de las siguientes (3 %) | 1,53 € |
| Primera visita | 53,55 € |
| Siguientes | 52,53 € |
| Primera semana | 106,08 € |
| Cada semana siguiente | 105,06 € |
| Servicios (8) | 408,00 € |
| Gastos de gestión | 13,26 € |
| **Total** | **421,26 €** |

## Plazos
- Respuesta a una solicitud: 24 h, pero siempre antes del inicio de la primera visita, con un margen de la mitad del tiempo restante y como mucho 2 h (`answerBy`).
- Cobro: al terminar el servicio. Preautorización de las visitas recurrentes 48 h antes.
- Pausa de una serie: sin coste fuera del plazo de cancelación.

## Lo que no se hace
- Ampliar el tiempo sin la aceptación del hogar, ni tratar la falta de respuesta como aceptación.
- Convertir un pago externo en saldo retirable, o dar por recibido un pago solo porque lo diga quien paga.
- Cambiar el importe de una reserva aceptada de forma retroactiva.

## Análisis
ECONOMIA-HIPOTESIS-2026.md y `npm run rentabilidad` simulan visitas de 15 a 200 €. Con pago por visita, las visitas repetidas pequeñas no cubren el coste del proveedor de pagos. Por eso la hipótesis sigue pendiente de decisión (D-08).
