import { chromium } from 'playwright';
const browser = await chromium.launch({
  channel: 'chrome',
  headless: true,
  args: ['--no-sandbox'],
});
const page = await browser.newPage({
  viewport: { width: 1680, height: 1080 },
  deviceScaleFactor: 1,
});
page.on('pageerror', (e) => console.error('PAGE ERROR', e.message));
page.on('console', (m) => {
  if (m.type() === 'error') console.error(m.text());
});
await page.goto('http://127.0.0.1:5173/');
await page.waitForTimeout(3500);
await page.screenshot({ path: 'qa/studio.png', fullPage: true });
console.log(await page.locator('body').innerText());
await browser.close();
