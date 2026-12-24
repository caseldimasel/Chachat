# Estado de Chachat

## Portada y entrada (24/12/2026)
| Área | Estado | Dónde |
|---|---|---|
| Entrada: el logo se escribe y se convierte en la cabecera | 5 | `public/intro.js`, `public/index.html` |
| Portada: titular con objeto animado, categorías que filtran, fotos grandes con «Libre mañana» y charla de ejemplo | 5 | `public/screens/home.js`, `public/screens/dibujos.js` |

## Compartir entre teléfonos (24/12/2026)
| Área | Estado | Dónde |
|---|---|---|
| Entrar con clave, invitar con enlace y organizarse entre dueña y empleada | 5 | `server/invitar.js`, `server/clave.js`, `public/screens/invitar.js` |
| Casas, locales, oficinas y pisos turísticos | 5 | `public/screens/casa.js`, `public/shared/catalog.js` |
| Pagos por fuera, confirmados por quien cobra | 5 | `public/screens/pagar.js` |
| Servidor en Cloudflare | 7 | Probado en local. Falta la cuenta y el permiso del titular |
| Avisos con la app cerrada | 1 | B-05 |

## Rediseño de experiencia (21/12/2026, segunda parte)
Base: «PROMPT DEFINITIVO DE CHACHAT — REDISEÑO DE LA EXPERIENCIA DE USUARIO, BUSCADOR, SERVICIOS DEL HOGAR, CHAT…».

| Área | Estado | Dónde |
|---|---|---|
| Portada compacta con una sola barra («¿Dónde necesitas ayuda?») y perfiles debajo | 5 | `public/screens/home.js` |
| Buscador a pantalla completa (¿Dónde? / ¿Cuándo? / ¿Qué necesitas?), «Borrar todo», «Ver N profesionales» | 5 | `home.js` |
| Servicios del hogar: 7 tareas + «Otras tareas», búsqueda con varias tareas, coincidencias parciales aparte | 5 | SERVICIOS-HOGAR.md |
| Estimador por tareas (colada cuenta trabajo, no ciclo; sin cifra para especiales) | 5 | `public/shared/estimator.js` |
| Filtros con recuento real, «Quitar filtros», tareas, experiencia, «cada semana», explicación de conflictos | 5 | `public/screens/search.js` |
| Chat: burbujas #DA1163 / #F6F6F6, agrupación, cabecera con perfil y menú, fila de la reserva, nuevo compositor | 5 | `public/screens/booking.js` |
| Generador del primer mensaje («Usar», «Editar», «Escribir el mío»; nunca se envía solo) | 5 | `public/shared/mensajes.js` |
| Tarjeta de propuesta («PROPUESTA DE ANA», servicio / gestión / total) | 5 | `booking.js` |
| Perfil reordenado («Conoce a…», «Así trabajo», «En qué puedo ayudarte», «Cuándo puedo venir», «Qué cuentan otros hogares», «Antes de reservar») | 5 | `search.js` |
| Profesional: «¿En qué puedes ayudar?», «¿Cuánto cobras por hora?», «Te piden ayuda con…» | 5 | `public/screens/pro.js` |
| IA externa para generar mensajes | 1 | No se usa: el generador es local y no envía datos fuera. |

`npm test` da 86/86; el recorrido de navegador da 21/21 y `npm run recorridos` 11/11. Los 40 recorridos pedidos están ejecutados (el 33 con teclado emulado). Detalle en PRUEBAS-UX.md.

