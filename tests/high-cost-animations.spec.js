import { test, expect } from '@playwright/test';
import { openClock, setDocumentHidden } from './helpers.js';

const PREFS = 'reloj-preferencias-v1';
const ALL_OFF = {
  autoAsteroids: false, minuteFlash: false, secondPulse: false, centerWaves: false, orbitComet: false,
  glassGlare: false, constellationReveal: false, etherTide: false, eclipse: false,
  layerUnfold: false, asteroidStorm: false, shockwave: false,
};

const seed = (page, preferences) => page.addInitScript(([key, value]) => {
  if (!localStorage.getItem(key)) localStorage.setItem(key, JSON.stringify(value));
}, [PREFS, preferences]);

const open = async (page, preferences = ALL_OFF) => {
  await seed(page, preferences);
  const errors = await openClock(page);
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  return errors;
};

// El reloj termina de ensamblarse (y acepta toques) cuando ya no está ensamblando.
const waitUntilAssembled = (page) => expect.poll(() => page.locator('#watchRoot').evaluate(
  (el) => !el.classList.contains('exploded') && !el.classList.contains('assembling'),
), { timeout: 8000 }).toBe(true);

const layerDepth = (page, layer) => page.locator(`[data-layer="${layer}"]`).evaluate(
  (el) => Math.round(new DOMMatrix(getComputedStyle(el).transform).m43),
);
const layerOpacities = (page) => page.locator('.watch-layer').evaluateAll(
  (els) => els.map((el) => Number(getComputedStyle(el).opacity)),
);
const centerOf = async (page) => {
  const box = await page.locator('#stage').boundingBox();
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};
const status = (page) => page.locator('#previewStatus');

test.describe('despliegue de capas al tocar (#64)', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('un toque separa las capas en cascada solo en profundidad y vuelven a juntarse', async ({ page }) => {
    const errors = await open(page, { ...ALL_OFF, layerUnfold: true });
    await waitUntilAssembled(page);
    const root = page.locator('#watchRoot');
    expect(await layerDepth(page, 'sapphire')).toBe(70);
    expect(await layerDepth(page, 'backplate')).toBe(-32);

    const { x, y } = await centerOf(page);
    await page.mouse.click(x, y);
    await expect(root).toHaveClass(/unfolded/);
    await expect(root).toHaveClass(/assembling/); // las capas se promueven solo mientras dura

    // Al terminar la cascada cada capa está en su profundidad desplegada; nada se desvanece.
    await expect.poll(() => layerDepth(page, 'sapphire'), { timeout: 3000 }).toBe(300);
    await expect.poll(() => layerDepth(page, 'backplate'), { timeout: 3000 }).toBe(-120);
    expect(await layerOpacities(page)).toEqual([1, 1, 1, 1, 1, 1, 1]);
    // Los efectos acompañan al cristal y la inclinación queda fija mientras dura.
    expect(await page.locator('#energyFx').evaluate((el) => Math.round(new DOMMatrix(getComputedStyle(el).transform).m43))).toBe(306);
    expect(await root.evaluate((el) => el.style.getPropertyValue('--tilt-x'))).toBe('14deg');

    // Después vuelve todo a su sitio y se retiran las clases temporales.
    await expect(root).not.toHaveClass(/assembling/, { timeout: 6000 });
    await expect(root).not.toHaveClass(/unfold/);
    expect(await layerDepth(page, 'sapphire')).toBe(70);
    expect(await layerDepth(page, 'backplate')).toBe(-32);
    expect(await root.evaluate((el) => el.style.getPropertyValue('--tilt-x'))).toBe('0deg');
    expect(await page.locator('.watch-layer').evaluateAll((els) => els.map((el) => el.style.transitionDelay))).toEqual(Array(7).fill('0ms'));
    expect(errors).toEqual([]);
  });

  test('durante el despliegue la inclinación se ignora y un segundo toque no lo reinicia', async ({ page }) => {
    await open(page, { ...ALL_OFF, layerUnfold: true });
    await waitUntilAssembled(page);
    const { x, y } = await centerOf(page);
    await page.mouse.click(x, y);
    const root = page.locator('#watchRoot');
    await expect(root).toHaveClass(/unfolded/);

    await page.mouse.move(x + 150, y - 150);
    await page.mouse.move(x - 150, y + 150);
    expect(await root.evaluate((el) => el.style.getPropertyValue('--tilt-x'))).toBe('14deg');
    await page.mouse.click(x, y);
    expect(await root.evaluate((el) => el.classList.contains('unfolded'))).toBe(true);
    await expect(root).not.toHaveClass(/assembling/, { timeout: 6000 });
  });

  test('arrastrar o apagar el interruptor no despliega las capas', async ({ page }) => {
    await open(page, { ...ALL_OFF, layerUnfold: true });
    await waitUntilAssembled(page);
    const { x, y } = await centerOf(page);
    const root = page.locator('#watchRoot');

    // Un arrastre (inclinación) no es un toque.
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 60, y + 40, { steps: 4 });
    await page.mouse.up();
    await page.waitForTimeout(300);
    expect(await root.evaluate((el) => el.classList.contains('unfolding'))).toBe(false);

    // Con el interruptor apagado tampoco.
    await page.locator('#btnSettings').click();
    await page.locator('#btnLayerUnfold').click();
    await expect(page.locator('#btnLayerUnfold')).toHaveAttribute('aria-pressed', 'false');
    await page.keyboard.press('Escape');
    await page.mouse.click(x, y);
    await page.waitForTimeout(300);
    expect(await root.evaluate((el) => el.classList.contains('unfolding'))).toBe(false);
    expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).layerUnfold, PREFS)).toBe(false);
  });

  test('ocultar la pestaña durante el despliegue lo deja asentado', async ({ page }) => {
    await open(page, { ...ALL_OFF, layerUnfold: true });
    await waitUntilAssembled(page);
    const { x, y } = await centerOf(page);
    await page.mouse.click(x, y);
    const root = page.locator('#watchRoot');
    await expect(root).toHaveClass(/unfolded/);
    await setDocumentHidden(page, true);
    await expect(root).not.toHaveClass(/unfold/);
    await expect(root).not.toHaveClass(/assembling/);
    expect(await root.evaluate((el) => el.style.getPropertyValue('--tilt-x'))).toBe('0deg');
  });
});

