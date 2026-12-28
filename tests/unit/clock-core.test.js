import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const coreSource = readFileSync(
  fileURLToPath(new URL('../../js/clock-core.js', import.meta.url)),
  'utf8',
);

function loadClockCore() {
  const sandbox = {};
  vm.runInNewContext(coreSource, sandbox, { filename: 'clock-core.js' });
  return sandbox.ClockCore;
}

const core = loadClockCore();

test('expone los datos del reloj y las opciones de formato y tema', () => {
  assert.equal(core.VIEWBOX_SIZE, 800);
  assert.equal(core.SVG_CENTER, 400);
  assert.equal(core.DIAL_RADIUS, 242);
  assert.deepEqual([...core.HOUR_FORMATS], ['24', '12']);
  assert.equal(core.DEFAULT_HOUR_FORMAT, '24');
  assert.equal(core.DEFAULT_THEME, 'cian');
  assert.deepEqual(Object.keys(core.THEMES), ['cian', 'oro', 'esmeralda', 'elementos']);
  assert.deepEqual([...core.THEME_IDS], ['cian', 'oro', 'esmeralda', 'elementos']);
  assert.equal(core.THEMES.elementos.label, 'Cinco elementos');
  assert.equal(core.THEMES.cian.label, 'Cian');
  assert.equal(core.THEMES.oro.label, 'Oro');
  assert.equal(core.THEMES.esmeralda.label, 'Esmeralda');
  assert.equal(core.DEFAULT_DATE_FORMAT, 'dmy');
  assert.deepEqual(Object.keys(core.DATE_FORMATS), ['dmy', 'iso', 'dmy-dash']);
  assert.deepEqual([...core.DATE_FORMAT_IDS], ['dmy', 'iso', 'dmy-dash']);
  assert.equal(core.DATE_FORMATS.iso.label, 'AAAA-MM-DD');
  assert.equal(core.ZODIAC_CONSTELLATIONS.length, 12);
  assert.equal(core.GEAR_SPECS.length, 5);
});

test('createGearPath genera un contorno cerrado, determinista y sin coordenadas inválidas', () => {
  const path = core.createGearPath(40, 14, 5);
  assert.equal(path, core.createGearPath(40, 14, 5));
  assert.match(path, /^M /);
  assert.match(path, /Z$/);
  assert.doesNotMatch(path, /NaN|Infinity/);
  // El primer diente abre con M y el resto de vértices usan L.
  assert.equal((path.match(/L /g) || []).length, 14 * 5 - 1);
  for (const spec of core.GEAR_SPECS) {
    const gearPath = core.createGearPath(spec.outerR, spec.teeth, spec.toothDepth);
    assert.doesNotMatch(gearPath, /NaN|Infinity/);
    assert.equal((gearPath.match(/L /g) || []).length, spec.teeth * 5 - 1);
  }
});

test('computeHandAngles calcula horas, minutos y segundos con y sin barrido', () => {
  assert.deepEqual(
    { ...core.computeHandAngles({ hours: 0, minutes: 0, seconds: 0, milliseconds: 0 }) },
    { hour: 0, minute: 0, second: 0 },
  );

  const discontinuous = core.computeHandAngles({
    hours: 15,
    minutes: 30,
    seconds: 15,
    milliseconds: 500,
    sweepMode: false,
    reducedMotion: false,
  });
  assert.equal(discontinuous.second, 90);
  assert.equal(discontinuous.minute, 181.5);
  assert.ok(Math.abs(discontinuous.hour - 105.125) < 1e-9);

  const sweepWithReducedMotion = core.computeHandAngles({
    hours: 23,
    minutes: 30,
    seconds: 15,
    milliseconds: 500,
    sweepMode: true,
    reducedMotion: true,
  });
  assert.equal(sweepWithReducedMotion.second, 93);
  assert.equal(sweepWithReducedMotion.minute, 180);
  assert.equal(sweepWithReducedMotion.hour, 330);

  assert.deepEqual({ ...core.computeHandAngles() }, { hour: 0, minute: 0, second: 0 });
});

