import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const readSource = (name) => readFileSync(
  fileURLToPath(new URL(`../../js/${name}`, import.meta.url)),
  'utf8',
);

function loadPreferences() {
  const sandbox = {};
  vm.runInNewContext(readSource('clock-core.js'), sandbox, { filename: 'clock-core.js' });
  vm.runInNewContext(readSource('preferences.js'), sandbox, { filename: 'preferences.js' });
  return sandbox.ClockPreferences;
}

const preferences = loadPreferences();
const KEY = 'reloj-preferencias-v1';

function createStorage(initial = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key) => (data.has(key) ? data.get(key) : null),
    setItem: (key, value) => { data.set(key, String(value)); },
    removeItem: (key) => { data.delete(key); },
  };
}

test('mantiene la clave de almacenamiento y las claves booleanas existentes', () => {
  assert.equal(preferences.STORAGE_KEY, KEY);
  assert.deepEqual(
    [...preferences.BOOLEAN_KEYS],
    ['is3DActive', 'etherActive', 'sweepMode', 'lumeActive', 'autoAsteroids',
      'minuteFlash', 'secondPulse', 'centerWaves', 'orbitComet',
      'glassGlare', 'constellationReveal', 'etherTide', 'eclipse',
      'layerUnfold', 'asteroidStorm', 'shockwave'],
  );
  assert.deepEqual([...preferences.EFFECT_KEYS], [
    'minuteFlash', 'secondPulse', 'centerWaves', 'orbitComet',
    'glassGlare', 'constellationReveal', 'etherTide', 'eclipse',
    'layerUnfold', 'asteroidStorm', 'shockwave',
  ]);
});

test('los valores por defecto activan efectos salvo con movimiento reducido y el lume parte apagado', () => {
  assert.deepEqual({ ...preferences.getDefaultToggles(false) }, {
    is3DActive: true, etherActive: true, sweepMode: true, lumeActive: false, autoAsteroids: true,
    minuteFlash: true, secondPulse: true, centerWaves: true, orbitComet: true,
    glassGlare: true, constellationReveal: true, etherTide: true, eclipse: true,
    layerUnfold: true, asteroidStorm: true, shockwave: true,
  });
  assert.deepEqual({ ...preferences.getDefaultToggles(true) }, {
    is3DActive: false, etherActive: false, sweepMode: false, lumeActive: false, autoAsteroids: false,
    minuteFlash: false, secondPulse: false, centerWaves: false, orbitComet: false,
    glassGlare: false, constellationReveal: false, etherTide: false, eclipse: false,
    layerUnfold: false, asteroidStorm: false, shockwave: false,
  });
});

test('en dispositivos táctiles solo parte apagada la onda expansiva', () => {
  const compact = { ...preferences.getDefaultToggles(false, true) };
  assert.equal(compact.shockwave, false);
  assert.equal(compact.layerUnfold, true);
  assert.equal(compact.asteroidStorm, true);
  assert.equal(compact.minuteFlash, true);
  const stored = preferences.parsePreferences('{"shockwave":true}');
  assert.equal(preferences.resolveToggles(stored, false, true).shockwave, true);
  assert.equal(preferences.resolveToggles(preferences.parsePreferences(null), false, true).shockwave, false);
});

test('parsePreferences ignora de forma segura datos corruptos, desconocidos o de otro tipo', () => {
  const defaults = { hourFormat: '24', dateFormat: 'dmy', theme: 'cian' };
  for (const raw of [null, undefined, '', '{no es json', '[]', '42', 'null', '"texto"', true, []]) {
    assert.deepEqual({ ...preferences.parsePreferences(raw) }, defaults, String(raw));
  }
  assert.deepEqual(
    { ...preferences.parsePreferences('{"theme":"violeta","hourFormat":"99","lumeActive":"si","otraClave":1}') },
    defaults,
  );
});

