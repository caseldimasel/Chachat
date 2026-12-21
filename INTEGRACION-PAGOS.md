# Integración de pagos

Última actualización: 21/12/2026.

## Estado
| Pieza | Estado |
|---|---|
| Proveedor simulado (`server/finance/provider.js`) con preautorización, autenticación 3DS, rechazo, fondos insuficientes, respuesta asíncrona, captura parcial, anulación, devolución, transferencias estándar e instantánea, transferencia fallida y disputas | **Implementado y probado** (30 pruebas + recorrido de 35 pasos) |
| Cliente de Stripe Connect (`server/payments/stripe.js`) | Preparado y con pruebas sin red. **No conectado** al flujo |
| Cuenta de Stripe de Chachat | **Falta.** No se reutilizan claves ni cuentas de otros negocios. Hace falta una clave `sk_test_` de una cuenta propia de Chachat |
| Cobros reales, transferencias reales | **Desactivados** |

## Tarjetas y cuentas de prueba (simulado)
| Últimos 4 | Resultado |
|---|---|
| 4242 | Autoriza |
| 3155 | Pide autenticación (3DS) y continúa al confirmarla |
| 0002 | El banco rechaza |
| 9995 | Fondos insuficientes |
| 1117 | Respuesta asíncrona: se autoriza al minuto, por evento |

- **Cuentas:** un IBAN que termine en `0002` simula una transferencia que falla y se devuelve.
- **IBAN válido de prueba:** `ES91 2100 0418 4502 0005 1332`.

## Correspondencia con Stripe (para conectarlo)
| Chachat | Stripe |
|---|---|
| `authorize` | `PaymentIntent` con `capture_method=manual`, `transfer_data.destination` = cuenta Express de la profesional y `application_fee_amount` = gestión + comisiones |
| `confirmAction` | `next_action` de 3DS en el cliente con Stripe.js. La confirmación llega por `payment_intent.amount_capturable_updated` |
| `increment` | Autorización incremental (si la tarjeta lo admite) o una nueva autorización |
| `capture(amount)` | `POST /payment_intents/:id/capture` con `amount_to_capture` y el `application_fee_amount` recalculado |
| `cancel` | `POST /payment_intents/:id/cancel` |
| `refund` | `POST /refunds` con `reverse_transfer` y `refund_application_fee` proporcionales |
| `payout` | Transferencias de la cuenta Express (`payouts`); instantánea con `method=instant` |
| Alta de cobros | `accounts` (Express) + `account_links`. Estado por `account.updated` |
| Eventos | `payment_intent.*`, `charge.refunded`, `charge.dispute.*`, `payout.paid` / `payout.failed`, `account.updated` |

`applyProviderEvent` ya entiende los tipos de evento de Stripe (y los heredados `payment.*`).

## Pasos para conectar Stripe (cuando haya clave)
1. Variables `STRIPE_SECRET_KEY` (`sk_test_…`) y `STRIPE_WEBHOOK_SECRET`. Nunca en el repositorio.
2. `prov(db)` devuelve un adaptador de Stripe asíncrono. Las llamadas al proveedor salen de la petición: una cola marca la operación como «enviada al proveedor» y un trabajador la ejecuta con la misma clave idempotente. El estado final llega por webhook.
3. `/api/payments/stripe-webhook` con el cuerpo en crudo, `verifyWebhook` y deduplicación por `event.id`.
4. Tarjeta con SetupIntent y Payment Element en `/reservar/pago`. Se guardan solo `pm_…`, la marca y los últimos 4 dígitos.
5. Alta de la profesional con una cuenta Express y su enlace. `/profesional/cobros` muestra el estado y abre el formulario de Stripe.
6. Probar en modo test los escenarios de `PRUEBAS-FINANCIERAS.md` con las tarjetas de Stripe (4242…, 4000 0025 0000 3155 y 4000 0000 0000 9995).
7. Conciliación con los informes de saldo de Stripe (`balance_transactions`) en lugar de `providerLedger`.

## Lo que no se hace
- No se custodian fondos de terceros: el saldo lo mantiene el proveedor.
- No se guardan números de tarjeta ni el IBAN completo.
- No se confirman pagos por volver desde el banco: solo por respuesta o evento del proveedor.
