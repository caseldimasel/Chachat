// Prepara la versión web estática (sin servidor) en dist/ para publicarla en un hosting con HTTPS
// (GitHub Pages, Netlify, Cloudflare Pages…). Uso: node scripts/build-web.mjs [--dominio chachat.es]
// También lee el dominio de la variable CHACHAT_DOMAIN. Con dominio, crea el archivo CNAME de GitHub Pages.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Con CHACHAT_DIST construye en esa carpeta, que tiene que ser nueva: ahí no se borra nada.
const other = process.env.CHACHAT_DIST ? path.resolve(process.env.CHACHAT_DIST) : null;
const out = other || path.join(root, 'dist');
if (other && fs.existsSync(other)) { console.error(`${other} ya existe: elige una carpeta nueva`); process.exit(1); }
const arg = process.argv.indexOf('--dominio');
const domain = (arg > 0 ? process.argv[arg + 1] : process.env.CHACHAT_DOMAIN || '').trim().toLowerCase();
if (domain && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) { console.error(`Dominio no válido: ${domain}`); process.exit(1); }

if (!other) fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
// Interfaz: todo public/ salvo lo que solo sirve a la versión con servidor.
const skip = new Set(['index.html', 'sw.js', 'manifest.webmanifest', '_headers']);
fs.cpSync(path.join(root, 'public'), path.join(out, 'public'), { recursive: true, filter: (src) => !(path.dirname(src) === path.join(root, 'public') && skip.has(path.basename(src))) });
// Lógica del servidor que se ejecuta en la página (módulos sin dependencias de Node).
// Se siguen los import relativos desde server/api.js: así no se olvida ningún módulo nuevo.
fs.mkdirSync(path.join(out, 'server'));
const importsOf = (file) => [...fs.readFileSync(file, 'utf8').matchAll(/^\s*(?:import|export)\b[^'"\n]*?from\s+['"](\.[^'"]+)['"]/gm)].map((m) => path.resolve(path.dirname(file), m[1]));
const seen = new Set();
const trace = (file) => {
  if (seen.has(file) || !file.startsWith(path.join(root, 'server'))) return;
  seen.add(file);
  if (/from\s+['"]node:/.test(fs.readFileSync(file, 'utf8'))) { console.error(`${path.relative(root, file)} usa módulos de Node y no puede ir en la versión web`); process.exit(1); }
  fs.mkdirSync(path.dirname(path.join(out, path.relative(root, file))), { recursive: true });
  fs.copyFileSync(file, path.join(out, path.relative(root, file)));
  importsOf(file).forEach(trace);
};
trace(path.join(root, 'server', 'api.js'));
// Comprobación: todo import relativo de la versión web apunta a un archivo que existe en dist/.
const allJs = [];
const walkJs = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walkJs(p) : p.endsWith('.js') && allJs.push(p); } };
walkJs(out);
const missing = allJs.flatMap((f) => importsOf(f).filter((t) => !fs.existsSync(t)).map((t) => `${path.relative(out, f)} → ${path.relative(out, t)}`));
if (missing.length) { console.error('Faltan módulos en dist/:\n' + missing.join('\n')); process.exit(1); }
// Página de entrada con manifiesto y service worker (instalable como app).
let html = fs.readFileSync(path.join(root, 'web', 'index.html'), 'utf8');
html = html.replace('<script>window.CHACHAT_LOCAL = true;</script>', '<link rel="manifest" href="manifest.webmanifest" />\n  <script>window.CHACHAT_LOCAL = true; window.CHACHAT_PWA = true;</script>');
// La entrada con el logo se escribe una sola vez, en public/index.html.
const entry = fs.readFileSync(path.join(root, 'public', 'index.html'), 'utf8').match(/<div id="intro"[\s\S]*?<\/svg><\/div>/)?.[0];
if (!entry || !html.includes('<!-- entrada -->')) { console.error('Falta la entrada con el logo'); process.exit(1); }
html = html.replace('<!-- entrada -->', entry.replaceAll('href="/marca/', 'href="public/marca/'));
if (!html.includes('CHACHAT_PWA')) { console.error('No se encontró el marcador CHACHAT_LOCAL en web/index.html'); process.exit(1); }
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.copyFileSync(path.join(root, 'web', 'manifest.webmanifest'), path.join(out, 'manifest.webmanifest'));
// Service worker con todos los archivos de la app y una versión que cambia con su contenido.
const files = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); } };
walk(out);
const rel = files.map((p) => './' + path.relative(out, p).split(path.sep).join('/')).sort();
const hash = createHash('sha256'); for (const p of files.sort()) hash.update(path.relative(out, p)).update(fs.readFileSync(p));
let sw = fs.readFileSync(path.join(root, 'web', 'sw.js'), 'utf8');
sw = sw.replace("const CACHE = 'chachat-web-dev';", `const CACHE = 'chachat-web-${hash.digest('hex').slice(0, 10)}';`).replace("const SHELL = ['./', './index.html'];", `const SHELL = ${JSON.stringify(['./', ...rel])};`);
if (sw.includes('chachat-web-dev')) { console.error('No se pudo preparar web/sw.js'); process.exit(1); }
fs.writeFileSync(path.join(out, 'sw.js'), sw);
fs.writeFileSync(path.join(out, '.nojekyll'), '');
if (domain) fs.writeFileSync(path.join(out, 'CNAME'), domain + '\n');
const count = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(d, e.name)) : 1), 0);
console.log(`dist/ listo: ${count(out)} archivos${domain ? ` · dominio ${domain}` : ''}`);
