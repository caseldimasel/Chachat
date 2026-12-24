// Ejemplo para probar: domingo por la tarde, Carmen con ocho casas (seis organizadas y dos pendientes).
// Personas inventadas. No escribe datos a mano: hace los mismos pasos que haría cada cuenta, con las mismas
// comprobaciones. Solo funciona en el entorno de pruebas. `call(método, ruta, cuerpo, token)` llama a la API.
import { addDays } from './time.js';

// Una cuenta nueva de hogar, con su casa y una tarjeta de prueba (`solo: true`, sin ninguna de las dos).
export async function hogar(call, name, address, { solo = false, zoneId = 'salamanca' } = {}) {
  const contact = `${name.normalize('NFD').replace(/[^a-z]/gi, '').toLowerCase()}@example.com`;
  const { testCode } = await call('POST', '/auth/start', { contact });
  const { token } = await call('POST', '/auth/verify', { contact, code: testCode, name });
  if (solo) return { token };
  const { home } = await call('POST', '/homes', { alias: 'Casa', address, zoneId, cp: '28001' }, token);
  await call('POST', '/paymethods', { last4: '4242' }, token);
  return { token, homeId: home.id };
}
export const JORNADA = [[8 * 60, 14 * 60], [15 * 60, 19 * 60]]; // el horario de Carmen en el ejemplo
export const semana = (day) => ({ 1: day, 2: day, 3: day, 4: day, 5: day, 6: [], 7: [] });

export async function domingo(call) {
  await call('POST', '/demo/reset');
  const ref = (await call('GET', '/config')).demo.refMonday, next = addDays(ref, 7);
  const carmen = (await call('POST', '/demo/login', { userId: 'u_carmen', mode: 'pro' })).token;
  await call('PUT', '/pro/profile', { weekly: semana(JORNADA) }, carmen);
  await call('POST', '/pro/homes', { kind: 'casa', name: 'Casa de Pilar', zoneId: 'salamanca', priceCents: 1500, priceKind: 'hora', schedule: { freq: 'weekly', startDate: ref, days: [4], start: 15 * 60 + 30, dur: 180 } }, carmen);
  const people = {};
  const join = async (name, address) => {
    const p = await hogar(call, name, address);
    const conv = (await call('POST', '/conversations', { profileId: 'carmen' }, p.token)).conversation.id;
    return (people[name] = { ...p, conv });
  };
  const book = async (p, slots, payPlan = 'semana') => {
    const r = await call('POST', `/conversations/${p.conv}/proposals`, { spec: { type: 'list', slots: slots.map(([date, start, dur]) => ({ date, start, dur })) }, payPlan }, p.token);
    return (await call('POST', `/requests/${r.request.id}/accept`, {}, carmen)).request.visits;
  };
  const jaime = await join('Jaime Soler', 'Calle Inventada 8, 2.º B'), lucia = await join('Lucía Prat', 'Calle Inventada 21, 4.º A');
  for (const [name, address, d, start, dur] of [['Rosa Mir', 'Calle Inventada 3', 0, 15 * 60, 180], ['Luis Cano', 'Calle Inventada 14', 1, 9 * 60, 180], ['Elvira Paz', 'Calle Inventada 30', 1, 15 * 60, 180], ['Nuria Gil', 'Calle Inventada 42', 2, 9 * 60, 240], ['Tomás Rey', 'Calle Inventada 55', 3, 9 * 60, 180]]) await book(await join(name, address), [[addDays(next, d), start, dur]]);
  // La semana anterior ya ha ido a casa de Jaime (dos días) y de Lucía (uno).
  await call('POST', `/conversations/${jaime.conv}/messages`, { text: 'Hola, Carmen. ¿Esta semana podrías venir el martes y el viernes?' }, jaime.token);
  const past = [...(await book(jaime, [[addDays(ref, 1), 9 * 60, 180], [addDays(ref, 4), 9 * 60, 180]])).map((v) => [v, jaime]), ...(await book(lucia, [[addDays(ref, 3), 9 * 60, 180]])).map((v) => [v, lucia])].sort((a, b) => a[0].date.localeCompare(b[0].date));
  for (const [v, p] of past) {
    await call('POST', '/demo/clock', { visitId: v.id, phase: 'start' });
    await call('POST', `/visits/${v.id}/event`, { type: 'empezar' }, carmen);
    await call('POST', '/demo/clock', { visitId: v.id, phase: 'end' });
    await call('POST', `/visits/${v.id}/event`, { type: 'terminar', tasksDone: [] }, carmen);
    await call('POST', `/visits/${v.id}/confirm`, {}, p.token);
  }
  const { offsetMs } = await call('POST', '/demo/clock', { to: { date: addDays(ref, 6), min: 18 * 60 + 30 } });
  return { ref, next, carmen, people, offsetMs };
}
