// Arranque: configuración, sesión y pantallas.
import { S, api, loadMe, render, store } from './core.js';
import './screens/search.js';
import './screens/booking.js';
import './screens/pro.js';
import './screens/ops.js';

async function boot() {
  try {
    const cfg = await api('/config');
    S.config = cfg;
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
