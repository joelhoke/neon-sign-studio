import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import sharp from 'sharp';
import fs from 'node:fs/promises';

await fs.mkdir('qa', { recursive: true });

const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({ viewport: { width: 1680, height: 1050 } });
// Observe actual scene-start calls without adding test hooks to the app.
await context.route('**/src/core/renderer.ts*', async (route) => {
  const response = await route.fetch();
  const body = await response.text();
  assert(body.includes('powerOn(animate) {'));
  await route.fulfill({
    response,
    body: body.replace(
      'powerOn(animate) {',
      'powerOn(animate) { (window.__ignitions ??= []).push(animate);',
    ),
  });
});
const page = await context.newPage();
const errors = [];
page.on('pageerror', (error) => errors.push(error.message));
const button = (name) => page.getByRole('button', { name, exact: true });
const count = () => page.evaluate(() => window.__ignitions?.length ?? 0);
async function triggered(action) {
  const before = await count();
  await action();
  await page.waitForFunction((n) => window.__ignitions.length > n, before);
  assert.equal(await page.evaluate(() => window.__ignitions.at(-1)), true);
}
try {
  await page.goto('http://127.0.0.1:5173/');
  await page.waitForFunction(() => window.__ignitions?.includes(true));
  await page.getByText('Saved on this device', { exact: true }).waitFor();
  const initial = await count();
  await page.getByLabel('Sign text', { exact: true }).fill('LATE');
  await page.getByLabel('Project name').fill('Ignition test');
  await page.getByLabel('Project name').blur();
  await page.getByText('Saved on this device', { exact: true }).waitFor();
  assert.equal(await count(), initial, 'Ordinary edits must not restart ignition');
  await button('Turn light off').click();
  assert.equal(await button('Turn light on').getAttribute('aria-pressed'), 'false');
  await page.getByLabel('Sign text', { exact: true }).fill('LATER');
  await page.getByLabel('Sign text', { exact: true }).blur();
  assert.equal(await button('Turn light on').count(), 1, 'Editing preserves power off');
  await triggered(() => button('Turn light on').click());
  await button('Turn light off').click();
  await triggered(() => button('Relight sign').click());
  assert.equal(await button('Turn light off').getAttribute('aria-pressed'), 'true');
  assert.equal(await page.getByLabel('Project name').inputValue(), 'Ignition test');
  assert.equal(await page.getByLabel('Sign text', { exact: true }).inputValue(), 'LATER');
  await page.reload();
  await page.waitForFunction(() => window.__ignitions?.includes(true));
  assert.equal(await page.getByLabel('Project name').inputValue(), 'Ignition test');
  await button('My projects').click();
  await triggered(() => button('New project').click());
  await button('My projects').click();
  await triggered(() => page.getByRole('button', { name: /Ignition test.*objects/ }).click());
  await triggered(() => page.getByLabel('Starting point').selectOption('coffee'));
  await triggered(() => button('Reset scene').click());
  await page.getByText('Saved on this device', { exact: true }).waitFor();
  await button('My projects').click();
  // Reopening the current ID must replay too.
  const beforeReopen = await count();
  await triggered(() =>
    page
      .getByRole('button', { name: /After hours.*objects/ })
      .first()
      .click(),
  );
  assert.equal(await count(), beforeReopen + 1, 'Same scene should not remount the preview');
  const imported = {
    name: 'imported.neon.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      await page.evaluate(async () => {
        const { startingDocument } = await import('/src/core/model.ts');
        return JSON.stringify(startingDocument());
      }),
    ),
  };
  await triggered(() => page.locator('input[type="file"]').last().setInputFiles(imported));
  await page.getByText('Project imported as a new local copy.').waitFor();
  assert.equal(await page.evaluate(() => window.__ignitions.at(-1)), true);
  console.log(
    'PASS: landing, restore, new/open/import, same-ID reopen, presets/reset; edits do not retrigger',
  );

  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload();
  await page.waitForFunction(() => window.__ignitions?.length > 0);
  assert((await page.evaluate(() => window.__ignitions)).every((animate) => !animate));
  await button('Turn light off').click();
  await button('Turn light on').click();
  assert.equal(await page.evaluate(() => window.__ignitions.at(-1)), false);
  await button('Turn light off').click();
  await button('Reset scene').click();
  assert.equal(await button('Turn light off').count(), 1, 'New scenes turn the light back on');
  assert.equal(await page.evaluate(() => window.__ignitions.at(-1)), false);
  console.log('PASS: reduced motion skips ignition');

  const captures = await page.evaluate(async () => {
    const { createNeonRenderer } = await import('/src/core/renderer.ts');
    const { startingDocument } = await import('/src/core/model.ts');
    const { loadFonts, regenerateText } = await import('/src/core/importers.ts');
    await loadFonts();
    const doc = startingDocument();
    doc.nodes = doc.nodes.map(regenerateText);
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:640px;height:480px;position:fixed;top:0;left:0';
    document.body.append(canvas);
    const engine = createNeonRenderer(canvas, doc);
    engine.resize(640, 480);
    const before = JSON.stringify(doc);
    const frames = [];
    const capture = (delta, running = true) => {
      engine.render(delta, running);
      frames.push(canvas.toDataURL());
    };
    // Seed just this ignition call so the rendered pulse assertions stay repeatable.
    const { createPowerOnSequence } = await import('/src/core/powerOn.ts');
    const sequence = createPowerOnSequence(() => 0.1);
    const originalRandom = Math.random;
    try {
      Math.random = () => 0.1;
      engine.powerOn(true);
    } finally {
      Math.random = originalRandom;
    }
    let previous = 0;
    const f = sequence.frames;
    for (const time of [
      0,
      f[2][0],
      f[3][0],
      f[4][0],
      f[5][0],
      (f[5][0] + f[6][0]) / 2,
      f[7][0],
      f[8][0],
      1,
    ]) {
      capture(time - previous);
      previous = time;
    }
    engine.powerOn(true);
    capture(0, false); // Pause settles immediately.
    capture(0.2, true); // Resume must not replay a partially completed ignition.
    engine.powerOn(false);
    capture(0);
    engine.powerOn(true);
    capture(0);
    const png = await engine.exportPNG(640, true);
    const exported = await new Promise((resolve) => {
      const reader = new FileReader();
      reader.onload = () => resolve(reader.result);
      reader.readAsDataURL(png);
    });
    capture(0);
    engine.powerOn(true);
    capture(0);
    const glb = await engine.exportGLB();
    const { GLTFLoader } =
      await import('/node_modules/.vite/deps/three_addons_loaders_GLTFLoader__js.js');
    const reopened = await new GLTFLoader().parseAsync(glb, '');
    let litMaterials = 0;
    reopened.scene.traverse((o) => {
      if (o.material?.emissiveIntensity > 1) litMaterials++;
      o.geometry?.dispose();
      o.material?.dispose?.();
    });
    capture(0); // 15: fully lit after export.
    engine.powerOff();
    capture(0); // 16: no emission or wall spill.
    engine.update(doc);
    capture(0, false); // 17: document updates and pause preserve power off.
    capture(2); // 18: staying off is not another ignition sequence.
    await engine.exportPNG(640, false);
    capture(0); // 19: export preserves power off.
    engine.powerOn(false);
    capture(0); // 20: reduced-motion power on is immediately lit.
    const unchanged = JSON.stringify(doc) === before;
    engine.dispose();
    canvas.remove();
    return { frames, exported, litMaterials, unchanged };
  });
  const buffers = captures.frames.map((url) => Buffer.from(url.split(',')[1], 'base64'));
  const light = await Promise.all(
    buffers.map(async (buffer) => {
      const { channels } = await sharp(buffer).stats();
      return channels.slice(0, 3).reduce((sum, c) => sum + c.mean, 0);
    }),
  );
  assert(light[1] > light[0] * 1.5 && light[1] > light[2] * 1.3);
  assert(light[3] > light[2] * 1.5 && light[3] > light[4] * 1.3);
  assert(Math.abs(light[5] - light[4]) < 0.2, 'Dark pause between second and third flickers');
  assert(light[6] > light[5] * 1.5 && light[6] > light[7] * 1.3);
  assert(light[8] > light[7] * 1.3);
  for (const i of [9, 10, 11, 13]) assert(Math.abs(light[i] - light[8]) < 0.2);
  for (const i of [16, 17, 18, 19]) assert(Math.abs(light[i] - light[0]) < 0.2);
  assert(light[15] > light[16] * 1.5 && Math.abs(light[20] - light[15]) < 0.2);
  assert(captures.unchanged && captures.litMaterials > 0);
  const exported = Buffer.from(captures.exported.split(',')[1], 'base64');
  const { channels } = await sharp(exported).stats();
  // Bloom can reach the image edges, but the background must remain transparent.
  assert(channels[3].min < 32 && channels[3].mean < 200);
  assert(channels[0].max > 200);
  await sharp({ create: { width: 1920, height: 1440, channels: 4, background: '#08090d' } })
    .composite(
      buffers
        .slice(0, 9)
        .map((input, i) => ({ input, left: (i % 3) * 640, top: Math.floor(i / 3) * 480 })),
    )
    .png()
    .toFile('qa/power-on-sequence.png');
  assert.deepEqual(errors, []);
  console.log(
    'PASS: rendered ignition pulses, settled/pause/resume, unchanged document, fully lit PNG/GLB exports',
  );
} finally {
  await browser.close();
}
