# Modelo de negocio de Chachat

Última actualización: 21/12/2026. Documento de trabajo, **no aprobado comercial ni jurídicamente**.

Chachat es un mercado de limpieza a domicilio en Madrid. Las personas que limpian (en adelante, *profesionales*) fijan su precio por hora. Los clientes contratan y pagan dentro de la app. Chachat gana con dos fuentes:

- unos gastos de gestión que paga el cliente;
- una comisión que paga la profesional, que depende de su nivel.

La primera visita con cada cliente nuevo lleva además una comisión de captación.

Todo lo económico se calcula en el servidor con una **tarifa versionada** (ver COMISIONES.md). Cada reserva guarda una copia inmutable de las condiciones que el cliente y la profesional aceptaron.

> **Estado de las tarifas:** las cifras de este documento son el *escenario de pruebas* propuesto por Chachat. En producción, ninguna tarifa se aplica sin aprobación comercial **y** jurídica registradas en el panel (sin ellas rige una tarifa sin comisiones). No hay cobros reales: el proveedor de pagos está simulado hasta tener la cuenta de Stripe de Chachat.

## 1. Referencia pública: Webel

**Fuente:** solo el centro de ayuda público de Webel (help.appwebel.com/es), con unos 60 artículos leídos el 21/12/2026. El análisis detallado y los números de artículo están en `docs/WEBEL-ANALISIS.md`.

- No se ha usado ningún material privado, código ni texto literal.
- No se han copiado diseño ni marca.
- Clasificamos cada punto como **confirmado** (lo dice un artículo público), **inferido** (deducción nuestra, sin confirmar) o **desconocido**.

### 1.1 Confirmado (artículos públicos)
| Tema | Qué dice Webel (resumido) |
|---|---|
| Preautorización | Al solicitar se preautoriza el importe. Si el profesional rechaza, si la solicitud caduca o si se cancela, se anula |
| Recurrentes | Cada servicio se preautoriza 48 h antes y se cobra 2 h después de terminar |
| Reclamaciones | Hay 24 h desde que termina el servicio. El importe se retiene hasta resolver. El profesional tiene 24 h para responder. La revisión tarda hasta unos 5 días y la devolución, de 3 a 8 días hábiles |
| Saldo | El saldo pasa de pendiente a disponible tras el plazo de reclamación |
| Transferencias | Estándar, de 3 a 8 días hábiles. Instantánea, en unos 30 min, con un coste del 1,5 % más IVA |
| Comisiones | Hay una comisión de gestión y un extra en el primer servicio con un cliente nuevo. Ambos dependen del nivel (Bronce, Plata, Oro, Diamante) |
| Ticket | El ticket muestra el desglose del IVA |
| Cliente ausente | El profesional espera 30 min y aporta una prueba; recibe el 70 % |
| Reserva mínima | Hay un importe mínimo por reserva |
| Cambios | Se proponen por el chat y hay 15 minutos para aceptarlos |
| Cancelaciones | Hay causas justificadas que devuelven el 100 % |
| Pagos fuera | No se admiten cuentas de terceros ni pagos en efectivo |
| Facturas | Webel factura sus gastos de gestión. Los profesionales que emiten factura se pueden filtrar |
| Seguridad Social | En limpieza doméstica, el hogar empleador da de alta al trabajador salvo que contrate a una empresa. Webel no lo gestiona |
| Pagos directos | Apple Pay, Google Pay y los códigos de descuento pueden cobrar directamente |

### 1.2 Inferido (sin confirmar)
- La comisión de captación parece aplicarse una vez por relación cliente-profesional.
- Los niveles parecen depender de la trayectoria: servicios, valoraciones y antigüedad.
- El 70 % por ausencia del cliente parece calcularse sobre el importe del servicio.

### 1.3 Desconocido
Webel no publica:
- los **porcentajes** de comisión ni de gastos de gestión;
- los requisitos exactos de cada nivel;
- su tratamiento fiscal interno.

**No hemos inventado ninguna de esas cifras.** Los porcentajes de Chachat son una propuesta propia.

## 2. Propuesta de Chachat (escenario de pruebas)