test('parsePreferences acepta preferencias antiguas sin tema ni formato horario', () => {
  const parsed = preferences.parsePreferences(JSON.stringify({
    is3DActive: true, etherActive: false, sweepMode: true, lumeActive: true, autoAsteroids: false,
  }));
  assert.equal(parsed.theme, 'cian');
  assert.equal(parsed.hourFormat, '24');
  assert.equal(parsed.dateFormat, 'dmy');
  assert.equal(parsed.etherActive, false);
  assert.equal(parsed.lumeActive, true);
  assert.equal('sweepMode' in parsed, true);
});

test('parsePreferences conserva tema, formato horario y formato de fecha válidos', () => {
  const parsed = preferences.parsePreferences('{"theme":"esmeralda","hourFormat":"12","dateFormat":"iso"}');
  assert.equal(parsed.theme, 'esmeralda');
  assert.equal(parsed.hourFormat, '12');
  assert.equal(parsed.dateFormat, 'iso');
});

test('resolveToggles aplica los valores guardados y completa el resto con los de por defecto', () => {
  const stored = preferences.parsePreferences('{"etherActive":false,"lumeActive":true}');
  assert.deepEqual({ ...preferences.resolveToggles(stored, false) }, {
    is3DActive: true, etherActive: false, sweepMode: true, lumeActive: true, autoAsteroids: true,
    minuteFlash: true, secondPulse: true, centerWaves: true, orbitComet: true,
    glassGlare: true, constellationReveal: true, etherTide: true, eclipse: true,
    layerUnfold: true, asteroidStorm: true, shockwave: true,
  });
  assert.deepEqual({ ...preferences.resolveToggles(stored, true) }, {
    is3DActive: false, etherActive: false, sweepMode: false, lumeActive: true, autoAsteroids: false,
    minuteFlash: false, secondPulse: false, centerWaves: false, orbitComet: false,
    glassGlare: false, constellationReveal: false, etherTide: false, eclipse: false,
    layerUnfold: false, asteroidStorm: false, shockwave: false,
  });
});

test('write y read hacen un viaje de ida y vuelta y descartan claves desconocidas', () => {
  const storage = createStorage();
  const ok = preferences.writePreferences({
    is3DActive: false,
    etherActive: true,
    sweepMode: false,
    lumeActive: true,
    autoAsteroids: false,
    hourFormat: '12',
    dateFormat: 'dmy-dash',
    theme: 'oro',
    intrusa: 'x',
  }, storage);
  assert.equal(ok, true);
  const raw = JSON.parse(storage.getItem(KEY));
  assert.equal('intrusa' in raw, false);
  assert.deepEqual({ ...preferences.readPreferences(storage) }, {
    hourFormat: '12',
    dateFormat: 'dmy-dash',
    theme: 'oro',
    is3DActive: false,
    etherActive: true,
    sweepMode: false,
    lumeActive: true,
    autoAsteroids: false,
  });
});

test('clearPreferences restablece los valores por defecto', () => {
  const storage = createStorage({ [KEY]: '{"theme":"oro","hourFormat":"12","lumeActive":true}' });
  assert.equal(preferences.readPreferences(storage).theme, 'oro');
  assert.equal(preferences.clearPreferences(storage), true);
  assert.equal(storage.getItem(KEY), null);
  assert.deepEqual({ ...preferences.readPreferences(storage) }, { hourFormat: '24', dateFormat: 'dmy', theme: 'cian' });
});

test('sin almacenamiento disponible o si falla, devuelve valores por defecto sin lanzar', () => {
  const broken = {
    getItem() { throw new Error('bloqueado'); },
    setItem() { throw new Error('cuota'); },
    removeItem() { throw new Error('bloqueado'); },
  };
  assert.deepEqual({ ...preferences.readPreferences(broken) }, { hourFormat: '24', dateFormat: 'dmy', theme: 'cian' });
  assert.equal(preferences.writePreferences({ theme: 'oro' }, broken), false);
  assert.equal(preferences.clearPreferences(broken), false);
  assert.equal(preferences.writePreferences({ theme: 'oro' }, null), false);
  assert.equal(preferences.clearPreferences(null), false);
  assert.deepEqual({ ...preferences.readPreferences(null) }, { hourFormat: '24', dateFormat: 'dmy', theme: 'cian' });
});
