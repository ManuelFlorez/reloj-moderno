// Núcleo puro del reloj: datos y funciones sin dependencias del DOM.
// Se expone como script clásico en window.ClockCore para conservar file://
// y poder probarse en Node con node:vm sin proceso de compilación.
(function (root) {
    'use strict';

    const VIEWBOX_SIZE = 800;
    const SVG_CENTER = VIEWBOX_SIZE / 2;
    const DIAL_RADIUS = 242;
    const DEGREES_PER_SECOND = 6;
    const DEGREES_PER_MINUTE = 6;
    const DEGREES_PER_HOUR = 30;
    const TOOTH_BASE_END = 0.22;
    const TOOTH_OUTER_START = 0.42;
    const TOOTH_OUTER_END = 0.64;
    const TOOTH_BASE_RETURN = 0.84;

    const DEFAULT_HOUR_FORMAT = '24';
    const HOUR_FORMATS = Object.freeze(['24', '12']);
    // Registro único de temas: identidad, etiqueta y color de interfaz. Los
    // tokens visuales concretos viven en styles.css bajo [data-theme="<id>"].
    const DEFAULT_THEME = 'cian';
    const THEMES = Object.freeze({
        cian: Object.freeze({ id: 'cian', label: 'Cian', themeColor: '#030408' }),
        oro: Object.freeze({ id: 'oro', label: 'Oro', themeColor: '#060403' }),
        esmeralda: Object.freeze({ id: 'esmeralda', label: 'Esmeralda', themeColor: '#030806' }),
        elementos: Object.freeze({ id: 'elementos', label: 'Cinco elementos', themeColor: '#04050a' })
    });
    const THEME_IDS = Object.freeze(Object.keys(THEMES));
    // Tema «Cinco elementos» (Wu Xing). Colores en el orden del ciclo generativo:
    // la madera alimenta al fuego, el fuego crea tierra (ceniza), la tierra contiene
    // al metal, el metal condensa el agua y el agua nutre a la madera.
    const ELEMENT_FLOW = Object.freeze([
        Object.freeze({ id: 'madera', label: 'Madera', rgb: Object.freeze([74, 222, 128]) }),
        Object.freeze({ id: 'fuego', label: 'Fuego', rgb: Object.freeze([251, 85, 60]) }),
        Object.freeze({ id: 'tierra', label: 'Tierra', rgb: Object.freeze([226, 164, 52]) }),
        Object.freeze({ id: 'metal', label: 'Metal', rgb: Object.freeze([226, 232, 240]) }),
        Object.freeze({ id: 'agua', label: 'Agua', rgb: Object.freeze([56, 160, 248]) })
    ]);
    // Secuencia del tema (debe coincidir con los keyframes elementsColor/Combined/
    // SoloFade de styles.css): cada elemento solo durante 4 s (3 s fijo + 1 s de
    // transición al siguiente, salvo el agua, que se mantiene) y después 10 s con
    // los cinco combinados.
    const ELEMENT_SOLO_MS = 4000;
    const ELEMENT_SOLO_BLEND_MS = 1000;
    const ELEMENT_COMBINED_MS = 10000;
    const ELEMENT_FLOW_PERIOD_MS = ELEMENT_SOLO_MS * 5 + ELEMENT_COMBINED_MS;
    const DEFAULT_DATE_FORMAT = 'dmy';
    const DATE_FORMATS = Object.freeze({
        dmy: Object.freeze({ id: 'dmy', label: 'DD/MM/AAAA' }),
        iso: Object.freeze({ id: 'iso', label: 'AAAA-MM-DD' }),
        'dmy-dash': Object.freeze({ id: 'dmy-dash', label: 'DD-MM-AAAA' })
    });
    const DATE_FORMAT_IDS = Object.freeze(Object.keys(DATE_FORMATS));

    // Especificaciones de los engranajes del tren mecánico.
    const GEAR_SPECS = Object.freeze([
        Object.freeze({ x: 400, y: 400, outerR: 138, innerR: 16, teeth: 34, toothDepth: 8, spokes: 6, fill: 'url(#graphiteBridge)', speed: 6 }),
        Object.freeze({ x: 320, y: 454, outerR: 54, innerR: 9, teeth: 16, toothDepth: 6, spokes: 5, fill: 'url(#gearTitanium)', speed: -15 }),
        Object.freeze({ x: 484, y: 446, outerR: 48, innerR: 8, teeth: 15, toothDepth: 6, spokes: 5, fill: 'url(#gearGoldPale)', speed: 18 }),
        Object.freeze({ x: 400, y: 400, outerR: 78, innerR: 12, teeth: 22, toothDepth: 7, spokes: 6, fill: 'url(#gearTitanium)', speed: -11 }),
        Object.freeze({ x: 400, y: 400, outerR: 40, innerR: 10, teeth: 14, toothDepth: 5, spokes: 5, fill: 'url(#gearGoldPale)', speed: 24 })
    ]);

    // Constelaciones zodiacales: coordenadas normalizadas dentro del overlay.
    const ZODIAC_CONSTELLATIONS = Object.freeze([
        Object.freeze({ name: 'ARIES', stars: Object.freeze([[0.2, 0.45], [0.48, 0.42], [0.68, 0.50], [0.78, 0.62]]), lines: Object.freeze([[0, 1], [1, 2], [2, 3]]) }),
        Object.freeze({ name: 'TAURO', stars: Object.freeze([[0.18, 0.30], [0.42, 0.46], [0.54, 0.48], [0.62, 0.54], [0.48, 0.58], [0.78, 0.32], [0.78, 0.68]]), lines: Object.freeze([[0, 1], [1, 2], [2, 3], [3, 4], [4, 1], [2, 5], [3, 6]]) }),
        Object.freeze({ name: 'GÉMINIS', stars: Object.freeze([[0.30, 0.22], [0.34, 0.44], [0.30, 0.66], [0.24, 0.80], [0.62, 0.24], [0.60, 0.48], [0.66, 0.72], [0.74, 0.82]]), lines: Object.freeze([[0, 1], [1, 2], [2, 3], [4, 5], [5, 6], [6, 7], [0, 4], [1, 5]]) }),
        Object.freeze({ name: 'CÁNCER', stars: Object.freeze([[0.50, 0.24], [0.48, 0.48], [0.46, 0.62], [0.28, 0.78], [0.70, 0.74]]), lines: Object.freeze([[0, 1], [1, 2], [2, 3], [2, 4]]) }),
        Object.freeze({ name: 'LEO', stars: Object.freeze([[0.26, 0.46], [0.30, 0.30], [0.44, 0.24], [0.52, 0.36], [0.42, 0.48], [0.64, 0.56], [0.80, 0.50], [0.70, 0.68]]), lines: Object.freeze([[0, 1], [1, 2], [2, 3], [3, 4], [4, 0], [4, 5], [5, 6], [6, 7], [7, 5]]) }),
        Object.freeze({ name: 'VIRGO', stars: Object.freeze([[0.22, 0.36], [0.38, 0.46], [0.50, 0.34], [0.62, 0.48], [0.78, 0.42], [0.48, 0.68], [0.34, 0.76]]), lines: Object.freeze([[0, 1], [1, 2], [2, 3], [3, 4], [1, 5], [5, 6], [3, 5]]) }),
        Object.freeze({ name: 'LIBRA', stars: Object.freeze([[0.50, 0.26], [0.28, 0.48], [0.72, 0.48], [0.34, 0.76], [0.66, 0.76]]), lines: Object.freeze([[0, 1], [0, 2], [1, 2], [1, 3], [2, 4]]) }),
        Object.freeze({ name: 'ESCORPIO', stars: Object.freeze([[0.24, 0.30], [0.28, 0.44], [0.26, 0.58], [0.38, 0.46], [0.50, 0.54], [0.58, 0.68], [0.68, 0.76], [0.78, 0.72], [0.80, 0.62]]), lines: Object.freeze([[0, 3], [1, 3], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7], [7, 8]]) }),
        Object.freeze({ name: 'SAGITARIO', stars: Object.freeze([[0.26, 0.58], [0.42, 0.46], [0.54, 0.44], [0.68, 0.52], [0.64, 0.70], [0.38, 0.70], [0.52, 0.28]]), lines: Object.freeze([[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0], [1, 6], [2, 6]]) }),
        Object.freeze({ name: 'CAPRICORNIO', stars: Object.freeze([[0.20, 0.38], [0.42, 0.44], [0.66, 0.34], [0.80, 0.46], [0.64, 0.68], [0.40, 0.68]]), lines: Object.freeze([[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 0]]) }),
        Object.freeze({ name: 'ACUARIO', stars: Object.freeze([[0.18, 0.38], [0.34, 0.32], [0.48, 0.42], [0.62, 0.36], [0.78, 0.48], [0.56, 0.62], [0.72, 0.74]]), lines: Object.freeze([[0, 1], [1, 2], [2, 3], [3, 4], [2, 5], [5, 6]]) }),
        Object.freeze({ name: 'PISCIS', stars: Object.freeze([[0.22, 0.32], [0.30, 0.48], [0.38, 0.64], [0.50, 0.74], [0.64, 0.60], [0.76, 0.46], [0.72, 0.32]]), lines: Object.freeze([[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6]]) })
    ]);

    const pad = (value) => String(value).padStart(2, '0');

    // Trazado SVG de un engranaje recto centrado en (0, 0).
    function createGearPath(outerR, teeth, toothDepth) {
        let d = '';
        const step = (Math.PI * 2) / teeth;
        const rBase = outerR - toothDepth;
        const point = (r, a) => `${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`;
        for (let i = 0; i < teeth; i++) {
            const a0 = i * step;
            const a1 = a0 + step * TOOTH_BASE_END;
            const a2 = a0 + step * TOOTH_OUTER_START;
            const a3 = a0 + step * TOOTH_OUTER_END;
            const a4 = a0 + step * TOOTH_BASE_RETURN;
            d += (i === 0 ? `M ${point(rBase, a0)} ` : `L ${point(rBase, a0)} `);
            d += `L ${point(rBase, a1)} L ${point(outerR, a2)} L ${point(outerR, a3)} L ${point(rBase, a4)} `;
        }
        return d + 'Z';
    }

    // Ángulos de las agujas analógicas en grados.
    function computeHandAngles({
        hours = 0,
        minutes = 0,
        seconds = 0,
        milliseconds = 0,
        sweepMode = false,
        reducedMotion = false
    } = {}) {
        const second = sweepMode
            ? (seconds + milliseconds / 1000) * DEGREES_PER_SECOND
            : seconds * DEGREES_PER_SECOND;
        const minute = (minutes + (reducedMotion ? 0 : seconds / 60)) * DEGREES_PER_MINUTE;
        const hour = ((hours % 12) + (reducedMotion ? 0 : minutes / 60 + seconds / 3600)) * DEGREES_PER_HOUR;
        return { hour, minute, second };
    }

    function formatSvgRotation(degrees, cx = SVG_CENTER, cy = SVG_CENTER) {
        return `rotate(${degrees.toFixed(2)} ${cx} ${cy})`;
    }

    function formatIsoTime(date) {
        return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
    }

    // Hora visible según la preferencia: HH:MM:SS en 24 h o hh:MM:SS a. m./p. m. en 12 h.
    function formatClockTime(date, hourFormat = DEFAULT_HOUR_FORMAT) {
        if (hourFormat === '12') {
            const hours = date.getHours();
            const period = hours < 12 ? 'a. m.' : 'p. m.';
            const hour12 = hours % 12 || 12;
            return `${pad(hour12)}:${pad(date.getMinutes())}:${pad(date.getSeconds())} ${period}`;
        }
        return formatIsoTime(date);
    }

    function formatIsoDate(date) {
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
    }

    function formatIsoDateTime(date) {
        return `${formatIsoDate(date)}T${formatIsoTime(date)}`;
    }

    function formatLocalDate(date) {
        return formatDate(date, DEFAULT_DATE_FORMAT);
    }

    // Fecha visible según la preferencia; el atributo datetime siempre usa ISO.
    function formatDate(date, dateFormat = DEFAULT_DATE_FORMAT) {
        const format = normalizeDateFormat(dateFormat);
        const year = date.getFullYear();
        const month = pad(date.getMonth() + 1);
        const day = pad(date.getDate());
        if (format === 'iso') return `${year}-${month}-${day}`;
        const separator = format === 'dmy-dash' ? '-' : '/';
        return `${day}${separator}${month}${separator}${year}`;
    }

    function normalizeDateFormat(value) {
        return Object.prototype.hasOwnProperty.call(DATE_FORMATS, value) ? value : DEFAULT_DATE_FORMAT;
    }

    function normalizeHourFormat(value) {
        return value === '12' ? '12' : DEFAULT_HOUR_FORMAT;
    }

    function nextHourFormat(value) {
        return normalizeHourFormat(value) === '12' ? '24' : '12';
    }

    function normalizeTheme(value) {
        return Object.prototype.hasOwnProperty.call(THEMES, value) ? value : DEFAULT_THEME;
    }

    // Color a lo largo del ciclo de elementos: `position` se mide en elementos
    // (0 = madera pura, 0.5 = mitad madera / mitad fuego, 5 = vuelve a madera).
    function mixElementColor(position) {
        const count = ELEMENT_FLOW.length;
        const wrapped = ((position % count) + count) % count;
        const index = Math.floor(wrapped);
        const t = wrapped - index;
        const from = ELEMENT_FLOW[index].rgb;
        const to = ELEMENT_FLOW[(index + 1) % count].rgb;
        return from.map((channel, i) => Math.round(channel + (to[i] - channel) * t));
    }

    // Tres colores del tema en un instante de la secuencia. Durante los 20 s de
    // «un elemento a la vez» los tres colores son el del elemento en curso (con una
    // transición de 1 s hacia el siguiente); en los 10 s finales son tres tonos
    // repartidos por todo el ciclo que giran juntos, la combinación de los cinco.
    function getElementFlowColors(elapsedMs, periodMs = ELEMENT_FLOW_PERIOD_MS) {
        const count = ELEMENT_FLOW.length;
        const t = ((elapsedMs % periodMs) + periodMs) % periodMs;
        const soloTotal = ELEMENT_SOLO_MS * count;
        if (t < soloTotal) {
            const index = Math.floor(t / ELEMENT_SOLO_MS);
            const rest = t - index * ELEMENT_SOLO_MS;
            const blendStart = ELEMENT_SOLO_MS - ELEMENT_SOLO_BLEND_MS;
            // El último elemento (agua) se mantiene hasta que empieza la combinación.
            const blend = index < count - 1 && rest > blendStart ? (rest - blendStart) / ELEMENT_SOLO_BLEND_MS : 0;
            const color = mixElementColor(index + blend);
            return { primary: color, secondary: color, tertiary: color };
        }
        const progress = (t - soloTotal) / (periodMs - soloTotal);
        const position = (count - 1) + progress * count;
        return {
            primary: mixElementColor(position),
            secondary: mixElementColor(position + count / 3),
            tertiary: mixElementColor(position + (2 * count) / 3)
        };
    }

    // Qué «marcas» del reloj han ocurrido entre dos lecturas: cambio de segundo, de
    // minuto y de hora (la hora implica minuto). Sin lectura previa no hay eventos,
    // para no disparar efectos al arrancar o al volver a una pestaña oculta.
    function getClockTickEvents(previous, current) {
        if (!previous) return { second: false, minute: false, hour: false };
        const day = date => `${date.getFullYear()}-${date.getMonth()}-${date.getDate()}`;
        const hourKey = date => `${day(date)} ${date.getHours()}`;
        const minuteKey = date => `${hourKey(date)}:${date.getMinutes()}`;
        const secondKey = date => `${minuteKey(date)}:${date.getSeconds()}`;
        const second = secondKey(previous) !== secondKey(current);
        const minute = minuteKey(previous) !== minuteKey(current);
        const hour = hourKey(previous) !== hourKey(current);
        return { second, minute, hour };
    }

    // Aparición progresiva de una constelación: `progress` va de 0 a 1. Las líneas se
    // dibujan una tras otra (fracción 0..1 de cada segmento) y cada estrella se
    // enciende cuando llega la primera línea que toca; las estrellas sueltas lo hacen
    // al final. Es una función pura para poder probarla.
    function getConstellationReveal(sign, progress) {
        const p = Math.max(0, Math.min(1, progress));
        const count = sign.lines.length;
        const position = p * count;
        const segments = sign.lines.map((_, index) => Math.max(0, Math.min(1, position - index)));
        const starCount = sign.stars ? sign.stars.length : Math.max(0, ...sign.lines.flat()) + 1;
        const stars = Array.from({ length: starCount }, (_, star) => {
            const touching = sign.lines
                .map((line, index) => (line.includes(star) ? segments[index] : null))
                .filter(value => value !== null);
            return touching.length > 0 ? Math.max(...touching) : p;
        });
        return { segments, stars };
    }

    // Intensidad (0..1) de la marea de partículas: sube y baja suavemente en `durationMs`.
    function getTideStrength(elapsedMs, durationMs) {
        if (elapsedMs <= 0 || elapsedMs >= durationMs) return 0;
        return Math.sin((elapsedMs / durationMs) * Math.PI);
    }

    // --- Animaciones de alto costo (#64, #65, #66): lógica pura y constantes ---

    const clamp01 = value => Math.max(0, Math.min(1, value));

    // Toque sobre el reloj (#64): un gesto corto y casi sin desplazamiento.
    const TAP_MAX_MOVE_PX = 10;
    const TAP_MAX_MS = 450;

    function isTapGesture(dx, dy, elapsedMs) {
        return Math.hypot(dx, dy) <= TAP_MAX_MOVE_PX && elapsedMs >= 0 && elapsedMs <= TAP_MAX_MS;
    }

    // Tormenta de asteroides (#65): el número de asteroides crece con el área de la
    // ventana (más píxeles, más margen) pero nunca baja de un mínimo ni pasa de un
    // máximo, y hay un tope de asteroides y de restos simultáneos.
    const STORM_WINDOW_MS = 4000;
    const STORM_MIN_COUNT = 18;
    const STORM_MAX_COUNT = 44;
    const STORM_AREA_PER_ASTEROID = 36000;
    const MAX_ACTIVE_ASTEROIDS = 24;
    const MAX_DEBRIS = 260;
    const DEBRIS_BASE_CHANCE = 0.45;
    const DEBRIS_FULL_QUALITY_ASTEROIDS = 14;
    const SLOW_FRAME_SECONDS = 0.034;

    function getStormPlan(viewportArea) {
        const area = Number.isFinite(viewportArea) && viewportArea > 0 ? viewportArea : 0;
        const count = Math.max(
            STORM_MIN_COUNT,
            Math.min(STORM_MAX_COUNT, Math.round(area / STORM_AREA_PER_ASTEROID))
        );
        return { count, windowMs: STORM_WINDOW_MS };
    }

    // Retardos crecientes con un poco de azar: cada asteroide nace en su tramo de la ventana.
    function getStormSpawnDelays(count, windowMs, random = Math.random) {
        const total = Math.max(0, Math.floor(count));
        const slot = windowMs / Math.max(1, total);
        return Array.from({ length: total }, (_, index) => Math.round((index + random() * 0.8) * slot));
    }

    // Probabilidad por frame y por asteroide de soltar un resto. Con pocos asteroides
    // es la de siempre; con muchos baja para que el total de restos por frame se
    // mantenga, se acerca a cero al llegar al tope y se reduce a la mitad en frames lentos.
    function getDebrisSpawnChance({ asteroids, debris, frameSeconds }) {
        const crowd = asteroids > DEBRIS_FULL_QUALITY_ASTEROIDS ? DEBRIS_FULL_QUALITY_ASTEROIDS / asteroids : 1;
        const room = clamp01(1 - debris / MAX_DEBRIS);
        const slow = frameSeconds > SLOW_FRAME_SECONDS ? 0.5 : 1;
        return DEBRIS_BASE_CHANCE * crowd * room * slow;
    }

    // Onda expansiva (#66): anillo de CSS (`.shockwave`, 64vmax de diámetro, pico a
    // 96 % del radio) que escala de SHOCKWAVE_SCALE_FROM a SHOCKWAVE_SCALE_TO. Estas
    // constantes y las de styles.css deben coincidir.
    const SHOCKWAVE_DURATION_MS = 2600;
    const SHOCKWAVE_SIZE_RATIO = 0.64;
    const SHOCKWAVE_RING_RATIO = 0.96;
    const SHOCKWAVE_SCALE_FROM = 0.03;
    const SHOCKWAVE_SCALE_TO = 2.6;
    const SHOCKWAVE_BAND_PX = 120;

    // Radio en píxeles del pico del anillo; `progress` es el progreso ya suavizado de la animación.
    function getShockwaveRadius(progress, viewportWidth, viewportHeight) {
        const scale = SHOCKWAVE_SCALE_FROM + (SHOCKWAVE_SCALE_TO - SHOCKWAVE_SCALE_FROM) * clamp01(progress);
        const diameter = SHOCKWAVE_SIZE_RATIO * Math.max(viewportWidth, viewportHeight);
        return 0.5 * diameter * SHOCKWAVE_RING_RATIO * scale;
    }

    // Peso (0..1) del empujón sobre una partícula a `distance` del centro cuando el
    // frente está en `radius`: sube un poco antes de que llegue, es máximo en el frente,
    // baja detrás (dentro de `band`) y se apaga con el progreso de la onda.
    function getShockwaveImpulse(distance, radius, band, progress) {
        const lead = band * 0.25;
        const behind = radius - distance;
        let weight = 0;
        if (behind >= -lead && behind < 0) weight = 1 + behind / lead;
        else if (behind >= 0 && behind <= band) weight = 1 - behind / band;
        const fade = 1 - clamp01(progress) ** 2;
        return weight * fade;
    }

    function getConstellationPoints(sign, width, height, padX = 16, padY = 10) {
        return sign.stars.map(([nx, ny]) => ({
            x: padX + nx * (width - padX * 2),
            y: padY + ny * (height - padY * 2)
        }));
    }

    function nextConstellationIndex(currentIndex, length = ZODIAC_CONSTELLATIONS.length) {
        if (!Number.isFinite(length) || length <= 0) return 0;
        return (currentIndex + 1) % length;
    }

    root.ClockCore = Object.freeze({
        VIEWBOX_SIZE,
        SVG_CENTER,
        DIAL_RADIUS,
        DEFAULT_HOUR_FORMAT,
        HOUR_FORMATS,
        DEFAULT_THEME,
        THEMES,
        THEME_IDS,
        ELEMENT_FLOW,
        ELEMENT_SOLO_MS,
        ELEMENT_COMBINED_MS,
        ELEMENT_FLOW_PERIOD_MS,
        DEFAULT_DATE_FORMAT,
        DATE_FORMATS,
        DATE_FORMAT_IDS,
        GEAR_SPECS,
        ZODIAC_CONSTELLATIONS,
        createGearPath,
        computeHandAngles,
        formatSvgRotation,
        formatIsoTime,
        formatClockTime,
        formatIsoDate,
        formatIsoDateTime,
        formatLocalDate,
        formatDate,
        normalizeHourFormat,
        nextHourFormat,
        normalizeDateFormat,
        normalizeTheme,
        mixElementColor,
        getClockTickEvents,
        getConstellationReveal,
        getTideStrength,
        TAP_MAX_MOVE_PX,
        TAP_MAX_MS,
        STORM_WINDOW_MS,
        MAX_ACTIVE_ASTEROIDS,
        MAX_DEBRIS,
        SHOCKWAVE_DURATION_MS,
        SHOCKWAVE_SCALE_FROM,
        SHOCKWAVE_SCALE_TO,
        SHOCKWAVE_BAND_PX,
        isTapGesture,
        getStormPlan,
        getStormSpawnDelays,
        getDebrisSpawnChance,
        getShockwaveRadius,
        getShockwaveImpulse,
        getElementFlowColors,
        getConstellationPoints,
        nextConstellationIndex
    });
})(typeof globalThis !== 'undefined' ? globalThis : this);
