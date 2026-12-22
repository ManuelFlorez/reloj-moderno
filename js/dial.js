// Construcción procedural del SVG del reloj: campo estelar, tornillos Torx, marcas de
// minutos, índices y engranajes. Script clásico (window.ClockDial), sin estado compartido.
(function (root) {
    'use strict';

    const Core = root.ClockCore;
    const SVG_NS = 'http://www.w3.org/2000/svg';

    function createSvgEl(tag, attrs = {}) {
        const el = document.createElementNS(SVG_NS, tag);
        for (const [k, v] of Object.entries(attrs)) {
            el.setAttribute(k, v);
        }
        return el;
    }

    // Campo estelar sutil en la placa obsidiana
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

    // Tornillos Torx mecanizados en el bisel DLC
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

    // Marcas finas de minutos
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

    // Índices geométricos de titanio mecanizado con Super-LumiNova (sin signos zodiacales)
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

    // Engranajes mecánicos procedurales
    function buildGears(gears) {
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

    // Construye todas las capas y devuelve los engranajes que anima el bucle del reloj.
    function build() {
        const gears = [];
        buildStarfield();
        buildTorxScrews();
        buildMinuteTicks();
        buildIndices();
        buildGears(gears);
        return { gears };
    }

    root.ClockDial = Object.freeze({ createSvgEl, build });
})(globalThis);
