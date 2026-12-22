import { readFileSync } from 'node:fs';
import { test, expect } from '@playwright/test';
import { analyzeAssets } from '../scripts/check-assets.mjs';
import { openClock, canvasHasVisiblePixels } from './helpers.js';

// Los tests de movimiento normal fijan la preferencia para que el resultado
// no dependa de la configuración del sistema operativo del runner.
test.use({ reducedMotion: 'no-preference' });

// Simula el cambio de visibilidad de la pestaña sin depender del gestor de ventanas.
async function setDocumentHidden(page, hidden) {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (value ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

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

test('el tilt solo se activa dentro del escenario y se reinicia al salir', async ({ page }) => {
  const errors = await openClock(page);
  const watchRoot = page.locator('#watchRoot');

  // Esperar a que termine el ensamblaje inicial.
  await expect(watchRoot).not.toHaveClass(/assembling/, { timeout: 6_000 });
  await expect(watchRoot).not.toHaveClass(/exploded/);

  const readTilt = () => page.evaluate(() => {
    const style = document.getElementById('watchRoot').style;
    return {
      x: style.getPropertyValue('--tilt-x'),
      y: style.getPropertyValue('--tilt-y'),
    };
  });

  const stageBox = await page.locator('#stage').boundingBox();
  await page.mouse.move(
    stageBox.x + stageBox.width * 0.8,
    stageBox.y + stageBox.height * 0.25,
  );
  await expect.poll(async () => (await readTilt()).y).not.toBe('0deg');
  await expect.poll(async () => (await readTilt()).x).not.toBe('0deg');

  // Mover el ratón sobre la barra de controles reinicia el tilt suavemente.
  const barBox = await page.locator('.control-bar').boundingBox();
  await page.mouse.move(barBox.x + barBox.width / 2, barBox.y + barBox.height / 2);
  await expect.poll(async () => (await readTilt()).x).toBe('0deg');
  await expect.poll(async () => (await readTilt()).y).toBe('0deg');

  // El panel de ajustes es modal: el escenario no recibe el puntero y el tilt sigue reiniciado.
  await page.locator('#btnSettings').click();
  await expect(page.locator('#settingsPanel')).toBeVisible();
  await page.mouse.move(
    stageBox.x + stageBox.width * 0.15,
    stageBox.y + stageBox.height * 0.2,
  );
  await expect.poll(async () => (await readTilt()).x).toBe('0deg');
  await expect.poll(async () => (await readTilt()).y).toBe('0deg');

  await page.keyboard.press('Escape');
  await expect(page.locator('#settingsPanel')).toBeHidden();

  // El gesto táctil principal sobre el escenario sigue funcionando y se reinicia al soltar.
  await page.evaluate(() => {
    const stage = document.getElementById('stage');
    const rect = stage.getBoundingClientRect();
    stage.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true,
      pointerType: 'touch',
      isPrimary: true,
      clientX: rect.left + rect.width * 0.85,
      clientY: rect.top + rect.height * 0.2,
    }));
  });
  await expect.poll(async () => (await readTilt()).y).not.toBe('0deg');

  await page.evaluate(() => {
    window.dispatchEvent(new PointerEvent('pointerup', {
      pointerType: 'touch',
      isPrimary: true,
    }));
  });
  await expect.poll(async () => (await readTilt()).x).toBe('0deg');
  await expect.poll(async () => (await readTilt()).y).toBe('0deg');

  expect(errors).toEqual([]);
});

test('anuncia la constelación con una región role=status solo en disparos manuales', async ({ page }) => {
  // Evitar que el disparo automático del segundo 00 interfiera si el test cruza el minuto.
  await page.addInitScript(() => {
    localStorage.setItem('reloj-preferencias-v1', JSON.stringify({ autoAsteroids: false }));
  });
  const errors = await openClock(page);
  const status = page.locator('#constellationStatus');

  await expect(status).toHaveAttribute('role', 'status');
  await expect(status).toHaveAttribute('aria-live', 'polite');
  await expect(status).toHaveAttribute('aria-atomic', 'true');
  await expect(status).toHaveText('');
  await expect(page.locator('#zodiacOverlay')).toHaveAttribute('aria-hidden', 'true');
  await expect(page.locator('#zodiacOverlay')).not.toHaveAttribute('aria-live', /.*/);

  await page.locator('#btnAsteroids').click();
  await expect(page.locator('#zodiacName')).toHaveText('ARIES');
  await expect(status).toHaveText('Constelación ARIES activada');

  await page.locator('#btnAsteroids').click();
  await expect(page.locator('#zodiacName')).toHaveText('TAURO');
  await expect(status).toHaveText('Constelación TAURO activada');

  expect(errors).toEqual([]);
});

