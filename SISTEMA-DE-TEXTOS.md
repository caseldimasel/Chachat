# Sistema de textos

## Textos nuevos (rediseño de buscador, servicios y chat)
- **Tareas:** `tasksText(ids)` da «Limpieza, colada y plancha» o «Limpieza, colada y 2 tareas más». `tasksPhrase(ids)` da «la limpieza, la colada y la plancha» (`public/shared/catalog.js`).
- **Mensajes:** `cuandoTexto(spec)` da «los martes y jueves de 10:00 a 13:00». `mensajeInicial(...)` da «Hola, Ana. Estoy buscando a alguien que pueda venir … ¿Te vendría bien ese horario?». Sin nombre devuelve una cadena vacía. `sugerencias(...)` devuelve como mucho tres (`public/shared/mensajes.js`).
- **Textos revisados:**
  - «Has enviado tu solicitud a Ana».
  - «Todavía no has guardado a nadie».
  - «¿Cuánto cobras por hora?», «¿Qué días puedes trabajar?», «¿En qué puedes ayudar?».
  - «Te piden ayuda con…», «Disponible para tus N fechas».
  - «Puede venir si cambias la hora» (sustituye a «Puede 0 de 8 fechas»).
- **Sin textos técnicos:** las pruebas de `tests/servicios.test.js` comprueban que ningún mensaje generado contiene `undefined`, `null`, `NaN`, `Invalid Date` ni `[object Object]`. Las capturas de las 8 anchuras se revisaron con el mismo filtro y no apareció ninguno.

Las frases con números, horas, dinero y listas salen de un único módulo: `public/shared/textos.js`. Lo cubre `tests/textos` dentro de `tests/buscador.test.js`.

| Función | Ejemplo |
|---|---|
| `plural(n, uno, varios)` | `plural(1, 'persona disponible', 'personas disponibles')` → «1 persona disponible» |
| `personas`, `profesionales`, `visitas`, `semanas`, `fechas`, `resenas` | `visitas(8)` → «8 visitas» |
| `horas(min)` | 60 → «1 hora» · 90 → «1 hora y media» · 150 → «2 horas y media» · 75 → «1 hora y 15 minutos» |
| `euros(cents)` | 125075 → «1.250,75 €» · 3200 → «32 €» · `{decimals:'always'}` → «32,00 €» |
| `lista(xs, conj)` | «martes y jueves» · «lunes, martes o jueves» |
| `diasTexto(days)` | [1..5] → «de lunes a viernes» |
| `enLetra(n)` | 4 → «cuatro» (hasta doce) |
| `texto(v, alternativa)` | nunca deja pasar `undefined`, `null` ni `NaN` |
| `resumenSemanal(spec)` | «Martes y jueves, de 10:00 a 12:00.» «2 visitas por semana.» «Primera visita el martes 8 de junio.» «8 visitas durante las próximas cuatro semanas.» |
| `resumenUnaVez({...})` | «Viernes 25 de junio · A las 10:00» |

## Reglas de redacción
- **Cómo nombrar a las personas.** Se habla de «la persona», «quien viene a casa», «profesional» o su nombre. Nunca «proveedor», «tu chica» ni «la limpiadora».
  - «Proveedor» solo aparece para servicios técnicos: el proveedor de pagos o el de verificación de identidad.
- **Botones** con verbo y nombre: «Escribir a Ana», «Solicitar visita», «Guardar horario», «Volver a buscar».
- **Errores en lenguaje llano y sin códigos.** Siempre se dice qué se ha conservado:
  - «Parece que has perdido la conexión. Hemos conservado tu búsqueda.»
  - «Ese código no coincide. Comprueba el último que has recibido.»
- **Estados:** «Estamos esperando la respuesta de Ana.» y «Ya tienes tu cuenta en Chachat.».
- **Vacíos que invitan a actuar:** Guardados dice «¿Te ha gustado algún perfil? Toca el corazón para encontrarlo aquí más tarde.».
- **Ni garantías ni seguros inventados**, ni verificaciones que no existan.

## Pendiente
- Pasar a `textos.js` las frases montadas a mano que quedan en otras pantallas (reservas, panel profesional y dinero). Hoy ya están bien concordadas, pero repiten lógica.
- No disponemos de `Chachat-Copies.md` ni de `Chachat-Textos.json`: cuando lleguen, se volcarán aquí.
