import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { openClock } from './helpers.js';

// Los tests de movimiento normal fijan la preferencia para que el resultado
// no dependa de la configuración del sistema operativo del runner.
test.use({ reducedMotion: 'no-preference' });

test('la barra y el panel usan fondo opaco sin blur en móvil y blur progresivo en escritorio', async ({ page }) => {
  const errors = await openClock(page);
  await page.locator('#btnSettings').click();

  const readPanelStyles = () => page.evaluate(() => {
    const read = (selector) => {
      const style = getComputedStyle(document.querySelector(selector));
      return { background: style.backgroundColor, backdrop: style.backdropFilter };
    };
    return { bar: read('.control-bar'), panel: read('.settings-panel') };
  });

  const desktop = await readPanelStyles();
  expect(desktop.bar).toEqual({ background: 'rgba(10, 13, 22, 0.78)', backdrop: 'blur(14px)' });
  expect(desktop.panel).toEqual({ background: 'rgba(10, 13, 22, 0.92)', backdrop: 'blur(14px)' });

  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(async () => (await readPanelStyles()).bar.backdrop).toBe('none');
  const mobile = await readPanelStyles();
  expect(mobile.bar).toEqual({ background: 'rgba(10, 13, 22, 0.94)', backdrop: 'none' });
  expect(mobile.panel).toEqual({ background: 'rgba(10, 13, 22, 0.97)', backdrop: 'none' });

  // En escritorio, prefers-reduced-transparency también desactiva el blur.
  await page.setViewportSize({ width: 1280, height: 720 });
  await expect.poll(async () => (await readPanelStyles()).bar.backdrop).toBe('blur(14px)');
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Emulation.setEmulatedMedia', {
    features: [{ name: 'prefers-reduced-transparency', value: 'reduce' }],
  });
  await expect.poll(async () => (await readPanelStyles()).bar.backdrop).toBe('none');
  const reducedTransparency = await readPanelStyles();
  expect(reducedTransparency.bar.background).toBe('rgba(10, 13, 22, 0.94)');
  expect(reducedTransparency.panel.background).toBe('rgba(10, 13, 22, 0.97)');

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
  // Sin lluvia automática: si el minuto cambiara durante la prueba, la constelación
  // que dispara cada minuto se confundiría con un clic indebido en el backdrop.
  await page.addInitScript(() => {
    if (!localStorage.getItem('reloj-preferencias-v1')) {
      localStorage.setItem('reloj-preferencias-v1', JSON.stringify({ autoAsteroids: false }));
    }
  });
  const errors = await openClock(page);
  const btnSettings = page.locator('#btnSettings');
  const panel = page.locator('#settingsPanel');

  await expect(btnSettings).toHaveAttribute('aria-expanded', 'false');
  await expect(btnSettings).toHaveAttribute('aria-controls', 'settingsPanel');
  await expect(panel).toBeHidden();
  await expect(panel).toHaveRole('dialog');
  await expect(panel).toHaveAttribute('aria-modal', 'true');
  await expect(panel).toHaveAttribute('aria-label', 'Ajustes del reloj');

  await btnSettings.click();
  await expect(btnSettings).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();
  await expect(page.locator('#btnToggle3D')).toBeFocused();
  await expect(page.getByLabel('Tema')).toHaveValue('cian');
  await expect(page.getByLabel('Formato de fecha')).toHaveValue('dmy');
  await expect(page.locator('#btnReplay')).toHaveAttribute('aria-keyshortcuts', 'R');
  await expect(page.locator('#btnLume')).toHaveAttribute('aria-keyshortcuts', 'L');
  await expect(page.locator('#btnFullscreen')).toHaveAttribute('aria-keyshortcuts', 'F');
  await expect(page.locator('#btnToggle3D')).toHaveAttribute('aria-keyshortcuts', 'Space');

  // El foco queda atrapado dentro del panel (último -> primero y primero -> último).
  // Los selectores de tema y fecha también forman parte del ciclo.
  await page.getByLabel('Tema').focus();
  await page.keyboard.press('Tab');
  await expect(page.getByLabel('Formato de fecha')).toBeFocused();

  const lastId = await panel.locator('button:not([disabled])').last().getAttribute('id');
  expect(lastId).toBe('btnCloseSettings');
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

  // El botón de cierre también restaura el foco.
  await btnSettings.click();
  await expect(panel).toBeVisible();
  await page.locator('#btnCloseSettings').click();
  await expect(panel).toBeHidden();
  await expect(btnSettings).toBeFocused();

  // Un clic en el backdrop cierra el panel sin activar el control que queda debajo.
  await btnSettings.click();
  await expect(panel).toBeVisible();
  const asteroidsBox = await page.locator('#btnAsteroids').boundingBox();
  await page.mouse.click(
    asteroidsBox.x + asteroidsBox.width / 2,
    asteroidsBox.y + asteroidsBox.height / 2,
  );
  await expect(panel).toBeHidden();
  await expect(btnSettings).toHaveAttribute('aria-expanded', 'false');
  await expect(btnSettings).toBeFocused();
  await expect(page.locator('#zodiacOverlay')).not.toHaveClass(/visible/);

  expect(errors).toEqual([]);
});

