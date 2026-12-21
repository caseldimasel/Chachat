# Pruebas financieras

Última actualización: 21/12/2026.

- **Dónde:** `tests/finanzas.test.js`, contra el servidor real (HTTP) con el **proveedor de pagos simulado**.
- **Escenario:** el de pruebas (5 % de gestión; Bronce 8 % + 7 %).
- **Cuentas:** se crean nuevas en cada prueba, por registro con código.
- **Evidencias:** cada ejecución escribe los importes obtenidos en `docs/evidencias/pruebas-financieras.json`.

Ejecutar con `npm test`; o solo estas, con `node --test tests/finanzas.test.js`.

**Resultado de la última ejecución (21/12/2026):**
- `npm test`: 55 de 55 pruebas superadas;
- `tests/finanzas.test.js`: 29 bloques superados (las pruebas 19, 20 y 21 van en un solo bloque, más el recorrido de 35 pasos).

Ninguna se ha hecho todavía contra Stripe en modo test: falta la cuenta de Chachat (ver INTEGRACION-PAGOS.md).

| # | Escenario | Esperado | Obtenido | Estado |
|---|---|---|---|---|
| 1 | Primera contratación, 3 h a 15 €/h | Cliente 47,25 €; profesional 38,25 €; Chachat 9 € | 4725 / 3825 / 900 céntimos | Superada |
| 2 | Segunda con el mismo cliente | 47,25 €; profesional 41,40 €; Chachat 5,85 € | 4725 / 4140 / 585 | Superada |
| 3 | La profesional rechaza | Preautorización anulada aquí y en el proveedor | anulado / canceled | Superada |
| 4 | El cliente retira antes de la aceptación | Ningún cobro ni asiento | pago anulado, 0 asientos | Superada |
| 5 | Cancelación con 30 h | 0 €; se liberan 47,25 € | 0 / 4725 | Superada |
| 6 | Cancelación con 18 h | 25 % del servicio = 11,25 €, íntegro para la profesional | 1125 / 1125 | Superada |
| 7 | Cancelación con 6 h | 50 % = 22,50 € | 2250 | Superada |
| 8 | Cancelación con menos de 2 h | 75 % = 33,75 € | 3375 | Superada |
| 9 | Cancela la profesional | El cliente recupera todo; se ofrece buscar sustituta | anulado, coste 0, `replacement` | Superada |
| 10 | Recurrente de 8 visitas | Cada visita con su pago; nunca las 8 retenidas a la vez; la 5.ª se retiene 48 h antes | 8 visitas, 1 retenida al aceptar, la 5.ª sí y la 8.ª no | Superada |
| 11 | Se cancela 1 de 8 | Las otras 7 siguen confirmadas y se cobran | 7 confirmadas; cobro normal | Superada |
| 12 | Fondos insuficientes | `pago_fallido`, no llega a la profesional; reintento con otra tarjeta | rechazado_fondos → autorizado | Superada |
| 13 | Autenticación 3DS | `pendiente_pago` hasta confirmar; después se envía | enviada | Superada |
| 14 | Doble pulsación al pagar | Una solicitud y un pago | 1 / 1 | Superada |
| 15 | Se pierde la conexión durante el cobro | 3 reintentos simultáneos más el cobro automático: un solo cobro | 1 asiento, 1 movimiento del proveedor | Superada |
| 16 | Evento duplicado y desordenado | Contabilizado una vez; un fallo antiguo no deshace el cobro | 2 duplicados detectados; ignorado | Superada |
| 17 | Ampliación de 30 min aceptada | 55,13 €; profesional 44,62 € (52,50 − 4,20 − 3,68) | 5513 / 4462 | Superada |
| 18 | Ampliación rechazada | Se mantiene 47,25 € | 4725 | Superada |
| 19 | Visita terminada y cobrada | 38,25 € pendientes | 3825 | Superada |
| 20 | 24 h después | 38,25 € disponibles (no antes) | 3825 | Superada |
| 21 | Retirada | Coste de la instantánea 0,57 €; no se puede retirar más ni dos veces; doble pulsación = una retirada; se confirma | confirmada | Superada |
| 22 | La transferencia falla | Vuelven 38,25 € una sola vez, aunque el evento se repita | devuelta, 3825 | Superada |
| 23 | Reclamación abierta | Sin cobro automático ni liberación; dinero retenido | 3825 retenidos | Superada |
| 24 | Devolución parcial de 9,45 € | Profesional −7,65 €; Chachat −1,80 € | 3060 / 720 | Superada |
| 25 | Devolución completa tras transferir | Deuda de 38,25 €, compensada con el siguiente servicio (41,40 − 38,25) | 3825 → 315 disponibles | Superada |
| 26 | Cambio de comisión | Las reservas anteriores mantienen sus condiciones; las nuevas usan la tarifa nueva | 3825; nueva 47,70 € | Superada |
| 27 | Subida a Oro | Nuevas solicitudes con 7 % + 3 %; las anteriores, Bronce | 315 / 135 | Superada |
| 28 | Promoción de 5 € que financia Chachat | Bloqueada en borrador; el cliente paga 42,25 €; la profesional cobra lo mismo; coste de 5 € registrado | 4225 / 3825 / 500 | Superada |
| 29 | Dos cobros simultáneos con el mismo cliente | Captación una sola vez | 1 | Superada |
| 30 | Conciliación completa | Proveedor = libro; todas las transacciones suman 0 | 0 diferencias | Superada |
| R35 | Recorrido completo (alta → conciliación) | 35 pasos | 35 de 35 | Superada |

## Recorrido en el navegador
`node scripts/e2e.mjs`: 21 de 21 pasos superados el 21/12/2026. Incluyen:
- el resumen económico con preautorización;
- el desglose de comisiones de la profesional;
- la ventana de cancelación con desglose;
- «Mi saldo», «Mi nivel», la cuenta de cobro y la calculadora;
- el panel financiero, las tarifas, las promociones y el simulador;
- la comprobación de que no hay desbordamiento a 320, 360, 390 y 430 px.

Las capturas están en `docs/capturas/`.

## Pendiente
- Las mismas pruebas contra Stripe en modo test.
- Pruebas de carga del cobro automático con muchas visitas.
- Validación con la asesoría de los importes con IVA.
