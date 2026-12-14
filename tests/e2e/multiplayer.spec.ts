import { expect, test } from '@playwright/test';
import { joinRoom } from './online';

test('código inexistente volta ao formulário com o erro', async ({ page }) => {
  await joinRoom(page, 'Caio', 'ZZZZZZ');
  await expect(page.getByRole('alert')).toContainText('Sala não encontrada');
  await expect(page.getByLabel('Código da sala')).toBeVisible();
});
