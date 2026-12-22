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

    // ---- Flujo de los cinco elementos ------------------------------------------
    // Con el tema «elementos» y movimiento normal, el anillo y el remolino del CSS
    // recorren los elementos uno a uno (madera, fuego, tierra, metal, agua) y acaban
    // con la combinación de los cinco. Este flujo mueve el color de los canvas (éter,
    // asteroides, constelación) por la misma secuencia. No toca los tokens CSS a propósito: cambiarlos
    // varias veces por segundo invalida el estilo de todo el SVG y hundía la
    // inclinación 3D (ver docs/rendimiento.md).
    const FLOW_TICK_MS = 500;

    const mixRgb = (from, to, t) => from.map((c, i) => Math.round(c + (to[i] - c) * t));
    const toTriplet = rgb => rgb.join(', ');
    const WHITE = [255, 255, 255];

    // Paleta de canvas con la misma forma que readThemePalette, a partir de tres colores.
    function buildFlowPalette({ primary, secondary, tertiary }) {
        const p = toTriplet(primary);
        const s = toTriplet(secondary);
        const t = toTriplet(mixRgb(tertiary, WHITE, 0.55));
        return {
            etherColors: [t, p, s],
            constellation: { primary: p, secondary: s, tertiary: t },
            asteroidPalettes: [
                { core: toTriplet(mixRgb(primary, WHITE, 0.85)), trail: p },
                { core: toTriplet(mixRgb(secondary, WHITE, 0.85)), trail: s },
                { core: '255, 255, 255', trail: toTriplet(mixRgb(primary, WHITE, 0.45)) }
            ]
        };
    }

    function createElementFlow({ onPalette } = {}) {
        let timer = null;
        let startedAt = 0;
        let cssAnimation = null;

        // La secuencia CSS (elementsColor) manda: si existe, se lee su tiempo para
        // que canvas y anillo cambien de elemento a la vez, incluso tras ocultar la
        // pestaña. Sin ella (p. ej. en pruebas) se usa un reloj propio.
        function elapsedMs() {
            if (cssAnimation === null || cssAnimation.playState === 'idle') {
                const doc = root.document;
                cssAnimation = typeof doc.getAnimations === 'function'
                    ? doc.getAnimations().find(a => a.animationName === 'elementsColor') || null
                    : null;
            }
            if (cssAnimation && typeof cssAnimation.currentTime === 'number') return cssAnimation.currentTime;
            return root.performance.now() - startedAt;
        }

        function tick() {
            const elapsed = elapsedMs();
            const colors = Core.getElementFlowColors(elapsed);
            const phase = elapsed % Core.ELEMENT_FLOW_PERIOD_MS;
            const soloTotal = Core.ELEMENT_SOLO_MS * Core.ELEMENT_FLOW.length;
            const current = phase < soloTotal
                ? Core.ELEMENT_FLOW[Math.floor(phase / Core.ELEMENT_SOLO_MS)].id
                : 'combinado';
            const dataset = root.document.documentElement.dataset;
            if (dataset.elementFlow !== current) dataset.elementFlow = current;
            if (onPalette) onPalette(buildFlowPalette(colors));
        }

        function start() {
            if (timer !== null) return;
            startedAt = root.performance.now();
            cssAnimation = null;
            tick();
            timer = root.setInterval(tick, FLOW_TICK_MS);
        }

        function stop() {
            if (timer === null) return;
            root.clearInterval(timer);
            timer = null;
            cssAnimation = null;
            delete root.document.documentElement.dataset.elementFlow;
        }

        return Object.freeze({ start, stop, isRunning: () => timer !== null });
    }

    root.ClockTheme = Object.freeze({
        updateThemeMeta,
        applyThemeAttributes,
        readThemePalette,
        buildFlowPalette,
        createElementFlow
    });
})(globalThis);
