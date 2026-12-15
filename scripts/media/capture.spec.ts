import { devices, expect, test, type Browser, type Page } from '@playwright/test';
import { Bot } from '../../tests/e2e/bots';
import { createRoom, waitWorld } from '../../tests/e2e/online';

const OUT = 'docs/media';
const shot = (page: Page, name: string) => page.screenshot({ path: `${OUT}/${name}.png` });

async function walk(page: Page, keys: string[], ms: number) {
  for (const k of keys) await page.keyboard.down(k);
  await page.waitForTimeout(ms);
  for (const k of keys) await page.keyboard.up(k);
}

test('menu, treinamento e tarefa', async ({ page }) => {
  await page.goto('/');
  await page.waitForTimeout(800);
  await shot(page, 'menu');

  await page.getByRole('button', { name: /treinamento/i }).first().click();
  await expect(page.getByTestId('tutorial')).toBeVisible();
  await page.locator('canvas').click({ position: { x: 640, y: 360 } });
  await walk(page, ['KeyD'], 500);
  await page.waitForTimeout(600);
  await shot(page, 'treinamento');

  // Jardim orbital (arte da etapa 6), sem o cartão do tutorial.
  await page.getByRole('button', { name: 'Pular tutorial' }).click();
  await page.evaluate(() => window.__hiddenCrew!.teleport(11 * 16, 34 * 16));
  await page.waitForTimeout(700);
  await shot(page, 'jardim');

  // Terminal do laboratório (cartões de calibração).
  await page.evaluate(() => window.__hiddenCrew!.teleport(48.5 * 16, 4 * 16 + 6));
  await page.waitForTimeout(400);
  await page.keyboard.press('KeyE');
  await expect(page.getByTestId('task-dialog')).toBeVisible();
  await page.waitForTimeout(500);
  await shot(page, 'tarefa');
});

test('partida online: lobby, papel, reunião, votação e resultado (com vídeo)', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 720 },
    recordVideo: { dir: `${OUT}/raw`, size: { width: 1280, height: 720 } },
  });
  const a = await context.newPage();
  const bots = ['Bia', 'Caio', 'Duda'].map((n) => new Bot(n));
  try {
    const code = await createRoom(a, 'Ana');
    for (const b of bots) await b.join(code);
    await a.getByRole('button', { name: 'Cobalto', exact: true }).click().catch(() => {});
    bots.forEach((b) => b.ready());
    await a.waitForTimeout(800);
    await shot(a, 'lobby');
    await a.getByRole('button', { name: 'Estou pronto' }).click();
    await a.waitForTimeout(600);
    await a.getByRole('button', { name: 'Iniciar partida' }).click();
    await waitWorld(a);
    await expect(a.getByTestId('role-reveal')).toBeVisible({ timeout: 10_000 });
    await a.waitForTimeout(1200);
    await shot(a, 'papel');
    await expect(a.getByTestId('role-reveal')).toBeHidden({ timeout: 10_000 });

    // Passeio pela estação enquanto os bots também andam.
    await a.locator('canvas').click({ position: { x: 640, y: 360 } });
    await expect.poll(() => bots.every((b) => b.snap?.phase === 'PLAYING')).toBe(true);
    // O bot que nasce no spawn (31,19) convoca a reunião depois; os outros passeiam.
    const caller = bots.find((b) => Math.abs(b.snap!.self.pos.x - 504) < 1 && Math.abs(b.snap!.self.pos.y - 312) < 1)!;
    expect(caller, 'bot no spawn (31,19)').toBeTruthy();
    const roam = bots.filter((b) => b !== caller).map((b, i) => b.walk(i ? { x: 0, y: -1 } : { x: 1, y: 0 }, 30));
    await walk(a, ['KeyD'], 1200);
    await walk(a, ['KeyS'], 900);
    await shot(a, 'partida');
    await walk(a, ['KeyA'], 1100);
    await walk(a, ['KeyW'], 900);

    await Promise.all(roam);
    // O bot vai ao console do Átrio e convoca a reunião.
    await caller.walk({ x: -1, y: 0 }, 10);
    await caller.walk({ x: 0, y: 1 }, 19);
    await caller.walk({ x: 1, y: 0 }, 10);
    caller.interact('console-meeting');
    const meeting = a.getByTestId('meeting');
    await expect(meeting).toBeVisible({ timeout: 8_000 });
    await a.waitForTimeout(1000);
    caller.phrase('where');
    await a.getByLabel('Sobre quem?').selectOption({ label: caller.name });
    await meeting.getByRole('button', { name: 'Achei suspeito.' }).click();
    await a.waitForTimeout(1500);
    await shot(a, 'reuniao');

    await expect(meeting).toHaveAttribute('data-stage', 'voting', { timeout: 20_000 });
    const target = bots.find((b) => b.snap!.self.team === 'infiltrator') ?? bots[0]!;
    await a.waitForTimeout(800);
    await meeting.locator(`[data-vote="${target.id}"]`).click();
    await a.waitForTimeout(800);
    await shot(a, 'votacao');
    for (const b of bots) b.vote(b === target ? 'skip' : target.id!);
    await expect(a.getByTestId('vote-outcome')).toBeVisible({ timeout: 8_000 });
    await a.waitForTimeout(2500);

    const result = a.getByTestId('match-result');
    if (!(await result.isVisible())) {
      await expect(meeting).toBeHidden({ timeout: 15_000 });
      bots.find((b) => b !== target && b.snap!.self.team === 'crew')?.leave();
    }
    await expect(result).toBeVisible({ timeout: 15_000 });
    await a.waitForTimeout(2000);
    await shot(a, 'resultado');
  } finally {
    bots.forEach((b) => b.close());
    await context.close();
  }
});

