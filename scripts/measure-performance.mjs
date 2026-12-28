import { chromium } from '@playwright/test';
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const indexPath = path.join(root, 'index.html');

// Uso opcional: node scripts/measure-performance.mjs --json resultados.json [--theme elementos]
// Para comparar variantes: --file otra-copia.html
// --scenario <nombre> mide, en lugar de la inclinación, una animación lanzada con su atajo de
// teclado (ver SCENARIOS): idle, rebuild, unfold, shower, storm, shockwave, hour.
const jsonFlagIndex = process.argv.indexOf('--json');
const jsonPath = jsonFlagIndex !== -1 && process.argv[jsonFlagIndex + 1]
  ? path.resolve(process.argv[jsonFlagIndex + 1])
  : null;
// --theme <id> mide con ese tema guardado en las preferencias (por defecto, el predeterminado).
const themeFlagIndex = process.argv.indexOf('--theme');
const themeId = themeFlagIndex !== -1 ? process.argv[themeFlagIndex + 1] : null;
const fileFlagIndex = process.argv.indexOf('--file');
const targetPath = fileFlagIndex !== -1 && process.argv[fileFlagIndex + 1]
  ? path.resolve(process.argv[fileFlagIndex + 1])
  : indexPath;

// Cada escenario pulsa las teclas indicadas (vistas previas de js/energy.js) y mide
// los frames durante `durationMs`.
const SCENARIOS = {
  idle: { keys: [], durationMs: 3000, label: 'Reposo' },
  rebuild: { keys: ['r'], durationMs: 2600, label: 'Reensamblaje (R)' },
  unfold: { keys: ['d'], durationMs: 2600, label: 'Despliegue de capas (D)' },
  shower: { keys: ['7'], durationMs: 5000, label: 'Lluvia normal (7)' },
  storm: { keys: ['t'], durationMs: 5000, label: 'Tormenta de asteroides (T)' },
  shockwave: { keys: ['o'], durationMs: 2800, label: 'Onda expansiva (O)' },
  hour: { keys: ['2', '8', 't', 'o'], durationMs: 5000, label: 'Hora en punto: destello + marea + tormenta + onda' },
};
const scenarioFlagIndex = process.argv.indexOf('--scenario');
const scenarioName = scenarioFlagIndex !== -1 ? process.argv[scenarioFlagIndex + 1] : null;
const scenario = scenarioName ? SCENARIOS[scenarioName] : null;
if (scenarioName && !scenario) {
  console.error(`Escenario desconocido: ${scenarioName}. Opciones: ${Object.keys(SCENARIOS).join(', ')}`);
  process.exit(1);
}

// --viewport 1920x1080 mide con otra ventana (por defecto 390x844 a 2x, un móvil); con
// --viewport se usa 1x, como un monitor normal.
const viewportFlagIndex = process.argv.indexOf('--viewport');
const viewportMatch = viewportFlagIndex !== -1 ? /^(\d+)x(\d+)$/.exec(process.argv[viewportFlagIndex + 1] || '') : null;
if (viewportFlagIndex !== -1 && !viewportMatch) {
  console.error('Usa --viewport ANCHOxALTO, por ejemplo --viewport 1920x1080');
  process.exit(1);
}
const VIEWPORT = viewportMatch ? { width: Number(viewportMatch[1]), height: Number(viewportMatch[2]) } : { width: 390, height: 844 };
const DEVICE_SCALE_FACTOR = viewportMatch ? 1 : 2;
const CPU_THROTTLE_RATE = 4;
const TILT_DURATION_MS = 2500;

function summarize(frames, longTasks) {
  if (frames.length < 2) {
    return { frames: frames.length, durationMs: 0, fps: 0, p95FrameMs: 0, longTasks: longTasks.length, longTaskTotalMs: 0, longTaskMaxMs: 0 };
  }

  const intervals = [];
  for (let i = 1; i < frames.length; i++) {
    const interval = frames[i] - frames[i - 1];
    if (interval > 0) intervals.push(interval);
  }
  const sorted = [...intervals].sort((a, b) => a - b);
  const durationMs = frames[frames.length - 1] - frames[0];
  const p95Index = Math.max(0, Math.ceil(sorted.length * 0.95) - 1);
  const round = (value) => Math.round(value * 100) / 100;

  return {
    frames: frames.length,
    durationMs: round(durationMs),
    fps: round((intervals.length / durationMs) * 1000),
    p95FrameMs: round(sorted[p95Index]),
    meanFrameMs: round(durationMs / intervals.length),
    longTasks: longTasks.length,
    longTaskTotalMs: round(longTasks.reduce((sum, duration) => sum + duration, 0)),
    longTaskMaxMs: round(longTasks.reduce((max, duration) => Math.max(max, duration), 0)),
  };
}

const launchOptions = {};
if (process.env.PLAYWRIGHT_CHANNEL) {
  launchOptions.channel = process.env.PLAYWRIGHT_CHANNEL;
}

const browser = await chromium.launch(launchOptions);

