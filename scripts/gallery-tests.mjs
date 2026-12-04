import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const base = 'http://127.0.0.1:8788';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  reducedMotion: 'reduce',
  colorScheme: 'dark',
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto(base + '/gallery/neon-sign');
  await page.locator('[data-render-state="ready"]').waitFor({ timeout: 45000 });
  await page.getByRole('link', { name: 'Open full studio', exact: true }).waitFor();
  console.log('PASS: Gallery preview loads shared engine and prepares handoff');
  const optionCount = async () =>
    (await page.getByRole('group', { name: 'Selected tube', exact: true }).count())
      ? page.getByRole('group', { name: 'Selected tube', exact: true }).getByRole('button').count()
      : (await page.getByRole('combobox', { name: 'Selected tube' }).locator('option').count()) - 1;
  const before = await optionCount();
  const canvas = page.locator('[data-render-state] canvas'),
    b = await canvas.boundingBox();
  await page.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.75);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.5, b.y + b.height * 0.85, { steps: 12 });
  await page.mouse.move(b.x + b.width * 0.75, b.y + b.height * 0.75, { steps: 12 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  assert.equal(await optionCount(), before + 1);
  await page.getByRole('button', { name: 'Undo', exact: true }).click();
  assert.equal(await optionCount(), before);
  console.log('PASS: Quick drawing and shared undo');
  await page.getByLabel('Your text', { exact: true }).fill('NIGHT');
  await page.getByLabel('Your text', { exact: true }).blur();
  await page.getByRole('link', { name: 'Open full studio', exact: true }).waitFor();
  const href = await page
    .getByRole('link', { name: 'Open full studio', exact: true })
    .getAttribute('href');
  const studio = await context.newPage();
  await studio.goto(base + href);
  await studio.getByText('Saved on this device', { exact: true }).waitFor();
  assert.equal(await studio.getByLabel('Sign text', { exact: true }).inputValue(), 'NIGHT');
  await studio.screenshot({ path: 'qa/gallery-studio.png', fullPage: true });
  console.log('PASS: Gallery design arrives intact in full studio');
  await studio.close();
  await page.getByRole('button', { name: 'Reset', exact: true }).click();
  await page.locator('[data-render-state="ready"]').waitFor();
  await page.getByRole('button', { name: 'Fine-tune the glow' }).count();
  await page.locator('summary').filter({ hasText: 'Fine-tune the glow' }).click();
  const bg = page
    .getByRole('group', { name: 'Background', exact: true })
    .locator('input[type=color]');
  const dark = await bg.inputValue();
  await page.emulateMedia({ colorScheme: 'light' });
  await page.waitForTimeout(300);
  assert.notEqual(await bg.inputValue(), dark);
  await bg.fill('#456789');
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.waitForTimeout(300);
  assert.equal(await bg.inputValue(), '#456789');
  console.log('PASS: Theme follows system until the visitor chooses a background');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(base + '/gallery/neon-sign');
  await page.locator('[data-render-state="ready"]').waitFor({ timeout: 45000 });
  assert(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await page.screenshot({ path: 'qa/gallery-mobile.png', fullPage: true });
  console.log('PASS: Mobile gallery controls and reduced motion');
  await page.setViewportSize({ width: 1440, height: 1000 });
  await page.goto(base + '/gallery');
  await page.waitForTimeout(1200);
  console.log(
    (await page.locator('button,a').filter({ hasText: 'Neon Sign' }).allTextContents()).slice(0, 4),
  );
  await page.screenshot({ path: 'qa/gallery-index.png' });
  if (await page.getByRole('button', { name: 'Grid view', exact: true }).count()) await page.getByRole('button', { name: 'Grid view', exact: true }).click();
  const tile = page
    .getByRole('list', { name: 'All gallery works', exact: true })
    .locator('a[href="/gallery/neon-sign"]');
  await tile.click();
  const dialog = page.getByRole('dialog', { name: 'Neon Sign', exact: true });
  const frame = dialog.locator('iframe').contentFrame();
  await frame.locator('[data-render-state="ready"]').waitFor({ timeout: 45000 });
  await frame.getByRole('link', { name: 'Open full studio', exact: true }).waitFor();
  await frame.getByLabel('Your text', { exact: true }).fill('DIALOG');
  await dialog.getByRole('button', { name: 'Close preview', exact: true }).click();
  assert(await tile.evaluate((e) => e === document.activeElement));
  console.log('PASS: Gallery dialog edits and returns focus to the card');
  await page.goto(base + '/');
  const carousel = page.getByRole('region', { name: 'Gallery projects', exact: true });
  const card = carousel.locator('a[href="/gallery/neon-sign"]').first();
  await card.scrollIntoViewIfNeeded();
  await card.click();
  const homeDialog = page.getByRole('dialog', { name: 'Neon Sign', exact: true });
  await homeDialog
    .locator('iframe')
    .contentFrame()
    .locator('[data-render-state="ready"]')
    .waitFor({ timeout: 45000 });
  await homeDialog.getByRole('button', { name: 'Close preview', exact: true }).click();
  assert(await card.evaluate((e) => e === document.activeElement));
  console.log('PASS: Homepage carousel opens the playground and restores focus');
  console.log('ERRORS', JSON.stringify(errors));
  assert.deepEqual(errors, []);
} catch (error) {
  await page.screenshot({ path: 'qa/gallery-failure.png', fullPage: true });
  console.error((await page.locator('body').innerText()).slice(-5000));
  throw error;
} finally {
  await browser.close();
}
