// Punto de composición y arranque del reloj. La lógica de cada dominio vive en scripts
// clásicos independientes (ver README, "Arquitectura y orden de scripts"):
// clock-core (lógica pura), preferences, theme, dial (SVG), canvas-scene (éter, asteroides,
// constelaciones), assembly, tilt, settings y pwa. Aquí se crea el estado compartido, se
// conectan los módulos y se mantienen el bucle del reloj, los controles y el arranque.
(function () {
    'use strict';

    const Core = window.ClockCore;
    const Preferences = window.ClockPreferences;
    const Theme = window.ClockTheme;
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    document.documentElement.classList.toggle('reduced-motion', prefersReducedMotion.matches);

    // Preferencias persistidas (js/preferences.js); si localStorage no está disponible
    // se usan los valores por defecto.
    const storedPreferences = Preferences.readPreferences();
    const initialToggles = Preferences.resolveToggles(storedPreferences, prefersReducedMotion.matches);

    // Estado compartido y mutable: los módulos lo reciben por referencia y lo leen al vuelo.
    const state = {
        is3DActive: initialToggles.is3DActive,
        etherActive: initialToggles.etherActive,
        sweepMode: initialToggles.sweepMode,
        lumeActive: initialToggles.lumeActive,
        autoAsteroids: initialToggles.autoAsteroids,
        minuteFlash: initialToggles.minuteFlash,
        secondPulse: initialToggles.secondPulse,
        centerWaves: initialToggles.centerWaves,
        orbitComet: initialToggles.orbitComet,
        hourFormat: storedPreferences.hourFormat,
        dateFormat: storedPreferences.dateFormat,
        theme: storedPreferences.theme
    };

    Theme.applyThemeAttributes(state.theme);

    function savePreferences() {
        Preferences.writePreferences(state);
    }

    // Módulos de dominio (los scripts correspondientes se cargan antes que app.js).
    const scene = window.ClockScene.create({
        state,
        palette: Theme.readThemePalette(),
        prefersReducedMotion,
        requestUpdate: () => restartClockUpdates()
    });
    const assembly = window.ClockAssembly.create({ prefersReducedMotion });
    const tilt = window.ClockTilt.create({
        isEnabled: () => state.is3DActive,
        isAssembling: assembly.isAssembling
    });
    const ClockSettings = window.ClockSettings;
    let dial = { gears: [] };

    // Bucle principal del reloj
    const hourEl = document.getElementById('hourHand');
    const minuteEl = document.getElementById('minuteHand');
    const secondEl = document.getElementById('secondHand');
    const digitalEl = document.getElementById('digitalClock');
    const digitalDateEl = document.getElementById('digitalDate');
    const balanceRotor = document.getElementById('balanceRotor');
    const moonRotor = document.getElementById('moonDiscRotor');

    let lastTime = null;
    let animationFrameId = null;
    let reducedMotionTimer = null;
    let oscPhase = 0;
    let moonAngle = 0;
    let lastHourTransform = '';
    let lastMinuteTransform = '';
    let lastSecondTransform = '';
    let lastDigitalText = '';
    let lastDigitalDateTime = '';
    let lastDigitalDate = '';
    let lastTriggeredMinuteKey = '';

    // Animaciones de energía (js/energy.js): destello, latido, ondas y cometa.
    const energy = window.ClockEnergy.create({ state, prefersReducedMotion });

    function renderDigitalClock(d) {
        const digitalText = Core.formatClockTime(d, state.hourFormat);
        const isoDateTime = Core.formatIsoDateTime(d);
        if (digitalText !== lastDigitalText || isoDateTime !== lastDigitalDateTime) {
            lastDigitalText = digitalText;
            lastDigitalDateTime = isoDateTime;
            digitalEl.textContent = digitalText;
            digitalEl.setAttribute('datetime', isoDateTime);
        }
        const localDate = Core.formatDate(d, state.dateFormat);
        if (localDate !== lastDigitalDate) {
            lastDigitalDate = localDate;
            digitalDateEl.textContent = localDate;
        }
    }

    function scheduleClockUpdate() {
        if (document.hidden || animationFrameId !== null || reducedMotionTimer !== null) return;

        if (prefersReducedMotion.matches && !state.sweepMode && !state.etherActive && !scene.hasParticles()) {
            // Alinear la actualización con el inicio del siguiente segundo
            const delay = 1000 - (Date.now() % 1000) + 10;
            reducedMotionTimer = setTimeout(() => {
                reducedMotionTimer = null;
                updateClock(performance.now());
            }, delay);
            return;
        }

        animationFrameId = requestAnimationFrame(updateClock);
    }

    function restartClockUpdates() {
        if (reducedMotionTimer !== null) {
            clearTimeout(reducedMotionTimer);
            reducedMotionTimer = null;
        }
        scheduleClockUpdate();
    }

    function updateClock(nowMs) {
        animationFrameId = null;
        const dt = lastTime === null ? 0 : Math.min(0.1, (nowMs - lastTime) / 1000);
        lastTime = nowMs;

        const d = new Date();
        const ms = d.getMilliseconds();
        const sec = d.getSeconds();
        const min = d.getMinutes();
        const hours = d.getHours();

        const angles = Core.computeHandAngles({
            hours,
            minutes: min,
            seconds: sec,
            milliseconds: ms,
            sweepMode: state.sweepMode,
            reducedMotion: prefersReducedMotion.matches
        });

        const secTransform = Core.formatSvgRotation(angles.second);
        const minTransform = Core.formatSvgRotation(angles.minute);
        const hrTransform = Core.formatSvgRotation(angles.hour);
        if (secTransform !== lastSecondTransform) {
            secondEl.setAttribute('transform', secTransform);
            lastSecondTransform = secTransform;
        }
        if (minTransform !== lastMinuteTransform) {
            minuteEl.setAttribute('transform', minTransform);
            lastMinuteTransform = minTransform;
        }
        if (hrTransform !== lastHourTransform) {
            hourEl.setAttribute('transform', hrTransform);
            lastHourTransform = hrTransform;
        }

        renderDigitalClock(d);
        energy.tick(d);

        // Lluvia automática de asteroides + constelación cada minuto (segundo 00)
        const minuteKey = `${hours}:${min}`;
        if (!prefersReducedMotion.matches && state.autoAsteroids && sec === 0 && minuteKey !== lastTriggeredMinuteKey) {
            lastTriggeredMinuteKey = minuteKey;
            scene.triggerShower(false);
        }

        if (!prefersReducedMotion.matches) {
            dial.gears.forEach(g => {
                g.angle = (g.angle + g.speed * dt) % 360;
                g.rotor.setAttribute('transform', `rotate(${g.angle.toFixed(2)})`);
            });

            oscPhase += dt * Math.PI * 2 * 4;
            balanceRotor.setAttribute('transform', `rotate(${(Math.sin(oscPhase) * 112).toFixed(1)})`);

            moonAngle = (moonAngle + 3.2 * dt) % 360;
            moonRotor.setAttribute('transform', `rotate(${moonAngle.toFixed(2)} 400 526)`);
        }

        scene.updateAsteroids(dt);
        scene.updateEther(dt);
        scheduleClockUpdate();
    }

    // 11. Espacio dinámico reservado para la barra de controles
    const controlBar = document.querySelector('.control-bar');
    let controlsRafId = null;

    function updateControlsHeight() {
        if (!controlBar) return;
        const barBottom = parseFloat(getComputedStyle(controlBar).bottom) || 0;
        const total = controlBar.getBoundingClientRect().height + barBottom + 14;
        document.documentElement.style.setProperty('--controls-h', `${Math.ceil(total)}px`);
    }

    function scheduleControlsHeightUpdate() {
        if (controlsRafId !== null) return;
        controlsRafId = requestAnimationFrame(() => {
            controlsRafId = null;
            updateControlsHeight();
        });
    }

    // Medición inicial (el script está al final del body)
    updateControlsHeight();

    if (controlBar && typeof ResizeObserver === 'function') {
        const controlsObserver = new ResizeObserver(scheduleControlsHeightUpdate);
        controlsObserver.observe(controlBar);
        // Liberar el observer al abandonar la página
        window.addEventListener('pagehide', () => controlsObserver.disconnect(), { once: true });
    }

    // El offset inferior (bottom) puede cambiar con las media queries sin alterar el alto de la barra
    window.addEventListener('resize', scheduleControlsHeightUpdate);

    // Controles
    document.getElementById('btnReplay').addEventListener('click', assembly.run);

    const btnToggle3D = document.getElementById('btnToggle3D');
    const btnToggleEther = document.getElementById('btnToggleEther');
    const btnAsteroids = document.getElementById('btnAsteroids');
    const btnSweep = document.getElementById('btnSweep');
    const btnLume = document.getElementById('btnLume');
    const btnAutoAsteroids = document.getElementById('btnAutoAsteroids');
    // Interruptores de las animaciones de energía: [botón, clave de estado, descripción].
    const energyControls = [
        ['btnMinuteFlash', 'minuteFlash', 'Destello de luz al cambiar el minuto (más grande en cada hora)'],
        ['btnSecondPulse', 'secondPulse', 'Latido de la corona central en cada segundo'],
        ['btnCenterWaves', 'centerWaves', 'Ondas que nacen en el centro de la esfera'],
        ['btnOrbitComet', 'orbitComet', 'Cometa que da una vuelta a la esfera cada minuto']
    ].map(([id, key, title]) => ({ button: document.getElementById(id), key, title }));
    const btnFullscreen = document.getElementById('btnFullscreen');
    const btnHourFormat = document.getElementById('btnHourFormat');
    const themeSelect = document.getElementById('themeSelect');
    const dateFormatSelect = document.getElementById('dateFormatSelect');
    const btnResetPreferences = document.getElementById('btnResetPreferences');
    const preferencesStatus = document.getElementById('preferencesStatus');
    const settingsPanel = document.getElementById('settingsPanel');
    const reducedMotionNote = document.getElementById('reducedMotionNote');
    const fsLabel = document.getElementById('fsLabel');

    // Las opciones salen del registro de ClockCore: añadir un tema o formato
    // solo requiere tocar el núcleo y los tokens CSS.
    function fillSelect(select, ids, registry) {
        select.replaceChildren(...ids.map(id => {
            const option = document.createElement('option');
            option.value = id;
            option.textContent = registry[id].label;
            return option;
        }));
    }

    fillSelect(themeSelect, Core.THEME_IDS, Core.THEMES);
    fillSelect(dateFormatSelect, Core.DATE_FORMAT_IDS, Core.DATE_FORMATS);

    function syncControls() {
        const reducedMotion = prefersReducedMotion.matches;

        btnToggle3D.classList.toggle('active-cyan', state.is3DActive);
        btnToggle3D.setAttribute('aria-pressed', String(state.is3DActive));

        btnToggleEther.classList.toggle('active-violet', state.etherActive);
        btnToggleEther.setAttribute('aria-pressed', String(state.etherActive));
        scene.setEtherVisible(state.etherActive);

        btnSweep.classList.toggle('active-cyan', state.sweepMode);
        btnSweep.setAttribute('aria-pressed', String(state.sweepMode));

        document.body.classList.toggle('lume-active', state.lumeActive);
        btnLume.classList.toggle('active-cyan', state.lumeActive);
        btnLume.setAttribute('aria-pressed', String(state.lumeActive));

        // La lluvia automática queda deshabilitada con movimiento reducido
        // sin modificar la preferencia guardada para cuando se desactive.
        btnAutoAsteroids.disabled = reducedMotion;
        const autoAsteroidsActive = !reducedMotion && state.autoAsteroids;
        btnAutoAsteroids.classList.toggle('active-cyan', autoAsteroidsActive);
        btnAutoAsteroids.setAttribute('aria-pressed', String(autoAsteroidsActive));
        btnAutoAsteroids.title = reducedMotion
            ? 'No disponible con movimiento reducido'
            : 'Activar o desactivar la lluvia automática de asteroides cada minuto';

        // Igual que la lluvia automática: deshabilitadas con movimiento reducido sin
        // tocar la preferencia guardada.
        for (const { button, key, title } of energyControls) {
            const active = !reducedMotion && state[key];
            button.disabled = reducedMotion;
            button.classList.toggle('active-cyan', active);
            button.setAttribute('aria-pressed', String(active));
            button.title = reducedMotion ? 'No disponible con movimiento reducido' : title;
        }
        energy.sync();

        btnHourFormat.setAttribute('aria-pressed', String(state.hourFormat === '12'));
        themeSelect.value = state.theme;
        dateFormatSelect.value = state.dateFormat;

        reducedMotionNote.hidden = !reducedMotion;
    }

    // Panel de ajustes y atajos globales (js/settings.js).
    ClockSettings.create({
        actions: {
            toggle3D: () => toggle3D(),
            rebuild: () => assembly.run(),
            toggleLume: () => toggleLume(),
            toggleFullscreen: () => toggleFullscreen()
        }
    });

    function toggle3D() {
        state.is3DActive = !state.is3DActive;
        if (!state.is3DActive) tilt.reset(true);
        syncControls();
        savePreferences();
    }

    function toggleLume() {
        state.lumeActive = !state.lumeActive;
        syncControls();
        savePreferences();
    }

    function toggleHourFormat() {
        state.hourFormat = Core.nextHourFormat(state.hourFormat);
        lastDigitalText = '';
        lastDigitalDateTime = '';
        renderDigitalClock(new Date());
        syncControls();
        savePreferences();
    }

    // Flujo de color del tema «Cinco elementos»: solo corre con ese tema, con
    // movimiento normal y con la pestaña visible; si no, queda la paleta estática.
    const elementFlow = Theme.createElementFlow({
        onPalette: palette => scene.refreshTheme(palette)
    });
    function syncElementFlow() {
        const shouldFlow = state.theme === 'elementos' && !prefersReducedMotion.matches && !document.hidden;
        const wasRunning = elementFlow.isRunning();
        if (shouldFlow) elementFlow.start();
        else if (wasRunning) elementFlow.stop();
        if (!shouldFlow && wasRunning) scene.refreshTheme(Theme.readThemePalette());
    }

    function applyTheme(nextTheme) {
        state.theme = Core.normalizeTheme(nextTheme);
        Theme.applyThemeAttributes(state.theme);
        syncElementFlow();
        if (!elementFlow.isRunning()) scene.refreshTheme(Theme.readThemePalette());
        if (state.etherActive) restartClockUpdates();
        syncControls();
    }

    function setDateFormat(nextFormat) {
        const format = Core.normalizeDateFormat(nextFormat);
        if (state.dateFormat === format) return;
        state.dateFormat = format;
        lastDigitalDate = '';
        renderDigitalClock(new Date());
        syncControls();
        savePreferences();
    }

    // Aplica un conjunto de preferencias ya normalizado sin escribir en localStorage
    // (se usa al restablecer y al sincronizar cambios hechos en otra pestaña).
    function applyPreferences(preferences) {
        const reduced = prefersReducedMotion.matches;
        const toggles = Preferences.resolveToggles(preferences, reduced);
        state.is3DActive = toggles.is3DActive;
        state.etherActive = toggles.etherActive;
        state.sweepMode = toggles.sweepMode;
        state.lumeActive = toggles.lumeActive;
        state.autoAsteroids = toggles.autoAsteroids;
        for (const { key } of energyControls) state[key] = toggles[key];

        if (state.hourFormat !== preferences.hourFormat) {
            state.hourFormat = preferences.hourFormat;
            lastDigitalText = '';
            lastDigitalDateTime = '';
            renderDigitalClock(new Date());
        }
        if (state.dateFormat !== preferences.dateFormat) {
            state.dateFormat = preferences.dateFormat;
            lastDigitalDate = '';
            renderDigitalClock(new Date());
        }
        if (state.theme !== preferences.theme) applyTheme(preferences.theme);

        if (!state.is3DActive) tilt.reset(true);
        if (reduced) scene.stopShower();
        scene.ensureEther();
        syncControls();
        restartClockUpdates();
    }

    // Restablecer exige confirmar con un segundo clic; se cancela al perder el foco,
    // cerrar el panel o pasados unos segundos.
    const RESET_CONFIRM_TIMEOUT_MS = 6000;
    const RESET_LABEL = 'Restablecer preferencias';
    const RESET_CONFIRM_LABEL = 'Confirmar restablecimiento';
    const resetLabelEl = btnResetPreferences.querySelector('span');
    let resetPending = false;
    let resetPendingTimer = null;

    function setResetPending(pending, message = '') {
        resetPending = pending;
        if (resetPendingTimer !== null) {
            clearTimeout(resetPendingTimer);
            resetPendingTimer = null;
        }
        resetLabelEl.textContent = pending ? RESET_CONFIRM_LABEL : RESET_LABEL;
        btnResetPreferences.classList.toggle('active-violet', pending);
        preferencesStatus.textContent = pending
            ? 'Pulsa de nuevo para confirmar. Se restaurarán tema, formato horario, fecha y efectos.'
            : message;
        if (pending) {
            resetPendingTimer = setTimeout(() => setResetPending(false), RESET_CONFIRM_TIMEOUT_MS);
        }
    }

    function resetPreferences() {
        const defaults = Preferences.parsePreferences(null);
        Preferences.clearPreferences();
        applyPreferences(defaults);
        setResetPending(false, 'Preferencias restablecidas.');
    }

    btnResetPreferences.addEventListener('click', () => {
        if (!resetPending) {
            setResetPending(true);
            return;
        }
        resetPreferences();
    });
    btnResetPreferences.addEventListener('blur', () => {
        if (resetPending) setResetPending(false);
    });
    settingsPanel.addEventListener('close', () => setResetPending(false));

    // Sincroniza cambios hechos en otras pestañas sin recargar. key === null indica
    // que se vació todo el almacenamiento.
    window.addEventListener('storage', event => {
        if (event.key !== null && event.key !== Preferences.STORAGE_KEY) return;
        applyPreferences(Preferences.readPreferences());
    });

    const fullscreenSupported = Boolean(document.fullscreenEnabled && document.documentElement.requestFullscreen);
    if (!fullscreenSupported) {
        btnFullscreen.disabled = true;
        btnFullscreen.title = 'Pantalla completa no disponible en este navegador';
    }

    function toggleFullscreen() {
        // En modo standalone (PWA instalada) la ventana ya es independiente: no hay pantalla completa que alternar.
        if (!fullscreenSupported || document.documentElement.dataset.displayMode === 'standalone') return;
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
        } else {
            document.exitFullscreen().catch(() => {});
        }
    }

    btnToggle3D.addEventListener('click', toggle3D);

    btnToggleEther.addEventListener('click', () => {
        state.etherActive = !state.etherActive;
        scene.ensureEther();
        syncControls();
        savePreferences();
        restartClockUpdates();
    });

    btnAsteroids.addEventListener('click', () => scene.triggerShower(true));

    btnLume.addEventListener('click', toggleLume);

    btnSweep.addEventListener('click', () => {
        state.sweepMode = !state.sweepMode;
        syncControls();
        savePreferences();
        restartClockUpdates();
    });

    btnAutoAsteroids.addEventListener('click', () => {
        if (prefersReducedMotion.matches) return;
        state.autoAsteroids = !state.autoAsteroids;
        syncControls();
        savePreferences();
    });

    for (const { button, key } of energyControls) {
        button.addEventListener('click', () => {
            if (prefersReducedMotion.matches) return;
            state[key] = !state[key];
            syncControls();
            savePreferences();
        });
    }

    btnHourFormat.addEventListener('click', toggleHourFormat);
    themeSelect.addEventListener('change', () => {
        applyTheme(themeSelect.value);
        savePreferences();
    });
    dateFormatSelect.addEventListener('change', () => setDateFormat(dateFormatSelect.value));
    btnFullscreen.addEventListener('click', toggleFullscreen);

    document.addEventListener('fullscreenchange', () => {
        const isFullscreen = Boolean(document.fullscreenElement);
        fsLabel.textContent = isFullscreen ? 'Salir pantalla' : 'Pantalla completa';
        btnFullscreen.setAttribute('aria-pressed', String(isFullscreen));
    });

    prefersReducedMotion.addEventListener('change', () => {
        const reduced = prefersReducedMotion.matches;
        document.documentElement.classList.toggle('reduced-motion', reduced);
        syncElementFlow();

        // Se respetan las preferencias guardadas; si no existen, los toggles
        // parten desactivados en movimiento reducido y activados en modo normal.
        const toggles = Preferences.resolveToggles(Preferences.readPreferences(), reduced);
        state.is3DActive = toggles.is3DActive;
        state.etherActive = toggles.etherActive;
        state.sweepMode = toggles.sweepMode;
        state.autoAsteroids = toggles.autoAsteroids;
        for (const { key } of energyControls) state[key] = toggles[key];

        if (reduced) {
            scene.stopShower();
            tilt.reset(true);
        } else {
            scene.ensureEther();
        }
        syncControls();
        assembly.run();
        restartClockUpdates();
    });

    syncControls();

    let resizeRafId = null;
    function handleResize() {
        if (resizeRafId !== null) return;
        resizeRafId = requestAnimationFrame(() => {
            resizeRafId = null;
            scene.resize();
        });
    }
    window.addEventListener('resize', handleResize);

    function suspendForHiddenPage() {
        document.body.classList.add('page-hidden');

        if (animationFrameId !== null) {
            cancelAnimationFrame(animationFrameId);
            animationFrameId = null;
        }
        if (reducedMotionTimer !== null) {
            clearTimeout(reducedMotionTimer);
            reducedMotionTimer = null;
        }
        lastTime = null;

        // Dejar el reloj montado y sin efectos a medias para reanudar limpio.
        assembly.settle();
        scene.stopShower();
        tilt.cancelPending();
    }

    document.addEventListener('visibilitychange', () => {
        syncElementFlow();
        if (document.hidden) {
            suspendForHiddenPage();
            return;
        }

        document.body.classList.remove('page-hidden');
        lastTime = null;
        energy.reset();
        scheduleClockUpdate();
    });

    // Arranque
    if (document.hidden) {
        document.body.classList.add('page-hidden');
    }
    syncElementFlow();
    scene.resize();
    scene.ensureEther();
    dial = window.ClockDial.build();
    scheduleClockUpdate();
    assembly.run();
})();
