# Casos reales y excepciones

Cómo responde Chachat a cada situación de la sección 03, para ambas personas. Estado: ✓ existe y está probado · ◐ parcial · ✗ por construir.

| Situación | Qué ve el hogar | Qué ve la profesional | Dinero | Estado |
|---|---|---|---|---|
| La profesional llega tarde | Aviso con la hora estimada | Botón de retraso | Sin cambios automáticos | ◐ falta elegir 5/10/15/30 min y el efecto en la hora de fin |
| La profesional no acude | Debería poder decir «Todavía no ha llegado» | Explica qué ha pasado | Nada se cobra como si se hubiera hecho; revisión | ◐ incidencia genérica; falta el flujo guiado |
| El hogar no abre | Aviso «ha llegado y no consigue entrar» | «No consigo entrar» | Sin penalización inventada | ◐ el evento existe; faltan el registro de espera y la salida segura guiada |
| Necesita más tiempo | Propuesta con importe adicional total y nuevo total | Propone 15/30/45/60 min | Solo con aceptación; sin respuesta, nada cambia | ✓ |
| Termina antes | — | Debería poder revisar la duración | Sin descuentos automáticos | ✗ |
| Olvida empezar o terminar | Confirma la corrección | Propone la hora real | Historial; nada liquidado se toca en silencio | ✗ |
| Cambian las tareas el día anterior | Prepara la visita | Ve qué ha cambiado | Nunca cambia el precio solo | ✗ (Fase 4) |
| Se añaden tareas durante la visita | Petición adicional | Acepta o lo deja para otra visita | Ampliación solo con aceptación | ✗ (Fase 4) |
| Pago en efectivo | Anota lo entregado | Confirma lo recibido o dice que no | Sin cobro doble; si no coincide, la visita vuelve a pagarse con tarjeta o pasa a soporte | ✓ (`tests/efectivo.test.js`) |
| Tarjeta rechazada | Aviso y cambio de método | Ve que el pago está pendiente | Nada se cobra | ✓ |
| Cancelación por enfermedad o emergencia | Motivo sin datos médicos, revisión de causa justificada | Lo mismo si cancela ella | Según la política; revisión posible | ✓ |
| Vacaciones de la profesional | Ve las visitas afectadas | Ve las visitas afectadas; nada se cancela solo | Sin coste | ◐ falta proponer alternativas a los hogares en bloque |
| Vacaciones del hogar | Pausar la serie | Hueco libre en su agenda | Sin coste fuera del plazo de cancelación | ✓ (pausa) |
| Sustitución temporal | Buscar a otra persona sin romper la relación | — | Reserva aparte | ◐ búsqueda sí; falta el enlace desde la visita afectada |
| Dos solicitudes incompatibles | — | Conflicto marcado con el motivo | — | ✓ |
| Cambio de dirección | Edita la vivienda | Ve la dirección solo cuando toca | — | ◐ falta avisar a la profesional habitual |
