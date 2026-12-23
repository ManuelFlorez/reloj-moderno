import { test, expect } from '@playwright/test';
import { openClock } from './helpers.js';

const PREFS = 'reloj-preferencias-v1';
const ALL_OFF = {
  autoAsteroids: false, minuteFlash: false, secondPulse: false, centerWaves: false, orbitComet: false,
  glassGlare: false, constellationReveal: false, etherTide: false, eclipse: false,
};

const open = async (page, preferences = ALL_OFF) => {
  await page.addInitScript(([key, value]) => {
    if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
  }, [PREFS, preferences]);
  const errors = await openClock(page);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  return errors;
};
const durations = (page, selector) => page.locator(selector).evaluate((el) => el.getAnimations().map((a) => a.effect.getTiming().duration));
const status = (page) => page.locator('#previewStatus');

test.describe('atajos de vista previa con movimiento normal', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('las teclas 1 a 9 lanzan cada animación aunque sus interruptores estén apagados', async ({ page }) => {
    const errors = await open(page);
    // El reloj debe terminar de ensamblarse para que las capas sean visibles.
    await expect.poll(() => page.locator('#watchRoot').evaluate((el) => el.classList.contains('exploded'))).toBe(false);
    const fx = page.locator('#energyFx');

    await page.keyboard.press('1');
    await expect.poll(() => durations(page, '.energy-flash')).toEqual([1200]);
    await expect(status(page)).toHaveText('Vista previa: Destello de minuto');

    await page.keyboard.press('2');
    await expect.poll(() => durations(page, '.energy-flash')).toContain(1800);
    await expect(status(page)).toHaveText('Vista previa: Destello de hora');

    await page.keyboard.press('3');
    await expect.poll(() => durations(page, '.energy-pulse')).toEqual([650]);
    await expect.poll(() => durations(page, '.energy-pulse'), { timeout: 3000 }).toHaveLength(1); // los demás latidos llegan escalonados
    await expect(status(page)).toHaveText('Vista previa: Latido del segundero');

    await page.keyboard.press('4');
    await expect(fx).toHaveClass(/fx-waves-preview/);
    const waves = await page.locator('.energy-wave').evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName));
    expect(waves).toEqual(['energyWave', 'energyWave', 'energyWave']);

    await page.keyboard.press('5');
    await expect(fx).toHaveClass(/fx-comet-preview/);
    await expect.poll(() => durations(page, '.energy-comet')).toContain(4000);

    await page.keyboard.press('6');
    await expect(fx).toHaveClass(/fx-glare-preview/);
    await expect.poll(() => durations(page, '#glassGlareSheen')).toEqual([1600]);

    await page.keyboard.press('7');
    await expect(page.locator('#zodiacOverlay')).toHaveClass(/visible/);
    await expect(status(page)).toHaveText('Vista previa: Constelaciones');

    await page.keyboard.press('8');
    await expect(page.locator('#etherCanvas')).toHaveAttribute('data-tide', 'active');

    await page.keyboard.press('9');
    await expect.poll(() => durations(page, '.eclipse-moon')).toEqual([12000]);
    await expect(status(page)).toHaveText('Vista previa: Eclipse');

    // Las previsualizaciones no cambian las preferencias guardadas.
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), PREFS);
    expect(stored).toMatchObject({ eclipse: false, etherTide: false, glassGlare: false });
    expect(errors).toEqual([]);
  });

  test('los atajos respetan modificadores, foco en un botón y el panel abierto', async ({ page }) => {
    await open(page);
    await expect.poll(() => page.locator('#watchRoot').evaluate((el) => el.classList.contains('exploded'))).toBe(false);

    await page.keyboard.press('Control+1');
    await page.keyboard.press('Shift+1');
    await page.keyboard.press('0');
    expect(await durations(page, '.energy-flash')).toEqual([]);

    await page.locator('#btnAsteroids').focus();
    await page.keyboard.press('1');
    expect(await durations(page, '.energy-flash')).toEqual([]);
    await page.evaluate(() => document.activeElement && document.activeElement.blur());

    await page.locator('#btnSettings').click();
    await expect(page.locator('#previewShortcutsNote')).toContainText('1 destello de minuto');
    await page.keyboard.press('1');
    expect(await durations(page, '.energy-flash')).toEqual([]);
    await page.keyboard.press('Escape');
    await page.evaluate(() => document.activeElement && document.activeElement.blur());

    await page.keyboard.press('1');
    await expect.poll(() => durations(page, '.energy-flash')).toEqual([1200]);
  });

  test('las constelaciones de la vista previa se dibujan poco a poco aunque el interruptor esté apagado', async ({ page }) => {
    await open(page);
    const lit = () => page.locator('#constellationCanvas').evaluate((canvas) => {
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let count = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > 40) count += 1;
      return count;
    });
    await page.keyboard.press('7');
    await expect(page.locator('#zodiacOverlay')).toHaveClass(/visible/);
    const early = await lit();
    await page.waitForTimeout(2300);
    expect(early).toBeLessThan((await lit()) * 0.7);
  });

  test('la marea avisa si el éter está apagado', async ({ page }) => {
    await open(page, { ...ALL_OFF, etherActive: false });
    await page.keyboard.press('8');
    await expect(status(page)).toHaveText('Activa las partículas de éter para ver la marea');
    await expect(page.locator('#etherCanvas')).not.toHaveAttribute('data-tide', 'active');
  });
});

test.describe('atajos de vista previa con movimiento reducido', () => {
  test.use({ reducedMotion: 'reduce' });

  test('no lanzan nada y lo avisan', async ({ page }) => {
    await open(page);
    await page.keyboard.press('1');
    await page.keyboard.press('9');
    await expect(status(page)).toHaveText('Las animaciones no están disponibles con movimiento reducido');
    expect(await durations(page, '.energy-flash')).toEqual([]);
    expect(await durations(page, '.eclipse-moon')).toEqual([]);
  });
});
