# Servicios del hogar

Chachat es ayuda en casa: limpieza y las tareas que van con ella. No es una plataforma de servicios generales.

## Tareas que se pueden buscar (`public/shared/catalog.js`)

| id | En el buscador | Descripción corta |
|---|---|---|
| `habitual` | Limpieza de casa | Mantener la casa limpia y ordenada |
| `fondo` | Limpieza a fondo | Una limpieza más completa y detallada |
| `orden` | Orden y organización | Dejar la casa recogida y en orden |
| `colada` | Colada y ropa | Lavar, tender, doblar y guardar la ropa |
| `plancha` | Plancha | Tener la ropa lista para usar |
| `camas` | Camas y ropa de hogar | Hacer las camas y cambiar sábanas y toallas |
| `especiales` | Limpiezas especiales | Mudanza, casa nueva u ocasión especial |
| — | Otras tareas del hogar | Texto libre (máx. 200 caracteres), siempre como **consulta** |

`cristales` se conserva como tarea antigua (`search: false`): sigue en los perfiles y reservas que ya la tenían, pero no se ofrece en el buscador. **No ha hecho falta migración**: no se ha renombrado ni borrado ningún identificador, y a ningún profesional existente se le ha añadido una tarea que no eligiera. Solo se han tocado los datos ficticios de demostración (`server/seed.js`).

Fuera de alcance (aviso en «Otras tareas», `FUERA_DE_ALCANCE`): cuidado de personas, reparaciones, tratamientos, cocina profesional y similares. No se crea ninguna categoría para ellos.

## Reglas

- **Búsqueda con varias tareas**: en «Resultados» solo aparece quien ofrece **todas**. Quien ofrece una parte aparece aparte («Pueden ayudarte con una parte»), diciendo qué falta (`byTasks` en `runSearch`). Nunca se quitan tareas de la búsqueda sin que lo haga el cliente.
- **Precio**: varias tareas en la misma hora se cobran a la **tarifa más alta** de las elegidas (`rateFor`). Nunca se suman tarifas por hora.
- **Solicitudes**: el servidor rechaza tareas desconocidas (400) y tareas que la persona no ofrece (409, `task_not_offered`). Las «otras tareas» viajan como consulta en `details.otras`, y la profesional las ve como tal: «Te piden ayuda con … · Consulta: …».
- **Reservas anteriores**: conservan sus tareas y su copia económica; nada se recalcula.
- **Profesional**: en «¿En qué puedes ayudar?» elige sus tareas y su tarifa. Se le explica que, si combinan varias, se cobra la más alta.

## Estimador por tareas (`estimarTareas` en `public/shared/estimator.js`)

- Solo pregunta lo que cambia el tiempo de lo elegido. Sin limpieza no pregunta por metros, dormitorios ni baños.
- Plancha: poca, normal o mucha (30, 60 o 90 min).
- Colada: cuenta el **trabajo** (poner, tender y doblar: 20 min por lavadora), no lo que tarda la máquina. Si la visita es más corta que un ciclo típico (150 min), avisa de que quizá no dé tiempo a recogerla seca. **Nunca lo garantiza.**
- Camas: 10 min cada una. Orden: 30, 60 o 120 min.
- Limpiezas especiales y otras tareas: **sin cifra** (`sinModelo`). Se propone hablarlo con el profesional.
- El total se redondea a la media hora superior. Si no hay nada que calcular, `recomendado` es `null`.

## Pruebas

`tests/servicios.test.js` (14 pruebas, todas ejecutadas y superadas): catálogo, resúmenes de tareas, estimador (solo plancha, solo colada, combinación y sin modelo), generador de mensajes, búsqueda con tres tareas, sugerencia de presupuesto, tarifa más alta, 409 por tarea no ofrecida, y los filtros de experiencia y «cada semana».
