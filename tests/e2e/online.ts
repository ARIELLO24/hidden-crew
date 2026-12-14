/** Passos de UI compartilhados pelos testes online. */
import { expect, type Page } from '@playwright/test';
export const BASE = 'http://127.0.0.1:5173/';

export async function createRoom(page: Page, name: string): Promise<string> {
  await page.goto(BASE);
  await page.getByRole('button', { name: 'Criar sala' }).click();
  await page.getByLabel('Seu nome na estação').fill(name);
  await page.getByRole('button', { name: 'Criar sala' }).click();
  const code = (await page.getByTestId('room-code').textContent())?.trim() ?? '';
  expect(code).toMatch(/^[A-Z0-9]{6}$/);
  return code;
}

export async function joinRoom(page: Page, name: string, code: string): Promise<void> {
  await page.goto(BASE);
  await page.getByRole('button', { name: 'Entrar com código' }).click();
  await page.getByLabel('Seu nome na estação').fill(name);
  await page.getByLabel('Código da sala').fill(code);
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

export const players = (page: Page) => page.getByTestId('lobby-players').locator('li');
export const waitWorld = (page: Page) => page.waitForFunction(() => window.__hiddenCrew?.online === true, null, { timeout: 20_000 });
