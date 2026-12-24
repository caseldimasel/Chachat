// Generador de mensajes del chat a partir de la búsqueda. Son plantillas, no IA: no se envía nada a
// servicios externos y solo se usan datos que la persona ha elegido en el buscador (zona general, días,
// horario y tareas). Nunca incluye dirección, teléfono ni datos personales, y nunca se envía solo:
// la persona decide si lo usa, lo edita o escribe el suyo. Ver docs/SISTEMA-DE-TEXTOS.md.
import { fmtTime, fmtDateLong, dayNameByIdx } from './time.js';
import { lista } from './textos.js';
import { taskById, tasksPhrase } from './catalog.js';

const FRANJA = { manana: 'por la mañana', tarde: 'por la tarde' };
const plural = (d) => (d.endsWith('s') ? d : `${d}s`); // «los martes», «los sábados»

// «los martes y jueves de 10:00 a 13:00» · «el viernes 25 de diciembre a las 10:00» · «mañana por la mañana»
// spec: el horario de la búsqueda (specOf). mode: { dayMode, timeMode } de la búsqueda.
export function cuandoTexto(spec, mode = {}) {
  if (!spec || spec.type === 'none') return '';
  const hora = () => {
    if (spec.window) return FRANJA[mode.timeMode] || `entre las ${fmtTime(spec.window.from)} y las ${fmtTime(spec.window.to)}`;
    if (spec.start == null || !spec.dur) return '';
    return spec.type === 'once' ? `a las ${fmtTime(spec.start)}` : `de ${fmtTime(spec.start)} a ${fmtTime(spec.start + spec.dur)}`;
  };
  if (spec.type === 'once') {
    const dia = { hoy: 'hoy', manana: 'mañana', finde: 'este fin de semana', flex: 'algún día de esta semana' }[mode.dayMode] || (spec.date ? `el ${fmtDateLong(spec.date)}` : '');
    return [dia, hora()].filter(Boolean).join(' ');
  }
  if (spec.type === 'weekly' && spec.days?.length) {
    const custom = spec.perDay && Object.keys(spec.perDay).length && !spec.window;
    const k = spec.anyOf > 0 && spec.anyOf < spec.days.length ? spec.anyOf : 0;
    const dias = k
      ? `${k === 1 ? 'un día' : `${k} días`} ${spec.interval === 2 ? 'cada dos semanas' : 'a la semana'} (${lista(spec.days.map((d) => `el ${dayNameByIdx(d)}`), 'o')})`
      : `${spec.interval === 2 ? 'cada dos semanas, ' : ''}los ${lista(spec.days.map((d) => plural(dayNameByIdx(d))))}`;
    return [dias, custom ? 'con un horario distinto cada día' : hora()].filter(Boolean).join(' ');
  }
  return '';
}

// Borrador del primer mensaje. Devuelve '' si no hay datos suficientes para que suene natural.
export function mensajeInicial({ nombre, spec, mode, tasks = [], otras = '' } = {}) {
  const n = String(nombre || '').trim();
  if (!n) return '';
  const tk = (tasks || []).filter((t) => taskById(t));
  const que = tk.length ? tasksPhrase(tk) : '';
  const cuando = cuandoTexto(spec, mode);
  const extra = otras ? ` También me vendría bien ayuda con: ${String(otras).trim().replace(/[.\s]+$/, '')}.` : '';
  if (cuando && que) return `Hola, ${n}. Estoy buscando a alguien que pueda venir ${cuando} para ayudarme con ${que}.${extra} ¿Te vendría bien ese horario?`;
  if (cuando) return `Hola, ${n}. Estoy buscando a alguien que pueda venir ${cuando} para ayudarme en casa.${extra} ¿Te vendría bien ese horario?`;
  if (que) return `Hola, ${n}. Estoy buscando a alguien que me ayude con ${que}.${extra} ¿Qué días sueles tener libres?`;
  return `Hola, ${n}. Estoy buscando a alguien que me ayude en casa.${extra} ¿Qué días sueles tener libres?`;
}

// Hasta 3 preguntas útiles según lo que se ha buscado. Ninguna habla del orden de las habitaciones.
export function sugerencias({ pro = false, spec, tasks = [], durMode, pets = false, products } = {}) {
  if (pro) return ['¿Qué día te viene mejor?', '¿Cuántas horas te gustaría que dedicara?', '¿Tienes productos o llevo los míos?'];
  const out = [];
  if (!spec || spec.type === 'none') out.push('¿Qué días sueles tener libres?');
  if (durMode === 'chat' || !spec || spec.type === 'none') out.push('¿Cuántas horas crees que necesitarías?');
  if ((tasks || []).includes('colada')) out.push('¿Cómo te organizas con la colada si la lavadora tarda más que la visita?');
  if (pets) out.push('Tengo mascota, ¿te importa?');
  if (products !== 'profesional') out.push('¿Traes tú los productos o los pongo yo?');
  out.push('¿Cuánto tiempo llevas trabajando en casas?');
  if (spec?.type === 'weekly') out.push('¿Podrías venir siempre a la misma hora?');
  return out.slice(0, 3);
}

