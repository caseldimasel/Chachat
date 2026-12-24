# Resultados de pruebas

Fecha de ejecución: 18 de diciembre de 2026 (Node 22, Chromium de Playwright). Datos de demo relativos al lunes 21 de diciembre de 2026.

## Escenarios A–G contra el servidor (`npm test`)

Se ejecutan por HTTP contra un servidor real con una base temporal. **9 de 9 correctos.**

| Prueba | Qué se comprueba | Resultado |
|---|---|---|
| **A** · una hora el viernes 17–18 en Chamberí | Ana aparece como coincidencia exacta a 18 €; Diego (mínimo 2 h) no; guardar favorita; el mensaje «¿Podemos empezar por el baño?» reenviado con el mismo id no se duplica; solicitud enviada; Ana no ve la dirección antes de aceptar; Ana acepta; importe reservado antes de la visita; empezar, terminar, confirmar y cobrar 18 €; confirmar dos veces no cobra dos veces; recibo y PDF «Sin valor fiscal»; una sola opinión (la segunda devuelve 409) | Correcto |
| **B** · martes y jueves 10–12, 4 semanas | Elena 8/8, 32 € por visita, 64 €/semana, 256 € en total; Lucía 7/8 con la frase «Lucía puede 7 de 8 fechas… puede empezar a las 11:00»; con la alternativa, 8 visitas y 240 €; Lucía acepta; su agenda tiene 8 visitas, el segundo jueves a las 11:00; la reserva aparece en Próximas de la clienta; esos huecos dejan de estar libres | Correcto |
| **C** · Elena L–V 9–10, 4 semanas | 20 visitas, 80 €/semana, 320 €; al quitar un miércoles, 19 visitas y 304 €; Elena acepta; propuesta de mover un viernes a las 12:00, la otra cuenta la rechaza y se mantiene la cita original confirmada | Correcto |
| **D** · ampliación de 30 min | Si cabe y se acepta: 32 € → 40 € (+8 €); si se rechaza: 32 €; si caduca (15 min): se mantiene la hora de fin y 32 €; con otra visita justo después, no se ofrece y el servidor la rechaza | Correcto |
| **E** · concurrencia y seguridad | Dos clientes, mismo hueco, aceptaciones simultáneas: una 200 y otra 409; doble toque con la misma clave: una sola solicitud; evento duplicado del proveedor: un único cobro; devolución parcial sin confirmación rechazada, con confirmación aplicada al recibo y a los ingresos (32 → 24 €); acceso de terceros denegado (403) a dirección, conversación, recibo, expediente de incidencia y gestión; el perfil público no contiene contacto ni id de usuario; búsqueda sin zona devuelve un error claro y por barrio funciona sin ubicación ni mapa | Correcto |
| **E2** · estados de pago | Tarjeta 3155 → «requiere acción»; 0002 → «fallido»; 1117 → «Estamos comprobando el pago» | Correcto |
| **F** · perfil nuevo | Sin vídeo, 17 €/h, mínimo 2 h, martes 9–13 salvo el segundo martes; «Acepto una hora» con mínimo de 2 h se rechaza; no publica sin método de cobro; publicado aparece como nuevo, sin opiniones, cubre 3 de 4 martes; no aparece para una hora y el servidor rechaza una solicitud de una hora; al pausar desaparece | Correcto |
| **G** · relación estable | Retiro L–V 9–13 = 20 h con Sara; Sara cambia el viernes a 9–12 → 19 h; aceptar una versión antigua devuelve 409; ambas aceptan v2 → «Pendiente de formalización», sin cargos ni pagos; resumen «BORRADOR»; un tercero no puede verla | Correcto |
| Horario de verano | Una visita semanal a las 10:00 conserva las 10:00 antes y después del cambio de hora de marzo | Correcto |

## Recorrido de interfaz (`npm run e2e`)

Navegador a 390×844, en español y zona horaria de Madrid. **18 de 18 pasos correctos**, sin errores de página.

