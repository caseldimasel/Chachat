# Tipos de relación entre hogar y profesional · arquitectura y puntos a revisar

> Documento técnico. **No es asesoramiento jurídico.** Todo lo marcado «revisión especialista» debe validarlo un abogado laboralista o fiscal antes de activarse.

## Por qué importa

En España, la misma persona puede limpiar en una casa como:
- **profesional independiente** que presta un servicio (autónoma o empresa);
- **empleada del hogar** contratada por esa familia (Real Decreto 1620/2011, Sistema Especial de Empleados de Hogar);
- **trabajadora de una empresa** de servicios.

Las obligaciones de cada caso son distintas (alta en la Seguridad Social, contrato, vacaciones, preaviso, facturación). Chachat no puede decidir cuál aplica por la persona. Sí puede evitar mezclarlas y no dar a entender una relación que no existe.

## Lo que hace hoy la aplicación

| Pieza | Estado |
|---|---|
| Reservas puntuales y series pagadas en la app | Se tratan como **servicios** entre hogar y profesional. Chachat cobra gastos de gestión al hogar (hipótesis 2026) |
| «Propuesta de relación estable» (`/continuidad`) | Queda en **pendiente de formalización**. Genera un borrador marcado «no válido como contrato» y no activa pagos recurrentes de tipo nómina |
| Casas externas («Mis casas») | Solo agenda. Chachat no cobra, no transfiere y no genera documentos de esas casas. Los pagos los apunta la profesional como recordatorio |
| Documentos | Recibos de prueba «sin valor fiscal» y resumen de ingresos «no es factura ni nómina». **No se generan** nóminas, facturas ni contratos con apariencia de válidos |
| Datos | Sin códigos de alarma ni contraseñas. No se guarda IBAN completo ni tarjetas (lo hace el proveedor). Sin ubicación continua |

## Separación técnica preparada

- Cada reserva guarda `kind` (`single` / `series`) y la tarifa con la que se aceptó. Un futuro campo `relationshipType` (`servicio` | `empleo_hogar` | `empresa`) se añadiría por **relación hogar-profesional** (`db.relationships`), nunca por visita. Así el cambio de tipo no altera reservas ya aceptadas.
- Las funciones que dependan de un tipo laboral (alta en la Seguridad Social, nóminas, vacaciones) deben quedar **detrás de una validación pendiente**. El encargo pide no activarlas mientras esa validación no exista, y así se mantienen.
- Los límites de horas por día y semana que elige la profesional son **preferencias de agenda**, no un control de jornada laboral.

## Para revisión especialista

1. Qué patrón de visitas (frecuencia, horas, exclusividad, duración) podría hacer que una relación de «servicio» se considere empleo del hogar. Si conviene avisar al hogar a partir de cierto umbral.
2. IVA y emisor de los gastos de gestión de Chachat. Si la profesional debe facturar al hogar y cómo se reflejaría.
3. Si Chachat puede o debe ofrecer el flujo de alta como empleador del hogar (por ejemplo, enlazar con la Tesorería) o solo informar.
4. El texto de los recibos y del resumen de ingresos.
5. Si la invitación a una casa externa («Invitar a esta casa a Chachat») puede cambiar la naturaleza de una relación que ya existe. Hoy se presenta como una reserva nueva y opcional, y no la envía Chachat.
6. Cómo se conservan y se borran los datos de casas externas que la profesional apunta sobre terceros: nombre, zona y notas (RGPD, base legítima y plazos).
7. Política de cancelaciones y compensaciones: si encajan con cada tipo de relación.

## Lo que no se promete

Ni seguros, ni garantías, ni indemnizaciones, ni verificación de identidad real. Hoy la verificación está **simulada** y así se indica.
