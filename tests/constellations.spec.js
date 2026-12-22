import { test, expect } from '@playwright/test';
import { openClock, canvasHasVisiblePixels } from './helpers.js';

// Los tests de movimiento normal fijan la preferencia para que el resultado
// no dependa de la configuración del sistema operativo del runner.
test.use({ reducedMotion: 'no-preference' });

test('anuncia la constelación con una región role=status solo en disparos manuales', async ({ page }) => {
  // Evitar que el disparo automático del segundo 00 interfiera si el test cruza el minuto.
  await page.addInitScript(() => {
    localStorage.setItem('reloj-preferencias-v1', JSON.stringify({ autoAsteroids: false }));
  });
  const errors = await openClock(page);
  const status = page.locator('#constellationStatus');

  await expect(status).toHaveAttribute('role', 'status');
  await expect(status).toHaveAttribute('aria-live', 'polite');
  await expect(status).toHaveAttribute('aria-atomic', 'true');
  await expect(status).toHaveText('');
  await expect(page.locator('#zodiacOverlay')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('#zodiacOverlay')).not.toHaveAttribute('aria-live', /.*/);

  await page.locator('#btnAsteroids').click();
  await expect(page.locator('#zodiacName')).toHaveText('ARIES');
  await expect(status).toHaveText('Constelación ARIES activada');

  await page.locator('#btnAsteroids').click();
  await expect(page.locator('#zodiacName')).toHaveText('TAURO');
  await expect(status).toHaveText('Constelación TAURO activada');

  expect(errors).toEqual([]);
});

test('el disparo automático de cada minuto no modifica la región de estado', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T12:00:57') });
  // Pausar el reloj simulado evita que la carga de la página cruce el minuto 12:01:00.
  await page.clock.pauseAt(new Date('2026-01-01T12:00:57'));
  const errors = await openClock(page);
  const status = page.locator('#constellationStatus');

  await page.clock.runFor(100);
  await expect(status).toHaveText('');

  await page.locator('#btnAsteroids').click();
  await page.clock.runFor(100);
  await expect(page.locator('#zodiacName')).toHaveText('ARIES');
  await expect(status).toHaveText('Constelación ARIES activada');

  // Al llegar al segundo 00 del siguiente minuto se dispara la lluvia automática,
  // que rota la constelación visual pero no toca el anuncio manual.
  await page.clock.runFor(4_000);
  await expect(page.locator('#zodiacName')).toHaveText('TAURO');
  await expect(status).toHaveText('Constelación ARIES activada');

  expect(errors).toEqual([]);
});

test('las partículas de éter y la lluvia de asteroides dibujan píxeles en sus canvas', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('reloj-preferencias-v1', JSON.stringify({ autoAsteroids: false }));
  });
  const errors = await openClock(page);
  const etherCanvas = page.locator('#etherCanvas');
  const asteroidCanvas = page.locator('#asteroidCanvas');

  await expect.poll(() => canvasHasVisiblePixels(etherCanvas)).toBe(true);

  await page.locator('#btnAsteroids').click();
  await expect(page.locator('#zodiacOverlay')).toHaveClass(/visible/);
  await expect(page.locator('#constellationStatus')).toHaveText('Constelación ARIES activada');
  await expect.poll(() => canvasHasVisiblePixels(asteroidCanvas), { timeout: 4_000 }).toBe(true);

  expect(errors).toEqual([]);
});
