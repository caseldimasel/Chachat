// Núcleo de la aplicación: estado, API, router, componentes compartidos.
import { CONFIG } from './shared/config.js';
import { fmtMoney } from './shared/money.js';

// Almacenamiento del navegador; si no está disponible (marcos aislados), en memoria.
function safeStorage(kind) {
  try { const st = window[kind]; st.setItem('ch.probe', '1'); st.removeItem('ch.probe'); return st; } catch {
    const m = new Map();
    return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => { m.set(k, String(v)); }, removeItem: (k) => { m.delete(k); }, clear: () => m.clear() };
  }
}
export const LS = safeStorage('localStorage');
export const SS = safeStorage('sessionStorage');
export const nowMs = () => Date.now() + (S.offsetMs || 0);
export const S = {
  me: null,
  config: null,
  demo: null,
  favs: new Set((() => { try { return JSON.parse(LS.getItem('ch.favs') || '[]'); } catch { return []; } })()),
  online: navigator.onLine,
};

// ───────── utilidades ─────────
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
export const attr = (o) => Object.entries(o).filter(([, v]) => v != null && v !== false).map(([k, v]) => (v === true ? k : `${k}="${esc(v)}"`)).join(' ');
export const money = fmtMoney;
export const store = {
  get: (k, d = null) => { try { const v = LS.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  set: (k, v) => { try { LS.setItem(k, JSON.stringify(v)); } catch {} },
  del: (k) => LS.removeItem(k),
  sget: (k, d = null) => { try { const v = SS.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } },
  sset: (k, v) => { try { SS.setItem(k, JSON.stringify(v)); } catch {} },
  sdel: (k) => SS.removeItem(k),
};
export const uidLocal = () => Math.random().toString(36).slice(2) + Date.now().toString(36);

// ───────── API ─────────
export class ApiError extends Error { constructor(status, data) { super(data?.error || 'Error'); this.status = status; this.data = data || {}; } }
export const LOCAL = !!window.CHACHAT_LOCAL;
const localMod = () => import('./local.js');
export async function api(path, { method = 'GET', body, token = store.get('ch.token') } = {}) {
  if (LOCAL) {
    const { localFetch } = await localMod();
    const out = await localFetch(method, `/api${path}`, { 'user-agent': navigator.userAgent, ...(token ? { authorization: `Bearer ${token}` } : {}) }, body);
    if (out.status >= 400) throw new ApiError(out.status, out.json);
    return out.json;
  }
  let res;
  try {
    res = await fetch(`/api${path}`, { method, headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined });
  } catch (e) {
    throw new ApiError(0, { error: 'Parece que has perdido la conexión. Lo que has escrito sigue aquí.', offline: true });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data);
  return data;
}
// Pasos de la visita («Empezar», «He terminado»…): si no hay conexión se guardan en el teléfono, con su hora, y se envían al volver.
export async function visitStep(id, body) {
  try { return await api(`/visits/${id}/event`, { method: 'POST', body }); }
  catch (e) {
    if (!e.data?.offline) throw e;
    store.set('ch.outbox', [...(store.get('ch.outbox') || []), { id, user: S.me?.id, body: { ...body, at: nowMs() } }]);
    return { queued: true };
  }
}
export async function flushSteps() {
  const all = store.get('ch.outbox') || [], mine = all.filter((x) => x.user === S.me?.id);
  let sent = 0;
  for (const x of mine) {
    try { await api(`/visits/${x.id}/event`, { method: 'POST', body: x.body }); sent++; }
    catch (e) { if (e.data?.offline) break; toast(e.message); }
    store.set('ch.outbox', (store.get('ch.outbox') || []).filter((y) => !(y.id === x.id && y.body.at === x.body.at && y.body.type === x.body.type)));
  }
  return sent;
}
// Archivos (PDF, borradores, adjuntos): en la versión local se abren dentro de la página.
export async function openLocalFile(href) {
  const { localFetch } = await localMod();
  const out = await localFetch('GET', href, {}, null);
  if (!out.raw) return toast(out.json?.error || 'No se ha podido abrir el archivo');
  const url = URL.createObjectURL(new Blob([out.raw], { type: out.type }));
  const isImg = out.type.startsWith('image/');
  const p = panel(`<h2>${esc(out.filename)}</h2><div class="filebox">${isImg ? `<img src="${url}" alt="${esc(out.filename)}" style="max-width:100%">` : `<iframe src="${url}" title="${esc(out.filename)}" style="width:100%;height:62vh;border:1px solid var(--line,#ddd);border-radius:12px;background:#fff"></iframe>`}</div><p class="small muted" style="margin-top:10px">En esta versión web no se descargan archivos; se muestran dentro de la página.${out.type === 'application/pdf' ? ' Si tu navegador no muestra el PDF, todos los datos están también en la pantalla anterior.' : ''}</p><button type="button" class="btn secondary block" style="margin-top:12px" data-close>Cerrar</button>`, { label: out.filename, onClose: () => URL.revokeObjectURL(url) });
  return p;
}
export const fileUrl = (path) => `/api${path}${path.includes('?') ? '&' : '?'}token=${encodeURIComponent(store.get('ch.token') || '')}`;

export async function loadMe() {
  try { S.me = (await api('/me')).user; } catch { S.me = null; }
  return S.me;
}
export async function setToken(token, user) {
  store.set('ch.token', token);
  S.me = user;
  // Sincroniza favoritos de invitado al entrar
  if (user && S.favs.size) {
    try { const r = await api('/favorites', { method: 'POST', body: { ids: [...S.favs] } }); S.favs = new Set(r.ids); saveFavs(); } catch {}
  } else if (user) {
    try { const r = await api('/favorites'); S.favs = new Set(r.ids); saveFavs(); } catch {}
  }
}
export function saveFavs() { store.set('ch.favs', [...S.favs]); }

// ───────── router ─────────
const routes = [];
export function route(pattern, view, opts = {}) {
  const keys = [];
  const re = new RegExp('^' + pattern.replace(/:(\w+)/g, (_, k) => { keys.push(k); return '([^/]+)'; }) + '/?$');
  routes.push({ pattern, re, keys, view, ...opts });
}
export function match(path) {
  for (const r of routes) {
    const m = r.re.exec(path);
    if (m) return { r, params: Object.fromEntries(r.keys.map((k, i) => [k, decodeURIComponent(m[i + 1])])) };
  }
  return null;
}
let renderSeq = 0;
// En la versión local la ruta vive en el fragmento (#/buscar?…): la página no tiene servidor.
export function loc() {
  if (!LOCAL) return { pathname: location.pathname, search: location.search };
  const h = location.hash.slice(1);
  const u = new URL(h.startsWith('/') ? h : '/', 'http://x');
  return { pathname: u.pathname, search: u.search };
}
const toUrl = (to) => (LOCAL ? '#' + to : to);
// Única forma de convertir un enlace de la interfaz en una ruta de la app. Acepta rutas absolutas
// («/reservas»), solo parámetros («?vista=semana», relativos a la pantalla actual) y la forma con
// almohadilla («#/reservas») de GitHub Pages. Devuelve null para enlaces externos, anclas y la API.
export function routeOf(raw) {
  if (!raw) return null;
  if (raw.startsWith('#/')) raw = raw.slice(1);
  else if (raw.startsWith('#')) return null;
  if (raw.startsWith('?')) return (current?.path || loc().pathname) + raw;
  if (raw.startsWith('/') && !raw.startsWith('//') && !raw.startsWith('/api/')) return raw;
  return null;
}
// Enlace interno tal y como debe quedar en el atributo href (sirve para abrirlo en otra pestaña o copiarlo).
export const hrefOf = (to) => (LOCAL ? '#' + to : to);
function fixLinks(root) {
  for (const a of root.querySelectorAll ? root.querySelectorAll('a[href]') : []) {
    const raw = a.getAttribute('href');
    const to = routeOf(raw);
    if (to && a.dataset.route !== to) { a.dataset.route = to; a.setAttribute('href', hrefOf(to)); }
  }
}
new MutationObserver((ms) => { for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1) { if (n.matches?.('a[href]')) fixLinks(n.parentNode || n); else fixLinks(n); } })
  .observe(document.documentElement, { childList: true, subtree: true });
export function navigate(to, { replace = false, keepScroll = false } = {}) {
  const cur = history.state || {};
  history.replaceState({ ...cur, scroll: window.scrollY }, '', location.href);
  if (replace) history.replaceState({ scroll: 0, depth: cur.depth || 0 }, '', toUrl(to));
  else history.pushState({ scroll: 0, depth: (cur.depth || 0) + 1 }, '', toUrl(to));
  render({ scroll: keepScroll ? window.scrollY : 0 });
}
export const goBack = (fallback) => (history.state?.depth > 0 ? history.back() : navigate(fallback || defaultHome(), { replace: true }));
window.addEventListener('popstate', (e) => render({ scroll: e.state?.scroll || 0 }));

export const actions = {};
export const act = (name, fn) => { actions[name] = fn; };

let current = null;
let painted = null;
// En un servidor propio (dos o más personas que ya se conocen) no hay buscador ni tarjetas: esas pantallas llevan al inicio.
const MARKET = /^\/(buscar|resultados|guardados|reservar|p|precios|zonas|limpieza|gestion|como-funciona|sobre-nosotros|cuenta\/pagos|ayuda\/nueva|profesional\/(tarifas|zonas|saldo|cobros|opiniones|calculadora|nivel))(\/|$)/;
export async function render({ scroll = null, silent = false, keep = false } = {}) {
  const seq = ++renderSeq;
  const url = new URL(loc().pathname + loc().search, 'http://x');
  if (S.config?.caps?.group && (url.pathname === '/' || MARKET.test(url.pathname)) && !(url.pathname.startsWith('/p/') && S.me)) return navigate(defaultHome(), { replace: true });
  const m = match(url.pathname) || match('/404');
  current = { ...m, query: Object.fromEntries(url.searchParams), path: url.pathname };
  const app = document.getElementById('app');
  let own = false; // la pantalla decide dónde se queda (el chat, abajo del todo)
  if (!silent) {
    const t = setTimeout(() => { if (seq === renderSeq) app.querySelector('main')?.setAttribute('aria-busy', 'true'); }, 120);
    try {
      const out = await m.r.view({ params: m.params, query: current.query, path: url.pathname });
      clearTimeout(t);
      if (seq !== renderSeq) return;
      own = !!out.ownScroll;
      paint(out, m.r);
      painted = url.pathname;
    } catch (e) {
      clearTimeout(t);
      if (seq !== renderSeq) return;
      // Repintar la misma pantalla sin conexión no debe borrar lo que ya se ve (una conversación, un formulario):
      // se mantiene y se avisa. Solo una navegación nueva muestra el aviso de «Sin conexión».
      if (keep && e?.data?.offline && current.path === painted) { app.querySelector('main')?.removeAttribute('aria-busy'); toast('Sin conexión. Lo que ves puede no estar actualizado.'); return; }
      if (e instanceof ApiError && e.status === 401) { S.me = null; store.del('ch.token'); store.sset('ch.after', loc().pathname + loc().search); return navigate(`/acceso?motivo=${encodeURIComponent('Entra para continuar')}`, { replace: true }); }
      paint({ title: 'Algo no ha ido bien', body: errorBlock(e) }, m.r);
    }
  }
  if (scroll != null && !own) requestAnimationFrame(() => window.scrollTo(0, scroll));
}
export const rerender = () => render({ scroll: window.scrollY, keep: true });

function paint(out, r) {
  const app = document.getElementById('app');
  const focusId = document.activeElement?.id;
  app.className = out.wide ? 'wide' : '';
  const tabs = out.tabs === false ? '' : tabbar(out.tabs);
  app.innerHTML = `${out.header ?? appbar(out)}<main id="main" class="${out.actionBar ? 'with-action' : ''} ${out.mainClass || ''}" tabindex="-1">${out.body}</main>${out.actionBar ? `<div class="action-bar" role="region" aria-label="Resumen y acción">${out.actionBar}</div>${tabs.replace('class="tabbar"', 'class="tabbar desk-only"')}` : out.footer ? out.footer + tabs.replace('class="tabbar"', 'class="tabbar desk-only"') : tabs}${out.after || ''}<div id="live" class="sr-only" aria-live="polite"></div>`;
  document.title = `${out.title ? out.title + ' · ' : ''}${CONFIG.brand.name}`;
  if (out.mount) out.mount(app);
  if (focusId && document.getElementById(focusId)) document.getElementById(focusId).focus();
  else if (!out.noFocus) document.getElementById('main')?.focus({ preventScroll: true });
}
export function announce(msg) {
  const l = document.getElementById('live');
  if (l) { l.textContent = ''; setTimeout(() => { l.textContent = msg; }, 30); }
}

// Delegación de eventos
document.addEventListener('click', (e) => {
  const a = e.target.closest('a[href]');
  if (a) {
    const raw = a.getAttribute('href');
    const to = a.dataset.route || routeOf(raw);
    const plain = !a.target && !a.hasAttribute('download') && !a.dataset.native && !e.metaKey && !e.ctrlKey && !e.shiftKey && e.button === 0;
    if (to && plain) { e.preventDefault(); navigate(to); return; }
    if (to) return; // abrir en otra pestaña: el href ya está preparado
    if (raw.startsWith('#') && !raw.startsWith('#/')) { e.preventDefault(); document.getElementById(raw.slice(1))?.focus(); return; }
    if (LOCAL && raw.startsWith('/api/')) { e.preventDefault(); openLocalFile(raw); return; }
  }
  const el = e.target.closest('[data-act]');
  if (el && actions[el.dataset.act]) {
    e.preventDefault();
    if (el.dataset.busy) return; // evita doble toque
    Promise.resolve(actions[el.dataset.act](el, e)).catch((err) => toast(err.message || 'Algo ha fallado'));
  }
});
document.addEventListener('submit', (e) => {
  const f = e.target.closest('form[data-submit]');
  if (f && actions[f.dataset.submit]) {
    e.preventDefault();
    if (f.dataset.busy) return;
    const data = Object.fromEntries(new FormData(f));
    f.dataset.busy = '1';
    Promise.resolve(actions[f.dataset.submit](f, data, e)).catch((err) => toast(err.message || 'Algo ha fallado')).finally(() => { delete f.dataset.busy; });
  }
});
document.addEventListener('input', (e) => {
  const el = e.target.closest('[data-input]');
  if (el && actions[el.dataset.input]) actions[el.dataset.input](el, e);
});
document.addEventListener('change', (e) => {
  const el = e.target.closest('[data-change]');
  if (el && actions[el.dataset.change]) actions[el.dataset.change](el, e);
});
window.addEventListener('online', async () => { S.online = true; const n = await flushSteps(); toast(n ? 'Conexión recuperada. Lo pendiente ya está enviado.' : 'Conexión recuperada'); rerender(); });
window.addEventListener('offline', () => { S.online = false; toast('Sin conexión'); });

// Ejecuta una acción con bloqueo frente a doble toque.
export async function busy(el, fn) {
  if (!el || el.dataset.busy) return;
  el.dataset.busy = '1';
  el.setAttribute('aria-disabled', 'true');
  const label = el.innerHTML;
  try { return await fn(); }
  finally { if (el.isConnected) { delete el.dataset.busy; el.removeAttribute('aria-disabled'); el.innerHTML = label; } }
}

// ───────── componentes ─────────
const ICONS = {
  pin: '<path d="M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>',
  calendar: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m20 20-4.2-4.2"/>',
  heart: '<path d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z"/>',
  heartFill: '<path fill="currentColor" d="M12 20s-7.5-4.6-7.5-10.2A4.3 4.3 0 0 1 12 7a4.3 4.3 0 0 1 7.5 2.8C19.5 15.4 12 20 12 20z"/>',
  bookings: '<rect x="3.5" y="5" width="17" height="15.5" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4M9 15l2 2 4-4"/>',
  chat: '<path d="M5 18.5 3.5 21l.8-4A8 8 0 1 1 8 19.6"/><path d="M8.5 11h7M8.5 14h4"/>',
  user: '<circle cx="12" cy="8.5" r="4"/><path d="M4.5 20.5c1.2-3.8 4-5.5 7.5-5.5s6.3 1.7 7.5 5.5"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  agenda: '<rect x="4" y="3.5" width="16" height="17" rx="3"/><path d="M8 8h8M8 12h8M8 16h5"/>',
  inbox: '<path d="M4 13.5 6.5 5h11l2.5 8.5V19a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 19z"/><path d="M4 13.5h4.5l1 2h5l1-2H20"/>',
  star: '<path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
  starFill: '<path fill="currentColor" d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9z"/>',
  back: '<path d="M15 5l-7 7 7 7"/>',
  close: '<path d="M6 6l12 12M18 6 6 18"/>',
  chev: '<path d="m9 5 7 7-7 7"/>',
  chevDown: '<path d="m5 9 7 7 7-7"/>',
  filter: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>',
  sort: '<path d="M7 4v16M4 17l3 3 3-3M17 20V4M14 7l3-3 3 3"/>',
  map: '<path d="m9 4-5.5 2v14L9 18l6 2 5.5-2V4L15 6z"/><path d="M9 4v14M15 6v14"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  play: '<path fill="currentColor" d="M8 5.5v13l11-6.5z"/>',
  pause: '<path d="M8 5v14M16 5v14"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  image: '<rect x="3.5" y="5" width="17" height="14" rx="2.5"/><circle cx="9" cy="10" r="1.6"/><path d="m4 17 5-4.5 4 3.5 3-2.5 4 3.5"/>',
  checkCircle: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>',
  alert: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.5h.01"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  euro: '<path d="M17.5 6.5A7 7 0 1 0 17.5 17.5M4 10.5h9M4 14h8"/>',
  bed: '<path d="M3.5 18.5v-11M3.5 14h17v4.5M20.5 14v-2.5a3 3 0 0 0-3-3H11v5.5"/><circle cx="7.2" cy="11" r="1.7"/>',
  dots: '<circle cx="12" cy="12" r="8.5"/><path d="M8.5 12h.01M12 12h.01M15.5 12h.01"/>',
  broom: '<path d="M14 3.5 10 12M7 12h7l2.5 8.5h-12z"/><path d="M8.5 16.5v4M12 16.5v4"/>',
  sparkle: '<path d="M12 3.5l1.8 5 5 1.8-5 1.8-1.8 5-1.8-5-5-1.8 5-1.8z"/><path d="M19 15.5l.8 2 2 .8-2 .8-.8 2-.8-2-2-.8 2-.8z"/>',
  iron: '<path d="M3.5 17.5h17l-1.5-6a4 4 0 0 0-4-3h-6.5"/><path d="M9 8.5V6h8M3.5 17.5 6 12h13.5"/>',
  shirt: '<path d="M8.5 3.5 4 6l1.5 4.5 2.5-1V20.5h8V9.5l2.5 1L20 6l-4.5-2.5a3.5 3.5 0 0 1-7 0z"/>',
  box: '<path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4z"/><path d="M3.5 7.5 12 11.5l8.5-4M12 11.5v9"/>',
  window: '<rect x="4.5" y="3.5" width="15" height="17" rx="2"/><path d="M12 3.5v17M4.5 12h15"/>',
  send: '<path d="M4 12 20 4l-6 16-3-7z"/><path d="m11 13 9-9"/>',
  bell: '<path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
  shield: '<path d="M12 3.5 4.5 6v6c0 4.5 3.2 7.6 7.5 8.5 4.3-.9 7.5-4 7.5-8.5V6z"/><path d="m9 12 2 2 4-4"/>',
  flag: '<path d="M5 21V4M5 4h11l-2 4 2 4H5"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3"/>',
  repeat: '<path d="M4 11V9.5A3.5 3.5 0 0 1 7.5 6H19M16 3l3 3-3 3M20 13v1.5a3.5 3.5 0 0 1-3.5 3.5H5M8 21l-3-3 3-3"/>',
  minus: '<path d="M5 12h14"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  download: '<path d="M12 4v11M7 10l5 5 5-5M5 20h14"/>',
  logout: '<path d="M14 4h4.5A1.5 1.5 0 0 1 20 5.5v13a1.5 1.5 0 0 1-1.5 1.5H14M10 8l-4 4 4 4M6 12h10"/>',
  swap: '<path d="M7 4 4 7l3 3M4 7h13M17 20l3-3-3-3M20 17H7"/>',
  lock: '<rect x="5" y="10.5" width="14" height="10" rx="2.5"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>',
  euroCircle: '<circle cx="12" cy="12" r="9"/><path d="M15 8.5a4 4 0 1 0 0 7M7.5 11h5M7.5 13.5h5"/>',
  walk: '<circle cx="13" cy="4.5" r="1.5"/><path d="M10 21l2-6 2.5 2.5V21M8 12l2.5-4.5h3L16 11l2.5 1M10.5 7.5 9 14"/>',
  home: '<path d="M3 10.5 12 3l9 7.5"/><path d="M5.5 9v11.5h13V9"/><path d="M10 20.5V15h4v5.5"/>',
  car: '<path d="M5 16.5V12l1.8-4.6A2 2 0 0 1 8.7 6h6.6a2 2 0 0 1 1.9 1.4L19 12v4.5"/><path d="M3.5 16.5h17M5 12h14"/><circle cx="7.5" cy="16.5" r="1.8"/><circle cx="16.5" cy="16.5" r="1.8"/>',
  door: '<path d="M5 21V4.5A1.5 1.5 0 0 1 6.5 3h11A1.5 1.5 0 0 1 19 4.5V21M3 21h18"/><path d="M14.5 12h.01"/>',
  help: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6v.6M12 17h.01"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3M5.3 5.3l2.1 2.1M16.6 16.6l2.1 2.1M5.3 18.7l2.1-2.1M16.6 7.4l2.1-2.1"/>',
  paw: '<circle cx="7" cy="10" r="1.8"/><circle cx="17" cy="10" r="1.8"/><circle cx="10" cy="6" r="1.8"/><circle cx="14" cy="6" r="1.8"/><path d="M12 12c-3 0-5 3.5-5 5.5 0 1.5 1.5 2 2.5 2 1 0 1.5-.5 2.5-.5s1.5.5 2.5.5 2.5-.5 2.5-2c0-2-2-5.5-5-5.5z"/>',
  bottle: '<path d="M10 3h4v3l1.5 2.5V20a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1V8.5L10 6z"/><path d="M8.5 12h7"/>',
  target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4.5"/><circle cx="12" cy="12" r=".8" fill="currentColor"/>',
  more: '<circle cx="5" cy="12" r="1.3"/><circle cx="12" cy="12" r="1.3"/><circle cx="19" cy="12" r="1.3"/>',
  ban: '<circle cx="12" cy="12" r="8.5"/><path d="m6 6 12 12"/>',
  file: '<path d="M6 3.5h8l4 4v13H6z"/><path d="M14 3.5v4h4"/>',
};
export const icon = (name, cls = '') => `<svg class="i ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${ICONS[name] || ''}</svg>`;

// Logotipo «Chachat» dibujado a pincel (SVG con nombre accesible).
// Recursos estáticos: en la versión sin servidor la página vive en index.html y los archivos en public/.
export const asset = (p) => (LOCAL ? 'public/' : '/') + p;
// Fotos de las cuentas ficticias de demostración ("demo:ana" → fotos/ana.jpg); el resto, tal cual.
export const photoSrc = (ph) => (!ph ? null : ph.startsWith('demo:') ? asset(`fotos/${ph.slice(5)}.jpg`) : ph);
// Logotipo: archivos de marca, nunca letras reconstruidas con una fuente.
export function logo({ width = 130, white = true, kind = 'chachat', title = CONFIG.brand.name } = {}) {
  if (CONFIG.brand.name !== 'Chachat') return `<span class="h3" style="color:${white ? '#fff' : 'var(--marca)'}">${esc(title)}</span>`;
  const file = `marca/${kind}${white ? '-blanca' : ''}.png`;
  const ratio = 269 / 1040; // Ch@chat: archivo maestro del manual de marca
  return `<img class="brand-img" src="${asset(file)}" alt="${esc(title)}" width="${width}" height="${Math.round(width * ratio)}" />`;
}
export function appIcon(size = 64) {
  return `<img src="${asset('marca/avatar.png')}" alt="${esc(CONFIG.brand.name)}" width="${size}" height="${size}" style="border-radius:${Math.round(size / 4)}px" />`;
}
// Un único gesto de pincel por pantalla (por ejemplo, bajo el día elegido).
export const brushUnder = (color = 'var(--chicle)') => `<svg class="brush-under" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true"><path d="M3 7 C30 2 65 2 97 5" stroke="${color}" stroke-width="4" fill="none" stroke-linecap="round"/></svg>`;

export function avatar(p, size = 48) {
  const name = p.displayName || p.title || p.firstName || p.name || '?';
  const ini = name.split(/\s+/).map((w) => w[0]).join('').replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, '').slice(0, 2).toUpperCase();
  const src = photoSrc(p.photo);
  if (src) return `<span class="avatar" style="width:${size}px;height:${size}px"><img src="${esc(src)}" alt="" style="object-position:${esc(p.photoPos || '50% 40%')}" /></span>`;
  return `<span class="avatar" aria-hidden="true" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.36)}px">${esc(ini)}</span>`;
}
export function portrait(p, size = 96) {
  const ini = `${p.firstName?.[0] || '?'}${p.lastInitial || ''}`;
  const src = photoSrc(p.photo);
  const dim = size ? `width:${size}px;height:${size}px` : '';
  if (src) return `<span class="portrait" style="${dim}"><img src="${esc(src)}" alt="Retrato de ${esc(p.firstName)}" style="object-position:${esc(p.photoPos || '50% 40%')}"/></span>`;
  return `<span class="portrait" role="img" aria-label="Sin retrato publicado: iniciales de ${esc(p.firstName)}" style="${dim}"><span class="ini" ${size ? `style="font-size:${Math.round(size * 0.34)}px"` : ''}>${esc(ini)}</span></span>`;
}
export function stars(avg, count) {
  if (!avg) return '<span class="chip new">Nuevo en Chachat</span>';
  const v = (Math.round(avg * 10) / 10).toFixed(1).replace('.', ',');
  return `<span class="stars" aria-label="${v} de 5 estrellas">★ ${v}</span>${count != null ? ` <span class="muted small">· ${count} ${count === 1 ? 'reseña' : 'reseñas'}</span>` : ''}`;
}

