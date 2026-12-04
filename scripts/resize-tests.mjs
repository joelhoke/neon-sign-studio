import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import sharp from 'sharp';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 } });
const button = (name) => page.getByRole('button', { name, exact: true });
async function snapshot() {
  await page.getByText('Saved on this device', { exact: true }).waitFor();
  return page.evaluate(async () => {
    const { listProjects } = await import('/src/core/storage.ts');
    const { bounds } = await import('/src/core/model.ts');
    const doc = (await listProjects()).sort((a, b) => b.updated - a.updated)[0].document;
    return { doc, boxes: Object.fromEntries(doc.nodes.map((n) => [n.id, bounds(n)])) };
  });
}
async function drag(corner, dx, dy) {
  const box = await page.locator(`[data-resize-corner="${corner}"]`).boundingBox();
  assert(box && Math.abs(box.width - 28) < 1);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + dx, box.y + box.height / 2 + dy, { steps: 10 });
  await page.mouse.up();
}
try {
  await page.goto('http://127.0.0.1:5173/');
  const initial = await snapshot();
  const id = initial.doc.nodes.find((n) => n.kind === 'text').id;
  for (const [corner, x, y, dx, dy] of [
    ['top-left', 1, 1, -30, -20],
    ['top-right', 0, 1, 30, -20],
    ['bottom-left', 1, 0, -30, 20],
    ['bottom-right', 0, 0, 30, 20],
  ]) {
    await drag(corner, dx, dy);
    const next = await snapshot(),
      a = initial.boxes[id],
      b = next.boxes[id];
    assert(b.width > a.width);
    assert(Math.abs(a.x + a.width * x - (b.x + b.width * x)) < 0.01);
    assert(Math.abs(a.y + a.height * y - (b.y + b.height * y)) < 0.01);
    assert(Math.abs(a.width / a.height - b.width / b.height) < 0.001);
    await button('Undo (⌘Z)').click();
    const restored = await snapshot();
    assert.deepEqual(restored.doc.nodes, initial.doc.nodes);
  }
  console.log(
    'PASS: All four text corners preserve proportions and anchor the opposite corner; one-step undo',
  );
  for (let i = 0; i < 3; i++) await button('Zoom in').click();
  const zoomed = await page.locator('[data-resize-corner="bottom-right"]').boundingBox();
  assert(Math.abs(zoomed.width - 28) < 1);
  for (let i = 0; i < 3; i++) await button('Zoom out').click();
  await button('Lower arc').click();
  const arcBefore = await snapshot();
  await drag('bottom-right', 30, 25);
  const arcAfter = await snapshot();
  const arcId = arcBefore.doc.nodes.find((n) => n.name === 'Lower arc').id;
  assert(arcAfter.boxes[arcId].width > arcBefore.boxes[arcId].width);
  await button('Undo (⌘Z)').click();
  await snapshot();
  console.log('PASS: Path resize and constant-size grab areas across zoom levels');
  const png = await sharp({ create: { width: 40, height: 30, channels: 4, background: '#ff9c55' } })
    .png()
    .toBuffer();
  await page
    .locator('input[type=file][accept="image/png,image/jpeg,image/webp"]')
    .setInputFiles({ name: 'resize-reference.png', mimeType: 'image/png', buffer: png });
  await button('resize-reference.png').waitFor();
  const refBefore = await snapshot();
  const ref = refBefore.doc.nodes.find((n) => n.kind === 'reference');
  await drag('bottom-right', -25, -20);
  const refAfter = await snapshot();
  assert(refAfter.boxes[ref.id].width < refBefore.boxes[ref.id].width);
  await button('Undo (⌘Z)').click();
  await snapshot();
  await button('Lock resize-reference.png').click();
  assert.equal(await page.locator('[data-resize-corner]').count(), 0);
  await button('Unlock resize-reference.png').click();
  await snapshot();
  console.log('PASS: Reference-image shrinking and locked-object protection');
  const beforeCancel = await snapshot(),
    h = await page.locator('[data-resize-corner="bottom-right"]').boundingBox();
  await page.mouse.move(h.x + h.width / 2, h.y + h.height / 2);
  await page.mouse.down();
  await page.mouse.move(h.x + 60, h.y + 60, { steps: 6 });
  await page.keyboard.press('Escape');
  await page.mouse.up();
  const canceled = await snapshot();
  assert.deepEqual(canceled.doc.nodes, beforeCancel.doc.nodes);
  console.log('PASS: Escape cancels resizing without changing the object');
  await page.screenshot({ path: 'qa/resize-handles.png', fullPage: true });
} finally {
  await browser.close();
}
