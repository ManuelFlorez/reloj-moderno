import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { analyzeAssets } from '../scripts/check-assets.mjs';
import { openClock } from './helpers.js';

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

  await expect(page.locator('#btnSettings')).toBeVisible();
  await expect(page.locator('#settingsPanel')).toBeHidden();

  // La fuente Inter autoalojada debe cargarse sin peticiones externas.
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('16px Inter'))).toBe(true);

  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

test('incluye licencia MIT, metadatos sociales e imagen de vista previa 1200x630', async ({ page }) => {
  const errors = await openClock(page);

  const license = readFileSync(new URL('../LICENSE', import.meta.url), 'utf8');
  expect(license).toContain('MIT License');
  expect(license).toContain('Copyright (c) 2026 Manuel Florez');
  const readme = readFileSync(new URL('../README.md', import.meta.url), 'utf8');
  expect(readme).toContain('[MIT](LICENSE)');

  const baseUrl = 'https://manuelflorez.github.io/reloj-moderno/';
  const meta = (selector) => page.locator(selector).getAttribute('content');

  await expect(page.locator('meta[property="og:type"]')).toHaveAttribute('content', 'website');
  expect(await meta('meta[property="og:title"]')).toMatch(/Reloj Híbrido Moderno Místico 3D/);
  expect(await meta('meta[property="og:description"]')).toMatch(/\S/);
  expect(await meta('meta[property="og:url"]')).toBe(baseUrl);
  expect(await meta('meta[property="og:image"]')).toBe(`${baseUrl}og-image.png`);
  expect(await meta('meta[property="og:image:width"]')).toBe('1200');
  expect(await meta('meta[property="og:image:height"]')).toBe('630');
  expect(await meta('meta[property="og:image:alt"]')).toMatch(/\S/);
  expect(await meta('meta[name="twitter:card"]')).toBe('summary_large_image');
  expect(await meta('meta[name="twitter:image"]')).toBe(`${baseUrl}og-image.png`);

  const png = readFileSync(new URL('../og-image.png', import.meta.url));
  expect(png.subarray(0, 8).toString('hex')).toBe('89504e470d0a1a0a');
  expect(png.readUInt32BE(16)).toBe(1200);
  expect(png.readUInt32BE(20)).toBe(630);

  // El workflow de Pages debe publicar la imagen social y el resto de assets coherentes.
  const { errors: assetErrors, assets } = analyzeAssets();
  expect(assetErrors).toEqual([]);
  expect(assets.metaImages).toContain('og-image.png');
  expect(assets.published).toContain('og-image.png');

  expect(errors).toEqual([]);
});

test('los selectores de tema y fecha se generan desde el registro de ClockCore', async ({ page }) => {
  const errors = await openClock(page);
  await page.locator('#btnSettings').click();

  const expected = await page.evaluate(() => ({
    themes: window.ClockCore.THEME_IDS.map((id) => [id, window.ClockCore.THEMES[id].label]),
    dates: window.ClockCore.DATE_FORMAT_IDS.map((id) => [id, window.ClockCore.DATE_FORMATS[id].label]),
  }));
  const options = (selector) => page.locator(`${selector} option`)
    .evaluateAll((nodes) => nodes.map((node) => [node.value, node.textContent]));

  expect(await options('#themeSelect')).toEqual(expected.themes);
  expect(await options('#dateFormatSelect')).toEqual(expected.dates);
  await expect(page.getByLabel('Tema')).toBeVisible();
  await expect(page.getByLabel('Formato de fecha')).toBeVisible();

  expect(errors).toEqual([]);
});

test('los scripts se cargan en el orden documentado y exponen un namespace acotado', async ({ page }) => {
  const errors = await openClock(page);

  const scripts = await page.evaluate(() => Array.from(document.scripts, (script) => script.getAttribute('src')));
  expect(scripts).toEqual([
    'js/clock-core.js',
    'js/preferences.js',
    'js/bootstrap.js',
    'js/pwa.js',
    'js/theme.js',
    'js/dial.js',
    'js/canvas-scene.js',
    'js/assembly.js',
    'js/tilt.js',
    'js/energy.js',
    'js/settings.js',
    'js/app.js',
  ]);

  const namespaces = await page.evaluate(() => Object.keys(window).filter((key) => /^Clock[A-Z]/.test(key)).sort());
  expect(namespaces).toEqual([
    'ClockAssembly', 'ClockCore', 'ClockDial', 'ClockEnergy', 'ClockPWA', 'ClockPreferences',
    'ClockScene', 'ClockSettings', 'ClockTheme', 'ClockTilt',
  ]);

  // app.js es solo composición: se vigila que no vuelva a crecer sin control.
  const appLines = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8').split('\n').length;
  expect(appLines).toBeLessThan(600);

  expect(errors).toEqual([]);
});
