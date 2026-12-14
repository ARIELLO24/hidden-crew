import { expect, test } from '@playwright/test';
import { audit } from './axe';
import { Bot } from './bots';
import { trackErrors } from './helpers';
import { createRoom, waitWorld } from './online';

/**
 * Partida de 4 (navegador + 3 bots): papel revelado, HUD do papel, reunião de emergência com frases,
 * votação (voto repetido recusado), resultado com papéis e revanche. Os papéis são sorteados pelo servidor, então o teste
 * verifica o ramo que couber ao jogador do navegador.
 */
test('partida de 4: papel, reunião com frases, votação, resultado e revanche', async ({ page: a }) => {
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

    // 3. Votação: todos votam no mesmo bot (ele pula). Tripulação mira o infiltrado; infiltrado mira um tripulante.
    await expect(meeting).toHaveAttribute('data-stage', 'voting', { timeout: 20_000 });
    const infBot = bots.find((b) => b.snap!.self.team === 'infiltrator');
    const target = infBot ?? bots[0]!;
    test.info().annotations.push({ type: 'ramo', description: infBot ? 'navegador na tripulação' : 'navegador infiltrado' });
    await audit(a, 'votação');
    await meeting.locator(`[data-vote="${target.id}"]`).click();
    await expect(a.getByTestId('my-vote')).toContainText(`Seu voto: ${target.name}`);
    await expect(meeting.locator('[data-vote]')).toHaveCount(0);
    // Voto repetido é recusado pelo servidor (antes de todos votarem, para a votação seguir aberta).
    const repeat = bots.find((b) => b !== target)!;
    repeat.vote(target.id!);
    repeat.vote('skip');
    await expect.poll(() => repeat.errors).toEqual(['NOT_ALLOWED']);
    repeat.errors.length = 0;
    await expect(meeting.getByText('✓ votou')).toHaveCount(2);
    for (const b of bots) if (b !== repeat) b.vote(b === target ? 'skip' : target.id!);

    const outcome = a.getByTestId('vote-outcome');
    await expect(outcome).toHaveAttribute('data-kind', 'ejected', { timeout: 5_000 });
    await expect(outcome).toContainText(`A votação retirou ${target.name} da estação`);
    await expect(meeting).toContainText('3 votos');

    // 4. Fim: infiltrado retirado → tripulação vence após a resolução. Senão o jogo segue e um tripulante sai (paridade).
    if (!infBot) {
      await expect(meeting).toBeHidden({ timeout: 15_000 });
      await expect.poll(() => a.evaluate(() => window.__hiddenCrew!.match()!.phase)).toBe('PLAYING');
      bots[1]!.leave();
    }
    const result = a.getByTestId('match-result');
    await expect(result).toBeVisible({ timeout: 15_000 });
    await expect(result).toContainText(infBot ? 'Vitória da tripulação' : 'Vitória dos infiltrados');
    await expect(result.locator('li')).toHaveCount(4);
    await expect(result).toContainText('retirado na votação');

    await audit(a, 'resultado');

    // 5. Revanche: nova partida com os conectados, novo sorteio de papéis.
    await result.getByRole('button', { name: 'Revanche' }).click();
    await expect(result).toBeHidden();
    await expect(a.getByTestId('role-reveal')).toBeVisible({ timeout: 10_000 });
    await expect.poll(() => a.evaluate(() => window.__hiddenCrew!.match()?.phase ?? null)).toBe('PLAYING');
    await expect.poll(() => bots.filter((b) => b !== bots[1] || infBot).every((b) => b.snap?.phase === 'PLAYING')).toBe(true);
    expect(bots.flatMap((b) => b.errors)).toEqual([]);
    expect(errors).toEqual([]);
  } finally {
    bots.forEach((b) => b.close());
  }
});
