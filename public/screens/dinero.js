// Dinero: «Mi saldo», retiradas, cuenta de cobro, «Mi nivel en Chachat», calculadora de ingresos
// y, para el equipo, panel financiero, tarifas versionadas, promociones y simulador de rentabilidad.
// Todas las cifras vienen del servidor (libro contable y tarifa de cada reserva). El simulador es
// lo único que calcula en el navegador, y se presenta como estimación, no como datos reales.
import { route, act, api, navigate, rerender, S, store, esc, icon, money, toast, panel, busy, statusText, fileUrl, confirmDlg, askText, loc, uidLocal } from '../core.js';
import { CONFIG } from '../shared/config.js';
import { fmtSlot, fmtStamp, durLabel, localParts } from '../shared/time.js';
import { LEVELS, LEVEL_LABEL, TEST_SCENARIO, simulate } from '../shared/pricing.js';

const needLogin = (motivo) => { if (S.me) return true; store.sset('ch.after', loc().pathname); navigate(`/acceso?motivo=${encodeURIComponent(motivo)}`); return false; };
const kpi = (v, l, hint = '') => `<div class="kpi"><div class="v num">${v}</div><div class="l">${l}</div>${hint ? `<div class="xs muted">${hint}</div>` : ''}</div>`;
const row = (l, v, cls = '') => `<tr class="${cls}"><td>${l}</td><td class="r num">${v}</td></tr>`;
const eur = (cents) => (Number(cents || 0) / 100).toFixed(2);
const toCents = (v) => Math.round(Number(String(v ?? '').replace(',', '.')) * 100);
const LEVEL_COLOR = { bronce: '#b87333', plata: '#8a9099', oro: '#c9a227', diamante: '#4aa3c7' };
const badge = (level) => `<span class="chip" style="background:${LEVEL_COLOR[level]};color:#fff;font-weight:700">${esc(LEVEL_LABEL[level] || level)}</span>`;
const simulatedNote = (provider) => (provider === 'simulado' ? `<div class="note info" style="margin-top:8px">${icon('info')}<div class="small">Proveedor de pagos <b>simulado</b>: no se mueve dinero real ni se conecta con ningún banco. Los estados y plazos imitan los del proveedor real.</div></div>` : '');

// ───────── Mi saldo ─────────
route('/profesional/saldo', async () => {
  if (!needLogin('Entra como profesional')) return { body: '' };
  const b = await api('/pro/balance');
  const B = b.balances;
  const P = b.payouts || {};
  const moves = b.movements.slice(0, 40);
  const wd = b.withdrawals;
  const body = `<div class="pad section">
    <div class="kpis">${kpi(money(B.withdrawable), 'Disponible', 'puedes retirarlo ya')}${kpi(money(B.pending), 'Pendiente', 'periodo de seguridad')}${kpi(money(b.upcomingCents), 'Próximo', 'visitas confirmadas')}${kpi(money(b.totals.transferido), 'Transferido')}${B.held ? kpi(money(B.held), 'En revisión', 'incidencia abierta') : ''}${B.inTransit ? kpi(money(B.inTransit), 'En camino', 'transferencias en curso') : ''}</div>
    ${B.receivable ? `<div class="note warn section" role="alert">${icon('alert')}<div class="small">Tienes un saldo negativo de <b>${money(B.receivable)}</b> por una devolución de un servicio ya transferido. Se descontará de tus próximos ingresos antes de que pasen a disponible.</div></div>` : ''}
    <ul class="small muted" style="padding-left:18px;margin-top:8px"><li>${esc(b.explain.pending)}</li><li>${esc(b.explain.available)}</li><li>${esc(b.explain.upcoming)}</li></ul>
    <div class="stack section">${b.account?.status === 'verificada'
      ? `<button class="btn primary block" data-act="withdrawOpen" ${B.withdrawable < (P.minWithdrawalCents || 0) ? 'disabled' : ''}>Enviar a mi cuenta</button><p class="xs muted">Cuenta: ${esc(b.account.ibanMasked)}${b.account.simulated ? ' · verificación simulada' : ''}. Retirada mínima ${money(P.minWithdrawalCents || 0)}. <a href="/profesional/cobros">Cambiar cuenta</a></p>`
      : `<a class="btn primary block" href="/profesional/cobros">Configurar cuenta de cobro</a><p class="xs muted">Necesitas una cuenta a tu nombre para recibir transferencias.</p>`}
      <a class="btn secondary block" href="${fileUrl('/pro/statement?format=csv')}" download="resumen-ingresos.csv" data-native="1">${icon('download')} Descargar resumen (CSV)</a>
      <a class="btn ghost block" href="/profesional/ingresos">Ver ingresos por servicio</a></div>
    ${simulatedNote(b.provider)}
    <div class="section"><h2 class="h3">Retiradas</h2>${wd.length ? wd.map((w) => `<div class="card flat" style="margin-top:8px"><div class="row between"><b class="small">${esc(w.ref)} · ${money(w.netCents)}</b><span class="chip ${w.status === 'confirmada' ? 'ok' : ['fallida', 'devuelta'].includes(w.status) ? 'bad' : 'warn'}">${esc(statusText.withdrawal[w.status] || w.status)}</span></div>
      <p class="xs muted">${w.method === 'instant' ? 'Instantánea' : 'Estándar'} · ${esc(w.ibanMasked)} · solicitada ${esc(fmtStamp(w.createdAt))}${w.feeCents ? ` · coste ${money(w.feeCents)}` : ''} · ${esc(w.estimate || '')}</p>
      <p class="xs muted">${w.history.map((h) => `${esc(statusText.withdrawal[h.status] || h.status)} ${esc(fmtStamp(h.at))}`).join(' → ')}</p></div>`).join('') : '<p class="small muted">Todavía no has hecho ninguna retirada.</p>'}</div>
    <div class="section"><h2 class="h3">Movimientos</h2>${moves.length ? `<table class="table small" style="margin-top:6px"><tbody>${moves.map((m) => { const net = m.lines.filter((l) => ['available', 'pending', 'held'].includes(l.account)).reduce((a, l) => a + l.cents, 0); return `<tr><td>${esc(m.label)}<br><span class="xs muted">${esc(fmtStamp(m.at))} · ${m.lines.map((l) => `${esc({ pending: 'pendiente', held: 'retenido', available: 'disponible', receivable: 'a devolver' }[l.account] || l.account)} ${l.cents > 0 ? '+' : ''}${money(l.cents)}`).join(' · ')}</span></td><td class="r num">${net ? `${net > 0 ? '+' : ''}${money(net)}` : ''}</td></tr>`; }).join('')}</tbody></table>` : '<p class="small muted">Sin movimientos todavía.</p>'}</div>
  </div>`;
  return { title: 'Envíos y movimientos', body, backTo: '/profesional/ingresos', tabs: 'pro', mount: () => { window.__bal = b; } };
});
act('withdrawOpen', () => {
  const b = window.__bal; const P = b.payouts; const max = b.balances.withdrawable;
  const key = uidLocal();
  const p = panel(`<h2>Enviar a mi cuenta</h2><form data-x>
    <label class="field"><span class="lbl">Importe (disponible ${money(max)})</span><input class="input num" name="amount" inputmode="decimal" value="${eur(max).replace('.', ',')}" required/></label>
    <fieldset class="field" style="border:0;padding:0"><legend class="lbl" style="font-weight:700">Tipo de transferencia</legend>
      <label class="check"><input type="radio" name="method" value="standard" checked/> <span>Estándar · ${esc(P.standardLabel)} · ${P.standardFeeCents ? money(P.standardFeeCents) : 'sin coste'}</span></label>
      ${P.instantEnabled ? `<label class="check"><input type="radio" name="method" value="instant"/> <span>Instantánea · ${esc(P.instantLabel)} · ${String(P.instantPct).replace('.', ',')} %${P.instantFixedCents ? ` + ${money(P.instantFixedCents)}` : ''}</span></label>` : ''}</fieldset>
    <div id="wdPrev" aria-live="polite"></div><p class="small" id="wdErr" role="alert" style="color:var(--rojo)"></p>
    <button class="btn primary block" disabled>Confirmar envío</button></form>`, { label: 'Enviar a mi cuenta' });
  const f = p.el.querySelector('form'); const btn = f.querySelector('button');
  const body = () => { const fd = new FormData(f); return { amountCents: toCents(fd.get('amount')), method: fd.get('method') }; };
  const prev = async () => {
    const x = body(); btn.disabled = true; f.querySelector('#wdErr').textContent = '';
    try {
      const r = await api('/pro/withdrawals', { method: 'POST', body: { ...x, preview: true } });
      const q = r.quote;
      f.querySelector('#wdPrev').innerHTML = `<table class="table"><tbody>${row('Sale de tu saldo', money(q.amountCents))}${row('Coste de la transferencia', q.feeCents ? `−${money(q.feeCents)}` : '0 €')}${row('Llegará a tu banco', money(q.netCents), 'bold')}</tbody></table><p class="xs muted">A ${esc(q.account.ibanMasked)} · ${esc(q.label)}. Plazo orientativo del proveedor.</p>`;
      btn.disabled = false; btn.textContent = `Enviar ${money(q.amountCents)}`;
    } catch (e) { f.querySelector('#wdPrev').innerHTML = ''; f.querySelector('#wdErr').textContent = e.message; }
  };
  f.addEventListener('input', prev); f.addEventListener('change', prev); prev();
  f.onsubmit = async (e) => {
    e.preventDefault();
    await busy(btn, async () => {
      try { const r = await api('/pro/withdrawals', { method: 'POST', body: { ...body(), confirm: true, idempotencyKey: key } }); p.close(); toast(`Envío ${r.withdrawal.ref} en camino a tu banco. Te avisaremos cuando llegue.`); rerender(); }
      catch (err) { f.querySelector('#wdErr').textContent = err.message; }
    });
  };
});

