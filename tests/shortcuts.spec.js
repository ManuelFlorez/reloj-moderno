import { test, expect } from '@playwright/test';
import { openClock } from './helpers.js';

// Los tests de movimiento normal fijan la preferencia para que el resultado
// no dependa de la configuración del sistema operativo del runner.
test.use({ reducedMotion: 'no-preference' });

test('los atajos globales R, L, F y Espacio respetan modificadores, foco y panel abierto', async ({ page }) => {
  const errors = await openClock(page);
  const watchRoot = page.locator('#watchRoot');
  const body = page.locator('body');
  await page.evaluate(() => document.activeElement && document.activeElement.blur());

  await expect(body).not.toHaveClass(/lume-active/);
  await page.keyboard.press('l');
  await expect(body).toHaveClass(/lume-active/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')).lumeActive)).toBe(true);

  await page.keyboard.press('Space');
  await page.locator('#btnSettings').click();
  await expect(page.locator('#btnToggle3D')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#shortcutsNote')).toBeVisible();
  await expect(page.locator('#shortcutsNote')).toHaveText(/R reconstruir.*L lume.*F pantalla completa.*Espacio/);

  // Con el panel abierto los atajos no actúan; Escape sigue cerrándolo.
  await page.keyboard.press('l');
  await expect(body).toHaveClass(/lume-active/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#settingsPanel')).toBeHidden();
  await page.evaluate(() => document.activeElement && document.activeElement.blur());

  // Con un botón enfocado o con modificador/repetición tampoco se activan.
  await page.locator('#btnAsteroids').focus();
  await page.keyboard.press('l');
  await expect(body).toHaveClass(/lume-active/);
  await page.evaluate(() => {
    document.activeElement && document.activeElement.blur();
    document.body.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'l', ctrlKey: true, bubbles: true, cancelable: true,
    }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'l', repeat: true, bubbles: true, cancelable: true,
    }));
  });
  await expect(body).toHaveClass(/lume-active/);

  await page.keyboard.press('r');
  await expect(watchRoot).toHaveClass(/assembling/);

  if (await page.evaluate(() => !document.getElementById('btnFullscreen').disabled)) {
    await page.evaluate(() => {
      window.__fullscreenRequests = 0;
      document.documentElement.requestFullscreen = () => {
        window.__fullscreenRequests += 1;
        return Promise.resolve();
      };
    });
    await page.keyboard.press('f');
    await expect.poll(() => page.evaluate(() => window.__fullscreenRequests)).toBe(1);
  }

  expect(errors).toEqual([]);
});
