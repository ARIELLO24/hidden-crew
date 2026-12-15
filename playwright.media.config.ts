import { defineConfig } from '@playwright/test';
import base from './playwright.config';

/**
 * Captura de screenshots e vídeo para o README (não faz parte da suíte de testes).
 * Uso: pnpm media  →  grava em docs/media/.
 */
export default defineConfig({
  ...base,
  testDir: 'scripts/media',
  projects: undefined,
  workers: 1,
  timeout: 180_000,
  use: {
    baseURL: 'http://127.0.0.1:5173',
    viewport: { width: 1280, height: 720 },
    launchOptions: { args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=d3d11'] },
  },
});
