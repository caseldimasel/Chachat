// Soporte y operaciones, selector de cuentas de prueba y reloj de demo.
import { route, act, api, navigate, rerender, render, S, store, esc, icon, logo, money, toast, panel, setToken, loadMe, statusText, defaultHome, confirmDlg, askText, loc, SS } from '../core.js';
import { CONFIG } from '../shared/config.js';
import { domingo } from '../shared/ejemplo.js';
import { fmtStamp, fmtSlot, fmtTime, localParts, addDays, fmtDateLong, cap } from '../shared/time.js';

// ───────── Selector de cuentas de prueba (fuera de la navegación normal) ─────────
act('openDemo', async () => {
  const r = await api('/demo/accounts');
  const now = localParts(r.now);
  const groups = [['Clientes', r.accounts.filter((a) => !a.roles.includes('pro') && !a.roles.includes('support'))], ['Profesionales', r.accounts.filter((a) => a.roles.includes('pro'))], ['Soporte', r.accounts.filter((a) => a.roles.includes('support'))]];
  const p = panel(`<h2>${esc(CONFIG.demo.label)}</h2><p class="small muted">Personas inventadas para ver cada parte de Chachat: quien busca ayuda, quien ofrece sus servicios y el equipo de soporte.</p>
    <p class="small" style="margin-top:8px">Reloj de pruebas (adelántalo para terminar visitas): <b>${esc(cap(fmtDateLong(now.date)))} · ${fmtTime(now.min)}</b>${r.offsetMs > 60000 ? ' <span class="chip warn xs">adelantado</span>' : ''}</p>
    <div class="row wrap" style="margin-top:8px"><button class="btn soft sm" data-clock="60">+1 hora</button><button class="btn soft sm" data-clock="1440">+1 día</button><button class="btn soft sm" data-clock="reset">Hora real</button></div>
    <button class="btn primary block section" data-sunday="1">Domingo por la tarde: Carmen y sus 8 casas</button><p class="xs muted" style="margin-top:4px">Borra lo que hayas probado y prepara este ejemplo.</p>
    ${groups.map(([t, list]) => `<p class="xs muted bold section">${t}</p>${list.map((a) => `<div class="row between" style="padding:6px 0;border-bottom:1px solid var(--linea)"><span class="small"><b>${esc(a.name)}</b><br><span class="muted xs">${esc(a.label)}</span></span><span class="row" style="gap:4px">${a.roles.includes('pro') ? `<button class="btn soft sm" data-login="${a.id}" data-mode="client">Cliente</button><button class="btn primary sm" data-login="${a.id}" data-mode="pro">Profesional</button>` : `<button class="btn primary sm" data-login="${a.id}">Entrar</button>`}</span></div>`).join('')}`).join('')}
    <div class="row section"><button class="btn secondary grow" data-logout="1">Salir</button><button class="btn ghost grow" data-reset="1" style="color:var(--rojo)">Volver a los datos iniciales</button></div>
    <p class="xs muted" style="margin-top:8px">Código de acceso para cualquier contacto: <b>${esc(CONFIG.demo.code)}</b></p>`, { label: 'Cuentas de ejemplo' });
  p.el.addEventListener('click', async (e) => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.sunday) {
      b.disabled = true; b.textContent = 'Preparando…';
      try {
        SS.clear();
        const D = await domingo((method, path, body, token) => api(path, { method, body, token }));
        const out = await api('/demo/login', { method: 'POST', body: { userId: 'u_carmen', mode: 'pro' } });
        S.offsetMs = D.offsetMs; await setToken(out.token, out.user); p.close();
        toast('Has entrado como Carmen. En «Cuentas de ejemplo» puedes entrar como Jaime.'); navigate(`/profesional/agenda?vista=semana&dia=${D.next}`);
      } catch (err) { toast(err.message); b.disabled = false; b.textContent = 'Domingo por la tarde: Carmen y sus 8 casas'; }
      return;
    }
    if (b.dataset.login) {
      const out = await api('/demo/login', { method: 'POST', body: { userId: b.dataset.login, mode: b.dataset.mode } });
      await setToken(out.token, out.user);
      p.close();
      toast(`Has entrado como ${out.user.name.split(' ')[0]} (${out.user.activeMode === 'pro' ? 'profesional' : out.user.activeMode === 'support' ? 'soporte' : 'cliente'})`);
      const after = loc().pathname === '/acceso' ? store.sget('ch.after') : null;
      store.sdel('ch.after');
      navigate(after || defaultHome());
    } else if (b.dataset.clock) {
      try {
        const out = await api('/demo/clock', { method: 'POST', body: b.dataset.clock === 'reset' ? { reset: true } : { advanceMin: Number(b.dataset.clock) } });
        S.offsetMs = out.offsetMs; p.close(); toast(`Reloj de pruebas: ${fmtStamp(out.now)}`); rerender();
      } catch (err) { toast(err.message); }
    } else if (b.dataset.logout) {
      try { await api('/auth/logout', { method: 'POST' }); } catch {}
      store.del('ch.token'); S.me = null; p.close(); navigate('/buscar');
    } else if (b.dataset.reset) {
      if (!await confirmDlg('¿Restablecer todos los datos de prueba? Se perderán las reservas creadas.')) return;
      await api('/demo/reset', { method: 'POST' });
      store.del('ch.token'); S.me = null; S.offsetMs = 0;
      SS.clear();
      const cfg = await api('/config'); S.demo = cfg.demo; S.offsetMs = cfg.demo?.offsetMs || 0;
      p.close(); toast('Datos iniciales restablecidos'); navigate('/', { replace: true });
    }
  });
});

