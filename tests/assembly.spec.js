import { test, expect } from '@playwright/test';
import { openClock } from './helpers.js';

test.describe('flujo normal de reconstrucción', () => {
  test.use({ reducedMotion: 'no-preference', deviceScaleFactor: 2 });

  test('Reconstruir completa el ensamblaje y los canvas respetan el DPR', async ({ page }) => {
    const errors = await openClock(page);
    const watchRoot = page.locator('#watchRoot');

    // Deja terminar el ensamblaje automático inicial.
    await expect(watchRoot).not.toHaveClass(/assembling/, { timeout: 6_000 });

    // Registra los cambios de clase para no depender de leer "exploded"
    // en el breve intervalo de 80 ms en que se aplica.
    await page.evaluate(() => {
      window.__watchClassLog = [];
      const root = document.getElementById('watchRoot');
      new MutationObserver(() => {
        window.__watchClassLog.push(root.className);
      }).observe(root, { attributes: true, attributeFilter: ['class'] });
    });

    await page.locator('#btnReplay').click();
    await expect(watchRoot).toHaveClass(/assembling/);

    await expect
      .poll(() => page.evaluate(() => window.__watchClassLog), { timeout: 2_000 })
      .toEqual(expect.arrayContaining([expect.stringContaining('exploded')]));

    // El ensamblaje dura ~2,35 s: las clases deben desaparecer en ~3 s.
    await expect(watchRoot).not.toHaveClass(/exploded/, { timeout: 3_000 });
    await expect(watchRoot).not.toHaveClass(/assembling/, { timeout: 4_000 });

    const dimensions = await page.evaluate(() => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      return {
        dpr,
        innerWidth: window.innerWidth,
        innerHeight: window.innerHeight,
        canvases: ['asteroidCanvas', 'etherCanvas'].map((id) => {
          const canvas = document.getElementById(id);
          return { id, width: canvas.width, height: canvas.height };
        }),
      };
    });

    expect(dimensions.dpr).toBe(2);
    for (const canvas of dimensions.canvases) {
      expect(canvas.width).toBe(Math.round(dimensions.innerWidth * dimensions.dpr));
      expect(canvas.height).toBe(Math.round(dimensions.innerHeight * dimensions.dpr));
    }

    expect(errors).toEqual([]);
  });
});
