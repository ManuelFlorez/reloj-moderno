import { test, expect } from '@playwright/test';
import { openClock } from './helpers.js';

// Prueba mínima para ejecutar en todos los motores (Chromium, Firefox y WebKit):
// carga, reloj digital, tema y panel de ajustes sin usar CDP ni APIs exclusivas.
test.use({ reducedMotion: 'no-preference' });

test('carga, muestra el reloj digital y cambia de tema desde los ajustes', async ({ page }) => {
  const errors = await openClock(page);
  const html = page.locator('html');

  await expect(page).toHaveTitle(/Reloj Híbrido Moderno Místico 3D/);
  await expect(page.locator('#watchRoot')).toBeVisible();
  await expect(page.locator('#digitalClock')).toHaveText(/^\d{2}:\d{2}:\d{2}( (a\. m\.|p\. m\.))?$/);
  await expect(page.locator('#hourHand')).toHaveAttribute('transform', /^rotate\(/);
  await expect(page.locator('#minuteHand')).toHaveAttribute('transform', /^rotate\(/);
  await expect(html).toHaveAttribute('data-theme', 'cian');

  await page.locator('#btnSettings').click();
  const panel = page.locator('#settingsPanel');
  await expect(panel).toBeVisible();
  await expect(page.locator('#btnTheme')).toContainText('Tema: Cian');

  await page.locator('#btnTheme').click();
  await expect(html).toHaveAttribute('data-theme', 'oro');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#060403');
  await expect(page.locator('#btnTheme')).toContainText('Tema: Oro');

  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(page.locator('#btnSettings')).toBeFocused();

  expect(errors).toEqual([]);
});
