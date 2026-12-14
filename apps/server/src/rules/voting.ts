import type { VoteOutcomeKind } from '@hidden-crew/shared';

export type VoteTarget = string | 'skip';

export interface VoteOutcome {
  kind: VoteOutcomeKind;
  ejectedId: string | null;
  /** Votos que contaram, na ordem em que chegaram. */
  votes: { from: string; target: VoteTarget }[];
}

/**
 * Apuração (regra pura e determinística):
 * - só contam votos de quem ainda está ativo, em alvo ainda ativo ou "pular";
 * - quem não votou se absteve (não conta para nada);
 * - um jogador é removido só com mais votos que qualquer outro jogador E mais que "pular";
 * - empate no topo entre jogadores → ninguém sai (tie); "pular" igual ou maior → ninguém sai (skip).
 */
export function tallyVotes(votes: ReadonlyMap<string, VoteTarget>, eligible: ReadonlySet<string>): VoteOutcome {
  const counted = [...votes]
    .filter(([from, target]) => eligible.has(from) && (target === 'skip' || eligible.has(target)))
    .map(([from, target]) => ({ from, target }));
  if (counted.length === 0) return { kind: 'no-votes', ejectedId: null, votes: [] };

  let skip = 0;
  const perPlayer = new Map<string, number>();
  for (const v of counted) {
    if (v.target === 'skip') skip++;
    else perPlayer.set(v.target, (perPlayer.get(v.target) ?? 0) + 1);
  }
  let top = 0;
  let leaders: string[] = [];
  for (const [id, n] of perPlayer) {
    if (n > top) {
      top = n;
      leaders = [id];
    } else if (n === top) leaders.push(id);
  }
  if (skip >= top) return { kind: 'skip', ejectedId: null, votes: counted };
  if (leaders.length > 1) return { kind: 'tie', ejectedId: null, votes: counted };
  return { kind: 'ejected', ejectedId: leaders[0] ?? null, votes: counted };
}
