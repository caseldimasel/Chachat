// Parejas conectadas: un hogar o local y quien lo limpia que ya se conocen y se han unido con un enlace.
// Entre ellas no hay búsqueda, tarjeta ni gastos: se organizan y anotan lo que se pagan.
export const linkFor = (db, clientId, profileId) => (db.links || []).find((l) => l.clientId === clientId && l.profileId === profileId && !l.endedAt) || null;
export const everLinked = (db, clientId, profileId) => (db.links || []).some((l) => l.clientId === clientId && l.profileId === profileId);
// ¿Acepta visitas nuevas de esta persona? Un perfil privado solo existe para quien está conectado con él.
export const openTo = (db, p, userId) => !!p && (p.status === 'published' || (p.status === 'privado' && (p.userId === userId || !!linkFor(db, userId, p.id))));
// La casa que ella llevaba en su agenda antes de conectarse es la misma: no le quita hueco a esa pareja.
export const ownHomes = (db, clientId, profileId) => { const l = linkFor(db, clientId, profileId); return l?.proHomeId ? [l.proHomeId] : []; };
// Cómo se llama el sitio para quien limpia: «Casa de Carmen» o el nombre del local.
const LOOSE = { local: 'Local', oficina: 'Oficina', turistico: 'Piso' };
export function placeOf(db, clientId, profileId) {
  const who = (db.users.find((u) => u.id === clientId)?.name || 'tu cliente').split(' ')[0];
  const l = linkFor(db, clientId, profileId), h = l && db.homes.find((x) => x.id === l.homeId);
  if (!h || !LOOSE[h.kind]) return `Casa de ${who}`;
  const alias = String(h.alias || '').trim();
  return alias && !['casa', 'local', 'oficina', 'piso', 'piso turístico', 'vivienda'].includes(alias.toLowerCase()) ? alias : `${LOOSE[h.kind]} de ${who}`;
}
