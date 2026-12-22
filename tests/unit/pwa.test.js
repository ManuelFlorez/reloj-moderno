import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

function loadPwa() {
  const sandbox = {};
  const source = readFileSync(fileURLToPath(new URL('../../js/pwa.js', import.meta.url)), 'utf8');
  vm.runInNewContext(source, sandbox, { filename: 'pwa.js' });
  return sandbox.ClockPWA;
}

const pwa = loadPwa();
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Version/17.0 Mobile/15E148 Safari/604.1';
const DESKTOP = 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/125.0 Safari/537.36';

const win = ({ standaloneMedia = false, navigatorStandalone, userAgent = DESKTOP, platform = 'Linux x86_64', maxTouchPoints = 0 } = {}) => ({
  matchMedia: (query) => ({ matches: standaloneMedia && query === '(display-mode: standalone)' }),
  navigator: { userAgent, platform, maxTouchPoints, standalone: navigatorStandalone },
});

test('se carga sin DOM y expone solo la API pura', () => {
  assert.equal(typeof pwa.isStandalone, 'function');
  assert.equal(pwa.STANDALONE_SHORTCUTS.includes('pantalla completa'), false);
});

test('isStandalone detecta display-mode y navigator.standalone de iOS', () => {
  assert.equal(pwa.isStandalone(win()), false);
  assert.equal(pwa.isStandalone(win({ standaloneMedia: true })), true);
  assert.equal(pwa.isStandalone(win({ navigatorStandalone: true })), true);
  assert.equal(pwa.isStandalone(win({ navigatorStandalone: false })), false);
  assert.equal(pwa.isStandalone({ navigator: {}, matchMedia() { throw new Error('sin soporte'); } }), false);
  assert.equal(pwa.isStandalone({ navigator: {} }), false);
});

test('isIos reconoce iPhone, iPad e iPadOS como Mac táctil y descarta escritorio', () => {
  assert.equal(pwa.isIos({ userAgent: IPHONE }), true);
  assert.equal(pwa.isIos({ userAgent: 'Mozilla/5.0 (iPad; CPU OS 16_0 like Mac OS X)' }), true);
  assert.equal(pwa.isIos({ userAgent: DESKTOP, platform: 'MacIntel', maxTouchPoints: 5 }), true);
  assert.equal(pwa.isIos({ userAgent: DESKTOP, platform: 'MacIntel', maxTouchPoints: 0 }), false);
  assert.equal(pwa.isIos({ userAgent: DESKTOP }), false);
  assert.equal(pwa.isIos(null), false);
});

test('needsManualInstall solo en iOS fuera del modo standalone', () => {
  assert.equal(pwa.needsManualInstall(win({ userAgent: IPHONE })), true);
  assert.equal(pwa.needsManualInstall(win({ userAgent: IPHONE, navigatorStandalone: true })), false);
  assert.equal(pwa.needsManualInstall(win()), false);
});

test('isUpdateReady exige un worker instalado y una página ya controlada', () => {
  assert.equal(pwa.isUpdateReady({ state: 'installed' }, true), true);
  assert.equal(pwa.isUpdateReady({ state: 'installed' }, false), false);
  assert.equal(pwa.isUpdateReady({ state: 'installing' }, true), false);
  assert.equal(pwa.isUpdateReady(null, true), false);
});
