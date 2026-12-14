import { describe, expect, it } from 'vitest';
import { MATCH_CONFIG } from '@hidden-crew/shared';
import type { PlayerState, Room } from '../src/rooms/Room.js';
import { tallyVotes, type VoteTarget } from '../src/rules/voting.js';
import { MAP, started, type fakeEnv } from './helpers.js';

const all = (...ids: string[]) => new Set(ids);
const votes = (...pairs: [string, VoteTarget][]) => new Map(pairs);

describe('apuração (regra pura)', () => {
  it('maioria simples remove; quem não votou se absteve', () => {
    const r = tallyVotes(votes(['a', 'c'], ['b', 'c'], ['d', 'skip']), all('a', 'b', 'c', 'd', 'e'));
    expect(r).toMatchObject({ kind: 'ejected', ejectedId: 'c' });
    expect(r.votes).toHaveLength(3);
  });

  it('empate no topo entre jogadores não remove ninguém', () => {
    expect(tallyVotes(votes(['a', 'c'], ['b', 'd'], ['c', 'd'], ['d', 'c'], ['e', 'skip']), all('a', 'b', 'c', 'd', 'e'))).toMatchObject({ kind: 'tie', ejectedId: null });
  });

  it('"pular" igual ou maior que o mais votado não remove ninguém', () => {
    expect(tallyVotes(votes(['a', 'c'], ['b', 'skip']), all('a', 'b', 'c'))).toMatchObject({ kind: 'skip', ejectedId: null });
    expect(tallyVotes(votes(['a', 'skip'], ['b', 'skip'], ['c', 'a']), all('a', 'b', 'c'))).toMatchObject({ kind: 'skip' });
  });

  it('sem votos válidos: ninguém sai', () => {
    expect(tallyVotes(new Map(), all('a', 'b'))).toEqual({ kind: 'no-votes', ejectedId: null, votes: [] });
  });

  it('votos de quem saiu ou em quem saiu são descartados', () => {
    // "x" saiu: o voto dele em "c" e o voto de "a" nele não contam.
    const r = tallyVotes(votes(['x', 'c'], ['a', 'x'], ['b', 'c']), all('a', 'b', 'c'));
    expect(r).toMatchObject({ kind: 'ejected', ejectedId: 'c', votes: [{ from: 'b', target: 'c' }] });
  });
});

type Env = ReturnType<typeof fakeEnv>;

/** Abre uma reunião de emergência e leva até a fase VOTING. */
function toVoting(room: Room, env: Env, caller: PlayerState) {
  const pt = MAP.interactables.find((i) => i.id === 'console-meeting')!.point;
  caller.pos = { x: pt.x, y: pt.y + 14 };
  expect(room.interact(caller.id, 'console-meeting').ok).toBe(true);
  expect(room.vote(caller.id, 'skip')).toMatchObject({ ok: false, code: 'WRONG_PHASE' });
  env.advance(5_000);
  room.step();
  expect(room.phase).toBe('VOTING');
}

describe('votação na sala', () => {
  it('um voto por jogador, sem votar em si; quem votou é público, em quem não', () => {
    const { room, env, crew, inf } = started(5);
    const [a, b, c] = crew;
    toVoting(room, env, a!);
    expect(room.vote(a!.id, a!.id)).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
    expect(room.vote(a!.id, inf[0]!.id).ok).toBe(true);
    expect(room.vote(a!.id, 'skip')).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
    expect(room.vote(b!.id, 'nao-existe')).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });

    const seen = env.last(c!.id, 'meeting:state')!;
    expect(seen).toMatchObject({ stage: 'voting', voted: [a!.id], myVote: null, outcome: null });
    expect(env.last(a!.id, 'meeting:state')!.myVote).toBe(inf[0]!.id);
    // Frases continuam liberadas na votação.
    expect(room.phrase(b!.id, 'agree').ok).toBe(true);
  });

  it('acaba antes do prazo quando todos votam; remover o infiltrado dá vitória só depois da resolução', () => {
    const { room, env, players, inf, crew } = started(4);
    toVoting(room, env, crew[0]!);
    for (const p of players) if (p !== inf[0]) expect(room.vote(p.id, inf[0]!.id).ok).toBe(true);
    expect(room.vote(inf[0]!.id, crew[0]!.id).ok).toBe(true);
    room.step();
    expect(room.phase).toBe('RESOLUTION');
    const res = env.last(crew[1]!.id, 'meeting:state')!;
    expect(res.stage).toBe('resolution');
    expect(res.outcome).toMatchObject({ kind: 'ejected', ejectedId: inf[0]!.id });
    expect(res.outcome!.votes).toHaveLength(4);
    // O papel do removido não aparece na reunião.
    expect(JSON.stringify(res)).not.toContain('infiltrator');
    expect(room.snapshotFor(inf[0]!.id)!.self.active).toBe(false);

    env.advance(MATCH_CONFIG.resolutionDurationMs);
    room.step();
    expect(room.phase).toBe('FINISHED');
    expect(room.result).toMatchObject({ winner: 'crew', reason: 'no-infiltrators' });
    expect(room.result!.roles.find((r) => r.id === inf[0]!.id)).toMatchObject({ ejected: true, left: false, active: false });
  });

  it('remover tripulante: jogo continua; espectador removido não vota', () => {
    const { room, env, inf, crew } = started(5);
    const [a, b, c, d] = crew;
    toVoting(room, env, a!);
    for (const p of [a, b, c]) room.vote(p!.id, d!.id);
    env.advance(5_000);
    room.step();
    expect(env.last(a!.id, 'meeting:state')!.outcome).toMatchObject({ kind: 'ejected', ejectedId: d!.id });
    env.advance(MATCH_CONFIG.resolutionDurationMs);
    room.step();
    expect(room.phase).toBe('PLAYING');

    toVoting(room, env, b!);
    expect(room.vote(d!.id, inf[0]!.id)).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
    expect(room.vote(a!.id, d!.id)).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
  });

  it('empate não remove ninguém', () => {
    const { room, env, inf, crew } = started(4);
    const [a, b] = crew;
    toVoting(room, env, a!);
    room.vote(a!.id, inf[0]!.id);
    room.vote(b!.id, crew[2]!.id);
    env.advance(5_000);
    room.step();
    expect(env.last(a!.id, 'meeting:state')!.outcome).toMatchObject({ kind: 'tie', ejectedId: null });
    expect(room.match!.activeIds().size).toBe(4);
  });

  it('remover tripulante que leva à paridade dá vitória aos infiltrados depois da resolução', () => {
    const { room, env, inf, crew } = started(4);
    room.removePlayer(crew[2]!.id);
    room.step();
    expect(room.phase).toBe('PLAYING');
    toVoting(room, env, crew[0]!);
    room.vote(inf[0]!.id, crew[0]!.id);
    room.vote(crew[1]!.id, crew[0]!.id);
    room.vote(crew[0]!.id, 'skip');
    room.step();
    expect(room.phase).toBe('RESOLUTION');
    env.advance(MATCH_CONFIG.resolutionDurationMs);
    room.step();
    expect(room.result).toMatchObject({ winner: 'infiltrator', reason: 'parity' });
  });
});

