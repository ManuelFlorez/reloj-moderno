import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { openClock } from './helpers.js';

// Los tests de movimiento normal fijan la preferencia para que el resultado
// no dependa de la configuración del sistema operativo del runner.
test.use({ reducedMotion: 'no-preference' });

const THEME_CASES = [
  {
    id: 'cian',
    label: 'Cian',
    themeColor: '#030408',
    accent: '#00f2ff',
    accentRgb: 'rgb(0, 242, 255)',
    gear: 'rgb(203, 213, 225)',
    bar: 'rgba(10, 13, 22, 0.78)',
  },
  {
    id: 'oro',
    label: 'Oro',
    themeColor: '#060403',
    accent: '#f5c451',
    accentRgb: 'rgb(245, 196, 81)',
    gear: 'rgb(203, 213, 225)',
    bar: 'rgba(20, 15, 8, 0.78)',
  },
  {
    id: 'esmeralda',
    label: 'Esmeralda',
    themeColor: '#030806',
    accent: '#34d399',
    accentRgb: 'rgb(52, 211, 153)',
    gear: 'rgb(215, 245, 228)',
    bar: 'rgba(8, 20, 15, 0.78)',
  },
];

test('el selector recorre los temas, actualiza SVG, materiales, canvas y persiste', async ({ page }) => {
  const errors = await openClock(page);
  const html = page.locator('html');
  const metaTheme = page.locator('meta[name="theme-color"]');

  await expect(html).toHaveAttribute('data-theme', 'cian');
  await expect(metaTheme).toHaveAttribute('content', '#030408');
  await expect(page.locator('#btnSettings')).toBeVisible();

  await page.evaluate(() => { window.__themeMarker = true; });
  await page.locator('#btnSettings').click();
  const themeSelect = page.getByLabel('Tema');
  await expect(themeSelect).toHaveValue('cian');
  await expect(themeSelect.locator('option')).toHaveText(['Cian', 'Oro', 'Esmeralda', 'Cinco elementos']);

  const readThemeStyles = () => page.evaluate(() => {
    const root = getComputedStyle(document.documentElement);
    return {
      accent: root.getPropertyValue('--accent-primary').trim(),
      accentRgb: root.getPropertyValue('--accent-primary-rgb').trim(),
      svgFill: getComputedStyle(document.querySelector('.svg-accent-fill')).fill,
      gear: getComputedStyle(document.querySelector('#gearTitanium stop')).stopColor,
      tick: getComputedStyle(document.querySelector('.dial-minute-tick')).stroke,
      barBackground: getComputedStyle(document.querySelector('.control-bar')).backgroundColor,
    };
  });

  for (const theme of THEME_CASES.slice(1)) {
    await themeSelect.selectOption(theme.id);

    await expect(html).toHaveAttribute('data-theme', theme.id);
    await expect(metaTheme).toHaveAttribute('content', theme.themeColor);
    await expect(themeSelect).toHaveValue(theme.id);
    expect(await page.evaluate(() => window.__themeMarker)).toBe(true);

    const styles = await readThemeStyles();
    expect(styles.accent).toBe(theme.accent);
    expect(styles.accentRgb).toBe(theme.accentRgb.replace(/^rgb\(|\)$/g, ''));
    expect(styles.svgFill).toBe(theme.accentRgb);
    expect(styles.gear).toBe(theme.gear);
    expect(styles.barBackground).toBe(theme.bar);
  }

  // El canvas de éter se regenera con la paleta del tema sin recargar.
  const readEtherCanvas = () => page.locator('#etherCanvas').evaluate((canvas) => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let warm = 0;
    let cyan = 0;
    let green = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] < 12) continue;
      if (data[i] > data[i + 2] + 20) warm += 1;
      if (data[i + 2] > data[i] + 20) cyan += 1;
      if (data[i + 1] > data[i + 2] + 20) green += 1;
    }
    return { warm, cyan, green };
  });
  await expect.poll(async () => {
    const counts = await readEtherCanvas();
    return counts.green > 0 && counts.warm === 0;
  }).toBe(true);

  // La constelación de Esmeralda también usa la paleta verde.
  await page.keyboard.press('Escape');
  await page.locator('#btnAsteroids').click();
  await expect(page.locator('#zodiacOverlay')).toHaveClass(/visible/);
  // La constelación se dibuja poco a poco: se espera a que aparezcan píxeles verdes.
  await expect.poll(() => page.locator('#constellationCanvas').evaluate((canvas) => {
    const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
    let green = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 3] >= 40 && data[i + 1] > data[i + 2] + 20) green += 1;
    }
    return green;
  })).toBeGreaterThan(0);

  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')).theme)).toBe('esmeralda');

  await page.reload();
  await expect(html).toHaveAttribute('data-theme', 'esmeralda');
  await expect(metaTheme).toHaveAttribute('content', '#030806');
  await page.locator('#btnSettings').click();
  await expect(page.getByLabel('Tema')).toHaveValue('esmeralda');
  await page.getByLabel('Tema').selectOption('cian');
  await expect(html).toHaveAttribute('data-theme', 'cian');
  await expect(metaTheme).toHaveAttribute('content', '#030408');

  expect(errors).toEqual([]);
});

