// Entrar con una clave propia, para cuando no hay servicio de SMS ni de correo.
// - Nunca se guarda la clave: solo su huella lenta (la calcula el servidor con scrypt) y una sal distinta por persona.
// - Cinco fallos seguidos cierran ese contacto quince minutos. El mensaje no dice si la cuenta existe.
// - Los enlaces de invitación y de clave nueva son aleatorios, de un solo uso, y se guardan como huella.
import { randomHex, sameHash, sha256 } from './auth.js';

export const CLAVE = { min: 8, max: 200, maxFails: 5, lockMin: 15, resetHours: 24, inviteDays: 7 };
export const newToken = () => { const t = randomHex(20); return { token: t, hash: sha256(t) }; };
export const tokenHash = (t) => sha256(String(t || ''));

const EASY = new Set(['12345678', '123456789', '1234567890', '87654321', '11111111', '00000000', 'password', 'contraseña', 'contrasena', 'qwertyui', 'chachat1', 'chachatchachat']);
export function badClave(clave, contact = '') {
  const s = String(clave || '');
  if (s.length < CLAVE.min) return `La clave necesita ${CLAVE.min} letras o números como mínimo`;
  if (s.length > CLAVE.max) return 'Esa clave es demasiado larga';
  const tel = String(contact).replace(/\D/g, '').slice(-9);
  if (EASY.has(s.toLowerCase()) || /^(.)\1+$/.test(s) || (tel && s.includes(tel)) || s.toLowerCase() === String(contact).toLowerCase()) return 'Esa clave es muy fácil de adivinar. Elige otra.';
  return null;
}
export async function setClave(db, userId, clave, hashKey, now) {
  const salt = randomHex(16), hash = await hashKey(String(clave), salt);
  (db.secrets ||= {})[userId] = { salt, hash, at: now };
}
// Con una cuenta que no existe se hace el mismo trabajo: el tiempo de respuesta no la delata.
export async function checkClave(db, userId, clave, hashKey) {
  const s = db.secrets?.[userId];
  const hash = await hashKey(String(clave || '').slice(0, CLAVE.max), s?.salt || '00000000000000000000000000000000');
  return !!s && sameHash(s.hash, hash);
}
const guardKey = (contact) => sha256(`g:${contact}`);
export const lockedFor = (db, contact, now) => { const g = db.guard?.[guardKey(contact)]; return g?.until > now ? Math.ceil((g.until - now) / 60000) : 0; };
export function noteFail(db, contact, now) {
  const all = (db.guard ||= {}), k = guardKey(contact), g = all[k] && now - all[k].at < 3600000 ? all[k] : { n: 0 };
  g.n += 1; g.at = now;
  if (g.n >= CLAVE.maxFails) { g.until = now + CLAVE.lockMin * 60000; g.n = 0; }
  all[k] = g;
}
export const clearFails = (db, contact) => { if (db.guard) delete db.guard[guardKey(contact)]; };
export function purgeClave(db, now) {
  for (const [k, g] of Object.entries(db.guard || {})) if (now - g.at > 3600000 && !(g.until > now)) delete db.guard[k];
  if (db.resets?.length) db.resets = db.resets.filter((r) => now < r.expiresAt && !r.usedAt);
}
// Freno por dirección de red: vive en memoria y no se guarda.
export function createLimiter() {
  const hits = new Map();
  return (key, max, windowMs, now) => {
    if (hits.size > 5000) for (const [k, l] of hits) if (now - l[l.length - 1] > windowMs) hits.delete(k);
    const l = (hits.get(key) || []).filter((t) => now - t < windowMs);
    l.push(now); hits.set(key, l.slice(-max - 1));
    return l.length <= max;
  };
}