test('formatSvgRotation redondea a dos decimales y usa el centro del reloj', () => {
  assert.equal(core.formatSvgRotation(90), 'rotate(90.00 400 400)');
  assert.equal(core.formatSvgRotation(12.345), 'rotate(12.35 400 400)');
  assert.equal(core.formatSvgRotation(-0.004, 10, 20), 'rotate(-0.00 10 20)');
});

test('formatClockTime alterna entre 24 y 12 horas', () => {
  const cases = [
    [new Date(2026, 0, 5, 0, 5, 9), '00:05:09', '12:05:09 a. m.'],
    [new Date(2026, 0, 5, 9, 7, 0), '09:07:00', '09:07:00 a. m.'],
    [new Date(2026, 0, 5, 12, 0, 0), '12:00:00', '12:00:00 p. m.'],
    [new Date(2026, 0, 5, 23, 59, 59), '23:59:59', '11:59:59 p. m.'],
  ];

  for (const [date, expected24, expected12] of cases) {
    assert.equal(core.formatClockTime(date), expected24);
    assert.equal(core.formatClockTime(date, '24'), expected24);
    assert.equal(core.formatClockTime(date, '12'), expected12);
  }
});

test('las utilidades de fecha mantienen ISO en 24 h y una fecha local legible', () => {
  const date = new Date(2026, 0, 5, 7, 8, 9);
  assert.equal(core.formatIsoTime(date), '07:08:09');
  assert.equal(core.formatIsoDate(date), '2026-01-05');
  assert.equal(core.formatIsoDateTime(date), '2026-01-05T07:08:09');
  assert.equal(core.formatLocalDate(date), '05/01/2026');
});

test('formatDate aplica los tres formatos visibles sin tocar el ISO', () => {
  const date = new Date(2026, 0, 5, 7, 8, 9);
  assert.equal(core.formatDate(date), '05/01/2026');
  assert.equal(core.formatDate(date, 'dmy'), '05/01/2026');
  assert.equal(core.formatDate(date, 'iso'), '2026-01-05');
  assert.equal(core.formatDate(date, 'dmy-dash'), '05-01-2026');
  assert.equal(core.formatDate(date, 'desconocido'), '05/01/2026');
  assert.equal(core.formatIsoDateTime(date), '2026-01-05T07:08:09');

  const endOfYear = new Date(2026, 11, 31, 23, 59, 59);
  assert.equal(core.formatDate(endOfYear, 'iso'), '2026-12-31');
  assert.equal(core.formatDate(new Date(2026, 8, 9), 'dmy'), '09/09/2026');
});

test('normaliza el formato horario, la fecha y el tema guardados', () => {
  assert.equal(core.normalizeHourFormat('12'), '12');
  assert.equal(core.normalizeHourFormat('24'), '24');
  assert.equal(core.normalizeHourFormat('13'), '24');
  assert.equal(core.normalizeHourFormat(undefined), '24');
  assert.equal(core.nextHourFormat('24'), '12');
  assert.equal(core.nextHourFormat('12'), '24');
  assert.equal(core.nextHourFormat(undefined), '12');

  assert.equal(core.normalizeDateFormat('iso'), 'iso');
  assert.equal(core.normalizeDateFormat('dmy-dash'), 'dmy-dash');
  assert.equal(core.normalizeDateFormat('dmy'), 'dmy');
  assert.equal(core.normalizeDateFormat('otro'), 'dmy');
  assert.equal(core.normalizeDateFormat(undefined), 'dmy');

  assert.equal(core.normalizeTheme('oro'), 'oro');
  assert.equal(core.normalizeTheme('cian'), 'cian');
  assert.equal(core.normalizeTheme('esmeralda'), 'esmeralda');
  assert.equal(core.normalizeTheme('otro'), 'cian');
  assert.equal(core.normalizeTheme(undefined), 'cian');
});

