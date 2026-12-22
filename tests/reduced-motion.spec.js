import { test, expect } from '@playwright/test';
import { openClock, canvasHasVisiblePixels } from './helpers.js';

test.describe('con prefers-reduced-motion: reduce', () => {
  test.use({ reducedMotion: 'reduce' });

  test('arranca sin animaciones y muestra la constelación sin asteroides', async ({ page }) => {
    const errors = await openClock(page);
    const note = page.locator('#reducedMotionNote');

    await expect(page.locator('html')).toHaveClass(/reduced-motion/);
    await expect(page.locator('#btnSettings')).toBeVisible();
    await page.locator('#btnSettings').click();
    await expect(note).toBeVisible();
    await expect(note).toHaveText(/Movimiento reducido activo/);

    for (const id of ['#btnToggle3D', '#btnToggleEther', '#btnSweep', '#btnAutoAsteroids']) {
      await expect(page.locator(id)).toHaveAttribute('aria-pressed', 'false');
    }
    await expect(page.locator('#btnAutoAsteroids')).toBeDisabled();
    await expect(page.locator('#btnAutoAsteroids')).toHaveAttribute('title', 'No disponible con movimiento reducido');
    await expect(page.locator('#btnLume')).toHaveAttribute('aria-pressed', 'false');

    const watchRoot = page.locator('#watchRoot');
    await expect(watchRoot).not.toHaveClass(/exploded/);
    await expect(watchRoot).not.toHaveClass(/assembling/);

    // Tampoco deben aparecer después de esperar a los temporizadores iniciales.
    await page.waitForTimeout(300);
    await expect(watchRoot).not.toHaveClass(/exploded/);
    await expect(watchRoot).not.toHaveClass(/assembling/);

    const asteroidCanvas = page.locator('#asteroidCanvas');
    expect(await canvasHasVisiblePixels(asteroidCanvas)).toBe(false);
    expect(await canvasHasVisiblePixels(page.locator('#etherCanvas'))).toBe(false);

    // Cerrar el diálogo modal para poder usar los controles de la barra inferior.
    await page.keyboard.press('Escape');
    await expect(note).toBeHidden();
    await page.locator('#btnAsteroids').click();
    await expect(page.locator('#zodiacOverlay')).toHaveClass(/visible/);
    await expect(page.locator('#zodiacName')).not.toHaveText('');

    // En movimiento reducido se dibuja la constelación, pero no se lanzan
    // asteroides: el canvas debe permanecer completamente transparente.
    await page.waitForTimeout(500);
    expect(await canvasHasVisiblePixels(asteroidCanvas)).toBe(false);

    expect(errors).toEqual([]);
  });

  test('sin preferencias guardadas los toggles parten desactivados y pasan a activados al salir de movimiento reducido', async ({ page }) => {
    const errors = await openClock(page);
    const html = page.locator('html');
    const note = page.locator('#reducedMotionNote');
    const autoAsteroids = page.locator('#btnAutoAsteroids');

    await expect(html).toHaveClass(/reduced-motion/);
    await page.locator('#btnSettings').click();
    await expect(note).toBeVisible();
    await expect(autoAsteroids).toBeDisabled();
    for (const id of ['#btnToggle3D', '#btnToggleEther', '#btnSweep', '#btnAutoAsteroids']) {
      await expect(page.locator(id)).toHaveAttribute('aria-pressed', 'false');
    }

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(html).not.toHaveClass(/reduced-motion/);
    await expect(note).toBeHidden();
    await expect(autoAsteroids).toBeEnabled();
    for (const id of ['#btnToggle3D', '#btnToggleEther', '#btnSweep', '#btnAutoAsteroids']) {
      await expect(page.locator(id)).toHaveAttribute('aria-pressed', 'true');
    }

    expect(errors).toEqual([]);
  });

  test('respeta las preferencias guardadas sin sobrescribir la lluvia automática', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('reloj-preferencias-v1', JSON.stringify({
        is3DActive: true,
        etherActive: true,
        sweepMode: true,
        lumeActive: false,
        autoAsteroids: true,
      }));
    });
    const errors = await openClock(page);
    const html = page.locator('html');
    const autoAsteroids = page.locator('#btnAutoAsteroids');

    await expect(html).toHaveClass(/reduced-motion/);
    await page.locator('#btnSettings').click();
    await expect(page.locator('#reducedMotionNote')).toBeVisible();
    await expect(page.locator('#btnToggle3D')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#btnToggleEther')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#btnSweep')).toHaveAttribute('aria-pressed', 'true');
    await expect(autoAsteroids).toBeDisabled();
    await expect(autoAsteroids).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => canvasHasVisiblePixels(page.locator('#etherCanvas'))).toBe(true);

    // Un cambio manual guarda el resto de preferencias, incluida la lluvia automática.
    await page.locator('#btnToggle3D').click();
    await expect(page.locator('#btnToggle3D')).toHaveAttribute('aria-pressed', 'false');
    let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')));
    expect(stored).toMatchObject({ is3DActive: false, autoAsteroids: true, etherActive: true, sweepMode: true });
    await page.locator('#btnToggle3D').click();
    await expect(page.locator('#btnToggle3D')).toHaveAttribute('aria-pressed', 'true');

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(html).not.toHaveClass(/reduced-motion/);
    await expect(page.locator('#reducedMotionNote')).toBeHidden();
    await expect(autoAsteroids).toBeEnabled();
    await expect(autoAsteroids).toHaveAttribute('aria-pressed', 'true');
    for (const id of ['#btnToggle3D', '#btnToggleEther', '#btnSweep']) {
      await expect(page.locator(id)).toHaveAttribute('aria-pressed', 'true');
    }
    stored = await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')));
    expect(stored.autoAsteroids).toBe(true);

    expect(errors).toEqual([]);
  });

  test('los toggles manuales de 3D, éter y segundero siguen funcionando con movimiento reducido', async ({ page }) => {
    const errors = await openClock(page);
    await page.locator('#btnSettings').click();

    await page.locator('#btnToggleEther').click();
    await expect(page.locator('#btnToggleEther')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => canvasHasVisiblePixels(page.locator('#etherCanvas'))).toBe(true);

    const secondHand = page.locator('#secondHand');
    const beforeSweep = await secondHand.getAttribute('transform');
    await page.locator('#btnSweep').click();
    await expect(page.locator('#btnSweep')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => secondHand.getAttribute('transform'), { timeout: 1_000 }).not.toBe(beforeSweep);

    await page.locator('#btnToggle3D').click();
    await expect(page.locator('#btnToggle3D')).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => {
      const stage = document.getElementById('stage');
      const rect = stage.getBoundingClientRect();
      stage.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true,
        pointerType: 'mouse',
        isPrimary: true,
        clientX: rect.left + rect.width * 0.85,
        clientY: rect.top + rect.height * 0.2,
      }));
    });
    await expect.poll(() => page.evaluate(() => document.getElementById('watchRoot').style.getPropertyValue('--tilt-y'))).not.toBe('0deg');

    // La lluvia automática sigue deshabilitada y no se guarda como activada.
    await page.locator('#btnAutoAsteroids').evaluate((button) => button.click());
    await expect(page.locator('#btnAutoAsteroids')).toHaveAttribute('aria-pressed', 'false');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')));
    expect(stored).toMatchObject({ is3DActive: true, etherActive: true, sweepMode: true, autoAsteroids: false });

    expect(errors).toEqual([]);
  });
});