test('el disparo automático de cada minuto no modifica la región de estado', async ({ page }) => {
  await page.clock.install({ time: new Date('2026-01-01T12:00:57') });
  // Pausar el reloj simulado evita que la carga de la página cruce el minuto 12:01:00.
  await page.clock.pauseAt(new Date('2026-01-01T12:00:57'));
  const errors = await openClock(page);
  const status = page.locator('#constellationStatus');

  await page.clock.runFor(100);
  await expect(status).toHaveText('');

  await page.locator('#btnAsteroids').click();
  await page.clock.runFor(100);
  await expect(page.locator('#zodiacName')).toHaveText('ARIES');
  await expect(status).toHaveText('Constelación ARIES activada');

  // Al llegar al segundo 00 del siguiente minuto se dispara la lluvia automática,
  // que rota la constelación visual pero no toca el anuncio manual.
  await page.clock.runFor(4_000);
  await expect(page.locator('#zodiacName')).toHaveText('TAURO');
  await expect(status).toHaveText('Constelación ARIES activada');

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

test('los atajos globales R, L, F y Espacio respetan modificadores, foco y panel abierto', async ({ page }) => {
  const errors = await openClock(page);
  const watchRoot = page.locator('#watchRoot');
  const body = page.locator('body');
  await page.evaluate(() => document.activeElement && document.activeElement.blur());

  await expect(body).not.toHaveClass(/lume-active/);
  await page.keyboard.press('l');
  await expect(body).toHaveClass(/lume-active/);
  expect(await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')).lumeActive)).toBe(true);

  await page.keyboard.press('Space');
  await page.locator('#btnSettings').click();
  await expect(page.locator('#btnToggle3D')).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('#shortcutsNote')).toBeVisible();
  await expect(page.locator('#shortcutsNote')).toHaveText(/R reconstruir.*L lume.*F pantalla completa.*Espacio/);

  // Con el panel abierto los atajos no actúan; Escape sigue cerrándolo.
  await page.keyboard.press('l');
  await expect(body).toHaveClass(/lume-active/);
  await page.keyboard.press('Escape');
  await expect(page.locator('#settingsPanel')).toBeHidden();
  await page.evaluate(() => document.activeElement && document.activeElement.blur());

  // Con un botón enfocado o con modificador/repetición tampoco se activan.
  await page.locator('#btnAsteroids').focus();
  await page.keyboard.press('l');
  await expect(body).toHaveClass(/lume-active/);
  await page.evaluate(() => {
    document.activeElement && document.activeElement.blur();
    document.body.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'l', ctrlKey: true, bubbles: true, cancelable: true,
    }));
    document.body.dispatchEvent(new KeyboardEvent('keydown', {
      key: 'l', repeat: true, bubbles: true, cancelable: true,
    }));
  });
  await expect(body).toHaveClass(/lume-active/);

  await page.keyboard.press('r');
  await expect(watchRoot).toHaveClass(/assembling/);

  if (await page.evaluate(() => !document.getElementById('btnFullscreen').disabled)) {
    await page.evaluate(() => {
      window.__fullscreenRequests = 0;
      document.documentElement.requestFullscreen = () => {
        window.__fullscreenRequests += 1;
        return Promise.resolve();
      };
    });
    await page.keyboard.press('f');
    await expect.poll(() => page.evaluate(() => window.__fullscreenRequests)).toBe(1);
  }

  expect(errors).toEqual([]);
});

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
  await expect(panel).toHaveRole('dialog');
  await expect(panel).toHaveAttribute('aria-modal', 'true');
  await expect(panel).toHaveAttribute('aria-label', 'Ajustes del reloj');

  await btnSettings.click();
  await expect(btnSettings).toHaveAttribute('aria-expanded', 'true');
  await expect(panel).toBeVisible();
  await expect(page.locator('#btnToggle3D')).toBeFocused();
  await expect(page.locator('#btnTheme')).toHaveAccessibleName('Tema: Cian. Cambiar paleta de color');
  await expect(page.locator('#btnReplay')).toHaveAttribute('aria-keyshortcuts', 'R');
  await expect(page.locator('#btnLume')).toHaveAttribute('aria-keyshortcuts', 'L');
  await expect(page.locator('#btnFullscreen')).toHaveAttribute('aria-keyshortcuts', 'F');
  await expect(page.locator('#btnToggle3D')).toHaveAttribute('aria-keyshortcuts', 'Space');

  // El foco queda atrapado dentro del panel (último -> primero y primero -> último).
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
    }));
  });
  const errors = await openClock(page);
  const reset = page.locator('#btnResetPreferences');
  const status = page.locator('#preferencesStatus');

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'oro');
  await page.locator('#btnSettings').click();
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
  await expect(page.locator('#btnTheme')).toContainText('Tema: Cian');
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

  // La otra pestaña cambia tema, formato horario y lume desde sus ajustes.
  await other.locator('#btnSettings').click();
  await other.locator('#btnTheme').click();
  await other.locator('#btnHourFormat').click();
  await other.locator('#btnLume').click();

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'oro');
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#060403');
  await expect(page.locator('#digitalClock')).toHaveText(/^\d{2}:\d{2}:\d{2} (a\. m\.|p\. m\.)$/);
  await expect(page.locator('body')).toHaveClass(/lume-active/);
  await page.locator('#btnSettings').click();
  await expect(page.locator('#btnTheme')).toContainText('Tema: Oro');
  await expect(page.locator('#btnHourFormat')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#btnLume')).toHaveAttribute('aria-pressed', 'true');
  await page.locator('#btnCloseSettings').click();

  // Restablecer en la otra pestaña devuelve esta a los valores por defecto.
  await other.locator('#btnResetPreferences').click();
  await other.locator('#btnResetPreferences').click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cian');
  await expect(page.locator('#digitalClock')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
  await expect(page.locator('body')).not.toHaveClass(/lume-active/);

  // Un valor corrupto escrito en otra pestaña se ignora sin romper la página.
  await other.evaluate(() => localStorage.setItem('reloj-preferencias-v1', '{no es json'));
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cian');
  await expect(page.locator('#watchRoot')).toBeAttached();

  expect(errors).toEqual([]);
});

