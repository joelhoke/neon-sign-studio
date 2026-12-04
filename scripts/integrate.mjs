import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { createHash } from 'node:crypto';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { values } = parseArgs({
  options: { portfolio: { type: 'string' }, 'dry-run': { type: 'boolean' } },
});
const portfolio = path.resolve(values.portfolio ?? path.join(root, 'portfolio'));
const component = 'components/gallery/neon-sign';
const route = 'app/gallery/neon-sign/page.tsx';
const assets = 'public/assets/gallery/neon-sign-studio';
const mediaNames = [
  'neon-sign.webp',
  'neon-sign-dark.webp',
  'previews/neon-sign.mp4',
  'previews/neon-sign-dark.mp4',
];

// Read and validate everything before changing the host checkout. Stop on an
// unfamiliar catalog shape instead of reporting a successful but partial import.
const index = await fs.readFile(path.join(root, 'dist/index.html'), 'utf8');
if (!index.includes('/assets/gallery/neon-sign-studio/assets/')) {
  throw Error('Run npm run build:gallery first; dist must use the nested studio base URL.');
}
const copies = [
  ['engine-dist/neon-engine.js', `${assets}/neon-engine.js`],
  ['src/core/model.ts', `${component}/model.ts`],
  ['src/core/defaultScene.ts', `${component}/defaultScene.ts`],
  ['integration/NeonPlayground.tsx', `${component}/NeonPlayground.tsx`],
  ...mediaNames.map((name) => [`integration/media/${name}`, `public/assets/gallery/${name}`]),
];
for (const [source] of copies) await fs.access(path.join(root, source));
for (const file of [
  'components/gallery/playground/Preview.tsx',
  'components/gallery/playground/usePlayground.ts',
  'components/gallery/playground/Controls.tsx',
]) {
  await fs.access(path.join(portfolio, file));
}
const catalogPath = 'content/galleryPlaygrounds.ts';
const previewsPath = 'content/projectPreviews.ts';
const sitemapPath = 'public/sitemap.xml';
let catalog = await fs.readFile(path.join(portfolio, catalogPath), 'utf8');
let previews = await fs.readFile(path.join(portfolio, previewsPath), 'utf8');
let sitemap = await fs.readFile(path.join(portfolio, sitemapPath), 'utf8');
if (!catalog.includes('GALLERY_PLAYGROUNDS'))
  throw Error('Unrecognized gallery catalog. Adapt the integration to the host schema.');
if (!/id:\s*['"]neon-sign['"]/.test(catalog)) {
  if (!/\.\.\.\s*\[/.test(catalog))
    throw Error('Gallery catalog insertion point changed. Adapt it before integrating.');
  catalog = catalog.replace(
    /\.\.\.\s*\[/,
    `...[\n  { id: 'neon-sign', publishedAt: '2026-12-03', title: 'Neon Sign', summary: 'Draw a tube, add your words, and bring a custom neon sign to light.' },`,
  );
}
const urls = await Promise.all(
  mediaNames.map(async (name) => {
    const bytes = await fs.readFile(path.join(root, 'integration/media', name));
    return `/assets/gallery/${name}?v=${createHash('sha256').update(bytes).digest('hex').slice(0, 12)}`;
  }),
);
const entry = `'/gallery/neon-sign': {\n    poster: '${urls[0]}', darkPoster: '${urls[1]}',\n    video: '${urls[2]}', darkVideo: '${urls[3]}',\n  },`;
const existing = /['"]\/gallery\/neon-sign['"]:\s*\{[\s\S]*?\},?/;
if (existing.test(previews)) previews = previews.replace(existing, entry);
else {
  const marker = 'export const PROJECT_PREVIEWS: Record<string, ProjectPreview> = {';
  if (!previews.includes(marker))
    throw Error('Preview registry insertion point changed. Adapt it before integrating.');
  previews = previews.replace(marker, marker + '\n  ' + entry);
}
if (!sitemap.includes('</urlset>')) throw Error('Unrecognized sitemap. No files were changed.');
if (!sitemap.includes('/gallery/neon-sign</loc>')) {
  sitemap = sitemap.replace(
    '</urlset>',
    '  <url><loc>https://joelhoke.me/gallery/neon-sign</loc></url>\n</urlset>',
  );
}
const writes = [
  [catalogPath, catalog],
  [previewsPath, previews],
  [sitemapPath, sitemap],
  [
    route,
    `import type { Metadata } from 'next'\nimport NeonPlayground from '../../../components/gallery/neon-sign/NeonPlayground'\nexport const metadata: Metadata = { title: 'Neon Sign — interactive playground', description: 'Draw a line, add a few words, and make a little light. Create custom neon signs.', alternates: {canonical: '/gallery/neon-sign'}, openGraph: {url: '/gallery/neon-sign'} }\nexport default function Page() { return <NeonPlayground /> }\n`,
  ],
];
console.log(`${values['dry-run'] ? 'Planned' : 'Preparing'} integration into ${portfolio}`);
console.log(
  [
    ...copies.map(([, destination]) => destination),
    ...writes.map(([destination]) => destination),
    `${assets}/ (built studio, fonts, workers)`,
  ].join('\n'),
);
if (!values['dry-run']) {
  await fs.mkdir(path.join(portfolio, assets), { recursive: true });
  // This project owns this hash-named output directory only.
  await fs.rm(path.join(portfolio, assets, 'assets'), { recursive: true, force: true });
  await fs.cp(path.join(root, 'dist'), path.join(portfolio, assets), { recursive: true });
  for (const [source, destination] of copies) {
    await fs.mkdir(path.dirname(path.join(portfolio, destination)), { recursive: true });
    await fs.copyFile(path.join(root, source), path.join(portfolio, destination));
  }
  for (const [destination, content] of writes) {
    await fs.mkdir(path.dirname(path.join(portfolio, destination)), { recursive: true });
    await fs.writeFile(path.join(portfolio, destination), content);
  }
  console.log(
    'Local integration prepared. Review the host diff and run its checks before shipping.',
  );
}
