import { expect, test } from '@playwright/test';
import { trackErrors } from './helpers';

test('menu inicial mostra título, treinamento e multiplayer habilitado', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('Hidden');
  await expect(page.getByRole('button', { name: /Treinamento local/ })).toBeFocused();
  await expect(page.getByRole('button', { name: 'Criar sala' })).toBeEnabled();
  await expect(page.getByRole('button', { name: 'Entrar com código' })).toBeEnabled();
  await expect(page.getByRole('img', { name: /Tripulantes/ })).toBeVisible();
  expect(errors).toEqual([]);
});

test('como jogar abre e Esc volta ao menu', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Como jogar' }).click();
  await expect(page.getByRole('heading', { name: 'Como jogar' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: /Treinamento local/ })).toBeVisible();
});

test('tecla de interação pode ser trocada, recusa tecla reservada e persiste', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Configurações' }).click();
  const keyBtn = page.getByRole('button', { name: /Tecla de interação/ });
  await expect(keyBtn).toContainText('E');
  await keyBtn.click();
  await page.keyboard.press('KeyW');
  await expect(page.getByRole('status')).toContainText('reservada');
  await page.keyboard.press('KeyF');
  await expect(keyBtn).toContainText('F');
  await page.reload();
  await page.getByRole('button', { name: 'Configurações' }).click();
  await expect(page.getByRole('button', { name: /Tecla de interação/ })).toContainText('F');
});

test('volume e silenciar persistem', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Configurações' }).click();
  const slider = page.getByRole('slider', { name: 'Volume dos efeitos' });
  await expect(slider).toHaveValue('60');
  await slider.fill('30');
  await page.getByRole('button', { name: 'Testar' }).click();
  await page.getByRole('checkbox', { name: 'Silenciar' }).check({ force: true });
  await expect(slider).toBeDisabled();
  await page.reload();
  await page.getByRole('button', { name: 'Configurações' }).click();
  await expect(page.getByRole('slider', { name: 'Volume dos efeitos' })).toHaveValue('30');
  await expect(page.getByRole('checkbox', { name: 'Silenciar' })).toBeChecked();
});

test('sem overflow horizontal em 375px e 768px', async ({ page }) => {
  for (const width of [375, 768]) {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('/');
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(overflow, `largura ${width}`).toBeLessThanOrEqual(0);
  }
});
