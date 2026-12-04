import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
  const page = await context.newPage();
  await page.goto('http://127.0.0.1:5173/');
  await page.getByText('Saved on this device', { exact: true }).waitFor();
  await page
    .locator('input[type=file][accept=".svg,image/svg+xml"]')
    .setInputFiles({
      name: 'broken.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from('<svg><path'),
    });
  await page.getByRole('status').filter({ hasText: 'not a valid SVG' }).waitFor();
  assert.equal(await page.locator('.layer').count(), 3);
  console.log('PASS: Malformed SVG leaves the document intact');
  await page
    .locator('input[type=file][accept=".json,.neon.json"]')
    .setInputFiles({
      name: 'bad.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"version":99}'),
    });
  await page.getByRole('status').filter({ hasText: 'not a supported' }).waitFor();
  assert.equal(await page.locator('.layer').count(), 3);
  console.log('PASS: Unsupported project leaves current work intact');
  await page.evaluate(() =>
    document
      .querySelector('.preview-surface canvas')
      .dispatchEvent(new Event('webglcontextlost', { cancelable: true })),
  );
  await page.getByRole('alert').filter({ hasText: 'graphics connection' }).waitFor();
  await page.getByLabel('Sign text', { exact: true }).fill('STILL EDITABLE');
  await page.getByLabel('Typeface').focus();
  await page.getByText('Saved on this device', { exact: true }).waitFor();
  console.log('PASS: WebGL failure keeps 2D editing and autosave available');
  await context.close();
  const denied = await browser.newContext();
  await denied.addInitScript(() => {
    Object.defineProperty(window, 'indexedDB', {
      get() {
        throw new Error('Storage denied for test');
      },
    });
  });
  const p = await denied.newPage();
  await p.goto('http://127.0.0.1:5173/');
  await p.getByRole('status').filter({ hasText: 'Storage denied' }).waitFor();
  await p.getByLabel('Sign text', { exact: true }).fill('LOCAL');
  await p.getByRole('button', { name: 'Export sign', exact: true }).click();
  const downloading = p.waitForEvent('download');
  await p.getByRole('button', { name: 'Complete project' }).click();
  await downloading;
  console.log('PASS: Storage failure still permits project download');
  await denied.close();
} finally {
  await browser.close();
}
