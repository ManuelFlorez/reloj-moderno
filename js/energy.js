// Animaciones de energía del reloj (ver README): destello al cambiar de minuto u hora,
// latido del segundero, ondas desde el centro y cometa que orbita la esfera.
// Todas animan solo transform y opacity (compositor), viven en #energyFx dentro de la
// escena 3D y respetan el movimiento reducido. Script clásico: window.ClockEnergy.
(function (root) {
    'use strict';

    const Core = root.ClockCore;

    function create({ state, prefersReducedMotion }) {
        const container = root.document.getElementById('energyFx');
        const flash = container.querySelector('.energy-flash');
        const pulse = container.querySelector('.energy-pulse');
        const comet = container.querySelector('.energy-comet');

        const COMET_PERIOD_MS = 60000;
        let previous = null;
        let cometAnimation = null;

        const isOn = key => !prefersReducedMotion.matches && Boolean(state[key]);

        function play(element, keyframes, options) {
            if (typeof element.animate === 'function') element.animate(keyframes, options);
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

        // Aplica los toggles (ondas y cometa se activan con clases del contenedor).
        function sync(date = new Date()) {
            container.classList.toggle('fx-waves', isOn('centerWaves'));
            container.classList.toggle('fx-comet', isOn('orbitComet'));
            syncComet(date);
        }

        // Se llama desde el bucle del reloj con la fecha actual.
        function tick(date) {
            const events = Core.getClockTickEvents(previous, date);
            previous = date;
            if (events.second && isOn('secondPulse')) playPulse();
            if (events.minute && isOn('minuteFlash')) playFlash(events.hour);
        }

        // Al volver de una pestaña oculta se reinicia la referencia y se realinea el cometa.
        function reset() {
            previous = null;
            sync();
        }

        return Object.freeze({ sync, tick, reset });
    }

    root.ClockEnergy = Object.freeze({ create });
})(window);