export function demoBar() {
  if (!S.config?.config?.demo?.enabled || !S.demo) return '';
  const who = S.me ? `${S.me.name.split(' ')[0]} · ${S.me.activeMode === 'pro' ? 'profesional' : S.me.activeMode === 'support' ? 'soporte' : 'cliente'}` : 'Invitada';
  return `<div class="demo-bar" role="region" aria-label="Entorno de demostración"><span class="tag">${esc(CONFIG.demo.label)}</span><button data-act="openDemo" aria-label="Cuenta de prueba: ${esc(who)}. Cambiar cuenta o reloj">${icon('swap', 'sm')} ${esc(who)}</button></div>`;
}

export function appbar({ title = '', backTo = null, light = false, actions: acts = '', mode = true, hideBack = false } = {}) {
  const modeLbl = S.me?.roles?.includes('pro') && mode && S.me.activeMode === 'support' ? `<span class="mode-pill">${S.me.activeMode === 'pro' ? 'Modo profesional' : S.me.activeMode === 'support' ? 'Soporte' : 'Modo cliente'}</span>` : '';
  const bk = hideBack ? '' : `<button class="icon-btn" data-act="back" data-fallback="${esc(backTo || '')}" aria-label="Volver">${icon('back')}</button>`;
  return `<header class="appbar ${light ? 'light' : ''}">${bk}<h1>${esc(title)}</h1>${acts}${modeLbl}</header>`;
}
act('back', (el) => goBack(el.dataset.fallback));
export const defaultHome = () => (S.me?.activeMode === 'pro' ? '/profesional/hoy' : S.me?.activeMode === 'support' ? '/gestion' : S.config?.caps?.group ? (S.me ? '/mi-hogar' : '/acceso') : '/buscar');