- **Prueba A completa por la interfaz**: inicio → zona → una vez → viernes 17:00–18:00 → resultados (Ana, 18 €) → mapa → guardar como invitada (corazón + «Deshacer») → perfil → mensaje como invitada → acceso con código → el texto se recupera → con la ventana reducida a 480 px de alto (teclado abierto) el botón **Enviar** sigue visible → solicitud con «Enviar solicitud · 0 € ahora» → Ana acepta desde **otra cuenta** → Marina la ve confirmada → reloj de demo → Ana empieza y termina → Marina **confirma y paga 18 €** → recibo de prueba → una única opinión → tras **recargar** la página todo sigue igual.
- **Prueba B por la interfaz**: calendario semanal martes y jueves, «64 € por semana · 8 visitas · 256 €», «Si puedes cambiar algo» muestra a Lucía 7 de 8, «Ver con este cambio» → 8 visitas en 4 semanas, 240 € → Lucía acepta → su agenda muestra «De 11:00 a 13:00».
- **Anchuras**: sin desplazamiento horizontal a 320, 360, 390 y 430 px en inicio, resultados, perfil, resumen, Hoy, agenda semanal, reservas y cuenta.

Además se recorrieron a mano (con el mismo navegador automatizado) las pruebas **C** (resumen: quitar un miércoles → «19 visitas · 304 €»), **F** (alta completa de Nora hasta publicar y verla en Hoy) y **G** (propuesta, nueva versión 20 h → 19 h con tachado, acuerdo de ambas partes y aviso de «Pendiente de formalización»), sin errores.

## Capturas (390×844, 2×)

En [`docs/capturas`](capturas): `01-inicio`, `02-resultados`, `03-mapa`, `04-perfil`, `05-calendario-semanal`, `06-resumen`, `07-solicitud-profesional`, `08-recibo`, `09-agenda-profesional`.

## Revisión de primera impresión en móvil

Corregido durante la revisión:

- La hora de fin usaba un selector de hora nativo que, según el idioma del navegador, mostraba formato de 12 h y se cortaba: ahora es una lista de horas en formato 24 h.
- En la solicitud profesional, los tres botones no cabían a 390 px: «Aceptar» ocupa ahora una fila propia y «Rechazar» y «Proponer cambio» comparten la segunda.
- En la hoja de búsqueda del inicio, los valores vacíos heredaban el estilo de los estados vacíos (centrados y sangrados).
- En la agenda semanal, las etiquetas de hora estaban desplazadas una hora respecto a la rejilla.
- Las pestañas segmentadas desbordaban 4 px a 320 px.
- Se marcaron como «(simulada)» las insignias de identidad y cobro de los perfiles de demo.
- El inicio muestra «Confirmar y pagar» cuando la visita está pendiente de cierre (antes decía «Visita confirmada»).
- «0 años de experiencia» ya no aparece en perfiles nuevos.

## Contraste de colores (WCAG 2.1)

| Uso | Colores | Relación |
|---|---|---|
| Texto blanco sobre frambuesa (botones, cabecera) | #FFFFFF / #C2185B | 5,87 : 1 |
| Ciruela sobre porcelana (texto principal) | #32152A / #FFF5F9 | 15,42 : 1 |
| Ciruela suave sobre porcelana (texto secundario) | #6B4A5F / #FFF5F9 | 7,11 : 1 |
| Frambuesa sobre blanco (enlaces, precios) | #C2185B / #FFFFFF | 5,87 : 1 |
| Frambuesa sobre pétalo | #C2185B / #FFD8E8 | 4,54 : 1 |
| Verde sobre su fondo (confirmado) | #176349 / #E3F3EC | 6,27 : 1 |
| Ámbar sobre su fondo (avisos) | #8A4B00 / #FFF1DC | 6,11 : 1 |
| Rojo sobre su fondo (errores) | #A3142F / #FDE7EB | 6,60 : 1 |
| Chicle sobre ciruela («Deshacer» en avisos) | #FF76AD / #32152A | 6,62 : 1 |

Todas las combinaciones de texto superan 4,5 : 1. El rosa chicle (#FF76AD) sobre blanco (2,49 : 1) solo se usa en elementos decorativos, como el trazo de pincel.

## No probado

- Lectores de pantalla reales (VoiceOver, TalkBack): se usaron roles, etiquetas y regiones `aria-live`, pero no se ha probado con usuarios.
- Navegadores Safari y Firefox, y teclados virtuales reales.
- Carga y varias instancias del servidor (ver limitaciones en las integraciones pendientes).
