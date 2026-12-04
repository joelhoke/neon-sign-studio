import { chromium } from 'playwright';
import assert from 'node:assert/strict';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({ viewport: { width: 1680, height: 1050 } });
async function saved() {
  await page.getByText('Saved on this device', { exact: true }).waitFor();
  return page.evaluate(async () => {
    const storage = await import('/src/core/storage.ts');
    const docs = await storage.listProjects();
    return docs.sort((a, b) => b.updated - a.updated)[0].document;
  });
}
try {
  await page.goto('http://127.0.0.1:5173/');
  const initial = await saved();
  const original = initial.nodes.find((n) => n.kind === 'text');
  const handle = page.locator('.design-svg rect[pointer-events="all"]').first();
  let b = await handle.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x - 35, b.y - 30, { steps: 10 });
  await page.mouse.up();
  let doc = await saved();
  assert.notEqual(
    doc.nodes.find((n) => n.id === original.id).transform.scaleX,
    original.transform.scaleX,
  );
  await page.getByRole('button', { name: 'Undo (⌘Z)', exact: true }).click();
  doc = await saved();
  assert.equal(
    doc.nodes.find((n) => n.id === original.id).transform.scaleX,
    original.transform.scaleX,
  );
  console.log('PASS: Canvas scale handle and undo');
  const rotation = page.locator('.design-svg circle[pointer-events="all"]').first();
  b = await rotation.boundingBox();
  await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + 50, b.y + 30, { steps: 10 });
  await page.mouse.up();
  doc = await saved();
  assert(Math.abs(doc.nodes.find((n) => n.id === original.id).transform.rotation) > 1);
  await page.getByRole('button', { name: 'Undo (⌘Z)', exact: true }).click();
  console.log('PASS: Canvas rotation handle');
  await page
    .getByRole('button', { name: 'Lower arc', exact: true })
    .click({ modifiers: ['Shift'] });
  await page.getByRole('button', { name: 'Group', exact: true }).click();
  doc = await saved();
  const group = doc.nodes.find((n) => n.id === original.id).groupId;
  assert(group);
  assert.equal(doc.nodes.filter((n) => n.groupId === group).length, 2);
  await page.getByRole('button', { name: 'Align centers X', exact: true }).click();
  await saved();
  await page.getByRole('button', { name: 'Ungroup', exact: true }).click();
  doc = await saved();
  assert(!doc.nodes.some((n) => n.groupId === group));
  console.log('PASS: Multi-select, group, alignment, and ungroup');
  await page.getByRole('button', { name: 'Pen', exact: true }).click();
  const canvas = page.getByRole('application', { name: 'Design canvas' });
  const r = await canvas.boundingBox();
  await page.mouse.click(r.x + r.width * 0.3, r.y + r.height * 0.4);
  await page.mouse.move(r.x + r.width * 0.5, r.y + r.height * 0.45);
  await page.mouse.down();
  await page.mouse.move(r.x + r.width * 0.55, r.y + r.height * 0.4, { steps: 5 });
  await page.mouse.up();
  await page.mouse.click(r.x + r.width * 0.7, r.y + r.height * 0.5);
  await page.getByRole('button', { name: 'Finish path', exact: true }).click();
  doc = await saved();
  const pen = doc.nodes.find((n) => n.name === 'Pen path');
  assert(pen.paths[0].anchors.length >= 3);
  assert(pen.paths[0].anchors.some((a) => a.out));
  console.log('PASS: Pen tool creates editable Bézier curves');
} catch (e) {
  await page.screenshot({ path: 'qa/editor-failure.png', fullPage: true });
  throw e;
} finally {
  await browser.close();
}
