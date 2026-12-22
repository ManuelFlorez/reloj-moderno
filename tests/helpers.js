import { expect } from '@playwright/test';

export const INDEX_URL = new URL('../index.html', import.meta.url).href;

// WebKit avisa por consola al resolver el manifiesto y otros recursos locales
// desde file:// porque el origen es "null". Es una limitación del navegador,
// no un error de la aplicación (la página funciona sin red en los tres motores).
const FILE_ORIGIN_WARNING = /Origin null is not allowed by Access-Control-Allow-Origin/;

/**
 * Abre el reloj directamente desde file://. Devuelve la lista de errores de
 * consola/página y de peticiones externas observadas (la página debe funcionar
 * sin red y sin recursos de terceros).
 */
export async function openClock(page) {
  const errors = [];

  page.on('pageerror', (error) => {
    errors.push(`pageerror: ${error.message}`);
  });

  page.on('console', (message) => {
    if (message.type() !== 'error') return;
    if (FILE_ORIGIN_WARNING.test(message.text())) return;
    errors.push(`console: ${message.text()}`);
  });

  page.on('request', (request) => {
    if (/^https?:/i.test(request.url())) {
      errors.push(`external request: ${request.url()}`);
    }
  });

  await page.goto(INDEX_URL);
  await expect(page.locator('#watchRoot')).toBeAttached();

  return errors;
}

/**
 * Simula el cambio de visibilidad de la pestaña sin depender del gestor de ventanas.
 */
export async function setDocumentHidden(page, hidden) {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => value });
    Object.defineProperty(document, 'visibilityState', {
      configurable: true,
      get: () => (value ? 'hidden' : 'visible'),
    });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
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
