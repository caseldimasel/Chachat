// Espacio de cada relación: «Con Sara» para el hogar y «Casa de Jaime» para la profesional.
// Primero hay una visita para conoceros; si sale bien, desde aquí se organizan las visitas habituales
// (días, horas y forma de pago) y se gestiona cada visita: aplazarla o cancelarla.
// Todo sale de /api/relations/:id, que se calcula de las solicitudes, visitas y pagos que ya existen.
import { fullAddress, mapsHref } from './casa.js';
import { route, act, api, navigate, rerender, S, esc, icon, money, toast, panel, statusText, portrait, nowMs } from '../core.js';
import { expandSpec } from '../shared/schedule.js';
import { fmtTime, fmtDayNum, durLabel, addDays, weekday, localParts, fmtDateLong, cap, DAY_INITIALS, dayNameByIdx, daysLabel, mondayOf } from '../shared/time.js';
import { cancelPanel } from './booking.js';
import { openMove } from './semana.js';
import { seriesCard } from './acuerdo.js';
import { uncoveredCards } from './ausencias.js';
import { relNav } from './espacio.js';

const when = (v) => `${cap(fmtDateLong(v.date))} · ${fmtTime(v.start)}–${fmtTime(v.start + v.dur)}`;
const ST = { confirmada: 'Confirmada', en_curso: 'En curso', pendiente_cierre: 'Pendiente de cerrar', pausada: 'En pausa', completada: 'Hecha', cancelada: 'Cancelada', no_presentado: 'No se presentó' };

const manageBtn = (v, R, cls = 'ghost sm') => `<button type="button" class="btn ${cls}" data-act="visitManage" data-req="${v.requestId}" data-v="${v.id}" data-role="${R.role}" data-dur="${v.dur}" data-label="${esc(when(v))}">Cambiar</button>`;
function visitRow(v, R, { actions = true } = {}) {
  const can = actions && v.status === 'confirmada' && !v.pendingChange;
  const cents = v.cash?.status === 'confirmado' ? v.cash.cents : R.role === 'client' ? v.totalCents : v.proCents ?? v.serviceCents;
  const st = v.pendingChange ? 'Cambio por responder' : v.cash ? (v.cash.status === 'confirmado' ? (v.direct ? 'Pagada' : 'En efectivo') : v.direct ? 'Pago por confirmar' : 'Efectivo por confirmar') : v.status === 'confirmada' ? '' : ST[v.status] || statusText.visit?.[v.status] || v.status;
  return `<li class="rel-v"><div class="row between" style="gap:8px"><a href="/visitas/${v.id}" class="grow" style="text-decoration:none;color:inherit"><b class="small">${esc(cap(fmtDateLong(v.date)))}</b><br><span class="small muted">${esc([`${fmtTime(v.start)}–${fmtTime(v.start + v.dur)}`, v.home, st].filter(Boolean).join(' · '))} · <span class="num">${money(cents)}</span></span></a>${can ? manageBtn(v, R) : ''}</div></li>`;
}
const li = (href, ic, t, sub = '') => `<a class="list-item" href="${href}">${icon(ic)}<span class="grow">${t}${sub ? `<br><span class="xs muted">${sub}</span>` : ''}</span>${icon('chev', 'sm')}</a>`;

