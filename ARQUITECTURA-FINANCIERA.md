# Arquitectura financiera

Última actualización: 21/12/2026.

## Principios
- **Solo el servidor calcula.** El navegador muestra lo que devuelve la API (`/api/quote`, solicitudes, saldo…). El simulador de rentabilidad es la única excepción: calcula en el navegador y se presenta como estimación.
- **Céntimos enteros y minutos enteros.** Cada concepto se redondea al céntimo, mitad hacia arriba (`roundCents`), por visita.
- **Condiciones inmutables.** Cada solicitud guarda `r.tariff` (copia de la tarifa vigente) y `r.level` (nivel de la profesional en ese momento). Cada versión de la propuesta guarda el desglose de cada visita (`slot.breakdown`) y sus `inputs`, para recalcular cambios con las mismas reglas (`requote`).
- **Nunca un cobro por una redirección del navegador.** Una reserva se confirma cuando el proveedor confirma la autorización: por respuesta síncrona del proveedor o por un evento suyo.
- **Ningún movimiento sin asiento.** Todo dinero que entra, sale o cambia de manos genera una transacción de doble entrada que suma cero.

## Componentes
| Archivo | Qué hace |
|---|---|
| `public/shared/pricing.js` | Motor puro (compartido): `quote`, `requote`, `clientView`, `sumQuotes`, `cancellationQuote`, `payoutQuote`, `computeLevel`, `simulate`, `TEST_SCENARIO`, `ZERO_TARIFF` |
| `server/finance/tariffs.js` | Versiones de tarifa (borrador → programada → activa → retirada), aprobaciones comercial y jurídica, validación de parámetros. En producción, sin las dos aprobaciones rige `ZERO_TARIFF` |
| `server/finance/ledger.js` | Libro contable: `post` (idempotente por clave), `balance`, `proBalances`, `reconcile` |
| `server/finance/provider.js` | Proveedor de pagos simulado con la misma interfaz que el real: `authorize`, `confirmAction`, `increment`, `capture` (parcial), `cancel`, `refund`, `payout`, `payoutReturned`, `dispute`. Lleva su propio registro (`db.providerLedger`) y emite eventos (`db.simEvents`) que llegan por el mismo camino que los webhooks |
| `server/payments/stripe.js` | Cliente de Stripe Connect (sin dependencias) y verificación de la firma de webhooks. **No conectado todavía** al flujo (ver INTEGRACION-PAGOS.md) |
| `server/api.js` | Flujo: preautorización, entrega a la profesional, aceptación, retención por visita, cobro, captación, ganancias, saldo, retiradas, cancelaciones, incidencias, devoluciones, promociones, panel financiero, conciliación |

## Plan de cuentas
Convención: un **débito es positivo** y un crédito, negativo. Cada transacción suma 0.

| Cuenta | Significado |
|---|---|
| `cash:provider` | Dinero en el proveedor de pagos (cobrado − devuelto − transferido) |
| `pro:<id>:pending` | Ganancias de la profesional en periodo de seguridad |
| `pro:<id>:held` | Ganancias retenidas por una incidencia |
| `pro:<id>:available` | Saldo disponible para retirar |
| `pro:<id>:receivable` | Lo que la profesional debe (devolución tras una transferencia); se compensa con ingresos futuros |
| `rev:client_fee` · `rev:commission` · `rev:acquisition` · `rev:cancellation` · `rev:payout_fee` | Ingresos de Chachat |
| `exp:promotions` · `exp:compensations` | Gastos de Chachat (promociones que financia, compensaciones) |
| `tax:payable` | Impuestos repercutidos (cuando el modo de impuestos lo exige) |

Ejemplo, cobro de la primera visita de 47,25 €:

| Cuenta | Céntimos |
|---|---|
| `cash:provider` | +4725 |
| `pro:<id>:pending` | −3825 |
| `rev:client_fee` | −225 |
| `rev:commission` | −360 |
| `rev:acquisition` | −315 |

## Estados
- **Solicitud:** `pendiente_pago` → `enviada` → `aceptada` | `contrapropuesta` | `rechazada` | `retirada` | `caducada` | `pago_fallido`. La profesional no ve una solicitud hasta que la preautorización está hecha.
- **Pago:** `sin_iniciar` → `requiere_accion` → `autorizado` → `cobrado` → `reembolsado_parcial` | `reembolsado`. Otros estados: `fallido`, `anulado`, `caducado` y `disputado`. Los eventos que llegan desordenados se ignoran si harían retroceder el estado (`PAY_RANK`).
- **Ganancia** (`db.payouts`): `pendiente` → `disponible`, o bien `retenido`. Si la visita se anula, `anulado`.
- **Retirada:** `solicitada` → `procesando` → `enviada` → `confirmada`. Si falla, `fallida` y después `devuelta`, con un asiento inverso.

## Garantías técnicas
| Riesgo | Cómo se evita | Prueba |
|---|---|---|
| Doble cobro por doble pulsación o reintento | Claves idempotentes en solicitudes (`idempotencyKey`), cobros (`capture:<pago>`), retiradas (`wd:<clave>`) y asientos (`post` con `key`). El proveedor también deduplica (`once`) | 14, 15, 21 |
| Carreras entre dos peticiones | Cada petición se procesa entera y de forma síncrona en un único proceso: no hay intercalado. La captación se reclama dentro de la misma petición (`relationships[...].acquisitionVisitId`) | 29 |
| Eventos duplicados del proveedor | `processedEvents` por id de evento | 16 |
| Eventos desordenados | Orden de estados (`PAY_RANK`): un evento antiguo no retrocede el estado | 16 |
| Retirar más de lo disponible o dos veces | `withdrawable = available − receivable`, comprobado en la misma petición; clave idempotente | 21 |
| Transferencia fallida | Asiento inverso: vuelve todo el importe, con su coste, una sola vez | 22 |
| Devolución tras transferir | La parte de la profesional pasa a `receivable` y se compensa con lo siguiente que libere | 25 |
| Cambio de tarifa | Las reservas usan su copia `r.tariff`; las nuevas, la tarifa activa | 26 |
| Correcciones | Nunca se editan asientos: se añaden asientos compensatorios (devolución, anulación del cobro, retención, liberación) | 24, 25 |
| Descuadres | `reconcile` comprueba que cada transacción suma cero; que la caja es igual a lo cobrado menos lo devuelto y lo transferido; que cada pago cuadra con sus asientos; que no se devuelve más de lo cobrado; que no hay retiradas duplicadas; y que los movimientos del proveedor coinciden con la caja | 30 y recorrido 35 |

## Tareas periódicas (`tick`)
Se ejecutan en cada petición, con el reloj del servidor:
1. Entregar los eventos del proveedor simulado cuya hora ha llegado.
2. Caducar las solicitudes sin respuesta y anular su preautorización.
3. Preautorizar las visitas recurrentes 48 h antes.
4. Cobrar 2 h después de terminar si no hay incidencia.
5. Liberar las ganancias al acabar el periodo de seguridad, compensando lo que se deba.
6. Confirmar o devolver las retiradas según los eventos del proveedor.

## Límites conocidos
- Base JSON en un único proceso. Al escalar, pasar a PostgreSQL con transacciones serializables y bloqueos por fila (cuenta, relación cliente-profesional), con las mismas claves idempotentes.
- El webhook de pruebas (`/api/payments/webhook`) solo existe fuera de producción y no está firmado. El webhook real de Stripe, con verificación de firma, está preparado en `stripe.js` pero no conectado.
- El coste de procesamiento es una estimación con la tarifa de cada reserva hasta conciliar con los informes del proveedor.
