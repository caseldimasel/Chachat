# Bloqueos para producción

Lo que impide lanzar Chachat con usuarios y dinero reales. Ninguno se puede resolver desde el código sin una decisión, una credencial o una validación externa.

| # | Bloqueo | Qué hace falta | Mientras tanto |
|---|---|---|---|
| B-01 | **Datos compartidos entre personas** | La web de GitHub Pages guarda los datos en el navegador de cada persona. Hace falta desplegar el servidor (`render.yaml` o `Dockerfile`) con almacenamiento persistente, copias de seguridad y dominio. Para crecer, conviene una base de datos gestionada (el almacén JSON sirve para la demostración y pocos usuarios) | Demostración con cuentas de ejemplo en un mismo navegador |
| B-02 | **Pagos reales** | Cuenta de Stripe de Chachat (Connect para pagar a profesionales), una clave `sk_test_` propia para las pruebas de integración y el contrato con las tarifas de transferencias | Proveedor simulado, señalado en pantalla |
| B-03 | **Verificación de identidad y cuenta bancaria** | Proveedor de pagos (KYC de Connect) | Marcadas como simuladas |
| B-04 | **Correos y SMS** | Proveedor (por ejemplo SES o Twilio) y remitente verificado | Buzón de pruebas: el código aparece en pantalla |
| B-05 | **Notificaciones push** | Claves VAPID y servicio de envío | Solo notificaciones del navegador con la app abierta |
| B-06 | **Cartografía real** | Elegir proveedor (MapLibre con teselas propias, Mapbox o Google), revisar costes y licencia y obtener la clave | Esquema SVG por zonas, sin domicilios |
| B-07 | **Tiempos de trayecto reales** | API de rutas (coste por consulta) | Estimación por distancia y medio de transporte |
| B-08 | **Modelo económico** | Aprobar la hipótesis 5 % / 3 % / 3,99 € o una alternativa (D-08) | Activa solo como versión de pruebas |
| B-09 | **Validación laboral y fiscal** | Revisión de un especialista: relación laboral de empleo del hogar frente a servicio independiente, intermediación, obligaciones de información de plataformas (DAC7) y documentos (RELACIONES-Y-LEGAL.md) | Documentos marcados como informativos; sin nóminas ni facturas |
| B-10 | **Textos legales** | Condiciones, privacidad y cookies revisados por un abogado | Borradores marcados como tales |
| B-12 | **Contratación laboral y empresas** | Representación autorizada ante la Seguridad Social (Sistema RED o Importass para empleo del hogar), gestoría laboral o proveedor de nóminas, firma electrónica cualificada y revisión jurídica de cada documento | Solo se podrá preparar la información y guiar al trámite oficial; ningún alta se marcará como presentada ni confirmada |
| B-13 | **Pagos agrupados (semanal, mensual)** | Comprobar con el proveedor el cobro diferido con tarjeta guardada (pagos fuera de sesión), domiciliación SEPA, reintentos y límites de exposición | Cada visita se cobra por separado; un resumen semanal o mensual agrupa la información, no el dinero |
|  | *Estado 22-12* | Implementado solo con el proveedor simulado (`tests/relacion.test.js`). No está operativo con dinero real: hace falta cobro fuera de sesión con tarjeta guardada o SEPA, y su autorización (mandato). Hasta entonces, en producción solo debe ofrecerse «después de cada visita» | |
| B-11 | **Pagos en efectivo** | Falta confirmar la decisión comercial (D-29) y su revisión legal y fiscal | Se anotan y los confirma quien cobra. Sin cobro de tarjeta ni gastos de gestión |
