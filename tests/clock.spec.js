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

  await expect(page.locator('#btnSettings')).toBeVisible();
  await expect(page.locator('#settingsPanel')).toBeHidden();

  // La fuente Inter autoalojada debe cargarse sin peticiones externas.
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('16px Inter'))).toBe(true);

  await page.waitForTimeout(300);
  expect(errors).toEqual([]);
});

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

test('los toggles actualizan aria-pressed y mantienen etiquetas fijas', async ({ page }) => {
  const errors = await openClock(page);
  await page.locator('#btnSettings').click();
  await expect(page.locator('#settingsPanel')).toBeVisible();

  const toggles = [
    { id: '#btnToggle3D', label: 'Inclinación 3D', initial: 'true' },
    { id: '#btnToggleEther', label: 'Partículas de éter', initial: 'true' },
    { id: '#btnSweep', label: 'Segundero fluido', initial: 'true' },
    { id: '#btnLume', label: 'Lume', initial: 'false' },
    { id: '#btnAutoAsteroids', label: 'Lluvia automática', initial: 'true' },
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

test('el panel de ajustes es un diálogo accesible con foco atrapado y cierre', async ({ page }) => {
  const errors = await openClock(page);
  const btnSettings = page.locator('#btnSettings');
  const panel = page.locator('#settingsPanel');

  await expect(btnSettings).toHaveAttribute('aria-expanded', 'false');
  await expect(btnSettings).toHaveAttribute('aria-controls', 'settingsPanel');
  await expect(panel).toBeHidden();
  await expect(panel).toHaveAttribute('role', 'dialog');
  await expect(panel).toHaveAttribute('aria-modal', 'true');
  await expect(panel).toHaveAttribute('aria-label', 'Ajustes del reloj');

  await btnSettings.click();
  await expect(btnSettings).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();
  await expect(page.locator('#btnToggle3D')).toBeFocused();

  // El foco queda atrapado dentro del panel (último -> primero y primero -> último).
  const lastId = await panel.locator('button:not([disabled])').last().getAttribute('id');
  await page.locator(`#${lastId}`).focus();
  await page.keyboard.press('Tab');
  await expect(page.locator('#btnToggle3D')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator(`#${lastId}`)).toBeFocused();

  // Escape cierra el panel y devuelve el foco al botón que lo abrió.
  await page.keyboard.press('Escape');
  await expect(panel).toBeHidden();
  await expect(btnSettings).toHaveAttribute('aria-expanded', 'false');
  await expect(btnSettings).toBeFocused();

  // Un clic fuera del panel también lo cierra.
  await btnSettings.click();
  await expect(panel).toBeVisible();
  await page.mouse.click(20, 20);
  await expect(panel).toBeHidden();
  await expect(btnSettings).toHaveAttribute('aria-expanded', 'false');

  expect(errors).toEqual([]);
});

test('las preferencias de los controles se guardan en localStorage', async ({ page }) => {
  await openClock(page);

  await page.locator('#btnSettings').click();
  await expect(page.locator('#btnLume')).toHaveAttribute('aria-pressed', 'false');

  await page.locator('#btnLume').click();
  await page.locator('#btnSweep').click();
  await page.locator('#btnAutoAsteroids').click();

  await expect(page.locator('#btnLume')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btnSweep')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#btnAutoAsteroids')).toHaveAttribute('aria-pressed', 'false');

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')));
  expect(stored).toMatchObject({ lumeActive: true, sweepMode: false, autoAsteroids: false });

  await page.reload();
  await expect(page.locator('#watchRoot')).toBeAttached();
  await expect(page.locator('body')).toHaveClass(/lume-active/);
  await expect(page.locator('#btnSettings')).toHaveAttribute('aria-expanded', 'false');

  await page.locator('#btnSettings').click();
  await expect(page.locator('#btnLume')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btnSweep')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#btnAutoAsteroids')).toHaveAttribute('aria-pressed', 'false');
});

test.describe('con prefers-reduced-motion: reduce', () => {
  test.use({ reducedMotion: 'reduce' });

  test('arranca sin animaciones y muestra la constelación sin asteroides', async ({ page }) => {
    const errors = await openClock(page);

    for (const id of ['#btnToggle3D', '#btnToggleEther', '#btnSweep', '#btnAutoAsteroids']) {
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
