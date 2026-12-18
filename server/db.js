// Almacén JSON persistente. Node atiende cada petición de forma síncrona,
// así que cada operación de escritura es atómica respecto a las demás.
import fs from 'node:fs';
import path from 'node:path';

export function createStore(file) {
  let db = null;
  const load = () => {
    if (fs.existsSync(file)) db = JSON.parse(fs.readFileSync(file, 'utf8'));
    return db;
  };
  const save = () => {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = file + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(db));
    fs.renameSync(tmp, file);
  };
  return {
    get db() { return db; },
    set db(v) { db = v; },
    load,
    save,
  };
}

let counter = Date.now() % 100000;
export function uid(prefix) {
  counter += 1;
  return `${prefix}_${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