/** Celular deitado (Pixel 7) com controles de toque. Densidade 2 para as imagens não ficarem enormes. */
async function phonePage(browser: Browser) {
  const { defaultBrowserType: _d, ...pixel } = devices['Pixel 7 landscape'];
  void _d;
  const context = await browser.newContext({ ...pixel, deviceScaleFactor: 2 });
  return { context, page: await context.newPage() };
}

async function dragStick(page: Page, dx: number, dy: number, ms: number) {
  const stick = page.getByTestId('touch-stick');
  const box = (await stick.boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const ev = (type: string, x: number, y: number) =>
    stick.dispatchEvent(type, { pointerId: 5, pointerType: 'touch', isPrimary: true, clientX: x, clientY: y, bubbles: true });
  await ev('pointerdown', cx, cy);
  await ev('pointermove', cx + dx, cy + dy);
  await page.waitForTimeout(ms);
  return () => ev('pointerup', cx + dx, cy + dy);
}

test('celular: treinamento, tarefa e partida com controles de toque', async ({ browser }) => {
  const { context, page } = await phonePage(browser);
  const bots = ['Bia', 'Caio', 'Duda'].map((n) => new Bot(n));
  try {
    // Treinamento: tutorial de toque, joystick sendo arrastado, perto do terminal do Jardim.
    await page.goto('/');
    await page.getByRole('button', { name: /Treinamento/ }).tap();
    await expect(page.getByTestId('touch-controls')).toBeVisible();
    await page.evaluate(() => window.__hiddenCrew!.teleport(16 * 16, 32 * 16 + 6));
    const release = await dragStick(page, 46, 0, 500);
    await shot(page, 'celular-treinamento');
    await release();
    await page.waitForTimeout(200);
    await page.getByTestId('touch-use').tap();
    await expect(page.getByTestId('task-dialog')).toBeVisible();
    await page.waitForTimeout(400);
    await shot(page, 'celular-tarefa');

    // Partida online com 3 bots.
    const code = await createRoom(page, 'Ana');
    for (const b of bots) await b.join(code);
    bots.forEach((b) => b.ready());
    await page.getByRole('button', { name: 'Estou pronto' }).tap();
    await page.getByRole('button', { name: 'Iniciar partida' }).tap();
    await waitWorld(page);
    await expect(page.getByTestId('role-reveal')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('role-reveal')).toBeHidden({ timeout: 15_000 });
    const stop = await dragStick(page, 0, 46, 700);
    await shot(page, 'celular-partida');
    await stop();
  } finally {
    bots.forEach((b) => b.close());
    await context.close();
  }
});

test('celular: vídeo do treinamento e de uma partida com controles de toque', async ({ browser }) => {
  test.setTimeout(180_000);
  const { defaultBrowserType: _d, ...pixel } = devices['Pixel 7 landscape'];
  void _d;
  // 863×360 CSS no Pixel 7 deitado; o vídeo sai em 1280×534 (mesma proporção).
  const context = await browser.newContext({
    ...pixel,
    deviceScaleFactor: 2,
    recordVideo: { dir: `${OUT}/raw-celular`, size: { width: 1280, height: 534 } },
  });
  const page = await context.newPage();
  const bots = ['Bia', 'Caio', 'Duda'].map((n) => new Bot(n));
  try {
    // 1. Treinamento: anda com o joystick até o terminal do Jardim, toca em Usar e resolve os símbolos.
    await page.goto('/');
    await page.waitForTimeout(1200);
    await page.getByRole('button', { name: /Treinamento/ }).tap();
    await expect(page.getByTestId('touch-controls')).toBeVisible();
    await page.evaluate(() => window.__hiddenCrew!.teleport(12 * 16, 34 * 16));
    await page.waitForTimeout(900);
    let up = await dragStick(page, 40, -40, 450);
    await up();
    up = await dragStick(page, 50, 0, 900);
    await up();
    await expect(page.getByTestId('touch-use')).toBeEnabled({ timeout: 5_000 });
    await page.waitForTimeout(500);
    await page.getByTestId('touch-use').tap();
    const task = page.getByTestId('symbol-task');
    await expect(task).toBeVisible();
    await page.waitForTimeout(900);
    for (const glyph of (await task.getAttribute('data-target'))!.split(',')) {
      await task.locator(`button[data-glyph="${glyph}"]`).tap();
      await page.waitForTimeout(450);
    }
    await expect(page.getByTestId('task-dialog')).toBeHidden({ timeout: 5_000 });
    await page.waitForTimeout(1200);

    // 2. Partida online com três bots: anda, reunião, voto pelo toque e resultado.
    const code = await createRoom(page, 'Ana');
    for (const b of bots) await b.join(code);
    bots.forEach((b) => b.ready());
    await page.waitForTimeout(900);
    await page.getByRole('button', { name: 'Estou pronto' }).tap();
    await page.getByRole('button', { name: 'Iniciar partida' }).tap();
    await waitWorld(page);
    await expect(page.getByTestId('role-reveal')).toBeVisible({ timeout: 10_000 });
    await expect(page.getByTestId('role-reveal')).toBeHidden({ timeout: 15_000 });
    await expect.poll(() => bots.every((b) => b.snap?.phase === 'PLAYING')).toBe(true);
    const caller = bots.find((b) => Math.abs(b.snap!.self.pos.x - 504) < 1 && Math.abs(b.snap!.self.pos.y - 312) < 1)!;
    up = await dragStick(page, 0, 50, 800);
    await up();
    up = await dragStick(page, 50, 0, 900);
    await up();
    up = await dragStick(page, -40, -40, 700);
    await up();
    await caller.walk({ x: -1, y: 0 }, 10);
    await caller.walk({ x: 0, y: 1 }, 19);
    await caller.walk({ x: 1, y: 0 }, 10);
    caller.interact('console-meeting');
    const meeting = page.getByTestId('meeting');
    await expect(meeting).toBeVisible({ timeout: 8_000 });
    await page.waitForTimeout(800);
    caller.phrase('where');
    await page.waitForTimeout(600);
    await meeting.getByRole('button', { name: 'Achei suspeito.' }).tap();
    await expect(meeting).toHaveAttribute('data-stage', 'voting', { timeout: 20_000 });
    await page.waitForTimeout(700);
    const target = bots.find((b) => b.snap!.self.team === 'infiltrator') ?? bots[0]!;
    await meeting.locator(`[data-vote="${target.id}"]`).tap();
    await page.waitForTimeout(900);
    for (const b of bots) b.vote(b === target ? 'skip' : target.id!);
    await expect(page.getByTestId('vote-outcome')).toBeVisible({ timeout: 8_000 });
    await page.waitForTimeout(2500);
    const result = page.getByTestId('match-result');
    if (!(await result.isVisible())) {
      await expect(meeting).toBeHidden({ timeout: 15_000 });
      bots.find((b) => b !== target && b.snap!.self.team === 'crew')?.leave();
    }
    await expect(result).toBeVisible({ timeout: 15_000 });
    await page.waitForTimeout(2500);
  } finally {
    bots.forEach((b) => b.close());
    await context.close();
  }
});
