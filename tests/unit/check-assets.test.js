import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { analyzeAssets } from '../../scripts/check-assets.mjs';

const REPO_ROOT = fileURLToPath(new URL('../..', import.meta.url));

const INDEX_HTML = `<!doctype html><html><head>
<meta property="og:url" content="https://example.github.io/demo/">
<meta property="og:image" content="https://example.github.io/demo/og-image.png">
<link rel="icon" href="icons/favicon.svg">
<link rel="manifest" href="manifest.webmanifest">
<link rel="preconnect" href="https://fonts.example.com">
<script src="js/app.js"></script>
<link rel="stylesheet" href="styles.css">
</head><body><a href="https://example.com">externo</a></body></html>`;

const SW = `const CACHE_VERSION = 'v1';
const APP_SHELL = [
    './index.html',
    './styles.css',
    './js/app.js',
    './manifest.webmanifest',
    './icons/favicon.svg',
    './icons/icon-192.png'
];`;

const WORKFLOW = `jobs:
  deploy:
    steps:
      - name: Preparar el sitio estático
        run: |
          mkdir -p _site
          cp -r index.html styles.css js icons manifest.webmanifest sw.js og-image.png _site/
`;

const BASE_FILES = {
  'index.html': INDEX_HTML,
  'styles.css': "body { background: url('data:image/png;base64,AAAA'); }",
  'js/app.js': '// app',
  'manifest.webmanifest': JSON.stringify({ icons: [{ src: 'icons/icon-192.png', sizes: '192x192' }] }),
  'sw.js': SW,
  'icons/favicon.svg': '<svg/>',
  'icons/icon-192.png': 'png',
  'og-image.png': 'png',
  '.github/workflows/ci.yml': WORKFLOW,
};

// Crea un sitio mínimo y coherente en un directorio temporal, con modificaciones opcionales.
// Un valor null elimina el archivo base.
function createSite(overrides = {}) {
  const root = mkdtempSync(join(tmpdir(), 'check-assets-'));
  const files = { ...BASE_FILES, ...overrides };
  for (const [name, content] of Object.entries(files)) {
    if (content === null) continue;
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), content);
  }
  return root;
}