// ───────── Cuenta de cobro ─────────
route('/profesional/cobros', async () => {
  if (!needLogin('Entra como profesional')) return { body: '' };
  const r = await api('/pro/payout-account');
  const a = r.account;
  const body = `<div class="pad section">
    <h1>Tu cuenta de cobro</h1>
    <p class="small muted" style="margin-top:4px">Aquí recibirás las transferencias de tus servicios. La cuenta tiene que estar a tu nombre: no se puede cobrar en cuentas de otras personas ni en efectivo.</p>
    ${a ? `<div class="card section"><div class="row between"><b>${esc(a.holderName)}</b><span class="chip ${a.status === 'verificada' ? 'ok' : 'warn'}">${a.status === 'verificada' ? (a.simulated ? 'Verificada (simulado)' : 'Verificada') : esc(a.status)}</span></div><p class="small">${esc(a.ibanMasked)}</p>${a.requirements.length ? `<p class="small">Pendiente: ${esc(a.requirements.join(', '))}</p>` : ''}</div>` : ''}
    <div class="card section"><p class="bold">Qué te pedirá el proveedor de pagos</p><ul class="small" style="padding-left:18px;margin:6px 0 0">${r.needs.map((n) => `<li>${esc(n)}</li>`).join('')}</ul></div>
    ${r.provider === 'simulado' ? `<form class="card section" data-submit="savePayoutAccount"><p class="bold">${a ? 'Cambiar cuenta' : 'Añadir cuenta'} (simulado)</p>
      <p class="xs muted">En esta versión no hay proveedor real: comprobamos el formato del IBAN y guardamos solo los 4 últimos dígitos. No escribas datos reales.</p>
      <label class="field"><span class="lbl">Nombre y apellidos del titular</span><input class="input" name="holderName" autocomplete="name" value="${esc(a?.holderName || S.me?.name || '')}" required/></label>
      <label class="field"><span class="lbl">IBAN</span><input class="input" name="iban" autocomplete="off" placeholder="ES00 0000 0000 0000 0000 0000" required/></label>
      <label class="check"><input type="checkbox" name="ownAccount" required/> <span class="small">La cuenta está a mi nombre</span></label>
      <p class="small" id="paErr" role="alert" style="color:var(--rojo)"></p>
      <button class="btn primary block" style="margin-top:8px">Guardar cuenta</button>
      <p class="xs muted" style="margin-top:6px">IBAN de prueba válido: ES91 2100 0418 4502 0005 1332. Uno que termine en 0002 simula una transferencia fallida.</p></form>`
      : `<div class="note info section">${icon('lock')}<div class="small">El alta se completa en el formulario seguro del proveedor de pagos. Chachat no ve ni guarda tus documentos ni el IBAN completo.</div></div>`}
  </div>`;
  return { title: 'Cuenta de cobro', body, backTo: '/profesional/saldo' };
});
act('savePayoutAccount', async (f, d) => {
  try { const r = await api('/pro/payout-account', { method: 'POST', body: { holderName: d.holderName, iban: d.iban, ownAccount: !!d.ownAccount } }); toast(`Cuenta guardada: ${r.account.ibanMasked}`); navigate('/profesional/saldo'); }
  catch (e) { f.querySelector('#paErr').textContent = e.message; const el = e.data?.field && f.querySelector(`[name="${e.data.field}"]`); if (el) { el.setAttribute('aria-invalid', 'true'); el.focus(); } }
});

