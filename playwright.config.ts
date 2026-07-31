import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/accessibility',
  // Cada cenário de viewport inicializa três runtimes reais (incluindo
  // Angular) dentro de um iframe. Manter os arquivos como unidade sequencial
  // e no máximo dois workers evita saturar Firefox/WebKit com bootstraps
  // concorrentes e produzir falsos timeouts na leitura do frame.
  fullyParallel: false,
  workers: 2,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:9000',
    trace: 'retain-on-failure'
  },
  webServer: {
    // Executar o supervisor diretamente garante que o SIGTERM do Playwright
    // alcance o processo responsável por encerrar o grupo dos quatro Vites.
    command: 'node --disable-warning=ExperimentalWarning scripts/dev-supervisor.mjs',
    gracefulShutdown: {
      signal: 'SIGTERM',
      timeout: 10_000
    },
    // O shell sobe antes do Angular; aguardar o MFE mais lento evita que o
    // Single-SPA marque a application como quebrada por uma importação precoce.
    url: 'http://localhost:9102/src/spa.ts',
    reuseExistingServer: true,
    timeout: 120_000
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] }
    },
    {
      name: 'firefox-viewport',
      testMatch: /viewport\.a11y\.spec\.ts/,
      use: { ...devices['Desktop Firefox'] }
    },
    {
      name: 'webkit-viewport',
      testMatch: /viewport\.a11y\.spec\.ts/,
      use: { ...devices['Desktop Safari'] }
    }
  ]
});
