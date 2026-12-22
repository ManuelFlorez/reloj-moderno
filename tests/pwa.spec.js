import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { test, expect } from '@playwright/test';
import { analyzeAssets } from '../scripts/check-assets.mjs';
import { openClock } from './helpers.js';

const ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const MIME_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function startStaticServer({ transform } = {}) {
  const server = createServer(async (request, response) => {
    try {
      const url = new URL(request.url, 'http://127.0.0.1');
      let pathname = decodeURIComponent(url.pathname).replace(/^\/+/, '');
      if (pathname === '' || pathname.endsWith('/')) pathname += 'index.html';
      const target = normalize(join(ROOT, pathname));
      if (target !== ROOT && !target.startsWith(ROOT + sep)) {
        response.writeHead(403);
        response.end('Forbidden');
        return;
      }
      const file = await readFile(target);
      const data = transform ? transform(pathname, file) : file;
      response.writeHead(200, {
        'Content-Type': MIME_TYPES[extname(target).toLowerCase()] || 'application/octet-stream',
      });
      response.end(data);
    } catch {
      response.writeHead(404);
      response.end('Not found');
    }
  });

  return new Promise((resolveServer) => {
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolveServer({ server, baseUrl: `http://127.0.0.1:${port}/` });
    });
  });
}

test('en file:// no se registra service worker ni se rompe la carga', async ({ page }) => {
  const errors = await openClock(page);
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', 'manifest.webmanifest');
  await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', 'icons/favicon.svg');
  const registrations = await page.evaluate(async () => {
    if (!('serviceWorker' in navigator)) return 0;
    try {
      return (await navigator.serviceWorker.getRegistrations()).length;
    } catch {
      return 0;
    }
  });
  expect(registrations).toBe(0);
  expect(errors).toEqual([]);
});

