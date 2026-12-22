import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test, expect } from '@playwright/test';
import { openClock } from './helpers.js';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

// Reglas WCAG A/AA (2.0, 2.1 y 2.2): se excluyen las buenas prácticas para que
// la auditoría sea estable y no dependa de recomendaciones opcionales.
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

test.use({ reducedMotion: 'no-preference' });

async function auditPage(page) {
  await page.evaluate(async (source) => {
    if (!window.axe) {
      // Inyecta axe-core desde node_modules sin depender de la red.
      const script = document.createElement('script');
      script.textContent = source;
      document.head.appendChild(script);
    }
  }, axeSource);

  const violations = await page.evaluate(async (tags) => {
    const results = await window.axe.run(document, { runOnly: { type: 'tag', values: tags } });
    return results.violations.map((violation) => ({
      id: violation.id,
      impact: violation.impact,
      targets: violation.nodes.map((node) => node.target.join(' ')),
    }));
  }, AXE_TAGS);

  return violations;
}

test('la vista principal y el panel de ajustes superan la auditoría WCAG A/AA', async ({ page }) => {
  const errors = await openClock(page);
  const watchRoot = page.locator('#watchRoot');

  // Esperar a que termine el ensamblaje para auditar el estado estable.
  await expect(watchRoot).not.toHaveClass(/assembling/, { timeout: 6_000 });

  // axe-core consulta las hojas de estilo por XHR y en file:// eso deja avisos
  // de CORS en consola; los errores de la aplicación se comprueban antes de auditar.
  expect(errors).toEqual([]);

  expect(await auditPage(page)).toEqual([]);

  await page.locator('#btnSettings').click();
  await expect(page.locator('#settingsPanel')).toBeVisible();
  expect(await auditPage(page)).toEqual([]);
});

test('los cuatro temas mantienen la accesibilidad en la vista principal y el panel', async ({ page }) => {
  const errors = await openClock(page);
  const html = page.locator('html');

  await expect(html).toHaveAttribute('data-theme', 'cian');
  expect(errors).toEqual([]);
  expect(await auditPage(page)).toEqual([]);

  await page.locator('#btnSettings').click();
  const themeSelect = page.getByLabel('Tema');
  for (const theme of ['cian', 'oro', 'esmeralda', 'elementos']) {
    await themeSelect.selectOption(theme);
    await expect(html).toHaveAttribute('data-theme', theme);
    // Panel abierto con el selector de tema y el de fecha.
    expect(await auditPage(page)).toEqual([]);

    await page.keyboard.press('Escape');
    await expect(page.locator('#settingsPanel')).toBeHidden();
    // Vista principal con los materiales y el canvas del tema activo.
    expect(await auditPage(page)).toEqual([]);

    await page.locator('#btnSettings').click();
  }
});