// Herramientas de reloj para una visita concreta (accesibles desde la visita en demo).
act('demoClock', async (el) => {
  try {
    const out = await api('/demo/clock', { method: 'POST', body: { visitId: el.dataset.id, phase: el.dataset.phase } });
    S.offsetMs = out.offsetMs; toast(`Reloj de pruebas: ${fmtStamp(out.now)}`); rerender();
  } catch (e) { toast(e.message); }
});

// ───────── 39 · Gestión (soporte) ─────────
const needSupport = () => {
  if (!S.me) { store.sset('ch.after', loc().pathname + loc().search); navigate(`/acceso?motivo=${encodeURIComponent('Acceso restringido a soporte')}`); return false; }
  if (!S.me.roles.includes('support')) return 'denied';
  return true;
};
const denied = { title: 'Sin acceso', body: `<div class="pad section"><div class="note bad" role="alert">${icon('lock')}<div><b>No tienes acceso</b><p>Esta sección es solo para el equipo de soporte.</p></div></div></div>` };

route('/gestion', async ({ query }) => {
  const ok = needSupport(); if (!ok) return { body: '' }; if (ok === 'denied') return denied;
  const [q, dash] = await Promise.all([api('/admin/queues'), api('/admin/dashboard')]);
  const roleName = { admin: 'Administración', support: 'Soporte', finance: 'Finanzas' }[q.role];
  const kpi = (n, l) => `<div class="kpi"><b class="num">${n}</b><span class="xs muted">${l}</span></div>`;
  const dashHtml = `<div class="card"><div class="row between"><p class="bold">Resumen</p><span class="chip xs">${esc(roleName)}</span></div>
    <div class="kpis">${kpi(dash.users.total, 'cuentas')}${kpi(dash.profiles.published, 'perfiles publicados')}${kpi(dash.activity.requests30, 'solicitudes (30 días)')}${kpi(dash.activity.conversion == null ? '—' : dash.activity.conversion + ' %', 'aceptadas')}${kpi(dash.activity.visitsDone, 'visitas hechas')}${kpi(dash.activity.openIncidents, 'incidencias abiertas')}${dash.money ? kpi(money(dash.money.capturedCents), 'cobrado') + kpi(money(dash.money.commissionCents), 'comisiones') : ''}</div>
    ${dash.users.examples ? `<p class="xs muted" style="margin-top:6px">Incluye ${dash.users.examples} cuentas de ejemplo.</p>` : ''}${dash.money && !dash.money.realCharges ? `<p class="xs muted">Pagos: ${esc(dash.money.provider)} (sin cargos reales).</p>` : ''}
    <div class="row wrap" style="gap:8px;margin-top:10px">${['admin', 'finance'].includes(q.role) ? '<a class="btn soft sm" href="/gestion/finanzas">Finanzas</a><a class="btn soft sm" href="/gestion/tarifas">Tarifas y niveles</a><a class="btn soft sm" href="/gestion/promociones">Promociones</a><a class="btn soft sm" href="/gestion/simulador">Simulador</a>' : ''}${q.role === 'admin' ? '<a class="btn soft sm" href="/gestion/ajustes">Ajustes</a><a class="btn soft sm" href="/gestion/equipo">Equipo</a>' : ''}</div></div>`;
  let hits = '';
  if (query.q) { const r = await api(`/admin/search?q=${encodeURIComponent(query.q)}`); hits = `<div class="card section"><p class="bold">Resultados para «${esc(query.q)}»</p>${r.hits.map((h) => `<p class="small"><b>${esc(h.kind)}</b> · ${esc(h.ref)} · ${esc(h.status)} ${h.kind === 'incidencia' ? `<a href="/gestion/incidencias/${h.id}">Abrir</a>` : ''}</p>`).join('') || '<p class="small muted">Sin coincidencias.</p>'}</div>`; }
  const sec = (t, n, inner) => `<details class="card section" ${n ? 'open' : ''}><summary class="row between" style="cursor:pointer;min-height:44px"><b>${t}</b><span class="chip ${n ? 'warn' : ''}">${n}</span></summary>${inner || '<p class="small muted">Nada pendiente.</p>'}</details>`;
  const payRow = (p) => `<div class="row between" style="padding:6px 0;border-bottom:1px solid var(--linea)"><span class="small"><b>${esc(p.ref)}</b> · ${esc(statusText.payment[p.status] || p.status)}${p.checking ? ' · comprobando' : ''}<br><span class="muted xs">Cobrado ${money(p.capturedCents)} · devuelto ${money(p.refundedCents)}</span></span>${['cobrado', 'reembolsado_parcial'].includes(p.status) ? `<button class="btn soft sm" data-act="refund" data-id="${p.id}" data-max="${p.capturedCents - p.refundedCents}" data-ref="${esc(p.ref)}">Devolver</button>` : ''}</div>`;
  const body = `<div class="pad section">
    ${dashHtml}
    <form class="row section" data-submit="opsSearch"><label class="sr-only" for="opsq">Buscar por referencia</label><input class="input grow" id="opsq" name="q" value="${esc(query.q || '')}" placeholder="Referencia: SOL-…, INC-…, PAG-…, REC-…"/><button class="btn primary sm">${icon('search', 'sm')} Buscar</button></form>${hits}
    ${q.perms.includes('*') || q.perms.includes('tickets') ? sec('Consultas a soporte', q.tickets.length, q.tickets.map((t) => `<div style="padding:8px 0;border-bottom:1px solid var(--linea)"><p class="small"><b>${esc(t.ref)}</b> · ${esc(t.topic)} · ${esc(fmtStamp(t.createdAt))}${t.userId ? '' : ' · <span class="chip xs">sin cuenta</span>'}</p><p class="small" style="margin-top:4px">${esc(t.message)}</p><p class="xs muted">Responder a: ${esc(t.replyTo)}</p>${t.notes.map((n) => `<p class="xs" style="margin-top:4px">— ${esc(n.by)}: ${esc(n.text)}</p>`).join('')}<div class="row" style="gap:6px;margin-top:6px"><button class="btn soft sm" data-act="ticketNote" data-id="${t.id}">Añadir nota</button><button class="btn secondary sm" data-act="ticketNote" data-id="${t.id}" data-close="1">Cerrar</button></div></div>`).join('')) : ''}
    ${sec('Incidencias abiertas', q.incidents.length, q.incidents.map((i) => `<a class="list-item" href="/gestion/incidencias/${i.id}">${icon(i.unsafe ? 'alert' : 'help')}<span class="grow"><b>${esc(i.ref)}</b> · ${esc(i.reason)}${i.unsafe ? ' · <b style="color:var(--rojo)">inseguridad</b>' : ''}${i.auto ? ' · automática' : ''}<br><span class="xs muted">${esc(statusText.incident[i.status])} · ${esc(fmtStamp(i.createdAt))}${i.assignee ? ` · ${esc(i.assignee)}` : ' · sin asignar'}</span></span>${icon('chev')}</a>`).join(''))}
    ${sec('Verificaciones de identidad', q.verifications.length, q.verifications.map((v) => `<div class="row between" style="padding:6px 0;border-bottom:1px solid var(--linea)"><span class="small"><b>${esc(v.name)}</b> · ${esc(v.identity)}</span><span class="row" style="gap:4px"><button class="btn soft sm" data-act="opsVerify" data-id="${v.id}" data-r="rechazada">Rechazar</button><button class="btn primary sm" data-act="opsVerify" data-id="${v.id}" data-r="valida">Validar</button></span></div>`).join(''))}
    ${sec('Denuncias de contenido', q.reports.length, q.reports.map((r) => `<div style="padding:6px 0;border-bottom:1px solid var(--linea)"><p class="small"><b>${esc(r.kind)}</b> · ${esc(r.reason || '')}</p><div class="row" style="gap:4px;margin-top:4px"><button class="btn soft sm" data-act="opsReport" data-id="${r.id}">Desestimar</button>${r.kind === 'review' ? `<button class="btn secondary sm" data-act="opsReport" data-id="${r.id}" data-hide="1">Ocultar</button>` : ''}</div></div>`).join(''))}
    ${sec('Pagos fallidos o en comprobación', q.failedPayments.length, q.failedPayments.map(payRow).join(''))}
    ${sec('Pagos cobrados', q.captured.length, q.captured.slice(0, 20).map(payRow).join(''))}
    ${sec('Devoluciones', q.refunds.length, q.refunds.map(payRow).join(''))}
    ${sec('Registro de actuaciones', q.audit.length, `<ul class="small" style="padding-left:18px;margin:6px 0 0">${q.audit.map((a) => `<li style="margin-bottom:6px"><b>${esc(a.action)}</b> · ${esc(a.target)} · ${esc(a.operatorName)} · ${esc(fmtStamp(a.at))}<br><span class="muted">Motivo: ${esc(a.reason)} · Resultado: ${esc(a.result)}</span></li>`).join('')}</ul>`)}
    <p class="xs muted section">Los datos privados (dirección, conversación, archivos) solo se muestran tras justificar el acceso, que queda registrado.</p></div>`;
  return { title: 'Gestión', body, tabs: 'support', hideBack: true };
});
act('ticketNote', async (el) => { const note = await askText(el.dataset.close ? 'Resumen de la respuesta enviada (queda registrado):' : 'Nota interna:'); if (!note) return; try { await api(`/admin/tickets/${el.dataset.id}`, { method: 'POST', body: { note, close: !!el.dataset.close } }); toast('Guardado'); rerender(); } catch (e) { toast(e.message); } });
route('/gestion/ajustes', async () => {
  const ok = needSupport(); if (!ok) return { body: '' }; if (ok === 'denied') return denied;
  let r; try { r = await api('/admin/settings'); } catch (e) { return { title: 'Ajustes', body: `<div class="pad section"><p class="note bad">${esc(e.message)}</p></div>` }; }
  return { title: 'Ajustes de negocio', body: `<div class="pad section"><p class="small muted">Cada cambio pide un motivo y queda en el registro de actuaciones. Las comisiones, gastos de gestión, cancelaciones y plazos de cobro se gestionan como versiones en <a href="/gestion/tarifas">Tarifas</a>.</p>
    ${r.settings.map((x) => `<form class="card section" data-submit="saveSetting" data-key="${esc(x.key)}"><label class="field"><span class="lbl">${esc(x.label)}</span><input class="input num" type="number" name="value" value="${esc(x.value)}" min="${x.min}" max="${x.max}" step="1" required/></label><label class="field"><span class="lbl">Motivo</span><input class="input" name="reason" required/></label><button class="btn secondary sm" style="margin-top:8px">Guardar</button></form>`).join('')}</div>`, tabs: 'support' };
});
act('saveSetting', async (f, d) => { try { await api('/admin/settings', { method: 'PUT', body: { key: f.dataset.key, value: d.value, reason: d.reason } }); const cfg = await api('/config'); Object.assign(CONFIG.money, cfg.config.money); Object.assign(CONFIG.booking, cfg.config.booking); Object.assign(CONFIG.cancellation, cfg.config.cancellation); toast('Ajuste guardado'); rerender(); } catch (e) { toast(e.message); } });
route('/gestion/equipo', () => {
  const ok = needSupport(); if (!ok) return { body: '' }; if (ok === 'denied') return denied;
  return { title: 'Equipo', body: `<div class="pad section"><p class="small muted">La persona tiene que haberse registrado antes en Chachat. Roles: administración (todo), soporte (incidencias, verificación, moderación y consultas) y finanzas (pagos y devoluciones).</p>
    <form class="card section" data-submit="saveStaff"><label class="field"><span class="lbl">Correo o teléfono de su cuenta</span><input class="input" name="contact" required/></label><label class="field"><span class="lbl">Rol</span><select class="input" name="role"><option value="support">Soporte</option><option value="finance">Finanzas</option><option value="admin">Administración</option><option value="none">Quitar del equipo</option></select></label><label class="field"><span class="lbl">Motivo</span><input class="input" name="reason" required/></label><button class="btn primary block" style="margin-top:12px">Guardar</button></form></div>`, tabs: 'support' };
});
act('saveStaff', async (f, d) => { try { await api('/admin/staff', { method: 'POST', body: d }); toast('Equipo actualizado'); f.reset(); } catch (e) { toast(e.message); } });
act('opsSearch', (f, d) => navigate(`/gestion?q=${encodeURIComponent(d.q || '')}`, { replace: true }));
act('opsVerify', async (el) => { const reason = await askText('Motivo de la decisión (queda registrado):'); if (!reason) return; await api(`/admin/profiles/${el.dataset.id}/verify`, { method: 'POST', body: { result: el.dataset.r, reason } }); toast('Decisión registrada'); rerender(); });
act('opsReport', async (el) => { const reason = await askText('Motivo (queda registrado):'); if (!reason) return; await api(`/admin/reports/${el.dataset.id}/resolve`, { method: 'POST', body: { hide: !!el.dataset.hide, reason } }); toast('Denuncia resuelta'); rerender(); });
act('refund', (el) => {
  const max = Number(el.dataset.max);
  const p = panel(`<h2>Devolver dinero · ${esc(el.dataset.ref)}</h2><form><label class="field"><span class="lbl">Importe (máximo ${money(max)})</span><input class="input num" type="number" name="amount" step="0.01" min="0.01" max="${(max / 100).toFixed(2)}" value="${(max / 100).toFixed(2)}" required/></label><label class="field"><span class="lbl">Motivo</span><input class="input" name="reason" required placeholder="Ej.: la visita terminó 30 minutos antes"/></label><label class="check"><input type="checkbox" name="confirm" required/> Confirmo la devolución. Se reflejará en el recibo y en los ingresos de quien presta el servicio.</label><p class="err" id="refErr"></p><button class="btn primary block" style="margin-top:12px">Devolver</button></form>`, { label: 'Devolver dinero' });
  p.el.querySelector('form').onsubmit = async (e) => {
    e.preventDefault(); const fd = new FormData(e.target);
    try { const r = await api(`/admin/payments/${el.dataset.id}/refund`, { method: 'POST', body: { amountCents: Math.round(Number(fd.get('amount')) * 100), reason: fd.get('reason'), confirm: !!fd.get('confirm') } }); p.close(); toast(`Devolución registrada · ${statusText.payment[r.payment.status]}`); rerender(); }
    catch (err) { p.el.querySelector('#refErr').textContent = err.message; }
  };
});

