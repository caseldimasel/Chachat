# Hipótesis económica 2026 · simulación de rentabilidad

> **Estado: hipótesis de desarrollo y simulación.** No está activada en producción. En producción rige la tarifa sin comisiones hasta que una versión se cree y se apruebe (comercial y jurídica) desde Administración → Tarifas. Ninguna reserva ya aceptada cambia: cada una guarda su propia copia de la tarifa.

## Reglas

| Concepto | Valor |
|---|---|
| Comisión a la profesional | **0 %** |
| Gastos de gestión del hogar, primera visita entre las dos personas | **5 %** del servicio |
| Gastos de gestión del hogar, visitas siguientes con la misma persona | **3 %** |
| Máximo por visita | **3,99 €** · mínimo 0 € |
| Transferencias ordinarias a la profesional | Gratis · sin transferencia instantánea |
| Suscripción | Ninguna |

**Primera visita.** Cuenta como primera hasta que se **cobra** una visita entre esas dos personas (`relationships[].acquisitionVisitId`). Una cancelación sin cobro no la consume. En una serie, solo la primera fecha lleva el 5 %.

Ejemplos (probados en `tests/economia.test.js`): 60 € → 63,00 € la primera vez y 61,80 € después; 120 € → 123,99 € (tope); 15 € → 15,75 € / 15,45 €.

## Costes del proveedor (públicos, sin contrato negociado)