test('las preferencias de los controles se guardan en localStorage', async ({ page }) => {
  await openClock(page);

  await page.locator('#btnSettings').click();
  await expect(page.locator('#btnLume')).toHaveAttribute('aria-pressed', 'false');

  await page.locator('#btnLume').click();
  await page.locator('#btnSweep').click();
  await page.locator('#btnAutoAsteroids').click();
  await page.getByLabel('Formato de fecha').selectOption('iso');
  await page.getByLabel('Tema').selectOption('esmeralda');

  await expect(page.locator('#btnLume')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btnSweep')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#btnAutoAsteroids')).toHaveAttribute('aria-pressed', 'false');

  const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')));
  expect(stored).toMatchObject({ lumeActive: true, sweepMode: false, autoAsteroids: false, dateFormat: 'iso', theme: 'esmeralda' });

  await page.reload();
  await expect(page.locator('#watchRoot')).toBeAttached();
  await expect(page.locator('body')).toHaveClass(/lume-active/);
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'esmeralda');
  await expect(page.locator('#digitalDate')).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.locator('#btnSettings')).toHaveAttribute('aria-expanded', 'false');

  await page.locator('#btnSettings').click();
  await expect(page.getByLabel('Tema')).toHaveValue('esmeralda');
  await expect(page.getByLabel('Formato de fecha')).toHaveValue('iso');
  await expect(page.locator('#btnLume')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btnSweep')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#btnAutoAsteroids')).toHaveAttribute('aria-pressed', 'false');
});

test('restablecer preferencias pide confirmación, se cancela y vuelve a los valores por defecto', async ({ page }) => {
  await page.addInitScript(() => {
    // window.name sobrevive a la recarga de la misma pestaña; sessionStorage en file:// no es fiable.
    if (window.name === 'preferencias-sembradas') return;
    window.name = 'preferencias-sembradas';
    localStorage.setItem('reloj-preferencias-v1', JSON.stringify({
      is3DActive: false,
      etherActive: false,
      sweepMode: false,
      lumeActive: true,
      autoAsteroids: false,
      theme: 'oro',
      hourFormat: '12',
      dateFormat: 'iso',
    }));
  });
  const errors = await openClock(page);
  const reset = page.locator('#btnResetPreferences');
  const status = page.locator('#preferencesStatus');

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'oro');
  await expect(page.locator('#digitalDate')).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
  await page.locator('#btnSettings').click();
  await expect(page.getByLabel('Tema')).toHaveValue('oro');
  await expect(page.getByLabel('Formato de fecha')).toHaveValue('iso');
  await expect(reset).toContainText('Restablecer preferencias');
  await expect(status).toBeEmpty();

  // Primer clic: solo pide confirmación y no cambia nada.
  await reset.click();
  await expect(reset).toContainText('Confirmar restablecimiento');
  await expect(status).toContainText('Pulsa de nuevo para confirmar');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'oro');

  // Perder el foco cancela la confirmación.
  await page.locator('#btnLume').focus();
  await expect(reset).toContainText('Restablecer preferencias');
  await expect(status).toBeEmpty();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'oro');

  // Cerrar el panel también la cancela.
  await reset.click();
  await expect(reset).toContainText('Confirmar restablecimiento');
  await page.keyboard.press('Escape');
  await page.locator('#btnSettings').click();
  await expect(reset).toContainText('Restablecer preferencias');

  // Segundo clic: restablece todo sin recargar.
  await reset.click();
  await reset.click();
  await expect(status).toHaveText('Preferencias restablecidas.');
  await expect(reset).toContainText('Restablecer preferencias');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cian');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#030408');
  await expect(page.locator('#digitalClock')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  await expect(page.locator('#digitalDate')).toHaveText(/^\d{2}\/\d{2}\/\d{4}$/);
  await expect(page.getByLabel('Tema')).toHaveValue('cian');
  await expect(page.getByLabel('Formato de fecha')).toHaveValue('dmy');
  await expect(page.locator('#btnHourFormat')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#btnToggle3D')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btnToggleEther')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btnSweep')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btnAutoAsteroids')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btnLume')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('body')).not.toHaveClass(/lume-active/);
  expect(await page.evaluate(() => localStorage.getItem('reloj-preferencias-v1'))).toBeNull();

  // Tras recargar siguen los valores por defecto y un cambio posterior vuelve a persistir.
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cian');
  await page.locator('#btnSettings').click();
  await page.locator('#btnLume').click();
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')).lumeActive)).toBe(true);

  expect(errors).toEqual([]);
});

