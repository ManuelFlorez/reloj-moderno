// Parallax 3D interactivo con ratón y táctil (pointer events + rAF).
// Script clásico (window.ClockTilt). No conoce el estado global: recibe dos consultas.
(function (root) {
    'use strict';

    const MAX_TILT_DEGREES = 15;
    const TILT_RESET_DURATION_MS = 600;

    const Core = root.ClockCore;

    // isEnabled: ¿está activa la inclinación 3D? isAssembling: ¿corre el ensamblaje?
    // onTap: se llama tras un toque corto sobre el escenario (despliegue de capas).
    function create({ isEnabled, isAssembling, onTap }) {
        let tiltResetTimer = null;
        // Parallax 3D interactivo con mouse / touch (pointer events + rAF)
        const stage = document.getElementById('stage');
        const watchRoot = document.getElementById('watchRoot');
        // Reflejo de cristal: se desplaza en sentido contrario a la inclinación. Se
        // escribe solo su transform (compositor) para no invalidar el estilo del SVG.
        const glareSheen = document.getElementById('glassGlareSheen');
        const GLARE_SHIFT_PERCENT = 9;
        function moveGlare(nx, ny) {
            if (glareSheen) {
                glareSheen.style.transform = `translate3d(${(-nx * GLARE_SHIFT_PERCENT).toFixed(2)}%, ${(-ny * GLARE_SHIFT_PERCENT).toFixed(2)}%, 0)`;
            }
        }
        let tiltRafId = null;
        let pendingTilt = null;

        function resetTilt(animated) {
            if (isAssembling()) return;
            pendingTilt = null;
            if (tiltRafId !== null) {
                cancelAnimationFrame(tiltRafId);
                tiltRafId = null;
            }
            if (tiltResetTimer !== null) {
                clearTimeout(tiltResetTimer);
                tiltResetTimer = null;
            }
            if (animated) watchRoot.classList.add('resetting-tilt');
            watchRoot.style.setProperty('--tilt-x', '0deg');
            watchRoot.style.setProperty('--tilt-y', '0deg');
            moveGlare(0, 0);
            if (animated) {
                tiltResetTimer = setTimeout(() => {
                    tiltResetTimer = null;
                    watchRoot.classList.remove('resetting-tilt');
                }, TILT_RESET_DURATION_MS);
            }
        }

        function applyTilt(clientX, clientY) {
            if (!isEnabled() || isAssembling()) return;
            const rect = stage.getBoundingClientRect();
            if (!rect.width || !rect.height) return;
            const nx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
            const ny = Math.max(-1, Math.min(1, ((clientY - rect.top) / rect.height) * 2 - 1));
            watchRoot.style.setProperty('--tilt-x', `${(-ny * MAX_TILT_DEGREES).toFixed(2)}deg`);
            watchRoot.style.setProperty('--tilt-y', `${(nx * MAX_TILT_DEGREES).toFixed(2)}deg`);
            moveGlare(nx, ny);
        }

        function handleTilt(clientX, clientY) {
            if (!isAssembling() && tiltResetTimer !== null) {
                clearTimeout(tiltResetTimer);
                tiltResetTimer = null;
                watchRoot.classList.remove('resetting-tilt');
            }
            pendingTilt = { x: clientX, y: clientY };
            if (tiltRafId !== null) return;
            tiltRafId = requestAnimationFrame(() => {
                tiltRafId = null;
                if (pendingTilt) {
                    applyTilt(pendingTilt.x, pendingTilt.y);
                    pendingTilt = null;
                }
            });
        }

        stage.addEventListener('pointermove', e => {
            // En táctil solo seguimos el dedo principal para evitar saltos con varios dedos
            if (e.pointerType !== 'mouse' && !e.isPrimary) return;
            handleTilt(e.clientX, e.clientY);
        }, { passive: true });
        // El ratón solo inclina mientras está sobre el escenario; al salir
        // hacia la barra, el panel de ajustes o el fondo, vuelve suavemente.
        stage.addEventListener('pointerleave', e => {
            if (e.pointerType === 'mouse') resetTilt(true);
        }, { passive: true });
        // Un toque (o clic) corto y sin desplazamiento no es una inclinación: avisa a onTap.
        let tapStart = null;
        stage.addEventListener('pointerdown', e => {
            const primaryButton = e.pointerType !== 'mouse' || e.button === 0;
            tapStart = e.isPrimary && primaryButton
                ? { id: e.pointerId, x: e.clientX, y: e.clientY, at: performance.now() }
                : null;
        }, { passive: true });
        stage.addEventListener('pointerup', e => {
            const start = tapStart;
            tapStart = null;
            if (!start || start.id !== e.pointerId || !onTap) return;
            if (Core.isTapGesture(e.clientX - start.x, e.clientY - start.y, performance.now() - start.at)) onTap();
        }, { passive: true });
        stage.addEventListener('pointercancel', () => { tapStart = null; }, { passive: true });
        window.addEventListener('pointerup', e => {
            if (e.pointerType !== 'mouse') resetTilt(true);
        }, { passive: true });
        window.addEventListener('pointercancel', e => {
            if (e.pointerType !== 'mouse') resetTilt(true);
        }, { passive: true });
        document.documentElement.addEventListener('mouseleave', () => resetTilt(true));
        window.addEventListener('blur', () => resetTilt(true));

        // Cancela cualquier inclinación pendiente y deja el reloj plano sin animar
        // (se usa al ocultar la pestaña).
        function cancelPending() {
            if (tiltRafId !== null) {
                cancelAnimationFrame(tiltRafId);
                tiltRafId = null;
            }
            pendingTilt = null;
            if (tiltResetTimer !== null) {
                clearTimeout(tiltResetTimer);
                tiltResetTimer = null;
            }
            watchRoot.classList.remove('resetting-tilt');
            watchRoot.style.setProperty('--tilt-x', '0deg');
            watchRoot.style.setProperty('--tilt-y', '0deg');
            moveGlare(0, 0);
        }

        return Object.freeze({ reset: resetTilt, cancelPending });
    }

    root.ClockTilt = Object.freeze({ create });
})(globalThis);
