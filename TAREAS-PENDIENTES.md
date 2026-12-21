# Tareas pendientes (por prioridad)

## P0 · Para el lanzamiento
1. **Conectar Stripe al flujo de visitas** (detalle en CONTINUAR.md): tarjeta con SetupIntent + Payment Element; alta de cobros con una cuenta Express; retención y cobro idempotentes; webhook `/api/payments/stripe-webhook` con el cuerpo en crudo y la firma; reembolsos. Mantener el simulado solo en pruebas.
2. Claves de Resend/Twilio y prueba de envío real.
3. Desplegar en un servidor con disco persistente (con autorización).
4. Revisión legal y datos de la sociedad.

## P1 · Producto
5. Importe mínimo por reserva en euros (como la «reserva mínima» de Webel).
6. Aplazar una visita ya empezada (hasta 30 días) sin abrir una reclamación.
7. Flujo «cliente ausente»: la profesional avisa desde la visita, espera 30 min y soporte decide el importe.
8. Causas justificadas de cancelación: selector y justificante, con revisión de soporte.
9. Presupuesto máximo como filtro del buscador (hoy solo se ordena por precio).
10. Notificaciones por correo (y push con VAPID) para los avisos clave, con preferencias por canal.
11. Prueba automática de «termina antes, paga menos», del cambio de contacto y de la respuesta a opiniones.
12. Vídeo de presentación opcional: se retiró por decisión anterior. Si se recupera: subida, compresión, moderación y almacenamiento de objetos (no en la base JSON).
13. Responder a una consulta de soporte por correo desde el panel (hoy se registra la nota y la respuesta se envía fuera).

## P2 · Escala
14. PostgreSQL con restricciones de exclusión por profesional y franja; almacenamiento de imágenes en un servicio de objetos.
15. Analítica de conversión respetuosa (sin cookies de terceros) y embudo en el panel.
16. App nativa (Capacitor) cuando haya tracción.
17. Revisión de accesibilidad con lector de pantalla real (VoiceOver y TalkBack).
