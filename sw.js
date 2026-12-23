// Service worker clásico del reloj: precache versionado, cache-first y activación controlada.
//
// Ciclo de actualización:
// - El despliegue sustituye CACHE_VERSION por el SHA del commit (ver .github/workflows/ci.yml),
//   de modo que cada publicación cambia sw.js y el navegador detecta la nueva versión.
// - La versión nueva se instala en su propia caché y queda en espera; no toma el control
//   hasta que la página, tras el aviso al usuario, envía el mensaje SKIP_WAITING.
// - Cada service worker solo responde desde su propia caché, por lo que nunca se mezclan
//   archivos de versiones distintas; al activarse se borran las cachés antiguas.
const CACHE_PREFIX = 'reloj-moderno-';
const CACHE_VERSION = 'v3';
const CACHE_NAME = `${CACHE_PREFIX}${CACHE_VERSION}`;

// Rutas relativas a la ubicación de sw.js para funcionar en subdirectorios (GitHub Pages).
const APP_SHELL = [
    './index.html',
    './styles.css',
    './js/clock-core.js',
    './js/preferences.js',
    './js/bootstrap.js',
    './js/pwa.js',
    './js/theme.js',
    './js/dial.js',
    './js/canvas-scene.js',
    './js/assembly.js',
    './js/tilt.js',
    './js/energy.js',
    './js/settings.js',
    './js/app.js',
    './manifest.webmanifest',
    './icons/favicon.svg',
    './icons/icon-192.png',
    './icons/icon-512.png',
    './icons/icon-maskable-512.png',
    './icons/apple-touch-icon.png'
];

self.addEventListener('install', event => {
    event.waitUntil(
        caches.open(CACHE_NAME).then(cache => Promise.all(
            // cache: 'reload' evita que la caché HTTP del navegador meta archivos viejos en el precaché nuevo.
            APP_SHELL.map(path => cache.add(new Request(path, { cache: 'reload' })))
        ))
    );
});

// Sin skipWaiting() automático: la página decide cuándo activar la versión nueva.
self.addEventListener('message', event => {
    if (event.data && event.data.type === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('activate', event => {
    event.waitUntil(
        caches.keys()
            .then(keys => Promise.all(
                keys
                    .filter(key => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
                    .map(key => caches.delete(key))
            ))
            .then(() => self.clients.claim())
    );
});

self.addEventListener('fetch', event => {
    if (event.request.method !== 'GET') return;
    const url = new URL(event.request.url);
    if (url.origin !== self.location.origin) return;

    // Se consulta solo la caché de esta versión (nunca caches.match global) para no mezclar versiones.
    if (event.request.mode === 'navigate') {
        event.respondWith(
            caches.open(CACHE_NAME).then(cache => cache.match(event.request, { ignoreSearch: true })
                .then(cached => cached || cache.match('./index.html'))
                .then(cached => cached || fetch(event.request)))
        );
        return;
    }

    event.respondWith(
        caches.open(CACHE_NAME).then(cache => cache.match(event.request)
            .then(cached => cached || fetch(event.request)))
    );
});
