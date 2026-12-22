// Secuencia cinematográfica de auto-ensamblaje 3D (~2.2 s) y estado "ensamblando".
// Script clásico (window.ClockAssembly).
(function (root) {
    'use strict';

    const ASSEMBLY_START_DELAY_MS = 80;
    const ASSEMBLY_TILT_RESET_DELAY_MS = 1650;
    const ASSEMBLY_END_DELAY_MS = 2350;
    const ASSEMBLY_LAYER_STAGGER_MS = 170;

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
            watchRoot.classList.remove('exploded', 'resetting-tilt', 'assembling');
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

        return Object.freeze({
            run: runAssemblySequence,
            settle: settleAssembly,
            isAssembling: () => isAssembling
        });
    }

    root.ClockAssembly = Object.freeze({ create });
})(globalThis);
