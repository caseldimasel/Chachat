# Prompt maestro de Chachat

> Este es el encargo completo, escrito como instrucción para Claude. Cada sesión empieza leyendo este archivo, `ESTADO-DEL-PROYECTO.md` y `PLAN-DE-TRABAJO.md`, y termina actualizando el «Mapa de huecos» de abajo con lo hecho, lo comprobado y lo siguiente.

---

## 1. Qué es Chachat

Chachat es una app para encontrar a **la persona que te ayuda en casa** y para mantener esa relación durante años: limpieza, colada, plancha, cocinar, orden. Solo tareas del hogar. No hay obras, ni fontanería, ni cuidado de personas.

Lo que la hace distinta de un marketplace de servicios (como Webel, la referencia de funcionamiento) es que **la relación es el producto**. El hogar habla directamente con la persona que va a entrar en su casa, la prueba con una primera visita y, si le gusta, organiza con ella todo lo demás desde la app: los días, las horas, qué hay que hacer cada día, por dónde empezar, cómo se paga, los recibos y, cuando toque, el alta como empleada de hogar.

Nombre y marca: **Ch@chat**. La @ es la «a» de muchacha, la del chat y la de todo el mundo. En la app nunca se llama «chacha» a nadie: cada persona tiene su nombre, o es «quien viene a casa».

## 2. Para quién

| Persona | Qué necesita |
|---|---|
| **Hogar** (una persona o una familia) | Encontrar a alguien de confianza cerca, ver claramente cuándo puede venir, probar con una visita, repetir, decirle qué hacer cada día, pagar sin pensar y tener sus recibos |
| **Quien limpia** (particular que trabaja en varias casas) | Organizar su semana con todas sus casas, de Chachat y de fuera; saber qué toca en cada una; cobrar a tiempo y ver sus ingresos; no recibir peticiones a horas en las que no puede |
| **Varias viviendas** (propietario de pisos turísticos, oficina o local) | Las mismas personas en varias direcciones, con el calendario y los pagos de cada vivienda separados |
| **Empresa de limpieza** (fase posterior y separada) | Gestionar su equipo; queda fuera hasta validar el producto con particulares |
| **Soporte** | Resolver incidencias, devoluciones y suspensiones con registro |

## 3. El recorrido completo (de principio a fin)

1. **Entrar y buscar**: dónde, qué tareas y si es una vez o cada semana. Los resultados muestran el precio real de la primera visita y de las siguientes.
2. **Ver a una persona**: foto, cómo trabaja, opiniones reales de visitas hechas y **su semana a la vista**, con lo libre y lo ocupado hora a hora. Lo ocupado incluye las casas en las que ya trabaja, sin decir dónde.
3. **Hablar** antes de reservar. El chat no deja compartir teléfonos ni enlaces hasta que hay una visita aceptada.
4. **Primera visita**: un día con llegada y salida en desplegables. El precio se ve antes de pagar y el pago queda preautorizado, no cobrado. Ella acepta (o propone otra hora) antes de un plazo.
5. **La visita**: ella ve qué hay que hacer y por dónde empezar, avisa cuando va de camino, empieza y termina. El hogar confirma y paga el tiempo real.
6. **¿Seguimos?**: tras la primera visita, el espacio «Con Sara» propone organizar las visitas habituales: días, horas, desde cuándo, durante cuánto tiempo y forma de pago (por visita, cada semana o cada mes). Ella acepta.
7. **El día a día**: plan semanal de tareas («el miércoles, cocina; los baños no»), con ajustes para una visita concreta («Guardar y avisar a Sara»). También aplazar o cancelar una visita, pausar en vacaciones y buscar sustitución cuando ella no puede, siempre preguntando y nunca cambiando a nadie automáticamente.
8. **Dinero**: cada visita tiene su pago y su recibo. Si se paga cada semana o cada mes, se cobran juntas las visitas hechas en ese periodo, nunca por adelantado ni dos veces. Ella ve lo pendiente y lo cobrado, y retira a su cuenta.
9. **Resumen del mes**: visitas, horas e importes por relación y por vivienda, para los dos.
10. **Formalizar**: cuando la relación es estable, Chachat explica y prepara el alta en el Sistema Especial de Empleados de Hogar (los datos que hacen falta y el enlace oficial). Nunca la presenta ni la marca como hecha.

## 4. Reglas que no se rompen

