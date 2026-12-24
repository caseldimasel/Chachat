# Rediseño visual · estado

Aplicado sobre el proyecto existente sin tocar modelo de datos, permisos, rutas, autenticación, pagos, chat ni reservas.

## Hecho

- **Tokens** (`public/styles.css`): marca `#DA1163`, fondo `#FFFFFF`, texto `#202023`, apoyo `#656569`, divisores `#E6E6E8`, superficies `#F6F6F6`. Los alias antiguos (`--frambuesa`, `--petalo`, `--verde`…) apuntan a la paleta nueva; sin degradados, sombras de tarjeta, tarjetas rosadas ni etiquetas verdes o ámbar. Seleccionado: rosa sólido y blanco (días, horas, calendario, opciones) o neutro oscuro y blanco (selectores secundarios, pin del mapa no elegido). Errores: icono «!» y mensaje junto al campo, foco visible.
- **Tipografía**: DM Sans 400/700 con `display=swap` y alternativa de sistema. Título 30/34, sección 22/28, nombre 18/24, cuerpo 16/22, notas 14/20, pestañas 11/15.
- **Medidas**: 20 px laterales, acciones de 52 px, radios de 14 px, fotos de 20 px, iconos de trazo uniforme 1,75.
- **Vista 06 (resultados)**: búsqueda editable en dos líneas con volver + botón circular de filtros; número de coincidencias y «Ordenar»; retrato 350 × 248 con solo guardar y vídeo («Conoce a Ana · 18 s», sin partir); nombre y valoración en una línea; ubicación y experiencia; compatibilidad; importe y tarifa. Alternativas «Si puedes cambiar la hora» con el horario distinto o «Puede 7 de 8 fechas» y enlace «Ver con este cambio»; listado completo en `/resultados/alternativas`. «Mapa» flota centrado sobre la navegación y el contenido final tiene margen para no quedar tapado.
- **Vista 09 (perfil)**: retrato redondeado con volver, guardar y vídeo; tarifa, horario, reseñas, historial; barra con «Escribir» y la acción principal.
- **Retratos**: `foto` de demo `demo:ana` → `public/fotos/ana.jpg` con `object-fit: cover` y posición 50 % 40 % (ajustable con `photoPos`); el mismo archivo en avatar, mapa, presentación y «Así te ven». Sin foto: iniciales sobre gris claro.
- **Marca**: `public/marca/` con firma, palabra y símbolo en blanco y en rosa, avatar y favicon.
- **Navegador de escritorio** (≥ 960 px): panel de marca a la izquierda con accesos a cada parte de la demo y al selector de cuentas; la app queda en una columna móvil de 390 px.

## Versión web y perfiles de ejemplo

- Sin barra de «demo»: la app se ve como un producto. Las cuentas de ejemplo se abren desde **Cuenta**.
- En pantallas de 900 px o más: navegación arriba con el logotipo, resultados en tres columnas, perfil en dos columnas con la foto fija y paneles como diálogos centrados.
- Instalable desde el navegador (manifiesto, iconos y service worker que no guarda la API) cuando se sirve por HTTPS; «Instalar Chachat» en Cuenta explica cómo hacerlo en iPhone, Android y ordenador.
- 11 perfiles de ejemplo nuevos en Pozuelo, Somosaguas, Pozuelo Estación, Aravaca, Majadahonda y Carabanchel. Cada uno lleva el aviso «Perfil de ejemplo: persona y opiniones inventadas».
- Se quitan los vídeos: el perfil muestra fotos de los trabajos (hasta 6) que sube la profesional desde «Tu presentación».
- El mapa cubre ya del oeste de Majadahonda a Retiro.

## Más fácil y más personal

