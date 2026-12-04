import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const button = (name) => page.getByRole('button', { name, exact: true });
const input = page.getByRole('textbox', { name: 'Edit text on canvas', exact: true });
const sidebar = page.getByRole('textbox', { name: 'Sign text', exact: true });
async function document() {
  await page.getByText('Saved on this device', { exact: true }).waitFor();
  return page.evaluate(async () => {
    const { loadProject } = await import('/src/core/storage.ts');
    return loadProject(localStorage.getItem('neon-last-project'));
  });
}
try {
  await fs.mkdir('qa', { recursive: true });
  await page.goto('http://127.0.0.1:5173/');
  const original = (await document()).nodes.find((n) => n.kind === 'text');
  const target = page.locator(`[data-object-id="${original.id}"]`);
  await target.dblclick();
  assert.equal(await input.inputValue(), 'OPEN');
  assert(await input.evaluate((e) => e === window.document.activeElement));
  await input.fill('GLOW');
  await input.press('End');
  await input.press('Enter');
  await input.pressSequentially('NIGHT');
  assert.equal(await sidebar.inputValue(), 'GLOW\nNIGHT');
  const live = (await document()).nodes.find((n) => n.id === original.id);
  assert.equal(live.text.value, 'GLOW\nNIGHT');
  assert.notDeepEqual(live.paths, original.paths);
  await input.press('Control+Enter');
  assert.equal(await input.count(), 0);
  await button('Undo (⌘Z)').click();
  assert.equal(await sidebar.inputValue(), 'OPEN');
  await button('Redo (⇧⌘Z)').click();
  assert.equal(await sidebar.inputValue(), 'GLOW\nNIGHT');
  console.log('PASS: Canvas typing, multiline, live contours/sidebar, single-step undo/redo');
  await target.dblclick();
  await input.fill('CANCEL THIS');
  await input.press('Escape');
  assert.equal(await sidebar.inputValue(), 'GLOW\nNIGHT');
  await button('Undo (⌘Z)').click();
  assert.equal(await sidebar.inputValue(), 'OPEN');
  console.log('PASS: Escape restores the original text without adding an undo step');
  await target.dblclick();
  await input.fill('AFTER HOURS');
  await sidebar.click();
  assert.equal(await input.count(), 0);
  assert.equal(await sidebar.inputValue(), 'AFTER HOURS');
  await sidebar.fill('OPEN');
  await button('Select').click();
  await button('Lock OPEN').click();
  await target.dblclick();
  assert.equal(await input.count(), 0);
  await button('Unlock OPEN').click();
  console.log('PASS: Blur commits, sidebar still edits, locked text cannot be edited');
  await button('Preview').click();
  await page.getByRole('button', { name: /^Add text/ }).click();
  assert(await input.evaluate((e) => e === window.document.activeElement));
  assert.equal(await input.inputValue(), 'Your words');
  await input.pressSequentially('vdaplorh');
  assert.equal(await input.inputValue(), 'vdaplorh');
  assert.equal(await sidebar.inputValue(), 'vdaplorh');
  await input.press('Meta+Enter');
  assert.equal(await input.count(), 0);
  console.log(
    'PASS: Add text reveals canvas and selects placeholder; tool shortcuts do not interrupt typing',
  );
  await page.getByText('Position & shape', { exact: true }).click();
  await page.getByLabel('rotation', { exact: true }).fill('18');
  await page.getByLabel('rotation', { exact: true }).press('Tab');
  await button('Zoom in').click();
  const added = (await document()).nodes.at(-1);
  await page.locator(`[data-object-id="${added.id}"]`).dblclick();
  const transform = await input.locator('..').locator('..').getAttribute('transform');
  assert(transform.includes('rotate(18)'));
  await page.screenshot({ path: 'qa/canvas-text-editing.png', fullPage: true });
  await input.fill('');
  await input.press('Control+Enter');
  await page.locator(`[data-object-id="${added.id}"]`).dblclick();
  assert.equal(await input.inputValue(), '');
  await input.fill('OPEN LATE');
  await input.press('Control+Enter');
  await document();
  await page.reload();
  assert((await document()).nodes.some((n) => n.text?.value === 'OPEN LATE'));
  assert.equal(await input.count(), 0);
  assert.deepEqual(errors, []);
  console.log(
    'PASS: Rotated/zoomed text, empty-text recovery, reload persistence, no runtime errors',
  );
} catch (e) {
  await page.screenshot({ path: 'qa/canvas-text-failure.png', fullPage: true });
  throw e;
} finally {
  await browser.close();
}
