import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  fullyParallel: true,
  // Cada worker roda um jogo WebGL renderizado por CPU no modo headless; mais de 2 satura notebooks comuns.
  workers: process.env.CI ? 1 : 2,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list']],
  timeout: 45_000,
  use: {
    baseURL: 'http://127.0.0.1:5173',
    viewport: { width: 1280, height: 800 },
    trace: 'retain-on-failure',
  },
  projects: [
    { name: 'chromium', testIgnore: /crossbrowser/, use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } } },
    { name: 'firefox', testIgnore: /crossbrowser/, use: { ...devices['Desktop Firefox'], viewport: { width: 1280, height: 800 } } },
    {
      // Partida Chromium + Firefox: roda sozinha depois dos outros projetos.
      name: 'cruzado',
      testMatch: /crossbrowser/,
      dependencies: ['chromium', 'firefox'],
      use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 } },
    },
  ],
  webServer: [
    {
      command: 'pnpm --filter @hidden-crew/client dev',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      // Servidor de jogo com limites reduzidos para testes (2 jogadores, contagem curta).
      command: 'node --import tsx src/index.ts',
      cwd: 'apps/server',
      url: 'http://127.0.0.1:3001/health',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
      env: { MIN_PLAYERS_TO_START: '2', COUNTDOWN_MS: '1500', MEETING_MS: '10000', VOTING_MS: '15000', LOG_LEVEL: 'silent' },
    },
  ],
});