export function tabbar(which) {
  const mode = which || (S.me?.activeMode === 'pro' ? 'pro' : S.me?.activeMode === 'support' ? 'support' : 'client');
  const p = loc().pathname;
  const msgs = S.me?.unreadMsgs ? `<span class="count">${S.me.unreadMsgs}</span>` : '';
  const pend = S.me?.proPending ? `<span class="count" aria-label="${S.me.proPending} pendientes">${S.me.proPending}</span>` : '';
  const tabs = mode === 'pro'
    ? [['/profesional/hoy', 'sun', 'Hoy', pend], ['/profesional/agenda', 'agenda', 'Agenda'], ['/profesional/ingresos', 'euroCircle', 'Ingresos'], ['/mensajes', 'chat', 'Mensajes', msgs], ['/cuenta', 'user', 'Cuenta']]
    : mode === 'support'
      ? [['/gestion', 'shield', 'Gestión'], ['/gestion?q=', 'search', 'Buscar'], ['/avisos', 'bell', 'Avisos'], ['/mensajes', 'chat', 'Mensajes'], ['/cuenta', 'user', 'Cuenta']]
      : S.config?.caps?.group ? (S.me ? [['/mi-hogar', 'home', 'Inicio'], ['/reservas', 'bookings', 'Visitas'], ['/mensajes', 'chat', 'Mensajes', msgs], ['/cuenta', 'user', 'Cuenta']] : [['/acceso', 'user', 'Entrar']])
      : [['/buscar', 'search', 'Buscar'], ['/reservas', 'bookings', 'Mis visitas'], ['/mi-hogar', 'home', 'Mi hogar'], ['/mensajes', 'chat', 'Mensajes', msgs], ['/cuenta', 'user', 'Cuenta']];
  const isCur = (href) => {
    const h = href.split('?')[0];
    if (h === '/buscar') return p.startsWith('/buscar') || p.startsWith('/resultados') || p.startsWith('/p/') || p.startsWith('/guardados');
    if (h === '/mi-hogar') return p.startsWith('/mi-hogar') || p.startsWith('/cuenta/viviendas') || p.startsWith('/cuenta/pagos');
    if (h === '/profesional/hoy') return p.startsWith('/profesional/hoy') || p.startsWith('/profesional/solicitudes');
    if (h === '/profesional/agenda') return p.startsWith('/profesional/agenda') || p.startsWith('/profesional/casas') || p.startsWith('/profesional/disponibilidad') || p.startsWith('/visitas');
    if (h === '/profesional/ingresos') return ['/profesional/ingresos', '/profesional/saldo', '/profesional/cobros', '/profesional/resumen'].some((x) => p.startsWith(x));
    if (h === '/cuenta') return p.startsWith('/cuenta') || ['/profesional/perfil', '/profesional/presentacion', '/profesional/tarifas', '/profesional/zonas', '/profesional/publicar', '/profesional/opiniones', '/profesional/nivel', '/profesional/calculadora', '/avisos'].some((x) => p.startsWith(x));
    if (h === '/reservas') return p.startsWith('/reservas') || p.startsWith('/solicitudes') || p.startsWith('/visitas');
    if (h === '/profesional/solicitudes') return p.startsWith('/profesional/solicitudes');
    if (h === '/profesional/perfil') return ['/profesional/perfil', '/profesional/presentacion', '/profesional/tarifas', '/profesional/zonas', '/profesional/disponibilidad', '/profesional/publicar', '/profesional/opiniones', '/profesional/ingresos', '/profesional/saldo', '/profesional/nivel', '/profesional/cobros', '/profesional/calculadora'].some((x) => p.startsWith(x));
    return p.startsWith(h);
  };
  return `<nav class="tabbar" aria-label="Navegación principal"><a class="tb-brand" href="${tabs[0][0]}" aria-label="${esc(CONFIG.brand.name)}, inicio">${logo({ white: false, width: 130, title: '' })}</a>${tabs.map(([href, ic, label, extra]) => `<a href="${href}" ${isCur(href) ? 'aria-current="page"' : ''}>${icon(ic)}<span>${label}</span>${extra || ''}</a>`).join('')}</nav>`;
}