test.describe('atajos D, T y O con movimiento normal', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('lanzan cada animación aunque sus interruptores estén apagados', async ({ page }) => {
    const errors = await open(page);
    await waitUntilAssembled(page);
    const root = page.locator('#watchRoot');

    await page.keyboard.press('d');
    await expect(root).toHaveClass(/unfolded/);
    await expect(status(page)).toHaveText('Vista previa: Despliegue de capas');
    // Mientras corre, repetirlo avisa en lugar de reiniciar.
    await page.keyboard.press('d');
    await expect(status(page)).toHaveText('Espera a que termine la animación en curso');
    await expect(root).not.toHaveClass(/assembling/, { timeout: 6000 });

    await page.keyboard.press('o');
    await expect(page.locator('#shockwave')).toHaveClass(/active/);
    await expect(status(page)).toHaveText('Vista previa: Onda expansiva');

    await page.keyboard.press('t');
    await expect(page.locator('#zodiacOverlay')).toHaveClass(/visible/);
    await expect(status(page)).toHaveText('Vista previa: Tormenta de asteroides');
    await expect.poll(() => page.locator('#asteroidCanvas').evaluate((canvas) => {
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      for (let i = 3; i < data.length; i += 4) if (data[i] !== 0) return true;
      return false;
    }), { timeout: 4000 }).toBe(true);

    // La vista previa no toca las preferencias guardadas.
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), PREFS);
    expect(stored).toMatchObject({ layerUnfold: false, asteroidStorm: false, shockwave: false });
    expect(errors).toEqual([]);
  });

  test('respetan modificadores, el foco en un botón y el panel abierto', async ({ page }) => {
    await open(page);
    await waitUntilAssembled(page);
    await page.keyboard.press('Control+o');
    await page.keyboard.press('Control+d');
    await page.locator('#btnAsteroids').focus();
    await page.keyboard.press('o');
    await page.evaluate(() => document.activeElement && document.activeElement.blur());
    await page.locator('#btnSettings').click();
    await expect(page.locator('#previewShortcutsNote')).toContainText('D despliegue de capas · T tormenta de asteroides · O onda expansiva');
    await page.keyboard.press('o');
    await page.keyboard.press('Escape');
    await expect(page.locator('#shockwave')).not.toHaveClass(/active/);
    await expect(page.locator('#watchRoot')).not.toHaveClass(/unfold/);
  });
});

test.describe('atajos y toques con movimiento reducido', () => {
  test.use({ reducedMotion: 'reduce' });

  test('no lanzan nada y el anillo queda oculto', async ({ page }) => {
    await open(page, { ...ALL_OFF, layerUnfold: true, shockwave: true, asteroidStorm: true });
    for (const key of ['d', 't', 'o']) {
      await page.keyboard.press(key);
      await expect(status(page)).toHaveText('Las animaciones no están disponibles con movimiento reducido');
    }
    const { x, y } = await centerOf(page);
    await page.mouse.click(x, y);
    await page.waitForTimeout(200);
    await expect(page.locator('#watchRoot')).not.toHaveClass(/unfold/);
    await expect(page.locator('#shockwave')).not.toHaveClass(/active/);
    await expect(page.locator('#btnShockwave')).toBeDisabled();
    await expect(page.locator('#btnLayerUnfold')).toBeDisabled();
    await expect(page.locator('#btnAsteroidStorm')).toBeDisabled();
  });
});

