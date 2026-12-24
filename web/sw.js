// Service worker de la versión web estática: permite instalar Chachat y abrirla sin conexión.
// Primero la red (para recibir siempre la última versión); sin conexión, la última copia guardada.
// Los datos de cada persona viven en su navegador (localStorage), no pasan por aquí.
// scripts/build-web.mjs sustituye estas dos líneas por la lista completa de archivos y una versión.
const CACHE = 'chachat-web-dev';
const SHELL = ['./', './index.html'];
self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', (e) => {
  e.waitUntil(caches.keys().then((ks) => Promise.all(ks.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith(
    fetch(e.request)
      .then((res) => { if (res.ok) { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); } return res; })
      .catch(async () => (await caches.match(e.request)) || (e.request.mode === 'navigate' ? caches.match('./index.html') : Response.error())),
  );
});