// ───────── toast con «Deshacer» ─────────
let toastTimer;
export function toast(msg, { undo = null, ms = 4500 } = {}) {
  document.querySelector('.toast')?.remove();
  const t = document.createElement('div');
  t.className = 'toast';
  t.setAttribute('role', 'status');
  t.innerHTML = `<span>${esc(msg)}</span>${undo ? '<button type="button">Deshacer</button>' : ''}`;
  if (undo) t.querySelector('button').onclick = () => { t.remove(); undo(); };
  document.body.appendChild(t);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.remove(), ms);
}

// ───────── panel inferior accesible ─────────
export function panel(html, { label = 'Panel', onClose } = {}) {
  const opener = document.activeElement;
  const bd = document.createElement('div');
  bd.className = 'backdrop';
  bd.innerHTML = `<div class="panel" role="dialog" aria-modal="true" aria-label="${esc(label)}" tabindex="-1">${html}</div>`;
  const close = () => { bd.remove(); document.removeEventListener('keydown', onKey); onClose?.(); if (opener?.isConnected) opener.focus(); };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'Tab') {
      const f = [...bd.querySelectorAll('button,a,input,select,textarea,[tabindex="0"]')].filter((x) => !x.disabled);
      if (!f.length) return;
      if (e.shiftKey && document.activeElement === f[0]) { e.preventDefault(); f[f.length - 1].focus(); }
      else if (!e.shiftKey && document.activeElement === f[f.length - 1]) { e.preventDefault(); f[0].focus(); }
    }
  };
  bd.addEventListener('click', (e) => { if (e.target === bd || e.target.closest('[data-close]')) close(); });
  document.addEventListener('keydown', onKey);
  document.body.appendChild(bd);
  const first = bd.querySelector('input,select,textarea,button:not([data-close])') || bd.querySelector('.panel');
  first.focus();
  return { el: bd, close };
}

