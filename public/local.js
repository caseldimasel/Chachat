// Versión sin servidor: la misma lógica de server/api.js se ejecuta en la página
// y los datos se guardan en el navegador (localStorage), o en memoria si no hay.
import { createHandler } from '../server/api.js';

const KEY = 'ch.localdb';
let mem = null;
const store = {
  get db() { return mem; },
  set db(v) { mem = v; },
  load() {
    try { const s = localStorage.getItem(KEY); mem = s ? JSON.parse(s) : null; } catch { mem = null; }
    // Datos guardados con una versión anterior (sin los perfiles de Pozuelo): se vuelve a los datos iniciales.
    if (mem && !mem.profiles?.some((p) => p.id === 'lorena')) { mem = null; try { localStorage.removeItem('ch.token'); } catch { /* nada */ } }
    return mem;
  },
  save() { try { localStorage.setItem(KEY, JSON.stringify(mem)); } catch { /* sin almacenamiento: queda en memoria */ } },
};
const handle = createHandler(store);
// Serializa las peticiones, como hace Node con un único hilo.
let queue = Promise.resolve();
export function localFetch(method, url, headers, body) {
  const run = queue.then(() => handle(method, url, headers, body ? JSON.parse(JSON.stringify(body)) : {}));
  queue = run.catch(() => {});
  return run;
}
