// Generador mínimo de PDF (texto, WinAnsi) para recibos de prueba legibles.
import { fmtMoney } from '../public/shared/money.js';
import { fmtDateFull, fmtTime, durLabel, localParts, fmtStamp } from '../public/shared/time.js';
import { CONFIG } from '../public/shared/config.js';
import { latin1, fromBase64 } from './bytes.js';
import { FIRMA_TINTA } from './assets/firma-tinta.js';

const STATUS = { cobrado: 'Cobrado', reembolsado_parcial: 'Reembolsado parcialmente', reembolsado: 'Reembolsado' };

function enc(s) {
  // WinAnsi: el euro es 0x80; el resto de caracteres españoles están en Latin-1.
  let out = '';
  for (const ch of String(s)) {
    const code = ch.codePointAt(0);
    if (ch === '€') out += '\\200';
    else if (ch === '\u00a0' || ch === '\u202f') out += ' ';
    else if (ch === '–' || ch === '—') out += '-';
    else if (ch === '·') out += '\\267';
    else if (ch === '•') out += '\\225';
    else if (ch === '(' || ch === ')' || ch === '\\') out += '\\' + ch;
    else if (code > 255) out += '?';
    else if (code > 126) out += '\\' + code.toString(8).padStart(3, '0');
    else out += ch;
  }
  return out;
}

export function receiptPdf(rc, pay) {
  const lines = [];
  let y = 790;
  const text = (t, { size = 11, x = 50, bold = false, color = '0.125 0.125 0.137' } = {}) => {
    lines.push(`BT ${color} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${enc(t)}) Tj ET`);
  };
  const row = (a, b, opts = {}) => { text(a, opts); lines.push(`BT 0.125 0.125 0.137 rg /${opts.bold ? 'F2' : 'F1'} ${opts.size || 11} Tf 400 ${y} Td (${enc(b)}) Tj ET`); y -= (opts.size || 11) + 9; };
  // Documento: firma Ch@chat monocroma (manual de marca), nunca el nombre compuesto con una fuente.
  const logoW = 130, logoH = Math.round(130 * FIRMA_TINTA.h / FIRMA_TINTA.w);
  if (CONFIG.brand.name === 'Chachat') lines.push(`q ${logoW} 0 0 ${logoH} 50 ${800 - logoH + 20} cm /Im1 Do Q`);
  else { y = 800; text(CONFIG.brand.name, { size: 26, bold: true }); }
  y = 762; text('Recibo de prueba · Sin valor fiscal', { size: 12, bold: true });
  y = 746; text(CONFIG.demo.label, { size: 10 });
  lines.push('0.902 0.902 0.910 RG 50 734 m 545 734 l S');
  y = 712;
  row('Referencia', rc.ref, { bold: true });
  row('Fecha de emisión', `${fmtDateFull(localParts(rc.issuedAt).date)} ${fmtTime(localParts(rc.issuedAt).min)}`);
  row('Emisor', '');
  y += 20; text(rc.issuer, { x: 400, size: 9 }); y -= 20;
  row('Cliente', rc.clientName || '');
  row('Profesional', rc.proName);
  y -= 6;
  row('Servicio', rc.service);
  row('Fecha de la visita', fmtDateFull(rc.date));
  row('Horario', `${fmtTime(rc.start)} - ${fmtTime(rc.start + rc.dur)} (${durLabel(rc.dur)})`);
  row('Tarifa', `${fmtMoney(rc.rateCents)}/h`);
  y -= 6;
  const b = rc.breakdown;
  row(`${durLabel(b.durMin)} × ${fmtMoney(b.rateCents)}/h`, fmtMoney(b.base));
  for (const e of rc.extras || []) row(`  incluye ${e.label} (aceptado)`, fmtMoney(e.cents));
  if (b.supplement) row('Suplementos', fmtMoney(b.supplement));
  if (b.fee) row('Gastos de gestión', fmtMoney(b.fee));
  if (b.discount) row('Descuento', `-${fmtMoney(b.discount)}`);
  lines.push(`0.125 0.125 0.137 RG 50 ${y + 6} m 545 ${y + 6} l S`);
  y -= 6;
  row('Total cobrado', fmtMoney(rc.totalCents), { bold: true, size: 14 });
  row('Método', rc.methodMasked || '-');
  row('Estado', STATUS[pay?.status] || pay?.status || rc.status);
  for (const r of rc.refunds || []) row(`Devolución ${r.ref} (${fmtStamp(r.at)})`, `-${fmtMoney(r.amountCents)}`);
  if (rc.refunds?.length) row('Importe neto', fmtMoney(rc.totalCents - rc.refunds.reduce((a, r) => a + r.amountCents, 0)), { bold: true });
  y -= 20;
  text('Justificante de un pago simulado en un entorno de demostración. No es una factura.', { size: 9 });
  y -= 14; text('La facturación formal es una función diferenciada pendiente de integración.', { size: 9 });
  return assemble(lines.join('\n'));
}
function assemble(content) {
  const img = String.fromCharCode(...fromBase64(FIRMA_TINTA.b64));
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> /XObject << /Im1 7 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${content.length} >>\nstream\n${content}\nendstream`,
    `<< /Type /XObject /Subtype /Image /Width ${FIRMA_TINTA.w} /Height ${FIRMA_TINTA.h} /ColorSpace /DeviceGray /BitsPerComponent 8 /Filter /FlateDecode /Length ${img.length} >>\nstream\n${img}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(pdf.length); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = pdf.length;
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return latin1(pdf);
}