// ───────── Mi nivel en Chachat ─────────
route('/profesional/nivel', async () => {
  if (!needLogin('Entra como profesional')) return { body: '' };
  const L = await api('/pro/level');
  const prog = L.pending.map((x) => { const pct = x.key === 'confirmedIncidents' ? (x.ok ? 100 : 0) : Math.min(100, Math.round(((Number(x.have) || 0) / (Number(x.need) || 1)) * 100)); return `<li style="margin-top:10px"><div class="row between small"><span>${x.ok ? icon('check', 'sm') : ''} ${esc(x.label)}</span><span class="num">${esc(String(x.have).replace('.', ','))} / ${esc(String(x.need).replace('.', ','))}</span></div><div class="bar" role="progressbar" aria-valuenow="${pct}" aria-valuemin="0" aria-valuemax="100" aria-label="${esc(x.label)}"><i style="width:${pct}%"></i></div></li>`; }).join('');
  const body = `<div class="pad section">
    <div class="card" style="text-align:center"><p class="xs muted bold">Tu nivel</p><p style="font-size:28px;margin-top:6px">${badge(L.level)}</p>
      <p class="small" style="margin-top:8px">Comisión ordinaria <b>${L.commissionPct} %</b> · captación de cliente nuevo <b>${L.acquisitionPct} %</b></p>
      ${L.override ? `<p class="xs muted">Nivel revisado por el equipo (calculado: ${esc(LEVEL_LABEL[L.computed])}).</p>` : ''}
      ${L.tariff.scenario === 'prueba' ? `<p class="xs muted">Porcentajes del escenario de pruebas (v${L.tariff.version}), pendientes de aprobación.</p>` : ''}</div>
    ${L.next ? `<div class="card section"><p class="bold">Para llegar a ${esc(L.nextLabel)}</p><p class="small muted">Comisión ${L.nextCommissionPct} % · captación ${L.nextAcquisitionPct} %</p><ul style="list-style:none;padding:0;margin:0">${prog}</ul>
      ${L.savings.perVisitCents || L.savings.acquisitionSavingPerNewClientCents ? `<p class="small" style="margin-top:12px">Con un servicio medio de ${money(L.savings.avgVisitCents)}, ahorrarías <b>${money(L.savings.perVisitCents)}</b> por visita (unos ${money(L.savings.perMonthCents)} al mes con ${L.savings.monthVisits} visitas) y ${money(L.savings.acquisitionSavingPerNewClientCents)} por cada cliente nuevo.</p>` : ''}</div>`
      : '<div class="card section"><p class="bold">Has llegado al nivel más alto.</p></div>'}
    <div class="card section"><p class="bold">Todos los niveles</p><table class="table small" style="margin-top:6px"><thead><tr><th>Nivel</th><th class="r">Comisión</th><th class="r">Captación</th></tr></thead><tbody>${L.levels.map((x) => `<tr${x.id === L.level ? ' class="bold"' : ''}><td>${esc(x.label)}</td><td class="r num">${x.commissionPct} %</td><td class="r num">${x.acquisitionPct} %</td></tr>`).join('')}</tbody></table>
      <ul class="small" style="padding-left:18px;margin-top:8px">${L.benefits.map((x) => `<li>${esc(x)}</li>`).join('')}</ul></div>
    ${L.history.length ? `<div class="card section"><p class="bold">Historial</p><ul class="small" style="padding-left:18px;margin:6px 0 0">${L.history.slice(-10).reverse().map((h) => `<li>${esc(LEVEL_LABEL[h.from] || '—')} → ${esc(LEVEL_LABEL[h.to])} · ${esc(fmtStamp(h.at))}${h.reason ? ` · ${esc(h.reason)}` : ''}</li>`).join('')}</ul></div>` : ''}
    <form class="card section" data-submit="levelAppeal"><p class="bold">¿Crees que tu nivel no es correcto?</p><p class="small muted">Cuéntanos qué revisar (por ejemplo, una incidencia que no reconoces). Lo revisa una persona del equipo.</p>
      <label class="field"><span class="lbl">Tu mensaje</span><textarea class="input" name="text" rows="3" required minlength="10"></textarea></label><button class="btn secondary block" style="margin-top:8px">Pedir revisión</button>
      ${L.appeal.length ? `<p class="xs muted" style="margin-top:6px">${L.appeal.map((a) => `${esc(a.ref)} · ${esc(a.status)}`).join(' · ')}</p>` : ''}</form>
    <a class="btn ghost block section" href="/profesional/calculadora">Calcular cuánto recibo con mi tarifa</a>
  </div>`;
  return { title: 'Mi nivel en Chachat', body, backTo: '/profesional/perfil', tabs: 'pro' };
});
act('levelAppeal', async (f, d) => { try { const r = await api('/pro/level/appeal', { method: 'POST', body: { text: d.text } }); toast(`Revisión solicitada · ${r.ticket.ref}`); rerender(); } catch (e) { toast(e.message); } });

// ───────── Calculadora de ingresos ─────────
route('/profesional/calculadora', async ({ query }) => {
  if (!needLogin('Entra como profesional')) return { body: '' };
  const c = await api('/pro/calculator', { method: 'POST', body: { rateCents: query.tarifa ? toCents(query.tarifa) : undefined, durMin: Number(query.min) || undefined } });
  const col = (t, q) => `<div class="card flat grow"><p class="xs muted bold">${t}</p><table class="table small"><tbody>${row('Servicio', money(q.service))}${row(`Comisión (${q.commissionPct} %)`, `−${money(q.commission)}`)}${q.acquisition ? row(`Captación (${q.acquisitionPct} %)`, `−${money(q.acquisition)}`) : ''}${q.commissionTax ? row('Impuestos s/ comisiones', `−${money(q.commissionTax)}`) : ''}${row('Recibes', money(q.proReceives), 'bold')}${row('Paga el cliente', money(q.total))}</tbody></table></div>`;
  const body = `<div class="pad section">
    <form class="row wrap" style="gap:8px" data-submit="calcGo"><label class="field grow" style="margin-top:0"><span class="lbl">€/hora</span><input class="input num" name="tarifa" inputmode="decimal" value="${eur(c.rateCents).replace('.', ',')}"/></label>
      <label class="field grow" style="margin-top:0"><span class="lbl">Duración</span><select class="input" name="min">${[60, 90, 120, 180, 240].map((m) => `<option value="${m}" ${m === c.durMin ? 'selected' : ''}>${durLabel(m)}</option>`).join('')}</select></label><button class="btn primary" style="align-self:flex-end">Calcular</button></form>
    <p class="small muted section">Tu nivel: ${badge(c.level)}. Cálculo con la tarifa vigente (v${c.tariff.version}${c.tariff.scenario === 'prueba' ? ', escenario de pruebas' : ''}). Es el mismo cálculo que se usa al cobrar.</p>
    <div class="row wrap section" style="gap:8px;align-items:stretch">${col('Primer servicio con un cliente nuevo', c.firstVisit)}${col('Siguientes servicios con ese cliente', c.repeatVisit)}</div>
    <p class="xs muted section">La comisión de captación solo se aplica una vez por cliente. Los gastos de gestión los paga el cliente y no salen de lo que recibes.</p></div>`;
  return { title: 'Calculadora de ingresos', body, backTo: '/profesional/nivel' };
});
act('calcGo', (f, d) => navigate(`/profesional/calculadora?tarifa=${encodeURIComponent(d.tarifa)}&min=${d.min}`, { replace: true }));

