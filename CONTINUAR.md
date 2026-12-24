# Continuar desde aquí

> **Al empezar una sesión nueva**: lee este archivo, después ESTADO-CHACHAT.md, LANZAMIENTO.md y TAREAS-PENDIENTES.md. Ejecuta `npm test` (210/210) y `npm run compartir` antes de tocar nada.

## Última etapa (24/12/2026): portada nueva y entrada con el logo
- Portada en `public/screens/home.js`, dibujos en `public/screens/dibujos.js`, entrada en `public/intro.js` y `public/antes.js`. Detalle en docs/MARCA.md; decisiones D-43 a D-46.
- Se comprueba con `npm run portada` (13/13).
- Para construir la web sin tocar `dist/`: `CHACHAT_DIST=carpeta-nueva node scripts/build-web.mjs`.
- **Siguiente:** verla en móviles físicos (Safari de iPhone sobre todo).

## Etapa anterior (24/12/2026): compartir entre teléfonos
- Hecho y probado en local, sin activar: PLAN-CHAT-Y-CALENDARIO.md §6 y CONFIGURACION.md.
- **Siguiente:** permiso del titular para activarlo, probarlo en dos móviles físicos y decidir D-29.

## Etapa anterior (21/12/2026, buscador, servicios del hogar y chat)
- **Portada:** una barra compacta que abre el buscador a pantalla completa (`public/screens/home.js`, `.hso` en `styles.css`).
- **Servicios del hogar:** varias tareas por búsqueda; detalle en SERVICIOS-HOGAR.md.
- **Chat:** rediseñado, con un generador local del primer mensaje (`public/shared/mensajes.js`) y una tarjeta de propuesta (`booking.js`).
- **Perfil y filtros:** perfil reordenado y filtros nuevos (`search.js`).
- **Pruebas:** `npm test` da 86/86 y el recorrido de navegador 21/21. De los 40 recorridos, el estado de cada uno está en PRUEBAS-UX.md.
- `npm run recorridos` (11/11) cubre los recorridos 12, 15, 20–25 y 32–35 con cuentas nuevas.
- **Siguiente:** probar el recorrido 33 en un móvil real (TAREAS-PENDIENTES).

## Etapa anterior (21/12/2026, buscador y experiencia de usuario)
- Portada «¿Quién te ayuda en casa?» con el buscador en tres desplegables, el asistente de horas, las preferencias y un botón con el recuento real: `public/screens/home.js`. Detalle en BUSCADOR-CHACHAT.md.
- Búsquedas con margen (franjas, varias fechas, «martes o jueves») resueltas por perfil en el servidor: `public/shared/schedule.js` y `resolveSpecFor` en `server/api.js`.
- Textos centralizados en `public/shared/textos.js` (SISTEMA-DE-TEXTOS.md) y estimador en `public/shared/estimator.js`.
- Documentos: AUDITORIA-UX-CHACHAT.md, PRUEBAS-UX.md y ERRORES-CORREGIDOS.md.
- Pruebas: `npm test` da 72/72; el recorrido de navegador da 21/21 con servidor y sin él.
- **Próxima tarea de producto:** cuando lleguen los materiales v7 y las 39 pantallas, contrastar los textos y los estilos (TAREAS-PENDIENTES 9b).

## Estado anterior (21/12/2026, motor económico)
- Rama `claude/great-wright-lqehsy` con el PR #1 abierto contra `main`.
- Vista de pruebas en GitHub Pages: https://caseldimasel.github.io/Chachat/
- **El modelo económico completo está implementado y probado con el proveedor de pagos simulado:**
  - tarifas versionadas con aprobaciones;
  - copia inmutable por reserva;
  - preautorización al solicitar;
  - retención por visita en recurrentes;
  - captación única;
  - cancelaciones por tramos con compensación;
  - libro contable con conciliación;
  - saldo, retiradas e incidencias con retención;
  - devoluciones proporcionales;
  - promociones;
  - panel financiero, simulador y todas sus pantallas.
- Pruebas: `npm test` da 55 de 55; las pruebas financieras 1–30 y el recorrido de 35 pasos superados; recorrido en el navegador de 21 de 21.
- Las tarifas son el **escenario de pruebas** (5 % de gestión; Bronce 8 % + 7 %…). No están aprobadas: en producción rige la tarifa sin comisiones hasta registrar las dos aprobaciones.
- Bloqueado por dependencias externas:
  - cuenta de Stripe propia de Chachat (`sk_test_`);
  - Resend/Twilio;
  - servidor de producción;
  - revisión jurídica y fiscal.

## Última tarea completada
Implementación integral del modelo de negocio (documento «PROMPT MAESTRO»). Ver MODELO-NEGOCIO-CHACHAT.md, COMISIONES.md, POLITICA-CANCELACIONES.md, ARQUITECTURA-FINANCIERA.md, INTEGRACION-PAGOS.md y PRUEBAS-FINANCIERAS.md.

## Archivos clave de esta etapa
**Nuevos:**
- `public/shared/pricing.js` (motor de precios)
- `server/finance/tariffs.js`, `server/finance/ledger.js`, `server/finance/provider.js`
- `public/screens/dinero.js` (saldo, nivel, cobros, calculadora, finanzas, tarifas, promociones, simulador)
- `tests/finanzas.test.js`

**Muy modificados:**
- `server/api.js` (núcleo financiero, rutas de dinero, panel)
- `public/screens/booking.js` (resumen económico, preautorización y reintento, ventana de cancelación, propuesta con precio, «No había nadie»)
- `public/screens/pro.js` (desglose de comisiones)
- `public/screens/ops.js` (resolución de incidencias, accesos a finanzas)
- `public/shared/legal.js` (textos del modelo real)
- `server/migrations.js` (v3) y `server/seed.js`

## Decisiones tomadas
- Todos los importes se calculan en el servidor, en céntimos enteros, con la tarifa copiada en cada reserva.
- La preautorización se hace al solicitar (si la visita es en 6 días o menos). En las recurrentes, cada visita se retiene 48 h antes y se cobra 2 h después de terminar.
- La captación se decide al cobrar, una vez por relación cliente-profesional.
- La compensación por cancelación va íntegra a la profesional y los gastos de gestión se devuelven.
- Las promociones están desactivadas por defecto y no reducen lo que recibe la profesional.
- Chachat no custodia fondos: el saldo es el reflejo del proveedor de pagos.
- Acceso sin contraseña. Solo particulares (sin equipos). La dirección exacta se comparte tras la aceptación.

## Próxima tarea exacta
**Conectar Stripe** cuando el usuario facilite la clave `sk_test_` de la cuenta de Chachat. Pasos en INTEGRACION-PAGOS.md, «Pasos para conectar Stripe». Después, repetir las 30 pruebas en modo test de Stripe y anotar los resultados en PRUEBAS-FINANCIERAS.md.

## Comandos
```bash
npm test                                  # 72 pruebas (financieras y buscador incluidas)
node --test tests/finanzas.test.js        # solo las financieras (1–30 + recorrido 35)
node scripts/e2e.mjs --capturas           # navegador con servidor (21 pasos)
node scripts/e2e.mjs --web                # navegador sin servidor
node scripts/build-web.mjs                # dist/ para Pages (el flujo lo publica al hacer push)
PORT=3311 DB_FILE=/tmp/x/db.json node server/index.js
gh api -X POST repos/caseldimasel/Chachat/actions/workflows/pages.yml/dispatches -f ref=claude/great-wright-lqehsy
```

## Errores conocidos
Ver ERRORES-DETECTADOS.md → «Abiertos».
