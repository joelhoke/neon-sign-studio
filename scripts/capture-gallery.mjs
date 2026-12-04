import { chromium } from 'playwright';
import fs from 'node:fs/promises';
import sharp from 'sharp';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
const browser = await chromium.launch({ channel: 'chrome', headless: true });
const assets = 'portfolio/public/assets/gallery';
await fs.mkdir(assets + '/previews', { recursive: true });
try {
  for (const theme of ['light', 'dark']) {
    const context = await browser.newContext({
        viewport: { width: 1600, height: 1100 },
        colorScheme: theme,
        reducedMotion: 'reduce',
      }),
      page = await context.newPage();
    await page.goto('http://127.0.0.1:8788/gallery/neon-sign');
    await page.locator('[data-render-state="ready"]').waitFor({ timeout: 45000 });
    const canvas = page.locator('[data-render-state] canvas');
    await canvas.evaluate((c) => {
      c.parentElement.style.width = '100%';
      c.parentElement.style.maxWidth = '100%';
      c.parentElement.style.height = 'auto';
      c.parentElement.style.aspectRatio = '4 / 3';
    });
    await page.waitForTimeout(300);
    await canvas.scrollIntoViewIfNeeded();
    const b = await canvas.boundingBox();
    const name = 'neon-sign' + (theme === 'dark' ? '-dark' : '');
    const directory = 'qa/capture-' + theme;
    await fs.mkdir(directory, { recursive: true });
    await sharp(await canvas.screenshot())
      .resize(960, 720, { fit: 'cover' })
      .webp({ quality: 90 })
      .toFile(`${assets}/${name}.webp`);
    // Capture actual pointer input, followed by changing the drawing color and adding a second tube.
    for (let i = 0; i < 90; i++) {
      if (i === 10) {
        await page.mouse.move(b.x + b.width * 0.27, b.y + b.height * 0.8);
        await page.mouse.down();
      }
      if (i >= 10 && i < 45) {
        const t = (i - 10) / 34;
        await page.mouse.move(
          b.x + b.width * (0.27 + t * 0.48),
          b.y + b.height * (0.8 + 0.045 * Math.sin(t * Math.PI)),
        );
      }
      if (i === 45) await page.mouse.up();
      if (i === 52) {
        await page
          .getByRole('group', { name: 'Drawing color', exact: true })
          .locator('input[type=color]')
          .fill('#ffb86b');
        await canvas.scrollIntoViewIfNeeded();
      }
      if (i === 56) {
        await page.mouse.move(b.x + b.width * 0.32, b.y + b.height * 0.22);
        await page.mouse.down();
      }
      if (i >= 56 && i < 76) {
        const t = (i - 56) / 19;
        await page.mouse.move(
          b.x + b.width * (0.32 + t * 0.34),
          b.y + b.height * (0.22 - 0.035 * Math.sin(t * Math.PI)),
        );
      }
      if (i === 76) await page.mouse.up();
      await sharp(await canvas.screenshot())
        .resize(960, 720, { fit: 'cover' })
        .png()
        .toFile(`${directory}/${String(i).padStart(3, '0')}.png`);
    }
    execFileSync('ffmpeg', [
      '-y',
      '-loglevel',
      'error',
      '-framerate',
      '15',
      '-i',
      `${directory}/%03d.png`,
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '21',
      '-movflags',
      '+faststart',
      '-an',
      `${assets}/previews/${name}.mp4`,
    ]);
    console.log('CAPTURED', theme);
    await context.close();
  }
  const paths = [
    'neon-sign.webp',
    'neon-sign-dark.webp',
    'previews/neon-sign.mp4',
    'previews/neon-sign-dark.mp4',
  ];
  const urls = await Promise.all(
    paths.map(
      async (p) =>
        `/assets/gallery/${p}?v=${createHash('sha256')
          .update(await fs.readFile(`${assets}/${p}`))
          .digest('hex')
          .slice(0, 12)}`,
    ),
  );
  const file = 'portfolio/content/projectPreviews.ts';
  let content = await fs.readFile(file, 'utf8');
  const entry = `  '/gallery/neon-sign': {\n    poster: '${urls[0]}', darkPoster: '${urls[1]}',\n    video: '${urls[2]}', darkVideo: '${urls[3]}',\n  },\n`;
  content = content
    .replace(/  '\/gallery\/neon-sign': \{[\s\S]*?\n  \},\n/, '')
    .replace(
      'export const PROJECT_PREVIEWS: Record<string, ProjectPreview> = {\n',
      'export const PROJECT_PREVIEWS: Record<string, ProjectPreview> = {\n' + entry,
    );
  await fs.writeFile(file, content);
  console.log('Registered revisioned gallery media.');
} finally {
  await browser.close();
}