// ───────── Equipo: acceso ─────────
const staff = () => {
  if (!S.me) { store.sset('ch.after', loc().pathname + loc().search); navigate(`/acceso?motivo=${encodeURIComponent('Acceso restringido al equipo')}`); return false; }
  return S.me.roles.includes('support') ? true : 'denied';
};
const denied = { title: 'Sin acceso', body: `<div class="pad section"><div class="note bad" role="alert">${icon('lock')}<div><b>No tienes acceso</b><p>Esta sección es solo para el equipo.</p></div></div></div>` };
const forbidden = (e) => ({ title: 'Sin permiso', body: `<div class="pad section"><div class="note bad" role="alert">${icon('lock')}<div>${esc(e.message)}</div></div></div>`, tabs: 'support' });
export const financeNav = (cur) => `<nav class="row wrap" style="gap:6px;margin-bottom:12px" aria-label="Finanzas">${[['/gestion/finanzas', 'Panel'], ['/gestion/metricas', 'Métricas'], ['/gestion/tarifas', 'Tarifas'], ['/gestion/promociones', 'Promociones'], ['/gestion/simulador', 'Simulador']].map(([h, l]) => `<a class="chip ${h === cur ? 'sel' : 'line'}" href="${h}" ${h === cur ? 'aria-current="page"' : ''}>${l}</a>`).join('')}</nav>`;

// ───────── Panel financiero ─────────
route('/gestion/finanzas', async ({ query }) => {
  const ok = staff(); if (!ok) return { body: '' }; if (ok === 'denied') return denied;
  const qs = new URLSearchParams(Object.fromEntries(Object.entries({ from: query.desde, to: query.hasta, kind: query.tipo, zoneId: query.zona }).filter(([, v]) => v)));
  let R; try { R = (await api(`/admin/finance?${qs}`)).report; } catch (e) { return forbidden(e); }
  const V = R.volume, Rv = R.revenue, rec = R.reconciliation;
  const body = `<div class="pad section">${financeNav('/gestion/finanzas')}
    <form class="row wrap" style="gap:8px" data-submit="finFilter"><label class="field grow" style="margin-top:0"><span class="lbl small">Desde</span><input class="input" type="date" name="desde" value="${esc(R.range.fromDate)}"/></label><label class="field grow" style="margin-top:0"><span class="lbl small">Hasta</span><input class="input" type="date" name="hasta" value="${esc(R.range.toDate)}"/></label>
      <label class="field grow" style="margin-top:0"><span class="lbl small">Tipo</span><select class="input" name="tipo"><option value="">Todas</option><option value="single" ${query.tipo === 'single' ? 'selected' : ''}>Puntuales</option><option value="series" ${query.tipo === 'series' ? 'selected' : ''}>Recurrentes</option></select></label><button class="btn secondary" style="align-self:flex-end">Filtrar</button></form>
    <div class="note info section">${icon('info')}<div class="small">${esc(R.notice)} Proveedor: <b>${esc(R.provider)}</b>. Tarifa vigente: v${R.tariff.version} (${esc(R.tariff.name)}).</div></div>
    <div class="note ${rec.ok ? 'ok' : 'bad'} section" role="status">${icon(rec.ok ? 'checkCircle' : 'alert')}<div class="small"><b>Conciliación ${rec.ok ? 'sin diferencias' : `con ${rec.issues.length} diferencias`}</b> · caja del libro ${money(rec.cash)} · proveedor ${money(rec.providerNet)}${rec.issues.length ? `<ul>${rec.issues.slice(0, 10).map((x) => `<li>${esc(typeof x === 'string' ? x : x.text || JSON.stringify(x))}</li>`).join('')}</ul>` : ''}</div></div>
    <h2 class="h3 section">Volumen (no son ingresos)</h2><div class="kpis">${kpi(money(V.gmvCents), 'Servicios (GMV)')}${kpi(money(V.processedCents), 'Dinero procesado')}${kpi(money(V.refundsCents), 'Devoluciones')}${kpi(V.visits, 'Visitas cobradas')}${kpi(money(V.avgBookingCents), 'Servicio medio')}</div>
    <h2 class="h3 section">Ingresos de Chachat</h2><table class="table"><tbody>${row('Gastos de gestión (clientes)', money(Rv.clientFeeCents))}${row('Comisiones ordinarias', money(Rv.commissionCents))}${row('Comisiones de captación', money(Rv.acquisitionCents))}${row('Cancelaciones (parte de Chachat)', money(Rv.cancellationCents))}${row('Comisiones de retirada instantánea', money(Rv.payoutFeeCents))}${row('Ingresos brutos', money(Rv.grossCents), 'bold')}${row('Promociones financiadas por Chachat', `−${money(Rv.promotionsCents)}`)}${row('Compensaciones', `−${money(Rv.compensationsCents)}`)}${row('Impuestos', money(Rv.taxCents))}${row('Ingresos netos', money(Rv.netCents), 'bold')}${row(`Coste de procesamiento${Rv.processingIsEstimate ? ' (estimado)' : ''}`, `−${money(Rv.processingCostCents)}`)}${row('Margen de contribución', money(Rv.contributionCents), 'bold')}</tbody></table>
    <h2 class="h3 section">Profesionales y transferencias</h2><div class="kpis">${kpi(money(R.pros.pendingCents), 'Saldo pendiente')}${kpi(money(R.pros.availableCents), 'Saldo disponible')}${kpi(money(R.pros.cancellationCompensationsCents), 'Compensaciones por cancelación')}${kpi(money(R.payouts.sentCents), 'Transferido')}${kpi(R.payouts.failed, 'Transferencias fallidas')}${kpi(R.pros.active, 'Profesionales activas')}</div>
    <h2 class="h3 section">Clientes y embudo</h2><div class="kpis">${kpi(R.customers.active, 'Clientes con cobro')}${kpi(R.customers.new, 'Nuevos')}${kpi(R.customers.repeatPct == null ? '—' : `${R.customers.repeatPct} %`, 'Repiten')}${kpi(money(R.customers.revenuePerClientCents), 'Ingreso por cliente')}${kpi(R.funnel.searches, 'Búsquedas')}${kpi(R.funnel.requests, 'Solicitudes')}${kpi(R.funnel.acceptancePct == null ? '—' : `${R.funnel.acceptancePct} %`, 'Aceptadas')}${kpi(R.funnel.cancelRatePct == null ? '—' : `${R.funnel.cancelRatePct} %`, 'Cancelación')}</div>
    <h2 class="h3 section">Riesgo</h2><div class="kpis">${kpi(R.risk.failedPayments, 'Pagos fallidos')}${kpi(R.risk.inReview, 'En revisión')}${kpi(R.risk.disputes, 'Disputas')}</div>
    <div class="row wrap section" style="gap:8px"><a class="btn secondary" href="${fileUrl(`/admin/finance?${qs}${qs.toString() ? '&' : ''}format=csv`)}" download data-native="1">${icon('download', 'sm')} CSV</a><a class="btn secondary" href="${fileUrl(`/admin/finance?${qs}${qs.toString() ? '&' : ''}format=xls`)}" download data-native="1">${icon('download', 'sm')} Excel</a></div>
    <p class="xs muted" style="margin-top:6px">Las exportaciones quedan en el registro de actuaciones.</p></div>`;
  return { title: 'Finanzas', body, backTo: '/gestion', tabs: 'support' };
});
act('finFilter', (f, d) => navigate(`/gestion/finanzas?desde=${d.desde || ''}&hasta=${d.hasta || ''}&tipo=${d.tipo || ''}`, { replace: true }));

