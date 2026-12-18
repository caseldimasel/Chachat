import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = 'http://localhost:3311';
const [, , out, ...paths] = process.argv;
const b = await chromium.launch();
const page = await (await b.newContext({ viewport: { width: 390, height: 844 } })).newPage();
page.on('pageerror', (e) => console.log('pageerror', e.message));
let i = 0;
for (const p of paths) { await page.goto(base + p); await page.waitForTimeout(800); await page.screenshot({ path: `${out}/${i++}.png`, fullPage: p.includes('#full') }); }
await b.close();
