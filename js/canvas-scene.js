// Escena de canvas: partículas de éter, lluvia de asteroides y constelaciones zodiacales.
// Script clásico (window.ClockScene). Recibe el estado compartido y la paleta del tema.
(function (root) {
    'use strict';

    const Core = root.ClockCore;
    const MAX_CANVAS_DPR = 2;
    const ETHER_MOTE_DIVISOR = 40000;
    const ETHER_MOTE_MIN = 12;
    const ETHER_MOTE_MAX = 42;
    const SHOWER_DURATION_MS = 7000;

    // state: toggles compartidos (usa state.etherActive); palette: tokens del tema activo;
    // requestUpdate: reprograma el bucle del reloj cuando hay partículas nuevas.
    function create({ state, palette, prefersReducedMotion, requestUpdate }) {
        let themePalette = palette;

        // Constelaciones Zodiacales (Esquina superior derecha, rotan 1 por cada lluvia de asteroides)
        let zodiacIdx = -1;
        const zodiacOverlay = document.getElementById('zodiacOverlay');
        const zodiacNameEl = document.getElementById('zodiacName');
        const constellationStatus = document.getElementById('constellationStatus');
        const cCanvas = document.getElementById('constellationCanvas');
        const cCtx = cCanvas.getContext('2d');
        const CONSTELLATION_W = 190;
        const CONSTELLATION_H = 150;
        let constellationAnnounceTimer = null;

        // Región role="status" persistente: se limpia y se rellena en un tick
        // posterior para que el lector de pantalla detecte el cambio.
        function announceConstellation(name) {
            if (constellationAnnounceTimer !== null) {
                clearTimeout(constellationAnnounceTimer);
            }
            constellationStatus.textContent = '';
            constellationAnnounceTimer = setTimeout(() => {
                constellationAnnounceTimer = null;
                constellationStatus.textContent = `Constelación ${name} activada`;
            }, 60);
        }

        function configureConstellationCanvas() {
            cCanvas.width = Math.round(CONSTELLATION_W * canvasDpr);
            cCanvas.height = Math.round(CONSTELLATION_H * canvasDpr);
            cCtx.setTransform(canvasDpr, 0, 0, canvasDpr, 0, 0);
            if (zodiacIdx >= 0) drawConstellation(Core.ZODIAC_CONSTELLATIONS[zodiacIdx]);
        }

        // Progreso de aparición de la constelación (1 = completa). Mientras anima, un
        // bucle rAF propio redibuja el canvas pequeño; al terminar no queda nada activo.
        const CONSTELLATION_REVEAL_MS = 1800;
        let constellationProgress = 1;
        let constellationRevealRaf = null;

        function stopConstellationReveal() {
            if (constellationRevealRaf !== null) {
                cancelAnimationFrame(constellationRevealRaf);
                constellationRevealRaf = null;
            }
            constellationProgress = 1;
        }

        function startConstellationReveal(sign, force = false) {
            stopConstellationReveal();
            if ((!state.constellationReveal && !force) || prefersReducedMotion.matches) {
                drawConstellation(sign);
                return;
            }
            const startedAt = performance.now();
            constellationProgress = 0;
            const step = now => {
                const t = Math.min(1, (now - startedAt) / CONSTELLATION_REVEAL_MS);
                // easeOutCubic: las primeras líneas aparecen rápido y la última se asienta.
                constellationProgress = 1 - Math.pow(1 - t, 3);
                if (t >= 1) {
                    constellationRevealRaf = null;
                    constellationProgress = 1;
                } else {
                    constellationRevealRaf = requestAnimationFrame(step);
                }
                if (zodiacIdx >= 0) drawConstellation(Core.ZODIAC_CONSTELLATIONS[zodiacIdx]);
            };
            constellationRevealRaf = requestAnimationFrame(step);
            drawConstellation(sign);
        }

        function drawConstellation(sign) {
            const w = CONSTELLATION_W;
            const h = CONSTELLATION_H;
            cCtx.clearRect(0, 0, w, h);

            const padX = 16;
            const padY = 10;
            const pts = Core.getConstellationPoints(sign, w, h, padX, padY);
            const reveal = Core.getConstellationReveal(sign, constellationProgress);

            // Líneas de conexión sutiles con los colores del tema activo
            const palette = themePalette.constellation;
            const lineGrad = cCtx.createLinearGradient(0, 0, w, h);
            lineGrad.addColorStop(0, `rgba(${palette.primary}, 0.68)`);
            lineGrad.addColorStop(0.55, `rgba(${palette.secondary}, 0.65)`);
            lineGrad.addColorStop(1, `rgba(${palette.tertiary}, 0.68)`);

            cCtx.strokeStyle = lineGrad;
            cCtx.lineWidth = 1.25;
            cCtx.beginPath();
            sign.lines.forEach(([a, b], index) => {
                const fraction = reveal.segments[index];
                if (fraction <= 0) return;
                cCtx.moveTo(pts[a].x, pts[a].y);
                cCtx.lineTo(
                    pts[a].x + (pts[b].x - pts[a].x) * fraction,
                    pts[a].y + (pts[b].y - pts[a].y) * fraction
                );
            });
            cCtx.stroke();

            // Nodos de estrellas brillantes: se encienden cuando llega la primera línea
            pts.forEach((p, idx) => {
                const lit = reveal.stars[idx];
                if (lit <= 0) return;
                const r = (idx % 2 === 0 ? 3.2 : 2.3) * (0.55 + 0.45 * lit);
                const halo = cCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.8);
                halo.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
                halo.addColorStop(0.35, idx % 2 === 0
                    ? `rgba(${palette.primary}, 0.5)`
                    : `rgba(${palette.secondary}, 0.45)`);
                halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
                cCtx.globalAlpha = lit;
                cCtx.fillStyle = halo;
                cCtx.beginPath();
                cCtx.arc(p.x, p.y, r * 3.8, 0, Math.PI * 2);
                cCtx.fill();

                cCtx.fillStyle = '#ffffff';
                cCtx.beginPath();
                cCtx.arc(p.x, p.y, r * 0.7, 0, Math.PI * 2);
                cCtx.fill();
                cCtx.globalAlpha = 1;
            });

            zodiacNameEl.textContent = sign.name;
        }

        // Lluvia de asteroides detrás del reloj 3D (~7 segundos)
        const asteroidCanvas = document.getElementById('asteroidCanvas');
        const aCtx = asteroidCanvas.getContext('2d');
        const etherCanvas = document.getElementById('etherCanvas');
        const eCtx = etherCanvas.getContext('2d');
        let asteroids = [];
        let debris = [];
        let etherMotes = [];
        let showerHideTimer = null;
        let asteroidSpawnTimers = [];
        let canvasWidth = 0;
        let canvasHeight = 0;
        let canvasDpr = 0;

        const HALO_SPRITE_SIZE = 128;
        const TRAIL_SPRITE_WIDTH = 256;
        const TRAIL_SPRITE_HEIGHT = 32;
        const TRAIL_HEAD_X = TRAIL_SPRITE_HEIGHT / 4;

        // Sprites reutilizables: evitan crear gradientes y cadenas de color en cada frame.
        function createAsteroidSprites(palettes = themePalette.asteroidPalettes) {
            return palettes.map(palette => {
                const halo = document.createElement('canvas');
                halo.width = HALO_SPRITE_SIZE;
                halo.height = HALO_SPRITE_SIZE;
                const hCtx = halo.getContext('2d');
                const hr = HALO_SPRITE_SIZE / 2;
                const haloGrad = hCtx.createRadialGradient(hr, hr, 0, hr, hr, hr);
                haloGrad.addColorStop(0, `rgba(${palette.core}, 0.85)`);
                haloGrad.addColorStop(0.35, `rgba(${palette.trail}, 0.32)`);
                haloGrad.addColorStop(1, `rgba(${palette.trail}, 0)`);
                hCtx.fillStyle = haloGrad;
                hCtx.fillRect(0, 0, HALO_SPRITE_SIZE, HALO_SPRITE_SIZE);

                const trail = document.createElement('canvas');
                trail.width = TRAIL_SPRITE_WIDTH;
                trail.height = TRAIL_SPRITE_HEIGHT;
                const tCtx = trail.getContext('2d');
                const lineGrad = tCtx.createLinearGradient(TRAIL_HEAD_X, 0, TRAIL_SPRITE_WIDTH, 0);
                lineGrad.addColorStop(0, `rgba(${palette.core}, 0.95)`);
                lineGrad.addColorStop(0.28, `rgba(${palette.trail}, 0.62)`);
                lineGrad.addColorStop(1, `rgba(${palette.trail}, 0)`);
                tCtx.strokeStyle = lineGrad;
                tCtx.lineWidth = TRAIL_SPRITE_HEIGHT / 2;
                tCtx.lineCap = 'round';
                tCtx.beginPath();
                tCtx.moveTo(TRAIL_HEAD_X, TRAIL_SPRITE_HEIGHT / 2);
                tCtx.lineTo(TRAIL_SPRITE_WIDTH, TRAIL_SPRITE_HEIGHT / 2);
                tCtx.stroke();

                return {
                    halo,
                    trail,
                    coreFillStyle: `rgba(${palette.core}, 0.96)`,
                    debrisFillStyle: `rgb(${palette.trail})`
                };
            });
        }

        let asteroidSprites = createAsteroidSprites();

        function clearAsteroidSpawnTimers() {
            asteroidSpawnTimers.forEach(timer => clearTimeout(timer));
            asteroidSpawnTimers = [];
        }

        function stopAsteroidShower() {
            clearAsteroidSpawnTimers();
            asteroids = [];
            debris = [];
            aCtx.clearRect(0, 0, canvasWidth, canvasHeight);
            setAsteroidResolution(1);
            if (showerHideTimer !== null) clearTimeout(showerHideTimer);
            showerHideTimer = null;
            if (constellationAnnounceTimer !== null) {
                clearTimeout(constellationAnnounceTimer);
                constellationAnnounceTimer = null;
            }
            constellationStatus.textContent = '';
            stopConstellationReveal();
            stopShockwave();
            zodiacOverlay.classList.remove('visible');
            document.getElementById('btnAsteroids').classList.remove('active-cyan');
        }

        // Resolución del canvas de asteroides: 1 normalmente; 0.5 durante una tormenta en
        // pantallas grandes (#65). El coste de una tormenta es sobre todo rellenar y
        // recomponer el canvas a pantalla completa; con la mitad de resolución por eje
        // son 4 veces menos píxeles, y las estelas, que son difusas, casi no lo notan.
        const STORM_HALF_RES_MIN_PIXELS = 900000;
        let asteroidResolution = 1;

        function sizeAsteroidCanvas() {
            const scale = canvasDpr * asteroidResolution;
            asteroidCanvas.width = Math.round(canvasWidth * scale);
            asteroidCanvas.height = Math.round(canvasHeight * scale);
            aCtx.setTransform(scale, 0, 0, scale, 0, 0);
        }

        // Cambiar el tamaño vacía el canvas: solo se llama sin partículas o al empezar.
        function setAsteroidResolution(resolution) {
            if (resolution === asteroidResolution) return;
            asteroidResolution = resolution;
            sizeAsteroidCanvas();
            asteroidCanvasDirty = false;
        }

        function resizeCanvas() {
            const width = window.innerWidth;
            const height = window.innerHeight;
            const dpr = Math.min(window.devicePixelRatio || 1, MAX_CANVAS_DPR);
            if (width === canvasWidth && height === canvasHeight && dpr === canvasDpr) return;

            canvasWidth = width;
            canvasHeight = height;
            canvasDpr = dpr;

            etherCanvas.width = Math.round(width * dpr);
            etherCanvas.height = Math.round(height * dpr);
            sizeAsteroidCanvas();
            eCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
            configureConstellationCanvas();
            if (etherMotes.length > 0) initEtherMotes();
        }

        function initEtherMotes() {
            etherMotes = [];
            const count = Math.min(
                ETHER_MOTE_MAX,
                Math.max(ETHER_MOTE_MIN, Math.round(canvasWidth * canvasHeight / ETHER_MOTE_DIVISOR))
            );
            const colors = themePalette.etherColors;
            for (let i = 0; i < count; i++) {
                const alpha = 0.22 + Math.random() * 0.52;
                etherMotes.push({
                    x: Math.random() * canvasWidth,
                    y: Math.random() * canvasHeight,
                    r: 0.9 + Math.random() * 1.9,
                    vx: (Math.random() - 0.5) * 12,
                    vy: -5 - Math.random() * 11,
                    // Velocidad extra que deja la onda expansiva (#66); decae sola.
                    ix: 0,
                    iy: 0,
                    alpha: alpha.toFixed(2),
                    fillStyle: `rgba(${colors[i % colors.length]}, ${alpha.toFixed(2)})`
                });
            }
        }

        // Marea de partículas: durante unos segundos el éter gira en espiral alrededor
        // del reloj (rotación de posiciones con una ligera atracción al centro) y
        // después recupera su movimiento normal. No crea ni reinicia partículas.
        const TIDE_DURATION_MS = 4500;
        const TIDE_MAX_RADIANS_PER_SECOND = 1.6;
        const TIDE_PULL_PER_SECOND = 0.16;
        let tideStartedAt = null;

        // options.force: lanza la marea aunque el interruptor esté apagado (vista previa).
        function triggerEtherTide(options = {}) {
            if (prefersReducedMotion.matches || !state.etherActive) return;
            if (!state.etherTide && !options.force) return;
            tideStartedAt = performance.now();
            etherCanvas.dataset.tide = 'active';
            requestUpdate();
        }

        function tideStrength() {
            if (tideStartedAt === null) return 0;
            const elapsed = performance.now() - tideStartedAt;
            if (elapsed >= TIDE_DURATION_MS) {
                tideStartedAt = null;
                delete etherCanvas.dataset.tide;
                return 0;
            }
            return Core.getTideStrength(elapsed, TIDE_DURATION_MS);
        }

        // Onda expansiva (#66): un anillo gigante de CSS (`#shockwave`, solo transform y
        // opacity en el compositor) cruza la pantalla y empuja hacia fuera las partículas
        // del éter que va alcanzando. El radio del empuje sale del progreso real de la
        // animación (getComputedTiming), así que anillo y partículas no se desfasan. El
        // anillo solo existe (display: block) mientras dura la onda.
        const shockwaveEl = document.getElementById('shockwave');
        const SHOCK_DECAY_PER_SECOND = 1.8;
        const SHOCK_ACCELERATION = 5200;
        const SHOCK_MAX_SPEED = 420;
        let shockwaveAnimation = null;

        function stopShockwave() {
            if (shockwaveAnimation) shockwaveAnimation.cancel();
            shockwaveAnimation = null;
            if (shockwaveEl) shockwaveEl.classList.remove('active');
            etherMotes.forEach(m => { m.ix = 0; m.iy = 0; });
        }

        // options.force: lanza la onda aunque el interruptor esté apagado (vista previa).
        function triggerShockwave(options = {}) {
            if (!shockwaveEl || prefersReducedMotion.matches) return false;
            if (!state.shockwave && !options.force) return false;
            const ring = shockwaveEl.firstElementChild;
            if (typeof ring.animate !== 'function') return false;
            if (shockwaveAnimation) shockwaveAnimation.cancel();
            shockwaveEl.classList.add('active');
            shockwaveAnimation = ring.animate([
                { transform: `scale(${Core.SHOCKWAVE_SCALE_FROM})`, opacity: 0.95 },
                { opacity: 0.7, offset: 0.45 },
                { transform: `scale(${Core.SHOCKWAVE_SCALE_TO})`, opacity: 0 }
            ], {
                duration: Core.SHOCKWAVE_DURATION_MS,
                easing: 'cubic-bezier(0.215, 0.61, 0.355, 1)'
            });
            const animation = shockwaveAnimation;
            animation.onfinish = animation.oncancel = () => {
                if (shockwaveAnimation !== animation) return;
                shockwaveAnimation = null;
                shockwaveEl.classList.remove('active');
            };
            requestUpdate();
            return true;
        }

        // Radio y progreso del frente en este instante, o null si no hay onda.
        function shockState() {
            if (!shockwaveAnimation) return null;
            const timing = shockwaveAnimation.effect.getComputedTiming();
            if (typeof timing.progress !== 'number' || shockwaveAnimation.playState !== 'running') return null;
            return {
                progress: timing.progress,
                radius: Core.getShockwaveRadius(timing.progress, canvasWidth, canvasHeight)
            };
        }

        function pushMote(m, shock, centerX, centerY, dt) {
            const dx = m.x - centerX;
            const dy = m.y - centerY;
            const distance = Math.hypot(dx, dy) || 1;
            const weight = Core.getShockwaveImpulse(distance, shock.radius, Core.SHOCKWAVE_BAND_PX, shock.progress);
            if (weight === 0) return;
            m.ix += (dx / distance) * SHOCK_ACCELERATION * weight * dt;
            m.iy += (dy / distance) * SHOCK_ACCELERATION * weight * dt;
            const speed = Math.hypot(m.ix, m.iy);
            if (speed > SHOCK_MAX_SPEED) {
                m.ix *= SHOCK_MAX_SPEED / speed;
                m.iy *= SHOCK_MAX_SPEED / speed;
            }
        }

        function updateEther(dt) {
            if (!state.etherActive) return;
            eCtx.clearRect(0, 0, canvasWidth, canvasHeight);

            const tide = tideStrength();
            const centerX = canvasWidth / 2;
            const centerY = canvasHeight / 2;
            const shock = shockState();
            const swirl = TIDE_MAX_RADIANS_PER_SECOND * tide * dt;
            const pull = 1 - TIDE_PULL_PER_SECOND * tide * dt;
            const cosSwirl = Math.cos(swirl);
            const sinSwirl = Math.sin(swirl);

            const shockDecay = Math.exp(-SHOCK_DECAY_PER_SECOND * dt);

            etherMotes.forEach(m => {
                if (shock) pushMote(m, shock, centerX, centerY, dt);
                m.x += (m.vx + m.ix) * dt;
                m.y += (m.vy + m.iy) * dt;
                if (m.ix !== 0 || m.iy !== 0) {
                    m.ix = Math.abs(m.ix) < 0.5 ? 0 : m.ix * shockDecay;
                    m.iy = Math.abs(m.iy) < 0.5 ? 0 : m.iy * shockDecay;
                }
                if (tide > 0) {
                    const dx = (m.x - centerX) * pull;
                    const dy = (m.y - centerY) * pull;
                    m.x = centerX + dx * cosSwirl - dy * sinSwirl;
                    m.y = centerY + dx * sinSwirl + dy * cosSwirl;
                }

                if (m.y < -12) {
                    m.y = canvasHeight + 12;
                    m.x = Math.random() * canvasWidth;
                }
                if (m.x < -12) m.x = canvasWidth + 12;
                if (m.x > canvasWidth + 12) m.x = -12;

                eCtx.beginPath();
                eCtx.arc(m.x, m.y, m.r, 0, Math.PI * 2);
                eCtx.fillStyle = m.fillStyle;
                eCtx.fill();
            });
        }

        function spawnAsteroid(delayMs) {
            const timer = setTimeout(() => {
                asteroidSpawnTimers = asteroidSpawnTimers.filter(spawnTimer => spawnTimer !== timer);
                // Tope de asteroides a la vez: en una tormenta evita que el coste se dispare.
                if (asteroids.length >= Core.MAX_ACTIVE_ASTEROIDS) return;
                const w = canvasWidth;
                const h = canvasHeight;
                const fromTop = Math.random() < 0.65;
                const startX = fromTop ? Math.random() * (w * 0.9) - w * 0.1 : -80 - Math.random() * 100;
                const startY = fromTop ? -80 - Math.random() * 100 : Math.random() * (h * 0.45) - 60;

                const angle = (Math.PI / 4) + (Math.random() - 0.5) * 0.22;
                const speed = 340 + Math.random() * 340;
                const size = 2.6 + Math.random() * 4.4;
                const spriteIdx = Math.floor(Math.random() * asteroidSprites.length);
                const sprite = asteroidSprites[spriteIdx];

                const vertices = [];
                const vCount = 6 + Math.floor(Math.random() * 3);
                for (let i = 0; i < vCount; i++) {
                    const va = (i / vCount) * Math.PI * 2;
                    const vr = size * (0.68 + Math.random() * 0.45);
                    vertices.push({ x: Math.cos(va) * vr, y: Math.sin(va) * vr });
                }

                asteroids.push({
                    x: startX, y: startY,
                    vx: Math.cos(angle) * speed,
                    vy: Math.sin(angle) * speed,
                    size,
                    trailLen: 115 + Math.random() * 185,
                    rotation: Math.random() * Math.PI * 2,
                    rotSpeed: (Math.random() - 0.5) * 4.5,
                    spriteIdx, sprite, vertices
                });
                requestUpdate();
            }, delayMs);
            asteroidSpawnTimers.push(timer);
        }

        // options.forceReveal: muestra la aparición progresiva aunque el interruptor
        // esté apagado (vista previa con atajo de teclado).
        // options.hourly: es la lluvia automática de una hora en punto; si la tormenta
        // está activada, esa lluvia es una tormenta (#65). options.storm la fuerza.
        function triggerAsteroidShower(manual = false, options = {}) {
            // Evitar oleadas solapadas: cancelar los envíos pendientes de la anterior
            clearAsteroidSpawnTimers();

            // Rotar secuencialmente a la siguiente constelación zodiacal
            zodiacIdx = Core.nextConstellationIndex(zodiacIdx);
            const sign = Core.ZODIAC_CONSTELLATIONS[zodiacIdx];
            startConstellationReveal(sign, Boolean(options.forceReveal));
            zodiacOverlay.classList.add('visible');

            // Anunciar a lectores de pantalla solo cuando el usuario lo pide;
            // los disparos automáticos no tocan la región de estado.
            if (manual) announceConstellation(sign.name);

            const btn = document.getElementById('btnAsteroids');
            if (btn) btn.classList.add('active-cyan');

            // Con movimiento reducido se muestra la constelación sin lanzar asteroides
            if (!prefersReducedMotion.matches) {
                if (options.storm || (options.hourly && state.asteroidStorm)) {
                    // Tormenta: más asteroides en menos tiempo, según el tamaño de la ventana.
                    const plan = Core.getStormPlan(canvasWidth * canvasHeight);
                    if (canvasWidth * canvasHeight * canvasDpr * canvasDpr >= STORM_HALF_RES_MIN_PIXELS) {
                        setAsteroidResolution(0.5);
                    }
                    Core.getStormSpawnDelays(plan.count, plan.windowMs).forEach(spawnAsteroid);
                } else {
                    // Generar oleada de asteroides distribuida en ~5.2s (total en pantalla ~7s)
                    const count = 12 + Math.floor(Math.random() * 5);
                    for (let i = 0; i < count; i++) {
                        spawnAsteroid(i * (260 + Math.random() * 200));
                    }
                }
            }

            if (showerHideTimer) clearTimeout(showerHideTimer);
            showerHideTimer = setTimeout(() => {
                zodiacOverlay.classList.remove('visible');
                if (btn) btn.classList.remove('active-cyan');
                showerHideTimer = null;
            }, SHOWER_DURATION_MS);
        }

        // Indica si el canvas de asteroides tiene píxeles pintados. Limpiarlo sin
        // necesidad invalida el canvas y fuerza recomposición en cada frame.
        let asteroidCanvasDirty = true;

        function updateAsteroids(dt) {
            const hasParticlesNow = asteroids.length > 0 || debris.length > 0;
            if (!hasParticlesNow && asteroidResolution !== 1 && asteroidSpawnTimers.length === 0) {
                setAsteroidResolution(1);
            }
            if (!hasParticlesNow && !asteroidCanvasDirty) return;
            aCtx.clearRect(0, 0, canvasWidth, canvasHeight);
            asteroidCanvasDirty = hasParticlesNow;
            if (!hasParticlesNow) return;

            // Con muchos asteroides (tormenta) o frames lentos se sueltan menos restos.
            const debrisChance = Core.getDebrisSpawnChance({
                asteroids: asteroids.length, debris: debris.length, frameSeconds: dt
            });

            for (let i = asteroids.length - 1; i >= 0; i--) {
                const a = asteroids[i];
                a.x += a.vx * dt;
                a.y += a.vy * dt;
                a.rotation += a.rotSpeed * dt;

                if (Math.random() < debrisChance) {
                    debris.push({
                        x: a.x + (Math.random() - 0.5) * a.size * 1.4,
                        y: a.y + (Math.random() - 0.5) * a.size * 1.4,
                        vx: -a.vx * (0.04 + Math.random() * 0.08) + (Math.random() - 0.5) * 32,
                        vy: -a.vy * (0.04 + Math.random() * 0.08) + (Math.random() - 0.5) * 32,
                        r: 0.7 + Math.random() * 1.4,
                        life: 0.45 + Math.random() * 0.5,
                        maxLife: 0.95,
                        spriteIdx: a.spriteIdx,
                        fillStyle: a.sprite.debrisFillStyle
                    });
                }

                const mag = Math.hypot(a.vx, a.vy) || 1;
                const tailX = a.x - (a.vx / mag) * a.trailLen;
                const tailY = a.y - (a.vy / mag) * a.trailLen;

                const haloRadius = a.size * 4.2;
                const trailScale = a.trailLen / (TRAIL_SPRITE_WIDTH - TRAIL_HEAD_X);
                const trailHeight = a.size * 2.3;
                const tailAngle = Math.atan2(-a.vy, -a.vx);

                aCtx.save();
                aCtx.translate(a.x, a.y);
                aCtx.rotate(tailAngle);
                aCtx.drawImage(
                    a.sprite.trail,
                    -TRAIL_HEAD_X * trailScale,
                    -trailHeight / 2,
                    TRAIL_SPRITE_WIDTH * trailScale,
                    trailHeight
                );

                // El halo es radial: dibujarlo tras la estela conserva el orden original.
                aCtx.drawImage(
                    a.sprite.halo,
                    -haloRadius,
                    -haloRadius,
                    haloRadius * 2,
                    haloRadius * 2
                );

                aCtx.rotate(a.rotation - tailAngle);
                aCtx.beginPath();
                a.vertices.forEach((v, idx) => idx === 0 ? aCtx.moveTo(v.x, v.y) : aCtx.lineTo(v.x, v.y));
                aCtx.closePath();
                aCtx.fillStyle = a.sprite.coreFillStyle;
                aCtx.fill();
                aCtx.restore();

                if (tailX > canvasWidth + 60 || tailY > canvasHeight + 60) {
                    // Quitar el último en su lugar evita desplazar el resto del arreglo.
                    asteroids[i] = asteroids[asteroids.length - 1];
                    asteroids.pop();
                }
            }

            if (debris.length > 0) {
                aCtx.save();
                for (let i = debris.length - 1; i >= 0; i--) {
                    const p = debris[i];
                    p.x += p.vx * dt;
                    p.y += p.vy * dt;
                    p.life -= dt;
                    if (p.life <= 0) {
                        debris[i] = debris[debris.length - 1];
                        debris.pop();
                        continue;
                    }
                    aCtx.globalAlpha = Math.max(0, p.life / p.maxLife);
                    aCtx.beginPath();
                    aCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                    aCtx.fillStyle = p.fillStyle;
                    aCtx.fill();
                }
                aCtx.restore();
            }
        }

        function ensureEther() {
            if (state.etherActive && etherMotes.length === 0) initEtherMotes();
        }

        function setEtherVisible(visible) {
            etherCanvas.style.opacity = visible ? '1' : '0';
            if (!visible) eCtx.clearRect(0, 0, canvasWidth, canvasHeight);
        }

        function hasParticles() {
            return asteroids.length > 0 || debris.length > 0;
        }

        // Carga actual (para pruebas y mediciones): asteroides, restos y partículas del
        // éter que la onda expansiva está empujando.
        function getStats() {
            return {
                asteroids: asteroids.length,
                debris: debris.length,
                pushedMotes: etherMotes.filter(m => m.ix !== 0 || m.iy !== 0).length
            };
        }

        // Cambio de tema: regenera sprites y partículas con la paleta nueva.
        function refreshTheme(nextPalette) {
            themePalette = nextPalette;
            asteroidSprites = createAsteroidSprites();
            asteroids.forEach(a => { a.sprite = asteroidSprites[a.spriteIdx]; });
            debris.forEach(p => { p.fillStyle = asteroidSprites[p.spriteIdx].debrisFillStyle; });
            // Las partículas del éter conservan posición y movimiento: solo cambian de
            // color (el tema «Cinco elementos» llama aquí varias veces por segundo).
            if (etherMotes.length > 0) {
                const colors = themePalette.etherColors;
                etherMotes.forEach((m, i) => {
                    m.fillStyle = `rgba(${colors[i % colors.length]}, ${m.alpha})`;
                });
            } else if (canvasWidth > 0) {
                initEtherMotes();
            }
            if (zodiacIdx >= 0) drawConstellation(Core.ZODIAC_CONSTELLATIONS[zodiacIdx]);
        }

        return Object.freeze({
            resize: resizeCanvas,
            ensureEther,
            setEtherVisible,
            updateEther,
            updateAsteroids,
            triggerShower: triggerAsteroidShower,
            triggerEtherTide,
            triggerShockwave,
            stopShower: stopAsteroidShower,
            hasParticles,
            getStats,
            refreshTheme
        });
    }

    root.ClockScene = Object.freeze({ create });
})(globalThis);
