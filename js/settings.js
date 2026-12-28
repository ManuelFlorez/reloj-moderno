// Panel de ajustes accesible (diálogo modal con foco atrapado y cierre con Escape o clic fuera)
// y atajos globales de teclado. Script clásico (window.ClockSettings).
(function (root) {
    'use strict';

    const INTERACTIVE_SELECTOR = [
        'button',
        'a[href]',
        'input',
        'select',
        'textarea',
        'summary',
        '[contenteditable=""]',
        '[contenteditable="true"]',
        '[role="button"]',
        '[role="link"]',
        '[role="checkbox"]',
        '[role="switch"]',
        '[role="textbox"]',
        '[role="slider"]'
    ].join(', ');

    function isInteractiveElement(element) {
        return element instanceof Element && Boolean(element.closest(INTERACTIVE_SELECTOR));
    }

    // Letras de vista previa de las animaciones de alto costo (las ranuras 10–12).
    const PREVIEW_LETTER_SLOTS = Object.freeze({ d: 10, t: 11, o: 12 });

    // actions: { toggle3D, rebuild, toggleLume, toggleFullscreen, previewAnimation }
    // (acciones de los atajos).
    function create({ actions }) {
        const doc = root.document;
        const btnSettings = doc.getElementById('btnSettings');
        const btnCloseSettings = doc.getElementById('btnCloseSettings');
        const settingsPanel = doc.getElementById('settingsPanel');
        let settingsOpen = false;

        function getSettingsFocusables() {
            return Array.from(settingsPanel.querySelectorAll(
                'button:not([disabled]):not([hidden]), select:not([disabled]):not([hidden])'
            ));
        }

        function openSettings() {
            if (settingsOpen) return;
            settingsOpen = true;
            settingsPanel.showModal();
            btnSettings.setAttribute('aria-expanded', 'true');
            btnSettings.title = 'Cerrar ajustes';
            const firstControl = getSettingsFocusables()[0];
            if (firstControl) firstControl.focus();
        }

        function closeSettings({ restoreFocus = true } = {}) {
            if (!settingsOpen) return;
            settingsOpen = false;
            if (settingsPanel.open) settingsPanel.close();
            btnSettings.setAttribute('aria-expanded', 'false');
            btnSettings.title = 'Abrir ajustes';
            if (restoreFocus) btnSettings.focus();
        }

        btnSettings.addEventListener('click', () => {
            if (settingsOpen) closeSettings({ restoreFocus: true });
            else openSettings();
        });

        btnCloseSettings.addEventListener('click', () => closeSettings({ restoreFocus: true }));

        // Escape se gestiona con el evento cancel nativo del diálogo.
        settingsPanel.addEventListener('cancel', event => {
            event.preventDefault();
            closeSettings({ restoreFocus: true });
        });

        // Sincroniza el estado si el diálogo se cierra por otra vía.
        settingsPanel.addEventListener('close', () => {
            if (!settingsOpen) return;
            settingsOpen = false;
            btnSettings.setAttribute('aria-expanded', 'false');
            btnSettings.title = 'Abrir ajustes';
            btnSettings.focus();
        });

        // Un clic en el backdrop cierra el diálogo sin activar controles del fondo.
        settingsPanel.addEventListener('click', event => {
            if (event.target !== settingsPanel || event.detail === 0) return;
            const rect = settingsPanel.getBoundingClientRect();
            const inside = event.clientX >= rect.left && event.clientX <= rect.right
                && event.clientY >= rect.top && event.clientY <= rect.bottom;
            if (!inside) closeSettings({ restoreFocus: true });
        });

        function handleGlobalShortcuts(event) {
            if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) {
                return;
            }
            if (settingsOpen) return;
            if (isInteractiveElement(event.target) || isInteractiveElement(doc.activeElement)) return;

            if (event.code === 'Space' || event.key === ' ') {
                event.preventDefault();
                actions.toggle3D();
                return;
            }
            // Teclas 1–9: vista previa de cada animación (js/energy.js).
            if (/^[1-9]$/.test(event.key) && !event.shiftKey && actions.previewAnimation) {
                event.preventDefault();
                actions.previewAnimation(Number(event.key));
                return;
            }
            const key = event.key.toLowerCase();
            if (key === 'r') {
                event.preventDefault();
                actions.rebuild();
            } else if (key === 'l') {
                event.preventDefault();
                actions.toggleLume();
            } else if (key === 'f') {
                event.preventDefault();
                actions.toggleFullscreen();
            } else if (PREVIEW_LETTER_SLOTS[key] && actions.previewAnimation) {
                event.preventDefault();
                actions.previewAnimation(PREVIEW_LETTER_SLOTS[key]);
            }
        }

        doc.addEventListener('keydown', event => {
            if (!settingsOpen) {
                handleGlobalShortcuts(event);
                return;
            }
            // El diálogo nativo bloquea el fondo, pero el foco se cicla explícitamente
            // para que Tab no salga del panel en navegadores que no lo envuelven.
            if (event.key !== 'Tab') return;
            const focusables = getSettingsFocusables();
            if (focusables.length === 0) return;
            const first = focusables[0];
            const last = focusables[focusables.length - 1];
            if (event.shiftKey && doc.activeElement === first) {
                event.preventDefault();
                last.focus();
            } else if (!event.shiftKey && doc.activeElement === last) {
                event.preventDefault();
                first.focus();
            } else if (!settingsPanel.contains(doc.activeElement)) {
                event.preventDefault();
                first.focus();
            }
        });

        return Object.freeze({
            open: openSettings,
            close: closeSettings,
            isOpen: () => settingsOpen
        });
    }

    root.ClockSettings = Object.freeze({ isInteractiveElement, create });
})(globalThis);
