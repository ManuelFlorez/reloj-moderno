import { test, expect } from '@playwright/test';
import { openClock } from './helpers.js';

// Los tests de movimiento normal fijan la preferencia para que el resultado
// no dependa de la configuración del sistema operativo del runner.
test.use({ reducedMotion: 'no-preference' });

test('el tilt solo se activa dentro del escenario y se reinicia al salir', async ({ page }) => {
  const errors = await openClock(page);
  const watchRoot = page.locator('#watchRoot');

  // Esperar a que termine el ensamblaje inicial.
  await expect(watchRoot).not.toHaveClass(/assembling/, { timeout: 6_000 });
  await expect(watchRoot).not.toHaveClass(/exploded/);

  const readTilt = () => page.evaluate(() => {
    const style = document.getElementById('watchRoot').style;
    return {
      x: style.getPropertyValue('--tilt-x'),
      y: style.getPropertyValue('--tilt-y'),
    };
  });

  const stageBox = await page.locator('#stage').boundingBox();
  await page.mouse.move(
    stageBox.x + stageBox.width * 0.8,
    stageBox.y + stageBox.height * 0.25,
  );
  await expect.poll(async () => (await readTilt()).y).not.toBe('0deg');
  await expect.poll(async () => (await readTilt()).x).not.toBe('0deg');

  // Mover el ratón sobre la barra de controles reinicia el tilt suavemente.
  const barBox = await page.locator('.control-bar').boundingBox();
  await page.mouse.move(barBox.x + barBox.width / 2, barBox.y + barBox.height / 2);
  await expect.poll(async () => (await readTilt()).x).toBe('0deg');
  await expect.poll(async () => (await readTilt()).y).toBe('0deg');

  // El panel de ajustes es modal: el escenario no recibe el puntero y el tilt sigue reiniciado.
  await page.locator('#btnSettings').click();
  await expect(page.locator('#settingsPanel')).toBeVisible();
  await page.mouse.move(
    stageBox.x + stageBox.width * 0.15,
    stageBox.y + stageBox.height * 0.2,
  );
  await expect.poll(async () => (await readTilt()).x).toBe('0deg');
  await expect.poll(async () => (await readTilt()).y).toBe('0deg');

  await page.keyboard.press('Escape');
  await expect(page.locator('#settingsPanel')).toBeHidden();

  // El gesto táctil principal sobre el escenario sigue funcionando y se reinicia al soltar.
  await page.evaluate(() => {
    const stage = document.getElementById('stage');
    const rect = stage.getBoundingClientRect();
    stage.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      pointerType: 'touch',
      isPrimary: true,
      clientX: rect.left + rect.width * 0.85,
      clientY: rect.top + rect.height * 0.2,
    }));
  });
  await expect.poll(async () => (await readTilt()).y).not.toBe('0deg');

  await page.evaluate(() => {
    window.dispatchEvent(new PointerEvent('pointerup', {
      pointerType: 'touch',
      isPrimary: true,
    }));
  });
  await expect.poll(async () => (await readTilt()).x).toBe('0deg');
  await expect.poll(async () => (await readTilt()).y).toBe('0deg');

  expect(errors).toEqual([]);
});
