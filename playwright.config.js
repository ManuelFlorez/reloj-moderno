import { defineConfig, devices } from '@playwright/test';

// Permite verificar localmente con un navegador ya instalado en el sistema
// (por ejemplo PLAYWRIGHT_CHANNEL=msedge) sin cambiar la configuración de CI,
// donde se usa el Chromium descargado por Playwright.
const channel = process.env.PLAYWRIGHT_CHANNEL || undefined;

export default defineConfig({
  testDir: './tests',
  testMatch: '**/*.spec.js',
  outputDir: './test-results',
  timeout: 30_000,
  expect: { timeout: 5_000 },
  fullyParallel: true,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 1 : undefined,
  reporter: [
    ['list'],
    ['html', { open: 'never', outputFolder: 'playwright-report' }],
  ],
  use: {
    browserName: 'chromium',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'off',
  },
  projects: [
    // Suite completa (áreas, PWA, accesibilidad con axe-core y smoke).
    {
      name: channel ? `chromium-${channel}` : 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        ...(channel ? { channel } : {}),
      },
    },
    // En Firefox y WebKit solo se ejecuta el smoke test: cubre carga, reloj
    // digital, tema y panel de ajustes sin multiplicar el tiempo de CI.
    {
      name: 'firefox',
      use: { browserName: 'firefox', ...devices['Desktop Firefox'] },
      testMatch: '**/smoke.spec.js',
    },
    {
      name: 'webkit',
      use: { browserName: 'webkit', ...devices['Desktop Safari'] },
      testMatch: '**/smoke.spec.js',
    },
  ],
});
