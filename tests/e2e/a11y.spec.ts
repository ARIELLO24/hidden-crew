import { expect, test } from '@playwright/test';
import { audit } from './axe';
import { standAt, startTraining } from './helpers';
import { createRoom } from './online';

test('menus, configurações e entrada online sem violações', async ({ page }) => {
  await page.goto('/');
  await audit(page, 'menu');
  await page.getByRole('button', { name: 'Como jogar' }).click();
  await audit(page, 'como jogar');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Configurações' }).click();
  await audit(page, 'configurações');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Entrar com código' }).click();
  await audit(page, 'entrar com código');
});

test('treinamento: HUD, tutorial, tarefa e pausa sem violações', async ({ page }) => {
  await startTraining(page);
  await expect(page.getByTestId('tutorial')).toBeVisible();
  await audit(page, 'HUD + tutorial');
  // Um terminal de cada tipo de tarefa (símbolos, frequências, cartões).
  const T = 16;
  for (const [x, y] of [
    [13.5 * T, 4 * T + 6],
    [48.5 * T, 4 * T + 6],
    [55.5 * T, 31 * T + 6],
  ] as const) {
    await standAt(page, x, y);
    await page.keyboard.press('KeyE');
    const dialog = page.getByTestId('task-dialog');
    await expect(dialog).toBeVisible();
    await audit(page, `tarefa ${(await dialog.getByRole('heading').first().textContent()) ?? ''}`);
    await page.keyboard.press('Escape');
    await expect(dialog).toBeHidden();
  }
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('pause-dialog')).toBeVisible();
  await audit(page, 'pausa');
});

test('lobby online sem violações', async ({ page }) => {
  await createRoom(page, 'Ana');
  await audit(page, 'lobby');
});
