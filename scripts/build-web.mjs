// Prepara la versión web estática (sin servidor) en dist/ para publicarla en un hosting con HTTPS
// (GitHub Pages, Netlify, Cloudflare Pages…). Uso: node scripts/build-web.mjs [--dominio chachat.es]
// También lee el dominio de la variable CHACHAT_DOMAIN. Con dominio, crea el archivo CNAME de GitHub Pages.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'dist');
const arg = process.argv.indexOf('--dominio');
const domain = (arg > 0 ? process.argv[arg + 1] : process.env.CHACHAT_DOMAIN || '').trim().toLowerCase();
if (domain && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(domain)) { console.error(`Dominio no válido: ${domain}`); process.exit(1); }

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });
// Interfaz: todo public/ salvo lo que solo sirve a la versión con servidor.
const skip = new Set(['index.html', 'sw.js', 'manifest.webmanifest']);
fs.cpSync(path.join(root, 'public'), path.join(out, 'public'), { recursive: true, filter: (src) => !(path.dirname(src) === path.join(root, 'public') && skip.has(path.basename(src))) });
// Lógica del servidor que se ejecuta en la página (módulos sin dependencias de Node).
fs.mkdirSync(path.join(out, 'server'));
for (const f of ['api', 'availability', 'seed', 'pdf', 'uid', 'bytes']) fs.copyFileSync(path.join(root, 'server', `${f}.js`), path.join(out, 'server', `${f}.js`));
// Página de entrada con manifiesto y service worker (instalable como app).
let html = fs.readFileSync(path.join(root, 'web', 'index.html'), 'utf8');
html = html.replace('<script>window.CHACHAT_LOCAL = true;</script>', '<link rel="manifest" href="manifest.webmanifest" />\n  <script>window.CHACHAT_LOCAL = true; window.CHACHAT_PWA = true;</script>');
if (!html.includes('CHACHAT_PWA')) { console.error('No se encontró el marcador CHACHAT_LOCAL en web/index.html'); process.exit(1); }
fs.writeFileSync(path.join(out, 'index.html'), html);
fs.copyFileSync(path.join(root, 'web', 'manifest.webmanifest'), path.join(out, 'manifest.webmanifest'));
// Service worker con todos los archivos de la app y una versión que cambia con su contenido.
const files = [];
const walk = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); e.isDirectory() ? walk(p) : files.push(p); } };
walk(out);
const rel = files.map((p) => './' + path.relative(out, p).split(path.sep).join('/')).sort();
const hash = createHash('sha256'); for (const p of files.sort()) hash.update(p).update(fs.readFileSync(p));
let sw = fs.readFileSync(path.join(root, 'web', 'sw.js'), 'utf8');
sw = sw.replace("const CACHE = 'chachat-web-dev';", `const CACHE = 'chachat-web-${hash.digest('hex').slice(0, 10)}';`).replace("const SHELL = ['./', './index.html'];", `const SHELL = ${JSON.stringify(['./', ...rel])};`);
if (sw.includes('chachat-web-dev')) { console.error('No se pudo preparar web/sw.js'); process.exit(1); }
fs.writeFileSync(path.join(out, 'sw.js'), sw);
fs.writeFileSync(path.join(out, '.nojekyll'), '');
if (domain) fs.writeFileSync(path.join(out, 'CNAME'), domain + '\n');
const count = (d) => fs.readdirSync(d, { withFileTypes: true }).reduce((n, e) => n + (e.isDirectory() ? count(path.join(d, e.name)) : 1), 0);
console.log(`dist/ listo: ${count(out)} archivos${domain ? ` · dominio ${domain}` : ''}`);
