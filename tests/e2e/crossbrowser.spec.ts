import { expect, firefox, test } from '@playwright/test';
import { trackErrors } from './helpers';
import { createRoom, joinRoom, players, waitWorld } from './online';

/**
 * Chromium (A, anfitrião) + Firefox (B) na mesma sala. Roda em projeto próprio, depois dos demais,
 * porque abre um terceiro navegador e disputaria CPU com os outros workers.
 */
test('dois navegadores (Chromium + Firefox): sala, sincronia, início, recarga e saída', async ({ page: a }) => {
  // Na primeira execução o Vite ainda otimiza dependências para o Firefox; já levou 2,2 min sob carga.
  test.setTimeout(240_000);

  const fx = await firefox.launch();
  try {
    const b = await fx.newPage({ viewport: { width: 1280, height: 800 } });
    const errA = trackErrors(a);
    const errB = trackErrors(b);

    // 1. Criar e entrar pelo código (minúsculas são aceitas).
    const code = await createRoom(a, 'Ana');
    await joinRoom(b, 'Bia', code.toLowerCase());
    await expect(players(a)).toHaveCount(2);
    await expect(players(b)).toHaveCount(2);
    await expect(a.locator('[data-player="Ana"]')).toContainText('anfitrião');
    await Promise.all([waitWorld(a), waitWorld(b)]);
    await b.waitForFunction(() => window.__hiddenCrew!.remotes().length === 1);

    // 2. Movimento de A chega a B na mesma posição autoritativa.
    await a.locator('canvas').click({ position: { x: 100, y: 100 } });
    await a.keyboard.down('KeyD');
    await a.waitForTimeout(600);
    await a.keyboard.up('KeyD');
    await expect
      .poll(async () => {
        const self = await a.evaluate(() => window.__hiddenCrew!.getPlayer());
        const seen = await b.evaluate(() => window.__hiddenCrew!.remotes()[0]!.pos);
        return Math.hypot(self.x - seen.x, self.y - seen.y);
      })
      .toBeLessThan(0.5);
    const moved = await a.evaluate(() => window.__hiddenCrew!.getPlayer());
    expect(moved.x).toBeGreaterThan(0);

    // 3. Troca de cor aparece para o outro jogador; cor ocupada fica indisponível.
    await b.getByRole('button', { name: 'Cobalto', exact: true }).click();
    await expect.poll(() => a.evaluate(() => window.__hiddenCrew!.remotes()[0]!.color)).toBe('cobalt');
    await expect(a.getByRole('button', { name: 'Cobalto (em uso)' })).toBeDisabled();

    // 4. Pronto + iniciar → contagem → partida. Com 2 jogadores é 1 contra 1: o infiltrado vence na hora
    //    (paridade), e os dois veem o resultado com os papéis revelados. O anfitrião volta ao lobby.
    const start = a.getByRole('button', { name: 'Iniciar partida' });
    await expect(start).toBeDisabled();
    await a.getByRole('button', { name: 'Estou pronto' }).click();
    await b.getByRole('button', { name: 'Estou pronto' }).click();
    await expect(start).toBeEnabled();
    await start.click();
    await expect(b.getByText(/A partida começa em/)).toBeVisible();
    for (const p of [a, b]) {
      const result = p.getByTestId('match-result');
      await expect(result).toBeVisible({ timeout: 10_000 });
      await expect(result).toContainText('Vitória dos infiltrados');
      await expect(result).toContainText('Os infiltrados igualaram a tripulação ativa.');
      await expect(result.getByText('Infiltrados', { exact: true })).toHaveCount(1);
    }
    await expect(b.getByText('Aguardando o anfitrião escolher revanche ou voltar ao lobby…')).toBeVisible();
    await a.getByRole('button', { name: 'Voltar ao lobby' }).click();
    await expect(b.getByRole('button', { name: 'Estou pronto' })).toBeVisible();

    // 5. Recarregar a aba retoma a mesma sala, como o mesmo jogador.
    await b.reload();
    await expect(b.getByTestId('room-code')).toHaveText(code);
    await expect(players(b)).toHaveCount(2);
    await expect(b.locator('[data-player="Bia"]')).toContainText('(você)');
    await expect(players(a)).toHaveCount(2);

    // 6. Anfitrião sai: B assume como anfitrião.
    await a.getByRole('button', { name: 'Sair da sala' }).click();
    await expect(a.getByRole('button', { name: /Treinamento local/ })).toBeVisible();
    await expect(players(b)).toHaveCount(1);
    await expect(b.locator('[data-player="Bia"]')).toContainText('anfitrião');

    const maxCorr = await b.evaluate(() => window.__hiddenCrew!.maxCorrection());
    expect(maxCorr).toBeLessThan(2);
    expect(errA).toEqual([]);
    expect(errB).toEqual([]);
  } finally {
    await fx.close();
  }
});
