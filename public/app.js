// Arranque: configuración, sesión y pantallas.
import { S, api, loadMe, flushSteps, render, store, navigate } from './core.js';
import { closeIntro } from './intro.js';
import { CONFIG } from './shared/config.js';
import './screens/info.js';
import './screens/search.js';
import './screens/home.js';
import './screens/booking.js';
import './screens/chat.js';
import './screens/invitar.js';
import './screens/semana.js';
import './screens/semana-pro.js';
import './screens/espacio.js';
import './screens/pro.js';
import './screens/agenda.js';
import './screens/ops.js';
import './screens/dinero.js';
import './screens/relacion.js';
import './screens/tareas.js';
import './screens/resumen.js';
import './screens/acuerdo.js';
import './screens/ausencias.js';
import './screens/formalizar.js';

async function boot() {
  try {
    const cfg = await api('/config');
    S.config = cfg; store.set('ch.caps', cfg.caps || null);
    // Los ajustes de negocio editables viven en el servidor: la app usa siempre los vigentes.
    for (const k of ['money', 'booking', 'cancellation', 'payments']) if (cfg.config?.[k]) Object.assign(CONFIG[k], cfg.config[k]);
    if (cfg.config?.tariff) CONFIG.tariff = cfg.config.tariff;
    S.demo = cfg.demo;
    S.offsetMs = cfg.demo?.offsetMs || 0;
  } catch {
    S.config = store.get('ch.caps') ? { caps: store.get('ch.caps') } : null; // sin conexión, la app sigue siendo la misma
  }
  if (store.get('ch.token')) { await loadMe(); flushSteps(); }
  if (window.history.state?.depth == null) history.replaceState({ depth: 0, scroll: 0 }, '', location.href);
  await render({ scroll: history.state?.scroll || 0 });
}
boot().finally(closeIntro);

// App instalable: service worker en la versión con servidor y en la web estática publicada (dist/).
// La vista previa sin servidor dentro de un marco no los admite, por eso allí no se registra.
const swUrl = !window.CHACHAT_LOCAL ? '/sw.js' : window.CHACHAT_PWA ? './sw.js' : null;
if (swUrl && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register(swUrl).catch(() => {});
}

// Avisos del navegador: solo con permiso concedido y con la app en segundo plano. Respeta los tipos
// elegidos y las horas de descanso (lo decide el servidor) y no muestra detalles salvo que se pida.
let pushSince = Date.now();
setInterval(async () => {
  if (!S.me || !('Notification' in window) || Notification.permission !== 'granted' || !document.hidden) return;
  try {
    const r = await api(`/notifications/push?since=${pushSince}`);
    pushSince = r.now;
    for (const n of r.items.slice(0, 3)) {
      const nt = new Notification(CONFIG.brand.name, { body: n.text, tag: n.id });
      nt.onclick = () => { window.focus(); navigate(n.link); nt.close(); };
    }
  } catch {}
}, 60000);