test('bootstrap.js y app.js comparten el módulo de preferencias y la misma normalización', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('reloj-preferencias-v1', JSON.stringify({ theme: 'inexistente', hourFormat: 'xx', lumeActive: 'si' }));
  });
  const errors = await openClock(page);

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'cian');
  await expect(page.locator('#digitalClock')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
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
    'js/settings.js',
    'js/app.js',
  ]);

  const namespaces = await page.evaluate(() => Object.keys(window).filter((key) => /^Clock[A-Z]/.test(key)).sort());
  expect(namespaces).toEqual([
    'ClockAssembly', 'ClockCore', 'ClockDial', 'ClockPWA', 'ClockPreferences',
    'ClockScene', 'ClockSettings', 'ClockTheme', 'ClockTilt',
  ]);

  // app.js es solo composición: se vigila que no vuelva a crecer sin control.
  const appLines = readFileSync(new URL('../js/app.js', import.meta.url), 'utf8').split('\n').length;
  expect(appLines).toBeLessThan(600);

  expect(errors).toEqual([]);
});

test('las partículas de éter y la lluvia de asteroides dibujan píxeles en sus canvas', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('reloj-preferencias-v1', JSON.stringify({ autoAsteroids: false }));
  });
  const errors = await openClock(page);
  const etherCanvas = page.locator('#etherCanvas');
  const asteroidCanvas = page.locator('#asteroidCanvas');

  await expect.poll(() => canvasHasVisiblePixels(etherCanvas)).toBe(true);

  await page.locator('#btnAsteroids').click();
  await expect(page.locator('#zodiacOverlay')).toHaveClass(/visible/);
  await expect(page.locator('#constellationStatus')).toHaveText('Constelación ARIES activada');
  await expect.poll(() => canvasHasVisiblePixels(asteroidCanvas), { timeout: 4_000 }).toBe(true);

  expect(errors).toEqual([]);
});

