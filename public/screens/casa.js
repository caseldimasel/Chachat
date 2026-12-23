// Vivienda o local: un solo formulario (al reservar y en Mi hogar), una sola tarjeta de dirección para
// quien limpia, y el pago en efectivo de una visita.
import { act, api, rerender, esc, icon, money, toast, panel } from '../core.js';
import { ZONES } from '../shared/catalog.js';

export const HOME_KINDS = { casa: 'Casa', turistico: 'Piso turístico', local: 'Local', oficina: 'Oficina' };
export const fullAddress = (h) => [h.address, h.floor].filter(Boolean).join(', ');
// El mapa busca por calle, código postal y ciudad: el piso y la puerta lo confunden.
export const mapsHref = (h) => `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent([h.address, h.cp || h.zone, 'Madrid'].filter(Boolean).join(', '))}`;

export function homeFields(h = {}, { zoneId = '' } = {}) {
  const kind = h.kind || 'casa', z0 = h.zoneId || zoneId;
  return `<fieldset class="field" style="margin-top:0"><legend class="lbl">¿Qué es?</legend><div class="chips">${Object.entries(HOME_KINDS).map(([k, l]) => `<label class="chip-opt"><input type="radio" name="kind" value="${k}" ${k === kind ? 'checked' : ''}/> ${l}</label>`).join('')}</div></fieldset>
    <label class="field"><span class="lbl">Nombre</span><input class="input" name="alias" maxlength="30" value="${esc(h.alias || 'Casa')}"/></label>
    <label class="field"><span class="lbl">Calle y número</span><input class="input" name="address" autocomplete="address-line1" maxlength="120" required value="${esc(h.address || '')}" placeholder="Calle Mayor, 12"/></label>
    <div class="row" style="gap:10px"><label class="field grow"><span class="lbl">Piso y puerta</span><input class="input" name="floor" autocomplete="address-line2" maxlength="40" value="${esc(h.floor || '')}" placeholder="3.º B"/></label><label class="field" style="width:112px"><span class="lbl">C. postal</span><input class="input" name="cp" inputmode="numeric" autocomplete="postal-code" maxlength="5" value="${esc(h.cp || '')}"/></label></div>
    <label class="field"><span class="lbl">Barrio</span><select class="input" name="zoneId">${ZONES.map((z) => `<option value="${z.id}" ${z.id === z0 ? 'selected' : ''}>${esc(z.name)} (${esc(z.city)})</option>`).join('')}</select></label>
    <label class="field"><span class="lbl">Cómo entrar (opcional)</span><input class="input" name="access" maxlength="300" value="${esc(h.access || '')}" placeholder="Portero automático, 3B"/><span class="hint">Se ve desde el día antes. No pongas claves.</span></label>
    <label class="field"><span class="lbl">Mascotas</span><input class="input" name="pets" maxlength="60" value="${esc(h.pets || '')}" placeholder="Un gato"/></label>
    <label class="check"><input type="checkbox" name="lift" ${h.lift === false ? '' : 'checked'}/> Hay ascensor</label>`;
}
export const homeBody = (data) => ({ kind: data.kind, alias: data.alias, address: data.address, floor: data.floor, cp: data.cp, zoneId: data.zoneId, access: data.access, pets: data.pets, lift: !!data.lift });

export function addressCard(h) {
  if (!h) return '';
  if (!h.addressVisible) return `<div class="card section"><p class="bold">${icon('map', 'sm')} ${esc(h.zone || '')}</p><p class="small muted">${esc(h.addressHint || '')}</p></div>`;
  return `<div class="card section addr"><p class="xs muted bold">${esc(h.kindText || 'Dirección')}</p><p class="h3">${esc(fullAddress(h))}</p><p class="small muted">${esc([h.cp, h.zone].filter(Boolean).join(' · '))}${h.lift === false ? ' · sin ascensor' : ''}${h.pets ? ` · ${esc(h.pets)}` : ''}</p>
    ${h.access ? `<p class="small" style="margin-top:6px"><b>Cómo entrar:</b> ${esc(h.access)}</p>` : ''}${h.notes ? `<p class="small" style="margin-top:6px">${esc(h.notes)}</p>` : ''}${h.accessLater ? '<p class="small muted" style="margin-top:6px">Verás cómo entrar el día antes.</p>' : ''}
    <a class="btn secondary block" style="margin-top:10px" href="${mapsHref(h)}" target="_blank" rel="noopener" data-native="1">${icon('map', 'sm')} Cómo llegar</a></div>`;
}

