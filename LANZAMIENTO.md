# Lanzamiento: qué falta para recibir usuarios reales

**Respuesta corta: todavía no.** El producto funciona de principio a fin en desarrollo con cuentas reales e independientes. Para usarlo con personas reales faltan tres dependencias externas y varias decisiones de la empresa.

> **Un grupo privado (dueña y quien limpia, con invitación) no necesita ni correo, ni SMS, ni Stripe**: se entra con clave y el dinero se paga fuera. Solo falta activar el servidor: CONFIGURACION.md → «Compartir entre teléfonos». Lo de abajo es para abrirlo al público.

## 1. Bloqueantes técnicos (dependen de cuentas y claves de la empresa)
| # | Qué | Quién | Qué hay hecho |
|---|---|---|---|
| 1 | **Envío de códigos**: cuenta en Resend con el dominio verificado (y/o Twilio para SMS) | Empresa | Integración escrita; sin claves, producción responde 503 y lo explica |
| 2 | **Pagos**: cuenta de Stripe de Chachat con Connect (plataforma en España) y una clave `sk_test_` para las pruebas | Empresa | Cliente Stripe y webhooks firmados escritos y probados sin red. Falta conectarlo al flujo de visitas (CONTINUAR.md) y la pantalla de tarjeta con Stripe.js |
| 3 | **Servidor**: alojamiento con disco persistente y dominio (p. ej. chachat.es) con HTTPS | Empresa autoriza | `Dockerfile` y `render.yaml` listos |
| 4 | Copias fuera del servidor (almacenamiento externo diario) | Empresa | Copias locales automáticas |

Sin el n.º 2 **no se puede cobrar**: el proveedor actual es simulado y no hay que usarlo con personas reales. Sin el n.º 1 nadie puede registrarse.

## 2. Decisiones de negocio pendientes
- Comisión y gastos de gestión (ahora 0 %; se cambian en el panel).
- Porcentaje para la profesional si el cliente no está en casa (Webel publica un 70 %).
- Importe mínimo por reserva en euros (hoy solo hay una duración mínima).
- Transferencia instantánea a profesionales y su coste.
- Plazos: reclamación (48 h), retención del pago (48 h) y caducidad de solicitudes (24 h).
- Si se emiten facturas y quién: Chachat por su comisión y/o la profesional por el servicio.
- Zonas de lanzamiento (hoy hay 17 zonas de Madrid y alrededores).
- Atención al cliente: horario, canales y plazos de respuesta.

## 3. Revisión legal obligatoria antes de abrir
Los textos de `public/shared/legal.js` (visibles en /legal) son **borradores** que reflejan lo que hace el sistema. Faltan los datos de la sociedad, que no se han inventado. Hay que validar con un especialista:
1. **Relación laboral y empleo del hogar.** Si un hogar contrata a una persona de forma continuada para limpiar su casa, puede existir una relación laboral de empleo del hogar: alta y cotización en el sistema especial de empleados de hogar a cargo del hogar empleador. Webel lo resume así en su ayuda pública: en limpieza doméstica, el empleador da de alta al trabajador salvo que contrate a una empresa. Hay que decidir el modelo: intermediación con profesionales autónomas, ayuda al hogar para darlas de alta, o ambas. **Es el riesgo más importante del modelo.**
2. **Protección de datos** (RGPD y LOPDGDD): responsable, bases jurídicas, encargados (alojamiento, Resend, Twilio, Stripe), plazos de conservación, registro de actividades y evaluación de impacto si procede.
3. **Servicios de la sociedad de la información** (aviso legal) y **consumidores** (información previa, desistimiento en servicios a domicilio, hojas de reclamaciones).
4. **Fiscalidad de plataformas**: obligación de informar a la Agencia Tributaria de las operaciones de quienes venden a través de la plataforma (normativa DAC7). Hay que confirmar el alcance, los umbrales y el modelo de declaración.
5. **Pagos**: confirmar que el modelo de Stripe Connect (Stripe como entidad de pago y Chachat como plataforma) cubre la normativa de servicios de pago.
6. **Facturación**: recibos frente a facturas y el régimen de IVA de la comisión.
7. Seguros: hoy no se ofrece ninguno ni se menciona en ningún sitio.

> No se han podido consultar fuentes oficiales (BOE, Seguridad Social, AEAT, AEPD) desde el entorno de desarrollo. Todo lo anterior se ha marcado para revisarlo y no se presenta como asesoramiento.

## 4. Lista de comprobación del día del lanzamiento
- [ ] `NODE_ENV=production`, `DB_FILE` en el disco persistente y `/healthz` en verde
- [ ] Claves de correo/SMS cargadas; registro probado con un correo y un móvil reales
- [ ] Stripe en modo real solo después de pasar todas las pruebas en modo test; webhooks configurados
- [ ] Primer administrador nombrado con `scripts/admin.mjs`
- [ ] Textos legales revisados, con los datos de la sociedad
- [ ] Dominio, HTTPS y correo de soporte
- [ ] Copia externa diaria configurada
- [ ] Prueba final: el criterio 23 completo con dos móviles y dos cuentas reales