// ───────── Tarifas versionadas ─────────
const STATUS_T = { borrador: 'Borrador', programada: 'Programada', activa: 'Activa', retirada: 'Retirada' };
route('/gestion/metricas', async ({ query }) => {
  const ok = staff(); if (!ok) return { body: '' }; if (ok === 'denied') return denied;
  let m; try { m = await api(`/admin/metrics${query.mes ? `?month=${query.mes}` : ''}`); } catch (e) { return forbidden(e); }
  const k = (v, l) => `<div class="kpi"><div class="v num">${v}</div><div class="l">${l}</div></div>`;
  const pct = (x) => (x == null ? '—' : `${String(x).replace('.', ',')} %`);
  const body = `<div class="pad section">${financeNav('/gestion/metricas')}
    <form class="row" style="gap:8px" data-submit="metricsMonth"><label class="field grow" style="margin-top:0"><span class="lbl small">Mes</span><input class="input" type="month" name="mes" value="${m.month}"/></label><button class="btn soft sm" style="align-self:end">Ver</button></form>
    <h2 class="h3 section">Visitas</h2><div class="kpis">${k(m.visits.completed, 'completadas')}${k(m.visits.firstVisits, 'primeras visitas')}${k(m.visits.repeatVisits, 'visitas repetidas')}${k(pct(m.visits.cancelRate), 'canceladas')}</div>
    <h2 class="h3 section">Relaciones</h2><div class="kpis">${k(m.relationships.pairsWithVisits, 'parejas hogar-profesional')}${k(pct(m.relationships.repeatRate), 'repiten')}${k(m.relationships.activeSeries, 'series activas')}${k(m.pros.usingExternalHomes, 'profesionales con casas propias en su agenda')}</div>
    <h2 class="h3 section">Solicitudes</h2><div class="kpis">${k(m.requests.created, 'creadas')}${k(m.requests.accepted, 'aceptadas')}${k(m.requests.expired, 'caducadas')}${k(m.requests.medianAnswerMin == null ? '—' : `${m.requests.medianAnswerMin} min`, 'mediana hasta la primera respuesta')}</div>
    <h2 class="h3 section">Dinero</h2><div class="kpis">${k(money(m.money.gmvCents), 'pagado por los hogares')}${k(money(m.money.clientFeesCents), 'gastos de gestión')}${k(money(m.money.proCommissionsCents), 'comisiones a profesionales')}${k(m.money.avgFeePerVisitCents == null ? '—' : money(m.money.avgFeePerVisitCents), 'gastos de gestión por visita')}</div>
    <p class="xs muted section">Proveedor de pagos simulado: estas cifras no son dinero real. No incluyen los costes del proveedor; ver ECONOMIA-HIPOTESIS-2026.md. ${m.searches} búsquedas este mes. Solo datos agregados: ni nombres ni conversaciones.</p>
  </div>`;
  return { title: 'Métricas', body, tabs: 'support', backTo: '/gestion' };
});
act('metricsMonth', (f, d) => navigate(`/gestion/metricas?mes=${d.mes}`, { replace: true }));
route('/gestion/tarifas', async ({ query }) => {
  const ok = staff(); if (!ok) return { body: '' }; if (ok === 'denied') return denied;
  let T; try { T = await api('/admin/tariffs'); } catch (e) { return forbidden(e); }
  const active = T.tariffs.find((t) => t.id === T.activeId);
  const base = (T.tariffs.find((t) => t.id === query.desde) || active || { params: T.defaults }).params;
  const num = (name, v, l, step = '0.1') => `<label class="field" style="margin-top:4px;width:150px"><span class="lbl small">${l}</span><input class="input num" type="number" step="${step}" min="0" name="${name}" value="${esc(v)}"/></label>`;
  let hits = '';
  if (query.pro) { try { const r = await api(`/admin/search?q=${encodeURIComponent(query.pro)}`); hits = r.hits.filter((h) => h.kind === 'profesional').map((h) => `<form class="row wrap" style="gap:6px;padding:6px 0;border-bottom:1px solid var(--linea)" data-submit="setLevel" data-id="${h.id}"><span class="small grow"><b>${esc(h.ref)}</b> ${badge(h.level)}${h.levelOverride ? ' <span class="xs muted">revisado</span>' : ''}</span><select class="input" name="level" style="width:130px"><option value="auto">Automático</option>${LEVELS.map((l) => `<option value="${l}" ${h.levelOverride === l ? 'selected' : ''}>${LEVEL_LABEL[l]}</option>`).join('')}</select><button class="btn soft sm">Guardar</button></form>`).join('') || '<p class="small muted">Sin resultados.</p>'; } catch (e) { hits = `<p class="small">${esc(e.message)}</p>`; } }
  const body = `<div class="pad section">${financeNav('/gestion/tarifas')}
    <div class="note ${T.production ? 'warn' : 'info'}">${icon('info')}<div class="small">${T.production ? 'Entorno de producción: una tarifa solo se aplica si tiene aprobación comercial y jurídica. Sin ella rige la tarifa sin comisiones.' : 'Entorno de pruebas: la tarifa activa se usa en la demo aunque no esté aprobada. No implica cobros reales.'} Las reservas ya hechas conservan siempre la tarifa con la que se solicitaron.</div></div>
    <div class="section">${T.tariffs.map((t) => `<div class="card ${t.id === T.activeId ? '' : 'flat'}" style="margin-top:8px"><div class="row between"><b>v${t.version} · ${esc(t.name)}</b><span class="chip ${t.status === 'activa' ? 'ok' : ''}">${esc(STATUS_T[t.status] || t.status)}</span></div>
      <p class="small">Gestión ${t.params.clientFee.pct} % · ${LEVELS.map((l) => `${LEVEL_LABEL[l]} ${t.params.levels[l].commissionPct}/${t.params.levels[l].acquisitionPct}`).join(' · ')} · cancelación ${t.params.cancellation.tiers.map((x) => `${x.fromHours} h: ${x.pct} %`).join(', ')} · cobro ${t.params.schedule.captureMode === 'on_accept' ? 'al aceptar' : `${t.params.schedule.captureAfterEndHours} h después`} · promociones ${t.params.promotionsEnabled ? 'sí' : 'no'}</p>
      <p class="xs muted">Aprobación comercial: ${t.approvals?.commercial ? `${esc(t.approvals.commercial.name)} · ${esc(fmtStamp(t.approvals.commercial.at))}` : 'pendiente'} · jurídica: ${t.approvals?.legal ? `${esc(t.approvals.legal.name)} · ${esc(fmtStamp(t.approvals.legal.at))}` : 'pendiente'}${t.effectiveFrom ? ` · desde ${esc(fmtStamp(t.effectiveFrom))}` : ''}</p>
      <div class="row wrap" style="gap:6px;margin-top:6px"><a class="btn soft sm" href="/gestion/tarifas?desde=${t.id}#nueva">Copiar en una nueva</a>${!t.approvals?.commercial ? `<button class="btn soft sm" data-act="tariffApprove" data-id="${t.id}" data-kind="commercial">Aprobación comercial</button>` : ''}${!t.approvals?.legal ? `<button class="btn soft sm" data-act="tariffApprove" data-id="${t.id}" data-kind="legal">Aprobación jurídica</button>` : ''}${t.status !== 'activa' ? `<button class="btn primary sm" data-act="tariffActivate" data-id="${t.id}" data-v="${t.version}">Activar</button>` : ''}</div></div>`).join('')}</div>
    <form class="card section" id="nueva" data-submit="tariffCreate"><h2 class="h3">Nueva versión</h2><p class="xs muted">Se guarda como borrador. No afecta a nada hasta que se active.</p>
      <label class="field"><span class="lbl">Nombre</span><input class="input" name="name" value="${esc(base.name || '')}" required/></label>
      <p class="bold small section">Cliente</p><div class="row wrap" style="gap:8px">${num('fee', base.clientFee.pct, 'Gastos de gestión %')}${num('feeMin', eur(base.clientFee.minCents), 'Mínimo €', '0.01')}${num('feeMax', eur(base.clientFee.maxCents), 'Máximo € (0 = sin)', '0.01')}${num('minBooking', eur(base.minBookingCents), 'Reserva mínima €', '0.01')}</div>
      <p class="bold small section">Comisiones por nivel (ordinaria / captación %)</p><div class="row wrap" style="gap:8px">${LEVELS.map((l) => num(`c_${l}`, base.levels[l].commissionPct, `${LEVEL_LABEL[l]} ordinaria`) + num(`a_${l}`, base.levels[l].acquisitionPct, `${LEVEL_LABEL[l]} captación`)).join('')}</div>
      <div class="row wrap" style="gap:8px">${num('cMin', eur(base.commission.minCents), 'Comisión mínima €', '0.01')}${num('cMax', eur(base.commission.maxCents), 'Comisión máxima € (0 = sin)', '0.01')}${num('adjSingle', base.kindAdjustPct.single, 'Ajuste puntual (± pp)')}${num('adjSeries', base.kindAdjustPct.series, 'Ajuste recurrente (± pp)')}</div>
      <p class="bold small section">Impuestos y procesamiento</p><div class="row wrap" style="gap:8px"><label class="field" style="margin-top:4px;width:180px"><span class="lbl small">Impuestos</span><select class="input" name="taxMode">${[['none', 'Sin desglosar (pendiente)'], ['included', 'Incluidos'], ['added', 'Añadidos']].map(([v, l]) => `<option value="${v}" ${base.tax.mode === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label>${num('vat', base.tax.vatPct, 'IVA %')}${num('procPct', base.processing.pct, 'Procesamiento %')}${num('procFix', eur(base.processing.fixedCents), 'Procesamiento fijo €', '0.01')}</div>
      <p class="bold small section">Cancelación (% del servicio por tramo)</p><div class="row wrap" style="gap:8px">${base.cancellation.tiers.map((x, i) => num(`t_${i}`, x.pct, `Desde ${x.fromHours} h`, '1')).join('')}${num('noShow', base.cancellation.noShowPct, 'Ausencia del cliente %', '1')}</div>
      <p class="bold small section">Plazos</p><div class="row wrap" style="gap:8px"><label class="field" style="margin-top:4px;width:180px"><span class="lbl small">Cobro</span><select class="input" name="captureMode"><option value="after_service" ${base.schedule.captureMode === 'after_service' ? 'selected' : ''}>Después del servicio</option><option value="on_accept" ${base.schedule.captureMode === 'on_accept' ? 'selected' : ''}>Al aceptar</option></select></label>${num('capH', base.schedule.captureAfterEndHours, 'Horas tras terminar', '1')}${num('authH', base.schedule.recurringAuthorizeBeforeHours, 'Retener recurrente (h antes)', '1')}${num('holdH', base.schedule.holdHours, 'Periodo de seguridad (h)', '1')}${num('expH', base.schedule.requestExpiryHours, 'Caducidad solicitud (h)', '1')}</div>
      <p class="bold small section">Retiradas</p><div class="row wrap" style="gap:8px">${num('minWd', eur(base.payouts.minWithdrawalCents), 'Retirada mínima €', '0.01')}${num('instPct', base.payouts.instantPct, 'Instantánea %')}${num('instFix', eur(base.payouts.instantFixedCents), 'Instantánea fija €', '0.01')}</div>
      <label class="check section"><input type="checkbox" name="promos" ${base.promotionsEnabled ? 'checked' : ''}/> Permitir promociones aprobadas</label>
      <label class="field"><span class="lbl">Entra en vigor (opcional)</span><input class="input" type="datetime-local" name="from"/></label>
      <label class="field"><span class="lbl">Motivo del cambio</span><input class="input" name="reason" required minlength="4"/></label>
      <button class="btn primary block" style="margin-top:8px">Guardar borrador</button></form>
    <div class="card section"><h2 class="h3">Nivel de un perfil profesional</h2><p class="small muted">Revisión manual con motivo. Queda registrada y quien presta el servicio puede recurrirla.</p>
      <form class="row" style="gap:8px;margin-top:6px" data-submit="findPro"><input class="input grow" name="pro" value="${esc(query.pro || '')}" placeholder="Nombre (mínimo 3 letras)"/><button class="btn secondary sm">Buscar</button></form>${hits}</div>
  </div>`;
  return { title: 'Tarifas', body, backTo: '/gestion', tabs: 'support', mount: () => { window.__tarBase = base; } };
});
act('findPro', (f, d) => navigate(`/gestion/tarifas?pro=${encodeURIComponent(d.pro || '')}`, { replace: true }));
act('setLevel', async (f, d) => { const reason = await askText('Motivo de la revisión de nivel (queda registrado):'); if (!reason) return; try { const r = await api(`/admin/profiles/${f.dataset.id}/level`, { method: 'POST', body: { level: d.level, reason } }); toast(`Nivel: ${LEVEL_LABEL[r.level]}`); rerender(); } catch (e) { toast(e.message); } });
act('tariffCreate', async (f, d) => {
  const base = JSON.parse(JSON.stringify(window.__tarBase || TEST_SCENARIO));
  const n = (k) => Number(String(d[k] ?? '').replace(',', '.')) || 0;
  base.name = d.name;
  base.clientFee = { pct: n('fee'), minCents: toCents(d.feeMin || 0), maxCents: toCents(d.feeMax || 0) };
  base.minBookingCents = toCents(d.minBooking || 0);
  for (const l of LEVELS) base.levels[l] = { commissionPct: n(`c_${l}`), acquisitionPct: n(`a_${l}`) };
  base.commission = { minCents: toCents(d.cMin || 0), maxCents: toCents(d.cMax || 0) };
  base.kindAdjustPct = { single: n('adjSingle'), series: n('adjSeries') };
  base.tax = { mode: d.taxMode, vatPct: n('vat') };
  base.processing = { pct: n('procPct'), fixedCents: toCents(d.procFix || 0) };
  base.cancellation.tiers = base.cancellation.tiers.map((x, i) => ({ ...x, pct: n(`t_${i}`) }));
  base.cancellation.noShowPct = n('noShow');
  Object.assign(base.schedule, { captureMode: d.captureMode, captureAfterEndHours: n('capH'), recurringAuthorizeBeforeHours: n('authH'), holdHours: n('holdH'), requestExpiryHours: n('expH') });
  Object.assign(base.payouts, { minWithdrawalCents: toCents(d.minWd || 0), instantPct: n('instPct'), instantFixedCents: toCents(d.instFix || 0) });
  base.promotionsEnabled = !!d.promos;
  try { const r = await api('/admin/tariffs', { method: 'POST', body: { params: base, name: d.name, reason: d.reason, effectiveFrom: d.from ? new Date(d.from).getTime() : undefined } }); toast(`Borrador v${r.tariff.version} guardado`); navigate('/gestion/tarifas', { replace: true }); }
  catch (e) { toast(e.message); }
});
act('tariffApprove', async (el) => { const reason = await askText(el.dataset.kind === 'legal' ? 'Quién da la aprobación jurídica y con qué documento:' : 'Quién da la aprobación comercial y con qué documento:'); if (!reason) return; try { await api(`/admin/tariffs/${el.dataset.id}/approve`, { method: 'POST', body: { kind: el.dataset.kind, reason } }); toast('Aprobación registrada'); rerender(); } catch (e) { toast(e.message); } });
act('tariffActivate', async (el) => { if (!await confirmDlg(`¿Activar la tarifa v${el.dataset.v}? Las nuevas solicitudes la usarán. Las reservas ya hechas conservan la suya.`, { ok: 'Activar' })) return; const reason = await askText('Motivo (queda registrado):'); if (!reason) return; try { await api(`/admin/tariffs/${el.dataset.id}/activate`, { method: 'POST', body: { reason, confirm: true } }); toast('Tarifa activada'); rerender(); } catch (e) { toast(e.message); } });

// ───────── Promociones ─────────
route('/gestion/promociones', async () => {
  const ok = staff(); if (!ok) return { body: '' }; if (ok === 'denied') return denied;
  let P; try { P = await api('/admin/promotions'); } catch (e) { return forbidden(e); }
  const FUND = { platform: 'Chachat', pro: 'Quien presta el servicio (con su consentimiento)', shared: 'Compartido' };
  const body = `<div class="pad section">${financeNav('/gestion/promociones')}
    <div class="note ${P.enabled ? 'info' : 'warn'}">${icon('info')}<div class="small">${P.enabled ? 'La tarifa vigente permite promociones aprobadas y activas.' : 'Promociones desactivadas en la tarifa vigente: ningún código se aplica aunque esté activo.'} Una promoción nunca reduce lo que recibe quien presta el servicio sin su consentimiento: por defecto la financia Chachat.</div></div>
    <div class="section">${P.promotions.length ? P.promotions.map((p) => `<div class="card flat" style="margin-top:8px"><div class="row between"><b>${esc(p.code)}</b><span class="chip ${p.status === 'activa' ? 'ok' : ''}">${esc(p.status)}</span></div><p class="small">${p.type === 'pct' ? `${p.value} % del servicio` : money(p.value)} · financia ${esc(FUND[p.fundedBy])} · usos ${p.uses || 0}${p.maxUses ? ` / ${p.maxUses}` : ''} · coste ${money(p.spentCents || 0)}${p.budgetCents ? ` / ${money(p.budgetCents)}` : ''}${p.approvedAt ? ' · aprobada' : ' · sin aprobar'}</p>
      <div class="row wrap" style="gap:6px;margin-top:6px">${!p.approvedAt ? `<button class="btn soft sm" data-act="promoStatus" data-id="${p.id}" data-approve="1">Aprobar</button>` : ''}${p.status !== 'activa' ? `<button class="btn soft sm" data-act="promoStatus" data-id="${p.id}" data-status="activa">Activar</button>` : `<button class="btn soft sm" data-act="promoStatus" data-id="${p.id}" data-status="pausada">Pausar</button>`}<button class="btn ghost sm" data-act="promoStatus" data-id="${p.id}" data-status="finalizada">Finalizar</button></div></div>`).join('') : '<p class="small muted">No hay promociones.</p>'}</div>
    <form class="card section" data-submit="promoCreate"><h2 class="h3">Nueva promoción (borrador)</h2>
      <div class="row wrap" style="gap:8px"><label class="field grow"><span class="lbl small">Código</span><input class="input" name="code" required pattern="[A-Za-z0-9-]{3,20}"/></label><label class="field" style="width:140px"><span class="lbl small">Tipo</span><select class="input" name="type"><option value="fixed">Importe fijo</option><option value="pct">Porcentaje</option></select></label><label class="field" style="width:120px"><span class="lbl small">Valor (€ o %)</span><input class="input num" name="value" required inputmode="decimal"/></label></div>
      <div class="row wrap" style="gap:8px"><label class="field grow"><span class="lbl small">Quién la financia</span><select class="input" name="fundedBy"><option value="platform">Chachat</option><option value="pro">Quien presta el servicio (requiere su consentimiento)</option><option value="shared">Compartido</option></select></label><label class="field" style="width:130px"><span class="lbl small">Presupuesto €</span><input class="input num" name="budget" inputmode="decimal"/></label><label class="field" style="width:110px"><span class="lbl small">Usos máx.</span><input class="input num" type="number" name="maxUses" min="0"/></label><label class="field" style="width:110px"><span class="lbl small">Por cliente</span><input class="input num" type="number" name="perClient" min="1" value="1"/></label></div>
      <label class="check"><input type="checkbox" name="firstOnly"/> Solo primera reserva del cliente</label>
      <label class="field"><span class="lbl">Motivo</span><input class="input" name="reason" required/></label><button class="btn primary block" style="margin-top:8px">Guardar borrador</button></form></div>`;
  return { title: 'Promociones', body, backTo: '/gestion', tabs: 'support' };
});
act('promoCreate', async (f, d) => { try { await api('/admin/promotions', { method: 'POST', body: { code: d.code, type: d.type, value: d.type === 'pct' ? Number(d.value) : toCents(d.value), fundedBy: d.fundedBy, budgetCents: d.budget ? toCents(d.budget) : 0, maxUses: Number(d.maxUses) || 0, perClient: Number(d.perClient) || 1, firstOnly: !!d.firstOnly, reason: d.reason } }); toast('Promoción guardada como borrador'); rerender(); } catch (e) { toast(e.message); } });
act('promoStatus', async (el) => { const reason = await askText('Motivo (queda registrado):'); if (!reason) return; try { await api(`/admin/promotions/${el.dataset.id}/status`, { method: 'POST', body: { status: el.dataset.status || undefined, approve: !!el.dataset.approve, reason } }); toast('Guardado'); rerender(); } catch (e) { toast(e.message); } });

// ───────── Simulador de rentabilidad ─────────
const SIM_DEFAULT = { rate: 15, hours: 3, perWeek: 1, recurring: 60, cancel: 5, refund: 1, fee: 5, commission: 8, acquisition: 7, procPct: 1.5, procFix: 0.25, opex: 8000, promo: 0, target: 0, churn: 10, prosRatio: 8 };
route('/gestion/simulador', ({ query }) => {
  const ok = staff(); if (!ok) return { body: '' }; if (ok === 'denied') return denied;
  const v = { ...SIM_DEFAULT, ...(store.sget('ch.sim') || {}), ...(query.reset ? SIM_DEFAULT : {}) };
  const t = CONFIG.tariff;
  if (!store.sget('ch.sim') && t) Object.assign(v, { fee: t.clientFeePct, commission: t.levels.bronce.commissionPct, acquisition: t.levels.bronce.acquisitionPct });
  const scen = [100, 500, 1000, 5000, 10000, 50000].map((clients) => ({ clients, r: simulate({ clients, pros: Math.ceil(clients / v.prosRatio), visitsPerWeek: v.perWeek, rateCents: v.rate * 100, hoursPerVisit: v.hours, recurringPct: v.recurring, cancelPct: v.cancel, refundPct: v.refund, clientFeePct: v.fee, commissionPct: v.commission, acquisitionPct: v.acquisition, processingPct: v.procPct, processingFixedCents: v.procFix * 100, opexCents: v.opex * 100, promoCents: v.promo * 100, targetCents: v.target * 100, monthlyChurnPct: v.churn }) }));
  const f = (k, l, step = '0.1') => `<label class="field" style="margin-top:4px;width:140px"><span class="lbl small">${l}</span><input class="input num" type="number" step="${step}" min="0" name="${k}" value="${v[k]}"/></label>`;
  const body = `<div class="pad section">${financeNav('/gestion/simulador')}
    <div class="note warn">${icon('info')}<div class="small"><b>Estimación, no datos reales.</b> Escenarios hipotéticos para decidir tarifas. Las cifras reales están en el panel financiero.</div></div>
    <form class="card section" data-change="simLive"><div class="row wrap" style="gap:8px">${f('rate', '€/hora medio', '0.5')}${f('hours', 'Horas por visita', '0.5')}${f('perWeek', 'Visitas/semana por cliente', '0.1')}${f('recurring', '% clientes recurrentes', '1')}${f('churn', '% bajas al mes', '1')}${f('cancel', '% cancelaciones', '1')}${f('refund', '% devoluciones', '0.5')}${f('fee', 'Gestión cliente %')}${f('commission', 'Comisión %')}${f('acquisition', 'Captación %')}${f('procPct', 'Procesamiento %')}${f('procFix', 'Procesamiento fijo €', '0.01')}${f('promo', 'Promociones €/mes', '1')}${f('opex', 'Gastos fijos €/mes', '100')}${f('target', 'Objetivo beneficio €/mes', '100')}${f('prosRatio', 'Clientes por profesional', '1')}</div>
      <a class="small" href="/gestion/simulador?reset=1">Volver a los valores iniciales</a></form>
    <div class="section" style="overflow-x:auto"><table class="table small"><thead><tr><th>Clientes</th>${scen.map((s) => `<th class="r">${s.clients.toLocaleString('es-ES')}</th>`).join('')}</tr></thead><tbody>
      ${[['Visitas al mes', (r) => r.visitsMonth.toLocaleString('es-ES')], ['Servicios (GMV)', (r) => money(r.gmv)], ['Dinero procesado', (r) => money(r.processed)], ['Gestión clientes', (r) => money(r.feeRev)], ['Comisiones', (r) => money(r.commRev)], ['Captación', (r) => money(r.acqRev)], ['Ingresos brutos/mes', (r) => money(r.gross)], ['Procesamiento', (r) => `−${money(r.processing)}`], ['Margen de contribución', (r) => money(r.contribution)], ['Resultado operativo/mes', (r) => money(r.operating)], ['Resultado anual', (r) => money(r.operatingYear)], ['Ingreso por profesional', (r) => money(r.perPro)]].map(([l, fn]) => `<tr><td>${l}</td>${scen.map((s) => `<td class="r num">${fn(s.r)}</td>`).join('')}</tr>`).join('')}
    </tbody></table></div>
    <p class="small section">Punto de equilibrio: <b>${scen[0].r.breakEvenClients ? `${scen[0].r.breakEvenClients.toLocaleString('es-ES')} clientes` : 'no se alcanza con estos márgenes'}</b>${v.target ? ` · para ganar ${money(v.target * 100)} al mes: ${scen[0].r.clientsForTarget ? `${scen[0].r.clientsForTarget.toLocaleString('es-ES')} clientes` : 'no se alcanza'}` : ''}.</p>
    <p class="xs muted">Supuestos: las semanas se convierten a meses con 52/12; la captación se estima con las altas mensuales de clientes nuevos; los impuestos no se incluyen.</p></div>`;
  return { title: 'Simulador', body, backTo: '/gestion', tabs: 'support' };
});
act('simLive', (f) => { const d = Object.fromEntries(new FormData(f.closest ? f.closest('form') : f)); store.sset('ch.sim', Object.fromEntries(Object.entries(d).map(([k, x]) => [k, Number(x) || 0]))); rerender(); });
