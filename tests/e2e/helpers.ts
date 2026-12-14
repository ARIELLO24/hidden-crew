import { expect, type Page } from '@playwright/test';

export interface RemoteView {
  id: string;
  name: string;
  color: string;
  pos: { x: number; y: number };
}

export interface HookApi {
  online: boolean;
  remotes(): RemoteView[];
  maxCorrection(): number;
  getPlayer(): { x: number; y: number };
  teleport(x: number, y: number): void;
  interactables(): { id: string; point: { x: number; y: number }; available: boolean; done: boolean }[];
  fps(): number;
}

declare global {
  interface Window {
    __hiddenCrew?: HookApi;
  }
}

/** Coleta erros de página e de console para falhar o teste se aparecerem. */
export function trackErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return errors;
}

export async function startTraining(page: Page): Promise<void> {
  await page.goto('/');
  await page.getByRole('button', { name: /Treinamento local/ }).click();
  await page.waitForFunction(() => !!window.__hiddenCrew, null, { timeout: 20_000 });
  await expect(page.getByTestId('hud-room')).toBeVisible();
}

export const player = (page: Page) => page.evaluate(() => window.__hiddenCrew!.getPlayer());

/** Posiciona o jogador logo abaixo do terminal (tile livre ao sul) ou ao lado, conforme o mapa. */
export async function standAt(page: Page, x: number, y: number): Promise<void> {
  await page.evaluate(([px, py]) => window.__hiddenCrew!.teleport(px!, py!), [x, y]);
}

export async function holdKey(page: Page, key: string, ms: number): Promise<void> {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
}

/** Resolve a tarefa de símbolos lendo a sequência exibida no painel. */
export async function solveSymbolTask(page: Page): Promise<void> {
  const task = page.getByTestId('symbol-task');
  await expect(task).toBeVisible();
  const target = (await task.getAttribute('data-target'))!.split(',');
  for (const glyph of target) await task.locator(`button[data-glyph="${glyph}"]`).click();
}