try {
  const context = await browser.newContext({
    viewport: VIEWPORT,
    deviceScaleFactor: DEVICE_SCALE_FACTOR,
    reducedMotion: 'no-preference',
  });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Emulation.setCPUThrottlingRate', { rate: CPU_THROTTLE_RATE });

  if (themeId) {
    await page.addInitScript((theme) => {
      try {
        localStorage.setItem('reloj-preferencias-v1', JSON.stringify({ theme }));
      } catch {
        // Sin localStorage se mide con el tema por defecto.
      }
    }, themeId);
  }

  await page.addInitScript(() => {
    window.__perfFrames = [];
    window.__perfLongTasks = [];

    const recordFrame = (timestamp) => {
      window.__perfFrames.push(timestamp);
      window.__perfRafId = requestAnimationFrame(recordFrame);
    };
    window.__perfRafId = requestAnimationFrame(recordFrame);

    try {
      const observer = new PerformanceObserver((list) => {
        for (const entry of list.getEntries()) {
          window.__perfLongTasks.push(entry.duration);
        }
      });
      observer.observe({ entryTypes: ['longtask'] });
    } catch {
      // Navegadores sin Long Tasks API: se siguen midiendo frames.
    }
  });

  await page.goto(pathToFileURL(targetPath).href, { waitUntil: 'load' });

  // Fase 1: ensamblaje inicial desde que termina la carga hasta que el reloj queda montado.
  await page.evaluate(() => {
    window.__perfFrames.length = 0;
    window.__perfLongTasks.length = 0;
  });
  await page.waitForFunction(() => {
    const watchRoot = document.getElementById('watchRoot');
    return watchRoot
      && !watchRoot.classList.contains('exploded')
      && !watchRoot.classList.contains('assembling');
  }, null, { timeout: 15_000 });
  const assemblyRaw = await page.evaluate(() => ({
    frames: window.__perfFrames.slice(),
    longTasks: window.__perfLongTasks.slice(),
  }));

  // Fase 2 (con --scenario): una animación lanzada con su atajo durante `durationMs`.
  let scenarioRaw = null;
  if (scenario) {
    await page.waitForTimeout(500);
    await page.evaluate(() => {
      window.__perfFrames.length = 0;
      window.__perfLongTasks.length = 0;
    });
    for (const key of scenario.keys) await page.keyboard.press(key);
    await page.waitForTimeout(scenario.durationMs);
    scenarioRaw = await page.evaluate(() => ({
      frames: window.__perfFrames.slice(),
      longTasks: window.__perfLongTasks.slice(),
    }));
  }

  // Fase 2: inclinación sostenida sobre el escenario durante 2,5 s.
  await page.evaluate(() => {
    window.__perfFrames.length = 0;
    window.__perfLongTasks.length = 0;
  });
  if (!scenario) await page.evaluate((durationMs) => new Promise((resolve) => {
    const stage = document.getElementById('stage');
    const rect = stage.getBoundingClientRect();
    const start = performance.now();

    function tick(now) {
      const t = (now - start) / 1000;
      stage.dispatchEvent(new PointerEvent('pointermove', {
        bubbles: true,
        pointerType: 'mouse',
        isPrimary: true,
        clientX: rect.left + rect.width * (0.5 + 0.38 * Math.sin(t * 2.2)),
        clientY: rect.top + rect.height * (0.5 + 0.38 * Math.cos(t * 1.8)),
      }));
      if (now - start < durationMs) requestAnimationFrame(tick);
      else resolve();
    }

    requestAnimationFrame(tick);
  }), TILT_DURATION_MS);
  const tiltRaw = scenario ? { frames: [], longTasks: [] } : await page.evaluate(() => ({
    frames: window.__perfFrames.slice(),
    longTasks: window.__perfLongTasks.slice(),
  }));

  const results = {
    generatedAt: new Date().toISOString(),
    userAgent: await page.evaluate(() => navigator.userAgent),
    browserVersion: browser.version(),
    viewport: VIEWPORT,
    deviceScaleFactor: DEVICE_SCALE_FACTOR,
    cpuThrottleRate: CPU_THROTTLE_RATE,
    tiltDurationMs: TILT_DURATION_MS,
    scenario: scenario ? { name: scenarioName, ...scenario } : null,
    phases: scenario
      ? {
        assembly: summarize(assemblyRaw.frames, assemblyRaw.longTasks),
        scenario: summarize(scenarioRaw.frames, scenarioRaw.longTasks),
      }
      : {
        assembly: summarize(assemblyRaw.frames, assemblyRaw.longTasks),
        tilt: summarize(tiltRaw.frames, tiltRaw.longTasks),
      },
  };

  const formatRow = (name, data) => [
    name.padEnd(14),
    `${data.fps.toFixed(2)} FPS`.padEnd(12),
    `p95 ${data.p95FrameMs.toFixed(2)} ms`.padEnd(18),
    `media ${data.meanFrameMs.toFixed(2)} ms`.padEnd(20),
    `tareas largas ${data.longTasks} (${data.longTaskTotalMs.toFixed(1)} ms, máx ${data.longTaskMaxMs.toFixed(1)} ms)`,
  ].join(' | ');

  console.log(`Entorno: ${VIEWPORT.width}x${VIEWPORT.height} @${DEVICE_SCALE_FACTOR}x, CPU ${CPU_THROTTLE_RATE}x, ${results.userAgent}`);
  console.log(formatRow('Ensamblaje', results.phases.assembly));
  if (scenario) console.log(formatRow(scenario.label.slice(0, 14), results.phases.scenario));
  else console.log(formatRow('Inclinación', results.phases.tilt));

  if (jsonPath) {
    await writeFile(jsonPath, `${JSON.stringify(results, null, 2)}\n`, 'utf8');
    console.log(`Resultados guardados en ${jsonPath}`);
  }
} finally {
  await browser.close();
}
