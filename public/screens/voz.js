// Notas de voz: se graba, se escucha y solo entonces se envía. Máximo un minuto. Si el navegador no puede
// grabar, el micrófono no aparece; si no hay permiso, se dice y el chat sigue igual.
import { esc, icon, toast } from '../core.js';
import { mediaAttr } from './medios.js';

const MAX = 60;
const TYPES = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus', 'audio/webm'];
export const canRecord = () => !!(navigator.mediaDevices?.getUserMedia && window.MediaRecorder);
const clock = (s) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
export const voiceBubble = (m, cls, meta) => `<div class="bubble voice ${cls}"><audio controls preload="metadata" ${mediaAttr(m, m.audio?.src)} aria-label="Nota de voz de ${m.audio?.seconds || 0} segundos"></audio>${meta}</div>`;

export async function recordVoice(composer, send) {
  if (composer.querySelector('.rec')) return;
  let stream;
  try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
  catch { return toast('Da permiso al micrófono para grabar'); }
  const form = composer.querySelector('form');
  const type = TYPES.find((t) => MediaRecorder.isTypeSupported?.(t));
  const rec = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 24000 });
  const parts = [], t0 = Date.now();
  let drop = false, url = null;
  const bar = document.createElement('div'); bar.className = 'rec';
  bar.innerHTML = `<button type="button" class="icon-btn" data-r="no" aria-label="Borrar">${icon('close')}</button><span class="rec-m" role="status"><i aria-hidden="true"></i><b class="num">0:00</b> Grabando</span><button type="button" class="cmp-send" data-r="stop" aria-label="Parar">${icon('pause')}</button>`;
  form.hidden = true; composer.appendChild(bar);
  const secs = () => Math.min(MAX, Math.max(1, Math.round((Date.now() - t0) / 1000)));
  const iv = setInterval(() => { const b = bar.querySelector('.rec-m b'); if (b) b.textContent = clock(secs()); if (secs() >= MAX && rec.state === 'recording') rec.stop(); }, 250);
  const end = () => { clearInterval(iv); stream.getTracks().forEach((t) => t.stop()); if (url) URL.revokeObjectURL(url); bar.remove(); form.hidden = false; };
  rec.ondataavailable = (e) => { if (e.data.size) parts.push(e.data); };
  rec.onstop = () => {
    clearInterval(iv); stream.getTracks().forEach((t) => t.stop());
    if (drop) return end();
    const seconds = secs(), blob = new Blob(parts, { type: (rec.mimeType || type || 'audio/webm').split(';')[0] });
    url = URL.createObjectURL(blob);
    bar.innerHTML = `<button type="button" class="icon-btn" data-r="no" aria-label="Borrar">${icon('close')}</button><audio controls src="${url}"></audio><button type="button" class="cmp-send" data-r="send" aria-label="Enviar nota de voz">${icon('send')}</button>`;
    bar.onsend = () => new Promise((ok, bad) => { const f = new FileReader(); f.onload = () => ok({ src: String(f.result), seconds }); f.onerror = () => bad(new Error('No hemos podido leer la grabación')); f.readAsDataURL(blob); });
    bar.querySelector('[data-r=send]').focus();
  };
  bar.addEventListener('click', async (e) => {
    const b = e.target.closest('[data-r]'); if (!b) return;
    if (b.dataset.r === 'stop') return rec.stop();
    if (b.dataset.r === 'no') { drop = true; if (rec.state === 'recording') rec.stop(); else end(); return; }
    b.disabled = true;
    try { const a = await bar.onsend(); end(); await send(a); } catch (err) { toast(err.message || 'No se ha enviado'); b.disabled = false; }
  });
  rec.start(500);
  bar.querySelector('[data-r=stop]').focus();
}