test('al ocultar la pestaña pausa animaciones, detiene bucles y se reanuda al volver', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('reloj-preferencias-v1', JSON.stringify({ autoAsteroids: false }));
  });
  const errors = await openClock(page);
  const watchRoot = page.locator('#watchRoot');
  const status = page.locator('#constellationStatus');
  const asteroidCanvas = page.locator('#asteroidCanvas');
  const corePulse = page.locator('#watchRoot .core-pulse');

  // Esperar a que termine el ensamblaje inicial.
  await expect(watchRoot).not.toHaveClass(/assembling/, { timeout: 6_000 });
  await expect(watchRoot).not.toHaveClass(/exploded/);

  // Dejar una lluvia manual con anuncio activo y aplicar inclinación.
  await page.locator('#btnAsteroids').click();
  await expect(status).toHaveText('Constelación ARIES activada');
  await expect.poll(() => canvasHasVisiblePixels(asteroidCanvas), { timeout: 2_000 }).toBe(true);

  const stageBox = await page.locator('#stage').boundingBox();
  await page.mouse.move(
    stageBox.x + stageBox.width * 0.8,
    stageBox.y + stageBox.height * 0.25,
  );
  await expect.poll(() => page.evaluate(() => document.getElementById('watchRoot').style.getPropertyValue('--tilt-y'))).not.toBe('0deg');

  expect(await corePulse.evaluate((el) => getComputedStyle(el).animationPlayState)).toBe('running');

  await setDocumentHidden(page, true);
  await expect(page.locator('body')).toHaveClass(/page-hidden/);
  await expect.poll(() => corePulse.evaluate((el) => getComputedStyle(el).animationPlayState)).toBe('paused');

  // El ensamblaje, la inclinación, la lluvia y el anuncio pendiente quedan limpios.
  await expect(watchRoot).not.toHaveClass(/assembling/);
  await expect(watchRoot).not.toHaveClass(/exploded/);
  const hiddenTilt = await page.evaluate(() => {
    const style = document.getElementById('watchRoot').style;
    return [style.getPropertyValue('--tilt-x'), style.getPropertyValue('--tilt-y')];
  });
  expect(hiddenTilt).toEqual(['0deg', '0deg']);
  await expect(page.locator('#zodiacOverlay')).not.toHaveClass(/visible/);
  await expect(page.locator('#btnAsteroids')).not.toHaveClass(/active-cyan/);
  expect(await canvasHasVisiblePixels(asteroidCanvas)).toBe(false);
  await expect(status).toHaveText('');

  const snapshot = () => page.evaluate(() => {
    const animation = document.querySelector('#watchRoot .core-pulse').getAnimations()[0];
    return {
      digital: document.getElementById('digitalClock').textContent,
      animationTime: animation ? animation.currentTime : null,
    };
  });

  // Dar margen a que cualquier temporizador o frame residual se manifieste.
  await page.waitForTimeout(100);
  const paused = await snapshot();
  await page.waitForTimeout(1_100);
  const stillPaused = await snapshot();
  expect(stillPaused.digital).toBe(paused.digital);
  expect(stillPaused.animationTime).toBe(paused.animationTime);
  await expect(status).toHaveText('');

  // Al volver, se reanudan las animaciones y la actualización del reloj,
  // pero la lluvia detenida no reaparece por sí sola.
  await setDocumentHidden(page, false);
  await expect(page.locator('body')).not.toHaveClass(/page-hidden/);
  await expect.poll(() => corePulse.evaluate((el) => getComputedStyle(el).animationPlayState)).toBe('running');
  await expect.poll(() => page.evaluate(() => document.getElementById('digitalClock').textContent), { timeout: 2_500 }).not.toBe(stillPaused.digital);
  await expect.poll(() => page.evaluate(() => {
    const animation = document.querySelector('#watchRoot .core-pulse').getAnimations()[0];
    return animation ? animation.currentTime : null;
  }), { timeout: 1_500 }).not.toBe(stillPaused.animationTime);
  expect(await canvasHasVisiblePixels(asteroidCanvas)).toBe(false);
  await expect(page.locator('#zodiacOverlay')).not.toHaveClass(/visible/);

  expect(errors).toEqual([]);
});