describe('desconexão durante a votação', () => {
  it('não espera quem caiu; o voto já dado continua valendo', () => {
    const { room, env, inf, crew } = started(5);
    const [a, b, c, d] = crew;
    toVoting(room, env, a!);
    room.vote(d!.id, inf[0]!.id);
    room.disconnect(d!.id);
    room.disconnect(c!.id);
    for (const p of [a, b]) room.vote(p!.id, inf[0]!.id);
    room.vote(inf[0]!.id, 'skip');
    room.step();
    expect(room.phase).toBe('RESOLUTION');
    const out = env.last(a!.id, 'meeting:state')!.outcome!;
    expect(out).toMatchObject({ kind: 'ejected', ejectedId: inf[0]!.id });
    expect(out.votes.map((v) => v.from)).toContain(d!.id);
  });

  it('voto de quem expirou é descartado; quem reconecta recebe a votação e o próprio voto', () => {
    const { room, env, inf, crew } = started(5);
    const [a, b, c] = crew;
    toVoting(room, env, a!);
    room.vote(a!.id, c!.id);
    room.vote(b!.id, inf[0]!.id);

    // "b" cai e volta: recebe o estado com o próprio voto.
    room.disconnect(b!.id);
    const before = env.sent.length;
    room.welcome(b!.id);
    const resent = env.sent.slice(before).find((s) => s.event === 'meeting:state')!.payload as { stage: string; myVote: string };
    expect(resent).toMatchObject({ stage: 'voting', myVote: inf[0]!.id });

    // "b" não volta a tempo: o voto dele sai da apuração.
    env.advance(4_000);
    room.removePlayer(b!.id);
    env.advance(1_000);
    room.step();
    expect(env.last(a!.id, 'meeting:state')!.outcome).toMatchObject({ kind: 'ejected', ejectedId: c!.id, votes: [{ from: a!.id, target: c!.id }] });
  });
});

describe('revanche', () => {
  it('só o anfitrião, só no resultado; começa nova partida com os conectados', () => {
    const { room, env, players, inf, crew } = started(5);
    expect(room.rematch(room.hostId)).toMatchObject({ ok: false, code: 'WRONG_PHASE' });
    room.disconnect(crew[3]!.id);
    room.removePlayer(inf[0]!.id);
    room.step();
    expect(room.phase).toBe('FINISHED');
    const host = players.find((p) => p.id === room.hostId)!;
    const other = crew.find((p) => p.id !== room.hostId)!;
    expect(room.rematch(other.id)).toMatchObject({ ok: false, code: 'NOT_HOST' });

    expect(room.rematch(host.id).ok).toBe(true);
    expect(room.phase).toBe('COUNTDOWN');
    expect(room.result).toBeNull();
    expect(room.players.get(crew[3]!.id)!.ready).toBe(false);
    env.advance(1);
    room.step();
    expect(room.phase).toBe('PLAYING');
    expect(room.match!.players.size).toBe(4);
  });

  it('recusa sem jogadores conectados suficientes', () => {
    const { room, players, inf } = started(4, { minPlayersToStart: 4 });
    room.removePlayer(inf[0]!.id);
    room.step();
    expect(room.phase).toBe('FINISHED');
    const host = players.find((p) => p.id === room.hostId)!;
    expect(room.rematch(host.id)).toMatchObject({ ok: false, code: 'CANNOT_START' });
    expect(room.phase).toBe('FINISHED');
  });
});
