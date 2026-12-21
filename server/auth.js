// Acceso sin contraseña con código de un solo uso.
// Módulo puro: lo usan el servidor (Node) y la versión que se ejecuta en el navegador.
// - El código es aleatorio por petición (6 cifras), se guarda solo como hash y caduca.
// - Límite de intentos por código, espera mínima entre envíos y máximo de envíos por hora.
// - Las sesiones se guardan por hash del token, con dispositivo, fecha y caducidad.

export const AUTH = {
  codeTtlMin: 10,
  maxAttempts: 5,
  resendCooldownSec: 30,
  maxSendsPerHour: 5,
  sessionDays: 60,
};

const cryptoObj = globalThis.crypto;
export function randomHex(bytes = 32) {
  const a = new Uint8Array(bytes);
  cryptoObj.getRandomValues(a);
  return [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}
export function randomCode() {
  const a = new Uint32Array(1);
  // Rechazo de muestreo para que las 1 000 000 combinaciones sean equiprobables.
  const lim = Math.floor(0x100000000 / 1e6) * 1e6;
  do cryptoObj.getRandomValues(a); while (a[0] >= lim);
  return String(a[0] % 1e6).padStart(6, '0');
}

// SHA-256 síncrono (FIPS 180-4) para hashes de códigos y tokens.
const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da, 0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);
export function sha256(str) {
  const msg = new TextEncoder().encode(String(str));
  const l = msg.length;
  const n = ((l + 9 + 63) >> 6) << 6;
  const buf = new Uint8Array(n);
  buf.set(msg);
  buf[l] = 0x80;
  const dv = new DataView(buf.buffer);
  dv.setUint32(n - 4, (l * 8) >>> 0);
  dv.setUint32(n - 8, Math.floor((l * 8) / 0x100000000));
  const H = new Uint32Array([0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]);
  const W = new Uint32Array(64);
  const rotr = (x, r) => (x >>> r) | (x << (32 - r));
  for (let o = 0; o < n; o += 64) {
    for (let i = 0; i < 16; i++) W[i] = dv.getUint32(o + i * 4);
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(W[i - 15], 7) ^ rotr(W[i - 15], 18) ^ (W[i - 15] >>> 3);
      const s1 = rotr(W[i - 2], 17) ^ rotr(W[i - 2], 19) ^ (W[i - 2] >>> 10);
      W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
    }
    let [a, b, c, d, e, f, g, h] = H;
    for (let i = 0; i < 64; i++) {
      const S1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25);
      const t1 = (h + S1 + ((e & f) ^ (~e & g)) + K[i] + W[i]) >>> 0;
      const S0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22);
      const t2 = (S0 + ((a & b) ^ (a & c) ^ (b & c))) >>> 0;
      h = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0;
    }
    H[0] += a; H[1] += b; H[2] += c; H[3] += d; H[4] += e; H[5] += f; H[6] += g; H[7] += h;
  }
  return [...H].map((x) => x.toString(16).padStart(8, '0')).join('');
}
// Comparación en tiempo constante de dos hashes hexadecimales.
export function sameHash(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

// Normaliza el contacto para que una misma persona no pueda crear dos cuentas
// con variantes del mismo correo o teléfono.
export function normalizeContact(raw) {
  const s = String(raw || '').trim();
  if (/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(s)) return { kind: 'email', value: s.toLowerCase() };
  const digits = s.replace(/[\s.()-]/g, '');
  if (/^[6789]\d{8}$/.test(digits)) return { kind: 'phone', value: `+34${digits}` };
  if (/^0034[6789]\d{8}$/.test(digits)) return { kind: 'phone', value: `+${digits.slice(2)}` };
  if (/^\+\d{9,15}$/.test(digits)) return { kind: 'phone', value: digits };
  return null;
}
export function maskContact(c) {
  if (!c) return '';
  if (c.includes('@')) { const [u, d] = c.split('@'); return `${u.slice(0, 2)}${'•'.repeat(Math.max(1, u.length - 2))}@${d}`; }
  return `${c.slice(0, 3)} ••• ••• ${c.slice(-3)}`;
}

export function deviceLabel(ua = '') {
  const os = /iPhone|iPad/.test(ua) ? 'iPhone/iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : 'Dispositivo';
  const br = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : ua ? 'Navegador' : 'App';
  return `${br} · ${os}`;
}

// Sesiones: db.sessions[hash(token)] = { id, userId, createdAt, lastSeen, expiresAt, device }
export function createSession(db, userId, now, ua) {
  const token = randomHex(32);
  db.sessions[sha256(token)] = { id: randomHex(6), userId, createdAt: now, lastSeen: now, expiresAt: now + AUTH.sessionDays * 86400000, device: deviceLabel(ua) };
  return token;
}
export function sessionFor(db, token, now) {
  if (!token) return null;
  const key = sha256(token);
  const s = db.sessions[key];
  if (!s || typeof s !== 'object') return null;
  if (s.expiresAt < now) { delete db.sessions[key]; return null; }
  if (now - s.lastSeen > 3600000) { s.lastSeen = now; s.expiresAt = now + AUTH.sessionDays * 86400000; }
  return { key, ...s };
}

// Códigos: db.authCodes[contacto] = { hash, purpose, expiresAt, attempts, sends: [ms] }
export function issueCode(db, contact, purpose, now) {
  db.authCodes = db.authCodes || {};
  const prev = db.authCodes[contact];
  const sends = (prev?.sends || []).filter((t) => now - t < 3600000);
  if (sends.length && now - sends[sends.length - 1] < AUTH.resendCooldownSec * 1000) {
    const wait = Math.ceil((AUTH.resendCooldownSec * 1000 - (now - sends[sends.length - 1])) / 1000);
    return { error: 429, message: `Espera ${wait} s antes de pedir otro código`, wait };
  }
  if (sends.length >= AUTH.maxSendsPerHour) return { error: 429, message: 'Has pedido demasiados códigos. Vuelve a intentarlo dentro de una hora.' };
  const code = randomCode();
  db.authCodes[contact] = { hash: sha256(`${contact}:${code}`), purpose, expiresAt: now + AUTH.codeTtlMin * 60000, attempts: 0, sends: [...sends, now] };
  return { code };
}
export function checkCode(db, contact, code, purpose, now) {
  const rec = db.authCodes?.[contact];
  const clean = String(code || '').replace(/\D/g, '');
  if (!rec || rec.purpose !== purpose) return { error: 400, message: 'Pide un código nuevo para continuar' };
  if (rec.expiresAt < now) return { error: 400, message: 'El código ha caducado. Pide uno nuevo.' };
  if (rec.attempts >= AUTH.maxAttempts) return { error: 429, message: 'Demasiados intentos. Pide un código nuevo.' };
  rec.attempts += 1;
  if (!sameHash(rec.hash, sha256(`${contact}:${clean}`))) {
    const left = AUTH.maxAttempts - rec.attempts;
    return { error: 400, message: left > 0 ? `Ese código no coincide. Comprueba el último que has recibido. Te quedan ${left} ${left === 1 ? 'intento' : 'intentos'}.` : 'Demasiados intentos. Pide un código nuevo.' };
  }
  delete db.authCodes[contact];
  return { ok: true };
}
export function purgeAuth(db, now) {
  for (const [k, r] of Object.entries(db.authCodes || {})) if (r.expiresAt < now - 3600000) delete db.authCodes[k];
  for (const [k, s] of Object.entries(db.sessions || {})) if (typeof s !== 'object' || s.expiresAt < now) delete db.sessions[k];
}
