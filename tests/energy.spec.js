import { test, expect } from '@playwright/test';
import { openClock } from './helpers.js';

const PREFS = 'reloj-preferencias-v1';
const countAnimations = (page, selector) => page.locator(selector).evaluate((el) => el.getAnimations().length);

test.describe('animaciones de energía con movimiento normal', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('latido del segundero, ondas y cometa están activos por defecto', async ({ page }) => {
    const errors = await openClock(page);
    await expect(page.locator('#energyFx')).toHaveClass(/fx-waves/);
    await expect(page.locator('#energyFx')).toHaveClass(/fx-comet/);

    // El latido se dispara cada segundo (animación de transform y opacity).
    await expect.poll(() => countAnimations(page, '.energy-pulse'), { timeout: 4000 }).toBeGreaterThan(0);

    // Las ondas son tres animaciones CSS escalonadas.
    const waves = await page.locator('.energy-wave').evaluateAll((els) => els.map((el) => getComputedStyle(el).animationName));
    expect(waves).toEqual(['energyWave', 'energyWave', 'energyWave']);

    // El cometa gira una vuelta por minuto (60 s) y arranca en el ángulo del segundo actual.
    const comet = await page.locator('.energy-comet').evaluate((el) => {
      const [animation] = el.getAnimations();
      return { duration: animation.effect.getTiming().duration, state: animation.playState };
    });
    expect(comet).toEqual({ duration: 60000, state: 'running' });
    expect(errors).toEqual([]);
  });

  test('solo anima transform y opacity (sin repintados por frame)', async ({ page }) => {
    await openClock(page);
    await expect.poll(() => countAnimations(page, '.energy-pulse'), { timeout: 4000 }).toBeGreaterThan(0);
    const properties = await page.locator('#energyFx').evaluate((el) => {
      const names = new Set();
      el.getAnimations({ subtree: true }).forEach((animation) => {
        animation.effect.getKeyframes().forEach((frame) => {
          Object.keys(frame).filter((key) => !['offset', 'easing', 'composite', 'computedOffset'].includes(key)).forEach((key) => names.add(key));
        });
      });
      return [...names].sort();
    });
    expect(properties).toEqual(['opacity', 'transform']);
  });

  test('el destello se dispara al cambiar de minuto y es más largo en la hora', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-05T10:59:57') });
    await openClock(page);
    await page.clock.runFor(1000);
    expect(await countAnimations(page, '.energy-flash')).toBe(0);

    // 10:59:58 → 11:00:01: cambia el minuto y la hora.
    await page.clock.runFor(3000);
    await expect.poll(() => page.locator('.energy-flash').evaluate((el) => el.getAnimations().map((a) => a.effect.getTiming().duration))).toEqual([1800]);

    // Un minuto normal (11:00 → 11:01) dura menos.
    await page.clock.runFor(2500);
    await page.clock.runFor(58000);
    const durations = await page.locator('.energy-flash').evaluate((el) => el.getAnimations().map((a) => a.effect.getTiming().duration));
    expect(durations.every((duration) => duration === 1200 || duration === 1800)).toBe(true);
    expect(durations).toContain(1200);
  });

  test('cada animación se puede desactivar desde Ajustes y la preferencia persiste', async ({ page }) => {
    await openClock(page);
    await page.locator('#btnSettings').click();

    await page.locator('#btnCenterWaves').click();
    await page.locator('#btnOrbitComet').click();
    await page.locator('#btnSecondPulse').click();
    await page.locator('#btnMinuteFlash').click();

    for (const id of ['#btnCenterWaves', '#btnOrbitComet', '#btnSecondPulse', '#btnMinuteFlash']) {
      await expect(page.locator(id)).toHaveAttribute('aria-pressed', 'false');
    }
    await expect(page.locator('#energyFx')).not.toHaveClass(/fx-waves/);
    await expect(page.locator('#energyFx')).not.toHaveClass(/fx-comet/);
    expect(await page.locator('.energy-comet').evaluate((el) => el.getAnimations()[0].playState)).toBe('paused');

    // Sin latido: tras más de un segundo no hay animaciones nuevas en la corona.
    await page.waitForTimeout(1300);
    expect(await countAnimations(page, '.energy-pulse')).toBe(0);

    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), PREFS);
    expect(stored).toMatchObject({ minuteFlash: false, secondPulse: false, centerWaves: false, orbitComet: false });

    await page.reload();
    await expect(page.locator('#energyFx')).not.toHaveClass(/fx-waves/);
    await page.locator('#btnSettings').click();
    await expect(page.locator('#btnOrbitComet')).toHaveAttribute('aria-pressed', 'false');
  });
});

test.describe('animaciones de energía con movimiento reducido', () => {
  test.use({ reducedMotion: 'reduce' });

  test('quedan ocultas, sus botones deshabilitados y las preferencias intactas', async ({ page }) => {
    await page.addInitScript((key) => {
      if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify({ orbitComet: true, minuteFlash: true }));
    }, PREFS);
    await openClock(page);
    await expect(page.locator('#energyFx')).toBeHidden();
    await page.locator('#btnSettings').click();
    for (const id of ['#btnMinuteFlash', '#btnSecondPulse', '#btnCenterWaves', '#btnOrbitComet']) {
      await expect(page.locator(id)).toBeDisabled();
      await expect(page.locator(id)).toHaveAttribute('aria-pressed', 'false');
    }
    await page.waitForTimeout(1300);
    expect(await countAnimations(page, '.energy-pulse')).toBe(0);
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), PREFS);
    expect(stored).toMatchObject({ orbitComet: true, minuteFlash: true });
  });
});
