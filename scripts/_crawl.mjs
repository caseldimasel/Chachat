import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = 'http://localhost:3311';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
const errs = [];
page.on('pageerror', (e) => errs.push(`[pageerror ${page.url()}] ${e.message}`));
page.on('console', (m) => { if (m.type() === 'error') errs.push(`[console ${page.url()}] ${m.text()}`); });
const paths = process.argv.slice(2);
for (const p of paths) {
  await page.goto(base + p); await page.waitForTimeout(700);
  const h = await page.evaluate(() => (document.querySelector('main')?.innerText || document.body.innerText).slice(0, 160).replace(/\s+/g, ' '));
  console.log(p, '→', h);
}
console.log(errs.join('\n'));
await b.close();
