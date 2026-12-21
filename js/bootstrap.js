// Aplicar la clase antes del primer pintado para evitar parpadeos de animación.
(function () {
    try {
        if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
            document.documentElement.classList.add('reduced-motion');
        }
    } catch {
        // Sin matchMedia se mantiene el comportamiento normal.
    }
})();
