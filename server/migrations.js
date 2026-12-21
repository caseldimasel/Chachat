// Migraciones del esquema de datos. Cada una es idempotente y se aplica una sola vez,
// en orden, al arrancar. Antes de migrar se guarda una copia (ver db.js → backup).
// Para revertir: restaurar la copia previa (CONFIGURACION.md → «Copias y restauración»).
import { normalizeContact } from './auth.js';
import { seedTariffs, isProduction } from './finance/tariffs.js';
import { uid } from './uid.js';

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
  {
    v: 3,
    name: 'modelo económico: tarifas versionadas, libro contable, saldo, retiradas, niveles, promociones',
    up(db) {
      for (const k of ['ledger', 'tariffs', 'withdrawals', 'payoutAccounts', 'promotions', 'simEvents', 'providerLedger']) db[k] = db[k] || [];
      for (const k of ['ledgerKeys', 'relationships']) db[k] = db[k] || {};
      db.metrics = db.metrics || { searchesByDay: {} };
      // El escenario de pruebas solo se carga fuera de producción.
      if (!isProduction()) seedTariffs(db, Date.now());
      // Perfiles de ejemplo con cobro simulado: cuenta de cobro simulada equivalente.
      for (const p of db.profiles || []) {
        if (p.verifications?.payout === 'valida' && p.verifications.simulated && !db.payoutAccounts.some((a) => a.userId === p.userId)) {
          db.payoutAccounts.push({ id: uid('pa'), userId: p.userId, providerRef: uid('acct_sim'), holderName: p.firstName, country: 'ES', ibanLast4: '1332', status: 'verificada', simulated: true, requirements: [], updatedAt: Date.now(), history: [{ at: Date.now(), status: 'verificada', note: 'Cuenta simulada de ejemplo' }] });
        }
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