test('ocultar la pestaña durante el ensamblaje lo asienta y no lo reanuda al volver', async ({ page }) => {
  const errors = await openClock(page);
  const watchRoot = page.locator('#watchRoot');

  await page.locator('#btnReplay').click();
  await expect(watchRoot).toHaveClass(/assembling/);

  await setDocumentHidden(page, true);
  await expect(page.locator('body')).toHaveClass(/page-hidden/);
  await expect(watchRoot).not.toHaveClass(/exploded/);
  await expect(watchRoot).not.toHaveClass(/assembling/);
  await expect(page.locator('#sapphireSheen')).not.toHaveClass(/sapphire-sheen-anim/);

  // Los temporizadores cancelados del ensamblaje no deben reaplicar clases.
  await page.waitForTimeout(300);
  await expect(watchRoot).not.toHaveClass(/exploded/);
  await expect(watchRoot).not.toHaveClass(/assembling/);

  await setDocumentHidden(page, false);
  await expect(page.locator('body')).not.toHaveClass(/page-hidden/);
  await page.waitForTimeout(150);
  await expect(watchRoot).not.toHaveClass(/exploded/);
  await expect(watchRoot).not.toHaveClass(/assembling/);

  expect(errors).toEqual([]);
});

test.describe('con prefers-reduced-motion: reduce', () => {
  test.use({ reducedMotion: 'reduce' });

  test('arranca sin animaciones y muestra la constelación sin asteroides', async ({ page }) => {
    const errors = await openClock(page);
    const note = page.locator('#reducedMotionNote');

    await expect(page.locator('html')).toHaveClass(/reduced-motion/);
    await expect(page.locator('#btnSettings')).toBeVisible();
    await page.locator('#btnSettings').click();
    await expect(note).toBeVisible();
    await expect(note).toHaveText(/Movimiento reducido activo/);

    for (const id of ['#btnToggle3D', '#btnToggleEther', '#btnSweep', '#btnAutoAsteroids']) {
      await expect(page.locator(id)).toHaveAttribute('aria-pressed', 'false');
    }
    await expect(page.locator('#btnAutoAsteroids')).toBeDisabled();
    await expect(page.locator('#btnAutoAsteroids')).toHaveAttribute('title', 'No disponible con movimiento reducido');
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
    expect(await canvasHasVisiblePixels(page.locator('#etherCanvas'))).toBe(false);

    // Cerrar el diálogo modal para poder usar los controles de la barra inferior.
    await page.keyboard.press('Escape');
    await expect(note).toBeHidden();
    await page.locator('#btnAsteroids').click();
    await expect(page.locator('#zodiacOverlay')).toHaveClass(/visible/);
    await expect(page.locator('#zodiacName')).not.toHaveText('');

    // En movimiento reducido se dibuja la constelación, pero no se lanzan
    // asteroides: el canvas debe permanecer completamente transparente.
    await page.waitForTimeout(500);
    expect(await canvasHasVisiblePixels(asteroidCanvas)).toBe(false);

    expect(errors).toEqual([]);
  });

  test('sin preferencias guardadas los toggles parten desactivados y pasan a activados al salir de movimiento reducido', async ({ page }) => {
    const errors = await openClock(page);
    const html = page.locator('html');
    const note = page.locator('#reducedMotionNote');
    const autoAsteroids = page.locator('#btnAutoAsteroids');

    await expect(html).toHaveClass(/reduced-motion/);
    await page.locator('#btnSettings').click();
    await expect(note).toBeVisible();
    await expect(autoAsteroids).toBeDisabled();
    for (const id of ['#btnToggle3D', '#btnToggleEther', '#btnSweep', '#btnAutoAsteroids']) {
      await expect(page.locator(id)).toHaveAttribute('aria-pressed', 'false');
    }

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(html).not.toHaveClass(/reduced-motion/);
    await expect(note).toBeHidden();
    await expect(autoAsteroids).toBeEnabled();
    for (const id of ['#btnToggle3D', '#btnToggleEther', '#btnSweep', '#btnAutoAsteroids']) {
      await expect(page.locator(id)).toHaveAttribute('aria-pressed', 'true');
    }

    expect(errors).toEqual([]);
  });

  test('respeta las preferencias guardadas sin sobrescribir la lluvia automática', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('reloj-preferencias-v1', JSON.stringify({
        is3DActive: true,
        etherActive: true,
        sweepMode: true,
        lumeActive: false,
        autoAsteroids: true,
      }));
    });
    const errors = await openClock(page);
    const html = page.locator('html');
    const autoAsteroids = page.locator('#btnAutoAsteroids');

    await expect(html).toHaveClass(/reduced-motion/);
    await page.locator('#btnSettings').click();
    await expect(page.locator('#reducedMotionNote')).toBeVisible();
    await expect(page.locator('#btnToggle3D')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#btnToggleEther')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#btnSweep')).toHaveAttribute('aria-pressed', 'true');
    await expect(autoAsteroids).toBeDisabled();
    await expect(autoAsteroids).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => canvasHasVisiblePixels(page.locator('#etherCanvas'))).toBe(true);

    // Un cambio manual guarda el resto de preferencias, incluida la lluvia automática.
    await page.locator('#btnToggle3D').click();
    await expect(page.locator('#btnToggle3D')).toHaveAttribute('aria-pressed', 'false');
    let stored = await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')));
    expect(stored).toMatchObject({ is3DActive: false, autoAsteroids: true, etherActive: true, sweepMode: true });
    await page.locator('#btnToggle3D').click();
    await expect(page.locator('#btnToggle3D')).toHaveAttribute('aria-pressed', 'true');

    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await expect(html).not.toHaveClass(/reduced-motion/);
    await expect(page.locator('#reducedMotionNote')).toBeHidden();
    await expect(autoAsteroids).toBeEnabled();
    await expect(autoAsteroids).toHaveAttribute('aria-pressed', 'true');
    for (const id of ['#btnToggle3D', '#btnToggleEther', '#btnSweep']) {
      await expect(page.locator(id)).toHaveAttribute('aria-pressed', 'true');
    }
    stored = await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')));
    expect(stored.autoAsteroids).toBe(true);

    expect(errors).toEqual([]);
  });

  test('los toggles manuales de 3D, éter y segundero siguen funcionando con movimiento reducido', async ({ page }) => {
    const errors = await openClock(page);
    await page.locator('#btnSettings').click();

    await page.locator('#btnToggleEther').click();
    await expect(page.locator('#btnToggleEther')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => canvasHasVisiblePixels(page.locator('#etherCanvas'))).toBe(true);

    const secondHand = page.locator('#secondHand');
    const beforeSweep = await secondHand.getAttribute('transform');
    await page.locator('#btnSweep').click();
    await expect(page.locator('#btnSweep')).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(() => secondHand.getAttribute('transform'), { timeout: 1_000 }).not.toBe(beforeSweep);

    await page.locator('#btnToggle3D').click();
    await expect(page.locator('#btnToggle3D')).toHaveAttribute('aria-pressed', 'true');
    await page.evaluate(() => {
      const stage = document.getElementById('stage');
      const rect = stage.getBoundingClientRect();
      stage.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true,
        pointerType: 'mouse',
        isPrimary: true,
        clientX: rect.left + rect.width * 0.85,
        clientY: rect.top + rect.height * 0.2,
      }));
    });
    await expect.poll(() => page.evaluate(() => document.getElementById('watchRoot').style.getPropertyValue('--tilt-y'))).not.toBe('0deg');

    // La lluvia automática sigue deshabilitada y no se guarda como activada.
    await page.locator('#btnAutoAsteroids').evaluate((button) => button.click());
    await expect(page.locator('#btnAutoAsteroids')).toHaveAttribute('aria-pressed', 'false');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('reloj-preferencias-v1')));
    expect(stored).toMatchObject({ is3DActive: true, etherActive: true, sweepMode: true, autoAsteroids: false });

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
