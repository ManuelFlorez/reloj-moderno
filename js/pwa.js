// PWA: actualización controlada del service worker, botón de instalación y modo standalone.
// Script clásico (window.ClockPWA) para conservar file:// y poder probar la lógica pura
// en Node con node:vm. Se carga antes de app.js; solo toca elementos con ids propios.
(function (root) {
    'use strict';

    const SERVICE_WORKER_URL = './sw.js';
    const UPDATE_CHECK_INTERVAL_MS = 15 * 60 * 1000;
    const STANDALONE_SHORTCUTS = 'Atajos: R reconstruir · L lume · Espacio inclinación 3D';

    // ---- Lógica pura (probada en Node) ----

    function isStandalone(win) {
        let displayMode;
        try {
            displayMode = Boolean(win.matchMedia && win.matchMedia('(display-mode: standalone)').matches);
        } catch {
            displayMode = false;
        }
        return displayMode || Boolean(win.navigator && win.navigator.standalone === true);
    }

    // iPhone/iPad/iPod (incluido iPadOS, que se identifica como Mac táctil).
    function isIos(nav) {
        if (!nav) return false;
        const agent = String(nav.userAgent || '');
        if (/iPad|iPhone|iPod/.test(agent)) return true;
        return nav.platform === 'MacIntel' && Number(nav.maxTouchPoints) > 1;
    }

    // En iOS no existe beforeinstallprompt: se muestran instrucciones manuales.
    function needsManualInstall(win) {
        return isIos(win.navigator) && !isStandalone(win);
    }

    // Un worker en espera solo es una "actualización" si ya hay otro controlando la página.
    function isUpdateReady(worker, hasController) {
        return Boolean(worker) && worker.state === 'installed' && Boolean(hasController);
    }

    const api = Object.freeze({
        STANDALONE_SHORTCUTS,
        isStandalone,
        isIos,
        needsManualInstall,
        isUpdateReady
    });
    root.ClockPWA = api;

    // ---- Integración con la página (solo en navegador) ----

    const doc = root.document;
    if (!doc || !doc.getElementById) return;

    const $ = id => doc.getElementById(id);
    const updateBanner = $('updateBanner');
    const btnUpdate = $('btnUpdateApp');
    const btnDismissUpdate = $('btnDismissUpdate');
    const btnUpdateSettings = $('btnUpdateSettings');
    const btnInstall = $('btnInstall');
    const installNote = $('installNote');
    const pwaStatus = $('pwaStatus');
    const btnFullscreen = $('btnFullscreen');
    const shortcutsNote = $('shortcutsNote');
    if (!updateBanner || !btnUpdate || !btnInstall) return;

    const originalShortcuts = shortcutsNote ? shortcutsNote.textContent : '';
    let registration = null;
    let waitingWorker = null;
    let updateRequested = false;
    let deferredInstallPrompt = null;

    function announce(message) {
        if (pwaStatus) pwaStatus.textContent = message;
    }

    // -- Actualizaciones --

    function showUpdate(worker) {
        waitingWorker = worker;
        updateBanner.hidden = false;
        if (btnUpdateSettings) btnUpdateSettings.hidden = false;
        announce('Nueva versión disponible.');
    }

    function hideBanner() {
        updateBanner.hidden = true;
    }

    function applyUpdate() {
        if (!waitingWorker) return;
        updateRequested = true;
        btnUpdate.disabled = true;
        if (btnUpdateSettings) btnUpdateSettings.disabled = true;
        announce('Actualizando…');
        waitingWorker.postMessage({ type: 'SKIP_WAITING' });
    }

    function watchInstalling(worker) {
        if (!worker) return;
        worker.addEventListener('statechange', () => {
            if (isUpdateReady(worker, root.navigator.serviceWorker.controller)) showUpdate(worker);
        });
    }

    function registerServiceWorker() {
        const protocol = root.location.protocol;
        if (protocol !== 'http:' && protocol !== 'https:') return;
        if (!('serviceWorker' in root.navigator)) return;
        const serviceWorker = root.navigator.serviceWorker;

        // Recarga una sola vez y solo si el usuario pidió actualizar (no en la primera instalación).
        let reloading = false;
        serviceWorker.addEventListener('controllerchange', () => {
            if (!updateRequested || reloading) return;
            reloading = true;
            root.location.reload();
        });

        const register = () => {
            serviceWorker.register(SERVICE_WORKER_URL).then(reg => {
                registration = reg;
                if (isUpdateReady(reg.waiting, serviceWorker.controller)) showUpdate(reg.waiting);
                watchInstalling(reg.installing);
                reg.addEventListener('updatefound', () => watchInstalling(reg.installing));
            }).catch(() => {});
        };
        if (doc.readyState === 'complete') register();
        else root.addEventListener('load', register, { once: true });

        // Buscar una versión nueva al volver a la pestaña (con límite de frecuencia).
        let lastCheck = Date.now();
        doc.addEventListener('visibilitychange', () => {
            if (doc.hidden || !registration) return;
            if (Date.now() - lastCheck < UPDATE_CHECK_INTERVAL_MS) return;
            lastCheck = Date.now();
            registration.update().catch(() => {});
        });
    }

    btnUpdate.addEventListener('click', applyUpdate);
    if (btnUpdateSettings) btnUpdateSettings.addEventListener('click', applyUpdate);
    if (btnDismissUpdate) btnDismissUpdate.addEventListener('click', hideBanner);

    // -- Instalación --

    function refreshInstallUi() {
        const standalone = isStandalone(root);
        const manual = needsManualInstall(root);
        btnInstall.hidden = standalone || !(deferredInstallPrompt || manual);
        if (installNote && (btnInstall.hidden || !manual)) installNote.hidden = true;
        btnInstall.setAttribute('aria-expanded', String(Boolean(installNote && !installNote.hidden)));
    }

    root.addEventListener('beforeinstallprompt', event => {
        event.preventDefault();
        deferredInstallPrompt = event;
        refreshInstallUi();
    });

    root.addEventListener('appinstalled', () => {
        deferredInstallPrompt = null;
        refreshInstallUi();
        announce('Aplicación instalada.');
    });

    btnInstall.addEventListener('click', () => {
        if (deferredInstallPrompt) {
            const promptEvent = deferredInstallPrompt;
            deferredInstallPrompt = null;
            refreshInstallUi();
            Promise.resolve(promptEvent.prompt())
                .then(() => promptEvent.userChoice)
                .then(choice => {
                    if (choice && choice.outcome === 'accepted') announce('Instalando la aplicación…');
                })
                .catch(() => {});
            return;
        }
        if (installNote && needsManualInstall(root)) {
            installNote.hidden = !installNote.hidden;
            btnInstall.setAttribute('aria-expanded', String(!installNote.hidden));
        }
    });

    // -- Modo standalone: sin controles de pantalla completa --

    function applyDisplayMode() {
        const standalone = isStandalone(root);
        doc.documentElement.dataset.displayMode = standalone ? 'standalone' : 'browser';
        if (btnFullscreen) btnFullscreen.hidden = standalone;
        if (shortcutsNote) shortcutsNote.textContent = standalone ? STANDALONE_SHORTCUTS : originalShortcuts;
        refreshInstallUi();
    }

    applyDisplayMode();
    if (root.matchMedia) {
        try {
            const query = root.matchMedia('(display-mode: standalone)');
            if (query.addEventListener) query.addEventListener('change', applyDisplayMode);
        } catch {
            // matchMedia no disponible: se mantiene el estado inicial.
        }
    }

    registerServiceWorker();
})(typeof globalThis !== 'undefined' ? globalThis : this);