test.describe('tormenta de asteroides (#65)', () => {
  test.use({ reducedMotion: 'no-preference' });

  // Instancia aislada de la escena con el reloj simulado: se avanza el tiempo a mano
  // (16 ms) y se anota el máximo de asteroides y restos que hay a la vez.
  async function measurePeaks(page, options) {
    await page.clock.install({ time: new Date('2026-01-05T10:00:00') });
    await open(page);
    await page.evaluate(() => {
      window.__scene = window.ClockScene.create({
        state: { etherActive: false, asteroidStorm: true, constellationReveal: false },
        palette: window.ClockTheme.readThemePalette(),
        prefersReducedMotion: { matches: false },
        requestUpdate: () => {},
      });
      window.__scene.resize();
    });
    await page.evaluate((opts) => window.__scene.triggerShower(false, opts), options);
    const peaks = { asteroids: 0, debris: 0 };
    for (let elapsed = 0; elapsed < 8000; elapsed += 16) {
      await page.clock.runFor(16);
      const stats = await page.evaluate(() => {
        window.__scene.updateAsteroids(0.016);
        return window.__scene.getStats();
      });
      peaks.asteroids = Math.max(peaks.asteroids, stats.asteroids);
      peaks.debris = Math.max(peaks.debris, stats.debris);
    }
    return peaks;
  }

  test('una tormenta lanza muchos más asteroides a la vez, pero con un tope de asteroides y de restos', async ({ page }) => {
    const peaks = await measurePeaks(page, { storm: true });
    expect(peaks.asteroids).toBeGreaterThanOrEqual(10);
    expect(peaks.asteroids).toBeLessThanOrEqual(24);
    expect(peaks.debris).toBeGreaterThan(20);
    expect(peaks.debris).toBeLessThanOrEqual(260);
  });

  test('la lluvia normal sigue siendo la de siempre (menos asteroides a la vez)', async ({ page }) => {
    const peaks = await measurePeaks(page, {});
    expect(peaks.asteroids).toBeLessThanOrEqual(16);
    expect(peaks.asteroids).toBeGreaterThan(0);
  });

  // La lluvia automática de la hora en punto es la tormenta: se cuenta cuántos
  // asteroides se programan (temporizadores de menos de 4 s) al llegar a las 10:00:00.
  async function scheduledSpawns(page, preferences) {
    await page.clock.install({ time: new Date('2026-01-05T09:59:56') });
    await open(page, preferences);
    await page.evaluate(() => {
      window.__delays = [];
      const original = window.setTimeout;
      window.setTimeout = (fn, ms, ...args) => {
        window.__delays.push(ms);
        return original(fn, ms, ...args);
      };
    });
    await page.clock.runFor(5000);
    return page.evaluate(() => window.__delays.filter((ms) => ms < 4000).length);
  }

  test('a la hora en punto la lluvia automática se convierte en tormenta', async ({ page }) => {
    const spawns = await scheduledSpawns(page, { ...ALL_OFF, autoAsteroids: true, asteroidStorm: true });
    expect(spawns).toBeGreaterThanOrEqual(24); // 26 asteroides en una ventana de 1280×720
  });

  test('con la tormenta apagada o sin lluvia automática no hay tormenta', async ({ page }) => {
    expect(await scheduledSpawns(page, { ...ALL_OFF, autoAsteroids: true, asteroidStorm: false })).toBeLessThan(20);
  });

  test('sin lluvia automática la tormenta no se lanza sola', async ({ page }) => {
    expect(await scheduledSpawns(page, { ...ALL_OFF, autoAsteroids: false, asteroidStorm: true })).toBeLessThan(10);
  });
});