export function errorBlock(e) {
  const offline = e?.data?.offline;
  return `<div class="pad section"><div class="note ${offline ? 'warn' : 'bad'}" role="alert">${icon('alert')}<div><b>${offline ? 'Sin conexión' : e.status === 403 ? 'No tienes acceso' : e.status === 404 ? 'No lo encontramos' : 'No se ha podido cargar'}</b><p>${esc(e.message)}</p></div></div><div class="row" style="margin-top:16px"><button class="btn secondary" data-act="reload">Reintentar</button><a class="btn ghost" href="${defaultHome()}">Ir al inicio</a></div></div>`;
}
act('reload', () => rerender());

export const statusText = {
  request: { borrador: 'Borrador', enviada: 'Enviada', contrapropuesta: 'Contrapropuesta', aceptada: 'Aceptada', rechazada: 'Rechazada', retirada: 'Retirada', caducada: 'Caducada', pendiente_pago: 'Pendiente de confirmar el pago', pago_fallido: 'Pago no autorizado' },
  visit: { pendiente_confirmacion: 'Pendiente de confirmación', confirmada: 'Confirmada', en_curso: 'En curso', pendiente_cierre: 'Pendiente de cierre', completada: 'Completada', cancelada: 'Cancelada', pausada: 'En pausa', incidencia: 'En revisión' },
  payment: { sin_iniciar: 'Sin iniciar', requiere_accion: 'Requiere acción', autorizado: 'Preautorizado (no cobrado)', cobrado: 'Cobrado', fallido: 'Rechazado por el banco', anulado: 'Preautorización anulada', caducado: 'Preautorización caducada', disputado: 'En disputa con el banco', reembolsado_parcial: 'Reembolsado parcialmente', reembolsado: 'Reembolsado' },
  incident: { abierta: 'Abierta', en_revision: 'En revisión', pendiente_info: 'Pendiente de información', resuelta: 'Resuelta' },
  payout: { pendiente: 'Pendiente', retenido: 'Retenido por incidencia', disponible: 'Disponible', anulado: 'Anulado', enviada: 'Enviada', confirmada: 'Confirmada', fallida: 'Fallida' },
  withdrawal: { solicitada: 'Solicitada', procesando: 'En proceso', enviada: 'Enviada al banco', confirmada: 'Recibida', fallida: 'Fallida', devuelta: 'Devuelta a tu saldo' },
};

