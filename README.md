# Chachat


## Seguimiento del proyecto
- [CONTINUAR.md](CONTINUAR.md): por dónde seguir (léelo primero)
- [ESTADO-CHACHAT.md](ESTADO-CHACHAT.md): auditoría y estado de cada función
- [PRUEBAS-REALIZADAS.md](PRUEBAS-REALIZADAS.md): las 24 pruebas con sus evidencias
- [LANZAMIENTO.md](LANZAMIENTO.md): qué falta para recibir usuarios reales
- [ARQUITECTURA.md](ARQUITECTURA.md) · [CONFIGURACION.md](CONFIGURACION.md) · [TAREAS-PENDIENTES.md](TAREAS-PENDIENTES.md) · [ERRORES-DETECTADOS.md](ERRORES-DETECTADOS.md)
- [docs/WEBEL-ANALISIS.md](docs/WEBEL-ANALISIS.md): comparación con la referencia pública

Aplicación web para encontrar ayuda en casa en Madrid y Pozuelo, pensada primero para el móvil (390×844) y adaptada a pantallas anchas (barra de navegación superior, resultados en tres columnas). Se puede instalar como app desde el navegador (manifiesto y service worker cuando se sirve por HTTPS). Tiene dos lados en la misma cuenta: **cliente** y **profesional**, además de un panel de **soporte**. Los perfiles son **de ejemplo**: personas, opiniones y valoraciones inventadas, marcadas así en el perfil y en los resultados. Los pagos, las comprobaciones de identidad y los envíos de códigos son simulados.

> No hay cobros reales, ni SMS, ni correos. Los perfiles no tienen fotos: se muestran sus iniciales. Las profesionales pueden subir un retrato y hasta 6 fotos de sus trabajos (no hay vídeos).

## Puesta en marcha

Necesitas Node.js 20 o superior. No hay dependencias que instalar.

```bash
npm start            # http://localhost:3000
PORT=4000 npm start  # otro puerto
npm run reset        # restablece los datos de demostración (con el servidor parado)
```

También puedes restablecer los datos desde la propia aplicación: **Cuenta → Cambiar a otra cuenta de ejemplo → Volver a los datos iniciales**.

Los datos se guardan en `data/db.json` (no se versiona). Las fechas de la demo se calculan respecto al **próximo lunes**, así que el escenario siempre está en el futuro.

### Publicarla con HTTPS y dominio propio

`node scripts/build-web.mjs` genera en `dist/` la versión sin servidor lista para cualquier hosting estático, con manifiesto y service worker (instalable como app y usable sin conexión). El flujo `.github/workflows/pages.yml` la publica en **GitHub Pages** en cada push:

1. En GitHub: **Settings → Pages → Build and deployment → Source: GitHub Actions**.
2. Dominio propio (opcional): crea la variable `CHACHAT_DOMAIN` (Settings → Secrets and variables → Actions → Variables) con el dominio, p. ej. `www.tudominio.es`, y en tu proveedor de DNS añade un registro `CNAME www → caseldimasel.github.io`. Para el dominio sin `www` se usan registros `A` a 185.199.108.153, 185.199.109.153, 185.199.110.153 y 185.199.111.153.
3. Vuelve a lanzar el flujo (Actions → «Web en GitHub Pages» → Run workflow) y marca **Enforce HTTPS** en Settings → Pages cuando aparezca disponible.

Cada visitante tiene sus propios datos en su navegador: nadie puede cambiar lo que ven los demás.

### Compartir entre dos teléfonos

El servidor compartido está listo y sin activar: pasos en CONFIGURACION.md → «Compartir entre teléfonos».

### Versión solo en el navegador

`web/index.html` carga la misma aplicación sin servidor: la lógica de `server/api.js` se ejecuta en la página y los datos se guardan en el navegador (localStorage, o en memoria si no está disponible). Las rutas van en el fragmento (`#/buscar`), `confirm`/`prompt` se sustituyen por diálogos propios y los archivos (recibo PDF, borradores, adjuntos) se abren dentro de la página en lugar de descargarse. Se sirve publicando `web/index.html` como `index.html` junto a `public/` y los módulos de `server/` que no usan Node (`api`, `availability`, `seed`, `pdf`, `uid`, `bytes`). `npm run e2e:web` recorre las pruebas A y B en este modo.

## Cuentas de prueba

En **Cuenta** pulsa «Entrar con una cuenta de ejemplo» (o «Cambiar a otra cuenta de ejemplo») para abrir el selector de cuentas. Está fuera de la navegación normal y no existe en producción (`NODE_ENV=production`).

