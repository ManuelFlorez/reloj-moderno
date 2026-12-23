import { test, expect } from '@playwright/test';
import { openClock } from './helpers.js';

const PREFS = 'reloj-preferencias-v1';
const seedPreferences = (page, preferences) => page.addInitScript(([key, value]) => {
  localStorage.setItem(key, JSON.stringify(value));
}, [PREFS, preferences]);

const constellationPixels = (page) => page.locator('#constellationCanvas').evaluate((canvas) => {
  const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
  let lit = 0;
  for (let i = 3; i < data.length; i += 4) if (data[i] > 40) lit += 1;
  return lit;
});

test.describe('animaciones de costo medio con movimiento normal', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('el reflejo de cristal se desplaza en sentido contrario a la inclinación y vuelve al centro', async ({ page }) => {
    const errors = await openClock(page);
    const sheen = page.locator('#glassGlareSheen');
    await expect(page.locator('.glass-glare')).toBeVisible();
    const translate = () => sheen.evaluate((el) => {
      const matrix = new DOMMatrix(getComputedStyle(el).transform);
      return [Math.round(matrix.m41), Math.round(matrix.m42)];
    });

    const box = await page.locator('#stage').boundingBox();
    // Ratón arriba a la derecha: el reflejo se va hacia la izquierda y abajo. Se mueve
    // en cada intento porque la inclinación se ignora mientras el reloj se ensambla.
    let wiggle = 0;
    await expect.poll(async () => {
      wiggle = (wiggle + 1) % 2;
      await page.mouse.move(box.x + box.width * (0.9 + wiggle * 0.02), box.y + box.height * 0.1);
      const [x, y] = await translate();
      return x < 0 && y > 0;
    }, { timeout: 10000, intervals: [250] }).toBe(true);

    await page.mouse.move(box.x + box.width * 0.5, box.y - 40);
    await expect.poll(translate, { timeout: 3000 }).toEqual([0, 0]);
    expect(errors).toEqual([]);
  });

  test('las constelaciones se dibujan poco a poco y se pueden mostrar de golpe', async ({ page }) => {
    await seedPreferences(page, { autoAsteroids: false });
    await openClock(page);
    await page.locator('#btnAsteroids').click();
    await expect(page.locator('#zodiacOverlay')).toHaveClass(/visible/);

    const early = await constellationPixels(page);
    await page.waitForTimeout(2300);
    const full = await constellationPixels(page);
    expect(full).toBeGreaterThan(0);
    expect(early).toBeLessThan(full * 0.7);

    // Sin la animación, la constelación aparece completa al instante.
    await page.locator('#btnSettings').click();
    await page.locator('#btnConstellationReveal').click();
    await expect(page.locator('#btnConstellationReveal')).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
    await page.locator('#btnAsteroids').click();
    await page.waitForTimeout(120);
    const instant = await constellationPixels(page);
    expect(instant).toBeGreaterThan(full * 0.8);
  });

  test('cada hora el éter hace una marea en espiral y después se calma', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-05T10:59:57') });
    await openClock(page);
    const ether = page.locator('#etherCanvas');
    await page.clock.runFor(1500);
    await expect(ether).not.toHaveAttribute('data-tide', 'active');

    await page.clock.runFor(2500); // pasa a las 11:00:00
    await expect(ether).toHaveAttribute('data-tide', 'active');

    await page.clock.runFor(6000);
    await expect(ether).not.toHaveAttribute('data-tide', 'active');
  });

  test('a y media la luna cruza la esfera y la atenúa; los interruptores lo desactivan', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-05T11:29:57') });
    await openClock(page);
    const moon = page.locator('.eclipse-moon');
    const shade = page.locator('.eclipse-shade');
    const timing = (locator) => locator.evaluate((el) => el.getAnimations().map((animation) => ({
      duration: animation.effect.getTiming().duration,
      properties: Object.keys(animation.effect.getKeyframes()[0]).filter((key) => !['offset', 'easing', 'composite', 'computedOffset'].includes(key)),
    })));

    expect(await timing(moon)).toEqual([]);
    await page.clock.runFor(3500); // 11:30:00
    await expect.poll(() => timing(moon)).toEqual([{ duration: 12000, properties: ['transform'] }]);
    await expect.poll(() => timing(shade)).toEqual([{ duration: 12000, properties: ['opacity'] }]);

    // A mitad del cruce la sombra llega a su máximo.
    await page.clock.runFor(6000);
    await expect.poll(() => shade.evaluate((el) => Number(getComputedStyle(el).opacity))).toBeGreaterThan(0.4);

    // El interruptor de Ajustes lo apaga y la preferencia se guarda.
    await page.locator('#btnSettings').click();
    await page.locator('#btnEclipse').click();
    await expect(page.locator('#btnEclipse')).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), PREFS);
    expect(stored).toMatchObject({ eclipse: false, glassGlare: true, etherTide: true, constellationReveal: true });
  });

  test('con el eclipse desactivado la luna no cruza a la media hora', async ({ page }) => {
    await seedPreferences(page, { eclipse: false });
    await page.clock.install({ time: new Date('2026-01-05T11:29:57') });
    await openClock(page);
    await page.clock.runFor(5000); // 11:30:02
    expect(await page.locator('.eclipse-moon').evaluate((el) => el.getAnimations().length)).toBe(0);
    expect(await page.locator('.eclipse-shade').evaluate((el) => el.getAnimations().length)).toBe(0);
  });
});

test.describe('animaciones de costo medio con movimiento reducido', () => {
  test.use({ reducedMotion: 'reduce' });

  test('los interruptores quedan deshabilitados y las constelaciones aparecen completas', async ({ page }) => {
    await seedPreferences(page, { autoAsteroids: false, glassGlare: true, eclipse: true });
    await openClock(page);
    await page.locator('#btnSettings').click();
    for (const id of ['#btnGlassGlare', '#btnConstellationReveal', '#btnEtherTide', '#btnEclipse']) {
      await expect(page.locator(id)).toBeDisabled();
      await expect(page.locator(id)).toHaveAttribute('aria-pressed', 'false');
    }
    await page.keyboard.press('Escape');
    await page.locator('#btnAsteroids').click();
    await expect(page.locator('#zodiacOverlay')).toHaveClass(/visible/);
    const first = await constellationPixels(page);
    await page.waitForTimeout(150);
    expect(first).toBeGreaterThan(0);
    expect(await constellationPixels(page)).toBe(first);
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), PREFS);
    expect(stored).toMatchObject({ glassGlare: true, eclipse: true });
  });
});
