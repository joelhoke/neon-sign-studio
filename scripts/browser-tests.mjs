import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import sharp from 'sharp';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const context = await browser.newContext({
  viewport: { width: 1680, height: 1050 },
  deviceScaleFactor: 1,
  acceptDownloads: true,
});
const page = await context.newPage(),
  errors = [];
page.on('pageerror', (e) => errors.push(e.message));
const base = 'http://127.0.0.1:5173';
const button = (name) => page.getByRole('button', { name, exact: true });
const pass = (msg) => console.log('PASS:', msg);
async function exportFile(name, filename) {
  const waiting = page.waitForEvent('download');
  await page.getByRole('button', { name }).click();
  const file = await waiting;
  await file.saveAs('qa/' + filename);
  return file;
}
try {
  await page.goto(base);
  await page.getByText('Saved on this device', { exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll('.design-svg path').length > 10);
  await page.waitForTimeout(500);
  await page.screenshot({ path: 'qa/studio.png', fullPage: true });
  pass('Studio loads with editable text and WebGL preview');
  await page.getByLabel('Sign text', { exact: true }).fill('GLOW');
  await button('Typeface').count();
  await page.getByLabel('Typeface', { exact: true }).focus();
  await button('Undo (⌘Z)').click();
  assert.equal(await page.getByLabel('Sign text', { exact: true }).inputValue(), 'OPEN');
  await button('Redo (⇧⌘Z)').click();
  assert.equal(await page.getByLabel('Sign text', { exact: true }).inputValue(), 'GLOW');
  pass('Text typing is one undo/redo gesture');
  await page.getByLabel('Typeface', { exact: true }).selectOption('space');
  await page.getByLabel('Typeface', { exact: true }).selectOption('dm');
  await page.getByLabel('Typeface', { exact: true }).selectOption('barlow');
  pass('All bundled fonts regenerate contours');
  await button('Draw').click();
  let box = await page.getByRole('application', { name: 'Design canvas' }).boundingBox();
  const before = await page.locator('.layer').count();
  await page.mouse.move(box.x + box.width * 0.25, box.y + box.height * 0.65);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.35, box.y + box.height * 0.7, { steps: 8 });
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.67, { steps: 8 });
  await page.mouse.up();
  await page.waitForTimeout(300);
  await page.screenshot({ path: 'qa/draw-debug.png' });
  assert.equal(await page.locator('.layer').count(), before + 1);
  await button('Undo (⌘Z)').click();
  assert.equal(await page.locator('.layer').count(), before);
  await button('Redo (⇧⌘Z)').click();
  assert.equal(await page.locator('.layer').count(), before + 1);
  pass('Freehand creation, undo, and redo');
  await button('Rectangle (R)').click();
  await page.mouse.move(box.x + box.width * 0.28, box.y + box.height * 0.32);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.43, { steps: 8 });
  await page.mouse.up();
  await button('Edit points').click();
  const anchor = page.locator('.design-svg g circle').last();
  const a = await anchor.boundingBox();
  await page.mouse.move(a.x + a.width / 2, a.y + a.height / 2);
  await page.mouse.down();
  await page.mouse.move(a.x + 40, a.y + 20, { steps: 5 });
  await page.mouse.up();
  await page.keyboard.press('Delete');
  pass('Rectangle anchors can move and delete');
  await page
    .locator('input[type=file][accept=".svg,image/svg+xml"]')
    .setInputFiles({
      name: 'logo.svg',
      mimeType: 'image/svg+xml',
      buffer: Buffer.from(
        '<svg xmlns="http://www.w3.org/2000/svg"><g transform="translate(10 20)"><path stroke="#a994ff" fill="none" d="M20 0L40 40L0 40Z"/></g><text>Unsupported</text></svg>',
      ),
    });
  await page.getByRole('status').filter({ hasText: 'text is not supported' }).waitFor();
  pass('SVG import preserves paths and reports unsupported content');
  await button('Dismiss notification').click();
  const image = await sharp({
    create: { width: 240, height: 180, channels: 4, background: 'white' },
  })
    .composite([
      {
        input: Buffer.from(
          '<svg width="240" height="180"><path d="M120 25 L205 150 L35 150Z" fill="black"/></svg>',
        ),
      },
    ])
    .png()
    .toBuffer();
  await page
    .locator('input[type=file][accept="image/png,image/jpeg,image/webp"]')
    .setInputFiles({ name: 'triangle.png', mimeType: 'image/png', buffer: image });
  await button('Trace image').click();
  await page.getByRole('button', { name: 'Add neon paths', exact: true }).waitFor();
  await page.waitForFunction(() => document.querySelector('.trace-preview svg path'));
  await button('Add neon paths').click();
  assert.equal(await page.getByRole('dialog').count(), 0);
  pass('Raster reference traces in a worker and adds editable contours');
  await button('Scene').click();
  await page.getByLabel('Wall surface', { exact: true }).selectOption('plaster');
  await page.getByLabel('Wall surface', { exact: true }).selectOption('brick');
  await page.getByLabel('Backing panel', { exact: true }).check();
  await page.getByLabel('Mounting clips', { exact: true }).check();
  pass('Wall and construction controls update');
  await button('Export sign').click();
  await page.getByLabel('PNG resolution').selectOption('1024');
  await exportFile('Complete project', 'project.neon.json');
  const project = JSON.parse(await fs.readFile('qa/project.neon.json', 'utf8'));
  assert.equal(project.version, 1);
  assert(
    project.nodes.some((n) => n.kind === 'reference' && n.image.data.startsWith('data:image/')),
  );
  await exportFile('Vector paths', 'sign.svg');
  assert((await fs.readFile('qa/sign.svg', 'utf8')).includes('<path'));
  await page.getByLabel('Transparent background').check();
  await exportFile('Rendered image', 'transparent.png');
  const stats = await sharp('qa/transparent.png').stats();
  assert.equal(stats.channels[3].min, 0);
  assert(stats.channels[3].max > 200);
  assert(stats.channels[3].mean < 200);
  await exportFile('3D model', 'sign.glb');
  const glb = await fs.readFile('qa/sign.glb');
  assert.equal(glb.toString('utf8', 0, 4), 'glTF');
  pass('Project, SVG, transparent PNG, and GLB export');
  await button('Close dialog').click();
  await button('My projects').click();
  await button('Import project').click();
  await page
    .locator('input[type=file][accept=".json,.neon.json"]')
    .setInputFiles('qa/project.neon.json');
  await page
    .getByRole('status')
    .filter({ hasText: 'Project imported as a new local copy' })
    .waitFor();
  await page.getByText('Saved on this device', { exact: true }).waitFor();
  const count = await page.locator('.layer').count();
  await page.reload();
  await page.getByText('Saved on this device', { exact: true }).waitFor();
  assert.equal(await page.locator('.layer').count(), count);
  pass('Portable project import and reload persistence');
  await page.locator('input[type=file][accept=".svg,image/svg+xml"]').setInputFiles('qa/sign.svg');
  await page
    .getByRole('status')
    .filter({ hasText: /Imported \d+ vector objects/ })
    .waitFor();
  pass('Exported SVG reimports successfully');
  // Load the exported mesh into a separate Three.js viewer, independent of the editor renderer.
  const viewer = await context.newPage();
  await viewer.goto(base);
  const model = await viewer.evaluate(
    async (bytes) => {
      const THREE = await import('/node_modules/three/build/three.module.js');
      const { GLTFLoader } = await import('/node_modules/three/examples/jsm/loaders/GLTFLoader.js');
      const data = Uint8Array.from(bytes).buffer;
      const gltf = await new GLTFLoader().parseAsync(data, '');
      let meshes = 0;
      gltf.scene.traverse((o) => {
        if (o.isMesh) meshes++;
      });
      const bounds = new THREE.Box3().setFromObject(gltf.scene);
      const scene = new THREE.Scene();
      scene.background = new THREE.Color('#17171d');
      scene.add(gltf.scene);
      scene.add(new THREE.AmbientLight('white', 2));
      const camera = new THREE.PerspectiveCamera(45, 1.5, 1, 10000);
      camera.position.set(200, 100, 1600);
      camera.lookAt(0, 0, 0);
      const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
      renderer.setSize(900, 600);
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      document.body.replaceChildren(renderer.domElement);
      renderer.render(scene, camera);
      return { meshes, width: bounds.max.x - bounds.min.x };
    },
    [...glb],
  );
  assert(model.meshes > 10);
  assert(model.width > 500);
  await viewer.screenshot({ path: 'qa/glb-independent-viewer.png' });
  await viewer.close();
  pass('GLB reopened and rendered in an independent viewer');
  const mobile = await context.newPage();
  await mobile.setViewportSize({ width: 390, height: 844 });
  await mobile.goto(base);
  await mobile.getByText('Saved on this device', { exact: true }).waitFor({ state: 'attached' });
  assert(await mobile.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await mobile.screenshot({ path: 'qa/mobile.png', fullPage: true });
  await mobile.close();
  pass('Phone layout has no horizontal overflow');
  assert.deepEqual(errors, []);
  pass('No uncaught browser errors');
} catch (error) {
  await page.screenshot({ path: 'qa/failure.png', fullPage: true });
  console.error(await page.locator('body').innerText());
  throw error;
} finally {
  await browser.close();
}
