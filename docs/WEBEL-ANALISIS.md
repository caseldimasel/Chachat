# Análisis de la referencia pública (Webel) y comparación con Chachat

Fuente: el centro de ayuda público de Webel (https://help.appwebel.com/es/), leído el 21/12/2026: 58 artículos de las colecciones para clientes y profesionales. Todo lo de abajo está **resumido con nuestras palabras**, y se ha usado solo para entender qué necesidades hay que cubrir. No se ha copiado código, texto, marca ni diseño, ni se ha accedido a nada privado.

## Qué documenta Webel y qué hace Chachat

| Tema | Regla pública de Webel (resumen) | Fuente | Chachat |
|---|---|---|---|
| Retención del pago | Al solicitar se hace una preautorización, que se cobra cuando el profesional acepta. Si se rechaza, caduca o se cancela, se anula | /articles/13449169, /8355978 | Preautorización al solicitar (si la visita es en ≤ 6 días); se anula al rechazar, caducar o retirar. Cobro 2 h después de terminar (configurable: al aceptar). Proveedor simulado; Stripe preparado (INTEGRACION-PAGOS.md) |
| Pago de servicios recurrentes | Preautorización 48 h antes de cada servicio y cobro 2 h después de terminar | /8357770 | Lo mismo por visita: retención antes y cobro al terminar |
| Plazo de reclamación | 24 h desde que termina (72 h en reformas). El importe se retiene hasta resolver; el profesional tiene 24 h para responder | /8357767, /8357844 | Incidencia desde la visita durante `closeReviewHours` (48 h, configurable). El cobro a la profesional queda retenido; soporte resuelve desde el panel |
| Saldo del profesional | Pendiente → disponible tras el plazo de seguridad; transferencia estándar o instantánea con coste | /8358347, /8358349, /8358353 | «Mi saldo» con pendiente, disponible, próximo, transferido y en revisión. Retirada estándar (gratis) o instantánea (1,5 % en el escenario de pruebas) |
| Antelación mínima | Las solicitudes necesitan entre 12 y 15 h de antelación. Si el profesional envía una propuesta por chat, no hay límite | /8357798, /8358429 | Antelación mínima por profesional (12 h por defecto). Las propuestas desde el chat las crea la profesional |
| Reserva mínima | Importe mínimo por reserva; si no se alcanza, se paga la diferencia | /8560251 | Duración mínima y reserva mínima en euros por profesional y por tarifa (`minBookingCents`); se muestra «hasta el importe mínimo» en el resumen |
| Cambios de fecha | Antes de aceptar se edita la solicitud. Después, el profesional manda una propuesta y hay 15 min para aceptarla | /8357848 | Cambio de una visita o de la serie, que la otra parte acepta o rechaza; mientras tanto vale lo acordado |
| Cambio de dirección | No se cambia en un servicio ya solicitado: se cancela y se vuelve a solicitar | /8357858 | Igual (la dirección va ligada a la solicitud) |
| Cancelación | Gratis con más de 24 h. Si es tardía, se paga un porcentaje al profesional. Hay causas justificadas que devuelven el 100 % | /8357759, /8419743, /8419749 | Tramos configurables: 0 % con 24 h o más, 25 %, 50 % y 75 %; la compensación va a la profesional y la gestión se devuelve. Causa justificada con revisión de soporte |
| Cancela el profesional | Se anula la retención sin gestión del cliente; si es de última hora se crea una oportunidad para otros profesionales | /8357752, /8357841 | Se anula sin cargo y se ofrece la búsqueda de sustitución con las mismas fechas |
| Cliente ausente | El profesional espera 30 min, aporta una prueba y cobra el 70 % | /8358270, /8358277 | Botón «No había nadie» tras 30 min; soporte revisa y aplica hasta el % de la tarifa (100 % en el escenario de pruebas; decisión comercial pendiente) |
| Chat y datos de contacto | Se bloquean mensajes o chats con datos de contacto hasta que hay una reserva | /8448195, /8448316 | **Implementado**: se bloquean teléfonos, correos y enlaces hasta que hay una visita aceptada, con explicación |
| Bloquear a un cliente | Desde el chat | /8358295 | Bloquear y denunciar desde el chat |
| Suspensión de anuncios | Por desviar servicios fuera, no presentarse, cancelaciones repetidas, datos de contacto en fotos, amenazas… | /8358380 | Normas de convivencia y suspensión desde el panel, con motivo y registro |
| Ocultar el anuncio | No se borra; se oculta y se vuelve a publicar | /8358383 | Pausar y reactivar el perfil (las visitas confirmadas se mantienen) |
| Horario y bloqueos | Horario habitual y eventos en el calendario | /8358388 | Disponibilidad semanal, excepciones y bloqueos |
| Zonas | El perfil solo se muestra en sus zonas; no hay extras por desplazamiento | /8358391, /13611335 | Zonas y radio; sin extras por desplazamiento |
| Verificación | La identidad (tick) la verifica la pasarela de pagos cuando lo requiere | /8358412, /8358416, /8358420 | Igual: identidad y cuenta de cobro las verificará Stripe. No se muestra ninguna verificación que no exista |
| Factura | Filtro «Profesionales con factura»; Webel factura sus gastos de gestión | /13454853 | Recibo descargable «sin valor fiscal». La facturación real está pendiente de decisión fiscal |
| Seguridad Social | En limpieza doméstica, el empleador (el hogar) da de alta al trabajador salvo que contrate a una empresa. Webel no lo gestiona | /13187255 | Explicado en la ayuda como texto pendiente de validación jurídica. **Riesgo clave**: ver LANZAMIENTO |
| Equipos | Permite perfiles «Equipo» | /10714128 | **No** se permiten: solo particulares que limpian personalmente (decisión de Chachat) |
| Contratación por oportunidades | En algunas categorías se publica una «oportunidad» y los profesionales aplican | /8357813 | No implementado; Chachat usa contratación directa tras el chat. Posible mejora |
| Aplazamiento | Un servicio puntual ya empezado puede aplazarse hasta 30 días sin reclamar | /18570842 | No implementado (TAREAS-PENDIENTES) |
| Cobertura | Más de 50 ciudades en España y algunas del Reino Unido | /8357877 | Madrid y alrededores (17 zonas) |

## Lo que Chachat hace de forma distinta, a propósito

- Cobra por el tiempo real trabajado y permite pedir ampliaciones aceptadas expresamente.
- El buscador comprueba series semanales completas y explica qué fecha falla y qué alternativa hay.
- Solo admite personas particulares: no hay equipos ni empresas.
- Ninguna valoración, estadística ni verificación es inventada. Los perfiles de ejemplo solo existen en la versión de pruebas y van marcados.

Las páginas públicas de Webel (portada y app) no se han analizado a fondo en esta sesión: solo se leyó el centro de ayuda, que es donde están las reglas de funcionamiento.


## Comisiones y niveles (añadido con el motor económico)
- **Webel publica** que hay una comisión de gestión y un extra en el primer servicio con un cliente nuevo, y que ambos dependen del nivel (Bronce, Plata, Oro, Diamante).
- **No publica** los porcentajes ni los requisitos exactos.
- Los valores de Chachat (5 % de gestión para el cliente; 8/7, 8/5, 7/3 y 6/0 por nivel) son una **propuesta propia de pruebas**, no atribuible a Webel. Ver MODELO-NEGOCIO-CHACHAT.md.
