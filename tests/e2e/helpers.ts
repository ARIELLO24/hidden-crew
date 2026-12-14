import { expect, type Page } from '@playwright/test';

export interface RemoteView {
  id: string;
  name: string;
  color: string;
  pos: { x: number; y: number };
}

export interface HookApi {
  online: boolean;
  hint(): { interactableId: string; title: string; available: boolean; note?: string } | null;
  match(): { phase: string; team: 'crew' | 'infiltrator' | null; active: boolean; tasks: { id: string; done: boolean }[] | null } | null;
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

/** Resolve a tarefa de cartões: clica do menor para o maior valor. */
export async function solveCalibrationTask(page: Page): Promise<void> {
  const task = page.getByTestId('calibration-task');
  await expect(task).toBeVisible();
  const cards = (await task.getAttribute('data-cards'))!.split(',').map(Number);
  const order = cards.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]);
  for (const [, i] of order) await task.locator(`button[data-index="${i}"]`).click();
}

/** Resolve a tarefa de frequências com as setas e trava com o botão. */
export async function solveFrequencyTask(page: Page): Promise<void> {
  const task = page.getByTestId('frequency-task');
  await expect(task).toBeVisible();
  const [amp, freq] = (await task.getAttribute('data-target'))!.split(',').map(Number) as [number, number];
  for (const [param, target, up, down] of [
    ['amp', amp, 'ArrowUp', 'ArrowDown'],
    ['freq', freq, 'ArrowRight', 'ArrowLeft'],
  ] as const) {
    const out = task.getByTestId(`freq-${param}`);
    for (let i = 0; i < 6; i++) {
      const cur = Number(await out.textContent());
      if (cur === target) break;
      await page.keyboard.press(cur < target ? up : down);
      await expect(out).toHaveText(String(cur < target ? cur + 1 : cur - 1));
    }
  }
  await task.getByRole('button', { name: 'Travar onda' }).click();
}

/** Resolve qualquer tarefa aberta. */
export async function solveOpenTask(page: Page): Promise<void> {
  const dialog = page.getByTestId('task-dialog');
  await expect(dialog).toBeVisible();
  if (await dialog.getByTestId('symbol-task').count()) return solveSymbolTask(page);
  if (await dialog.getByTestId('calibration-task').count()) return solveCalibrationTask(page);
  return solveFrequencyTask(page);
}