| Concepto | Quién paga | Valor de prueba | Configurable |
|---|---|---|---|
| Gastos de gestión | Cliente | 5 % del servicio (mínimo y máximo opcionales) | Sí |
| Comisión ordinaria | Profesional | Bronce 8 % · Plata 8 % · Oro 7 % · Diamante 6 % | Sí, por nivel |
| Comisión de captación | Profesional | Bronce 7 % · Plata 5 % · Oro 3 % · Diamante 0 %, solo en el primer servicio cobrado con un cliente nuevo | Sí, por nivel |
| Ajuste por tipo de reserva | Profesional | 0 puntos (puntual y recurrente iguales) | Sí |
| Comisión mínima y máxima | Profesional | Sin límites | Sí |
| Reserva mínima | — | Sin mínimo general; cada profesional puede fijar el suyo | Sí |
| Transferencia instantánea | Profesional | 1,5 % | Sí |
| Transferencia estándar | — | Gratis | Sí |
| Impuestos | — | Modo «sin desglosar» hasta decidirlo con la asesoría (ver 6) | Incluidos, añadidos o sin desglosar |
| Procesamiento de pagos (coste para Chachat) | Chachat | 1,5 % + 0,25 € (estimación) | Sí |

### 2.1 Ejemplo verificado (prueba automática 1 y 2)
Servicio de 3 h a 15 €/h, nivel Bronce:

| | 1.ª visita con el cliente | 2.ª y siguientes |
|---|---|---|
| Servicio | 45,00 € | 45,00 € |
| Gastos de gestión (5 %) | 2,25 € | 2,25 € |
| **Paga el cliente** | **47,25 €** | **47,25 €** |
| Comisión ordinaria (8 %) | −3,60 € | −3,60 € |
| Captación (7 %) | −3,15 € | — |
| **Recibe la profesional** | **38,25 €** | **41,40 €** |
| **Ingreso bruto de Chachat** | **9,00 €** | **5,85 €** |

### 2.2 Recurrentes
Ejemplo: 2 h a 16 €/h, martes y jueves.

| | Importe |
|---|---|
| Por visita | 32 € + 1,60 € = **33,60 €** |
| Por semana | **67,20 €** |
| En 4 semanas | **268,80 €** |

- **4 semanas no son un mes natural**: sumamos las visitas reales.
- Cada visita tiene su propio pago. La primera se preautoriza al solicitar y las siguientes 48 h antes de cada una.
- Cada visita se cobra 2 h después de terminar. **Nunca se cobran semanas por adelantado.**

### 2.3 Niveles (propuesta)
| Nivel | Servicios | Valoración | Clientes distintos | Repiten | Meses | Incidencias confirmadas (máx.) |
|---|---|---|---|---|---|---|
| Bronce | — | — | — | — | — | — |
| Plata | 10 | 4,5 | 3 | 1 | 1 | 1 |
| Oro | 40 | 4,7 | 8 | 3 | 3 | 1 |
| Diamante | 100 | 4,8 | 15 | 8 | 6 | 0 |

- Solo cuentan las incidencias que soporte **confirma** tras escuchar a las dos partes.
- El equipo puede revisar un nivel a mano, con un motivo que queda registrado. La profesional puede pedir una revisión desde «Mi nivel».
- Las reservas usan el nivel que había **cuando se solicitaron**.

### 2.4 Cancelaciones (ver POLITICA-CANCELACIONES.md)
| Cuándo cancela el cliente | Coste |
|---|---|
| Antes de que la profesional acepte | Sin coste |
| Con 24 h o más | Sin coste |
| Entre 12 h y menos de 24 h | 25 % del servicio |
| Entre 2 h y menos de 12 h | 50 % del servicio |
| Con menos de 2 h | 75 % del servicio |
| Ausencia del cliente (revisada por soporte) | Hasta el 100 % |
| Cancela la profesional | El cliente recupera todo y se le ofrece buscar otra persona, nunca asignada sin su permiso |

- La compensación va **íntegra a la profesional**: no se cobra comisión sobre ella.
- Los gastos de gestión se devuelven al cliente.

### 2.5 Promociones
Están desactivadas por defecto. Para aplicar una hace falta:
1. una tarifa con promociones permitidas;
2. una promoción aprobada y activa.

Cada promoción registra quién la financia. Por defecto la financia Chachat, y **nunca reduce lo que recibe la profesional sin su consentimiento** (prueba 28).

## 3. Decisiones comerciales pendientes
1. Porcentajes definitivos: gastos de gestión, comisiones por nivel y captación.
2. Requisitos de nivel definitivos y su revisión periódica.
3. Tramos y porcentajes de cancelación, y porcentaje por ausencia del cliente (hoy hasta el 100 %, revisado).
4. Coste de la transferencia instantánea y si se repercute el IVA.
5. Reserva mínima general en euros.
6. Cobro al aceptar o después del servicio (hoy, después).
7. Presupuesto, reglas y financiación de las promociones.
8. Si Chachat emite facturas de sus gastos de gestión y cómo se documentan los servicios de las profesionales.

