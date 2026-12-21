// Aplicar tema y clase de movimiento antes del primer pintado para evitar parpadeos.
(function () {
    'use strict';

    const PREFERENCES_KEY = 'reloj-preferencias-v1';
    const core = window.ClockCore;
    let theme = 'cian';

    try {
        const raw = window.localStorage.getItem(PREFERENCES_KEY);
        const parsed = raw ? JSON.parse(raw) : null;
        if (parsed && typeof parsed === 'object') {
            theme = core && typeof core.normalizeTheme === 'function'
                ? core.normalizeTheme(parsed.theme)
                : (parsed.theme === 'oro' ? 'oro' : 'cian');
        }
    } catch {
        // Sin almacenamiento disponible se mantiene el tema por defecto.
    }

    document.documentElement.dataset.theme = theme;
    const themeMeta = document.querySelector('meta[name="theme-color"]');
    if (themeMeta) {
        const themeColor = core && core.THEMES && core.THEMES[theme]
            ? core.THEMES[theme].themeColor
            : (theme === 'oro' ? '#060403' : '#030408');
        themeMeta.setAttribute('content', themeColor);
    }

    try {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            document.documentElement.classList.add('reduced-motion');
        }
    } catch {
        // Sin matchMedia se mantiene el comportamiento normal.
    }
})();
