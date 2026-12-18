// Ejecuta pasos de UI y vuelca texto/errores. Uso: node scripts/_probe.mjs steps.json
import { createRequire } from 'node:module';
import fs from 'node:fs';
const { chromium } = createRequire(import.meta.url)('playwright');
const base = process.env.BASE || 'http://localhost:3311';
const steps = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
const page = await ctx.newPage();
page.on('pageerror', (e) => console.log('!! pageerror', e.message));
page.on('console', (m) => { if (m.type() === 'error') console.log('!! console', m.text()); });
page.on('dialog', (d) => d.accept(d.type() === 'prompt' ? 'Motivo de prueba suficiente' : undefined));
let n = 0;
for (const s of steps) {
  try {
    if (s.goto) await page.goto(base + s.goto);
    if (s.click) await page.locator(s.click).first().click({ timeout: 4000 });
    if (s.text) await page.getByText(s.text, { exact: !!s.exact }).first().click({ timeout: 4000 });
    if (s.role) await page.getByRole(s.role[0], { name: s.role[1], exact: !!s.exact }).first().click({ timeout: 4000 });
    if (s.fill) await page.locator(s.fill[0]).first().fill(s.fill[1]);
    if (s.select) await page.locator(s.select[0]).first().selectOption(s.select[1]);
    if (s.press) await page.keyboard.press(s.press);
    if (s.eval) console.log('eval:', await page.evaluate(s.eval));
    await page.waitForTimeout(s.wait || 600);
    if (s.shot) await page.screenshot({ path: `/tmp/claude-0/s/317328074223/scratchpad/s/${s.shot}.png`, fullPage: !!s.full });
    if (s.dump) console.log(`--- [${n}] ${page.url().replace(base, '')}\n` + (await page.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ').slice(0, s.dump === true ? 700 : s.dump));
  } catch (e) { console.log(`XX step ${n} ${JSON.stringify(s)}: ${e.message.split('\n')[0]}`); console.log((await page.evaluate(() => document.body.innerText)).replace(/\n+/g, ' | ').slice(0, 500)); break; }
  n++;
}
await b.close();
