# Tareas pendientes (por prioridad)

## Del rediseño de buscador, servicios y chat
- **Recorridos sin ejecutar** (ver PRUEBAS-UX.md):
  - 21 y 22 (alta de profesional con ciertas tareas, de principio a fin en el navegador);
  - 32 (chat con conexión interrumpida);
  - 33 (mensajes largos con teclado abierto en un móvil real);
  - 35 (cambio de estado en vivo mientras se usa la app).
- **Recorridos parciales:**
  - 15 (se abre el mapa, pero no se comprobó la vuelta);
  - 34 (perfil sin fotos por API; sin revisión visual con nombres muy largos).
- **Adjuntar archivos en el chat.** El botón solo aparece con una conversación ya abierta y usa el adjunto que ya existía. No hay subida de documentos nueva.
- **Estimaciones.** Los tiempos del estimador por tareas son orientativos y no se han validado con datos reales de visitas. Revisarlos cuando haya historial.
- **IA externa para el generador de mensajes.** No se usa. Si se añade, hay que aplicar las medidas de privacidad (no enviar dirección, teléfono ni datos innecesarios).

## P0 · Para el lanzamiento
0. **Aprobar el modelo económico**: porcentajes, niveles, tramos de cancelación y promociones (MODELO-NEGOCIO-CHACHAT.md §3), con aprobación comercial y jurídica registrada en `/gestion/tarifas`. Hasta entonces, en producción rige la tarifa sin comisiones.
0b. **Asesoría fiscal y laboral**: IVA de gestión y comisiones, facturación, DAC7 y riesgo de empleo del hogar (MODELO §6).
1. **Conectar Stripe al motor económico** (pasos en INTEGRACION-PAGOS.md). Necesita una cuenta de Stripe propia de Chachat con clave `sk_test_`. El motor, el libro contable y las 30 pruebas ya funcionan con el proveedor simulado.
2. Claves de Resend/Twilio y prueba de envío real.
3. Desplegar en un servidor con disco persistente (con autorización).
4. Revisión legal y datos de la sociedad.

## P1 · Producto
5. Reserva mínima general en euros: el motor la admite (`minBookingCents`); falta decidir el valor.
6. Aplazar una visita ya empezada (hasta 30 días) sin abrir una reclamación.
7. Causas justificadas: hoy se marcan con una casilla y abren revisión; falta el selector de causas y la subida de justificantes.
8. Emisión de facturas de los gastos de gestión (cuando lo decida la asesoría) y documento para la profesional.
9. ~~Presupuesto máximo como filtro del buscador~~ Hecho en «Añadir preferencias» (21/12/2026).
9b. Recibir y contrastar los materiales que faltan: Manual de marca v7 y zip, Chachat-Copies.md, Chachat-Textos.json, Chachat-Prompt-UX.md, Funciones.md y las 39 pantallas de referencia (AUDITORIA-UX-CHACHAT.md).
9c. Pasar a `public/shared/textos.js` las frases que aún se montan a mano en reservas, panel profesional y dinero (SISTEMA-DE-TEXTOS.md).
9d. Recorrido de navegador de una reserva con margen («este fin de semana por la mañana») hasta el pago; geolocalización real en móvil.
10. Notificaciones por correo (y push con VAPID) para los avisos clave, con preferencias por canal.
11. Prueba automática de «termina antes, paga menos», del cambio de contacto y de la respuesta a opiniones.
12. Vídeo de presentación opcional: se retiró por decisión anterior. Si se recupera: subida, compresión, moderación y almacenamiento de objetos (no en la base JSON).
13. Responder a una consulta de soporte por correo desde el panel (hoy se registra la nota y la respuesta se envía fuera).

## P2 · Escala
13b. Informe DAC7 y recogida de datos fiscales de las profesionales mediante el proveedor.
13c. Conciliación con los informes del proveedor real (`balance_transactions`).
14. PostgreSQL con restricciones de exclusión por profesional y franja; almacenamiento de imágenes en un servicio de objetos.
15. Analítica de conversión respetuosa (sin cookies de terceros) y embudo en el panel.
16. App nativa (Capacitor) cuando haya tracción.
17. Revisión de accesibilidad con lector de pantalla real (VoiceOver y TalkBack).
