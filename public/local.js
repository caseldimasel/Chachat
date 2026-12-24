// Versión sin servidor: la misma lógica de server/api.js se ejecuta en la página
// y los datos se guardan en el navegador (localStorage), o en memoria si no hay.
import { createHandler } from '../server/api.js';

// Al cambiar los datos iniciales se cambia la clave: los navegadores con datos antiguos empiezan de cero.
const KEY = 'ch.localdb.v3';
const OLD_KEYS = ['ch.localdb'];
let mem = null;
const store = {
  get db() { return mem; },
  set db(v) { mem = v; },
  load() {
    try { const s = localStorage.getItem(KEY); mem = s ? JSON.parse(s) : null; } catch { mem = null; }
    try { if (!mem && OLD_KEYS.some((k) => localStorage.getItem(k))) { OLD_KEYS.forEach((k) => localStorage.removeItem(k)); localStorage.removeItem('ch.token'); } } catch { /* sin almacenamiento */ }
    return mem;
  },
  save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* sin almacenamiento: queda en memoria */ } },
};
// Todo vive en este navegador: un enlace de invitación solo se puede abrir aquí mismo.
const handle = createHandler(store, { shared: false });
// Serializa las peticiones, como hace Node con un único hilo.
let queue = Promise.resolve();
export function localFetch(method, url, headers, body) {
  const run = queue.then(() => handle(method, url, headers, body ? JSON.parse(JSON.stringify(body)) : {}));
  queue = run.catch(() => {});
  return run;
}
