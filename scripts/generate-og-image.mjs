import { chromium } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const output = path.join(root, 'og-image.png');

const browser = await chromium.launch();

try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
    reducedMotion: 'no-preference',
  });

  await page.goto(pathToFileURL(path.join(root, 'index.html')).href);
  await page.evaluate(() => document.fonts.ready);

  // Esperar a que el reloj termine el ensamblaje inicial antes de capturarlo.
  await page.waitForFunction(() => {
    const watchRoot = document.getElementById('watchRoot');
    return watchRoot
      && !watchRoot.classList.contains('exploded')
      && !watchRoot.classList.contains('assembling');
  }, null, { timeout: 8_000 });
  await page.waitForTimeout(500);

  await page.screenshot({ path: output });
  console.log(`Imagen social generada en ${output}`);
} finally {
  await browser.close();
}