test('manifiesto, iconos y service worker permiten recargar sin conexión', async ({ page, context }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  const { server, baseUrl } = await startStaticServer();
  try {
    await page.goto(baseUrl);
    await expect(page.locator('#watchRoot')).toBeAttached();

    const manifest = await page.evaluate(async () => {
      const link = document.querySelector('link[rel="manifest"]');
      const response = await fetch(link.href);
      return { href: link.getAttribute('href'), status: response.status, body: await response.json() };
    });
    expect(manifest.href).toBe('manifest.webmanifest');
    expect(manifest.status).toBe(200);
    expect(manifest.body.name).toMatch(/Reloj Híbrido Moderno Místico 3D/);
    expect(manifest.body.short_name).toMatch(/\S/);
    expect(manifest.body.description).toMatch(/\S/);
    expect(manifest.body.start_url).toBe('./');
    expect(manifest.body.scope).toBe('./');
    expect(manifest.body.display).toBe('standalone');
    expect(manifest.body.theme_color).toBe('#030408');
    expect(manifest.body.background_color).toBe('#030408');
    expect(manifest.body.icons).toEqual(expect.arrayContaining([
      expect.objectContaining({ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }),
      expect.objectContaining({ src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' }),
      expect.objectContaining({ src: 'icons/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' }),
    ]));

    const iconInfo = await page.evaluate(async (manifestHref) => {
      const response = await fetch(manifestHref);
      const body = await response.json();
      return Promise.all(body.icons.map(async (icon) => {
        const iconResponse = await fetch(icon.src);
        const bytes = new Uint8Array(await iconResponse.arrayBuffer());
        const view = new DataView(bytes.buffer);
        return {
          src: icon.src,
          status: iconResponse.status,
          type: iconResponse.headers.get('content-type'),
          signature: Array.from(bytes.slice(0, 8), (b) => b.toString(16).padStart(2, '0')).join(''),
          width: view.getUint32(16),
          height: view.getUint32(20),
          expected: Number(icon.sizes.split('x')[0]),
        };
      }));
    }, manifest.href);
    for (const icon of iconInfo) {
      expect(icon.status, icon.src).toBe(200);
      expect(icon.type, icon.src).toContain('image/png');
      expect(icon.signature, icon.src).toBe('89504e470d0a1a0a');
      expect(icon.width, icon.src).toBe(icon.expected);
      expect(icon.height, icon.src).toBe(icon.expected);
    }

    await expect(page.locator('link[rel="icon"]')).toHaveAttribute('href', 'icons/favicon.svg');
    await expect(page.locator('link[rel="apple-touch-icon"]')).toHaveAttribute('href', 'icons/apple-touch-icon.png');
    for (const asset of ['icons/favicon.svg', 'icons/apple-touch-icon.png']) {
      const response = await page.request.get(new URL(asset, baseUrl).href);
      expect(response.status(), asset).toBe(200);
    }

    const swState = await page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready;
      return { scope: registration.scope, active: Boolean(registration.active) };
    });
    expect(swState.active).toBe(true);
    expect(swState.scope).toBe(new URL('./', baseUrl).href);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

    const cached = await page.evaluate(async () => {
      const names = await caches.keys();
      const name = names.find((key) => key.startsWith('reloj-moderno-'));
      if (!name) return { names, paths: [] };
      const requests = await (await caches.open(name)).keys();
      return { names, paths: requests.map((request) => new URL(request.url).pathname) };
    });
    expect(cached.names).toEqual([expect.stringMatching(/^reloj-moderno-v\d+$/)]);
    for (const asset of [
      '/index.html',
      '/styles.css',
      '/js/clock-core.js',
      '/js/preferences.js',
      '/js/bootstrap.js',
      '/js/app.js',
      '/manifest.webmanifest',
      '/icons/favicon.svg',
      '/icons/icon-192.png',
      '/icons/apple-touch-icon.png',
    ]) {
      expect(cached.paths, asset).toContain(asset);
    }

    // La caché real debe coincidir exactamente con APP_SHELL y cubrir todo lo que la página usa.
    const { errors: assetErrors, assets } = analyzeAssets();
    expect(assetErrors).toEqual([]);
    expect([...cached.paths].sort()).toEqual(assets.precache.map((path) => `/${path}`).sort());
    for (const path of assets.runtime) expect(cached.paths, path).toContain(`/${path}`);

    await context.setOffline(true);
    await page.reload({ waitUntil: 'load' });
    await expect(page.locator('#watchRoot')).toBeAttached();
    await expect(page.locator('#watchRoot .watch-layer')).toHaveCount(7);
    await expect(page.locator('#digitalClock')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
    await page.evaluate(() => document.fonts.ready);
    expect(await page.evaluate(() => document.fonts.check('16px Inter'))).toBe(true);
    expect(await page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);

    // Navegar sin conexión a una ruta que no está en caché vuelve a index.html.
    await page.goto(new URL('no-existe', baseUrl).href);
    await expect(page.locator('#watchRoot')).toBeAttached();
    await expect(page.locator('#digitalClock')).toHaveText(/^\d{2}:\d{2}:\d{2}$/);
    await context.setOffline(false);

    expect(errors).toEqual([]);
  } finally {
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test('todos los assets referenciados, precacheados y publicados responden 200 por HTTP', async ({ request }) => {
  const { errors, assets } = analyzeAssets();
  expect(errors).toEqual([]);

  const { server, baseUrl } = await startStaticServer();
  try {
    const paths = new Set([
      'index.html',
      'sw.js',
      ...assets.runtime,
      ...assets.metaImages,
      ...assets.precache,
    ]);
    expect(paths.size).toBeGreaterThan(10);
    for (const path of paths) {
      const response = await request.get(new URL(path, baseUrl).href);
      expect(response.status(), path).toBe(200);
      expect((await response.body()).length, path).toBeGreaterThan(0);
    }

    const missing = await request.get(new URL('assets-que-no-existe.js', baseUrl).href);
    expect(missing.status()).toBe(404);
  } finally {
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test('una versión nueva del service worker se avisa, se activa a petición y limpia cachés antiguas', async ({ page }) => {
  const errors = [];
  page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`console: ${message.text()}`);
  });

  // El servidor simula dos despliegues distintos: cambia CACHE_VERSION y deja una marca en index.html.
  const state = { version: 'test-a' };
  const { server, baseUrl } = await startStaticServer({
    transform: (pathname, data) => {
      if (pathname === 'sw.js') {
        return data.toString().replace(/^const CACHE_VERSION = '[^']*';/m, `const CACHE_VERSION = '${state.version}';`);
      }
      if (pathname === 'index.html') return data.toString().replace('</body>', `<!-- build:${state.version} --></body>`);
      return data;
    },
  });
  try {
    await page.goto(baseUrl);
    await expect(page.locator('#watchRoot')).toBeAttached();
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await expect(page.locator('#updateBanner')).toBeHidden();

    // Cachés antiguas de la app (se borrarán) y de otra aplicación (se conservan).
    await page.evaluate(async () => {
      await caches.open('reloj-moderno-vieja');
      await caches.open('otra-app-cache');
    });
    expect(await page.evaluate(() => caches.keys().then((keys) => keys.sort()))).toEqual([
      'otra-app-cache', 'reloj-moderno-test-a', 'reloj-moderno-vieja',
    ]);

    // Se publica una versión nueva: se detecta, se instala en su propia caché y queda en espera.
    state.version = 'test-b';
    await page.evaluate(() => {
      window.__sinRecarga = true;
      return navigator.serviceWorker.getRegistration().then((registration) => registration.update());
    });
    await expect(page.locator('#updateBanner')).toBeVisible();
    await expect(page.locator('#updateBanner')).toContainText('Nueva versión disponible');
    await expect(page.locator('#pwaStatus')).toHaveText('Nueva versión disponible.');
    expect(await page.evaluate(() => navigator.serviceWorker.getRegistration().then((r) => Boolean(r.waiting)))).toBe(true);
    expect(await page.evaluate(() => window.__sinRecarga)).toBe(true);

    // Mientras no se acepte, la página sigue sirviéndose solo desde la caché antigua.
    const beforeUpdate = await page.evaluate(async () => ({
      served: await (await fetch('index.html')).text(),
      oldCache: await caches.open('reloj-moderno-test-a').then((c) => c.match('index.html')).then((r) => r.text()),
      newCache: await caches.open('reloj-moderno-test-b').then((c) => c.match('index.html')).then((r) => r.text()),
    }));
    expect(beforeUpdate.served).toContain('build:test-a');
    expect(beforeUpdate.served).not.toContain('build:test-b');
    expect(beforeUpdate.oldCache).toContain('build:test-a');
    expect(beforeUpdate.newCache).toContain('build:test-b');

    // "Más tarde" oculta el aviso, pero la acción sigue disponible en ajustes.
    await page.locator('#btnDismissUpdate').click();
    await expect(page.locator('#updateBanner')).toBeHidden();
    await page.locator('#btnSettings').click();
    await expect(page.locator('#btnUpdateSettings')).toBeVisible();
    const reloaded = page.waitForEvent('load');
    await page.locator('#btnUpdateSettings').click();
    await reloaded;

    // Tras actualizar: una sola caché de la app (la nueva), la ajena intacta y nada mezclado.
    await expect(page.locator('#watchRoot')).toBeAttached();
    await expect.poll(() => page.evaluate(() => caches.keys().then((keys) => keys.sort()))).toEqual([
      'otra-app-cache', 'reloj-moderno-test-b',
    ]);
    expect(await page.content()).toContain('build:test-b');
    expect(await page.evaluate(() => fetch('index.html').then((r) => r.text()))).toContain('build:test-b');
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await expect(page.locator('#updateBanner')).toBeHidden();
    await expect(page.locator('#btnUpdateSettings')).toBeHidden();
    expect(errors).toEqual([]);
  } finally {
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

test('la primera instalación del service worker no recarga ni muestra aviso de actualización', async ({ page }) => {
  const { server, baseUrl } = await startStaticServer();
  try {
    await page.goto(baseUrl);
    await page.evaluate(() => { window.__sinRecarga = true; });
    await page.evaluate(() => navigator.serviceWorker.ready);
    await expect.poll(() => page.evaluate(() => Boolean(navigator.serviceWorker.controller))).toBe(true);
    await expect(page.locator('#updateBanner')).toBeHidden();
    expect(await page.evaluate(() => window.__sinRecarga)).toBe(true);
  } finally {
    await new Promise((resolveServer) => server.close(resolveServer));
  }
});

const fakeInstallPrompt = () => {
  const event = new Event('beforeinstallprompt', { cancelable: true });
  window.__prompts = 0;
  event.prompt = () => {
    window.__prompts += 1;
    return Promise.resolve();
  };
  event.userChoice = Promise.resolve({ outcome: 'accepted', platform: 'web' });
  window.dispatchEvent(event);
  return event.defaultPrevented;
};

test('el botón de instalación aparece con beforeinstallprompt y lanza el aviso del navegador', async ({ page }) => {
  const errors = await openClock(page);
  await page.locator('#btnSettings').click();
  await expect(page.locator('#btnInstall')).toBeHidden();
  await page.locator('#btnCloseSettings').click();

  expect(await page.evaluate(fakeInstallPrompt)).toBe(true);
  await page.locator('#btnSettings').click();
  await expect(page.locator('#btnInstall')).toBeVisible();
  await expect(page.locator('#installNote')).toBeHidden();
  await page.locator('#btnInstall').click();
  await expect.poll(() => page.evaluate(() => window.__prompts)).toBe(1);
  await expect(page.locator('#btnInstall')).toBeHidden();

  // Tras instalarse no vuelve a ofrecerse.
  await page.evaluate(() => window.dispatchEvent(new Event('appinstalled')));
  await expect(page.locator('#pwaStatus')).toHaveText('Aplicación instalada.');
  await expect(page.locator('#btnInstall')).toBeHidden();
  expect(errors).toEqual([]);
});

test.describe('iOS', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1',
  });

  test('muestra instrucciones para añadir a la pantalla de inicio', async ({ page }) => {
    const errors = await openClock(page);
    await page.locator('#btnSettings').click();
    await expect(page.locator('#btnInstall')).toBeVisible();
    await expect(page.locator('#btnInstall')).toHaveAttribute('aria-expanded', 'false');
    await expect(page.locator('#installNote')).toBeHidden();
    await page.locator('#btnInstall').click();
    await expect(page.locator('#installNote')).toBeVisible();
    await expect(page.locator('#installNote')).toContainText('Añadir a pantalla de inicio');
    await expect(page.locator('#btnInstall')).toHaveAttribute('aria-expanded', 'true');
    await page.locator('#btnInstall').click();
    await expect(page.locator('#installNote')).toBeHidden();
    expect(errors).toEqual([]);
  });

  test('no ofrece instalar cuando ya se abrió desde la pantalla de inicio', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'standalone', { value: true, configurable: true });
    });
    const errors = await openClock(page);
    await page.locator('#btnSettings').click();
    await expect(page.locator('#btnInstall')).toBeHidden();
    await expect(page.locator('#btnFullscreen')).toBeHidden();
    expect(errors).toEqual([]);
  });
});

