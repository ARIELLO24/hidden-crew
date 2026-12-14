import { expect, test } from '@playwright/test';
import { holdKey, player, solveOpenTask, solveSymbolTask, standAt, startTraining, trackErrors } from './helpers';

const TILE = 16;
// Ponto de pé imediatamente ao sul de um terminal (tile x, y do terminal).
const southOf = (tx: number, ty: number) => [(tx + 0.5) * TILE, (ty + 1) * TILE + 6] as const;
// Ponto a oeste (terminal encostado na parede leste).
const westOf = (tx: number, ty: number) => [tx * TILE - 6, (ty + 0.5) * TILE] as const;
// Ponto ao norte (terminal encostado na parede sul).
const northOf = (tx: number, ty: number) => [(tx + 0.5) * TILE, ty * TILE - 4] as const;

test('jogador anda com WASD e setas e para nas paredes', async ({ page }) => {
  const errors = trackErrors(page);
  await startTraining(page);
  const start = await player(page);
  await holdKey(page, 'KeyD', 400);
  const afterD = await player(page);
  expect(afterD.x).toBeGreaterThan(start.x + 10);
  await holdKey(page, 'ArrowDown', 300);
  expect((await player(page)).y).toBeGreaterThan(afterD.y + 5);

  // Parede norte do Átrio (linha 17): com hitbox de 6px a menor y possível é 17*16+3.
  await standAt(page, 27.5 * TILE, 19.5 * TILE);
  await holdKey(page, 'KeyW', 1500);
  expect((await player(page)).y).toBeCloseTo(17 * TILE + 3, 0);
  await expect(page.getByTestId('hud-room')).toContainText('Átrio Central');
  expect(errors).toEqual([]);
});

test('tarefa de símbolos: abre, erra, conclui e marca o terminal', async ({ page }) => {
  const errors = trackErrors(page);
  await startTraining(page);
  await standAt(page, ...southOf(13, 3));
  await expect(page.getByTestId('hud-hint')).toContainText('Combinar símbolos');
  await expect(page.getByTestId('hud-room')).toContainText('Energia');
  await page.keyboard.press('KeyE');

  const dialog = page.getByTestId('task-dialog');
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole('heading', { name: 'Combinar símbolos' })).toBeVisible();

  // Movimento fica bloqueado com o painel aberto.
  const before = await player(page);
  await holdKey(page, 'KeyA', 300);
  expect(await player(page)).toEqual(before);

  // Um erro zera a sequência.
  const task = page.getByTestId('symbol-task');
  const target = (await task.getAttribute('data-target'))!.split(',');
  const wrong = await task.locator(`button[data-glyph]:not([data-glyph="${target[0]}"])`).first();
  await wrong.click();
  await expect(page.getByRole('status').filter({ hasText: 'incorreta' })).toBeVisible();

  await solveSymbolTask(page);
  await expect(dialog).toBeHidden({ timeout: 5000 });
  await expect(page.getByTestId('hud-task-task-energy-symbols')).toHaveClass(/is-done/);
  await expect(page.getByText('Tarefas 1/6')).toBeVisible();

  // Terminal concluído não oferece mais interação.
  await expect(page.getByTestId('hud-hint')).toBeHidden();
  await page.keyboard.press('KeyE');
  await expect(dialog).toBeHidden();
  const done = await page.evaluate(() => window.__hiddenCrew!.interactables().find((i) => i.id === 'task-energy-symbols'));
  expect(done?.done).toBe(true);
  expect(errors).toEqual([]);
});

test('Esc fecha a tarefa sem concluir', async ({ page }) => {
  await startTraining(page);
  await standAt(page, ...southOf(48, 3));
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('task-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('task-dialog')).toBeHidden();
  await expect(page.getByText('Tarefas 0/6')).toBeVisible();
  // O movimento volta a funcionar.
  const before = await player(page);
  await holdKey(page, 'KeyS', 300);
  expect((await player(page)).y).toBeGreaterThan(before.y);
});

test('console de ação mostra que só funciona online e não abre nada', async ({ page }) => {
  await startTraining(page);
  await standAt(page, ...southOf(14, 7));
  await expect(page.getByTestId('hud-hint')).toContainText('só no modo online');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('task-dialog')).toBeHidden();
});

