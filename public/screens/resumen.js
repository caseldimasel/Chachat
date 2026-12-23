// Resumen del mes: visitas, horas e importes por persona y por vivienda, para el hogar y para quien limpia.
// Sale de /api/summary/month, que usa los desgloses guardados de cada visita (no recalcula precios).
import { route, api, navigate, S, esc, icon, money, store, fileUrl } from '../core.js';
import { fmtTime, fmtDayNum, durLabel, cap } from '../shared/time.js';

const monthLabel = (m) => new Intl.DateTimeFormat('es-ES', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${m}-01T12:00:00Z`));
const shift = (m, n) => { const [y, mo] = m.split('-').map(Number); const d = new Date(Date.UTC(y, mo - 1 + n, 1)); return d.toISOString().slice(0, 7); };
const hours = (min) => (min ? durLabel(min) : '0 h');
const KIND = { pagada: ['Pagada', 'ok'], pendiente: ['Pendiente de pago', 'warn'], programada: ['Programada', ''], pausada: ['En pausa', 'muted'], cancelada: ['Cancelada', 'muted'], devuelta: ['Devuelta', 'muted'], revision: ['En revisión', 'warn'] };

route('/resumen', async ({ query }) => {
  if (!S.me) { store.sset('ch.after', '/resumen'); navigate('/acceso?motivo=Entra para ver tu resumen'); return { body: '' }; }
  const role = query.como === 'pro' || (query.como !== 'hogar' && S.me.activeMode === 'pro') ? 'pro' : 'client';
  const R = await api(`/summary/month?role=${role}${query.mes ? `&month=${encodeURIComponent(query.mes)}` : ''}${query.casa ? `&home=${encodeURIComponent(query.casa)}` : ''}`);
  const isPro = role === 'pro';
  const t = R.total;
  const qh = (m, h) => `/resumen?mes=${m}${query.como ? `&como=${query.como}` : ''}${h ? `&casa=${h}` : ''}`;
  const q = (m) => qh(m, query.casa);
  const file = (f) => fileUrl(`/summary/month?role=${role}&month=${R.month}${query.casa ? `&home=${encodeURIComponent(query.casa)}` : ''}&format=${f}`);
  const nav = `<div class="row between res-nav"><a class="btn ghost sm" href="${q(shift(R.month, -1))}" aria-label="Mes anterior">${icon('back', 'sm')} ${esc(cap(monthLabel(shift(R.month, -1)).split(' ')[0]))}</a><a class="btn ghost sm" href="${q(shift(R.month, 1))}" aria-label="Mes siguiente">${esc(cap(monthLabel(shift(R.month, 1)).split(' ')[0]))} ${icon('chev', 'sm')}</a></div>`;
  const totals = `<div class="card section"><div class="res-grid">
      <div><p class="xs muted bold">PAGADO</p><p class="h3 num">${money(t.paidCents)}</p></div>
      <div><p class="xs muted bold">PENDIENTE DE PAGO</p><p class="h3 num">${money(t.pendingCents)}</p></div>
      <div><p class="xs muted bold">PROGRAMADO</p><p class="h3 num">${money(t.plannedCents)}</p></div>
      <div><p class="xs muted bold">HECHO</p><p class="h3 num">${hours(t.minutes)}</p></div></div>
    <p class="small muted" style="margin-top:8px">${t.visits ? `${t.visits} ${t.visits === 1 ? 'visita' : 'visitas'} este mes` : 'Ninguna visita este mes'}${t.cancelled ? ` · ${t.cancelled} ${t.cancelled === 1 ? 'cancelada' : 'canceladas'}` : ''}${t.paused ? ` · ${t.paused} en pausa` : ''}. ${t.cancelFeeCents ? `En lo pagado hay ${money(t.cancelFeeCents)} por visitas canceladas fuera de plazo. ` : ''}${isPro ? 'Lo que recibes, ya descontada la comisión. Lo pagado pasa a tu saldo después del periodo de seguridad.' : 'Lo que pagas, con la gestión incluida.'} «Programado» son visitas futuras: si cambian, cambia.</p></div>`;
  const group = (title, list, extra = () => '') => (list.length ? `<div class="section"><h2 class="h3">${title}</h2>${list.map((g) => `<div class="list-row res-row"><div class="row between" style="gap:8px"><span><b>${esc(g.name)}</b>${extra(g)}<br><span class="xs muted">${g.visits} ${g.visits === 1 ? 'visita' : 'visitas'} · ${hours(g.minutes)} hechas${g.cancelled ? ` · ${g.cancelled} cancel.` : ''}</span></span><span class="r num"><b>${money(g.paidCents + g.pendingCents + g.plannedCents)}</b>${g.pendingCents ? `<br><span class="xs muted">${money(g.pendingCents)} pendiente</span>` : ''}</span></div></div>`).join('')}</div>` : '');
  const byPerson = group(isPro ? 'Por casa' : 'Por persona', R.relations, (g) => '');
  const byHome = !isPro && query.casa ? `<p class="section"><b>Solo ${esc(R.homes[0]?.name || 'esta vivienda')}</b> · <a href="${qh(R.month)}">Ver todas</a></p>` : !isPro && R.homes.length > 1 ? group('Por vivienda', R.homes, (g) => `${g.zone ? ` <span class="xs muted">· ${esc(g.zone)}</span>` : ''} <a class="small" href="${qh(R.month, g.id)}">Ver solo esta</a>`) : '';
  const rows = R.rows.length ? `<div class="section"><h2 class="h3">Visitas del mes</h2>${R.rows.map((r) => `<a class="list-item" href="${r.receiptId ? `/cuenta/pagos/${r.receiptId}` : `/visitas/${r.id}`}"><span class="grow"><b class="small">${esc(cap(fmtDayNum(r.date)))} · ${fmtTime(r.start)}–${fmtTime(r.start + r.dur)}</b><br><span class="xs muted">${isPro ? esc(r.home) : `${esc(r.who)}${R.homes.length > 1 ? ` · ${esc(r.home)}` : ''}`} · <span class="res-k ${KIND[r.kind][1]}">${KIND[r.kind][0]}</span>${r.receiptId ? ' · recibo' : ''}</span></span><span class="num small">${['cancelada', 'pausada', 'devuelta'].includes(r.kind) && !r.cents ? '—' : money(r.cents)}</span>${icon('chev', 'sm')}</a>`).join('')}</div>` : `<p class="small muted section">No hay visitas en ${esc(monthLabel(R.month))}.</p>`;
  const outside = isPro && R.outside?.homes ? `<div class="card flat section"><p class="bold">${icon('home', 'sm')} Casas fuera de Chachat</p>${R.outside.items.length ? R.outside.items.map((x) => `<p class="small">${esc(x.name)}: <b class="num">${money(x.paidCents)}</b> apuntado como pagado${x.pendingCount ? ` · ${x.pendingCount} sin pagar` : ''}</p>`).join('') : `<p class="small muted">Este mes no has apuntado cobros de tus ${R.outside.homes} ${R.outside.homes === 1 ? 'casa' : 'casas'} de fuera.</p>`}<p class="xs muted" style="margin-top:4px">Solo lo que tú apuntas en Mis casas. Ese dinero no pasa por Chachat y no está en las cifras de arriba.</p><a class="small" href="/profesional/casas">Ir a Mis casas</a></div>` : '';
  const body = `<div class="pad section"><h1>Resumen de ${esc(monthLabel(R.month))}</h1>${nav}${query.casa ? byHome : ''}${totals}${byPerson}${query.casa ? '' : byHome}${outside}${rows}
    ${R.rows.length ? `<div class="row wrap section" style="gap:8px"><a class="btn secondary sm" href="${file('pdf')}" download="resumen-visitas-${R.month}.pdf" data-native="1">${icon('download', 'sm')} PDF</a><a class="btn secondary sm" href="${file('csv')}" download="resumen-visitas-${R.month}.csv" data-native="1">${icon('download', 'sm')} CSV</a></div>` : ''}
    <div class="section">${isPro ? `<a class="list-item" href="/profesional/saldo">${icon('euro')}<span class="grow">Mi saldo y transferencias</span>${icon('chev', 'sm')}</a>` : `<a class="list-item" href="/cuenta/pagos">${icon('euroCircle')}<span class="grow">Pagos y recibos</span>${icon('chev', 'sm')}</a>`}</div>
    <p class="xs muted section">${isPro ? 'Cifras de la versión de pruebas con pagos simulados.' : 'Los recibos no tienen valor fiscal. Pagos simulados en la versión de pruebas.'}</p></div>`;
  return { title: 'Resumen', body, backTo: isPro ? '/profesional/ingresos' : '/mi-hogar' };
});