// Diálogos propios (sustituyen a confirm/prompt, que algunos marcos bloquean).
export function confirmDlg(question, { ok = 'Sí, continuar', cancel = 'Cancelar' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const p = panel(`<p class="bold" style="margin:4px 0 16px">${esc(question)}</p><div class="row"><button type="button" class="btn ghost grow" data-close>${esc(cancel)}</button><button type="button" class="btn primary grow" data-ok>${esc(ok)}</button></div>`, { label: question, onClose: () => { if (!done) resolve(false); } });
    p.el.querySelector('[data-ok]').addEventListener('click', () => { done = true; p.close(); resolve(true); });
  });
}
export function askText(question, { ok = 'Aceptar', cancel = 'Cancelar' } = {}) {
  return new Promise((resolve) => {
    let done = false;
    const p = panel(`<form><label class="field"><span class="lbl">${esc(question)}</span><textarea class="input" name="t" rows="3" required></textarea></label><div class="row" style="margin-top:12px"><button type="button" class="btn ghost grow" data-close>${esc(cancel)}</button><button class="btn primary grow">${esc(ok)}</button></div></form>`, { label: question, onClose: () => { if (!done) resolve(null); } });
    p.el.querySelector('form').addEventListener('submit', (e) => { e.preventDefault(); const v = e.target.t.value.trim(); if (!v) return; done = true; p.close(); resolve(v); });
  });
}