test('en modo standalone se ocultan los controles de pantalla completa y la instalación', async ({ page }) => {
  await page.addInitScript(() => {
    const original = window.matchMedia.bind(window);
    window.matchMedia = (query) => {
      const result = original(query);
      if (query !== '(display-mode: standalone)') return result;
      return Object.create(result, { matches: { value: true } });
    };
  });
  const errors = await openClock(page);
  await page.evaluate(() => {
    window.__fullscreenRequests = 0;
    document.documentElement.requestFullscreen = () => {
      window.__fullscreenRequests += 1;
      return Promise.resolve();
    };
  });

  await expect(page.locator('html')).toHaveAttribute('data-display-mode', 'standalone');
  await page.locator('#btnSettings').click();
  await expect(page.locator('#btnFullscreen')).toBeHidden();
  await expect(page.locator('#shortcutsNote')).toHaveText('Atajos: R reconstruir · L lume · Espacio inclinación 3D');
  await page.evaluate(fakeInstallPrompt);
  await expect(page.locator('#btnInstall')).toBeHidden();
  await page.locator('#btnCloseSettings').click();

  await page.keyboard.press('f');
  await page.waitForTimeout(150);
  expect(await page.evaluate(() => window.__fullscreenRequests)).toBe(0);
  expect(errors).toEqual([]);
});

test('en el navegador normal se mantiene el botón de pantalla completa y sus atajos', async ({ page }) => {
  const errors = await openClock(page);
  await expect(page.locator('html')).toHaveAttribute('data-display-mode', 'browser');
  await page.locator('#btnSettings').click();
  await expect(page.locator('#btnFullscreen')).toBeVisible();
  await expect(page.locator('#shortcutsNote')).toHaveText(/F pantalla completa/);
  expect(errors).toEqual([]);
});
