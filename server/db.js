// Almacén JSON persistente. Node atiende cada petición de forma síncrona,
// así que cada operación de escritura es atómica respecto a las demás.
// - Escritura atómica (archivo temporal + rename).
// - Fotos y notas de voz aparte, en data/media/ (el archivo de datos sigue siendo ligero).
// - Copias automáticas en data/backups/ (una por hora como máximo, se conservan las últimas 72)
//   y una copia extra antes de cada migración de esquema.
import fs from 'node:fs';
import path from 'node:path';
import { uid as newId } from './uid.js';

export function createStore(file, { backups = true, keep = 72 } = {}) {
  let db = null;
  let lastBackup = 0;
  let written = null; // lo último que hay en disco: si nada cambia, no se vuelve a escribir
  const dir = path.join(path.dirname(file), 'backups');
  const mediaDir = path.join(path.dirname(file), 'media');
  const load = () => {
    if (fs.existsSync(file)) { written = fs.readFileSync(file, 'utf8'); db = JSON.parse(written); }
    return db;
  };
  const backup = (tag = 'auto') => {
    if (!backups || !fs.existsSync(file)) return null;
    fs.mkdirSync(dir, { recursive: true });
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    const out = path.join(dir, `${path.basename(file, '.json')}-${stamp}-${tag}.json`);
    fs.copyFileSync(file, out);
    const all = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
    for (const f of all.slice(0, Math.max(0, all.length - keep))) fs.rmSync(path.join(dir, f), { force: true });
    lastBackup = Date.now();
    return out;
  };
  const save = () => {
    const text = JSON.stringify(db);
    if (text === written) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (backups && Date.now() - lastBackup > 3600000) backup();
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, text);
    fs.renameSync(tmp, file);
    written = text;
  };
  return {
    get db() { return db; },
    set db(v) { db = v; },
    load,
    save,
    revert() { if (written) db = JSON.parse(written); },
    media: {
      put(data) { const id = newId('md'); fs.mkdirSync(mediaDir, { recursive: true }); fs.writeFileSync(path.join(mediaDir, id), data); return `blob:${id}`; },
      get(ref) { const f = path.join(mediaDir, path.basename(ref.slice(5))); return fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : null; },
    },
    backup,
  };
}

export { uid } from './uid.js';
