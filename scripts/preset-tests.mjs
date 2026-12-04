import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 } });
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const button = (name) => page.getByRole('button', { name, exact: true });
const presets = () =>
  page.evaluate(async () => (await import('/src/core/presets.ts')).listPresets());
async function project() {
  await page.getByText('Saved on this device', { exact: true }).waitFor({ state: 'attached' });
  return page.evaluate(async () =>
    (await import('/src/core/storage.ts')).loadProject(localStorage.getItem('neon-last-project')),
  );
}
try {
  await page.goto('http://127.0.0.1:5173/');
  const initial = await project();
  assert.equal(initial.name, 'After hours');
  assert(
    Math.abs(initial.nodes.find((n) => n.kind === 'text').transform.scaleX - 1.3064618) < 1e-6,
  );
  assert(Math.abs(initial.camera.position[1] - 262.3828611497683) < 1e-6);
  await page.getByLabel('Sign text', { exact: true }).fill('BEAM');
  await page.getByLabel('Sign text', { exact: true }).blur();
  const canvas = await page.getByLabel('Orbitable neon sign preview').boundingBox();
  await page.mouse.move(canvas.x + canvas.width / 2, canvas.y + canvas.height / 2);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width / 2 + 90, canvas.y + canvas.height / 2 + 20, {
    steps: 12,
  });
  await page.mouse.up();
  await button('My presets').click();
  await page.getByLabel('Preset name').fill('Evening beam');
  await button('Save as default').click();
  await button('Use Evening beam as default').waitFor();
  const saved = (await presets())[0];
  assert(
    saved.isDefault && saved.document.nodes.find((n) => n.kind === 'text').text.value === 'BEAM',
  );
  assert.notDeepEqual(
    saved.document.camera.position,
    initial.camera.position,
    'Capture live orbit, not stale document camera',
  );
  await page.screenshot({ path: 'qa/presets-desktop.png' });
  await button('Close dialog').click();
  await page.getByLabel('Starting point').selectOption('blank');
  await page.getByLabel('Starting point').selectOption('saved:' + saved.id);
  const applied = await project();
  assert.equal(applied.id, initial.id);
  assert.equal(applied.nodes.find((n) => n.kind === 'text').text.value, 'BEAM');
  assert.deepEqual(applied.camera, saved.document.camera);
  await button('Undo (⌘Z)').click();
  assert.equal(await page.locator('.layer').count(), 0);
  await button('Redo (⇧⌘Z)').click();
  assert.equal(await page.locator('.layer').count(), 3);
  await button('My projects').click();
  await button('New project').click();
  const created = await project();
  assert.notEqual(created.id, initial.id);
  assert.equal(created.name, 'Evening beam');
  await page.getByLabel('Starting point').selectOption('blank');
  await button('Reset scene').click();
  assert.equal((await project()).name, 'Evening beam');
  await page.getByRole('button', { name: 'BEAM', exact: true }).click();
  await page.getByLabel('Sign text', { exact: true }).fill('LATER');
  await page.getByLabel('Sign text', { exact: true }).blur();
  await project();
  await page.reload();
  assert.equal((await project()).nodes.find((n) => n.kind === 'text').text.value, 'LATER');
  assert.equal(
    (await presets())[0].document.nodes.find((n) => n.kind === 'text').text.value,
    'BEAM',
  );
  console.log(
    'PASS: captured OPEN default, snapshot isolation, camera, preset apply undo/redo, new/reset, reload persistence',
  );
  await button('My presets').click();
  await page.getByLabel('Preset name').fill('Storage failure');
  await page.evaluate(() => {
    window.originalPut = IDBObjectStore.prototype.put;
    IDBObjectStore.prototype.put = function () {
      throw new DOMException('Full', 'QuotaExceededError');
    };
  });
  await button('Save preset').click();
  await page.getByRole('status').filter({ hasText: 'Full' }).waitFor();
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = window.originalPut;
  });
  assert.equal((await presets()).length, 1);
  await button('Use built-in OPEN as default').click();
  await page.getByText('Built-in OPEN restored as your default.', { exact: true }).waitFor();
  assert(!(await presets()).some((p) => p.isDefault));
  await button('Use Evening beam as default').click();
  await page.getByText('Default preset updated.', { exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await page.screenshot({ path: 'qa/presets-mobile.png' });
  const dialog = page.getByRole('dialog', { name: 'My presets' });
  assert(await dialog.isVisible());
  await button('Delete preset Evening beam').click();
  await page
    .getByText('Preset deleted. New projects use the built-in OPEN scene.', { exact: true })
    .waitFor();
  assert.equal((await presets()).length, 0);
  await button('Close dialog').click();
  await button('Reset scene').click();
  assert.equal((await project()).name, 'After hours');
  assert.deepEqual(errors, []);
  console.log('PASS: storage failure recovery, default changes/deletion, mobile controls');
} finally {
  await browser.close();
}
