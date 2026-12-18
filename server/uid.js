// Identificadores únicos (módulo puro: lo usan el servidor y la versión en el navegador).
let counter = Date.now() % 100000;
export function uid(prefix) {
  counter += 1;
  return `${prefix}_${counter.toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}
