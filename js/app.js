(function () {
    const Core = window.ClockCore;
    const SVG_NS = 'http://www.w3.org/2000/svg';
    const prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const MAX_CANVAS_DPR = 2;
    const ETHER_MOTE_DIVISOR = 40000;
    const ETHER_MOTE_MIN = 12;
    const ETHER_MOTE_MAX = 42;
    const SHOWER_DURATION_MS = 7000;
    const ASSEMBLY_START_DELAY_MS = 80;
    const ASSEMBLY_TILT_RESET_DELAY_MS = 1650;
    const ASSEMBLY_END_DELAY_MS = 2350;
    const ASSEMBLY_LAYER_STAGGER_MS = 170;
    const MAX_TILT_DEGREES = 15;
    const TILT_RESET_DURATION_MS = 600;
    document.documentElement.classList.toggle('reduced-motion', prefersReducedMotion.matches);

    // Preferencias persistidas (js/preferences.js); si localStorage no está disponible
    // se usan los valores por defecto.
    const Preferences = window.ClockPreferences;
    const storedPreferences = Preferences.readPreferences();
    const initialToggles = Preferences.resolveToggles(storedPreferences, prefersReducedMotion.matches);

    let hourFormat = storedPreferences.hourFormat;
    let theme = storedPreferences.theme;

    function updateThemeMeta(value) {
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', Core.THEMES[value].themeColor);
    }

    document.documentElement.dataset.theme = theme;
    updateThemeMeta(theme);

    // Los canvas leen los tokens CSS del tema activo en cada cambio.
    function readThemePalette() {
        const styles = getComputedStyle(document.documentElement);
        const token = (name, fallback) => styles.getPropertyValue(name).trim() || fallback;
        const primary = token('--accent-primary-rgb', '0, 242, 255');
        const secondary = token('--accent-secondary-rgb', '168, 85, 247');
        const tertiary = token('--accent-tertiary-rgb', '230, 198, 135');
        return {
            etherColors: [tertiary, primary, secondary],
            constellation: { primary, secondary, tertiary },
            asteroidPalettes: [
                { core: token('--accent-primary-pale-rgb', '235, 252, 255'), trail: primary },
                { core: token('--accent-secondary-pale-rgb', '245, 232, 255'), trail: secondary },
                { core: '255, 255, 255', trail: token('--accent-primary-light-rgb', '165, 243, 252') }
            ]
        };
    }

    let themePalette = readThemePalette();

    function savePreferences() {
        Preferences.writePreferences({
            is3DActive,
            etherActive,
            sweepMode,
            lumeActive,
            autoAsteroids,
            hourFormat,
            theme
        });
    }

    function createSvgEl(tag, attrs = {}) {
        const el = document.createElementNS(SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) {
            el.setAttribute(k, v);
        }
        return el;
    }

    // 1. Campo estelar sutil en la placa obsidiana
    function buildStarfield() {
        const layer = document.getElementById('starfieldLayer');
        for (let i = 0; i < 42; i++) {
            const r = 46 + ((i * 67) % 186);
            const a = (i * 137.5) * (Math.PI / 180);
            layer.appendChild(createSvgEl('circle', {
                cx: 400 + Math.cos(a) * r,
                cy: 400 + Math.sin(a) * r,
                r: (i % 5 === 0) ? 1.6 : 0.9,
                class: i % 3 === 0 ? 'svg-star-primary' : (i % 4 === 0 ? 'svg-star-secondary' : 'svg-star-tertiary'),
                opacity: 0.32 + (i % 3) * 0.16
            }));
        }
    }

    // 2. Tornillos Torx mecanizados en el bisel DLC
    function buildTorxScrews() {
        const layer = document.getElementById('torxLayer');
        const radius = 304;
        for (let i = 0; i < 8; i++) {
            const angle = (i * 45 + 22.5) * (Math.PI / 180);
            const cx = 400 + Math.cos(angle) * radius;
            const cy = 400 + Math.sin(angle) * radius;
            const g = createSvgEl('g', { transform: `translate(${cx}, ${cy})` });
            g.appendChild(createSvgEl('circle', { r: 9.5, fill: '#06070b' }));
            const hex = [];
            for (let h = 0; h < 6; h++) {
                const ha = (h * 60 + 30) * (Math.PI / 180);
                hex.push(`${Math.cos(ha) * 7.4},${Math.sin(ha) * 7.4}`);
            }
            g.appendChild(createSvgEl('polygon', { points: hex.join(' '), fill: 'url(#brushedSilver)', stroke: '#0f172a', 'stroke-width': 1 }));
            const star = [];
            for (let s = 0; s < 12; s++) {
                const r = s % 2 === 0 ? 4 : 2;
                const sa = (s * 30) * (Math.PI / 180);
                star.push(`${Math.cos(sa) * r},${Math.sin(sa) * r}`);
            }
            g.appendChild(createSvgEl('polygon', { points: star.join(' '), fill: '#0a0d14' }));
            layer.appendChild(g);
        }
    }

    // 3. Marcas finas de minutos
    function buildMinuteTicks() {
        const layer = document.getElementById('minuteTicksLayer');
        for (let i = 0; i < 60; i++) {
            if (i % 5 === 0) continue;
            const a = (i * 6 - 90) * (Math.PI / 180);
            layer.appendChild(createSvgEl('line', {
                x1: 400 + Math.cos(a) * 260,
                y1: 400 + Math.sin(a) * 260,
                x2: 400 + Math.cos(a) * 250,
                y2: 400 + Math.sin(a) * 250,
                stroke: 'rgba(148, 163, 184, 0.5)',
                'stroke-width': 1.2,
                'stroke-linecap': 'round'
            }));
        }
    }

    // 4. Índices geométricos de titanio mecanizado con Super-LumiNova (sin signos zodiacales)
    function buildIndices() {
        const layer = document.getElementById('indicesLayer');
        for (let i = 0; i < 12; i++) {
            const isQuarter = i % 3 === 0;
            const g = createSvgEl('g', { transform: `rotate(${i * 30} 400 400)` });
            const w = isQuarter ? 9 : 5.5;
            const h = isQuarter ? 30 : 20;
            const y = isQuarter ? 150 : 158;

            g.appendChild(createSvgEl('rect', {
                x: 400 - w / 2, y, width: w, height: h, rx: 2,
                fill: 'url(#brushedSilver)', stroke: '#06070b', 'stroke-width': 1, class: 'dim-in-lume'
            }));
            g.appendChild(createSvgEl('rect', {
                x: 400 - (w - 3.2) / 2, y: y + 2.2, width: w - 3.2, height: h - 4.4, rx: 1,
                class: isQuarter ? 'lume-glow svg-accent-fill' : 'lume-glow svg-secondary-soft-fill'
            }));
            g.appendChild(createSvgEl('circle', {
                cx: 400, cy: 128, r: isQuarter ? 3.2 : 1.8,
                class: isQuarter ? 'lume-glow svg-accent-fill' : 'lume-glow svg-secondary-fill-72'
            }));
            layer.appendChild(g);
        }
    }

    // 5. Engranajes mecánicos procedurales
    const gears = [];
    function buildGears() {
        const layer = document.getElementById('gearsLayer');
        Core.GEAR_SPECS.forEach(s => {
            const g = createSvgEl('g', { transform: `translate(${s.x}, ${s.y})` });
            const rotor = createSvgEl('g');
            rotor.appendChild(createSvgEl('path', { d: Core.createGearPath(s.outerR, s.teeth, s.toothDepth), fill: s.fill, stroke: '#090b10', 'stroke-width': 1.1 }));
            const holeR = s.outerR - s.toothDepth - 8;
            rotor.appendChild(createSvgEl('circle', { r: holeR, fill: '#070a12', opacity: 0.72, stroke: '#334155', 'stroke-width': 0.9 }));
            for (let k = 0; k < s.spokes; k++) {
                const a = (k * 360 / s.spokes) * (Math.PI / 180);
                rotor.appendChild(createSvgEl('line', { x1: 0, y1: 0, x2: Math.cos(a) * (holeR + 2), y2: Math.sin(a) * (holeR + 2), stroke: s.fill, 'stroke-width': Math.max(3, s.outerR * 0.08) }));
            }
            rotor.appendChild(createSvgEl('circle', { r: s.innerR, fill: s.fill, stroke: '#090b10', 'stroke-width': 1.1 }));
            rotor.appendChild(createSvgEl('circle', { r: Math.max(3, s.innerR * 0.42), fill: 'url(#amethystCore)' }));
            g.appendChild(rotor);
            layer.appendChild(g);
            gears.push({ rotor, speed: s.speed, angle: Math.random() * 360 });
        });
    }

    // 6. Constelaciones Zodiacales (Esquina superior derecha, rotan 1 por cada lluvia de asteroides)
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

    function drawConstellation(sign) {
        const w = CONSTELLATION_W;
        const h = CONSTELLATION_H;
        cCtx.clearRect(0, 0, w, h);

        const padX = 16;
        const padY = 10;
        const pts = Core.getConstellationPoints(sign, w, h, padX, padY);

        // Líneas de conexión sutiles con los colores del tema activo
        const palette = themePalette.constellation;
        const lineGrad = cCtx.createLinearGradient(0, 0, w, h);
        lineGrad.addColorStop(0, `rgba(${palette.primary}, 0.68)`);
        lineGrad.addColorStop(0.55, `rgba(${palette.secondary}, 0.65)`);
        lineGrad.addColorStop(1, `rgba(${palette.tertiary}, 0.68)`);

        cCtx.strokeStyle = lineGrad;
        cCtx.lineWidth = 1.25;
        cCtx.beginPath();
        sign.lines.forEach(([a, b]) => {
            cCtx.moveTo(pts[a].x, pts[a].y);
            cCtx.lineTo(pts[b].x, pts[b].y);
        });
        cCtx.stroke();

        // Nodos de estrellas brillantes
        pts.forEach((p, idx) => {
            const r = idx % 2 === 0 ? 3.2 : 2.3;
            const halo = cCtx.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3.8);
            halo.addColorStop(0, 'rgba(255, 255, 255, 0.95)');
            halo.addColorStop(0.35, idx % 2 === 0
                ? `rgba(${palette.primary}, 0.5)`
                : `rgba(${palette.secondary}, 0.45)`);
            halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
            cCtx.fillStyle = halo;
            cCtx.beginPath();
            cCtx.arc(p.x, p.y, r * 3.8, 0, Math.PI * 2);
            cCtx.fill();

            cCtx.fillStyle = '#ffffff';
            cCtx.beginPath();
            cCtx.arc(p.x, p.y, r * 0.7, 0, Math.PI * 2);
            cCtx.fill();
        });

        zodiacNameEl.textContent = sign.name;
    }

    // 7. Lluvia de asteroides detrás del reloj 3D (~7 segundos)
    const asteroidCanvas = document.getElementById('asteroidCanvas');
    const aCtx = asteroidCanvas.getContext('2d');
    const etherCanvas = document.getElementById('etherCanvas');
    const eCtx = etherCanvas.getContext('2d');
    let asteroids = [];
    let debris = [];
    let etherMotes = [];
    let etherActive = initialToggles.etherActive;
    let autoAsteroids = initialToggles.autoAsteroids;
    let lastTriggeredMinuteKey = '';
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
        if (showerHideTimer !== null) clearTimeout(showerHideTimer);
        showerHideTimer = null;
        if (constellationAnnounceTimer !== null) {
            clearTimeout(constellationAnnounceTimer);
            constellationAnnounceTimer = null;
        }
        constellationStatus.textContent = '';
        zodiacOverlay.classList.remove('visible');
        document.getElementById('btnAsteroids').classList.remove('active-cyan');
    }

    function resizeCanvas() {
        const width = window.innerWidth;
        const height = window.innerHeight;
        const dpr = Math.min(window.devicePixelRatio || 1, MAX_CANVAS_DPR);
        if (width === canvasWidth && height === canvasHeight && dpr === canvasDpr) return;

        canvasWidth = width;
        canvasHeight = height;
        canvasDpr = dpr;

        [asteroidCanvas, etherCanvas].forEach(canvas => {
            canvas.width = Math.round(width * dpr);
            canvas.height = Math.round(height * dpr);
        });
        aCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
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
                fillStyle: `rgba(${colors[i % colors.length]}, ${alpha.toFixed(2)})`
            });
        }
    }

    function updateEther(dt) {
        if (!etherActive) return;
        eCtx.clearRect(0, 0, canvasWidth, canvasHeight);

        etherMotes.forEach(m => {
            m.x += m.vx * dt;
            m.y += m.vy * dt;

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
            restartClockUpdates();
        }, delayMs);
        asteroidSpawnTimers.push(timer);
    }

    function triggerAsteroidShower(manual = false) {
        // Evitar oleadas solapadas: cancelar los envíos pendientes de la anterior
        clearAsteroidSpawnTimers();

        // Rotar secuencialmente a la siguiente constelación zodiacal
        zodiacIdx = Core.nextConstellationIndex(zodiacIdx);
        const sign = Core.ZODIAC_CONSTELLATIONS[zodiacIdx];
        drawConstellation(sign);
        zodiacOverlay.classList.add('visible');

        // Anunciar a lectores de pantalla solo cuando el usuario lo pide;
        // los disparos automáticos no tocan la región de estado.
        if (manual) announceConstellation(sign.name);

        const btn = document.getElementById('btnAsteroids');
        if (btn) btn.classList.add('active-cyan');

        // Con movimiento reducido se muestra la constelación sin lanzar asteroides
        if (!prefersReducedMotion.matches) {
            // Generar oleada de asteroides distribuida en ~5.2s (total en pantalla ~7s)
            const count = 12 + Math.floor(Math.random() * 5);
            for (let i = 0; i < count; i++) {
                spawnAsteroid(i * (260 + Math.random() * 200));
            }
        }

        if (showerHideTimer) clearTimeout(showerHideTimer);
        showerHideTimer = setTimeout(() => {
            zodiacOverlay.classList.remove('visible');
            if (btn) btn.classList.remove('active-cyan');
            showerHideTimer = null;
        }, SHOWER_DURATION_MS);
    }

    function updateAsteroids(dt) {
        aCtx.clearRect(0, 0, canvasWidth, canvasHeight);
        if (asteroids.length === 0 && debris.length === 0) return;

        for (let i = asteroids.length - 1; i >= 0; i--) {
            const a = asteroids[i];
            a.x += a.vx * dt;
            a.y += a.vy * dt;
            a.rotation += a.rotSpeed * dt;

            if (Math.random() < 0.45) {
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
                asteroids.splice(i, 1);
            }
        }

        if (debris.length > 0) {
            aCtx.save();
            for (let i = debris.length - 1; i >= 0; i--) {
                const p = debris[i];
                p.x += p.vx * dt;
                p.y += p.vy * dt;
                p.life -= dt;
                if (p.life <= 0) { debris.splice(i, 1); continue; }
                aCtx.globalAlpha = Math.max(0, p.life / p.maxLife);
                aCtx.beginPath();
                aCtx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                aCtx.fillStyle = p.fillStyle;
                aCtx.fill();
            }
            aCtx.restore();
        }
    }

    // 8. Animación cinematográfica de auto-ensamblaje 3D (~2.2s)
    const watchRoot = document.getElementById('watchRoot');
    const layerOrder = ['backplate', 'gears', 'bridges', 'bezel', 'hands', 'core', 'sapphire'];
    const sapphireSheen = document.getElementById('sapphireSheen');
    let assemblyTimers = [];
    let isAssembling = false;
    let tiltResetTimer = null;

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

    // 9. Parallax 3D interactivo con mouse / touch (pointer events + rAF)
    const stage = document.getElementById('stage');
    let is3DActive = initialToggles.is3DActive;
    let tiltRafId = null;
    let pendingTilt = null;

    function resetTilt(animated) {
        if (isAssembling) return;
        pendingTilt = null;
        if (tiltRafId !== null) {
            cancelAnimationFrame(tiltRafId);
            tiltRafId = null;
        }
        if (tiltResetTimer !== null) {
            clearTimeout(tiltResetTimer);
            tiltResetTimer = null;
        }
        if (animated) watchRoot.classList.add('resetting-tilt');
        watchRoot.style.setProperty('--tilt-x', '0deg');
        watchRoot.style.setProperty('--tilt-y', '0deg');
        if (animated) {
            tiltResetTimer = setTimeout(() => {
                tiltResetTimer = null;
                watchRoot.classList.remove('resetting-tilt');
            }, TILT_RESET_DURATION_MS);
        }
    }

    function applyTilt(clientX, clientY) {
        if (!is3DActive || isAssembling) return;
        const rect = stage.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const nx = Math.max(-1, Math.min(1, ((clientX - rect.left) / rect.width) * 2 - 1));
        const ny = Math.max(-1, Math.min(1, ((clientY - rect.top) / rect.height) * 2 - 1));
        watchRoot.style.setProperty('--tilt-x', `${(-ny * MAX_TILT_DEGREES).toFixed(2)}deg`);
        watchRoot.style.setProperty('--tilt-y', `${(nx * MAX_TILT_DEGREES).toFixed(2)}deg`);
    }

    function handleTilt(clientX, clientY) {
        if (!isAssembling && tiltResetTimer !== null) {
            clearTimeout(tiltResetTimer);
            tiltResetTimer = null;
            watchRoot.classList.remove('resetting-tilt');
        }
        pendingTilt = { x: clientX, y: clientY };
        if (tiltRafId !== null) return;
        tiltRafId = requestAnimationFrame(() => {
            tiltRafId = null;
            if (pendingTilt) {
                applyTilt(pendingTilt.x, pendingTilt.y);
                pendingTilt = null;
            }
        });
    }

    stage.addEventListener('pointermove', e => {
        // En táctil solo seguimos el dedo principal para evitar saltos con varios dedos
        if (e.pointerType !== 'mouse' && !e.isPrimary) return;
        handleTilt(e.clientX, e.clientY);
    }, { passive: true });
    // El ratón solo inclina mientras está sobre el escenario; al salir
    // hacia la barra, el panel de ajustes o el fondo, vuelve suavemente.
    stage.addEventListener('pointerleave', e => {
        if (e.pointerType === 'mouse') resetTilt(true);
    }, { passive: true });
    window.addEventListener('pointerup', e => {
        if (e.pointerType !== 'mouse') resetTilt(true);
    }, { passive: true });
    window.addEventListener('pointercancel', e => {
        if (e.pointerType !== 'mouse') resetTilt(true);
    }, { passive: true });
    document.documentElement.addEventListener('mouseleave', () => resetTilt(true));
    window.addEventListener('blur', () => resetTilt(true));

    // 10. Bucle principal del reloj
    let sweepMode = initialToggles.sweepMode;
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

    function renderDigitalClock(d) {
        const digitalText = Core.formatClockTime(d, hourFormat);
        const isoDateTime = Core.formatIsoDateTime(d);
        if (digitalText !== lastDigitalText || isoDateTime !== lastDigitalDateTime) {
            lastDigitalText = digitalText;
            lastDigitalDateTime = isoDateTime;
            digitalEl.textContent = digitalText;
            digitalEl.setAttribute('datetime', isoDateTime);
        }
        const localDate = Core.formatLocalDate(d);
        if (localDate !== lastDigitalDate) {
            lastDigitalDate = localDate;
            digitalDateEl.textContent = localDate;
        }
    }

    function scheduleClockUpdate() {
        if (document.hidden || animationFrameId !== null || reducedMotionTimer !== null) return;

        if (prefersReducedMotion.matches && !sweepMode && !etherActive && asteroids.length === 0 && debris.length === 0) {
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
            sweepMode,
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

        // Lluvia automática de asteroides + constelación cada minuto (segundo 00)
        const minuteKey = `${hours}:${min}`;
        if (!prefersReducedMotion.matches && autoAsteroids && sec === 0 && minuteKey !== lastTriggeredMinuteKey) {
            lastTriggeredMinuteKey = minuteKey;
            triggerAsteroidShower(false);
        }

        if (!prefersReducedMotion.matches) {
            gears.forEach(g => {
                g.angle = (g.angle + g.speed * dt) % 360;
                g.rotor.setAttribute('transform', `rotate(${g.angle.toFixed(2)})`);
            });

            oscPhase += dt * Math.PI * 2 * 4;
            balanceRotor.setAttribute('transform', `rotate(${(Math.sin(oscPhase) * 112).toFixed(1)})`);

            moonAngle = (moonAngle + 3.2 * dt) % 360;
            moonRotor.setAttribute('transform', `rotate(${moonAngle.toFixed(2)} 400 526)`);
        }

        updateAsteroids(dt);
        updateEther(dt);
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
    document.getElementById('btnReplay').addEventListener('click', runAssemblySequence);

    const btnToggle3D = document.getElementById('btnToggle3D');
    const btnToggleEther = document.getElementById('btnToggleEther');
    const btnAsteroids = document.getElementById('btnAsteroids');
    const btnSweep = document.getElementById('btnSweep');
    const btnLume = document.getElementById('btnLume');
    const btnAutoAsteroids = document.getElementById('btnAutoAsteroids');
    const btnFullscreen = document.getElementById('btnFullscreen');
    const btnHourFormat = document.getElementById('btnHourFormat');
    const btnTheme = document.getElementById('btnTheme');
    const btnResetPreferences = document.getElementById('btnResetPreferences');
    const preferencesStatus = document.getElementById('preferencesStatus');
    const themeLabel = document.getElementById('themeLabel');
    const btnSettings = document.getElementById('btnSettings');
    const btnCloseSettings = document.getElementById('btnCloseSettings');
    const settingsPanel = document.getElementById('settingsPanel');
    const reducedMotionNote = document.getElementById('reducedMotionNote');
    const fsLabel = document.getElementById('fsLabel');
    let lumeActive = initialToggles.lumeActive;
    let settingsOpen = false;

    function syncControls() {
        const reducedMotion = prefersReducedMotion.matches;

        btnToggle3D.classList.toggle('active-cyan', is3DActive);
        btnToggle3D.setAttribute('aria-pressed', String(is3DActive));

        btnToggleEther.classList.toggle('active-violet', etherActive);
        btnToggleEther.setAttribute('aria-pressed', String(etherActive));
        etherCanvas.style.opacity = etherActive ? '1' : '0';
        if (!etherActive) eCtx.clearRect(0, 0, canvasWidth, canvasHeight);

        btnSweep.classList.toggle('active-cyan', sweepMode);
        btnSweep.setAttribute('aria-pressed', String(sweepMode));

        document.body.classList.toggle('lume-active', lumeActive);
        btnLume.classList.toggle('active-cyan', lumeActive);
        btnLume.setAttribute('aria-pressed', String(lumeActive));

        // La lluvia automática queda deshabilitada con movimiento reducido
        // sin modificar la preferencia guardada para cuando se desactive.
        btnAutoAsteroids.disabled = reducedMotion;
        const autoAsteroidsActive = !reducedMotion && autoAsteroids;
        btnAutoAsteroids.classList.toggle('active-cyan', autoAsteroidsActive);
        btnAutoAsteroids.setAttribute('aria-pressed', String(autoAsteroidsActive));
        btnAutoAsteroids.title = reducedMotion
            ? 'No disponible con movimiento reducido'
            : 'Activar o desactivar la lluvia automática de asteroides cada minuto';

        btnHourFormat.setAttribute('aria-pressed', String(hourFormat === '12'));
        themeLabel.textContent = `Tema: ${Core.THEMES[theme].label}`;
        btnTheme.setAttribute('aria-label', `Tema: ${Core.THEMES[theme].label}. Cambiar paleta de color`);

        reducedMotionNote.hidden = !reducedMotion;
    }

    // Panel de ajustes accesible (diálogo con foco atrapado y cierre con Escape o clic fuera)
    function getSettingsFocusables() {
        return Array.from(settingsPanel.querySelectorAll('button:not([disabled])'));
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

    function toggle3D() {
        is3DActive = !is3DActive;
        if (!is3DActive) resetTilt(true);
        syncControls();
        savePreferences();
    }

    function toggleLume() {
        lumeActive = !lumeActive;
        syncControls();
        savePreferences();
    }

    function toggleHourFormat() {
        hourFormat = Core.nextHourFormat(hourFormat);
        lastDigitalText = '';
        lastDigitalDateTime = '';
        renderDigitalClock(new Date());
        syncControls();
        savePreferences();
    }

    function applyTheme(nextTheme) {
        theme = Core.normalizeTheme(nextTheme);
        document.documentElement.dataset.theme = theme;
        updateThemeMeta(theme);
        themePalette = readThemePalette();
        asteroidSprites = createAsteroidSprites();
        asteroids.forEach(a => { a.sprite = asteroidSprites[a.spriteIdx]; });
        debris.forEach(p => { p.fillStyle = asteroidSprites[p.spriteIdx].debrisFillStyle; });
        if (canvasWidth > 0) initEtherMotes();
        if (zodiacIdx >= 0) drawConstellation(Core.ZODIAC_CONSTELLATIONS[zodiacIdx]);
        if (etherActive) restartClockUpdates();
        syncControls();
    }

    function toggleTheme() {
        applyTheme(Core.nextTheme(theme));
        savePreferences();
    }

    // Aplica un conjunto de preferencias ya normalizado sin escribir en localStorage
    // (se usa al restablecer y al sincronizar cambios hechos en otra pestaña).
    function applyPreferences(preferences) {
        const reduced = prefersReducedMotion.matches;
        const toggles = Preferences.resolveToggles(preferences, reduced);
        is3DActive = toggles.is3DActive;
        etherActive = toggles.etherActive;
        sweepMode = toggles.sweepMode;
        lumeActive = toggles.lumeActive;
        autoAsteroids = toggles.autoAsteroids;

        if (hourFormat !== preferences.hourFormat) {
            hourFormat = preferences.hourFormat;
            lastDigitalText = '';
            lastDigitalDateTime = '';
            renderDigitalClock(new Date());
        }
        if (theme !== preferences.theme) applyTheme(preferences.theme);

        if (!is3DActive) resetTilt(true);
        if (reduced) stopAsteroidShower();
        if (etherActive && etherMotes.length === 0) initEtherMotes();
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
            ? 'Pulsa de nuevo para confirmar. Se restaurarán tema, formato horario y efectos.'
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
        if (!fullscreenSupported) return;
        if (!document.fullscreenElement) {
            document.documentElement.requestFullscreen().catch(() => {});
        } else {
            document.exitFullscreen().catch(() => {});
        }
    }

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

    function handleGlobalShortcuts(event) {
        if (event.defaultPrevented || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.isComposing) {
            return;
        }
        if (settingsOpen) return;
        if (isInteractiveElement(event.target) || isInteractiveElement(document.activeElement)) return;

        if (event.code === 'Space' || event.key === ' ') {
            event.preventDefault();
            toggle3D();
            return;
        }
        const key = event.key.toLowerCase();
        if (key === 'r') {
            event.preventDefault();
            runAssemblySequence();
        } else if (key === 'l') {
            event.preventDefault();
            toggleLume();
        } else if (key === 'f') {
            event.preventDefault();
            toggleFullscreen();
        }
    }

    document.addEventListener('keydown', event => {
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
        if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first.focus();
        } else if (!settingsPanel.contains(document.activeElement)) {
            event.preventDefault();
            first.focus();
        }
    });

    btnToggle3D.addEventListener('click', toggle3D);

    btnToggleEther.addEventListener('click', () => {
        etherActive = !etherActive;
        if (etherActive && etherMotes.length === 0) initEtherMotes();
        syncControls();
        savePreferences();
        restartClockUpdates();
    });

    btnAsteroids.addEventListener('click', () => triggerAsteroidShower(true));

    btnLume.addEventListener('click', toggleLume);

    btnSweep.addEventListener('click', () => {
        sweepMode = !sweepMode;
        syncControls();
        savePreferences();
        restartClockUpdates();
    });

    btnAutoAsteroids.addEventListener('click', () => {
        if (prefersReducedMotion.matches) return;
        autoAsteroids = !autoAsteroids;
        syncControls();
        savePreferences();
    });

    btnHourFormat.addEventListener('click', toggleHourFormat);
    btnTheme.addEventListener('click', toggleTheme);
    btnFullscreen.addEventListener('click', toggleFullscreen);

    document.addEventListener('fullscreenchange', () => {
        const isFullscreen = Boolean(document.fullscreenElement);
        fsLabel.textContent = isFullscreen ? 'Salir pantalla' : 'Pantalla completa';
        btnFullscreen.setAttribute('aria-pressed', String(isFullscreen));
    });

    prefersReducedMotion.addEventListener('change', () => {
        const reduced = prefersReducedMotion.matches;
        document.documentElement.classList.toggle('reduced-motion', reduced);

        // Se respetan las preferencias guardadas; si no existen, los toggles
        // parten desactivados en movimiento reducido y activados en modo normal.
        const toggles = Preferences.resolveToggles(Preferences.readPreferences(), reduced);
        is3DActive = toggles.is3DActive;
        etherActive = toggles.etherActive;
        sweepMode = toggles.sweepMode;
        autoAsteroids = toggles.autoAsteroids;

        if (reduced) {
            stopAsteroidShower();
            resetTilt(true);
        } else if (etherActive && etherMotes.length === 0) {
            initEtherMotes();
        }
        syncControls();
        runAssemblySequence();
        restartClockUpdates();
    });

    syncControls();

    let resizeRafId = null;
    function handleResize() {
        if (resizeRafId !== null) return;
        resizeRafId = requestAnimationFrame(() => {
            resizeRafId = null;
            resizeCanvas();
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
        settleAssembly();
        stopAsteroidShower();

        if (tiltRafId !== null) {
            cancelAnimationFrame(tiltRafId);
            tiltRafId = null;
        }
        pendingTilt = null;
        if (tiltResetTimer !== null) {
            clearTimeout(tiltResetTimer);
            tiltResetTimer = null;
        }
        watchRoot.classList.remove('resetting-tilt');
        watchRoot.style.setProperty('--tilt-x', '0deg');
        watchRoot.style.setProperty('--tilt-y', '0deg');
    }

    document.addEventListener('visibilitychange', () => {
        if (document.hidden) {
            suspendForHiddenPage();
            return;
        }

        document.body.classList.remove('page-hidden');
        lastTime = null;
        scheduleClockUpdate();
    });

    // PWA: el service worker solo se registra en HTTP(S), nunca en file://.
    function registerServiceWorker() {
        if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') return;
        if (!('serviceWorker' in navigator)) return;
        const register = () => {
            navigator.serviceWorker.register('./sw.js').catch(() => {});
        };
        if (document.readyState === 'complete') register();
        else window.addEventListener('load', register, { once: true });
    }

    // Arranque
    if (document.hidden) {
        document.body.classList.add('page-hidden');
    }
    registerServiceWorker();
    resizeCanvas();
    if (etherActive) initEtherMotes();
    buildStarfield();
    buildTorxScrews();
    buildMinuteTicks();
    buildIndices();
    buildGears();
    scheduleClockUpdate();
    runAssemblySequence();
})();
