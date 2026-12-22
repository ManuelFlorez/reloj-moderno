import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { openClock } from './helpers.js';

// Los tests de movimiento normal fijan la preferencia para que el resultado
// no dependa de la configuración del sistema operativo del runner.
test.use({ reducedMotion: 'no-preference' });

test('cambia de paleta Cian a Oro en caliente, actualiza SVG y canvas, y persiste', async ({ page }) => {
  const errors = await openClock(page);
  const html = page.locator('html');
  const metaTheme = page.locator('meta[name="theme-color"]');

  await expect(html).toHaveAttribute('data-theme', 'cian');
  await expect(metaTheme).toHaveAttribute('content', '#030408');
  await expect(page.locator('#btnSettings')).toBeVisible();

  await page.evaluate(() => { window.__themeMarker = true; });
  await page.locator('#btnSettings').click();
  const btnTheme = page.locator('#btnTheme');
  await expect(btnTheme).toContainText('Tema: Cian');
  await expect(btnTheme).toHaveAccessibleName('Tema: Cian. Cambiar paleta de color');
  await btnTheme.click();

  await expect(html).toHaveAttribute('data-theme', 'oro');
  await expect(btnTheme).toContainText('Tema: Oro');
  await expect(btnTheme).toHaveAccessibleName('Tema: Oro. Cambiar paleta de color');
  await expect(metaTheme).toHaveAttribute('content', '#060403');
  expect(await page.evaluate(() => window.__themeMarker)).toBe(true);

  const themeStyles = await page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    return {
      accent: root.getPropertyValue('--accent-primary').trim(),
      accentRgb: root.getPropertyValue('--accent-primary-rgb').trim(),
      svgFill: getComputedStyle(document.querySelector('.svg-accent-fill')).fill,
      starFill: getComputedStyle(document.querySelector('#starfieldLayer circle')).fill,
      barBackground: getComputedStyle(document.querySelector('.control-bar')).backgroundColor,
    };
  });
  expect(themeStyles.accent).toBe('#f5c451');
  expect(themeStyles.accentRgb).toBe('245, 196, 81');
  expect(themeStyles.svgFill).toBe('rgb(245, 196, 81)');
  expect(themeStyles.starFill).toMatch(/^rgb\(/);
  expect(themeStyles.barBackground).toBe('rgba(20, 15, 8, 0.78)');

  // El canvas de éter se regenera con la paleta cálida sin recargar.
  const isWarmCanvas = () => page.locator('#etherCanvas').evaluate((canvas) => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let warm = 0;
    let cyan = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 12) continue;
      if (data[i] > data[i + 2] + 20) warm += 1;
      if (data[i + 2] > data[i] + 20) cyan += 1;
    }
    return { warm, cyan };
  });
  await expect.poll(async () => {
    const counts = await isWarmCanvas();
    return counts.warm > 0 && counts.cyan === 0;
  }).toBe(true);

  await page.keyboard.press('Escape');
  await page.locator('#btnAsteroids').click();
  await expect(page.locator('#zodiacOverlay')).toHaveClass(/visible/);
  const constellationWarm = await page.locator('#constellationCanvas').evaluate((canvas) => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let warm = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] >= 40 && data[i] > data[i + 2] + 20) warm += 1;
    }
    return warm;
  });
  expect(constellationWarm).toBeGreaterThan(0);

  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')).theme)).toBe('oro');

  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'oro');
  await expect(metaTheme).toHaveAttribute('content', '#060403');
  await page.locator('#btnSettings').click();
  await expect(page.locator('#btnTheme')).toContainText('Tema: Oro');
  await page.locator('#btnTheme').click();
  await expect(html).toHaveAttribute('data-theme', 'cian');
  await expect(metaTheme).toHaveAttribute('content', '#030408');

  expect(errors).toEqual([]);
});

test('restaura tema y formato de 12 h guardados y mantiene compatibilidad con preferencias antiguas', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('reloj-preferencias-v1', JSON.stringify({
      is3DActive: true,
      etherActive: true,
      sweepMode: true,
      lumeActive: false,
      autoAsteroids: false,
      theme: 'oro',
      hourFormat: '12',
    }));
  });
  const errors = await openClock(page);
  const html = page.locator('html');

  await expect(html).toHaveAttribute('data-theme', 'oro');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#060403');
  await expect(page.locator('#digitalClock')).toHaveText(/^\d{2}:\d{2}:\d{2} (a\. m\.|p\. m\.)$/);
  await expect(page.locator('#digitalDate')).toHaveText(/^\d{2}\/\d{2}\/\d{4}$/);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-primary').trim())).toBe('#f5c451');

  await page.locator('#btnSettings').click();
  await expect(page.locator('#btnTheme')).toContainText('Tema: Oro');
  await expect(page.locator('#btnHourFormat')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btnAutoAsteroids')).toHaveAttribute('aria-pressed', 'false');

  const htmlSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  expect(htmlSource.indexOf('js/bootstrap.js')).toBeGreaterThan(-1);
  expect(htmlSource.indexOf('js/bootstrap.js')).toBeLessThan(htmlSource.indexOf('styles.css'));

  expect(errors).toEqual([]);
});

test('las preferencias antiguas sin tema ni formato horario usan los valores por defecto', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('reloj-preferencias-v1', JSON.stringify({
      is3DActive: true,
      etherActive: true,
      sweepMode: true,
      lumeActive: true,
      autoAsteroids: false,
    }));
  });
  const errors = await openClock(page);

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cian');
  await expect(page.locator('#digitalClock')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  await expect(page.locator('#digitalDate')).toHaveText(/^\d{2}\/\d{2}\/\d{4}$/);
  await page.locator('#btnSettings').click();
  await expect(page.locator('#btnHourFormat')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#btnTheme')).toContainText('Tema: Cian');
  await expect(page.locator('#btnLume')).toHaveAttribute('aria-pressed', 'true');

  expect(errors).toEqual([]);
});
