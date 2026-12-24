// Fotos y notas de voz del chat: la conversación llega ligera y cada una se pide cuando se ve.
import { api, esc } from '../core.js';

const READY = new Map(), GOING = new Map();
export const mediaAttr = (m, src) => { const s = src || READY.get(m.id); return s ? `src="${esc(s)}"` : m.media ? `data-media="${esc(m.id)}"` : ''; };
const load = (id) => GOING.get(id) || GOING.set(id, api(`/messages/${id}/media`).then((r) => { READY.set(id, r.src); return r.src; }).finally(() => GOING.delete(id))).get(id);
export function fillMedia(root) {
  const L = [...(root?.querySelectorAll('[data-media]') || [])]; if (!L.length) return;
  const show = async (el) => {
    try {
      const src = await load(el.dataset.media), low = window.scrollY + window.innerHeight >= document.body.scrollHeight - 40;
      if (!el.isConnected) return;
      if (low && el.tagName === 'IMG') el.addEventListener('load', () => window.scrollTo(0, document.body.scrollHeight), { once: true });
      el.src = src; el.removeAttribute('data-media');
    } catch { /* sin conexión: se vuelve a pedir al abrir el chat */ }
  };
  if (!('IntersectionObserver' in window)) return L.forEach(show);
  const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { io.unobserve(e.target); show(e.target); } }), { rootMargin: '400px' });
  L.forEach((el) => io.observe(el));
}