function analyze(overrides) {
  const root = createSite(overrides);
  try {
    return analyzeAssets(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test('el repositorio real tiene referencias, precaché y publicación coherentes', () => {
  const { errors } = analyzeAssets(REPO_ROOT);
  assert.deepEqual(errors, []);
});

test('un sitio coherente no produce errores ni avisos y extrae las listas esperadas', () => {
  const { errors, warnings, assets } = analyze();
  assert.deepEqual(errors, []);
  assert.deepEqual(warnings, []);
  assert.deepEqual(assets.runtime, [
    'icons/favicon.svg', 'icons/icon-192.png', 'js/app.js', 'manifest.webmanifest', 'styles.css',
  ]);
  assert.deepEqual(assets.metaImages, ['og-image.png']);
  assert.equal(assets.precache.includes('index.html'), true);
  assert.deepEqual(assets.published, ['icons', 'index.html', 'js', 'manifest.webmanifest', 'og-image.png', 'styles.css', 'sw.js']);
});

test('un asset nuevo en index.html sin APP_SHELL ni workflow hace fallar la validación', () => {
  const { errors } = analyze({
    'index.html': INDEX_HTML.replace('<script src="js/app.js"></script>', '<script src="js/app.js"></script><script src="extra.js"></script>'),
    'extra.js': '// nuevo',
  });
  assert.equal(errors.some((e) => e.includes('"extra.js"') && e.includes('falta en APP_SHELL')), true, errors.join('\n'));
  assert.equal(errors.some((e) => e.includes('"extra.js"') && e.includes('no se publica')), true, errors.join('\n'));
});

test('un archivo nuevo en una carpeta publicada sin precachear hace fallar la validación', () => {
  const { errors } = analyze({ 'js/nuevo.js': '// nuevo' });
  assert.equal(errors.some((e) => e.includes('"js/nuevo.js"') && e.includes('falta en APP_SHELL')), true, errors.join('\n'));
});

test('un icono del manifiesto ausente de APP_SHELL o del workflow hace fallar la validación', () => {
  const manifest = JSON.stringify({ icons: [
    { src: 'icons/icon-192.png', sizes: '192x192' },
    { src: 'img/icon-512.png', sizes: '512x512' },
  ] });
  const { errors } = analyze({ 'manifest.webmanifest': manifest, 'img/icon-512.png': 'png' });
  assert.equal(errors.some((e) => e.includes('"img/icon-512.png"') && e.includes('falta en APP_SHELL')), true, errors.join('\n'));
  assert.equal(errors.some((e) => e.includes('"img/icon-512.png"') && e.includes('no se publica')), true, errors.join('\n'));
});

test('un asset referenciado pero inexistente hace fallar la validación', () => {
  const { errors } = analyze({ 'icons/favicon.svg': null });
  assert.equal(errors.some((e) => e.includes('"icons/favicon.svg"') && e.includes('no existe')), true, errors.join('\n'));
});

test('una entrada de APP_SHELL inexistente o duplicada hace fallar la validación', () => {
  const { errors } = analyze({
    'sw.js': SW.replace("'./js/app.js',", "'./js/app.js',\n    './js/fantasma.js',\n    './styles.css',"),
  });
  assert.equal(errors.some((e) => e.includes('"js/fantasma.js"') && e.includes('no existe')), true, errors.join('\n'));
  assert.equal(errors.some((e) => e.includes('"styles.css"') && e.includes('duplicado')), true, errors.join('\n'));
});

test('APP_SHELL debe incluir index.html', () => {
  const { errors } = analyze({ 'sw.js': SW.replace("    './index.html',\n", '') });
  assert.equal(errors.some((e) => e.includes('debe incluir "index.html"')), true, errors.join('\n'));
});

test('el workflow debe publicar los archivos usados y no copiar rutas inexistentes', () => {
  const { errors } = analyze({
    '.github/workflows/ci.yml': WORKFLOW.replace(' og-image.png', ' og-imagen.png').replace(' sw.js', ''),
  });
  assert.equal(errors.some((e) => e.includes('"og-image.png"') && e.includes('no se publica')), true, errors.join('\n'));
  assert.equal(errors.some((e) => e.includes('"sw.js"') && e.includes('no se publica')), true, errors.join('\n'));
  assert.equal(errors.some((e) => e.includes('"og-imagen.png"') && e.includes('no existe')), true, errors.join('\n'));
});

test('falla si sw.js no tiene la línea CACHE_VERSION que sella el despliegue', () => {
  const { errors } = analyze({ 'sw.js': SW.replace("const CACHE_VERSION = 'v1';\n", '') });
  assert.equal(errors.some((e) => e.includes('CACHE_VERSION')), true, errors.join('\n'));
});

test('falla si no se encuentra APP_SHELL o el cp del workflow', () => {
  const noShell = analyze({ 'sw.js': '// sin lista' });
  assert.equal(noShell.errors.some((e) => e.includes('APP_SHELL')), true);
  const noCopy = analyze({ '.github/workflows/ci.yml': 'jobs: {}\n' });
  assert.equal(noCopy.errors.some((e) => e.includes('cp ... _site/')), true);
});

test('las rutas absolutas y las url() locales de los estilos se validan', () => {
  const absolute = analyze({ 'index.html': INDEX_HTML.replace('href="icons/favicon.svg"', 'href="/icons/favicon.svg"') });
  assert.equal(absolute.errors.some((e) => e.includes('ruta absoluta')), true, absolute.errors.join('\n'));

  const css = analyze({ 'styles.css': "@font-face { src: url('fonts/inter.woff2'); }" });
  assert.equal(css.errors.some((e) => e.includes('"fonts/inter.woff2"') && e.includes('no existe')), true, css.errors.join('\n'));
});

test('las referencias externas, data: y anclas se ignoran', () => {
  const { errors, assets } = analyze({
    'styles.css': "a { background: url(https://cdn.example.com/x.png), url('data:image/svg+xml;utf8,<svg/>'); }",
  });
  assert.deepEqual(errors, []);
  assert.equal(assets.runtime.some((path) => path.includes('cdn.example.com')), false);
});

test('una entrada de APP_SHELL sin referencias genera un aviso pero no falla', () => {
  const { errors, warnings } = analyze({
    'sw.js': SW.replace("'./styles.css',", "'./styles.css',\n    './icons/extra.svg',"),
    'icons/extra.svg': '<svg/>',
  });
  assert.deepEqual(errors, []);
  assert.equal(warnings.some((w) => w.includes('"icons/extra.svg"')), true);
});
