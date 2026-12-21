# Errores detectados

## Corregidos en la sesión del 21/12/2026
| Error | Causa | Corrección |
|---|---|---|
| Cualquiera entraba en cualquier cuenta con `123456` | Código fijo de demo | Código aleatorio por petición, con hash, caducidad e intentos (server/auth.js) |
| Tokens de sesión predecibles | `Math.random` | `crypto.getRandomValues` (256 bits), guardados con hash |
| Las sesiones no caducaban | Mapa token → usuario sin fecha | 60 días renovables, purga automática |
| La producción sembraba perfiles de ejemplo | `createHandler` siempre sembraba | Base vacía con `NODE_ENV=production` |
| «Cerrar cuenta» no hacía nada | Botón informativo | `POST /api/me/close` |
| La verificación de contacto y de cobro de una profesional se marcaba con un botón | Simulación sin etiqueta en producción | Contacto real por código; cobro solo simulado en pruebas |
| Se podía compartir el teléfono antes de reservar | Sin filtro | Detección y bloqueo con explicación |
| «Perfiles de ejemplo» visible sin ejemplos | Texto fijo | Solo si hay perfiles de ejemplo |
| `busy()` sobre un formulario restauraba su HTML y borraba lo escrito | Se le pasaba el formulario | Se le pasa el botón |
| La web publicada no cargaba el acceso («Failed to fetch dynamically imported module») | El script de construcción copiaba una lista fija de módulos y no incluía los nuevos (auth, migrations). El e2e `--web` probaba los archivos del repositorio, no `dist/` | build-web sigue los import automáticamente y falla si falta alguno; el e2e `--web` prueba ahora `dist/`. Detectado al comprobar la web publicada |
| En la portada, a 320–390 px, los tres botones de inicio se cortaban | Fila sin espacio | «Ya tengo cuenta» arriba y enlace a «Ofrece tus servicios» |

## Abiertos
| Error / limitación | Impacto | Plan |
|---|---|---|
| Pagos simulados | No se puede cobrar de verdad | Stripe (CONTINUAR.md) |
| Un solo proceso con la base JSON en memoria | Escala limitada; no admite varias instancias | PostgreSQL (TAREAS P2) |
| GitHub Pages guarda los datos en el navegador | Cada dispositivo tiene sus propios datos: no sirve para el uso real | Usar el servidor; Pages queda como vista previa |
| El panel no envía la respuesta a una consulta | Soporte responde por otro canal | TAREAS 13 |
| Google Fonts no carga en el entorno de pruebas | Solo en este entorno; DM Sans carga en producción | — |
| Una persona puede pedir códigos para el contacto de otra (molestia, no acceso) | Bajo | Límites de 30 s y 5 por hora; añadir captcha si se abusa |
