// Secuencia cinematográfica de auto-ensamblaje 3D (~2.2 s), estado "ensamblando" y
// despliegue de capas en cascada al tocar el reloj (#64, ~2.5 s). Script clásico
// (window.ClockAssembly).
(function (root) {
    'use strict';

    const ASSEMBLY_START_DELAY_MS = 80;
    const ASSEMBLY_TILT_RESET_DELAY_MS = 1650;
    const ASSEMBLY_END_DELAY_MS = 2350;
    const ASSEMBLY_LAYER_STAGGER_MS = 170;

    // Despliegue de capas (#64): reutiliza la clase `assembling` (promueve las capas solo
    // mientras dura) y el estado «ensamblando», con lo que la inclinación se ignora y no
    // se solapan dos fuentes de movimiento 3D. Solo mueve las capas en profundidad
    // (translateZ, sin opacidad, escala ni giro): cada capa sigue siendo la misma textura.
    const UNFOLD_STAGGER_MS = 70;
    const UNFOLD_TRANSITION_MS = 600;
    const UNFOLD_HOLD_MS = 350;
    const UNFOLD_TILT = Object.freeze({ x: '14deg', y: '-12deg' });

    function create({ prefersReducedMotion }) {
        // Animación cinematográfica de auto-ensamblaje 3D (~2.2s)
        const watchRoot = document.getElementById('watchRoot');
        const layerOrder = ['backplate', 'gears', 'bridges', 'bezel', 'hands', 'core', 'sapphire'];
        const sapphireSheen = document.getElementById('sapphireSheen');
        let assemblyTimers = [];
        let isAssembling = false;

        function clearLayerDelays() {
            layerOrder.forEach(name => {
                const el = watchRoot.querySelector(`[data-layer="${name}"]`);
                if (el) el.style.transitionDelay = '0ms';
            });
        }

        function settleAssembly() {
            assemblyTimers.forEach(t => clearTimeout(t));
            assemblyTimers = [];
            isAssembling = false;
            watchRoot.classList.remove('exploded', 'resetting-tilt', 'assembling', 'unfolding', 'unfolded');
            watchRoot.style.setProperty('--tilt-x', '0deg');
            watchRoot.style.setProperty('--tilt-y', '0deg');
            clearLayerDelays();
            sapphireSheen.classList.remove('sapphire-sheen-anim');
        }

        function runAssemblySequence() {
            if (prefersReducedMotion.matches || document.hidden) {
                settleAssembly();
                return;
            }

            assemblyTimers.forEach(t => clearTimeout(t));
            assemblyTimers = [];
            isAssembling = true;
            watchRoot.classList.remove('unfolding', 'unfolded');
            watchRoot.style.setProperty('--tilt-x', '16deg');
            watchRoot.style.setProperty('--tilt-y', '-14deg');
            watchRoot.classList.add('assembling', 'resetting-tilt', 'exploded');
            clearLayerDelays();
            sapphireSheen.classList.remove('sapphire-sheen-anim');

            assemblyTimers.push(setTimeout(() => {
                watchRoot.classList.remove('exploded');
                layerOrder.forEach((name, idx) => {
                    const el = watchRoot.querySelector(`[data-layer="${name}"]`);
                    if (el) el.style.transitionDelay = `${idx * ASSEMBLY_LAYER_STAGGER_MS}ms`;
                });
            }, ASSEMBLY_START_DELAY_MS));

            assemblyTimers.push(setTimeout(() => {
                watchRoot.style.setProperty('--tilt-x', '0deg');
                watchRoot.style.setProperty('--tilt-y', '0deg');
                sapphireSheen.classList.add('sapphire-sheen-anim');
            }, ASSEMBLY_TILT_RESET_DELAY_MS));

            assemblyTimers.push(setTimeout(() => {
                isAssembling = false;
                watchRoot.classList.remove('resetting-tilt', 'assembling');
                clearLayerDelays();
            }, ASSEMBLY_END_DELAY_MS));
        }

        // Retardo escalonado por capa: de arriba abajo al separar y de abajo arriba al juntar.
        function setUnfoldDelays(topFirst) {
            layerOrder.forEach((name, idx) => {
                const el = watchRoot.querySelector(`[data-layer="${name}"]`);
                const step = topFirst ? layerOrder.length - 1 - idx : idx;
                if (el) el.style.transitionDelay = `${step * UNFOLD_STAGGER_MS}ms`;
            });
        }

        // Separa las capas en cascada y las vuelve a juntar. Devuelve false si no puede
        // empezar (movimiento reducido, pestaña oculta o ya hay una secuencia en curso).
        function unfoldLayers() {
            if (prefersReducedMotion.matches || document.hidden || isAssembling) return false;

            const cascadeMs = (layerOrder.length - 1) * UNFOLD_STAGGER_MS + UNFOLD_TRANSITION_MS;
            isAssembling = true;
            watchRoot.style.setProperty('--tilt-x', UNFOLD_TILT.x);
            watchRoot.style.setProperty('--tilt-y', UNFOLD_TILT.y);
            setUnfoldDelays(true);
            watchRoot.classList.add('assembling', 'resetting-tilt', 'unfolding', 'unfolded');

            assemblyTimers.push(setTimeout(() => {
                setUnfoldDelays(false);
                watchRoot.classList.remove('unfolded');
                watchRoot.style.setProperty('--tilt-x', '0deg');
                watchRoot.style.setProperty('--tilt-y', '0deg');
            }, cascadeMs + UNFOLD_HOLD_MS));

            assemblyTimers.push(setTimeout(() => {
                isAssembling = false;
                watchRoot.classList.remove('assembling', 'resetting-tilt', 'unfolding');
                clearLayerDelays();
            }, cascadeMs * 2 + UNFOLD_HOLD_MS + 40));
            return true;
        }

        return Object.freeze({
            run: runAssemblySequence,
            unfold: unfoldLayers,
            settle: settleAssembly,
            isAssembling: () => isAssembling
        });
    }

    root.ClockAssembly = Object.freeze({ create });
})(globalThis);
