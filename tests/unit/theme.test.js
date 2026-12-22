import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const read = (name) => readFileSync(fileURLToPath(new URL(`../../js/${name}`, import.meta.url)), 'utf8');

function loadTheme(tokens = {}) {
  const meta = { content: null, setAttribute(name, value) { this.content = value; } };
  const documentElement = { dataset: {} };
  const sandbox = {
    document: {
      documentElement,
      querySelector: (selector) => (selector === 'meta[name="theme-color"]' ? meta : null),
    },
    getComputedStyle: () => ({ getPropertyValue: (name) => tokens[name] ?? '' }),
  };
  vm.runInNewContext(read('clock-core.js'), sandbox, { filename: 'clock-core.js' });
  vm.runInNewContext(read('theme.js'), sandbox, { filename: 'theme.js' });
  return { theme: sandbox.ClockTheme, core: sandbox.ClockCore, meta, documentElement };
}

test('applyThemeAttributes actualiza data-theme y theme-color', () => {
  const { theme, core, meta, documentElement } = loadTheme();
  theme.applyThemeAttributes('oro');
  assert.equal(documentElement.dataset.theme, 'oro');
  assert.equal(meta.content, core.THEMES.oro.themeColor);
  theme.applyThemeAttributes('esmeralda');
  assert.equal(documentElement.dataset.theme, 'esmeralda');
  assert.equal(meta.content, core.THEMES.esmeralda.themeColor);
  theme.applyThemeAttributes('cian');
  assert.equal(documentElement.dataset.theme, 'cian');
  assert.equal(meta.content, core.THEMES.cian.themeColor);
});

test('readThemePalette usa los tokens CSS y valores por defecto si faltan', () => {
  const fallback = loadTheme().theme.readThemePalette();
  assert.equal(fallback.constellation.primary, '0, 242, 255');
  assert.equal(fallback.constellation.secondary, '168, 85, 247');
  assert.equal(fallback.constellation.tertiary, '230, 198, 135');
  assert.equal(fallback.asteroidPalettes.length, 3);
  assert.equal(fallback.asteroidPalettes[2].core, '255, 255, 255');

  const custom = loadTheme({
    '--accent-primary-rgb': ' 1, 2, 3 ',
    '--accent-secondary-rgb': '4, 5, 6',
    '--accent-tertiary-rgb': '7, 8, 9',
  }).theme.readThemePalette();
  assert.deepEqual([...custom.etherColors], ['7, 8, 9', '1, 2, 3', '4, 5, 6']);
  assert.equal(custom.asteroidPalettes[0].trail, '1, 2, 3');
  assert.equal(custom.asteroidPalettes[1].trail, '4, 5, 6');
});

test('readThemePalette acepta un objeto de estilos explícito', () => {
  const { theme } = loadTheme();
  const palette = theme.readThemePalette({ getPropertyValue: (name) => (name === '--accent-primary-rgb' ? '10, 20, 30' : '') });
  assert.equal(palette.constellation.primary, '10, 20, 30');
});

test('buildFlowPalette devuelve la misma forma que readThemePalette con tripletas rgb', () => {
  const { theme } = loadTheme();
  const palette = theme.buildFlowPalette({ primary: [56, 160, 248], secondary: [74, 222, 128], tertiary: [226, 164, 52] });
  assert.equal(palette.constellation.primary, '56, 160, 248');
  assert.equal(palette.constellation.secondary, '74, 222, 128');
  assert.deepEqual([...palette.etherColors], [palette.constellation.tertiary, '56, 160, 248', '74, 222, 128']);
  assert.equal(palette.asteroidPalettes.length, 3);
  for (const entry of palette.asteroidPalettes) {
    assert.match(entry.core, /^\d{1,3}, \d{1,3}, \d{1,3}$/);
    assert.match(entry.trail, /^\d{1,3}, \d{1,3}, \d{1,3}$/);
  }
});

test('createElementFlow emite paletas, marca el elemento actual y se limpia al parar', () => {
  const dataset = {};
  let now = 0;
  let intervalCallback = null;
  let cleared = 0;
  const sandbox = {
    document: { documentElement: { dataset } },
    performance: { now: () => now },
    setInterval: (fn) => { intervalCallback = fn; return 1; },
    clearInterval: () => { cleared += 1; },
  };
  vm.runInNewContext(read('clock-core.js'), sandbox, { filename: 'clock-core.js' });
  vm.runInNewContext(read('theme.js'), sandbox, { filename: 'theme.js' });
  const palettes = [];
  const flow = sandbox.ClockTheme.createElementFlow({ onPalette: (palette) => palettes.push(palette) });
  assert.equal(flow.isRunning(), false);
  flow.start();
  assert.equal(flow.isRunning(), true);
  assert.equal(palettes.length, 1);
  assert.equal(palettes[0].constellation.primary, '74, 222, 128');
  assert.equal(dataset.elementFlow, 'madera');
  flow.start();
  assert.equal(palettes.length, 1);

  now = 5000;
  intervalCallback();
  assert.equal(palettes.length, 2);
  assert.equal(dataset.elementFlow, 'fuego');
  assert.equal(palettes[1].constellation.primary, '251, 85, 60');

  now = 25000;
  intervalCallback();
  assert.equal(dataset.elementFlow, 'combinado');

  flow.stop();
  assert.equal(flow.isRunning(), false);
  assert.equal(cleared, 1);
  assert.equal('elementFlow' in dataset, false);
  flow.stop();
  assert.equal(cleared, 1);
});
