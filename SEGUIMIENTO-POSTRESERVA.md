# Seguimiento · experiencia posterior a encontrar a alguien

Documento vivo del encargo «revisión integral de la experiencia posterior a encontrar a una persona» (21/12/2026).
Si se corta la sesión, **continúa por la primera tarea sin marcar** de la sección «Plan».

Leyenda: ✅ hecho y probado · 🟡 hecho en parte · ⏳ pendiente · ⛔ bloqueado por algo externo.

## Fase 1 · Auditoría (lo que había antes de este encargo)

| Área | Estado encontrado | Qué faltaba frente al encargo |
|---|---|---|
| Cuenta única con modo cliente y modo profesional (`POST /api/me/mode`) | Funciona | El cambio de modo estaba en Cuenta, pero las pestañas no seguían el encargo |
| Navegación profesional | Hoy · Agenda · Solicitudes · Mensajes · Perfil | El encargo pide Hoy · Agenda · **Ingresos** · Mensajes · **Cuenta**, con las solicitudes dentro de Hoy y Agenda |
| Navegación del hogar | Buscar · Guardados · Reservas · Mensajes · Cuenta | El encargo pide Buscar · **Mis visitas** · **Mi hogar** · Mensajes · Cuenta |
| Hoy (profesional) | Solicitudes, 4 cifras de dinero, «Así te ven» y huecos libres | No ordenaba el día por horas, no mostraba trayectos ni tiempo libre, y mezclaba dinero que va en Ingresos |
| Agenda | Vistas Día, Semana y Lista; bloqueos de huecos | Faltaban Mes, visitas externas, vacaciones visibles y resumen mensual |
| Disponibilidad | Tramos por día, excepciones, antelación y tiempo fijo entre domicilios | Faltaban medio de transporte, trayecto según la zona, horas máximas por día y semana, puntual o periódica, y aviso de visitas afectadas |
| Desplazamientos | Un margen fijo (`bufferMin`) igual para todas las visitas | No tenía en cuenta la distancia entre zonas ni el medio de transporte; el mensaje era genérico |
| Visitas externas y «Mis casas» | No existían | Hecho en este encargo (ver Plan) |
| Solicitudes | Detalle con desglose, aceptar, contrapropuesta y rechazar; aceptación validada en servidor y protegida contra choques | Faltaba el tiempo de desplazamiento estimado y una explicación humana del conflicto |
| Series periódicas | Semanal, varios días, cada dos semanas, quitar fechas, cambiar una visita, cancelar con política | Faltaban pausar, reanudar y finalizar la serie y «¿Qué visitas quieres cambiar?» |
| Detalle de visita | Empezar, ampliar, finalizar, confirmar, incidencia, cómo llegar | Faltaba la nota opcional al finalizar y pedir corrección de horas |
| Economía | Motor versionado con copia por reserva, libro contable, preautorización, retenciones, retiradas idempotentes y proveedor **simulado** | El escenario activo era 5 % al hogar + comisión de nivel a la profesional (8 %+7 %…). El encargo lo sustituye por 0 % para la profesional, 5 %/3 % para el hogar y tope de 3,99 € |
| Ingresos y saldo | Dos pantallas (Ingresos y Mi saldo) con cifras correctas del libro | Faltaba «Has generado este mes», periodos, resumen mensual, PDF y movimientos de estilo bancario en una sola pantalla |
| Pagos y recibos del hogar | Lista de recibos y PDF | Faltaba el gasto del mes, la previsión según el calendario real y la elección de vivienda |
| Mi hogar | Viviendas con dirección y algunos datos | Faltaban equipamiento, productos, tareas habituales y preferencias en una sección propia |
| Notificaciones | Avisos dentro de la app, agrupados y sin duplicar | Faltaban preferencias, horas de descanso y textos sin datos sensibles |
| Reseñas | Una por visita puntual o por bloque de visitas, con categorías | Faltaban «Experiencia general» como categoría propia y la posibilidad de actualizarla |
| Administración | Colas, incidencias, tarifas versionadas, promociones, finanzas, conciliación y simulador | Faltaban métricas de negocio |
| Legal | Documentos legales marcados como borrador | Faltaba una separación técnica de los tipos de relación (servicio independiente, empleo del hogar…) |

Funcionalidades **simuladas** (se mantienen así y se indican en la interfaz):
- el proveedor de pagos (no hay clave `sk_test_` de Chachat);
- la verificación de identidad;
- los correos y SMS (buzón de pruebas);
- los trayectos (estimación por distancia, sin servicio de mapas).

## Plan y estado
(se actualiza al terminar cada bloque)
