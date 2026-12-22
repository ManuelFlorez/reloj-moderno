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
