import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = 'http://localhost:3311';
const [user, mode, ...paths] = process.argv.slice(2);
const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(`[pageerror ${page.url()}] ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errs.push(`[console ${page.url()}] ${m.text()}`); });
const tok = (await (await fetch(base + '/api/demo/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ userId: user, mode }) })).json()).token;
await page.goto(base + '/'); await page.evaluate((t) => localStorage.setItem('ch.token', JSON.stringify(t)), tok);
for (const p of paths) {
  await page.goto(base + p); await page.waitForTimeout(700);
  const h = await page.evaluate(() => (document.querySelector('main')?.innerText || '').slice(0, 130).replace(/\s+/g, ' '));
  console.log(p, '→', h);
}
console.log(errs.join('\n'));
await b.close();