test('restaura tema, formato de fecha y formato de 12 h guardados', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('reloj-preferencias-v1', JSON.stringify({
      is3DActive: true,
      etherActive: true,
      sweepMode: true,
      lumeActive: false,
      autoAsteroids: false,
      theme: 'oro',
      hourFormat: '12',
      dateFormat: 'iso',
    }));
  });
  const errors = await openClock(page);
  const html = page.locator('html');

  await expect(html).toHaveAttribute('data-theme', 'oro');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#060403');
  await expect(page.locator('#digitalClock')).toHaveText(/^\d{2}:\d{2}:\d{2} (a\. m\.|p\. m\.)$/);
  await expect(page.locator('#digitalDate')).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
  expect(await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-primary').trim())).toBe('#f5c451');

  await page.locator('#btnSettings').click();
  await expect(page.getByLabel('Tema')).toHaveValue('oro');
  await expect(page.getByLabel('Formato de fecha')).toHaveValue('iso');
  await expect(page.locator('#btnHourFormat')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btnAutoAsteroids')).toHaveAttribute('aria-pressed', 'false');

  // bootstrap.js aplica el tema antes de pintar y de cargar los estilos.
  const htmlSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  expect(htmlSource.indexOf('js/bootstrap.js')).toBeGreaterThan(-1);
  expect(htmlSource.indexOf('js/bootstrap.js')).toBeLessThan(htmlSource.indexOf('styles.css'));

  expect(errors).toEqual([]);
});

test('las preferencias antiguas sin tema, fecha ni formato horario usan los valores por defecto', async ({ page }) => {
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
  await expect(page.getByLabel('Tema')).toHaveValue('cian');
  await expect(page.getByLabel('Formato de fecha')).toHaveValue('dmy');
  await expect(page.locator('#btnHourFormat')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#btnLume')).toHaveAttribute('aria-pressed', 'true');

  expect(errors).toEqual([]);
});

test('un tema o formato de fecha desconocido vuelve a los valores por defecto', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('reloj-preferencias-v1', JSON.stringify({ theme: 'violeta', dateFormat: 'xx' }));
  });
  const errors = await openClock(page);

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cian');
  await expect(page.locator('#digitalDate')).toHaveText(/^\d{2}\/\d{2}\/\d{4}$/);
  await page.locator('#btnSettings').click();
  await expect(page.getByLabel('Tema')).toHaveValue('cian');
  await expect(page.getByLabel('Formato de fecha')).toHaveValue('dmy');

  expect(errors).toEqual([]);
});