test.describe('onda expansiva (#66)', () => {
  test.use({ reducedMotion: 'no-preference' });

  const ringAnimation = (page) => page.locator('#shockwave > span').evaluate((el) => el.getAnimations().map((animation) => ({
    duration: animation.effect.getTiming().duration,
    properties: Object.keys(animation.effect.getKeyframes()[0]).filter((key) => !['offset', 'easing', 'composite', 'computedOffset'].includes(key)),
  })));

  test('el anillo anima solo transform y opacity y desaparece del todo al terminar', async ({ page }) => {
    const errors = await open(page);
    await waitUntilAssembled(page);
    const wave = page.locator('#shockwave');
    expect(await wave.evaluate((el) => getComputedStyle(el).display)).toBe('none');

    await page.keyboard.press('o');
    await expect(wave).toHaveClass(/active/);
    expect(await ringAnimation(page)).toEqual([{ duration: 2600, properties: ['transform', 'opacity'] }]);
    // Cubre toda la pantalla pero sin capturar clics.
    expect(await wave.evaluate((el) => getComputedStyle(el).pointerEvents)).toBe('none');

    await expect(wave).not.toHaveClass(/active/, { timeout: 5000 });
    expect(await wave.evaluate((el) => getComputedStyle(el).display)).toBe('none');
    expect(await ringAnimation(page)).toEqual([]);
    expect(errors).toEqual([]);
  });

  test('cada hora cruza la pantalla y el interruptor la apaga', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-05T10:59:57') });
    await open(page, { ...ALL_OFF, shockwave: true });
    await page.clock.runFor(1500);
    await expect(page.locator('#shockwave')).not.toHaveClass(/active/);
    await page.clock.runFor(2500); // pasa a las 11:00:00
    await expect(page.locator('#shockwave')).toHaveClass(/active/);
  });

  test('con el interruptor apagado no se lanza a la hora en punto', async ({ page }) => {
    await page.clock.install({ time: new Date('2026-01-05T10:59:57') });
    await open(page, ALL_OFF);
    await page.clock.runFor(4000);
    await expect(page.locator('#shockwave')).not.toHaveClass(/active/);
    await page.locator('#btnSettings').click();
    await page.locator('#btnShockwave').click();
    await expect(page.locator('#btnShockwave')).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Escape');
    expect(await page.evaluate((key) => JSON.parse(localStorage.getItem(key)).shockwave, PREFS)).toBe(true);
  });

  test('empuja las partículas del éter que alcanza y luego se calman', async ({ page }) => {
    await open(page);
    const result = await page.evaluate(async () => {
      const scene = window.ClockScene.create({
        state: { etherActive: true, shockwave: true },
        palette: window.ClockTheme.readThemePalette(),
        prefersReducedMotion: { matches: false },
        requestUpdate: () => {},
      });
      scene.resize();
      scene.ensureEther();
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      let peakPushed = 0;
      const before = scene.getStats().pushedMotes;
      scene.triggerShockwave();
      const startedAt = performance.now();
      while (performance.now() - startedAt < 3000) {
        scene.updateEther(1 / 60);
        peakPushed = Math.max(peakPushed, scene.getStats().pushedMotes);
        await frame();
      }
      // La inercia que deja la onda se apaga sola.
      for (let i = 0; i < 900; i += 1) scene.updateEther(1 / 60);
      return { before, peakPushed, after: scene.getStats().pushedMotes };
    });
    expect(result.before).toBe(0);
    expect(result.peakPushed).toBeGreaterThan(3);
    expect(result.after).toBe(0);
  });

  test('ocultar la pestaña la cancela', async ({ page }) => {
    await open(page);
    await waitUntilAssembled(page);
    await page.keyboard.press('o');
    await expect(page.locator('#shockwave')).toHaveClass(/active/);
    await setDocumentHidden(page, true);
    await expect(page.locator('#shockwave')).not.toHaveClass(/active/);
    expect(await ringAnimation(page)).toEqual([]);
  });
});

test.describe('interruptores y valores por defecto', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('las tres animaciones nuevas están en Ajustes, activas por defecto y persisten', async ({ page }) => {
    await openClock(page);
    await page.locator('#btnSettings').click();
    for (const id of ['btnLayerUnfold', 'btnAsteroidStorm', 'btnShockwave']) {
      await expect(page.locator(`#${id}`)).toHaveAttribute('aria-pressed', 'true');
      await page.locator(`#${id}`).click();
      await expect(page.locator(`#${id}`)).toHaveAttribute('aria-pressed', 'false');
    }
    const stored = await page.evaluate((key) => JSON.parse(localStorage.getItem(key)), PREFS);
    expect(stored).toMatchObject({ layerUnfold: false, asteroidStorm: false, shockwave: false });
    await page.reload();
    await page.locator('#btnSettings').click();
    await expect(page.locator('#btnShockwave')).toHaveAttribute('aria-pressed', 'false');
  });

  test('en un dispositivo táctil solo la onda expansiva parte apagada', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, reducedMotion: 'no-preference',
    });
    const page = await context.newPage();
    await openClock(page);
    expect(await page.evaluate(() => matchMedia('(pointer: coarse)').matches)).toBe(true);
    await page.locator('#btnSettings').click();
    await expect(page.locator('#btnShockwave')).toHaveAttribute('aria-pressed', 'false');
    await expect(page.locator('#btnLayerUnfold')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#btnAsteroidStorm')).toHaveAttribute('aria-pressed', 'true');
    // Se puede activar y se respeta.
    await page.locator('#btnShockwave').click();
    await expect(page.locator('#btnShockwave')).toHaveAttribute('aria-pressed', 'true');
    await context.close();
  });
});
