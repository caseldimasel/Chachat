// Pagos entre las dos personas: en efectivo, por Bizum o por transferencia. Chachat no mueve ese dinero:
// una lo anota y la otra confirma que le ha llegado. Se pueden pagar varias visitas de una vez.
import { act, api, rerender, esc, icon, money, toast, panel } from '../core.js';
import { fmtDayNum, durShort, cap } from '../shared/time.js';
import { howText, howField } from './casa.js';
import { euros, eurIn } from './invitar.js';

const enc = encodeURIComponent;
export async function openPay(rel) {
  let D; try { D = await api(`/relations/${enc(rel)}/due`); } catch (e) { return toast(e.message); }
  if (!D.visits.length) return toast(D.waiting.length ? 'Ya está anotado. Falta que lo confirme.' : 'Está todo pagado');
  const client = D.role === 'client';
  const p = panel(`<h2>${client ? `Pagar a ${esc(D.name)}` : `Pago de ${esc(D.name)}`}</h2><form novalidate>
    ${D.visits.map((v) => `<label class="check"><input type="checkbox" name="v" value="${v.id}" data-c="${v.cents}" checked ${D.visits.length === 1 ? 'hidden' : ''}/> <span class="grow">${esc(cap(fmtDayNum(v.date)))}<br><span class="small muted">${durShort(v.dur)}</span></span><span class="num">${money(v.cents)}</span></label>`).join('')}
    ${howField(D.waiting[0]?.how)}
    <label class="field"><span class="lbl">Cantidad</span><span class="euro-in" style="max-width:170px"><input class="input num" name="eur" inputmode="decimal" autocomplete="off" value="${eurIn(D.totalCents)}"/><i aria-hidden="true">€</i></span></label>
    <p class="err" role="alert"></p><button class="btn primary block" style="margin-top:14px">${client ? 'Ya lo he pagado' : 'Ya me ha pagado'}</button>
    <p class="xs muted center" style="margin-top:6px">${client ? `Chachat no envía dinero: lo anota y ${esc(D.name)} lo confirma.` : 'Chachat no mueve dinero: solo lo anota.'}</p></form>`, { label: 'Anotar un pago' });
  const f = p.el.querySelector('form'), ids = () => [...f.querySelectorAll('[name=v]:checked')];
  f.addEventListener('change', (e) => { if (e.target.name === 'v') { const l = ids(); f.eur.value = eurIn(l.reduce((a, x) => a + Number(x.dataset.c), 0)); f.querySelector('.primary').disabled = !l.length; } });
  f.onsubmit = async (e) => {
    e.preventDefault();
    const cents = euros(f.eur.value), b = f.querySelector('.primary');
    if (!cents) { f.querySelector('.err').textContent = 'Escribe la cantidad, por ejemplo 42,50'; return f.eur.focus(); }
    b.disabled = true;
    try { await api(`/relations/${enc(rel)}/pay`, { method: 'POST', body: { visitIds: ids().map((x) => x.value), cents, how: new FormData(f).get('how') } }); p.close(); toast(client ? `Anotado. Falta que ${D.name} lo confirme.` : 'Anotado'); rerender(); }
    catch (err) { b.disabled = false; f.querySelector('.err').textContent = err.message; }
  };
}
act('payOpen', (el) => openPay(el.dataset.rel));
act('payAnswer', async (el) => {
  const { rel, batch, a, cents } = el.dataset;
  el.disabled = true;
  try { await api(`/relations/${enc(rel)}/pay/${batch}`, { method: 'POST', body: { action: a, cents: cents ? Number(cents) : undefined } }); toast({ recibido: 'Confirmado', no_recibido: 'Se lo hemos dicho', deshacer: 'Deshecho' }[a]); } catch (e) { toast(e.message); }
  rerender();
});
// Lo que hay que responder o lo que está esperando, igual en el chat y en Pagos.
export const payFoot = (x, rel, role, other) => {
  const D = `data-rel="${esc(rel)}" data-batch="${esc(x.batch)}"`;
  if (x.status !== 'declarado') return `<p class="mc-st">${{ confirmado: `${icon('check', 'sm')} Recibido`, rechazado: role === 'pro' ? 'Dijiste que no te ha llegado' : `${esc(other)} dice que no le ha llegado`, deshecho: 'Deshecho', mixto: 'Resuelto en parte' }[x.status] || ''}</p>`;
  return role === 'pro' ? `<div class="mc-b"><button type="button" class="btn primary" data-act="payAnswer" ${D} data-a="recibido" data-cents="${x.cents}">Sí, lo he recibido</button><button type="button" class="btn ghost" data-act="payAnswer" ${D} data-a="no_recibido">No me ha llegado</button></div>`
    : `<p class="mc-st">Falta que ${esc(other)} lo confirme</p><div class="mc-b"><button type="button" class="btn ghost" data-act="payAnswer" ${D} data-a="deshacer">Me he equivocado</button></div>`;
};
export const payDays = (l) => (l.length === 1 ? `Visita del ${fmtDayNum(l[0].date).toLowerCase()}` : `${l.length} visitas: ${l.map((v) => Number(v.date.slice(8))).join(', ')} de ${new Intl.DateTimeFormat('es-ES', { month: 'long', timeZone: 'UTC' }).format(new Date(`${l.at(-1).date}T12:00:00Z`))}`);
export { howText };
