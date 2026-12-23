// Animaciones del reloj (ver README): destello al cambiar de minuto u hora, latido del
// segundero, ondas desde el centro, cometa orbital, reflejo de cristal con la
// inclinación, marea de éter cada hora y eclipse cada media hora. Animan solo
// transform y opacity (compositor), viven en #energyFx dentro de la escena 3D y
// respetan el movimiento reducido. También gestiona sus interruptores de Ajustes.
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
        ['btnEclipse', 'eclipse', 'Eclipse: la luna cruza la esfera cada media hora']
    ]);

    // scene: expone triggerEtherTide. onChange: se llama tras pulsar un interruptor
    // (la app sincroniza controles y guarda las preferencias).
    function create({ state, prefersReducedMotion, scene, onChange }) {
        const container = root.document.getElementById('energyFx');
        const flash = container.querySelector('.energy-flash');
        const pulse = container.querySelector('.energy-pulse');
        const comet = container.querySelector('.energy-comet');
        const eclipseMoon = container.querySelector('.eclipse-moon');
        const eclipseShade = container.querySelector('.eclipse-shade');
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

        return Object.freeze({ sync, syncControls, applyToggles, tick, reset });
    }

    root.ClockEnergy = Object.freeze({ create });
})(window);
