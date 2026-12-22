import { test, expect } from '@playwright/test';
import { openClock } from './helpers.js';

// Los tests de movimiento normal fijan la preferencia para que el resultado
// no dependa de la configuración del sistema operativo del runner.
test.use({ reducedMotion: 'no-preference' });

test('el reloj digital muestra HH:MM:SS, un datetime coherente y se actualiza', async ({ page }) => {
  const errors = await openClock(page);
  const digital = page.locator('#digitalClock');

  await expect(digital).toHaveText(/^\d{2}:\d{2}:\d{2}$/);

  // Lee texto y datetime de forma atómica para evitar carreras en el cambio de segundo.
  const readDigital = () => digital.evaluate((element) => ({
    text: element.textContent,
    datetime: element.getAttribute('datetime'),
  }));

  const initial = await readDigital();
  expect(initial.text).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  expect(initial.datetime).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/);
  expect(initial.datetime.slice(11)).toBe(initial.text);

  const parsed = new Date(initial.datetime);
  expect(Number.isNaN(parsed.getTime())).toBe(false);
  expect(Math.abs(Date.now() - parsed.getTime())).toBeLessThan(5_000);

  // El texto debe cambiar al avanzar el reloj (como máximo ~1 s después).
  await expect
    .poll(() => digital.textContent(), { timeout: 3_000 })
    .not.toBe(initial.text);

  const updated = await readDigital();
  expect(updated.text).toMatch(/^\d{2}:\d{2}:\d{2}$/);
  expect(updated.datetime.slice(11)).toBe(updated.text);

  expect(errors).toEqual([]);
});

test('muestra la fecha local, alterna 12/24 h y conserva el datetime ISO', async ({ page }) => {
  const fixed = new Date(2026, 0, 5, 7, 5, 9);
  await page.clock.install({ time: fixed });
  await page.clock.pauseAt(fixed);
  const errors = await openClock(page);
  await page.clock.runFor(100);

  const digital = page.locator('#digitalClock');
  const date = page.locator('#digitalDate');
  await expect(digital).toHaveText('07:05:09');
  await expect(date).toHaveText('05/01/2026');
  await expect(digital).toHaveAttribute('datetime', '2026-01-05T07:05:09');

  await page.locator('#btnSettings').click();
  const btnHourFormat = page.locator('#btnHourFormat');
  await expect(btnHourFormat).toHaveText('Formato 12 h');
  await expect(btnHourFormat).toHaveAttribute('aria-pressed', 'false');

  await btnHourFormat.click();
  await expect(btnHourFormat).toHaveAttribute('aria-pressed', 'true');
  await expect(digital).toHaveText('07:05:09 a. m.');
  await expect(digital).toHaveAttribute('datetime', '2026-01-05T07:05:09');
  await expect(date).toHaveText('05/01/2026');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')).hourFormat)).toBe('12');

  await btnHourFormat.click();
  await expect(btnHourFormat).toHaveAttribute('aria-pressed', 'false');
  await expect(digital).toHaveText('07:05:09');
  await expect(digital).toHaveAttribute('datetime', '2026-01-05T07:05:09');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')).hourFormat)).toBe('24');

  expect(errors).toEqual([]);
});

test('el formato de fecha es configurable y el datetime sigue en ISO', async ({ page }) => {
  const fixed = new Date(2026, 0, 5, 7, 5, 9);
  await page.clock.install({ time: fixed });
  await page.clock.pauseAt(fixed);
  const errors = await openClock(page);
  await page.clock.runFor(100);

  const date = page.locator('#digitalDate');
  const digital = page.locator('#digitalClock');
  await expect(date).toHaveText('05/01/2026');

  await page.locator('#btnSettings').click();
  const dateFormat = page.getByLabel('Formato de fecha');
  await expect(dateFormat).toHaveValue('dmy');
  await expect(dateFormat.locator('option')).toHaveText(['DD/MM/AAAA', 'AAAA-MM-DD', 'DD-MM-AAAA']);

  await dateFormat.selectOption('iso');
  await expect(date).toHaveText('2026-01-05');
  await expect(digital).toHaveAttribute('datetime', '2026-01-05T07:05:09');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')).dateFormat)).toBe('iso');

  await dateFormat.selectOption('dmy-dash');
  await expect(date).toHaveText('05-01-2026');
  await expect(digital).toHaveAttribute('datetime', '2026-01-05T07:05:09');
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')).dateFormat)).toBe('dmy-dash');

  // La preferencia sobrevive a la recarga y el reloj simulado mantiene la fecha.
  await page.reload();
  await page.clock.runFor(100);
  await expect(page.locator('#digitalDate')).toHaveText('05-01-2026');
  await page.locator('#btnSettings').click();
  await expect(page.getByLabel('Formato de fecha')).toHaveValue('dmy-dash');

  expect(errors).toEqual([]);
});
