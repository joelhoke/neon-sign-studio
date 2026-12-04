import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fixture = await fs.mkdtemp(path.join(os.tmpdir(), 'neon-integration-'));
const files = {
  'content/galleryPlaygrounds.ts':
    "export const GALLERY_PLAYGROUNDS = [{ id: 'keep-me' }, ...[\n].map(project => project)]\n",
  'content/projectPreviews.ts':
    "export const PROJECT_PREVIEWS: Record<string, ProjectPreview> = {\n  '/gallery/keep-me': { poster: '/keep.webp' },\n}\n",
  'public/sitemap.xml':
    '<urlset><url><loc>https://joelhoke.me/gallery/keep-me</loc></url></urlset>',
  'components/gallery/playground/Preview.tsx': '// host shell',
  'components/gallery/playground/usePlayground.ts': '// host lifecycle',
  'components/gallery/playground/Controls.tsx': '// host controls',
};
const invoke = (...args) =>
  execFileSync(
    process.execPath,
    [path.join(root, 'scripts/integrate.mjs'), '--portfolio', fixture, ...args],
    { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] },
  );
try {
  for (const [file, text] of Object.entries(files)) {
    await fs.mkdir(path.dirname(path.join(fixture, file)), { recursive: true });
    await fs.writeFile(path.join(fixture, file), text);
  }
  invoke('--dry-run');
  for (const [file, text] of Object.entries(files))
    assert.equal(await fs.readFile(path.join(fixture, file), 'utf8'), text);
  await assert.rejects(fs.access(path.join(fixture, 'app/gallery/neon-sign/page.tsx')));
  invoke();
  const after = Object.fromEntries(
    await Promise.all(
      Object.keys(files).map(async (file) => [
        file,
        await fs.readFile(path.join(fixture, file), 'utf8'),
      ]),
    ),
  );
  assert(after['content/galleryPlaygrounds.ts'].includes("id: 'keep-me'"));
  assert(after['content/projectPreviews.ts'].includes("'/gallery/keep-me'"));
  for (const file of ['model.ts', 'defaultScene.ts']) {
    assert.equal(
      await fs.readFile(path.join(fixture, 'components/gallery/neon-sign', file), 'utf8'),
      await fs.readFile(path.join(root, 'src/core', file), 'utf8'),
    );
  }
  for (const file of [
    'index.html',
    'neon-engine.js',
    'fonts/barlow.woff',
    'fonts/dm.woff',
    'fonts/space.woff',
  ]) {
    await fs.access(path.join(fixture, 'public/assets/gallery/neon-sign-studio', file));
  }
  const fonts = await fs.readdir(
    path.join(fixture, 'public/assets/gallery/neon-sign-studio/fonts'),
  );
  assert(
    fonts.some((file) => file.endsWith('.woff')) &&
      fonts.some((file) => file.endsWith('LICENSE.txt')),
  );
  assert.equal((after['content/projectPreviews.ts'].match(/\?v=[a-f0-9]{12}/g) ?? []).length, 4);
  invoke();
  for (const [file, text] of Object.entries(after))
    assert.equal(
      await fs.readFile(path.join(fixture, file), 'utf8'),
      text,
      'Integration must be idempotent',
    );
  await fs.writeFile(
    path.join(fixture, 'content/galleryPlaygrounds.ts'),
    'export const CHANGED_SCHEMA = [];',
  );
  assert.throws(() => invoke(), /Unrecognized gallery catalog/);
  assert.equal(
    await fs.readFile(path.join(fixture, 'content/projectPreviews.ts'), 'utf8'),
    after['content/projectPreviews.ts'],
  );
  console.log(
    'PASS: integration dry run, complete model/defaults/assets, preserved entries, idempotence, schema failure before writes',
  );
} finally {
  await fs.rm(fixture, { recursive: true, force: true });
}