test('los cambios de preferencias hechos en otra pestaña se reflejan sin recargar', async ({ context, page }) => {
  const errors = await openClock(page);
  const other = await context.newPage();
  await openClock(other);

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cian');

  // La otra pestaña cambia tema, formatos y lume desde sus ajustes.
  await other.locator('#btnSettings').click();
  await other.getByLabel('Tema').selectOption('oro');
  await other.getByLabel('Formato de fecha').selectOption('iso');
  await other.locator('#btnHourFormat').click();
  await other.locator('#btnLume').click();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'oro');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#060403');
  await expect(page.locator('#digitalClock')).toHaveText(/^\d{2}:\d{2}:\d{2} (a\. m\.|p\. m\.)$/);
  await expect(page.locator('#digitalDate')).toHaveText(/^\d{4}-\d{2}-\d{2}$/);
  await expect(page.locator('body')).toHaveClass(/lume-active/);
  await page.locator('#btnSettings').click();
  await expect(page.getByLabel('Tema')).toHaveValue('oro');
  await expect(page.getByLabel('Formato de fecha')).toHaveValue('iso');
  await expect(page.locator('#btnHourFormat')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btnLume')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#btnCloseSettings').click();

  // Restablecer en la otra pestaña devuelve esta a los valores por defecto.
  await other.locator('#btnResetPreferences').click();
  await other.locator('#btnResetPreferences').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cian');
  await expect(page.locator('#digitalClock')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  await expect(page.locator('#digitalDate')).toHaveText(/^\d{2}\/\d{2}\/\d{4}$/);
  await expect(page.locator('body')).not.toHaveClass(/lume-active/);

  // Un valor corrupto escrito en otra pestaña se ignora sin romper la página.
  await other.evaluate(() => localStorage.setItem('reloj-preferencias-v1', '{no es json'));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cian');
  await expect(page.locator('#watchRoot')).toBeAttached();

  expect(errors).toEqual([]);
});

test('bootstrap.js y app.js comparten el módulo de preferencias y la misma normalización', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('reloj-preferencias-v1', JSON.stringify({ theme: 'inexistente', hourFormat: 'xx', dateFormat: 'xx', lumeActive: 'si' }));
  });
  const errors = await openClock(page);

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cian');
  await expect(page.locator('#digitalClock')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  await expect(page.locator('#digitalDate')).toHaveText(/^\d{2}\/\d{2}\/\d{4}$/);
  expect(await page.evaluate(() => typeof window.ClockPreferences.readPreferences)).toBe('function');

  const htmlSource = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  expect(htmlSource.indexOf('js/preferences.js')).toBeGreaterThan(htmlSource.indexOf('js/clock-core.js'));
  expect(htmlSource.indexOf('js/preferences.js')).toBeLessThan(htmlSource.indexOf('js/bootstrap.js'));
  const bootstrapSource = readFileSync(new URL('../js/bootstrap.js', import.meta.url), 'utf8');
  const appSource = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8');
  for (const source of [bootstrapSource, appSource]) {
    expect(source).not.toContain("'reloj-preferencias-v1'");
    expect(source).not.toContain('JSON.parse');
  }

  expect(errors).toEqual([]);
});

test('el panel se organiza en secciones, con cabecera y pie fijos que caben en pantalla', async ({ page }) => {
  for (const viewport of [{ width: 1280, height: 720 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
    await page.setViewportSize(viewport);
    await openClock(page);
    await page.locator('#btnSettings').click();
    const panel = page.locator('#settingsPanel');
    await expect(panel.getByRole('heading', { level: 2 })).toHaveText([
      'Visualización', 'Animaciones', 'Apariencia', 'Aplicación', 'Atajos de teclado',
    ]);
    await expect(panel.locator('.settings-section')).toHaveCount(5);

    // El panel cabe en la ventana y el pie (Restablecer y Cerrar) siempre es visible;
    // el contenido intermedio es el que se desplaza.
    const box = await panel.boundingBox();
    expect(box.y).toBeGreaterThanOrEqual(0);
    expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
    await expect(page.locator('#btnCloseSettings')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('#btnResetPreferences')).toBeInViewport({ ratio: 1 });
    await expect(page.locator('.settings-body')).toHaveCSS('overflow-y', 'auto');
    await page.keyboard.press('Escape');
  }
});
