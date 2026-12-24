# Política de cancelaciones (implementada; textos legales en borrador)

Última actualización: 21/12/2026. Porcentajes del **escenario de pruebas**, configurables por tarifa.

## Cliente
| Momento | Coste para el cliente | Para la profesional | Gastos de gestión |
|---|---|---|---|
| Antes de que la profesional acepte | 0 € (la preautorización se anula) | — | No se cobran |
| 24 h o más antes | 0 € | — | Se devuelven |
| Entre 12 h y menos de 24 h | 25 % del servicio | 25 % íntegro | Se devuelven |
| Entre 2 h y menos de 12 h | 50 % del servicio | 50 % íntegro | Se devuelven |
| Menos de 2 h | 75 % del servicio | 75 % íntegro | Se devuelven |
| Ausencia del cliente (revisada) | Hasta el 100 % del servicio | Íntegro | Se devuelven |

Ejemplo, una visita de 45 € (47,25 € con gestión):

| Antelación | Coste | Se libera o devuelve |
|---|---|---|
| 30 h | 0 € | 47,25 € |
| 18 h | 11,25 € | 36,00 € |
| 6 h | 22,50 € | 24,75 € |
| 1 h | 33,75 € | 13,50 € |

Pruebas 5 a 8.

## Cómo se aplica
- **Antes de confirmar**, la ventana de cancelación muestra por cada visita:
  - el importe y lo preautorizado o cobrado;
  - el porcentaje y el coste;
  - lo que recibe la profesional y lo que se libera o devuelve;
  - la regla aplicada y el método de pago.
- La ventana ofrece **Mantener reserva**, **Cambiar fecha en su lugar** y **Confirmar cancelación**.
- La app envía el coste que vio el cliente (`expectedFee`) y el servidor lo comprueba. Si ha cambiado (por ejemplo, porque ha cruzado un tramo mientras decidía), responde 409 con el desglose nuevo: **nunca hay cargos inesperados**.
- Según el estado del pago:
  - **preautorizado:** se cobra solo el coste de la retención y se libera el resto;
  - **ya cobrado:** se anula el cobro y se reconoce la compensación;
  - **sin retención:** se cobra el coste con la tarjeta guardada.
- La compensación se registra como ganancia de la profesional (`compensacion`). Sigue el mismo periodo de seguridad.
- **Causa justificada:** el cliente marca «Tengo una causa justificada» y se abre una incidencia `cancelacion_justificada`. La compensación queda retenida. Si soporte la acepta, se devuelve al cliente.
- **Reservas recurrentes:** se puede cancelar una o varias visitas sin afectar al resto (prueba 11).

## Profesional
- Si cancela una visita aceptada:
  - el cliente recupera todo, sea anulación o devolución;
  - se le ofrece buscar otra profesional con las mismas fechas, **sin asignarla automáticamente** (prueba 9).
- Las cancelaciones repetidas cuentan para el nivel solo si soporte las confirma.

## Ausencia del cliente
- La profesional espera al menos 30 minutos desde la hora de inicio y escribe por el chat. Después pulsa «No había nadie» en la visita.
- Se abre una incidencia en revisión y **no se cobra nada automáticamente**.
- Soporte decide desde el panel, con el porcentaje máximo que fija la tarifa.

## Cambios y ampliaciones
- Los cambios de fecha, hora o duración necesitan la aceptación de la otra parte.
- Se muestran el precio anterior y el nuevo.
- Si el importe sube, se aumenta la retención antes de aplicar el cambio. Nunca hay cambios unilaterales.
- Ampliación durante la visita: la profesional la propone y el cliente ve el nuevo total (servicio, gestión y comisiones recalculados con la misma tarifa) y la acepta o rechaza (pruebas 17 y 18).
