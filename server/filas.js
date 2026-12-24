// Almacén por filas (SQLite) para el servidor en Cloudflare: cada visita, mensaje o pago es una fila
// y solo se escriben las que cambian. Fotos y notas de voz van aparte y no se quedan en memoria.
// Recibe «run(sql, ...valores) → filas» y «tx(función)», así se prueba igual con el SQLite de Node.
import { uid } from './uid.js';

const PART = 500_000; // una fila admite 2 MB; en trozos caben también los textos largos con tildes
const isObj = (x) => x && typeof x === 'object' && !Array.isArray(x);
// Cómo se guarda cada colección: «a» lista de elementos con id propio, «o» mapa, «v» un valor entero.
const kindOf = (v) => {
  if (isObj(v)) return 'o';
  if (!Array.isArray(v)) return 'v';
  const ids = new Set();
  for (const x of v) { if (!isObj(x) || typeof x.id !== 'string' || !x.id || ids.has(x.id)) return 'v'; ids.add(x.id); }
  return 'a';
};
const parts = (s) => { const out = []; for (let i = 0; i < s.length; i += PART) out.push(s.slice(i, i + PART)); return out.length ? out : ['']; };

export function createRowStore({ run, tx }) {
  run('CREATE TABLE IF NOT EXISTS col (name TEXT PRIMARY KEY, kind TEXT NOT NULL, pos INTEGER NOT NULL)');
  run('CREATE TABLE IF NOT EXISTS item (col TEXT NOT NULL, id TEXT NOT NULL, part INTEGER NOT NULL, ord REAL NOT NULL, json TEXT NOT NULL, PRIMARY KEY (col, id, part)) WITHOUT ROWID');
  run('CREATE TABLE IF NOT EXISTS media (id TEXT NOT NULL, part INTEGER NOT NULL, data TEXT NOT NULL, PRIMARY KEY (id, part)) WITHOUT ROWID');
  let db = null, seen = new Map(); // colección → { kind, pos, items: id → { json, ord, n } }
  const stats = { writes: 0 };

  const load = () => {
    seen = new Map(); db = null;
    const cols = run('SELECT name, kind, pos FROM col ORDER BY pos');
    if (!cols.length) return null;
    db = {};
    for (const c of cols) seen.set(c.name, { kind: c.kind, pos: c.pos, items: new Map() });
    for (const r of run('SELECT col, id, part, ord, json FROM item ORDER BY col, id, part')) {
      const it = seen.get(r.col)?.items; if (!it) continue;
      const e = it.get(r.id); if (e) { e.json += r.json; e.n++; } else it.set(r.id, { json: r.json, ord: r.ord, n: 1 });
    }
    for (const [name, c] of seen) {
      const l = [...c.items].sort((a, b) => a[1].ord - b[1].ord);
      db[name] = c.kind === 'v' ? JSON.parse(l[0][1].json) : c.kind === 'a' ? l.map(([, e]) => JSON.parse(e.json)) : Object.fromEntries(l.map(([k, e]) => [k, JSON.parse(e.json)]));
    }
    return db;
  };

  const put = (col, id, e, old) => {
    const p = parts(e.json);
    p.forEach((s, i) => { run('INSERT OR REPLACE INTO item (col, id, part, ord, json) VALUES (?, ?, ?, ?, ?)', col, id, i, e.ord, s); stats.writes++; });
    if (old && old.n > p.length) run('DELETE FROM item WHERE col = ? AND id = ? AND part >= ?', col, id, p.length);
    e.n = p.length;
  };
  // El orden de una lista se conserva sin reescribirla: lo nuevo va al final o entre sus dos vecinos.
  const place = (keys, old) => {
    let last = 0; const ords = [];
    for (let i = 0; i < keys.length; i++) {
      let o = old.get(keys[i])?.ord;
      if (o == null || o <= last) {
        let next = null;
        for (let j = i + 1; j < keys.length && next == null; j++) { const x = old.get(keys[j])?.ord; if (x != null && x > last) next = x; }
        o = next == null ? Math.floor(last) + 1 : (last + next) / 2;
        if (o <= last || o === next) return keys.map((_, k) => k + 1); // sin sitio entre los dos: se numera de nuevo
      }
      ords.push(o); last = o;
    }
    return ords;
  };
  const write = () => {
    const now = new Map(); let pos = 0;
    for (const [name, v] of Object.entries(db)) {
      if (v === undefined) continue;
      const kind = kindOf(v), was = seen.get(name), same = was?.kind === kind, old = same ? was.items : new Map(), items = new Map();
      if (was && !same) run('DELETE FROM item WHERE col = ?', name);
      const c = { kind, pos: pos++, items };
      if (!same || was.pos !== c.pos) { run('INSERT OR REPLACE INTO col (name, kind, pos) VALUES (?, ?, ?)', name, kind, c.pos); stats.writes++; }
      const list = kind === 'v' ? [['', v]] : kind === 'a' ? v.map((x) => [x.id, x]) : Object.entries(v).filter(([, x]) => x !== undefined);
      const ords = place(list.map(([k]) => k), old);
      list.forEach(([k, x], i) => {
        const e = { json: JSON.stringify(x), ord: ords[i], n: 1 }, o = old.get(k);
        if (o && o.json === e.json && o.ord === e.ord) return items.set(k, o);
        put(name, k, e, o); items.set(k, e);
      });
      for (const k of old.keys()) if (!items.has(k)) { run('DELETE FROM item WHERE col = ? AND id = ?', name, k); stats.writes++; }
      now.set(name, c);
    }
    for (const name of seen.keys()) if (!now.has(name)) { run('DELETE FROM item WHERE col = ?', name); run('DELETE FROM col WHERE name = ?', name); stats.writes++; }
    return now;
  };

  return {
    get db() { return db; },
    set db(v) { db = v; },
    load,
    // Todo o nada: si no se puede guardar, se vuelve a lo último guardado y quien lo pidió recibe el aviso.
    save() { try { seen = tx(write); } catch (e) { load(); throw e; } },
    revert: load,
    media: {
      put(data) { const id = uid('md'); tx(() => parts(data).forEach((s, i) => { run('INSERT INTO media (id, part, data) VALUES (?, ?, ?)', id, i, s); stats.writes++; })); return `blob:${id}`; },
      get(ref) { const l = run('SELECT data FROM media WHERE id = ? ORDER BY part', String(ref).slice(5)); return l.length ? l.map((r) => r.data).join('') : null; },
    },
    stats,
  };
}
