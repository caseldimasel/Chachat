// Cabeceras de seguridad comunes a cualquier servidor (Node o Cloudflare).
// La dirección lleva a veces un enlace de un solo uso: «no-referrer» evita que salga hacia otras webs.
export const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; media-src 'self' data: blob:; connect-src 'self'; worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
export const SECURITY = {
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer',
  'x-frame-options': 'DENY',
  'x-robots-tag': 'noindex', // es de quienes tienen cuenta: que no salga en buscadores
  'permissions-policy': 'camera=(self), microphone=(self), geolocation=(self), payment=()',
  'content-security-policy': CSP,
};