// Reduce una imagen en el navegador (lado mayor ≤ max px, JPEG) antes de subirla.
// Al redibujarla en un canvas se pierden también los metadatos (EXIF, ubicación).
export function shrinkImage(file, max = 1200) {
  return new Promise((resolve, reject) => {
    if (!/^image\/(jpeg|png)$/.test(file.type)) return reject(new Error('Solo se admiten fotos JPG o PNG'));
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const k = Math.min(1, max / Math.max(img.width, img.height));
      const c = document.createElement('canvas');
      c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('No hemos podido leer la imagen')); };
    img.src = url;
  });
}

// Instalar como app: usa el aviso del navegador si lo ofrece; si no, explica cómo hacerlo.
let installEvt = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installEvt = e; });
act('installApp', async () => {
  if (installEvt) { installEvt.prompt(); const r = await installEvt.userChoice.catch(() => null); installEvt = null; if (r?.outcome === 'accepted') toast('Chachat se ha instalado'); return; }
  if (matchMedia('(display-mode: standalone)').matches) return toast('Ya estás usando Chachat como app');
  panel(`<h2>Instalar Chachat</h2>
    <p class="small muted">Chachat funciona en el navegador y también como app, con su icono en la pantalla de inicio.</p>
    <div class="section"><p class="bold">iPhone o iPad (Safari)</p><p class="small">Pulsa Compartir y después «Añadir a pantalla de inicio».</p></div>
    <div class="section"><p class="bold">Android (Chrome)</p><p class="small">Abre el menú ⋮ y elige «Instalar aplicación» o «Añadir a pantalla de inicio».</p></div>
    <div class="section"><p class="bold">Ordenador (Chrome o Edge)</p><p class="small">Pulsa el icono de instalar en la barra de direcciones o, en el menú, «Instalar Chachat».</p></div>
    <button class="btn secondary block section" data-close>Entendido</button>`, { label: 'Instalar Chachat' });
});