route('/relacion/:id', async ({ params }) => {
  if (!S.me) { navigate('/acceso'); return { body: '' }; }
  const { relation: R } = await api(`/relations/${encodeURIComponent(params.id)}`);
  const isClient = R.role === 'client', other = isClient ? R.profile.firstName : R.clientName;
  const base = `/relacion/${encodeURIComponent(R.id)}`;
  const again = isClient && R.stage === 'conocidos' && !R.pending.some((x) => x.kind === 'series'); // ya se conocen: lo principal es quedar otra vez
  const chat = R.conversationId ? `<a class="btn ${again && !R.next ? 'secondary' : 'primary'} grow" href="/mensajes/${R.conversationId}">Escribir</a>` : '';
  const next = R.next, H = R.nextHome;
  const hero = next ? `<div class="card rel-next"><p class="xs bold muted">PRÓXIMA VISITA</p><p class="h3" style="margin-top:2px">${esc(cap(fmtDateLong(next.date)))}</p><p>${fmtTime(next.start)}–${fmtTime(next.start + next.dur)}${next.home ? ` · ${esc(next.home)}` : ''}</p>
      ${H?.addressVisible ? `<p class="small" style="margin-top:4px">${esc(fullAddress(H))} · <a href="${mapsHref(H)}" target="_blank" rel="noopener" data-native="1">Cómo llegar</a></p>` : ''}
      <div class="row" style="gap:8px;margin-top:12px">${chat}${next.status === 'confirmada' && !next.pendingChange ? manageBtn(next, R, 'secondary grow') : `<a class="btn secondary grow" href="/visitas/${next.id}">Ver visita</a>`}</div></div>`
    : `<div class="card"><p>No hay visitas programadas.</p>${chat ? `<div class="row" style="margin-top:10px">${chat}</div>` : ''}</div>`;
  const stage = again ? `<div class="card section rel-cta"><p class="h3">${R.hadSeries ? `¿Seguís con ${esc(other)}?` : R.pair ? '¿Siempre los mismos días?' : `¿Qué tal con ${esc(other)}?`}</p>${R.pair ? '' : '<p class="small muted" style="margin-top:4px">Elige días y horas y cómo pagar.</p>'}<button type="button" class="btn primary block" style="margin-top:10px" data-act="fixedOpen" data-conv="${R.conversationId}">Días fijos</button></div>` : '';
  const anotherHome = isClient && R.series.length && R.myHomes.some((h) => h.covered && !R.series.some((s) => s.homeId === h.id));
  const habitual = R.series.length ? `<div class="section"><h2 class="h3">Visitas habituales</h2>${R.series.map((x) => seriesCard(x, R.role, R.id)).join('')}${anotherHome ? `<button type="button" class="btn ghost block" style="margin-top:8px" data-act="fixedOpen" data-conv="${R.conversationId}" data-home="${esc(R.myHomes.find((h) => h.covered && !R.series.some((x) => x.homeId === h.id))?.id || '')}">Días fijos en otra casa</button>` : ''}</div>` : '';
  const pend = R.pending.length || R.termsToAnswer ? `<div class="section"><h2 class="h3">Pendiente</h2>${R.termsToAnswer ? li(`${base}/acuerdo`, 'clock', `${R.termsToAnswer === 1 ? 'Un acuerdo' : `${R.termsToAnswer} acuerdos`} de ${esc(other)}`, 'Te toca responder') : ''}${R.pending.map((x) => li(`/reservas/${x.id}`, 'clock', x.kind === 'series' ? `${x.count} visitas habituales` : 'Una visita', x.pendingWith === R.role ? 'Te toca responder' : `Esperando a ${esc(other)}`)).join('')}</div>` : '';
  const P = R.period, nv = (n) => (n === 1 ? '1 visita' : `${n} visitas`);
  const period = P ? `<div class="card section"><p class="xs bold muted">${isClient ? 'POR PAGAR' : 'POR COBRAR'}</p>
      ${P.owedCount ? `<p class="h3 num" style="margin-top:2px">${money(P.owedCents)}</p><p class="small muted">${nv(P.owedCount)} ${P.nextCharge ? ` · se cobra el ${esc(fmtDateLong(P.nextCharge).toLowerCase())}` : ''}</p>${P.nextCharge ? '' : `<button type="button" class="btn secondary block" style="margin-top:10px" data-act="payOpen" data-rel="${esc(R.id)}">${isClient ? 'Pagar' : 'Me ha pagado'}</button>`}` : ''}
      ${P.failedCount ? `<p class="small" role="alert" style="margin-top:6px">${icon('alert', 'sm')} ${isClient ? `No se ha podido cobrar ${nv(P.failedCount)} (${money(P.failedCents)}). <a href="/cuenta/pagos">Revisa tu método de pago</a>.` : `Falta por cobrar ${nv(P.failedCount)} (${money(P.failedCents)}).`}</p>` : ''}</div>` : '';
  const rest = R.upcoming.filter((v) => v.id !== next?.id);
  const list = (vs, o) => `<ul class="rel-list">${vs.map((v) => visitRow(v, R, o)).join('')}</ul>`;
  const day = (d) => esc(fmtDateLong(d).toLowerCase());
  const active = R.done || R.habitual || R.upcoming.length || R.pair;
  const body = `${relNav(R.id, '', R.conversationId)}<div class="pad section">
    <div class="row" style="gap:12px;align-items:center"><span class="rel-ph">${isClient ? portrait(R.profile, 56) : icon('home')}</span><div><h1 style="font-size:22px">${esc(R.title)}</h1><p class="small muted">${[R.done ? `${R.done} ${R.done === 1 ? 'visita hecha' : 'visitas hechas'}` : R.pair ? '' : 'Primera visita', R.pair ? `${money(R.pair.rateCents)} la hora` : ''].filter(Boolean).join(' · ')}</p></div></div>
    <div class="section">${hero}</div>
    ${period}${uncoveredCards(R.uncovered)}${R.absences.map((a) => `<div class="note section">${icon('calendar')}<div>${isClient ? `${esc(other)} no estará` : 'No estarás'} ${a.from === a.until ? `el ${day(a.from)}` : `del ${day(a.from)} al ${day(a.until)}`}.</div></div>`).join('')}
    ${stage}${pend}${habitual}
    ${rest.length ? `<div class="section"><h2 class="h3">Próximas visitas</h2>${list(rest.slice(0, 3))}${rest.length > 3 ? `<details class="fold"><summary>${rest.length === 4 ? 'Ver 1 más' : `Ver ${rest.length - 3} más`}</summary>${list(rest.slice(3))}</details>` : ''}</div>` : ''}
    ${R.past.length ? `<details class="fold section"><summary>Visitas anteriores</summary>${list(R.past, { actions: false })}${R.pastCount > R.past.length ? `<a class="list-item" href="${base}/calendario"><span class="grow">Ver todas en el calendario</span>${icon('chev', 'sm')}</a>` : ''}</details>` : ''}
    <div class="section">${active ? `<button type="button" class="list-item wk-pick" data-act="arrOpen" data-id="${esc(R.id)}">${icon('repeat')}<span class="grow">Cómo os organizáis<br><span class="small muted">${esc(R.arrangement.waiting ? 'Por responder' : R.arrangement.text || 'Sin decidir')}</span></span>${icon('chev', 'sm')}</button>${li(`${base}/acuerdo`, 'file', 'Acuerdos, cambios y horas')}` : ''}${isClient && !R.pair ? li(`/p/${R.profile.id}`, 'user', `Perfil de ${esc(other)}`) : ''}${active ? li(`${base}/contratacion`, 'shield', 'Gestionar la contratación') : ''}${R.pair ? `<button type="button" class="list-item wk-pick" data-act="pairEnd" data-rel="${esc(R.id)}" data-name="${esc(other)}">${icon('close')}<span class="grow">Dejar de organizarnos</span></button>` : ''}</div>
  </div>`;
  return { title: R.title, body, backTo: isClient ? '/mi-hogar' : '/profesional/agenda' };
});

