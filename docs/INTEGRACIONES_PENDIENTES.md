# Integraciones y decisiones pendientes

Este prototipo funciona solo en local, con datos ficticios. Todo lo que depende de un tercero está **simulado y señalado en pantalla**. No se ha inventado ninguna garantía, seguro, verificación real, opinión real ni trámite completado: las opiniones de la demo están marcadas como «Ejemplo ficticio» y las insignias de identidad y cobro llevan «(simulada)».

## 1. Integraciones técnicas pendientes

| Área | Situación en la demo | Qué falta |
|---|---|---|
| **Acceso por código** | Código fijo `123456`, sin envío. Fuera de la demo el servidor responde 503 | Proveedor de SMS y correo, caducidad del código, límite de intentos y bloqueo temporal |
| **Pagos** | Proveedor simulado con tarjetas de prueba (`4242`, `3155`, `0002`, `1117`); autorización 24 h antes y cobro al confirmar; eventos del proveedor deduplicados | Pasarela real con cuentas conectadas para profesionales, autenticación reforzada (3DS), webhooks firmados, conciliación |
| **Transferencias a profesionales** | Estados previsto → pendiente → disponible → transferido; «Simular transferencia» en Ingresos | Alta y verificación de cuentas de cobro con el proveedor, calendario de liquidación, gestión de fallos |
| **Recibos y facturación** | PDF «Recibo de prueba · Sin valor fiscal» con emisor y NIF ficticios | Facturación conforme a la normativa (numeración, emisor real, impuestos, rectificativas) |
| **Comprobación de identidad** | Botón que pasa a «En revisión» y soporte valida o rechaza | Proveedor especializado de verificación documental; política de conservación de documentos |
| **Mapa** | Mapa ilustrado propio con puntos públicos de barrio; sin teselas externas ni GPS | Proveedor de mapas y geocodificación de direcciones (sin exponer la dirección exacta) |
| **Desplazamiento estimado** | Se muestra «No disponible» | Cálculo de tiempos de trayecto entre domicilios |
| **Fotos** | Retrato y hasta 6 fotos de trabajos, reducidos en el navegador (máx. 900–1200 px, JPEG) y guardados en la base; al redimensionar se eliminan los metadatos de ubicación. Sin vídeos | Almacenamiento de archivos y moderación de imágenes |
| **Notificaciones** | Buzón dentro de la aplicación; permiso del navegador solo si se pide | Correo, SMS y notificaciones push con preferencias por canal |
| **Base de datos** | Archivo JSON con escritura atómica, adecuado para un solo proceso | Base de datos con transacciones, restricciones de unicidad por hueco y copias de seguridad |
| **Moderación** | Denuncias de opiniones y conversaciones a una cola de soporte | Herramientas de moderación y detección de datos personales en textos |
| **Festivos** | Lista fija en la configuración | Calendario oficial por municipio |

## 2. Decisiones de negocio y legales antes del lanzamiento

Ninguna de estas decisiones está tomada. Las marcadas con ★ necesitan revisión de un proveedor o de un especialista (legal, fiscal, laboral o de protección de datos).

| Decisión | Estado en la demo | Revisión |
|---|---|---|
| **País y modelo contractual** (intermediación, agencia, empleo del hogar…) | Sin definir; el texto evita prometer contratación o garantías | ★ Legal y laboral |
| **Comisiones y gastos de gestión** | 0 % y 0 € (configurables) | Negocio; ★ fiscal |
| **Política de cancelación** | Gratis hasta 24 h antes; después, 50 % (configurable, mostrada antes de enviar) | ★ Legal (consumo) |
| **Relación estable y formalización** | Termina en «Pendiente de formalización», sin contrato ni cobros | ★ Legal y laboral: documentación, alta, firma y trámites |
| **Tratamiento de datos** | Dirección y acceso solo durante la ventana de la visita; acceso de soporte justificado y registrado; descarga y cierre de cuenta con vista previa | ★ Protección de datos: base jurídica, plazos de conservación, encargados de tratamiento |
| **Verificaciones** | Simuladas y señaladas | ★ Proveedor de identidad; qué se comprueba y qué se muestra |
| **Pagos y cobros** | Simulados; nunca se paga directamente a la profesional en la demo | ★ Proveedor de pagos y normativa de servicios de pago |
| **Transferencias** | Retención de 48 h tras el cobro | Negocio con el proveedor de pagos |
| **Recibos** | Sin valor fiscal | ★ Fiscal |
| **Resolución de conflictos** | Soporte revisa sin cobrar mientras tanto; devoluciones parciales con motivo y confirmación | ★ Legal; procedimiento y plazos |
| **Seguridad durante la visita** | Se indica llamar al 112 en emergencias; no se promete vigilancia ni asistencia inmediata; sin seguimiento GPS; no se piden códigos de alarma ni fotos de llaves | ★ Revisión de comunicación y de riesgos |
| **Seguros** | No se menciona ningún seguro | ★ Corredor de seguros si se quiere ofrecer |

## 3. Limitaciones conocidas del prototipo

- Funciona en un solo proceso; no está preparado para varias instancias.
- La aplicación no funciona sin conexión: si se pierde, avisa y conserva lo escrito, pero no muestra horarios sin verificar.
- El reloj de demo solo avanza; para volver al principio hay que restablecer la demo.
- La «ubicación actual» solo sirve para elegir el barrio más cercano y no se guarda.
- El selector de cuentas y el reloj de demo desaparecen con `NODE_ENV=production`, pero los datos de demo se siguen sembrando al arrancar: en un despliegue real hay que partir de una base vacía.
