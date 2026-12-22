// Verifica que los assets publicados sean coherentes entre las cuatro listas que
// deben mantenerse sincronizadas: index.html (+ styles.css), manifest.webmanifest,
// APP_SHELL de sw.js y la lista `cp` del workflow de GitHub Pages.
//
// Uso: node scripts/check-assets.mjs        (sale con código 1 si hay incoherencias)
// También se importa desde las pruebas (`analyzeAssets`) para reutilizar el análisis.
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { posix, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const DEFAULT_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const HTML_FILE = 'index.html';
const MANIFEST_FILE = 'manifest.webmanifest';
const SERVICE_WORKER_FILE = 'sw.js';
const WORKFLOW_FILE = '.github/workflows/ci.yml';
// Archivos que siempre deben publicarse aunque ninguna lista los nombre explícitamente.
const REQUIRED_PUBLISHED = [HTML_FILE, MANIFEST_FILE, SERVICE_WORKER_FILE];

const unique = (items) => [...new Set(items)];
const read = (root, file) => readFileSync(resolve(root, file), 'utf8');

function isLocalReference(value) {
  if (!value) return false;
  if (value.startsWith('#') || value.startsWith('//')) return false;
  return !/^[a-z][a-z0-9+.-]*:/i.test(value);
}

// Convierte una referencia relativa a una ruta normalizada respecto a la raíz del sitio.
// Devuelve null si no es local (URL externa, data:, ancla) y lanza si sale de la raíz.
function toSitePath(reference, fromDir = '') {
  if (!isLocalReference(reference)) return null;
  const clean = reference.split('#')[0].split('?')[0];
  if (!clean) return null;
  if (clean.startsWith('/')) {
    throw new Error(`ruta absoluta "${reference}" (rompe el despliegue en un subdirectorio de GitHub Pages)`);
  }
  const normalized = posix.normalize(posix.join(fromDir, clean));
  if (normalized.startsWith('..')) {
    throw new Error(`la ruta "${reference}" sale de la raíz del sitio`);
  }
  return normalized === '.' ? HTML_FILE : normalized.replace(/\/$/, '') || HTML_FILE;
}

function extractHtmlAssets(html) {
  const assets = [];
  const tagPattern = /<(script|link|img|source|video|audio|iframe)\b[^>]*>/gi;
  for (const [tag, name] of html.matchAll(tagPattern)) {
    const attribute = name.toLowerCase() === 'link' ? 'href' : 'src';
    const value = new RegExp(`\\s${attribute}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i').exec(tag);
    if (!value) continue;
    const rel = /\srel\s*=\s*("([^"]*)"|'([^']*)')/i.exec(tag);
    assets.push({
      tag: name.toLowerCase(),
      rel: rel ? (rel[2] ?? rel[3]).toLowerCase() : '',
      value: value[2] ?? value[3]
    });
  }
  return assets;
}

function extractMetaImages(html) {
  const images = [];
  for (const [tag] of html.matchAll(/<meta\b[^>]*>/gi)) {
    const key = /\s(?:property|name)\s*=\s*"([^"]*)"/i.exec(tag);
    if (!key || !/^(og:image|twitter:image)$/i.test(key[1])) continue;
    const content = /\scontent\s*=\s*"([^"]*)"/i.exec(tag);
    if (content) images.push(content[1]);
  }
  return images;
}

function extractSiteBase(html) {
  const tag = html.match(/<meta\b[^>]*property\s*=\s*"og:url"[^>]*>/i);
  const content = tag && /\scontent\s*=\s*"([^"]*)"/i.exec(tag[0]);
  return content ? content[1].replace(/\/?$/, '/') : null;
}

function extractCssUrls(css) {
  const urls = [];
  for (const [, , value] of css.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)) {
    if (isLocalReference(value.trim())) urls.push(value.trim());
  }
  for (const [, value] of css.matchAll(/@import\s+(?:url\()?\s*['"]([^'"]+)['"]/gi)) {
    if (isLocalReference(value)) urls.push(value);
  }
  return urls;
}

function extractManifestAssets(manifest) {
  const sources = [];
  const collect = (list) => {
    if (Array.isArray(list)) for (const item of list) if (item && item.src) sources.push(item.src);
  };
  collect(manifest.icons);
  collect(manifest.screenshots);
  if (Array.isArray(manifest.shortcuts)) for (const shortcut of manifest.shortcuts) collect(shortcut.icons);
  return sources;
}

function extractAppShell(source) {
  const block = /const\s+APP_SHELL\s*=\s*\[([\s\S]*?)\]/.exec(source);
  if (!block) return null;
  return [...block[1].matchAll(/(['"`])([^'"`]*)\1/g)].map((match) => match[2]);
}

// Lista las rutas que copia el workflow a `_site/` (todas las órdenes `cp ... _site/`).
function extractPublishedPaths(workflow) {
  const commands = [...workflow.matchAll(/^\s*(?:-\s*)?cp\s+(?:-\S+\s+)*(.+?)\s+_site\/?\s*$/gm)];
  if (commands.length === 0) return null;
  return commands.flatMap((match) => match[1].split(/\s+/).map((entry) => entry.replace(/\/+$/, '')).filter(Boolean));
}

function listFiles(root, directory) {
  const result = [];
  for (const entry of readdirSync(resolve(root, directory), { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const relative = posix.join(directory, entry.name);
    if (entry.isDirectory()) result.push(...listFiles(root, relative));
    else result.push(relative);
  }
  return result;
}

export function analyzeAssets(rootDir = DEFAULT_ROOT) {
  const root = resolve(rootDir);
  const errors = [];
  const warnings = [];
  const safePath = (reference, fromDir, origin) => {
    try {
      return toSitePath(reference, fromDir);
    } catch (error) {
      errors.push(`${origin}: ${error.message}.`);
      return null;
    }
  };
  const fileExists = (path) => {
    const target = resolve(root, path);
    return (target === root || target.startsWith(root + sep)) && existsSync(target) && statSync(target).isFile();
  };

  // runtime: lo que la página necesita para funcionar; mapa ruta -> orígenes que la referencian.
  const runtime = new Map();
  const addRuntime = (path, origin) => {
    if (!path) return;
    runtime.set(path, unique([...(runtime.get(path) || []), origin]));
  };
  const metaImages = [];

  const html = read(root, HTML_FILE);
  const stylesheets = [];
  for (const asset of extractHtmlAssets(html)) {
    if (asset.tag === 'link' && asset.rel.split(/\s+/).includes('preconnect')) continue;
    const path = safePath(asset.value, '', `${HTML_FILE} (<${asset.tag}> "${asset.value}")`);
    addRuntime(path, HTML_FILE);
    if (path && asset.tag === 'link' && asset.rel.split(/\s+/).includes('stylesheet')) stylesheets.push(path);
  }

  const siteBase = extractSiteBase(html);
  for (const image of extractMetaImages(html)) {
    if (siteBase && image.startsWith(siteBase)) {
      metaImages.push(safePath(image.slice(siteBase.length), '', `${HTML_FILE} (meta imagen social)`));
    } else if (isLocalReference(image)) {
      metaImages.push(safePath(image, '', `${HTML_FILE} (meta imagen social)`));
    }
  }

  for (const stylesheet of unique(stylesheets)) {
    if (!fileExists(stylesheet)) continue;
    for (const url of extractCssUrls(read(root, stylesheet))) {
      addRuntime(safePath(url, posix.dirname(stylesheet), `${stylesheet} (url "${url}")`), stylesheet);
    }
  }

  if (fileExists(MANIFEST_FILE)) {
    try {
      const manifest = JSON.parse(read(root, MANIFEST_FILE));
      for (const src of extractManifestAssets(manifest)) {
        addRuntime(safePath(src, '', `${MANIFEST_FILE} (icono "${src}")`), MANIFEST_FILE);
      }
    } catch (error) {
      errors.push(`${MANIFEST_FILE}: JSON no válido (${error.message}).`);
    }
  } else {
    errors.push(`${MANIFEST_FILE}: no existe.`);
  }

  let precache = [];
  if (fileExists(SERVICE_WORKER_FILE)) {
    const swSource = read(root, SERVICE_WORKER_FILE);
    if (!/^const CACHE_VERSION = '[^']*';/m.test(swSource)) {
      errors.push(`${SERVICE_WORKER_FILE}: falta la línea "const CACHE_VERSION = '...';" que el despliegue sustituye por el SHA del commit.`);
    }
    const entries = extractAppShell(swSource);
    if (entries === null) {
      errors.push(`${SERVICE_WORKER_FILE}: no se encontró la lista APP_SHELL.`);
    } else {
      precache = entries
        .map((entry) => safePath(entry, '', `${SERVICE_WORKER_FILE} (APP_SHELL "${entry}")`))
        .filter(Boolean);
      const duplicated = precache.filter((path, index) => precache.indexOf(path) !== index);
      for (const path of unique(duplicated)) errors.push(`${SERVICE_WORKER_FILE}: "${path}" está duplicado en APP_SHELL.`);
    }
  } else {
    errors.push(`${SERVICE_WORKER_FILE}: no existe.`);
  }

  let published = [];
  if (existsSync(resolve(root, WORKFLOW_FILE))) {
    const entries = extractPublishedPaths(read(root, WORKFLOW_FILE));
    if (entries === null) {
      errors.push(`${WORKFLOW_FILE}: no se encontró el comando "cp ... _site/" que prepara el sitio.`);
    } else {
      published = entries.map((entry) => safePath(entry, '', `${WORKFLOW_FILE} (cp "${entry}")`)).filter(Boolean);
    }
  } else {
    errors.push(`${WORKFLOW_FILE}: no existe.`);
  }
  const isPublished = (path) => published.some((entry) => path === entry || path.startsWith(`${entry}/`));

  // 1. Todo lo referenciado o listado debe existir.
  const referenced = unique([...runtime.keys(), ...metaImages.filter(Boolean)]);
  for (const path of referenced) {
    if (!fileExists(path)) {
      const origins = runtime.get(path) || ['meta de imagen social'];
      errors.push(`"${path}" está referenciado por ${origins.join(', ')} pero no existe.`);
    }
  }
  for (const path of unique(precache)) {
    if (!fileExists(path)) errors.push(`"${path}" está en APP_SHELL de ${SERVICE_WORKER_FILE} pero no existe.`);
  }
  for (const entry of unique(published)) {
    if (!existsSync(resolve(root, entry))) errors.push(`"${entry}" está en el cp del workflow pero no existe.`);
  }

  // 2. Todo lo que la página necesita debe estar precacheado para funcionar sin conexión.
  if (precache.length > 0 && !precache.includes(HTML_FILE)) {
    errors.push(`APP_SHELL de ${SERVICE_WORKER_FILE} debe incluir "${HTML_FILE}".`);
  }
  for (const [path, origins] of runtime) {
    if (precache.length > 0 && !precache.includes(path)) {
      errors.push(`"${path}" (usado por ${origins.join(', ')}) falta en APP_SHELL de ${SERVICE_WORKER_FILE}.`);
    }
  }

  // 3. Todo lo necesario debe publicarse con el workflow de GitHub Pages.
  if (published.length > 0) {
    const mustPublish = unique([...REQUIRED_PUBLISHED, ...runtime.keys(), ...precache, ...metaImages.filter(Boolean)]);
    for (const path of mustPublish) {
      if (!isPublished(path)) errors.push(`"${path}" no se publica: falta en el "cp ... _site/" de ${WORKFLOW_FILE}.`);
    }

    // 4. Los archivos de carpetas publicadas deben precachearse para no quedar sin conexión.
    for (const entry of unique(published)) {
      const target = resolve(root, entry);
      if (!existsSync(target) || !statSync(target).isDirectory()) continue;
      for (const file of listFiles(root, entry)) {
        if (precache.length > 0 && !precache.includes(file)) {
          errors.push(`"${file}" se publica con la carpeta "${entry}/" pero falta en APP_SHELL de ${SERVICE_WORKER_FILE}.`);
        }
      }
    }
  }

  // Avisos no bloqueantes: entradas precacheadas que ninguna página referencia.
  for (const path of unique(precache)) {
    if (path !== HTML_FILE && !runtime.has(path)) {
      warnings.push(`"${path}" está en APP_SHELL pero no lo referencian index.html, el manifiesto ni los estilos.`);
    }
  }

  return {
    errors: unique(errors),
    warnings: unique(warnings),
    assets: {
      runtime: [...runtime.keys()].sort(),
      metaImages: unique(metaImages.filter(Boolean)).sort(),
      precache: unique(precache).sort(),
      published: unique(published).sort()
    }
  };
}

function main() {
  const { errors, warnings, assets } = analyzeAssets();
  for (const warning of warnings) console.warn(`Aviso: ${warning}`);
  if (errors.length > 0) {
    console.error(`Coherencia de assets: ${errors.length} problema(s) encontrados.`);
    for (const error of errors) console.error(`  ✖ ${error}`);
    process.exitCode = 1;
    return;
  }
  console.log(
    `Coherencia de assets correcta: ${assets.runtime.length} referenciados, `
    + `${assets.precache.length} precacheados y ${assets.published.length} rutas publicadas.`
  );
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) main();
