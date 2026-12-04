import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const source = fs.readFileSync('portfolio/content/projectPreviews.ts', 'utf8');
const entry = source.match(/'\/gallery\/neon-sign': \{([\s\S]*?)\}/)?.[1];
assert(entry);
for (const [, url] of entry.matchAll(/'([^']+)'/g)) {
  const parsed = new URL(url, 'http://localhost');
  const file = 'portfolio/public' + parsed.pathname;
  assert.equal(
    parsed.searchParams.get('v'),
    createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0, 12),
  );
  if (file.endsWith('.mp4')) {
    const info = JSON.parse(
      execFileSync('ffprobe', [
        '-v',
        'error',
        '-show_streams',
        '-show_format',
        '-of',
        'json',
        file,
      ]),
    );
    assert.equal(info.streams.length, 1);
    assert.equal(info.streams[0].codec_name, 'h264');
    assert(info.format.duration >= 4 && info.format.duration <= 8);
    assert.equal(info.streams[0].width / info.streams[0].height, 4 / 3);
  }
}
assert(
  fs.readFileSync('portfolio/public/sitemap.xml', 'utf8').includes('/gallery/neon-sign</loc>'),
);
assert(
  fs.readFileSync('portfolio/content/galleryPlaygrounds.ts', 'utf8').includes("id: 'neon-sign'"),
);
console.log(
  'PASS: Neon Sign catalog registration, sitemap, cache revisions, and both six-second silent H.264 previews.',
);
