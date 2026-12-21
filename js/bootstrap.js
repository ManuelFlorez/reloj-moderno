// Aplicar tema y clase de movimiento antes del primer pintado para evitar parpadeos.
// La lectura y normalización de preferencias vive en js/preferences.js.
(function () {
    'use strict';

    const core = window.ClockCore;
    const theme = window.ClockPreferences.readPreferences().theme;

    document.documentElement.dataset.theme = theme;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
        themeMeta.setAttribute('content', core.THEMES[theme].themeColor);
    }

    try {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            document.documentElement.classList.add('reduced-motion');
        }
    } catch {
        // Sin matchMedia se mantiene el comportamiento normal.
    }
})();
