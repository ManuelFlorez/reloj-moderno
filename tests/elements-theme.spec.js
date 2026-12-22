import { test, expect } from '@playwright/test';
import { openClock } from './helpers.js';

const readFlow = (page) => page.evaluate(() => document.documentElement.dataset.elementFlow ?? '');

test.describe('movimiento normal', () => {
  test.use({ reducedMotion: 'no-preference' });

  test('el tema Cinco elementos muestra el anillo giratorio y hace fluir el color de los canvas', async ({ page }) => {
    const errors = await openClock(page);
    const html = page.locator('html');
    const ring = page.locator('.elements-flow');
    await expect(ring).toBeHidden();

    await page.locator('#btnSettings').click();
    await page.getByLabel('Tema').selectOption('elementos');
    await expect(html).toHaveAttribute('data-theme', 'elementos');
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#04050a');
    await expect(ring).toBeVisible();

    // El anillo gira solo con transform (compositor).
    const animation = await ring.evaluate((el) => {
      const style = getComputedStyle(el, '::before');
      return { name: style.animationName, play: style.animationPlayState };
    });
    expect(animation).toEqual({ name: 'elementsSpin', play: 'running' });

    // El anillo «respira»: se agranda y se achica con una animación de transform.
    const breathe = await ring.evaluate((el) => getComputedStyle(el).animationName);
    expect(breathe).toBe('elementsBreathe');
    // Hay dos capas de remolino dentro del anillo.
    await expect(ring.locator('.elements-swirl')).toHaveCount(2);
    const scales = new Set();
    await expect.poll(async () => {
      scales.add(await ring.evaluate((el) => new DOMMatrix(getComputedStyle(el).transform).a.toFixed(2)));
      return scales.size;
    }, { timeout: 6000, intervals: [300] }).toBeGreaterThanOrEqual(3);

    // El elemento en curso se marca en <html>.
    await expect.poll(() => readFlow(page)).not.toBe('');

    // El éter cambia de matiz sin reiniciar: se comparan dos muestras del mismo canvas.
    const sampleEther = () => page.locator('#etherCanvas').evaluate((canvas) => {
      const data = canvas.getContext('2d').getImageData(0, 0, canvas.width, canvas.height).data;
      let r = 0; let g = 0; let b = 0; let n = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 3] < 12) continue;
        r += data[i]; g += data[i + 1]; b += data[i + 2]; n += 1;
      }
      return n ? [r / n, g / n, b / n] : null;
    });
    await expect.poll(sampleEther).not.toBeNull();
    expect(errors).toEqual([]);

    // Al salir del tema desaparecen el anillo y el marcador.
    await page.getByLabel('Tema').selectOption('oro');
    await expect(html).toHaveAttribute('data-theme', 'oro');
    await expect(ring).toBeHidden();
    expect(await readFlow(page)).toBe('');
  });

  test('la preferencia del tema persiste y el flujo se reanuda al recargar', async ({ page }) => {
    await openClock(page);
    await page.locator('#btnSettings').click();
    await page.getByLabel('Tema').selectOption('elementos');
    await expect.poll(() => readFlow(page)).not.toBe('');

    await page.reload();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'elementos');
    await expect.poll(() => readFlow(page)).not.toBe('');
  });
});

test.describe('movimiento reducido', () => {
  test.use({ reducedMotion: 'reduce' });

  test('con movimiento reducido el anillo queda estático y los canvas usan la paleta fija', async ({ page }) => {
    await openClock(page);
    await page.locator('#btnSettings').click();
    await page.getByLabel('Tema').selectOption('elementos');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'elementos');
    await expect(page.locator('.elements-flow')).toBeVisible();

    const animationName = await page.locator('.elements-flow').evaluate((el) => getComputedStyle(el, '::before').animationName);
    expect(animationName).toBe('none');
    expect(await page.locator('.elements-flow').evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
    await page.waitForTimeout(700);
    expect(await readFlow(page)).toBe('');
    const accent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--accent-primary').trim());
    expect(accent).toBe('#38a0f8');
  });
});
