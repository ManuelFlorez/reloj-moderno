// Gestión centralizada de preferencias: lectura, validación y escritura en localStorage.
// Se expone como script clásico en window.ClockPreferences (requiere ClockCore) para
// conservar file:// y poder probarse en Node con node:vm. Lo usan bootstrap.js y app.js.
(function (root) {
    'use strict';

    const Core = root.ClockCore;
    const STORAGE_KEY = 'reloj-preferencias-v1';
    // Animaciones (js/energy.js y canvas-scene.js): destello por minuto, latido del
    // segundero, ondas desde el centro, cometa orbital, reflejo de cristal, aparición
    // progresiva de constelaciones, marea de éter cada hora, eclipse cada media hora,
    // despliegue de capas al tocar, tormenta de asteroides y onda expansiva cada hora.
    // Parten activas salvo con movimiento reducido; la onda expansiva (la más costosa)
    // parte apagada en dispositivos táctiles.
    const EFFECT_KEYS = Object.freeze([
        'minuteFlash', 'secondPulse', 'centerWaves', 'orbitComet',
        'glassGlare', 'constellationReveal', 'etherTide', 'eclipse',
        'layerUnfold', 'asteroidStorm', 'shockwave'
    ]);
    const OFF_ON_COMPACT_KEYS = Object.freeze(['shockwave']);
    const BOOLEAN_KEYS = Object.freeze(['is3DActive', 'etherActive', 'sweepMode', 'lumeActive', 'autoAsteroids', ...EFFECT_KEYS]);

    // Valores por defecto de los toggles: los efectos parten activos salvo con
    // movimiento reducido (y los más costosos, también salvo en táctil), y el lume
    // parte siempre apagado.
    function getDefaultToggles(reducedMotion = false, compactDevice = false) {
        const toggles = {
            is3DActive: !reducedMotion,
            etherActive: !reducedMotion,
            sweepMode: !reducedMotion,
            lumeActive: false,
            autoAsteroids: !reducedMotion
        };
        for (const key of EFFECT_KEYS) {
            toggles[key] = !reducedMotion && !(compactDevice && OFF_ON_COMPACT_KEYS.includes(key));
        }
        return toggles;
    }

    // Normaliza datos crudos (cadena JSON u objeto). Los datos corruptos o desconocidos
    // se ignoran: tema y formato horario siempre son válidos y los booleanos ausentes
    // o inválidos se omiten para que apliquen los valores por defecto.
    function parsePreferences(raw) {
        let data = null;
        if (typeof raw === 'string' && raw) {
            try {
                data = JSON.parse(raw);
            } catch {
                data = null;
            }
        } else if (raw && typeof raw === 'object') {
            data = raw;
        }
        if (!data || typeof data !== 'object' || Array.isArray(data)) data = {};

        const preferences = {
            hourFormat: Core.normalizeHourFormat(data.hourFormat),
            dateFormat: Core.normalizeDateFormat(data.dateFormat),
            theme: Core.normalizeTheme(data.theme)
        };
        for (const key of BOOLEAN_KEYS) {
            if (typeof data[key] === 'boolean') preferences[key] = data[key];
        }
        return preferences;
    }

    // Combina las preferencias guardadas con los valores por defecto de los toggles.
    function resolveToggles(preferences, reducedMotion = false, compactDevice = false) {
        const toggles = getDefaultToggles(reducedMotion, compactDevice);
        for (const key of BOOLEAN_KEYS) {
            if (preferences && typeof preferences[key] === 'boolean') toggles[key] = preferences[key];
        }
        return toggles;
    }

    function getStorage() {
        try {
            return root.localStorage || null;
        } catch {
            return null;
        }
    }

    function readPreferences(storage = getStorage()) {
        if (!storage) return parsePreferences(null);
        try {
            return parsePreferences(storage.getItem(STORAGE_KEY));
        } catch {
            return parsePreferences(null);
        }
    }

    // Guarda solo las claves conocidas; devuelve false si el almacenamiento no está disponible.
    function writePreferences(state, storage = getStorage()) {
        if (!storage) return false;
        const data = {};
        for (const key of BOOLEAN_KEYS) {
            if (typeof state[key] === 'boolean') data[key] = state[key];
        }
        data.hourFormat = Core.normalizeHourFormat(state.hourFormat);
        data.dateFormat = Core.normalizeDateFormat(state.dateFormat);
        data.theme = Core.normalizeTheme(state.theme);
        try {
            storage.setItem(STORAGE_KEY, JSON.stringify(data));
            return true;
        } catch {
            return false;
        }
    }

    function clearPreferences(storage = getStorage()) {
        if (!storage) return false;
        try {
            storage.removeItem(STORAGE_KEY);
            return true;
        } catch {
            return false;
        }
    }

    root.ClockPreferences = Object.freeze({
        STORAGE_KEY,
        BOOLEAN_KEYS,
        EFFECT_KEYS,
        getDefaultToggles,
        parsePreferences,
        resolveToggles,
        readPreferences,
        writePreferences,
        clearPreferences
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