test('las constelaciones son válidas y rotan de forma circular', () => {
  const names = new Set();
  for (const sign of core.ZODIAC_CONSTELLATIONS) {
    assert.ok(sign.name.length > 0);
    assert.equal(names.has(sign.name), false);
    names.add(sign.name);
    assert.ok(sign.stars.length >= 3);
    for (const [nx, ny] of sign.stars) {
      assert.ok(nx >= 0 && nx <= 1 && ny >= 0 && ny <= 1);
    }
    for (const [a, b] of sign.lines) {
      assert.ok(Number.isInteger(a) && Number.isInteger(b));
      assert.ok(a >= 0 && a < sign.stars.length);
      assert.ok(b >= 0 && b < sign.stars.length);
    }
  }

  assert.equal(core.nextConstellationIndex(-1), 0);
  assert.equal(core.nextConstellationIndex(0), 1);
  assert.equal(core.nextConstellationIndex(11), 0);
  assert.equal(core.nextConstellationIndex(5, 0), 0);
});

test('getConstellationPoints interpola las estrellas dentro del lienzo', () => {
  const points = core.getConstellationPoints(core.ZODIAC_CONSTELLATIONS[0], 190, 150, 16, 10);
  assert.equal(points.length, 4);
  assert.ok(Math.abs(points[0].x - 47.6) < 1e-9);
  assert.ok(Math.abs(points[0].y - 68.5) < 1e-9);
  for (const point of points) {
    assert.ok(point.x >= 16 && point.x <= 174);
    assert.ok(point.y >= 10 && point.y <= 140);
  }
});

test('mixElementColor recorre el ciclo madera, fuego, tierra, metal y agua y es periódico', () => {
  const ids = [...core.ELEMENT_FLOW.map((element) => element.id)];
  assert.deepEqual(ids, ['madera', 'fuego', 'tierra', 'metal', 'agua']);
  core.ELEMENT_FLOW.forEach((element, index) => {
    assert.deepEqual([...core.mixElementColor(index)], [...element.rgb]);
  });
  assert.deepEqual([...core.mixElementColor(5)], [...core.mixElementColor(0)]);
  assert.deepEqual([...core.mixElementColor(-1)], [...core.ELEMENT_FLOW[4].rgb]);
  // Punto medio entre madera (74, 222, 128) y fuego (251, 85, 60).
  assert.deepEqual([...core.mixElementColor(0.5)], [163, 154, 94]);
});

test('getElementFlowColors muestra cada elemento solo durante 4 s y al final la combinación', () => {
  const rgb = (index) => [...core.ELEMENT_FLOW[index].rgb];
  assert.equal(core.ELEMENT_FLOW_PERIOD_MS, 30000);
  // Un elemento a la vez: los tres colores coinciden.
  [0, 1, 2, 3, 4].forEach((index) => {
    const colors = core.getElementFlowColors(index * 4000 + 1500);
    assert.deepEqual([...colors.primary], rgb(index));
    assert.deepEqual([...colors.secondary], rgb(index));
    assert.deepEqual([...colors.tertiary], rgb(index));
  });
  // El último segundo de cada elemento mezcla con el siguiente (menos el agua).
  assert.deepEqual([...core.getElementFlowColors(3500).primary], [...core.mixElementColor(0.5)]);
  assert.deepEqual([...core.getElementFlowColors(19500).primary], rgb(4));
  // Combinación: tres tonos distintos entre sí que arrancan en el agua.
  const combinedStart = core.getElementFlowColors(20000);
  assert.deepEqual([...combinedStart.primary], rgb(4));
  assert.notDeepEqual([...combinedStart.secondary], [...combinedStart.primary]);
  assert.notDeepEqual([...combinedStart.tertiary], [...combinedStart.secondary]);
  const combinedMid = core.getElementFlowColors(25000);
  assert.notDeepEqual([...combinedMid.primary], [...combinedMid.secondary]);
  // La secuencia es periódica.
  assert.deepEqual([...core.getElementFlowColors(30000 + 1500).primary], rgb(0));
});