route('/gestion/incidencias/:id', async ({ params }) => {
  const ok = needSupport(); if (!ok) return { body: '' }; if (ok === 'denied') return denied;
  const r = await api(`/admin/incidents/${params.id}`);
  const i = r.incident;
  const revealed = store.sget(`ch.ops.${i.id}`) || {};
  const body = `<div class="pad section">
    <div class="card"><div class="row between"><p class="h3">${esc(i.ref)}</p><span class="chip warn">${esc(statusText.incident[i.status])}</span></div><p class="small">${esc(i.reason)} · informa ${esc(r.reporter)} · ${esc(fmtStamp(i.createdAt))}</p>${i.unsafe ? '<p class="small" style="color:var(--rojo)"><b>Marcada como situación de inseguridad.</b></p>' : ''}<p style="margin-top:8px">${esc(i.description)}</p></div>
    ${r.visit ? `<div class="card section"><p class="bold">Visita</p><p class="small">${esc(fmtSlot(r.visit))} · ${esc(statusText.visit[r.visit.status])} · ${money(r.visit.total)}</p><ul class="small" style="padding-left:18px">${(r.visit.events || []).map((e) => `<li>${esc(e.type)} · ${esc(fmtStamp(e.at))}${e.text ? ` · ${esc(e.text)}` : ''}</li>`).join('')}</ul></div>` : ''}
    ${r.payment ? `<div class="card section"><p class="bold">Pago ${esc(r.payment.ref)}</p><p class="small">${esc(statusText.payment[r.payment.status])} · cobrado ${money(r.payment.capturedCents)} · devuelto ${money(r.payment.refundedCents)}</p>${['cobrado', 'reembolsado_parcial'].includes(r.payment.status) ? `<button class="btn soft sm" style="margin-top:8px" data-act="refund" data-id="${r.payment.id}" data-max="${r.payment.capturedCents - r.payment.refundedCents}" data-ref="${esc(r.payment.ref)}">Devolver dinero</button>` : ''}</div>` : ''}
    <div class="card section"><p class="bold">Datos privados</p><p class="xs muted">Cada acceso exige un motivo y queda registrado.</p>
      ${revealed.address ? `<p class="small" style="margin-top:6px"><b>Dirección:</b> ${esc(revealed.address)}</p>` : `<button class="btn secondary sm" style="margin-top:6px" data-act="opsAccess" data-id="${i.id}" data-what="address">Ver dirección</button>`}
      ${revealed.messages ? `<div class="section">${revealed.messages.map((m) => `<p class="small"><b>${esc(m.senderName || m.kind || '')}</b> ${esc(m.text)}</p>`).join('')}</div>` : `<button class="btn secondary sm" style="margin-top:6px" data-act="opsAccess" data-id="${i.id}" data-what="conversation">Ver conversación</button>`}
      ${i.files.length ? `<p class="small section"><b>Archivos:</b> ${i.files.map((f) => esc(f.name)).join(', ')}</p>` : ''}
      ${r.access.length ? `<ul class="xs muted" style="padding-left:18px;margin-top:8px">${r.access.map((a) => `<li>${esc(a.what)} · ${esc(a.by)} · ${esc(fmtStamp(a.at))} · ${esc(a.reason)}</li>`).join('')}</ul>` : ''}</div>
    <div class="card section"><p class="bold">Mensajes</p>${i.messages.map((m) => `<p class="small"><b>${esc(m.by)}</b>: ${esc(m.text)}</p>`).join('') || '<p class="small muted">Sin mensajes.</p>'}</div>
    ${i.status !== 'resuelta' ? `<form class="card section" data-submit="opsResolve" data-id="${i.id}"><p class="bold">Resolver</p><p class="xs muted">Escucha a las dos partes antes de decidir. Cada decisión mueve dinero en el libro contable y queda registrada.</p>
      <label class="field"><span class="lbl">Decisión</span><select class="input" name="outcome">${[['refund_full', 'Devolver todo al cliente'], ['refund_partial', 'Devolución parcial'], ['pay_pro_full', 'Pagar el servicio completo a quien presta el servicio'], ['no_show', 'Ausencia del cliente confirmada'], ['justified_cancel', 'Cancelación justificada: devolver la compensación'], ['compensation', 'Compensación a quien presta el servicio (la paga Chachat)'], ['request_info', 'Pedir más información']].map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select></label>
      <div class="row wrap" style="gap:8px"><label class="field" style="width:150px"><span class="lbl small">Importe € (parcial o compensación)</span><input class="input num" name="amount" inputmode="decimal"/></label><label class="field" style="width:150px"><span class="lbl small">% ausencia (máx. tarifa)</span><input class="input num" type="number" name="pct" min="0" max="100"/></label></div>
      <label class="check"><input type="checkbox" name="faultPro"/> Responsabilidad confirmada de quien presta el servicio (cuenta para su nivel)</label>
      <label class="field"><span class="lbl">Mensaje a las partes (opcional)</span><input class="input" name="message"/></label>
      <label class="field"><span class="lbl">Motivo (queda registrado)</span><input class="input" name="reason" required/></label>
      <label class="check"><input type="checkbox" name="confirm" required/> Confirmo la decisión</label>
      <p class="small" id="resErr" role="alert" style="color:var(--rojo)"></p><button class="btn primary block" style="margin-top:8px">Aplicar decisión</button></form>` : `<div class="card section"><p class="bold">Resolución</p><p class="small">${esc(i.resolution?.summary || '')}${i.resolution?.reason ? ` · ${esc(i.resolution.reason)}` : ''}</p></div>`}
    <form class="card section" data-submit="opsUpdate" data-id="${i.id}"><p class="bold">Actuar</p><label class="field"><span class="lbl">Estado</span><select class="input" name="status"><option value="">Sin cambio</option>${Object.entries(statusText.incident).map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></label><label class="check"><input type="checkbox" name="assign"/> Asignármela</label><label class="field"><span class="lbl">Mensaje a quien informa (opcional)</span><textarea class="input" name="message"></textarea></label><label class="field"><span class="lbl">Motivo de la decisión</span><input class="input" name="reason" required/></label><button class="btn primary block" style="margin-top:12px">Guardar</button></form>
  </div>`;
  return { title: i.ref, body, backTo: '/gestion', tabs: 'support' };
});
act('opsAccess', async (el) => {
  const reason = await askText('Justifica el acceso (mínimo 10 caracteres). Quedará registrado:');
  if (!reason) return;
  try {
    const r = await api(`/admin/incidents/${el.dataset.id}/access`, { method: 'POST', body: { what: el.dataset.what, reason } });
    const k = `ch.ops.${el.dataset.id}`; const cur = store.sget(k) || {};
    if (r.address !== undefined) cur.address = r.address || 'Sin dirección asociada';
    if (r.messages) cur.messages = r.messages;
    store.sset(k, cur); rerender();
  } catch (e) { toast(e.message); }
});
act('opsResolve', async (f, d) => {
  try {
    const amountCents = d.amount ? Math.round(Number(String(d.amount).replace(',', '.')) * 100) : undefined;
    await api(`/admin/incidents/${f.dataset.id}/resolve`, { method: 'POST', body: { outcome: d.outcome, amountCents, pct: d.pct === '' || d.pct == null ? undefined : Number(d.pct), faultPro: !!d.faultPro, message: d.message || undefined, reason: d.reason, confirm: !!d.confirm } });
    toast('Decisión aplicada y registrada'); rerender();
  } catch (e) { f.querySelector('#resErr').textContent = e.message; }
});
act('opsUpdate', async (f, d) => {
  try { await api(`/admin/incidents/${f.dataset.id}/update`, { method: 'POST', body: { status: d.status || undefined, assign: !!d.assign, message: d.message || undefined, reason: d.reason } }); toast('Guardado y registrado'); rerender(); }
  catch (e) { toast(e.message); }
});

// ───────── 404 ─────────
route('/404', () => ({ title: 'No encontrada', body: `<div class="pad section"><div class="empty"><p class="big">Esta página no existe</p><p class="muted">Puede que el enlace esté incompleto.</p><a class="btn primary" href="${defaultHome()}">Ir al inicio</a></div></div>` }));
