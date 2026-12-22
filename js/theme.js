// Tema: aplicación de data-theme y theme-color, y lectura de los tokens CSS que usan los canvas.
// Script clásico (window.ClockTheme). No guarda estado: el tema activo vive en app.js.
(function (root) {
    'use strict';

    const Core = root.ClockCore;

    function updateThemeMeta(theme) {
        const meta = root.document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', Core.THEMES[theme].themeColor);
    }

    function applyThemeAttributes(theme) {
        root.document.documentElement.dataset.theme = theme;
        updateThemeMeta(theme);
    }

    // Los canvas leen los tokens CSS del tema activo en cada cambio.
    function readThemePalette(styles = root.getComputedStyle(root.document.documentElement)) {
        const token = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;
        const primary = token('--accent-primary-rgb', '0, 242, 255');
        const secondary = token('--accent-secondary-rgb', '168, 85, 247');
        const tertiary = token('--accent-tertiary-rgb', '230, 198, 135');
        return {
            etherColors: [tertiary, primary, secondary],
            constellation: { primary, secondary, tertiary },
            asteroidPalettes: [
                { core: token('--accent-primary-pale-rgb', '235, 252, 255'), trail: primary },
                { core: token('--accent-secondary-pale-rgb', '245, 232, 255'), trail: secondary },
                { core: '255, 255, 255', trail: token('--accent-primary-light-rgb', '165, 243, 252') }
            ]
        };
    }

    root.ClockTheme = Object.freeze({ updateThemeMeta, applyThemeAttributes, readThemePalette });
})(globalThis);