| Cuenta | Para qué sirve |
|---|---|
| Marina López (`marina@ejemplo.test`) | Cliente principal, con vivienda en Chamberí y tarjeta de prueba 4242 |
| Jorge Ruiz (`jorge@ejemplo.test`) | Segundo cliente, para conflictos y accesos cruzados |
| Nora Vidal (`nora@ejemplo.test`) | Cliente sin perfil profesional: sirve para crear uno (Prueba F) |
| Equipo de soporte (`soporte@ejemplo.test`) | Panel de gestión |
| Elena, Lucía, Ana, Diego, Sara, Inés, Carmen, Marta, Julia, Pilar, Tomás, Rosa (`<nombre>@ejemplo.test`) | Profesionales en Madrid centro; se puede entrar en modo cliente o profesional |
| Lorena, Patricia, Gabriela, Yolanda, Silvia, Mercedes (Pozuelo y Somosaguas), Daniela, Nadia, Irina (Aravaca y Pozuelo Estación), Valentina, Camila (Carabanchel) | Perfiles de ejemplo de todo tipo: con muchas o ninguna reseña, valoraciones mixtas, solo fines de semana, solo mañanas, con plancha, con productos propios y mínimo de 3 h, identidad y cobros pendientes (Silvia) y perfil pausado (Valentina) |

También puedes entrar por la pantalla normal de acceso con cualquier correo y el código **123456** (solo en la demo).

**Tarjetas de prueba** al guardar un método de pago: `4242` correcta · `3155` requiere una comprobación adicional · `0002` rechazada · `1117` el proveedor tarda («Estamos comprobando el pago»).

**Reloj de pruebas**: desde el selector de cuentas (+1 hora, +1 día) o, dentro de una visita, los botones «45 min antes / Hora de inicio / Hora de fin». El reloj solo avanza; «Hora real» lo devuelve al presente.

## Recorrido rápido (Prueba A)

1. Inicio → zona **Chamberí** → **Una vez** → el próximo viernes de **17:00 a 18:00** → Buscar.
2. Abre a **Ana P.** (18 € por visita), mira el mapa y guárdala con el corazón.
3. **Escribir** → «¿Podemos empezar por el baño?» → Enviar: te pide entrar; tras el código, el texto sigue ahí.
4. **Solicitar visita** → Dónde → Revisar → **Enviar solicitud · 0 € ahora**.
5. Selector de cuentas → **Ana · Profesional** → Solicitudes → **Aceptar**.
6. Vuelve a **Marina**: la reserva aparece confirmada. Con Ana, abre la visita, usa el reloj de pruebas, **Empezar** y **He terminado**.
7. Como Marina: **Confirmar y pagar 18 €** → **Ver recibo** (PDF «Recibo de prueba · Sin valor fiscal») → una única opinión.

## Pruebas

```bash
npm test         # escenarios A–G contra el servidor (node:test, sin navegador)
npm run e2e      # recorrido de interfaz con Playwright (Prueba A completa y Prueba B)
npm run capturas # lo mismo y guarda capturas 2× en docs/capturas
```

`npm run e2e` necesita Playwright y Chromium disponibles en el equipo; las pruebas de `npm test` no necesitan nada más que Node.

## Estructura

```
public/            cliente (HTML + CSS + módulos ES sin compilar)
  shared/          código compartido cliente/servidor: configuración, catálogo, fechas, dinero, calendario
  screens/         pantallas: búsqueda, reserva, profesional, soporte y demo
  core.js          estado, enrutador, componentes, logotipo, iconos
server/            servidor HTTP sin dependencias, API, reglas de disponibilidad, datos de demo, PDF
tests/             escenarios A–G
scripts/e2e.mjs    recorrido de interfaz y capturas
docs/              esquema de datos, resultados de pruebas, integraciones y decisiones pendientes
```

## Configuración

Todo lo editable está en `public/shared/config.js`: nombre de la marca (el logotipo cambia a una versión tipográfica si se cambia el nombre), ciudad, zona horaria, moneda, comisión (0 % en la demo), gastos de gestión, antelaciones, caducidad de solicitudes, política de cancelación, límites de duración y opciones de la demo. Zonas y tareas están en `public/shared/catalog.js`.

## Documentación

- [Rediseño visual: estado y material pendiente](docs/REDISENO.md)

- [Esquema de datos](docs/ESQUEMA_DATOS.md)
- [Resultados de pruebas](docs/RESULTADOS_PRUEBAS.md)
- [Integraciones y decisiones pendientes](docs/INTEGRACIONES_PENDIENTES.md)
- [Capturas](docs/capturas)
