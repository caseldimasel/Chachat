// Migraciones del esquema de datos. Cada una es idempotente y se aplica una sola vez,
// en orden, al arrancar. Antes de migrar se guarda una copia (ver db.js → backup).
// Para revertir: restaurar la copia previa (CONFIGURACION.md → «Copias y restauración»).
import { normalizeContact } from './auth.js';

const MIGRATIONS = [
  {
    v: 2,
    name: 'acceso real: sesiones con hash, códigos de un solo uso, contactos normalizados, tickets',
    up(db) {
      // Las sesiones antiguas eran «token → userId» en claro: se invalidan (hay que volver a entrar).
      for (const [k, s] of Object.entries(db.sessions || {})) if (typeof s !== 'object') delete db.sessions[k];
      db.authCodes = db.authCodes || {};
      db.tickets = db.tickets || [];
      for (const u of db.users || []) {
        const n = normalizeContact(u.contact);
        if (n) { u.contact = n.value; u.contactKind = n.kind; }
        u.consents = u.consents || [];
      }
    },
  },
];
export const SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].v;

export function migrate(db, { onBeforeMigrate } = {}) {
  db.meta = db.meta || { version: 1 };
  const from = db.meta.schema || 1;
  const pending = MIGRATIONS.filter((m) => m.v > from);
  if (!pending.length) return [];
  onBeforeMigrate?.(from);
  for (const m of pending) {
    m.up(db);
    db.meta.schema = m.v;
    (db.meta.migrations = db.meta.migrations || []).push({ v: m.v, name: m.name, at: Date.now() });
  }
  return pending.map((m) => m.v);
}
