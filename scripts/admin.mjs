// Herramienta de administración por línea de comandos (con el servidor PARADO).
//   node scripts/admin.mjs staff <correo|teléfono> <admin|support|finance|none>   nombra al equipo (el primer admin)
//   node scripts/admin.mjs backup                                                copia de la base en data/backups/
//   node scripts/admin.mjs restore <archivo>                                     restaura una copia (guarda antes la actual)
//   node scripts/admin.mjs info                                                  versión de esquema y recuentos
// Usa DB_FILE si está definido; si no, data/db.json.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createStore } from '../server/db.js';
import { normalizeContact } from '../server/auth.js';
import { migrate } from '../server/migrations.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const file = process.env.DB_FILE || path.join(root, 'data', 'db.json');
const store = createStore(file);
const [cmd, a, b] = process.argv.slice(2);
const die = (m) => { console.error(m); process.exit(1); };

if (cmd === 'backup') { console.log(store.backup('manual') || 'No hay base que copiar'); process.exit(0); }
if (cmd === 'restore') {
  if (!a || !fs.existsSync(a)) die('Indica un archivo de copia existente');
  JSON.parse(fs.readFileSync(a, 'utf8'));
  console.log('Copia de seguridad de la actual:', store.backup('antes-de-restaurar'));
  fs.copyFileSync(a, file);
  console.log('Restaurada:', a);
  process.exit(0);
}
if (!store.load()) die(`No existe la base ${file}`);
migrate(store.db, { onBeforeMigrate: () => store.backup('antes-de-migrar') });
const db = store.db;
if (cmd === 'info') {
  console.log({ schema: db.meta.schema, users: db.users.length, profiles: db.profiles.length, requests: db.requests.length, visits: db.visits.length, payments: db.payments.length });
} else if (cmd === 'staff') {
  const n = normalizeContact(a) || die('Contacto no válido');
  if (!['admin', 'support', 'finance', 'none'].includes(b)) die('Rol: admin, support, finance o none');
  const u = db.users.find((x) => x.contact === n.value && !x.deletedAt) || die('No hay ninguna cuenta con ese contacto: tiene que registrarse antes');
  if (b === 'none') { u.roles = u.roles.filter((r) => r !== 'support'); delete u.staffRole; if (u.activeMode === 'support') u.activeMode = 'client'; }
  else { if (!u.roles.includes('support')) u.roles.push('support'); u.staffRole = b; }
  db.audit.push({ id: `au_cli_${Date.now()}`, operator: 'cli', operatorName: 'línea de comandos', at: Date.now(), action: 'rol_equipo', target: u.id, reason: 'herramienta de administración', result: b });
  store.save();
  console.log(`${u.name || u.contact}: ${b}`);
} else die('Uso: node scripts/admin.mjs staff|backup|restore|info');