## 4. Rentabilidad
El simulador (`/gestion/simulador`) calcula escenarios de 100, 500, 1.000, 5.000, 10.000 y 50.000 clientes. Con los supuestos iniciales se obtienen GMV, dinero procesado, ingresos, costes de procesamiento, margen de contribución, resultado y punto de equilibrio. Los supuestos iniciales son:
- 15 €/h y 3 h por visita;
- 1 visita por semana y 60 % de clientes recurrentes;
- 5 % de cancelaciones;
- gastos fijos de 8.000 €/mes.

Son **estimaciones**, no datos reales. Las cifras reales están en `/gestion/finanzas`, calculadas con el libro contable.

## 5. Modos de funcionamiento
| Modo | Estado |
|---|---|
| Intermediación: la profesional es autónoma y factura o cobra por su servicio; Chachat cobra en su nombre mediante un proveedor de pagos con cuentas conectadas | **Modo previsto**. Pendiente de validación jurídica |
| Pago directo al profesional fuera de la app | **Desactivado** (sin trazabilidad ni protección) |
| Chachat como empleador o empresa de servicios | **No viable** hoy: exigiría contratar laboralmente y cambiaría todo el modelo |
| Equipos o empresas anunciándose | **Desactivado** por decisión de producto: solo particulares que limpian personalmente |

## 6. Análisis jurídico preliminar (España) — requiere revisión profesional
Esto no es asesoramiento jurídico. Son los puntos que un abogado y una asesoría fiscal deben validar antes de activar cobros reales.

1. **Empleo del hogar** (Real Decreto 1620/2011 y reforma de 2022):
   - Si una persona trabaja para un hogar de forma regular, ese hogar puede ser empleador, con obligación de alta en la Seguridad Social desde la primera hora.
   - Chachat debe informar de ello con claridad y no presentarse como empleador.
   - Hay que decidir si se exige a las profesionales estar dadas de alta como autónomas.
   - **Riesgo principal del modelo.**
2. **Autónomos:**
   - Si la profesional actúa como autónoma: alta en el RETA, IVA (en general, 21 % en limpieza) e IRPF.
   - Hay que decidir si Chachat lo verifica.
3. **Servicios de pago** (PSD2 / Real Decreto-ley 19/2018):
   - Chachat no debe custodiar fondos de terceros sin licencia.
   - Por eso se usa un proveedor autorizado con cuentas conectadas (Stripe Connect o similar), que mantiene los fondos y hace las transferencias.
   - El «saldo» de la app refleja los registros del proveedor; no es un depósito de Chachat.
4. **IVA:**
   - Los gastos de gestión y las comisiones de Chachat son servicios suyos: llevan IVA y deben facturarse.
   - Hay que decidir si los precios se muestran con IVA incluido. Ante consumidores lo obliga la normativa de consumo: precio final completo.
   - Hoy la tarifa está en modo «sin desglosar», a la espera de la asesoría.
5. **DAC7** (Ley 13/2023 y Real Decreto 117/2024):
   - Las plataformas deben comunicar a la AEAT los ingresos de quienes venden servicios a través de ellas.
   - Hay que recoger datos fiscales de las profesionales (NIF, dirección, IBAN) por el proveedor y preparar el informe anual.
   - Pendiente.
6. **Consumidores** (Real Decreto Legislativo 1/2007):
   - Información previa completa, precio total, condiciones de cancelación claras antes de pagar, justificante y atención de reclamaciones.
   - Está implementado en la app; los textos son borradores.
7. **Protección de datos** (RGPD y LOPDGDD):
   - La dirección exacta solo se comparte tras la aceptación.
   - Hay registro de accesos de soporte, borrado de cuenta con conservación anónima de datos económicos, y contratos de encargo con el proveedor de pagos y de mensajería.
8. **Prevención de blanqueo:**
   - La verificación de identidad (KYC) la hace el proveedor de pagos.
   - Chachat no admite cuentas de terceros.

## 7. Qué está implementado
Ver COMISIONES.md, ARQUITECTURA-FINANCIERA.md, INTEGRACION-PAGOS.md y PRUEBAS-FINANCIERAS.md. En resumen:
- motor de tarifas versionado con aprobaciones;
- copia inmutable de las condiciones en cada reserva;
- preautorización al solicitar;
- captación única y atómica;
- cancelaciones por tramos con compensación;
- libro contable de doble entrada con conciliación;
- saldo y retiradas idempotentes;
- incidencias con retención;
- devoluciones proporcionales;
- promociones con financiador;
- panel financiero con exportación;
- simulador;
- 30 pruebas financieras y un recorrido de 35 pasos que pasan.
