import { expect } from '@playwright/test';

export const INDEX_URL = new URL('../index.html', import.meta.url).href;

/**
 * Abre el reloj directamente desde file:// y neutraliza la petición a Google
 * Fonts para que los tests no dependan de la red ni fallen por recursos
 * externos. Devuelve la lista de errores de consola/página observados.
 */
export async function openClock(page) {
  const errors = [];

  page.on('pageerror', (error) => {
    errors.push(`pageerror: ${error.message}`);
  });

  page.on('console', (message) => {
    if (message.type() === 'error') {
      errors.push(`console: ${message.text()}`);
    }
  });

  await page.route('https://fonts.googleapis.com/**', (route) =>
    route.fulfill({ status: 200, contentType: 'text/css', body: '' }),
  );
  await page.route('https://fonts.gstatic.com/**', (route) =>
    route.fulfill({ status: 204, body: '' }),
  );

  await page.goto(INDEX_URL);
  await expect(page.locator('#watchRoot')).toBeAttached();

  return errors;
}

/**
 * Comprueba si un canvas tiene algún píxel con alfa distinto de cero.
 * Se usa getImageData sobre el backing store real (HiDPI incluido).
 */
export async function canvasHasVisiblePixels(canvasLocator) {
  return canvasLocator.evaluate((canvas) => {
    const context = canvas.getContext('2d');
    const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] !== 0) return true;
    }
    return false;
  });
}