// Cambiar una visita: un botón por visita, y aquí las dos opciones.
let JOIN = null; // con qué visita se puede juntar la que está abierta
act('joinPick', () => JOIN?.());
act('visitManage', async (el) => {
  const { req, v, role, label } = el.dataset;
  const near = (await api(`/visits/${v}/near`).catch(() => ({ visits: [] }))).visits; // otras visitas de esa semana en la misma casa
  const pro = role === 'pro', joinBtn = (x) => `<button type="button" class="btn secondary block" data-act="relMove" data-req="${req}" data-v="${v}" data-join="${x.id}" data-close>Juntar con la del ${esc(dayNameByIdx(weekday(x.date)))}</button>`;
  JOIN = () => panel(`<h2>¿Con cuál?</h2><div class="stack" style="margin-top:12px">${near.map(joinBtn).join('')}</div>`, { label: 'Juntar dos visitas' });
  panel(`<h2>${esc(label)}</h2><div class="stack" style="margin-top:12px"><button type="button" class="btn primary block" data-act="relMove" data-req="${req}" data-v="${v}" data-close>Cambiar día u hora</button>${el.dataset.dur >= 240 ? `<button type="button" class="btn secondary block" data-act="relMove" data-req="${req}" data-v="${v}" data-split="1" data-close>Dividir en dos días</button>` : ''}${near.length > 1 ? `<button type="button" class="btn secondary block" data-act="joinPick" data-close>Juntar con otra visita</button>` : near.map(joinBtn).join('')}<button type="button" class="btn secondary block" data-act="relCancel" data-req="${req}" data-v="${v}" data-close>${pro ? 'No puedo ir' : 'Cancelar la visita'}</button></div>`, { label: 'Cambiar visita' });
});
act('relMove', (el) => openMove({ requestId: el.dataset.req, visitId: el.dataset.v, split: !!el.dataset.split, join: el.dataset.join }));
act('relCancel', async (el) => {
  const r = await api(`/requests/${el.dataset.req}`);
  cancelPanel(el.dataset.req, r.request.role === 'pro' ? 'pro' : 'client', 'pick', [el.dataset.v]);
});
