# Marca en el producto

Fuente: `docs/marca/Chachat-Manual-Marca.pdf` (manual de marca aportado por el cliente). Este documento dice dónde y cómo se aplica cada punto en la app.

| Punto del manual | Aplicación |
|---|---|
| 01 · Idea: «Una conversación antes de abrir la puerta» | La portada enseña una conversación que se escribe sola («Primero, habláis»), marcada como ejemplo. |
| 02 · Firma Ch@chat; en texto se escribe «Chachat» | Todos los logotipos usan el dibujo **Ch@chat** extraído del archivo maestro del manual (`public/marca/chachat*.png`, 1040 px de ancho). En textos, títulos, etiquetas y `alt` se escribe «Chachat». |
| 03 · Cuatro usos | `chachat.png` (rosa sobre blanco), `chachat-blanca.png` (inversa sobre rosa y sobre tinta), `chachat-tinta.png` (monocroma para documentos). |
| 04 · Proporciones | Firma de 120 px o más (130 px en inicio y cabecera); isotipo desde 24 px; favicon propio de 16 y 32 px (`favicon-16.png`, `favicon-32.png`); icono de app con el 15 % de margen (`app-192.png`, `app-512.png`, `avatar.png` 1080 × 1080) y versión *maskable*. |
| 05 · Color | Rosa #DA1163 solo para acción principal y selección; blanco de fondo (`body` pasa a blanco); texto #202023, apoyo #656569, línea #E6E6E8, fondo #F6F6F6. Superficie rosa grande solo en la entrada, la cabecera de la portada y la banda «¿Ayudas en casas?». Errores con icono «!» y explicación. |
| 06 · Tipografía DM Sans | Escala del manual: pantalla 30/34 · 700, sección 22/28 · 700, perfil 18/24 · 700, texto 16/22 · 400, botón 16/22 · 700, apoyo 14/20 · 400. La portada amplía el titular («Hoy no friegas.», 53 px en un móvil de 390 y 112 px en escritorio). La letra va dentro de la app (`public/fuentes/`, licencia OFL): no se pide a Google. La letra manuscrita solo en el logotipo. |
| 07 · Lenguaje | Lema «La confianza empieza con un chat.»; «Encuentra a alguien de confianza para tu casa»; «Elige tu zona, tu horario y tu tarifa» para profesionales. Se sustituyen «ella» y «la profesional» por «quien viene a casa» (cliente) o «quien presta el servicio» (legal, gestión). |
| 08 · Fotografía | Retratos del manual (Ana, Diego, Carmen) en perfiles de demostración, con mujeres y hombres en el mismo papel. Siguen marcados como perfiles de ejemplo ficticios: el manual indica que son imágenes generadas con IA. En perfiles reales, solo fotos autorizadas de quien presta el servicio. |
| 09 · Producto | Inicio con firma rosa de 130 px en un móvil de 390 px; el logotipo enlaza a inicio con nombre accesible «Chachat, inicio» y la imagen queda decorativa (`alt=""`). |
| 10 · Redes | Avatar cuadrado 1080 × 1080 con margen incluido (`avatar.png`). Biografía sugerida usada en el pie y en la descripción de la web. |
| 11 · Consistencia | Nunca se escribe Ch@chat con una fuente; sin sombras, contornos ni degradados en la firma; no se pone una segunda @ junto a la firma. |

## Entrada y dibujos
- **Entrada:** el logo se escribe a mano. No es una letra parecida: el trazo descubre el dibujo original (`chachat-blanca.png`). Al acabar, el rosa se recoge y pasa a ser la cabecera de la portada; en las demás pantallas, sube. `public/index.html` (`#intro`) y `public/intro.js`.
- Una vez por sesión, un toque la salta y con «reducir movimiento» no aparece.
- **Dibujos:** un objeto por tarea, plano, con los colores de la marca y sin degradados. El mismo dibujo sirve sobre blanco y sobre rosa. `public/screens/dibujos.js`.

## Buscador de la portada

Tres decisiones, en este orden: **¿Qué necesitas?** (tipo de servicio), **¿Cada cuánto?** (un día o cada semana) y **¿Dónde?** (ciudad o municipio, no barrio: Madrid, Pozuelo de Alarcón, Majadahonda, Alcobendas; también acepta un código postal). El día y la hora se eligen en el paso siguiente. Una búsqueda por ciudad incluye a quien trabaja en cualquier barrio de esa ciudad.

## Resto de pantallas

- **Títulos de pantalla** en el cuerpo (acceso, ayuda, precios, zonas, legal, propuestas…) a 30/34 · 700, como «Pantalla» del manual.
- **Ejemplos del manual en el producto**: «¿Cuándo te viene bien?» (calendario), «Hablar con Ana» (botones de perfil y resultados), «El viernes no hay huecos. ¿Probamos el sábado?» (sin resultados, con el botón para probar el día siguiente si hay alguien), «Ana propone las 11:00. ¿Te viene bien?» (aviso de cambio de hora).
- **Rosa solo para acción y selección**: los mensajes propios del chat y la tarjeta «Próxima visita» del modo profesional pasan a tinta; el rosa grande queda para la portada y la portada de profesionales.
- **Documentos**: el recibo en pantalla y el PDF usan la firma monocroma (tinta sobre blanco); el PDF lleva la firma como imagen del archivo maestro, no el nombre compuesto con una fuente.
- **Retratos en círculo** en avatares (también en el menú del perfil profesional).
- **Estados vacíos con una acción concreta** (por ejemplo, solicitudes del profesional → «Revisar disponibilidad»).
- **«Cómo funciona»** con los mismos pasos que la portada: Encuentra, Habla, Reserva y Paga por el tiempo real.

## Pendiente de marca

- Archivos vectoriales (SVG) de la firma y del isotipo: el PDF solo trae mapas de bits de alta resolución; los PNG actuales salen del archivo maestro a 2190 px.