// Efectivo: lo dice cualquiera de las dos partes, pero solo cuenta cuando lo confirma quien lo recibe.
export function cashBlock(r) {
  const v = r.visit, k = v.cash, pro = r.role === 'pro';
  const btn = (a, l, cls, extra = '') => `<button type="button" class="btn ${cls}" data-act="cashSet" data-id="${v.id}" data-a="${a}" ${extra}>${l}</button>`;
  if (k?.status === 'confirmado') return `<div class="note ok section">${icon('checkCircle')}<div><b>${money(k.cents)} en efectivo</b><br>${pro ? 'Cobrado' : 'Pagado'}. No se carga en la tarjeta.</div></div>`;
  if (!r.cashOpen) return '';
  if (k?.status === 'declarado') {
    return pro
      ? `<div class="card section" style="border:2px solid var(--marca)"><p class="bold">¿Has recibido ${money(k.cents)} en efectivo?</p><div class="row" style="gap:8px;margin-top:10px">${btn('recibido', 'Sí, recibido', 'primary grow', `data-cents="${k.cents}"`)}${btn('no_recibido', 'No', 'secondary grow')}</div></div>`
      : `<div class="note section">${icon('clock')}<div><b>${money(k.cents)} en efectivo</b><br>Falta que ${esc(r.profile.firstName)} lo confirme. <button type="button" class="link-btn" data-act="cashSet" data-id="${v.id}" data-a="deshacer">Deshacer</button></div></div>`;
  }
  return `${k?.status === 'rechazado' && !pro ? `<div class="note warn section">${icon('alert')}<div>${esc(r.profile.firstName)} dice que no ha recibido el efectivo.</div></div>` : ''}<button type="button" class="btn ghost block" style="margin-top:8px" data-act="cashOpen" data-id="${v.id}" data-pro="${pro ? 1 : ''}" data-cents="${r.cashSuggestedCents}">${pro ? 'Me ha pagado en efectivo' : 'He pagado en efectivo'}</button>`;
}
async function send(id, body, msg) {
  await api(`/visits/${id}/cash`, { method: 'POST', body });
  toast(msg); rerender();
}
act('cashSet', async (el) => {
  const a = el.dataset.a;
  el.disabled = true;
  try { await send(el.dataset.id, { action: a, ...(el.dataset.cents ? { cents: Number(el.dataset.cents) } : {}) }, { recibido: 'Anotado', no_recibido: 'Hemos avisado al hogar', deshacer: 'Deshecho' }[a]); }
  catch (e) { toast(e.message); rerender(); }
});
act('cashOpen', (el) => {
  const pro = !!el.dataset.pro;
  const p = panel(`<h2>Pago en efectivo</h2><form><label class="field"><span class="lbl">${pro ? '¿Cuánto has recibido?' : '¿Cuánto has pagado?'}</span><span class="euro-in"><input class="input" name="eur" inputmode="decimal" required value="${(Number(el.dataset.cents) / 100).toFixed(2).replace('.', ',')}"/><i aria-hidden="true">€</i></span></label><div class="err" role="alert"></div><p class="small muted" style="margin-top:8px">${pro ? 'No se cobrará la tarjeta.' : 'Cuando lo confirme, no se cobrará tu tarjeta.'}</p><button class="btn primary block" style="margin-top:12px">Anotar</button></form>`, { label: 'Pago en efectivo' });
  p.el.querySelector('form').onsubmit = async (e) => {
    e.preventDefault();
    const raw = new FormData(e.target).get('eur').trim().replace(/\s|€/g, '').replace(',', '.');
    const err = p.el.querySelector('.err');
    err.textContent = '';
    if (!/^\d+(\.\d{1,2})?$/.test(raw)) { err.textContent = 'Escribe el importe, por ejemplo 51,00'; return; }
    try { await send(el.dataset.id, { action: 'pagado', cents: Math.round(Number(raw) * 100) }, pro ? 'Anotado' : 'Anotado. Falta que lo confirme'); p.close(); }
    catch (x) { err.textContent = x.message; }
  };
});