test('getClockTickEvents detecta cambios de segundo, minuto y hora y no dispara sin lectura previa', () => {
  const at = (h, m, s, ms = 0) => new Date(2026, 0, 5, h, m, s, ms);
  assert.deepEqual({ ...core.getClockTickEvents(null, at(10, 0, 0)) }, { second: false, minute: false, hour: false });
  assert.deepEqual({ ...core.getClockTickEvents(at(10, 5, 7, 100), at(10, 5, 7, 900)) }, { second: false, minute: false, hour: false });
  assert.deepEqual({ ...core.getClockTickEvents(at(10, 5, 7), at(10, 5, 8)) }, { second: true, minute: false, hour: false });
  assert.deepEqual({ ...core.getClockTickEvents(at(10, 5, 59), at(10, 6, 0)) }, { second: true, minute: true, hour: false });
  assert.deepEqual({ ...core.getClockTickEvents(at(10, 59, 59), at(11, 0, 0)) }, { second: true, minute: true, hour: true });
  // Mismo minuto y hora pero otro día (pestaña oculta más de 24 h).
  const nextDay = new Date(2026, 0, 6, 10, 5, 7);
  assert.deepEqual({ ...core.getClockTickEvents(at(10, 5, 7), nextDay) }, { second: true, minute: true, hour: true });
});

test('getConstellationReveal dibuja las líneas una tras otra y enciende las estrellas al llegar', () => {
  const sign = core.ZODIAC_CONSTELLATIONS[0]; // Aries: 4 estrellas y 3 líneas
  const none = core.getConstellationReveal(sign, 0);
  assert.deepEqual([...none.segments], [0, 0, 0]);
  assert.deepEqual([...none.stars], [0, 0, 0, 0]);

  const half = core.getConstellationReveal(sign, 0.5); // 1,5 líneas
  assert.deepEqual([...half.segments], [1, 0.5, 0]);
  assert.equal(half.stars[0], 1);
  assert.equal(half.stars[1], 1);
  assert.equal(half.stars[2], 0.5);
  assert.equal(half.stars[3], 0);

  const full = core.getConstellationReveal(sign, 1);
  assert.deepEqual([...full.segments], [1, 1, 1]);
  assert.deepEqual([...full.stars], [1, 1, 1, 1]);
  // Fuera de rango se acota.
  assert.deepEqual([...core.getConstellationReveal(sign, 5).segments], [1, 1, 1]);
  assert.deepEqual([...core.getConstellationReveal(sign, -1).segments], [0, 0, 0]);
});

test('getTideStrength sube y baja suavemente y es cero fuera de la ventana', () => {
  assert.equal(core.getTideStrength(-10, 4000), 0);
  assert.equal(core.getTideStrength(0, 4000), 0);
  assert.equal(core.getTideStrength(4000, 4000), 0);
  assert.equal(core.getTideStrength(9000, 4000), 0);
  assert.equal(core.getTideStrength(2000, 4000), 1);
  assert.ok(core.getTideStrength(1000, 4000) > 0 && core.getTideStrength(1000, 4000) < 1);
  assert.ok(Math.abs(core.getTideStrength(1000, 4000) - core.getTideStrength(3000, 4000)) < 1e-9);
});

test('isTapGesture solo acepta toques cortos y casi sin desplazamiento', () => {
  assert.equal(core.isTapGesture(0, 0, 120), true);
  assert.equal(core.isTapGesture(6, -6, 300), true);
  assert.equal(core.isTapGesture(core.TAP_MAX_MOVE_PX, 0, core.TAP_MAX_MS), true);
  assert.equal(core.isTapGesture(core.TAP_MAX_MOVE_PX + 1, 0, 100), false);
  assert.equal(core.isTapGesture(0, 0, core.TAP_MAX_MS + 1), false);
  assert.equal(core.isTapGesture(0, 0, -5), false);
});

