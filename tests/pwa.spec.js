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

function startStaticServer() {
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
      const data = await readFile(target);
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
