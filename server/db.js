// Almacén JSON persistente. Node atiende cada petición de forma síncrona,
// así que cada operación de escritura es atómica respecto a las demás.
// - Escritura atómica (archivo temporal + rename).
// - Copias automáticas en data/backups/ (una por hora como máximo, se conservan las últimas 72)
//   y una copia extra antes de cada migración de esquema.
import fs from 'node:fs';
import path from 'node:path';

export function createStore(file, { backups = true, keep = 72 } = {}) {
  let db = null;
  let lastBackup = 0;
  const dir = path.join(path.dirname(file), 'backups');
  const load = () => {
    if (fs.existsSync(file)) db = JSON.parse(fs.readFileSync(file, 'utf8'));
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
    fs.mkdirSync(path.dirname(file), { recursive: true });
    if (backups && Date.now() - lastBackup > 3600000) backup();
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, file);
  };
  return {
    get db() { return db; },
    set db(v) { db = v; },
    load,
    save,
    backup,
  };
}

export { uid } from './uid.js';
