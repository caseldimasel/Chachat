# Plan de trabajo

## Ampliación del 22-12: fases A–K (la relación completa)
| Fase | Contenido | Estado |
|---|---|---|
| A | Calendario público, disponibilidad y reserva por horas | **Hecha** (pruebas 131–145) |
| B | Calendario profesional y desplazamientos | Existe (día, semana, mes, lista, trayectos, bloqueos, casas externas). Pendiente: «Estoy disponible este día» y descansos |
| C | Calendario compartido y espacio privado de cada relación | **Primera parte hecha**: `/relacion/:id` con próxima visita, chat, aplazar/cancelar, visitas habituales y pago. Falta: calendario compartido en vista de mes |
| D | Chat con acciones de la relación y tarjetas con estado | Parcial: propuestas, cambios y ampliaciones ya son tarjetas; falta la próxima visita fija arriba y el menú de acciones |
| E | Tareas diarias, semanales, mensuales y «Preparar la visita» | Por construir (antes Fase 4) |
| F | «Lo que hemos acordado», historial de acuerdos y registro de horas | Por construir |
| G | Pagos por visita, semanales, quincenales y mensuales | Por visita, cada semana y cada mes **hechos con el proveedor simulado** (cobros individuales agrupados por periodo). Quincenal no se ofrece. Con dinero real: BLOQUEOS B-02 y B-13 |
| H | Excepciones reales (ver CASOS-REALES-Y-EXCEPCIONES.md) | Parcial |
| I | Contratación laboral (hogar y empresa) | Solo preparación de datos y guía; nada se presenta ni se marca como confirmado (BLOQUEOS B-09, B-12) |
| J–K | Pruebas, accesibilidad, rendimiento y producción | Continuo |

Orden de la sección 57 del encargo. Cada bloque se da por terminado solo cuando se puede usar de principio a fin, tiene pruebas y se ha navegado en el navegador.

## Fase 0 · Preservación — hecho
- Todo el trabajo anterior está en git y en el PR #1. No se ha borrado ninguna funcionalidad.

## Fase 1 · Estabilización — en curso
- [x] Navegación centralizada (`routeOf`/`hrefOf`) y rastreador de rutas en condiciones de GitHub Pages (errores 02–05).
- [x] Única fuente de precios (`planPrices`) y caso obligatorio de 8 visitas (error 06).
- [x] Precios públicos desde el motor y niveles retirados de la interfaz (error 07).
- [x] Plazo de respuesta antes del inicio (error 08). Portada (09). Mapa con un resultado (10).
- [ ] Estados de la visita centralizados: tabla de transiciones válidas en un módulo, separada de los estados del pago (sección 22).
- [ ] Limpieza interna de niveles en el esquema de tarifas y en administración (dejar una sola comisión profesional), conservando las copias de las reservas antiguas.

## Fase 4 · Organización cotidiana — siguiente (prioridad de producto)
Se adelanta a las fases 2 y 3 porque es el núcleo de la retención (secciones 15 a 21) y ahora mismo no existe.
1. Modelo de datos: preferencias del hogar (nivel 1), tareas habituales por vivienda con rutinas por día (nivel 2) y tareas de cada visita (nivel 3), con prioridad «imprescindible» o «si queda tiempo».
2. «Preparar la visita» para el hogar: desde portada, Mi hogar, Mis visitas y chat. Marcar o desmarcar, añadir, nota, «Solo para esta visita / Para las próximas / Guardar como habitual», «Repetir las tareas del martes anterior». Confirmación «Carmen podrá verlo», sin afirmar que lo ha leído.
3. Vista profesional: tareas visibles en Hoy y en la visita; aviso discreto «Jaime ha añadido dos tareas desde ayer»; marca de «visto» real.
4. Lista durante la visita (estados opcionales) y resumen al terminar con pendientes trasladables.
5. Aviso de tiempo estimado («Puede que necesites algo más de tiempo») sin cambiar el precio solo.
6. Bloqueo de cambios silenciosos con la visita en curso: lo nuevo entra como petición adicional.

## Fase 5 · Situaciones reales
- «Todavía no ha llegado» (hogar), «No consigo entrar» guiado (profesional), retraso con opciones de hora de fin.
- Terminar antes y corrección de horas olvidadas con historial y doble confirmación.
- Pagos en efectivo, externos o parciales en visitas de Chachat, con confirmación de la otra parte y sin cobro doble (secciones 30 y 31). Esto requiere decisión comercial: ver DECISIONES-DE-PRODUCTO.md, D-07.
- Vacaciones del hogar con opciones; sustitución temporal sin compartir accesos.

## Fases 2 y 3 · Pulido de experiencias
- Portada personalizada en sus cinco situaciones (sección 11); hoy existen la próxima visita y retomar la búsqueda.
- Miembros del hogar con permisos (sección 14).
- Hoy profesional: tareas y notas visibles en la tarjeta de la visita.
- Exportar la agenda en ICS.

## Fase 6 · Economía
- Envíos programados a la cuenta (semanal, quincenal, mensual), análisis del mínimo de 10 €.
- Simulador interno con los escenarios A, B y C de la sección 42 (hoy existen `npm run rentabilidad` y la hipótesis A).

## Fases 7–9
- Revisión WCAG con lector de pantalla, rendimiento (peso de las fotos), cuentas de demostración Jaime, Patricia, Elena y Carmen coherentes entre sí, y las 130 pruebas de la sección 55 en PRUEBAS-CHACHAT.md.
- Preparación para producción: ver BLOQUEOS-PRODUCCION.md.
