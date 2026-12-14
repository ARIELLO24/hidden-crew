import { expect, test } from '@playwright/test';
import { Bot } from './bots';
import { trackErrors } from './helpers';
import { createRoom, waitWorld } from './online';

/**
 * Partida de 4 (navegador + 3 bots): papel revelado, HUD do papel, reunião de emergência com frases,
 * volta ao jogo e resultado com papéis. Os papéis são sorteados pelo servidor, então o teste
 * verifica o ramo que couber ao jogador do navegador.
 */
test('partida de 4: papel, reunião com frases, volta ao jogo e resultado', async ({ page: a }) => {
  test.setTimeout(120_000);
  const errors = trackErrors(a);
  const bots = ['Bia', 'Caio', 'Duda'].map((n) => new Bot(n));
  try {
    const code = await createRoom(a, 'Ana');
    for (const b of bots) await b.join(code);
    bots.forEach((b) => b.ready());
    await a.getByRole('button', { name: 'Estou pronto' }).click();
    await a.getByRole('button', { name: 'Iniciar partida' }).click();
    await waitWorld(a);

    // 1. Papel revelado e coerente com o snapshot privado.
    const reveal = a.getByTestId('role-reveal');
    await expect(reveal).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => a.evaluate(() => window.__hiddenCrew!.match()?.team ?? null)).not.toBeNull();
    const team = (await a.evaluate(() => window.__hiddenCrew!.match()!.team))!;
    await expect(reveal).toContainText(team === 'crew' ? 'Tripulação' : 'Infiltrado');
    await expect(a.getByTestId('hud-role')).toContainText(team === 'crew' ? 'Tripulação' : 'Infiltrado');
    if (team === 'crew') {
      await expect(a.locator('[data-testid^="hud-task-"]')).toHaveCount(4);
      await expect(a.getByTestId('infiltrator-actions')).toHaveCount(0);
    } else {
      const actions = a.getByTestId('infiltrator-actions');
      await expect(actions).toBeVisible();
      // Recarga inicial: desativar começa indisponível.
      await expect(actions.getByRole('button', { name: /Desativar/ })).toBeDisabled();
    }

    // 2. Um bot contorna a mesa do Átrio e convoca a reunião pelo console.
    await expect.poll(() => bots.every((b) => b.snap?.phase === 'PLAYING')).toBe(true);
    const caller = bots.find((b) => Math.abs(b.snap!.self.pos.x - 504) < 1 && Math.abs(b.snap!.self.pos.y - 312) < 1)!;
    expect(caller, 'bot no spawn (31,19)').toBeTruthy();
    await caller.walk({ x: -1, y: 0 }, 10);
    await caller.walk({ x: 0, y: 1 }, 19);
    await caller.walk({ x: 1, y: 0 }, 10);
    caller.interact('console-meeting');

    const meeting = a.getByTestId('meeting');
    await expect(meeting).toBeVisible({ timeout: 5_000 });
    await expect(meeting).toContainText(`${caller.name} convocou uma reunião de emergência.`);
    caller.phrase('where');
    await a.getByLabel('Sobre quem?').selectOption({ label: caller.name });
    await meeting.getByRole('button', { name: 'Achei suspeito.' }).click();
    const log = a.getByTestId('meeting-log');
    await expect(log).toContainText(`${caller.name}: Onde?`);
    await expect(log).toContainText(`Ana: Achei suspeito. (sobre ${caller.name})`);

    // 3. Discussão acaba, aviso de resultado e volta ao jogo.
    await expect(meeting).toContainText('ninguém foi removido', { timeout: 20_000 });
    await expect(meeting).toBeHidden({ timeout: 15_000 });
    await expect.poll(() => a.evaluate(() => window.__hiddenCrew!.match()!.phase)).toBe('PLAYING');

    // 4. Fim: sem infiltrados (bot infiltrado sai) ou paridade (dois bots tripulantes saem).
    const infBot = bots.find((b) => b.snap!.self.team === 'infiltrator');
    if (infBot) infBot.leave();
    else bots.slice(0, 2).forEach((b) => b.leave());
    const result = a.getByTestId('match-result');
    await expect(result).toBeVisible({ timeout: 5_000 });
    await expect(result).toContainText(infBot ? 'Vitória da tripulação' : 'Vitória dos infiltrados');
    await expect(result.locator('li')).toHaveCount(4);
    await expect(result).toContainText('saiu');

    await a.getByRole('button', { name: 'Voltar ao lobby' }).click();
    await expect(a.getByRole('button', { name: 'Estou pronto' })).toBeVisible();
    expect(bots.flatMap((b) => b.errors)).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    bots.forEach((b) => b.close());
  }
});
