import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 320, height: 800 } })).newPage();
const tok = (await (await fetch('http://localhost:3311/api/demo/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{"userId":"u_marina"}' })).json()).token;
await page.goto('http://localhost:3311/'); await page.evaluate((t) => localStorage.setItem('ch.token', JSON.stringify(t)), tok);
for (const p of process.argv.slice(2)) {
  await page.goto('http://localhost:3311' + p); await page.waitForTimeout(800);
  console.log(p, await page.evaluate(() => { const W = document.documentElement.clientWidth; return [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > W + 0.5).slice(0, 6).map((e) => `${e.tagName}.${e.className?.baseVal ?? e.className} r=${e.getBoundingClientRect().right.toFixed(1)} "${(e.innerText || '').slice(0, 30)}"`); }));
}
await b.close();