Tarifas publicadas por Stripe para España, consultadas el 21/12/2026: [stripe.com/es/pricing](https://stripe.com/en-es/payments/pricing) y [stripe.com/es/connect/pricing](https://stripe.com/ee/connect/pricing).

| Coste | Valor usado | Nota |
|---|---|---|
| Tarjeta estándar del EEE | 1,5 % + 0,25 € sobre lo que paga el hogar | Tarjetas premium, de fuera del EEE o del Reino Unido cuestan más: no incluidas |
| Transferencia a la profesional (Connect) | 0,25 % + 0,10 € por transferencia | Las páginas regionales no coinciden en cómo presentan esta línea: **confirmar con el contrato** |
| Cuenta activa (Connect) | 2 € al mes por cuenta con transferencias | |

**No incluidos porque no los conocemos:** IVA sobre los gastos de gestión (tratamiento fiscal pendiente), disputas y contracargos, fraude, devoluciones, soporte, infraestructura. Cualquiera de ellos empeora los resultados de abajo.

## Resultado por visita

Se genera con `npm run rentabilidad` (fuente: `scripts/rentabilidad.mjs`).


### Una transferencia por visita; cuenta con 4 visitas al mes

| Servicio | Visita | Gastos de gestión | Paga el hogar | Tarjeta | Transferencia | Cuenta activa (parte) | Resultado Chachat |
|---|---|---|---|---|---|---|---|
| 15,00 € | primera (5 %) | 0,75 € | 15,75 € | −0,49 € | −0,14 € | −0,50 € | **−0,38 €** pérdida |
| 15,00 € | siguiente (3 %) | 0,45 € | 15,45 € | −0,48 € | −0,14 € | −0,50 € | **−0,67 €** pérdida |
| 30,00 € | primera (5 %) | 1,50 € | 31,50 € | −0,72 € | −0,18 € | −0,50 € | **0,10 €** |
| 30,00 € | siguiente (3 %) | 0,90 € | 30,90 € | −0,71 € | −0,18 € | −0,50 € | **−0,49 €** pérdida |
| 45,00 € | primera (5 %) | 2,25 € | 47,25 € | −0,96 € | −0,21 € | −0,50 € | **0,58 €** |
| 45,00 € | siguiente (3 %) | 1,35 € | 46,35 € | −0,95 € | −0,21 € | −0,50 € | **−0,31 €** pérdida |
| 60,00 € | primera (5 %) | 3,00 € | 63,00 € | −1,20 € | −0,25 € | −0,50 € | **1,05 €** |
| 60,00 € | siguiente (3 %) | 1,80 € | 61,80 € | −1,18 € | −0,25 € | −0,50 € | **−0,13 €** pérdida |
| 90,00 € | primera (5 %) | 3,99 € | 93,99 € | −1,66 € | −0,33 € | −0,50 € | **1,50 €** |
| 90,00 € | siguiente (3 %) | 2,70 € | 92,70 € | −1,64 € | −0,33 € | −0,50 € | **0,23 €** |
| 120,00 € | primera (5 %) | 3,99 € | 123,99 € | −2,11 € | −0,40 € | −0,50 € | **0,98 €** |
| 120,00 € | siguiente (3 %) | 3,60 € | 123,60 € | −2,10 € | −0,40 € | −0,50 € | **0,60 €** |
| 200,00 € | primera (5 %) | 3,99 € | 203,99 € | −3,31 € | −0,60 € | −0,50 € | **−0,42 €** pérdida |
| 200,00 € | siguiente (3 %) | 3,99 € | 203,99 € | −3,31 € | −0,60 € | −0,50 € | **−0,42 €** pérdida |

### Transferencias semanales (≈4 visitas por transferencia); cuenta con 12 visitas al mes

| Servicio | Visita | Gastos de gestión | Paga el hogar | Tarjeta | Transferencia | Cuenta activa (parte) | Resultado Chachat |
|---|---|---|---|---|---|---|---|
| 15,00 € | primera (5 %) | 0,75 € | 15,75 € | −0,49 € | −0,07 € | −0,17 € | **0,02 €** |
| 15,00 € | siguiente (3 %) | 0,45 € | 15,45 € | −0,48 € | −0,07 € | −0,17 € | **−0,27 €** pérdida |
| 30,00 € | primera (5 %) | 1,50 € | 31,50 € | −0,72 € | −0,11 € | −0,17 € | **0,50 €** |
| 30,00 € | siguiente (3 %) | 0,90 € | 30,90 € | −0,71 € | −0,11 € | −0,17 € | **−0,09 €** pérdida |
| 45,00 € | primera (5 %) | 2,25 € | 47,25 € | −0,96 € | −0,14 € | −0,17 € | **0,98 €** |
| 45,00 € | siguiente (3 %) | 1,35 € | 46,35 € | −0,95 € | −0,14 € | −0,17 € | **0,09 €** |
| 60,00 € | primera (5 %) | 3,00 € | 63,00 € | −1,20 € | −0,18 € | −0,17 € | **1,45 €** |
| 60,00 € | siguiente (3 %) | 1,80 € | 61,80 € | −1,18 € | −0,18 € | −0,17 € | **0,27 €** |
| 90,00 € | primera (5 %) | 3,99 € | 93,99 € | −1,66 € | −0,26 € | −0,17 € | **1,90 €** |
| 90,00 € | siguiente (3 %) | 2,70 € | 92,70 € | −1,64 € | −0,26 € | −0,17 € | **0,63 €** |
| 120,00 € | primera (5 %) | 3,99 € | 123,99 € | −2,11 € | −0,33 € | −0,17 € | **1,38 €** |
| 120,00 € | siguiente (3 %) | 3,60 € | 123,60 € | −2,10 € | −0,33 € | −0,17 € | **1,00 €** |
| 200,00 € | primera (5 %) | 3,99 € | 203,99 € | −3,31 € | −0,53 € | −0,17 € | **−0,02 €** pérdida |
| 200,00 € | siguiente (3 %) | 3,99 € | 203,99 € | −3,31 € | −0,53 € | −0,17 € | **−0,02 €** pérdida |

## Conclusiones

1. **Las visitas repetidas pequeñas dan pérdidas** si se hace una transferencia por visita: con 15 €, 30 €, 45 € y 60 € el 3 % no cubre la tarjeta, la transferencia y la parte de la cuenta activa. Como el producto se basa en visitas que se repiten, este es el caso más frecuente.
2. **El tope de 3,99 € hace perder dinero en las visitas grandes** (≈200 €): la tarjeta sola cuesta 3,31 €.
3. **Agrupar transferencias** (por ejemplo, semanales) y tener cuentas con más visitas al mes mejora el resultado, pero no lo arregla del todo en 15 € y 200 €.
4. Antes de aprobar la hipótesis conviene decidir al menos una de estas medidas:
   - transferencias agrupadas (semanales o al pedirlas la profesional, nunca automáticas por visita);
   - un mínimo de gastos de gestión por visita (hoy es 0 €);
   - subir el tope o quitarlo en servicios grandes;
   - negociar con el proveedor;
   - definir el IVA, que hoy no está restado.
5. Estas cifras son por visita y **no incluyen ningún coste fijo** de la empresa.

## Cómo probarla

- En desarrollo, `POST /api/demo/reset` deja activa la hipótesis como versión de **prueba**. `POST /api/demo/tariff {"scenario":"anterior"}` vuelve al escenario anterior (lo usan las pruebas antiguas).
- La migración v4 la añade como versión de prueba **solo fuera de producción**.
- Administración → Tarifas → Simulador permite comparar versiones.