- Portada en una sola pantalla: dónde, qué día, a qué hora y cuántas horas, con botones grandes (sin pantallas intermedias). Debajo, las personas de la zona con su foto y un botón «Escribir a …».
- Solo limpieza del hogar: desaparece el selector de servicio; las tareas (a fondo, plancha, cristales…) se eligen al pedir la visita.
- Perfil: «Escribir a …» es el botón principal; pedir visita queda como segundo paso.
- Chat: cabecera con la foto y el nombre de la persona, presentación al empezar, frases rápidas en una sola fila y botón grande «Pedir visita a …» con día, hora y horas en botones.
- Si nadie puede en esa fecha, se muestran las personas que trabajan cerca para preguntarles directamente.
- Texto base de 17 px y botones de 52–60 px, pensados también para personas mayores.
- Alta profesional: portada explicada en cuatro pasos, la foto primero y lo opcional plegado en «Más detalles».
- Fotos de banco de imágenes con licencia (aportadas por el cliente) en Lorena, Yolanda y Mercedes; siguen marcadas como perfiles de ejemplo.

## Buscador desplegable, contratar desde el chat y tiempo real

- Buscador tipo Airbnb: tres filas (Dónde, Cuándo, Horas) que se despliegan una a una; calendario mensual, hora de llegada en un desplegable y horas con − / +.
- Ningún botón en negro; los botones siempre en una línea (en móvil, las tarjetas de personas son horizontales).
- Letra base de 16 px.
- Chat: «Contratar a …» abre un calendario con solo los días y horas libres de esa persona (`GET /api/profiles/:id/availability`); la solicitud la tiene que aceptar ella.
- Fotos en el chat (JPG/PNG reducidas en el navegador, sin datos de ubicación).
- Tiempo real: si necesita más, pide una ampliación durante la visita y el cliente decide; si termina antes, indica el tiempo trabajado y se cobra ese tiempo (en tramos de 30 min, con su mínimo por visita).

## Provisional (falta material del paquete de diseño)

Solo ha llegado la imagen de portada. Para cerrar el rediseño hacen falta:

- `marca/chachat.svg`, `marca/firma.svg`, `marca/isotipo.svg`, `marca/avatar.png`: los PNG actuales están recortados de la portada (válidos en pantalla, no en vectorial).
- `fuentes/` (DM Sans): desde el 24/12/2026 va dentro de la app (`public/fuentes/`).
- `fotos/`: el retrato de Ana está recortado de la portada (baja resolución). Elena, Lucía y el resto usan iniciales.
- `pantallas/` (PNG 780 × 1688), `Funciones.md`, `referencias.html`, `chachat.css` y el manual en PDF: sin ellos no se ha podido comparar ruta por ruta a escala 50 %.

## Diferencias pendientes

- Comparación geométrica de las 39 rutas con los PNG de referencia (bloqueada por lo anterior).
- Vista 14 (chat y propuesta formal): solo se han aplicado los tokens; la separación conversación / propuesta ya existía y no se ha reordenado.
- El mapa sigue siendo el esquema propio del proyecto (zonas públicas), no un mapa real de teselas.

## Limpieza recurrente (varios días a la semana, durante meses)

- Buscador, «Cuándo»: selector **Un día / Cada semana**. En semanal se eligen los días (L M X J V S D), la hora de llegada, cuándo empieza, cuánto dura (1, 2 o 3 meses, o sin fecha final, que se renueva en bloques de 4 semanas) y cada cuánto (todas las semanas o una sí y otra no).
- Resultados: «Puede venir las N fechas» y el precio por visita con una estimación mensual (`precio × días × 4,33`).
- Tarjetas de persona: «Cada semana o trabajo fijo» cuando acepta series o trabajo estable.
- Chat, «Contratar a X», con el mismo selector. Solo se pueden marcar los días de la semana en que trabaja, y las horas son las que tiene libres en todos los días elegidos. El resumen dice cuántas visitas puede hacer. Si alguna semana está ocupada, esa fecha se quita (`spec.removed`) y se avisa. Ella tiene que aceptar la solicitud.
- Cada visita se paga después, por el tiempo real.
