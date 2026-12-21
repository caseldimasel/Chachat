// Arranque: configuración, sesión y pantallas.
import { S, api, loadMe, render, store } from './core.js';
import { CONFIG } from './shared/config.js';
import './screens/info.js';
import './screens/search.js';
import './screens/home.js';
import './screens/booking.js';
import './screens/pro.js';
import './screens/agenda.js';
import './screens/ops.js';
import './screens/dinero.js';

async function boot() {
  try {
    const cfg = await api('/config');
    S.config = cfg;
    // Los ajustes de negocio editables viven en el servidor: la app usa siempre los vigentes.
    for (const k of ['money', 'booking', 'cancellation', 'payments']) if (cfg.config?.[k]) Object.assign(CONFIG[k], cfg.config[k]);
    if (cfg.config?.tariff) CONFIG.tariff = cfg.config.tariff;
    S.demo = cfg.demo;
    S.offsetMs = cfg.demo?.offsetMs || 0;
  } catch {
    S.config = null;
  }
  if (store.get('ch.token')) await loadMe();
  if (window.history.state?.depth == null) history.replaceState({ depth: 0, scroll: 0 }, '', location.href);
  await render({ scroll: history.state?.scroll || 0 });
}
boot();

// App instalable: service worker en la versión con servidor y en la web estática publicada (dist/).
// La vista previa sin servidor dentro de un marco no los admite, por eso allí no se registra.
const swUrl = !window.CHACHAT_LOCAL ? '/sw.js' : window.CHACHAT_PWA ? './sw.js' : null;
if (swUrl && 'serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register(swUrl).catch(() => {});
}
