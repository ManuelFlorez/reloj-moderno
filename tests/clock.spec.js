import { test, expect } from '@playwright/test';
import { openClock, canvasHasVisiblePixels } from './helpers.js';

// Los tests de movimiento normal fijan la preferencia para que el resultado
// no dependa de la configuración del sistema operativo del runner.
test.use({ reducedMotion: 'no-preference' });

test('la página carga sin errores y muestra el reloj analógico y el digital', async ({ page }) => {
  const errors = await openClock(page);

  await expect(page).toHaveTitle(/Reloj Híbrido Moderno Místico 3D/);
  await expect(page.locator('#watchRoot')).toBeVisible();
  await expect(page.locator('#watchRoot .watch-layer')).toHaveCount(7);

  for (const layer of ['backplate', 'gears', 'bridges', 'bezel', 'hands', 'core', 'sapphire']) {
    await expect(page.locator(`#watchRoot [data-layer="${layer}"]`)).toHaveCount(1);
  }

  await expect(page.locator('#digitalClock')).toBeVisible();
  await expect(page.locator('#secondHand')).toHaveAttribute('transform', /^rotate\(/);
  await expect(page.locator('#minuteHand')).toHaveAttribute('transform', /^rotate\(/);
  await expect(page.locator('#hourHand')).toHaveAttribute('transform', /^rotate\(/);

  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test('el reloj digital muestra HH:MM:SS, un datetime coherente y se actualiza', async ({ page }) => {
  const errors = await openClock(page);
  const digital = page.locator('#digitalClock');

  await expect(digital).toHaveText(/^\d{2}:\d{2}:\d{2}$/);

  const initialText = await digital.textContent();
  const initialDatetime = await digital.getAttribute('datetime');

  expect(initialText).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  expect(initialDatetime).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
  expect(initialDatetime.slice(11)).toBe(initialText);

  const parsed = new Date(initialDatetime);
  expect(Number.isNaN(parsed.getTime())).toBe(false);
  expect(Math.abs(Date.now() - parsed.getTime())).toBeLessThan(5_000);

  // El texto debe cambiar al avanzar el reloj (como máximo ~1 s después).
  await expect
    .poll(() => digital.textContent(), { timeout: 3_000 })
    .not.toBe(initialText);

  const updatedText = await digital.textContent();
  const updatedDatetime = await digital.getAttribute('datetime');
  expect(updatedText).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  expect(updatedDatetime.slice(11)).toBe(updatedText);

  expect(errors).toEqual([]);
});

test('los toggles actualizan aria-pressed y mantienen etiquetas fijas', async ({ page }) => {
  const errors = await openClock(page);

  const toggles = [
    { id: '#btnToggle3D', label: 'Inclinación 3D', initial: 'true' },
    { id: '#btnToggleEther', label: 'Partículas de éter', initial: 'true' },
    { id: '#btnLume', label: 'Lume', initial: 'false' },
    { id: '#btnSweep', label: 'Segundero fluido', initial: 'true' },
  ];

  for (const toggle of toggles) {
    const button = page.locator(toggle.id);

    await expect(button).toHaveText(toggle.label);
    await expect(button).toHaveAttribute('aria-pressed', toggle.initial);

    await button.click();
    await expect(button).toHaveAttribute(
      'aria-pressed',
      toggle.initial === 'true' ? 'false' : 'true',
    );
    // La etiqueta no debe duplicar el estado (activado/desactivado).
    await expect(button).toHaveText(toggle.label);

    await button.click();
    await expect(button).toHaveAttribute('aria-pressed', toggle.initial);
    await expect(button).toHaveText(toggle.label);
  }

  expect(errors).toEqual([]);
});

test.describe('con prefers-reduced-motion: reduce', () => {
  test.use({ reducedMotion: 'reduce' });

  test('arranca sin animaciones y muestra la constelación sin asteroides', async ({ page }) => {
    const errors = await openClock(page);

    for (const id of ['#btnToggle3D', '#btnToggleEther', '#btnSweep']) {
      await expect(page.locator(id)).toHaveAttribute('aria-pressed', 'false');
    }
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

    await page.locator('#btnAsteroids').click();
    await expect(page.locator('#zodiacOverlay')).toHaveClass(/visible/);
    await expect(page.locator('#zodiacName')).not.toHaveText('');

    // En movimiento reducido se dibuja la constelación, pero no se lanzan
    // asteroides: el canvas debe permanecer completamente transparente.
    await page.waitForTimeout(500);
    expect(await canvasHasVisiblePixels(asteroidCanvas)).toBe(false);

    expect(errors).toEqual([]);
  });
});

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
