// Identificadores únicos (módulo puro: lo usan el servidor, la nube y la versión en el navegador).
// Llevan la hora: aunque el servidor se reinicie muchas veces al día, no se repiten.
let counter = 0;
export function uid(prefix) {
  counter = (counter + 1) % 1296;
  return `${prefix}_${(Date.now() - 1.7e12).toString(36)}${counter.toString(36).padStart(2, '0')}${Math.random().toString(36).slice(2, 6).padEnd(4, '0')}`;
}
