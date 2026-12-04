import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
await fs.mkdir('qa', { recursive: true });
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const page = await browser.newPage({
  viewport: { width: 1280, height: 900 },
  deviceScaleFactor: 1,
});
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
try {
  await page.goto('http://127.0.0.1:5173/');
  await page.getByRole('button', { name: 'Turn light off', exact: true }).waitFor();
  const results = await page.evaluate(async () => {
    const { createNeonRenderer } = await import('/src/core/renderer.ts');
    const { startingDocument } = await import('/src/core/model.ts');
    const { loadFonts, regenerateText } = await import('/src/core/importers.ts');
    await loadFonts();
    const doc = startingDocument();
    doc.nodes = doc.nodes.map(regenerateText);
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'position:fixed;top:0;left:0;width:1000px;height:700px;z-index:9999';
    document.body.append(canvas);
    let engine = createNeonRenderer(canvas, doc);
    engine.resize(1000, 700);
    const shots = {};
    const capture = (name) => {
      engine.render(0, false);
      shots[name] = canvas.toDataURL();
    };
    engine.powerOff();
    capture('off-front');
    engine.powerOn(false);
    capture('on-front');
    engine.dispose();
    doc.camera.position = [240, 130, 1180];
    doc.scene.clips = true;
    engine = createNeonRenderer(canvas, doc);
    engine.resize(1000, 700);
    engine.powerOff();
    capture('off-angle');
    for (const node of doc.nodes) node.style.diameter = 14;
    engine.update(doc);
    capture('off-detail');
    engine.powerOn(false);
    capture('on-detail');
    engine.powerOff();
    const glb = await engine.exportGLB();
    const { GLTFLoader } =
      await import('/node_modules/.vite/deps/three_addons_loaders_GLTFLoader__js.js');
    const reopened = await new GLTFLoader().parseAsync(glb, '');
    let glass = 0,
      unlit = true,
      meshCount = 0;
    reopened.scene.traverse((o) => {
      if (!o.isMesh) return;
      meshCount++;
      if (o.material.clearcoat === 1) glass++;
      if (o.material.emissiveIntensity > 0 && o.material.emissive?.getHex() !== 0) unlit = false;
      o.geometry.dispose();
      o.material.dispose();
    });
    for (const wall of ['plaster', 'solid', 'brick']) {
      doc.scene.wall = wall;
      doc.scene.wallDistance = 50;
      doc.scene.backing = wall === 'solid';
      engine.update(doc);
      capture('off-' + wall);
    }
    engine.dispose();
    canvas.remove();
    return { shots, glass, unlit, meshCount };
  });
  for (const [name, url] of Object.entries(results.shots)) {
    await fs.writeFile('qa/depth-' + name + '.png', Buffer.from(url.split(',')[1], 'base64'));
  }
  assert(results.glass > 0 && results.unlit && results.meshCount > results.glass);
  assert.deepEqual(errors, []);
  console.log(
    'PASS: front/angled lit and unlit previews, wall changes, mounts, off-state physical GLB materials',
    { glass: results.glass, meshes: results.meshCount },
  );
} finally {
  await browser.close();
}