test('getStormPlan escala con el área de la ventana y respeta mínimo y máximo', () => {
  const phone = core.getStormPlan(390 * 844);
  const laptop = core.getStormPlan(1280 * 720);
  const desktop = core.getStormPlan(2560 * 1440);
  assert.equal(phone.count, 18);
  assert.ok(laptop.count > phone.count && laptop.count < desktop.count);
  assert.equal(desktop.count, 44);
  assert.equal(phone.windowMs, core.STORM_WINDOW_MS);
  for (const invalid of [0, -10, NaN, undefined, Infinity * 0]) {
    assert.equal(core.getStormPlan(invalid).count, 18, String(invalid));
  }
  assert.ok(core.MAX_ACTIVE_ASTEROIDS < desktop.count);
});

test('getStormSpawnDelays reparte los asteroides de forma creciente dentro de la ventana', () => {
  for (const random of [() => 0, () => 0.5, () => 0.999]) {
    const delays = core.getStormSpawnDelays(30, 4000, random);
    assert.equal(delays.length, 30);
    assert.deepEqual([...delays], [...delays].sort((a, b) => a - b));
    assert.ok(delays[0] >= 0);
    assert.ok(delays[delays.length - 1] < 4000);
  }
  assert.deepEqual([...core.getStormSpawnDelays(0, 4000)], []);
  assert.deepEqual([...core.getStormSpawnDelays(5, 4000, () => 0.5)], [320, 1120, 1920, 2720, 3520]);
});

test('getDebrisSpawnChance conserva la calidad con pocos asteroides y la reduce con carga', () => {
  const base = { asteroids: 6, debris: 0, frameSeconds: 0.016 };
  assert.equal(core.getDebrisSpawnChance(base), 0.45);
  assert.equal(core.getDebrisSpawnChance({ ...base, asteroids: 14 }), 0.45);
  const crowded = core.getDebrisSpawnChance({ ...base, asteroids: 24 });
  assert.ok(crowded < 0.45 && crowded > 0);
  // El total de restos por frame no crece al sumar asteroides por encima del umbral.
  assert.ok(Math.abs(crowded * 24 - 0.45 * 14) < 1e-9);
  assert.ok(core.getDebrisSpawnChance({ ...base, debris: core.MAX_DEBRIS / 2 }) < 0.45);
  assert.equal(core.getDebrisSpawnChance({ ...base, debris: core.MAX_DEBRIS }), 0);
  assert.equal(core.getDebrisSpawnChance({ ...base, debris: core.MAX_DEBRIS * 3 }), 0);
  assert.equal(core.getDebrisSpawnChance({ ...base, frameSeconds: 0.06 }), 0.225);
});

test('getShockwaveRadius crece con el progreso y el anillo llega a las esquinas', () => {
  const radius = progress => core.getShockwaveRadius(progress, 1920, 1080);
  assert.ok(radius(0) > 0 && radius(0) < 30);
  assert.ok(radius(0.25) < radius(0.5) && radius(0.5) < radius(1));
  assert.equal(radius(-1), radius(0));
  assert.equal(radius(7), radius(1));
  for (const [width, height] of [[1920, 1080], [390, 844], [844, 390], [1024, 1024], [3440, 1440]]) {
    const halfDiagonal = Math.hypot(width, height) / 2;
    assert.ok(core.getShockwaveRadius(1, width, height) > halfDiagonal, `${width}x${height}`);
  }
  assert.equal(core.getShockwaveRadius(0.5, 800, 600), core.getShockwaveRadius(0.5, 600, 800));
});

test('getShockwaveImpulse empuja justo en el frente, un poco detrás y nada fuera de la banda', () => {
  const band = core.SHOCKWAVE_BAND_PX;
  const impulse = (distance, progress = 0) => core.getShockwaveImpulse(distance, 500, band, progress);
  assert.equal(impulse(500), 1);
  assert.ok(impulse(500 - band / 2) > 0 && impulse(500 - band / 2) < 1);
  assert.equal(impulse(500 - band - 1), 0);
  assert.equal(impulse(500 - band), 0);
  assert.ok(impulse(500 + band * 0.1) > 0);
  assert.equal(impulse(500 + band * 0.25 + 1), 0);
  assert.equal(impulse(100), 0);
  assert.equal(impulse(2000), 0);
  assert.ok(impulse(500, 0.5) < impulse(500, 0));
  assert.equal(impulse(500, 1), 0);
});