// Resumen mensual de ingresos de una profesional. Informativo: no es factura ni nómina.
export function statementPdf(st, { monthLabel, externalCents = 0 } = {}) {
  const lines = [];
  let y = 790;
  const text = (t, { size = 11, x = 50, bold = false } = {}) => lines.push(`BT 0.125 0.125 0.137 rg /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${enc(t)}) Tj ET`);
  const row = (a, b, opts = {}) => { text(a, opts); if (b != null) lines.push(`BT 0.125 0.125 0.137 rg /${opts.bold ? 'F2' : 'F1'} ${opts.size || 11} Tf ${opts.bx || 430} ${y} Td (${enc(b)}) Tj ET`); y -= (opts.size || 11) + 8; };
  const logoW = 130, logoH = Math.round(130 * FIRMA_TINTA.h / FIRMA_TINTA.w);
  if (CONFIG.brand.name === 'Chachat') lines.push(`q ${logoW} 0 0 ${logoH} 50 ${800 - logoH + 20} cm /Im1 Do Q`);
  y = 762; text(`Resumen de ingresos · ${monthLabel || st.period}`, { size: 13, bold: true });
  y = 746; text(`${st.proName} · Documento informativo: no es una factura ni una nómina`, { size: 9 });
  lines.push('0.902 0.902 0.910 RG 50 734 m 545 734 l S');
  y = 714;
  const T = st.totals;
  row('Servicios cobrados con Chachat', fmtMoney(T.gross));
  if (T.commissionTotal) row('Comisiones de Chachat', `-${fmtMoney(T.commissionTotal)}`);
  if (T.refunds) row('Devoluciones', `-${fmtMoney(Math.abs(T.refunds))}`);
  row('Resultado del mes', fmtMoney(T.net), { bold: true, size: 13 });
  row('Enviado a tu cuenta en el mes', fmtMoney(T.withdrawn || 0));
  if (externalCents) row('Apuntado por ti fuera de Chachat (no pasa por Chachat)', fmtMoney(externalCents));
  y -= 8; text('Servicios', { bold: true }); y -= 18;
  const list = st.services.slice(0, 28);
  for (const s of list) row(`${s.date || ''}  ${s.kind === 'visita' ? 'Visita' : s.kind || ''}`, fmtMoney(s.net), { size: 10 });
  if (st.services.length > list.length) row(`y ${st.services.length - list.length} servicios más (detalle en el CSV)`, null, { size: 9 });
  y -= 14; text(st.notice, { size: 8 });
  return assemble(lines.join('\n'));
}

// Tabla de un mes: resumen de visitas o registro de horas de una relación. Una página; el detalle largo, en el CSV.
export function monthPdf({ title, totals, rows, notes }) {
  const lines = [];
  let y = 762;
  const cell = (t, x, { size = 10, bold = false } = {}) => lines.push(`BT 0.125 0.125 0.137 rg /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${enc(t)}) Tj ET`);
  const logoW = 130, logoH = Math.round(130 * FIRMA_TINTA.h / FIRMA_TINTA.w);
  if (CONFIG.brand.name === 'Chachat') lines.push(`q ${logoW} 0 0 ${logoH} 50 ${800 - logoH + 20} cm /Im1 Do Q`);
  cell(title, 50, { size: 13, bold: true });
  y -= 28;
  for (const [a, b] of totals) { cell(a, 50, { size: 11 }); cell(b, 200, { size: 11, bold: true }); y -= 17; }
  y -= 8;
  const cols = [50, 130, 210, 255, 400, 490];
  ['Fecha', 'Horario', 'Hecho', 'Con', 'Estado', 'Importe'].forEach((h, i) => cell(h, cols[i], { size: 9, bold: true }));
  y -= 6; lines.push(`0.902 0.902 0.910 RG 50 ${y} m 545 ${y} l S`); y -= 14;
  const list = rows.slice(0, 34);
  for (const r of list) { r.forEach((x, i) => cell(i === 3 ? String(x).slice(0, 27) : x, cols[i], { size: 9 })); y -= 15; }
  if (rows.length > list.length) { cell(`y ${rows.length - list.length} visitas más (están todas en el CSV)`, 50, { size: 9 }); y -= 15; }
  y -= 8;
  for (const n of notes) { const words = n.split(' '); let l = ''; for (const w of words) { if ((l + w).length > 105) { cell(l.trim(), 50, { size: 8 }); y -= 11; l = ''; } l += `${w} `; } cell(l.trim(), 50, { size: 8 }); y -= 13; }
  return assemble(lines.join('\n'));
}
