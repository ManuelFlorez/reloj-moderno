// Animaciones del reloj (ver README): destello al cambiar de minuto u hora, latido del
// segundero, ondas desde el centro, cometa orbital, reflejo de cristal con la
// inclinación, marea de éter cada hora, eclipse cada media hora, y las de alto costo:
// despliegue de capas al tocar, tormenta de asteroides y onda expansiva cada hora.
// Animan solo transform y opacity (compositor), viven en #energyFx dentro de la
// escena 3D (salvo la onda, a pantalla completa) y respetan el movimiento reducido.
// También gestiona sus interruptores de Ajustes.
// Script clásico: window.ClockEnergy.
(function (root) {
    'use strict';

    const Core = root.ClockCore;

    // [id del botón, clave de estado, descripción]. Las constelaciones progresivas se
    // aplican en canvas-scene.js y la inclinación del reflejo en tilt.js: aquí solo
    // viven su interruptor y las clases del contenedor.
    const CONTROLS = Object.freeze([
        ['btnMinuteFlash', 'minuteFlash', 'Destello de luz al cambiar el minuto (más grande en cada hora)'],
        ['btnSecondPulse', 'secondPulse', 'Latido de la corona central en cada segundo'],
        ['btnCenterWaves', 'centerWaves', 'Ondas que nacen en el centro de la esfera'],
        ['btnOrbitComet', 'orbitComet', 'Cometa que da una vuelta a la esfera cada minuto'],
        ['btnGlassGlare', 'glassGlare', 'Reflejo de cristal que se mueve con la inclinación'],
        ['btnConstellationReveal', 'constellationReveal', 'Las constelaciones se dibujan poco a poco'],
        ['btnEtherTide', 'etherTide', 'Marea de partículas en espiral cada hora'],
        ['btnEclipse', 'eclipse', 'Eclipse: la luna cruza la esfera cada media hora'],
        ['btnLayerUnfold', 'layerUnfold', 'Al tocar el reloj, las capas se separan en 3D y vuelven a juntarse'],
        ['btnAsteroidStorm', 'asteroidStorm', 'Tormenta de asteroides al cambiar la hora (necesita la lluvia automática)'],
        ['btnShockwave', 'shockwave', 'Onda expansiva que cruza la pantalla cada hora y empuja el éter']
    ]);

    // Vista previa con atajos de teclado (teclas 1–9 y D, T, O): lanzan cada animación
    // una vez aunque su interruptor esté apagado. Solo se bloquean con movimiento reducido.
    const PREVIEW_LABELS = Object.freeze([
        'Destello de minuto', 'Destello de hora', 'Latido del segundero',
        'Ondas del centro', 'Cometa orbital', 'Reflejo de cristal',
        'Constelaciones', 'Marea de éter', 'Eclipse',
        'Despliegue de capas', 'Tormenta de asteroides', 'Onda expansiva'
    ]);

    // scene: expone triggerEtherTide, triggerShockwave y triggerShower. assembly: expone
    // unfold. onChange: se llama tras pulsar un interruptor (la app sincroniza controles
    // y guarda las preferencias).
    function create({ state, prefersReducedMotion, scene, assembly, onChange }) {
        const container = root.document.getElementById('energyFx');
        const flash = container.querySelector('.energy-flash');
        const pulse = container.querySelector('.energy-pulse');
        const comet = container.querySelector('.energy-comet');
        const eclipseMoon = container.querySelector('.eclipse-moon');
        const eclipseShade = container.querySelector('.eclipse-shade');
        const glareSheen = root.document.getElementById('glassGlareSheen');
        const previewStatus = root.document.getElementById('previewStatus');
        const controls = CONTROLS.map(([id, key, title]) => ({
            button: root.document.getElementById(id), key, title
        }));

        const COMET_PERIOD_MS = 60000;
        const ECLIPSE_MS = 12000;
        let previous = null;
        let cometAnimation = null;
        let eclipseAnimations = [];

        const isOn = key => !prefersReducedMotion.matches && Boolean(state[key]);

        function play(element, keyframes, options) {
            return typeof element.animate === 'function' ? element.animate(keyframes, options) : null;
        }

        // Pulso de la corona en cada segundo.
        function playPulse() {
            play(pulse, [
                { transform: 'translate(-50%, -50%) scale(0.5)', opacity: 0.9 },
                { transform: 'translate(-50%, -50%) scale(2.4)', opacity: 0 }
            ], { duration: 650, easing: 'cubic-bezier(0.16, 0.7, 0.3, 1)' });
        }

        // Onda de luz hacia fuera al cambiar el minuto; más grande y brillante en la hora.
        function playFlash(isHour) {
            play(flash, [
                { transform: 'translate(-50%, -50%) scale(0.82)', opacity: isHour ? 1 : 0.85 },
                { transform: `translate(-50%, -50%) scale(${isHour ? 1.75 : 1.35})`, opacity: 0 }
            ], { duration: isHour ? 1800 : 1200, easing: 'cubic-bezier(0.2, 0.6, 0.3, 1)' });
        }

        // Eclipse: la luna cruza la esfera de izquierda a derecha y la atenúa en el centro.
        function playEclipse() {
            eclipseAnimations.forEach(animation => animation.cancel());
            const options = { duration: ECLIPSE_MS, easing: 'ease-in-out', fill: 'none' };
            eclipseAnimations = [
                play(eclipseMoon, [
                    { transform: 'translateX(-230%)' },
                    { transform: 'translateX(230%)' }
                ], options),
                play(eclipseShade, [
                    { opacity: 0 }, { opacity: 0.55, offset: 0.5 }, { opacity: 0 }
                ], { ...options, easing: 'linear' })
            ].filter(Boolean);
        }

        function secondsIntoMinute(date) {
            return date.getSeconds() * 1000 + date.getMilliseconds();
        }

        // El cometa da una vuelta por minuto y arranca en el ángulo del segundo actual.
        function syncComet(date) {
            if (typeof comet.animate !== 'function') return;
            if (!cometAnimation) {
                cometAnimation = comet.animate(
                    [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }],
                    { duration: COMET_PERIOD_MS, iterations: Infinity }
                );
            }
            if (isOn('orbitComet')) {
                cometAnimation.currentTime = secondsIntoMinute(date);
                cometAnimation.play();
            } else {
                cometAnimation.pause();
            }
        }

        // Aplica los toggles (ondas, cometa y reflejo se activan con clases del contenedor).
        function sync(date = new Date()) {
            container.classList.toggle('fx-waves', isOn('centerWaves'));
            container.classList.toggle('fx-comet', isOn('orbitComet'));
            container.classList.toggle('fx-glare', isOn('glassGlare'));
            syncComet(date);
            if (!isOn('eclipse')) {
                eclipseAnimations.forEach(animation => animation.cancel());
                eclipseAnimations = [];
            }
        }

        // Se llama desde el bucle del reloj con la fecha actual.
        function tick(date) {
            const events = Core.getClockTickEvents(previous, date);
            previous = date;
            if (events.second && isOn('secondPulse')) playPulse();
            if (events.minute && isOn('minuteFlash')) playFlash(events.hour);
            if (events.hour && isOn('etherTide')) scene.triggerEtherTide();
            if (events.minute && date.getMinutes() === 30 && isOn('eclipse')) playEclipse();
            if (events.hour && isOn('shockwave')) scene.triggerShockwave();
        }

        // Toque corto sobre el reloj (lo detecta tilt.js): despliega las capas.
        function handleTap() {
            if (isOn('layerUnfold')) assembly.unfold();
        }

        // Mantiene una clase en el contenedor durante `ms` (varias llamadas la renuevan).
        const previewTimers = new Map();
        function holdClass(className, ms) {
            container.classList.add(className);
            clearTimeout(previewTimers.get(className));
            previewTimers.set(className, setTimeout(() => {
                container.classList.remove(className);
                previewTimers.delete(className);
            }, ms));
        }

        function announce(message) {
            if (!previewStatus) return;
            previewStatus.textContent = '';
            // Se vacía y se rellena en otro turno para que el lector lo anuncie siempre.
            setTimeout(() => { previewStatus.textContent = message; }, 30);
        }

        // Lanza la animación `slot` (1–9) una vez. Devuelve su nombre o null si no se pudo.
        function preview(slot) {
            const label = PREVIEW_LABELS[slot - 1];
            if (!label) return null;
            if (prefersReducedMotion.matches) {
                announce('Las animaciones no están disponibles con movimiento reducido');
                return null;
            }
            switch (slot) {
                case 1: playFlash(false); break;
                case 2: playFlash(true); break;
                case 3:
                    playPulse();
                    setTimeout(playPulse, 700);
                    setTimeout(playPulse, 1400);
                    break;
                case 4: holdClass('fx-waves-preview', 7000); break;
                case 5:
                    holdClass('fx-comet-preview', 4200);
                    play(comet, [{ transform: 'rotate(0deg)' }, { transform: 'rotate(360deg)' }], { duration: 4000, easing: 'ease-in-out' });
                    break;
                case 6:
                    holdClass('fx-glare-preview', 1800);
                    play(glareSheen, [
                        { transform: 'translate3d(9%, -9%, 0)' },
                        { transform: 'translate3d(-9%, 9%, 0)' }
                    ], { duration: 1600, easing: 'ease-in-out' });
                    break;
                case 7: scene.triggerShower(false, { forceReveal: true }); break;
                case 8:
                    if (!state.etherActive) {
                        announce('Activa las partículas de éter para ver la marea');
                        return null;
                    }
                    scene.triggerEtherTide({ force: true });
                    break;
                case 9: playEclipse(); break;
                case 10:
                    if (!assembly.unfold()) {
                        announce('Espera a que termine la animación en curso');
                        return null;
                    }
                    break;
                case 11: scene.triggerShower(false, { storm: true, forceReveal: true }); break;
                default: scene.triggerShockwave({ force: true });
            }
            announce(`Vista previa: ${label}`);
            return label;
        }

        // Al volver de una pestaña oculta se reinicia la referencia y se realinea el cometa.
        function reset() {
            previous = null;
            sync();
        }

        // Botones de Ajustes: se deshabilitan con movimiento reducido sin tocar la
        // preferencia guardada (igual que la lluvia automática).
        function syncControls() {
            const reduced = prefersReducedMotion.matches;
            for (const { button, key, title } of controls) {
                const active = !reduced && Boolean(state[key]);
                button.disabled = reduced;
                button.classList.toggle('active-cyan', active);
                button.setAttribute('aria-pressed', String(active));
                button.title = reduced ? 'No disponible con movimiento reducido' : title;
            }
            sync();
        }

        // Copia los valores de un conjunto de toggles ya resuelto al estado compartido.
        function applyToggles(toggles) {
            for (const { key } of controls) state[key] = toggles[key];
        }

        for (const { button, key } of controls) {
            button.addEventListener('click', () => {
                if (prefersReducedMotion.matches) return;
                state[key] = !state[key];
                if (onChange) onChange();
            });
        }

        return Object.freeze({ sync, syncControls, applyToggles, tick, reset, preview, handleTap });
    }

    root.ClockEnergy = Object.freeze({ create, PREVIEW_LABELS });
})(window);
