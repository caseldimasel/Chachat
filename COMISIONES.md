# Comisiones, gastos de gestión y niveles

Última actualización: 21/12/2026. Valores del **escenario de pruebas** (no aprobado). Todo es configurable desde `/gestion/tarifas` como una versión nueva de la tarifa.

## Cómo se calcula una visita (`quote`)
1. **Servicio** = tarifa por hora × duración. A eso se suman los suplementos y, si hace falta, lo que falte hasta la reserva mínima de la profesional. Con precio cerrado, el servicio es ese precio.
2. **Gastos de gestión del cliente** = servicio × `clientFee.pct`, con un mínimo y un máximo opcionales.
3. **Descuento** (promoción aprobada): se resta del total del cliente. El financiador queda registrado: `platform` (Chachat), `pro` (requiere consentimiento) o `shared`.
4. **Total del cliente** = servicio + gestión − descuento. Si el modo de impuestos es «añadidos», se suman los impuestos.
5. **Comisión ordinaria** = servicio × % del nivel (± el ajuste por tipo de reserva), con un mínimo y un máximo.
6. **Captación** = servicio × % de captación del nivel. **Solo** en la primera visita cobrada de cada relación cliente-profesional.
7. **Recibe la profesional** = servicio − comisión − captación − impuestos sobre comisiones (si aplican) − la parte de la promoción que financie ella (si consintió).
8. **Ingreso bruto de Chachat** = gestión + comisión + captación − la promoción que financia Chachat.

Ejemplos verificados: ver MODELO-NEGOCIO-CHACHAT.md §2.1.

## Niveles (escenario de pruebas)
| Nivel | Comisión ordinaria | Captación |
|---|---|---|
| Bronce | 8 % | 7 % |
| Plata | 8 % | 5 % |
| Oro | 7 % | 3 % |
| Diamante | 6 % | 0 % |

- **Requisitos:** ver MODELO-NEGOCIO-CHACHAT.md §2.3.
- **Cálculo:** `computeLevel` con las estadísticas reales: servicios completados, valoración media verificada, clientes distintos, clientes que repiten, meses de antigüedad e incidencias confirmadas.
- **Revisión manual:** el equipo la hace en `/gestion/tarifas` → «Nivel de una profesional», con un motivo que queda auditado. Se puede volver a «Automático».
- **Recurso:** la profesional lo pide desde «Mi nivel en Chachat» y se abre una consulta para el equipo.
- **Qué ve la profesional:** su nivel, la insignia, sus porcentajes, el progreso de cada requisito, el ahorro estimado al subir y el historial.

## La captación, paso a paso
- Se **estima** al crear la solicitud. Si ya hay otra reserva activa o cobrada con el mismo cliente, no se estima.
- Se **decide** al cobrar (`settleVisit`). Se marca `relationships["cliente:perfil"].acquisitionVisitId` dentro de la misma petición, así que dos cobros simultáneos no pueden aplicarla dos veces (prueba 29).
- **Visita rechazada, caducada o cancelada antes del cobro:** no se aplica y pasa a la siguiente visita que se cobre.
- **Cancelación tras el cobro** (anulación del cobro): se libera la captación.
- **Devolución completa de una visita hecha:** la captación queda consumida y se marca `acquisitionRefunded`. La relación existió y no se vuelve a cobrar en la siguiente.
- La profesional ve por qué se aplica cada comisión en la pantalla de la solicitud («Por qué se aplican estas comisiones»).

## Retiradas
| Tipo | Coste | Plazo orientativo |
|---|---|---|
| Estándar | Gratis | 3 a 8 días hábiles |
| Instantánea | 1,5 % | Unos 30 minutos |

- La retirada mínima es de 10 €.
- Antes de confirmar se muestran el importe, el coste y lo que llega al banco.

## Impuestos
Modos: `none` (sin desglosar, el valor actual), `included` (incluidos en el precio) o `added` (añadidos).

El IVA aplicable a los gastos de gestión y a las comisiones lo debe validar la asesoría. Ver MODELO-NEGOCIO-CHACHAT.md §6.

## Dónde se ve cada cosa
| Quién | Pantalla |
|---|---|
| Cliente | Resultados (total estimado con gestión), resumen económico (`/reservar/resumen`), solicitud, reserva, justificante |
| Profesional | Solicitud (desglose y porqué), «Mi saldo», «Ingresos por servicio», «Mi nivel», calculadora |
| Equipo | `/gestion/finanzas`, `/gestion/tarifas`, `/gestion/promociones`, `/gestion/simulador` |