- **Nada falso**: ni opiniones, ni estadísticas, ni verificaciones, ni garantías, ni seguros. Los perfiles de ejemplo van marcados.
- **Pagos solo en pruebas**: proveedor simulado y etiquetado. Sin cargos reales, sin custodiar dinero y sin convertir un pago externo en saldo retirable.
- **Una sola fuente de cálculo** en céntimos para todos los importes. Nunca se suman tarifas por hora: se aplica la más alta.
- **El silencio no es un sí**: ningún cambio, ampliación ni cobro extra sin aceptación expresa. Una petición pendiente no bloquea la agenda; aceptar vuelve a comprobarla.
- **Lo acordado no se reescribe hacia atrás**. Cancelar no hace perder el estatus de primera visita.
- **Privacidad**: dirección e instrucciones de acceso solo cerca de la visita. Nada de seguimiento de ubicación ni de fotos obligatorias. No se analizan los chats para penalizar.
- **Trabajo**: no se decide automáticamente la situación jurídica de nadie por sus horas. Las comisiones no se aplican a salarios. Los altas laborales solo se preparan, nunca se simulan.
- **Sin mensajes automáticos a terceros**: cada aviso a la otra persona sale de un botón que alguien pulsa.
- **Diseño**: móvil de 320 a 430 px, zonas táctiles de 44 px o más, DM Sans, rosa #DA1163 solo para acción y selección, sin degradados, sin tarjetas anidadas, botones con aire entre ellos y un solo botón principal por pantalla.
- **Calidad**: no se declara nada terminado sin pruebas. Cada cambio pasa `npm test`, `e2e`, `recorridos`, `movil-320`, `calendario` y `rutas`, con capturas a 320 y 390 px de lo que cambia.

## 5. Cómo se trabaja en cada sesión

1. Leer este archivo, `ESTADO-DEL-PROYECTO.md` y el mapa de huecos.
2. Elegir el hueco de más valor para el recorrido completo (ver orden en 6).
3. Construirlo de punta a punta: datos, API, pantallas del hogar y de quien limpia, textos, pruebas automáticas y recorrido en el navegador.
4. Mirarlo como lo vería una persona: capturas a 320 y 390 px, sin botones repetidos ni pegados, y con el texto claro.
5. Pasar todas las comprobaciones, subir a la rama y actualizar el artifact.
6. Actualizar este mapa, el estado, las decisiones y las pruebas.
7. Contar al usuario hasta dónde se ha llegado, qué falta y qué propone, con opciones concretas.

## 6. Orden de construcción

| # | Bloque | Por qué en este orden |
|---|---|---|
| 1 | Qué hacer cada día (plan semanal y «Preparar la visita») | Es el centro de la idea: hablar con quien viene y decirle qué hacer |
| 2 | Resumen del mes y visitas por vivienda | Cierra el ciclo del dinero para los dos lados y sirve a quien tiene varias casas |
| 3 | Guía de alta en la Seguridad Social | Es lo siguiente que necesita una relación estable |
| 4 | «Lo que hemos acordado» con historial y registro de horas | Da seguridad a las dos partes |
| 5 | Vacaciones, ausencias y sustituciones con consentimiento | Casos reales de todas las semanas |
| 6 | Notificaciones claras y recordatorios | Que nadie se pierda una visita |
| 7 | Facturas reales (decisión fiscal) y proveedor de pagos real | Necesita decisiones y cuentas externas (BLOQUEOS) |
| 8 | Modo empresa | Separado, cuando el producto esté validado |

## 7. Mapa de huecos (se actualiza cada sesión)

Fecha: 23-12-2026. Bloques 1–6 hechos.

| Paso del recorrido | Estado | Qué falta |
|---|---|---|
| Buscar y resultados | Hecho | — |
| Perfil con su semana libre/ocupada | Hecho | Vista de la profesional: aviso para añadir sus otras casas (hecho) |
| Chat con bloqueo de contacto | Hecho | — |
| Primera visita con desplegables y preautorización | Hecho (simulado) | — |
| Visita: de camino, empezar, terminar y confirmar | Hecho, con el plan del día y casillas | — |
| Espacio de la relación, visitas habituales, aplazar y cancelar | Hecho, con historial de lo acordado y horas del mes (23-12) | — |
| Pago por visita, semanal y mensual | Hecho (simulado) | Con dinero real: B-02 y B-13 |
| Recibos | Hecho, sin valor fiscal | Facturas reales: decisión fiscal |
| Qué hacer cada día | Hecho, también en «Hoy» | — |
| Resumen del mes | Hecho, con PDF y CSV | — |
| Varias viviendas | Hecho (23-12): tareas, visitas, resumen y propuestas por casa | Avisar de entradas y salidas de huéspedes; varias personas en una casa |
| Alta en la Seguridad Social | Guía hecha (22-12), solo preparación | Revisión jurídica del texto; calculadora de cotización con fuente oficial |
| Agenda de quien limpia con casas de fuera | Hecho | — |
| Ingresos y retiradas | Hecho (simulado) | — |
| Vacaciones y sustituciones | Hecho (23-12) | — |
| Recordatorios y continuidad | Hecho en la app (23-12) | Envío real por correo, SMS o push: cuentas externas |
