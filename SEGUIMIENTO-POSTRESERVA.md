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

Estado al 21-12-2026. Todo lo que aparece abajo está en la rama `claude/great-wright-lqehsy` y se puede comprobar con `npm test`, `node scripts/e2e.mjs`, `node scripts/recorridos.mjs` y `node scripts/movil-320.mjs`.

### Hecho (funciona de verdad sobre la API y el almacén)
- **Dos modos en una cuenta** con navegación propia: profesional (Hoy · Agenda · Ingresos · Mensajes · Cuenta) y hogar (Buscar · Mis visitas · Mi hogar · Mensajes · Cuenta).
- **Hoy** (`/profesional/hoy`): visitas del día, horas, dinero de Chachat y de fuera de Chachat, desplazamientos entre casas, avisos de solicitudes y cambios, la próxima visita y el día siguiente.
- **Agenda** con vistas Día, Semana, Mes y Lista. Desde ella se bloquea y desbloquea tiempo con una nota.
- **Disponibilidad**:
  - varias franjas, descansos, bloqueos y vacaciones;
  - medio de transporte, margen y hueco mínimo;
  - máximo de horas por día y por semana, antelación;
  - acepta visitas sueltas o recurrentes.
  - Si un cambio afecta a visitas ya aceptadas, se muestran y **nunca se cancelan solas**.
- **Desplazamientos**: el conflicto se explica («Podrías empezar a partir de las 12:30»). Hay dos botones: «Proponer las 12:30», que envía una contrapropuesta, y «Buscar otro horario». También hay un enlace «Cómo llegar» a mapas. No se sigue la ubicación.
- **Mis casas**:
  - casas externas y tiempo personal, con su horario;
  - saltar o recuperar un día, pausar, terminar y archivar;
  - marcar pagos a mano;
  - notas privadas sobre clientes de Chachat.
  - La invitación solo prepara un texto y un enlace que la persona copia o comparte; **no se envía nada**.
- **Series recurrentes**: los cambios tienen alcance «Solo esta / Esta y las siguientes / Toda la serie».
- **Pausar y reanudar una serie** (`POST /api/requests/:id/pause` y `/resume`, pantalla de la reserva para el hogar y la profesional):
  - las fechas pasan a «En pausa», sin coste; el hueco queda libre en la agenda y se anula la retención si la había;
  - pausa abierta («hasta que la reanudemos») o hasta una fecha, y después la serie sigue sola;
  - una fecha que ya está dentro del plazo de cancelación, o ya cobrada, no se pausa: sigue en pie y se explica por qué;
  - al reanudar se comprueba la agenda; las fechas que ya no están libres siguen en pausa y nunca se cancelan solas;
  - el precio de cada fecha no cambia, y se avisa a la otra parte con un aviso y un mensaje en la conversación;
  - pruebas en `tests/pausa.test.js`.
- **Visita**: empezar, terminar con una nota opcional para el hogar, y ampliar. Cada rol ve su detalle.
- **Ingresos**:
  - periodos;
  - dinero generado, «Disponible para enviar a tu cuenta» con «Enviar a mi cuenta», pendiente, transferido y previsto;
  - los ingresos de fuera de Chachat se muestran aparte;
  - movimientos, resumen mensual en PDF («documento informativo: no es factura ni nómina») y CSV.
- **Hogar**:
  - Mis visitas, con la próxima visita destacada;
  - Mi hogar, con la ficha de la casa (equipamiento, tareas habituales y aviso de no guardar códigos de alarma);
  - persona habitual, y gasto del mes y del mes siguiente calculado con las visitas reales del calendario.
- **Hipótesis de comisión 2026**:
  - 0 % para la profesional; el hogar paga 5 % en la primera visita y 3 % después, con un máximo de 3,99 € y un mínimo de 0.
  - Solo está activa como versión de prueba fuera de producción.
  - Una cancelación no hace perder la condición de primera visita.
  - La simulación de rentabilidad está en `npm run rentabilidad` y `ECONOMIA-HIPOTESIS-2026.md`.
- **Avisos**:
  - categorías con preferencias y horas de silencio (22:00–08:00 por defecto);
  - en la pantalla de bloqueo, texto genérico sin datos sensibles;
  - aviso del navegador solo si la persona da permiso.
- **Valoraciones**: no se piden cada semana. En las series, la valoración se actualiza en lugar de duplicarse y se guarda el historial.
- **Métricas de gestión** (`/gestion/metricas`): solo datos agregados, sin leer conversaciones.
- **Relaciones y aspectos legales**: `RELACIONES-Y-LEGAL.md` recoge los puntos que necesitan revisión de un especialista.

### Simulado (no se debe presentar como real)
- Pagos, retenciones y envíos a cuenta: proveedor de pagos simulado. Falta una clave `sk_test_` propia de Chachat.
- Verificación de identidad, correos y SMS: buzón de pruebas.
- Trayectos: estimación por distancia y medio de transporte, sin servicio de mapas.
- Costes del proveedor de pago: tarifas públicas. La tarifa de los envíos a cuenta está pendiente de confirmar con el contrato.

### Pendiente o bloqueado
- Validación legal y fiscal de la diferenciación laboral y de los documentos (ver `RELACIONES-Y-LEGAL.md`).
- Activar la hipótesis 2026 en producción requiere una decisión de negocio. Según la simulación, pierde dinero en visitas repetidas de 15–60 € y en visitas de unos 200 €.
- La pantalla de tarifas de gestión todavía no permite editar el porcentaje de visitas repetidas; se cambia por configuración o por API.
- Detalle menor: la acción `editSearch` está duplicada (en home.js y search.js) desde antes de este encargo.

### Los 24 escenarios de la sección 40
| # | Dónde se comprueba | Estado |
|---|---|---|
| 1 | tests plataforma P2 + recorrido de finanzas de 35 pasos | ✓ |
| 2 | escenarios A + economía + servicios con varias tareas | parcial |
| 3 | escenarios H y C | ✓ |
| 4, 5, 6 | `tests/escenarios24.test.js` | ✓ |
| 7 | finanzas 17 / escenarios D | ✓ |
| 8 | finanzas 18 / escenarios D | ✓ |
| 9 | finanzas 26 (cambio de comisión). Falta el caso de cambio de tarifa de la profesional con la reserva ya aceptada | parcial |
| 10 | finanzas 19–21 | ✓ |
| 11 | finanzas 12 | ✓ |
| 12 | plataforma P10 / escenarios E | ✓ |
| 13 | finanzas 11 | ✓ |
| 14 | `tests/escenarios24.test.js` | ✓ |
| 15 | pantalla de Ingresos + finanzas 19–21 | parcial |
| 16, 17 | `tests/escenarios24.test.js` | ✓ |
| 18 | plataforma P21 / escenarios E | ✓ |
| 19 | finanzas 16 | ✓ |
| 20 | finanzas 24 y 25 | ✓ |
| 21 | finanzas 15 + recorrido 32 | parcial |
| 22 | finanzas 22 | ✓ |
| 23 | `tests/escenarios24.test.js` | ✓ |
| 24 | `scripts/movil-320.mjs` (pantallas de profesional y hogar a 320 px) | ✓ |
