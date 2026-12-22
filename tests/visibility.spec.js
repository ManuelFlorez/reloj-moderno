import { test, expect } from '@playwright/test';
import { openClock, canvasHasVisiblePixels, setDocumentHidden } from './helpers.js';

// Los tests de movimiento normal fijan la preferencia para que el resultado
// no dependa de la configuración del sistema operativo del runner.
test.use({ reducedMotion: 'no-preference' });

test('al ocultar la pestaña pausa animaciones, detiene bucles y se reanuda al volver', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('reloj-preferencias-v1', JSON.stringify({ autoAsteroids: false }));
  });
  const errors = await openClock(page);
  const watchRoot = page.locator('#watchRoot');
  const status = page.locator('#constellationStatus');
  const asteroidCanvas = page.locator('#asteroidCanvas');
  const corePulse = page.locator('#watchRoot .core-pulse');

  // Esperar a que termine el ensamblaje inicial.
  await expect(watchRoot).not.toHaveClass(/assembling/, { timeout: 6_000 });
  await expect(watchRoot).not.toHaveClass(/exploded/);

  // Dejar una lluvia manual con anuncio activo y aplicar inclinación.
  await page.locator('#btnAsteroids').click();
  await expect(status).toHaveText('Constelación ARIES activada');
  await expect.poll(() => canvasHasVisiblePixels(asteroidCanvas), { timeout: 2_000 }).toBe(true);

  const stageBox = await page.locator('#stage').boundingBox();
  await page.mouse.move(
    stageBox.x + stageBox.width * 0.8,
    stageBox.y + stageBox.height * 0.25,
  );
  await expect.poll(() => page.evaluate(() => document.getElementById('watchRoot').style.getPropertyValue('--tilt-y'))).not.toBe('0deg');

  expect(await corePulse.evaluate((el) => getComputedStyle(el).animationPlayState)).toBe('running');

  await setDocumentHidden(page, true);
  await expect(page.locator('body')).toHaveClass(/page-hidden/);
  await expect.poll(() => corePulse.evaluate((el) => getComputedStyle(el).animationPlayState)).toBe('paused');

  // El ensamblaje, la inclinación, la lluvia y el anuncio pendiente quedan limpios.
  await expect(watchRoot).not.toHaveClass(/assembling/);
  await expect(watchRoot).not.toHaveClass(/exploded/);
  const hiddenTilt = await page.evaluate(() => {
    const style = document.getElementById('watchRoot').style;
    return [style.getPropertyValue('--tilt-x'), style.getPropertyValue('--tilt-y')];
  });
  expect(hiddenTilt).toEqual(['0deg', '0deg']);
  await expect(page.locator('#zodiacOverlay')).not.toHaveClass(/visible/);
  await expect(page.locator('#btnAsteroids')).not.toHaveClass(/active-cyan/);
  expect(await canvasHasVisiblePixels(asteroidCanvas)).toBe(false);
  await expect(status).toHaveText('');

  const snapshot = () => page.evaluate(() => {
    const animation = document.querySelector('#watchRoot .core-pulse').getAnimations()[0];
    return {
      digital: document.getElementById('digitalClock').textContent,
      animationTime: animation ? animation.currentTime : null,
    };
  });

  // Dar margen a que cualquier temporizador o frame residual se manifieste.
  await page.waitForTimeout(100);
  const paused = await snapshot();
  await page.waitForTimeout(1_100);
  const stillPaused = await snapshot();
  expect(stillPaused.digital).toBe(paused.digital);
  expect(stillPaused.animationTime).toBe(paused.animationTime);
  await expect(status).toHaveText('');

  // Al volver, se reanudan las animaciones y la actualización del reloj,
  // pero la lluvia detenida no reaparece por sí sola.
  await setDocumentHidden(page, false);
  await expect(page.locator('body')).not.toHaveClass(/page-hidden/);
  await expect.poll(() => corePulse.evaluate((el) => getComputedStyle(el).animationPlayState)).toBe('running');
  await expect.poll(() => page.evaluate(() => document.getElementById('digitalClock').textContent), { timeout: 2_500 }).not.toBe(stillPaused.digital);
  await expect.poll(() => page.evaluate(() => {
    const animation = document.querySelector('#watchRoot .core-pulse').getAnimations()[0];
    return animation ? animation.currentTime : null;
  }), { timeout: 1_500 }).not.toBe(stillPaused.animationTime);
  expect(await canvasHasVisiblePixels(asteroidCanvas)).toBe(false);
  await expect(page.locator('#zodiacOverlay')).not.toHaveClass(/visible/);

  expect(errors).toEqual([]);
});

test('ocultar la pestaña durante el ensamblaje lo asienta y no lo reanuda al volver', async ({ page }) => {
  const errors = await openClock(page);
  const watchRoot = page.locator('#watchRoot');

  await page.locator('#btnReplay').click();
  await expect(watchRoot).toHaveClass(/assembling/);

  await setDocumentHidden(page, true);
  await expect(page.locator('body')).toHaveClass(/page-hidden/);
  await expect(watchRoot).not.toHaveClass(/exploded/);
  await expect(watchRoot).not.toHaveClass(/assembling/);
  await expect(page.locator('#sapphireSheen')).not.toHaveClass(/sapphire-sheen-anim/);

  // Los temporizadores cancelados del ensamblaje no deben reaplicar clases.
  await page.waitForTimeout(300);
  await expect(watchRoot).not.toHaveClass(/exploded/);
  await expect(watchRoot).not.toHaveClass(/assembling/);

  await setDocumentHidden(page, false);
  await expect(page.locator('body')).not.toHaveClass(/page-hidden/);
  await page.waitForTimeout(150);
  await expect(watchRoot).not.toHaveClass(/exploded/);
  await expect(watchRoot).not.toHaveClass(/assembling/);

  expect(errors).toEqual([]);
});
