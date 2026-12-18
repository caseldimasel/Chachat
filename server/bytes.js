// Bytes sin depender de Buffer, para que la lógica funcione igual en Node y en el navegador.
const B = globalThis.Buffer;
export const fromBase64 = (s) => (B ? new Uint8Array(B.from(s, 'base64')) : Uint8Array.from(atob(s), (c) => c.charCodeAt(0)));
export function toBase64(bytes) {
  if (B) return B.from(bytes).toString('base64');
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
export const utf8 = (s) => new TextEncoder().encode(s);
// Cadena con caracteres 0–255 (WinAnsi/latin1) → bytes, uno por carácter.
export const latin1 = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0) & 0xff);
export function concat(parts) {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}
