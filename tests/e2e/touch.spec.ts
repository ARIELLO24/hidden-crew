import { devices, expect, test, type Page } from '@playwright/test';
import { audit } from './axe';
import { Bot } from './bots';
import { player, trackErrors } from './helpers';
import { createRoom, waitWorld } from './online';

/** Celular deitado com toque. Firefox não emula aparelhos móveis no Playwright: só Chromium. */
const { defaultBrowserType: _ignored, ...phone } = devices['Pixel 7 landscape'];
void _ignored;
test.use(phone);
test.skip(({ browserName }) => browserName !== 'chromium', 'emulação de celular só no Chromium');

/** Arrasta o joystick com eventos de ponteiro do tipo toque (dx, dy a partir do centro). */
async function dragStick(page: Page, dx: number, dy: number, ms: number): Promise<void> {
  const stick = page.getByTestId('touch-stick');
  const box = (await stick.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const ev = (type: string, x: number, y: number) =>
    stick.dispatchEvent(type, { pointerId: 11, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true });
  await ev('pointerdown', cx, cy);
  await ev('pointermove', cx + dx, cy + dy);
  await page.waitForTimeout(ms);
  await ev('pointerup', cx + dx, cy + dy);
}

test('treinamento no celular: joystick, tutorial de toque, Usar abre a tarefa e Pausa', async ({ page }) => {
  const errors = trackErrors(page);
  await page.goto('/');
  await page.getByRole('button', { name: /Treinamento/ }).tap();
  await expect(page.getByTestId('touch-controls')).toBeVisible();
  await expect(page.locator('.hud__controls')).toHaveCount(0);
  const tutorial = page.getByTestId('tutorial');
  await expect(tutorial).toContainText('Arraste o controle');

  const start = await player(page);
  await dragStick(page, 60, 0, 600);
  const moved = await player(page);
  expect(moved.x - start.x).toBeGreaterThan(20);
  expect(Math.abs(moved.y - start.y)).toBeLessThan(1);
  // Soltar o dedo para o personagem.
  await page.waitForTimeout(200);
  expect(Math.abs((await player(page)).x - moved.x)).toBeLessThan(2);
  await expect(tutorial).toHaveAttribute('data-step', 'reach');

  // Longe de terminais o Usar fica desabilitado; perto, abre a tarefa.
  await expect(page.getByTestId('touch-use')).toBeDisabled();
  await page.evaluate(() => window.__hiddenCrew!.teleport(48.5 * 16, 4 * 16 + 6));
  await expect(page.getByTestId('touch-use')).toBeEnabled();
  await expect(page.getByTestId('touch-use')).toHaveAttribute('aria-label', /^Usar: /);
  await expect(tutorial).toContainText('Toque em Usar');
  await audit(page, 'treinamento com toque');
  await page.getByTestId('touch-use').tap();
  await expect(page.getByTestId('task-dialog')).toBeVisible();
  await expect(page.getByTestId('touch-controls')).toHaveCount(0);
  await page.getByTestId('task-dialog').getByRole('button', { name: /Fechar/ }).tap();

  await page.getByTestId('touch-menu').tap();
  await expect(page.getByTestId('pause-dialog')).toBeVisible();
  await expect(page.getByTestId('touch-controls')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('configuração: "Nunca" esconde os controles no celular e "Sempre" mostra no computador', async ({ page, browser }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Configurações' }).tap();
  await page.getByLabel('Controles de toque').selectOption('off');
  await page.goto('/');
  await page.getByRole('button', { name: /Treinamento/ }).tap();
  await expect(page.getByTestId('hud-room')).toBeVisible();
  await expect(page.getByTestId('touch-controls')).toHaveCount(0);

  // Computador (mouse): automático não mostra; "Sempre" mostra e o joystick funciona com o mouse.
  // O browser.newContext do runner herda o test.use (celular): desfaz explicitamente.
  const desk = await browser.newContext({ ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });
  const d = await desk.newPage();
  try {
    await d.goto('http://127.0.0.1:5173/');
    await d.getByRole('button', { name: /Treinamento/ }).click();
    await expect(d.getByTestId('hud-room')).toBeVisible();
    await expect(d.getByTestId('touch-controls')).toHaveCount(0);
    await d.keyboard.press('Escape');
    await d.getByRole('button', { name: 'Sair para o menu' }).click();
    await d.getByRole('button', { name: 'Configurações' }).click();
    await d.getByLabel('Controles de toque').selectOption('on');
    await d.reload();
    await d.getByRole('button', { name: /Treinamento/ }).click();
    await expect(d.getByTestId('touch-controls')).toBeVisible();
    const box = (await d.getByTestId('touch-stick').boundingBox())!;
    const start = await player(d);
    await d.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await d.mouse.down();
    await d.mouse.move(box.x + box.width / 2 - 60, box.y + box.height / 2, { steps: 4 });
    await d.waitForTimeout(500);
    await d.mouse.up();
    expect((await player(d)).x).toBeLessThan(start.x - 10);
  } finally {
    await desk.close();
  }
});

test('online no celular: joystick sem Usar no lobby; Usar e Menu na partida', async ({ page: a }) => {
  test.setTimeout(90_000);
  const errors = trackErrors(a);
  const bots = ['Bia', 'Caio', 'Duda'].map((n) => new Bot(n));
  try {
    const code = await createRoom(a, 'Ana');
    await expect(a.getByTestId('touch-stick')).toBeVisible();
    await expect(a.getByTestId('touch-use')).toHaveCount(0);
    await audit(a, 'lobby com toque');
    for (const b of bots) await b.join(code);
    bots.forEach((b) => b.ready());
    await a.getByRole('button', { name: 'Estou pronto' }).tap();
    await a.getByRole('button', { name: 'Iniciar partida' }).tap();
    await waitWorld(a);
    await expect(a.getByTestId('role-reveal')).toBeHidden({ timeout: 15_000 });
    await expect(a.getByTestId('touch-use')).toBeVisible();
    // Online o Menu da partida já está na tela; os controles não duplicam o botão.
    await expect(a.getByTestId('touch-menu')).toHaveCount(0);
    const start = await player(a);
    await dragStick(a, 0, 60, 600);
    await expect.poll(async () => (await player(a)).y - start.y).toBeGreaterThan(10);
    await a.getByRole('button', { name: /^Menu/ }).tap();
    await expect(a.getByTestId('touch-controls')).toHaveCount(0);
    expect(errors).toEqual([]);
  } finally {
    bots.forEach((b) => b.close());
  }
});