Última actualización: 21/12/2026 (buscador y experiencia de usuario). Rama `claude/great-wright-lqehsy` (PR #1).

Economía: ver MODELO-NEGOCIO-CHACHAT.md, COMISIONES.md, POLITICA-CANCELACIONES.md, ARQUITECTURA-FINANCIERA.md, INTEGRACION-PAGOS.md y PRUEBAS-FINANCIERAS.md. **Las tarifas son un escenario de pruebas no aprobado; no hay cobros reales.**

Estados: **1** no desarrollada · **2** maqueta visual · **3** parcialmente desarrollada · **4** implementada sin verificar · **5** probada correctamente en desarrollo · **6** verificada en producción · **7** bloqueada por una dependencia externa.

Ninguna función está en **6**: Chachat todavía no tiene un servidor de producción. GitHub Pages sirve una versión de pruebas que funciona solo en el navegador y guarda los datos en ese dispositivo.

## Auditoría: lo que se ha encontrado

| Problema encontrado | Gravedad | Estado |
|---|---|---|
| Acceso con un código fijo `123456` igual para todo el mundo y tokens de sesión generados con `Math.random` | Crítica | **Corregido**: código aleatorio por petición, guardado con hash, con caducidad, intentos limitados y reenvíos limitados. Tokens criptográficos guardados con hash |
| Sin envío real de códigos (respuesta 503 fuera de la demo) | Crítica | Integración con Resend (correo) y Twilio (SMS) lista; **7** hasta tener las claves |
| Las sesiones no caducaban y no había lista de dispositivos | Alta | **Corregido** |
| El cierre de cuenta «no se ejecutaba» | Alta | **Corregido**: borrado real y conservación anónima de los datos económicos |
| El cambio de contacto estaba «todavía no disponible» | Media | **Corregido** con código al contacto nuevo |
| La producción arrancaba con datos de ejemplo | Alta | **Corregido**: con `NODE_ENV=production` la base empieza vacía y no hay rutas de demo |
| El contacto profesional y la cuenta de cobro se «verificaban» con un botón | Alta | Contacto: se toma del código de acceso (real). Cobro: solo simulado en pruebas; en producción responde que está pendiente del proveedor (**7**) |
| Pagos con un proveedor simulado y tarjetas de prueba | Crítica | Cliente de Stripe Connect preparado y probado sin red; **7** (falta la clave de pruebas y conectarlo al flujo) |
| Sin migraciones de esquema ni copias de seguridad | Alta | **Corregido**: migraciones versionadas, copia antes de migrar, copias horarias y herramienta de restauración |
| Soporte con un único rol | Media | **Corregido**: administración, soporte y finanzas con permisos separados |
| No existían páginas públicas (ayuda, legal, contacto, precios, zonas…) | Alta | **Corregido** (los textos legales son borradores) |
| Se podían compartir teléfonos y correos antes de reservar | Media | **Corregido** (bloqueo con explicación) |
| El aviso «Perfiles de ejemplo» salía aunque no hubiera ejemplos | Baja | **Corregido** |
| Los ajustes de negocio solo se podían cambiar en el código | Media | **Corregido**: se editan en el panel, con motivo y registro |
| La versión de GitHub Pages guarda los datos en localStorage | Estructural | Se mantiene como versión de pruebas. Para el uso real hace falta el servidor (`Dockerfile` y `render.yaml` listos, sin desplegar) |
| Base de datos en un archivo JSON con un solo proceso | Estructural | Válida para el lanzamiento en una zona. Migrar a PostgreSQL al escalar (ARQUITECTURA) |

## Estado por funcionalidad

### Buscador de la portada (BUSCADOR-CHACHAT.md)
| Función | Estado | Evidencia |
|---|---|---|
| Tres desplegables ¿Dónde? ¿Cuándo? ¿Qué necesitas? con resumen y foco | 5 | e2e A1, A2 |
| Lugares sin tildes, por barrio, municipio o CP; mensajes de «no encontrada» y «sin cobertura» | 5 | e2e A2 y capturas (PRUEBAS-UX.md) |
| «Usar mi ubicación» | 4 | sin geolocalización en el navegador de pruebas |
| Una vez: hoy, mañana, fin de semana, fecha, flexible; mañana, tarde, hora, franja | 5 | `tests/buscador.test.js`, capturas |
| Semanal y quincenal: días, «cualquiera de ellos», visitas por semana, inicio, horario, duración, resumen | 5 | `tests/buscador.test.js`, capturas |
| Variante concreta por perfil en búsqueda, ficha y solicitud | 5 | `tests/buscador.test.js` (servidor) |
| Tipo de limpieza, duración, aviso de incompatibilidad con «Ampliar horario» o «Cambiar duración» | 5 | capturas |
| Asistente «Vamos a calcularlo juntos» | 5 | `tests/buscador.test.js` (estimador), capturas |
| Preferencias: productos, mascotas, presupuesto, orden, nota | 4 | filtros ya probados en escenarios; la pantalla no tiene recorrido propio |
| Botón con recuento real y protección frente a respuestas desordenadas | 5 | e2e A2 |
| Módulo personal único (próxima limpieza, seguir búsqueda, repetir) | 5 | e2e A12 (próxima limpieza) |

### Cuenta y acceso
| Función | Estado | Evidencia |
|---|---|---|
| Registro e inicio de sesión por correo o teléfono con código | 5 · envío real **7** | `tests/plataforma.test.js` P1, P2, P20 |
| Caducidad del código, límite de intentos y de reenvíos, no reutilizable | 5 | P1 |
| Prevención de cuentas duplicadas (contacto normalizado) | 5 | P1, P20 |
| Nombre tras el primer acceso; volver al punto donde estaba | 5 | e2e A7 y v7 |
| Dispositivos, cerrar sesiones y caducidad | 5 | P20 |
| Cambio de correo o teléfono con código | 4 | Sin prueba automática |
| Eliminación de cuenta | 5 | Prueba «Eliminación de cuenta» |
| Recuperación sin acceso al contacto (consulta a soporte) | 5 | P22 (ticket) |
| Una cuenta para cliente y profesional | 5 | P2, P20 |
| Producción sin demo, sin código universal y sin datos de ejemplo | 5 | `tests/produccion.test.js` |

### Cliente
| Función | Estado |
|---|---|
| Búsqueda por zona, código postal, fecha, hora, horas y frecuencia (una vez o semanal) | 5 (escenarios A, B, C y P3) |
| Compatibilidad completa, parcial y alternativas («7 de 8») | 5 (B) |
| Mapa de zonas aproximadas con precios | 5 (e2e A4) |
| Geolocalización «cerca de mí» → barrio más próximo | 4 |
| Filtros (precio, valoración, productos, mascotas, idiomas) | 4 |
| Presupuesto máximo como filtro | 3 |
| Favoritos | 5 (A) |
| Comparar profesionales | 4 |
| Chat, fotos en el chat, propuestas y contratar desde el chat | 5 (P4, P5) |
| Solicitud puntual y recurrente, aceptación, agendas | 5 (A, B, C, P6, P7) |
| Cambiar una visita o la serie, cancelar con política | 5 (C, H) |
| Ampliación de tiempo con precio, gestión y comisiones recalculados | 5 (D, finanzas 17 y 18) |
| Pagar por el tiempo real (termina antes → paga menos) | 4 (probado a mano; falta prueba automática) |
| Justificantes de pago descargables (no son facturas) | 5 (A, R35) · factura real **7** |
| Opiniones verificadas, una por visita | 5 (A) |
| Repetir con la misma persona | 5 (H) |
| Incidencias y su seguimiento | 5 (P22) |
| Vídeos en los perfiles | 1 (retirados por decisión previa; ver TAREAS) |

### Profesional
| Función | Estado |
|---|---|
| Alta paso a paso, guardado automático, foto, galería (sin metadatos de ubicación), tarifas, zonas, horario, mínimo, antelación, mascotas, productos e idiomas | 5 (F, P2) |
| Publicar, pausar, reactivar | 5 (P2, P19) |
| Aparecer en búsquedas desde otra cuenta | 5 (P3) |
| Agenda, bloqueos y vacaciones (excepciones) | 5 (B, F) |
| Aceptar, rechazar, contrapropuesta | 5 |
| «Mi saldo»: pendiente, disponible, próximo, transferido, en revisión y movimientos | 5 (finanzas 19–25, e2e C2) |
| Retiradas estándar e instantánea, idempotentes, con fallo y devolución | 5 con proveedor simulado (21, 22) · **7** Stripe Connect |
| Cuenta de cobro (IBAN validado, solo últimos 4 dígitos) | 5 simulada · **7** alta en el proveedor |
| «Mi nivel en Chachat», revisión manual y recurso | 5 (27, e2e C2) |
| Calculadora de ingresos | 5 (R35, e2e C2) |
| Desglose de comisiones en cada solicitud, con el porqué | 5 (1, R35, e2e A9) |
| Verificación de identidad | 3 (cola de revisión manual) · **7** proveedor |
| Responder a opiniones | 4 |

### Plataforma
| Función | Estado |
|---|---|
| Concurrencia: dos clientes, un hueco | 5 (E, P10) |
| Idempotencia de solicitudes, pagos y eventos del proveedor | 5 (E) |
| Permisos: nadie ve datos de otra cuenta | 5 (P21) |
| Persistencia tras reiniciar | 5 (P24) |
| Panel: métricas, colas, consultas, ajustes, equipo y registro de actuaciones | 5 (P22) |
| Notificaciones dentro de la app con enlace directo | 5 · correo, SMS y push **7** |
| Web pública: ayuda, contacto, seguridad, precios, zonas, páginas locales y legal | 5 (capturas v7) |
| PWA instalable y sin conexión (Pages) | 5 |
| Motor de tarifas versionado con aprobaciones (sin tarifas aprobadas en producción) | 5 (26, P22) |
| Copia inmutable de condiciones por reserva | 5 (26, 27) |
| Preautorización al solicitar, anulación al rechazar, retirar o caducar | 5 (3, 4, 12, 13) |
| Retención por visita en recurrentes (48 h antes) y cobro 2 h después | 5 (10, 11, R35) |
| Comisión de captación única y atómica | 5 (1, 2, 29) |
| Cancelaciones por tramos con compensación a la profesional | 5 (5–9) |
| Libro contable de doble entrada y conciliación | 5 (30, R35) |
| Incidencias con retención y resoluciones del equipo (devolución total o parcial, pago, ausencia, compensación) | 5 (23, 24, R35) |
| Promociones con financiador, desactivadas por defecto | 5 (28) |
| Panel financiero con filtros y exportación CSV/Excel | 5 (R35, e2e C3) |
| Simulador de rentabilidad (100 a 50.000 clientes) | 5 (e2e C3) · estimación, no datos reales |
| Pagos reales (Stripe Connect) | 3 (cliente preparado, sin conectar) · **7** cuenta de Stripe de Chachat |
| Despliegue en servidor | 3 (Dockerfile y render.yaml sin probar aquí: no hay Docker en el entorno) · **7** autorización y cuenta |
