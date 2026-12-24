// Service worker de Chachat: permite instalar la app y abrirla sin conexión.
// Siempre intenta la red primero (los datos y horarios deben ser actuales);
// si no hay conexión, sirve la última copia de la interfaz. La API nunca se guarda.
const CACHE = 'chachat-v5';
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(['/', '/styles.css', '/app.js', '/core.js', '/marca/avatar.png', '/marca/firma.png', '/marca/chachat-blanca.png', '/antes.js', '/fuentes/dm-sans.woff2'])).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin || url.pathname.startsWith('/api/')) return;
  // Todas las direcciones de la app son la misma página: se guarda una sola copia, sin enlaces de invitación.
  const page = e.request.mode === 'navigate';
  e.respondWith(
    fetch(e.request)
      .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(page ? '/' : e.request, copy)); } return res; })
      .catch(async () => (await caches.match(page ? '/' : e.request)) || Response.error()),
  );
});
