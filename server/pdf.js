// Generador mínimo de PDF (texto, WinAnsi) para recibos de prueba legibles.
import { fmtMoney } from '../public/shared/money.js';
import { fmtDateFull, fmtTime, durLabel, localParts, fmtStamp } from '../public/shared/time.js';
import { CONFIG } from '../public/shared/config.js';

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
  const text = (t, { size = 11, x = 50, bold = false, color = '0.196 0.082 0.165' } = {}) => {
    lines.push(`BT ${color} rg /${bold ? 'F2' : 'F1'} ${size} Tf ${x} ${y} Td (${enc(t)}) Tj ET`);
  };
  const row = (a, b, opts = {}) => { text(a, opts); lines.push(`BT 0.196 0.082 0.165 rg /${opts.bold ? 'F2' : 'F1'} ${opts.size || 11} Tf 400 ${y} Td (${enc(b)}) Tj ET`); y -= (opts.size || 11) + 9; };
  lines.push('0.761 0.094 0.357 rg 0 742 595 100 re f');
  y = 800; text(CONFIG.brand.name, { size: 26, bold: true, color: '1 1 1' });
  y = 772; text('Recibo de prueba · Sin valor fiscal', { size: 12, color: '1 1 1' });
  y = 750; text(CONFIG.demo.label, { size: 10, color: '1 1 1' });
  y = 712;
  row('Referencia', rc.ref, { bold: true });
  row('Fecha de emisión', `${fmtDateFull(localParts(rc.issuedAt).date)} ${fmtTime(localParts(rc.issuedAt).min)}`);
  row('Emisor', '');
  y += 20; text(rc.issuer, { x: 50, size: 9 }); y -= 18;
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
  lines.push(`0.196 0.082 0.165 RG 50 ${y + 6} m 545 ${y + 6} l S`);
  y -= 6;
  row('Total cobrado', fmtMoney(rc.totalCents), { bold: true, size: 14 });
  row('Método', rc.methodMasked || '-');
  row('Estado', STATUS[pay?.status] || pay?.status || rc.status);
  for (const r of rc.refunds || []) row(`Devolución ${r.ref} (${fmtStamp(r.at)})`, `-${fmtMoney(r.amountCents)}`);
  if (rc.refunds?.length) row('Importe neto', fmtMoney(rc.totalCents - rc.refunds.reduce((a, r) => a + r.amountCents, 0)), { bold: true });
  y -= 20;
  text('Justificante de un pago simulado en un entorno de demostración. No es una factura.', { size: 9 });
  y -= 14; text('La facturación formal es una función diferenciada pendiente de integración.', { size: 9 });
  const content = lines.join('\n');
  const objs = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    `<< /Length ${Buffer.byteLength(content, 'latin1')} >>\nstream\n${content}\nendstream`,
  ];
  let pdf = '%PDF-1.4\n';
  const offs = [];
  objs.forEach((o, i) => { offs.push(Buffer.byteLength(pdf, 'latin1')); pdf += `${i + 1} 0 obj\n${o}\nendobj\n`; });
  const xref = Buffer.byteLength(pdf, 'latin1');
  pdf += `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n${offs.map((o) => String(o).padStart(10, '0') + ' 00000 n \n').join('')}trailer\n<< /Size ${objs.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF`;
  return Buffer.from(pdf, 'latin1');
}