test('treinamento completo leva ao resumo e de volta ao menu', async ({ page }) => {
  // Seis minigames seguidos: no Firefox headless sob carga passa de 45 s.
  test.setTimeout(120_000);
  const errors = trackErrors(page);
  await startTraining(page);
  // As 6 tarefas: 3 de símbolos, 2 de frequências e 1 de cartões.
  const spots: [number, number][] = [
    [...southOf(13, 3)],
    [...southOf(48, 3)],
    [...southOf(51, 3)],
    [...southOf(55, 30)],
    [...westOf(18, 32)],
    [...northOf(36, 42)],
  ];
  for (const [x, y] of spots) {
    await standAt(page, x, y);
    await expect(page.getByTestId('hud-hint')).toBeVisible();
    await page.keyboard.press('KeyE');
    await solveOpenTask(page);
    await expect(page.getByTestId('task-dialog')).toBeHidden({ timeout: 5000 });
  }
  const summary = page.getByTestId('summary-dialog');
  await expect(summary).toBeVisible();
  await summary.getByRole('button', { name: 'Voltar ao menu' }).click();
  await expect(page.getByRole('button', { name: /Treinamento local/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('pausa com Esc e sai para o menu', async ({ page }) => {
  await startTraining(page);
  await page.keyboard.press('Escape');
  const pause = page.getByTestId('pause-dialog');
  await expect(pause).toBeVisible();
  await expect(pause.getByRole('button', { name: 'Continuar' })).toBeFocused();
  const before = await player(page);
  await holdKey(page, 'KeyD', 300);
  expect(await player(page)).toEqual(before);
  await pause.getByRole('button', { name: 'Sair para o menu' }).click();
  await expect(page.getByRole('button', { name: /Treinamento local/ })).toBeVisible();
});

test('tecla de interação configurada é usada no jogo', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Configurações' }).click();
  await page.getByRole('button', { name: /Tecla de interação/ }).click();
  await page.keyboard.press('KeyF');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: /Treinamento local/ }).click();
  await page.waitForFunction(() => !!window.__hiddenCrew);
  await standAt(page, ...southOf(13, 3));
  await expect(page.getByTestId('hud-hint')).toContainText('F');
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('task-dialog')).toBeHidden();
  await page.keyboard.press('KeyF');
  await expect(page.getByTestId('task-dialog')).toBeVisible();
});

test('tutorial guia do movimento à primeira tarefa, toca os sons e não volta depois de concluído', async ({ page }) => {
  test.setTimeout(60_000);
  const errors = trackErrors(page);
  await startTraining(page);
  const tut = page.getByTestId('tutorial');
  await expect(tut).toHaveAttribute('data-step', 'move');
  await holdKey(page, 'KeyD', 400);
  await expect(tut).toHaveAttribute('data-step', 'reach');
  await standAt(page, ...southOf(13, 3));
  await expect(tut).toHaveAttribute('data-step', 'open');
  await expect(tut).toContainText('Pressione E');
  await page.keyboard.press('KeyE');
  await expect(tut).toBeHidden();
  await solveSymbolTask(page);
  await expect(page.getByTestId('task-dialog')).toBeHidden({ timeout: 5000 });
  await expect(tut).toHaveAttribute('data-step', 'online');
  const sounds = await page.evaluate(() => (window as unknown as { __hiddenCrewSounds: string[] }).__hiddenCrewSounds);
  expect(sounds).toEqual(expect.arrayContaining(['step', 'task-progress', 'task-complete']));
  await tut.getByRole('button', { name: 'Entendi' }).click();
  await expect(tut).toBeHidden();

  // Não aparece de novo; a pausa permite rever.
  await page.reload();
  await startTraining(page);
  await expect(tut).toBeHidden();
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Rever tutorial' }).click();
  await expect(tut).toHaveAttribute('data-step', 'move');
  await tut.getByRole('button', { name: 'Pular tutorial' }).click();
  await expect(tut).toBeHidden();
  expect(errors).toEqual([]);
});
