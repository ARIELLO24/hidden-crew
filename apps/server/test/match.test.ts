import { describe, expect, it } from 'vitest';
import { MATCH_CONFIG, type ServerPayload, type TaskView } from '@hidden-crew/shared';
import type { PlayerState, Room } from '../src/rooms/Room.js';
import { MAP, addN, makeRoom } from './helpers.js';

type Snap = ServerPayload<'game:snapshot'>;

/** Sala já em PLAYING, com tripulação e infiltrados identificados. */
function started(n = 4, cfg: Parameters<typeof makeRoom>[0] = {}) {
  const { room, env } = makeRoom({ minPlayersToStart: 1, countdownMs: 0, meetingMs: 5_000, ...cfg });
  const players = addN(room, n).map((r) => r.player);
  players.forEach((p) => room.setReady(p.id, true));
  room.start(players[0]!.id);
  env.advance(1);
  room.step();
  expect(room.phase).toBe('PLAYING');
  const m = room.match!;
  const inf = players.filter((p) => m.teamOf(p.id) === 'infiltrator');
  const crew = players.filter((p) => m.teamOf(p.id) === 'crew');
  const snap = (p: PlayerState) => room.snapshotFor(p.id) as Snap;
  return { room, env, players, inf, crew, m, snap };
}

const point = (id: string) => MAP.interactables.find((i) => i.id === id)!.point;
/** Coloca o jogador 14 px abaixo do ponto de interação. */
const standAt = (p: PlayerState, id: string) => {
  const pt = point(id);
  p.pos = { x: pt.x, y: pt.y + 14 };
};
/** Espaço vazio no Átrio, longe de todos. */
const far = (p: PlayerState, dx: number) => {
  p.pos = { x: 27 * 16 + dx, y: 19 * 16 };
};

/** Resolve a tarefa aberta usando só o que o jogador vê. */
function solve(room: Room, p: PlayerState, view: TaskView): TaskView {
  let v = view;
  const act = (action: Parameters<Room['taskAction']>[2]) => {
    expect(room.taskAction(p.id, v.taskId, action).ok).toBe(true);
    v = room.match!.taskViewOf(p.id) ?? v;
  };
  if (v.kind === 'symbol-match') for (const g of v.target) act({ type: 'press-glyph', glyph: g });
  if (v.kind === 'calibration-order') {
    const order = v.cards.map((c, i) => [c, i] as const).sort((a, b) => a[0] - b[0]);
    for (const [, i] of order) act({ type: 'pick-card', index: i });
  }
  if (v.kind === 'frequency-align') {
    for (const param of ['amp', 'freq'] as const) {
      while (v.kind === 'frequency-align' && v.current[param] !== v.target[param])
        act({ type: 'tune', param, delta: v.current[param] < v.target[param] ? 1 : -1 });
    }
    act({ type: 'lock' });
  }
  return v;
}

describe('papéis', () => {
  it('4–6 jogadores têm 1 infiltrado; 7+ têm 2; infiltrados se conhecem', () => {
    for (const [n, expected] of [
      [4, 1],
      [6, 1],
      [7, 2],
      [10, 2],
    ] as const) {
      const { inf, crew, snap } = started(n);
      expect(inf).toHaveLength(expected);
      expect(crew).toHaveLength(n - expected);
      for (const i of inf) expect(snap(i).self.allies).toEqual(inf.filter((o) => o !== i).map((o) => o.id));
    }
  });

  it('snapshot da tripulação nunca contém papel alheio nem recargas de infiltrado', () => {
    const { crew, snap } = started(7);
    for (const c of crew) {
      const s = snap(c);
      expect(s.self.team).toBe('crew');
      expect(s.self.allies).toEqual([]);
      expect(s.self.deactivateReadyAt).toBeNull();
      expect(s.self.sabotageReadyAt).toBeNull();
      expect(JSON.stringify(s)).not.toContain('infiltrator');
    }
  });

  it('cada tripulante recebe tarefas distintas; infiltrados nenhuma', () => {
    const { inf, crew, snap } = started(5);
    for (const c of crew) {
      const tasks = snap(c).self.tasks!;
      expect(tasks).toHaveLength(MATCH_CONFIG.tasksPerCrew);
      expect(new Set(tasks.map((t) => t.id)).size).toBe(tasks.length);
    }
    expect(snap(inf[0]!).self.tasks).toEqual([]);
  });
});

describe('tarefas validadas no servidor', () => {
  it('conclui as três mecânicas e só credita depois da duração mínima', () => {
    const { room, env, crew, m, snap } = started(4);
    const c = crew[0]!;
    for (const t of snap(c).self.tasks!) {
      standAt(c, t.id);
      const r = room.interact(c.id, t.id);
      expect(r.ok).toBe(true);
      const view = solve(room, c, m.taskViewOf(c.id)!);
      expect(view.status).toBe('completed');
      room.step();
      // Ainda não creditada (resolvida rápido demais).
      expect(snap(c).self.tasks!.find((x) => x.id === t.id)!.done).toBe(false);
      env.advance(3_000);
      room.step();
      expect(snap(c).self.tasks!.find((x) => x.id === t.id)!.done).toBe(true);
    }
    expect(snap(c).crewTaskProgress).toBeCloseTo(4 / 12);
  });

  it('infiltrado e tripulante sem a tarefa recebem a mesma recusa', () => {
    const { room, inf, crew, snap } = started(4);
    const mine = new Set(snap(crew[0]!).self.tasks!.map((t) => t.id));
    const other = MAP.interactables.find((i) => i.kind === 'task' && !mine.has(i.id))!;
    standAt(crew[0]!, other.id);
    standAt(inf[0]!, other.id);
    const a = room.interact(crew[0]!.id, other.id);
    const b = room.interact(inf[0]!.id, other.id);
    expect(a).toEqual(b);
    expect(a).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
  });

  it('fora de alcance é recusado; afastar-se cancela a tarefa aberta', () => {
    const { room, env, crew, m, snap } = started(4);
    const c = crew[0]!;
    const t = snap(c).self.tasks![0]!;
    far(c, 0);
    expect(room.interact(c.id, t.id)).toMatchObject({ ok: false, code: 'OUT_OF_RANGE' });
    standAt(c, t.id);
    expect(room.interact(c.id, t.id).ok).toBe(true);
    expect(snap(c).self.openTask).toBe(t.id);
    far(c, 0);
    room.step();
    expect(m.taskViewOf(c.id)).toBeNull();
    expect(env.last(c.id, 'task:state')?.status).toBe('cancelled');
  });

  it('ação de tarefa sem tarefa aberta ou de outro jogador é recusada', () => {
    const { room, crew, snap } = started(4);
    const [a, b] = crew;
    const t = snap(a!).self.tasks![0]!;
    standAt(a!, t.id);
    room.interact(a!.id, t.id);
    expect(room.taskAction(b!.id, t.id, { type: 'lock' })).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
  });
});

describe('desativação e visão', () => {
  it('respeita papel, recarga inicial e alcance; deixa sinalizador; vítima vira espectador', () => {
    const { room, env, inf, crew, snap } = started(4);
    const i = inf[0]!;
    const [v, w] = crew;
    i.pos = { x: 30 * 16, y: 19 * 16 };
    v!.pos = { x: 30 * 16 + 10, y: 19 * 16 };
    expect(room.deactivate(i.id, v!.id)).toMatchObject({ ok: false, code: 'COOLDOWN' });
    env.advance(MATCH_CONFIG.initialCooldownMs);
    expect(room.deactivate(w!.id, v!.id)).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
    w!.pos = { x: 36 * 16, y: 25 * 16 };
    expect(room.deactivate(i.id, w!.id)).toMatchObject({ ok: false, code: 'OUT_OF_RANGE' });
    expect(room.deactivate(i.id, v!.id).ok).toBe(true);
    expect(room.deactivate(i.id, v!.id)).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });

    expect(snap(v!).self.active).toBe(false);
    // Quem está ativo não vê o espectador; o espectador vê todos e reconhece outros espectadores.
    expect(snap(w!).visible.map((p) => p.id)).not.toContain(v!.id);
    expect(snap(v!).visible.map((p) => p.id)).toEqual(expect.arrayContaining([i.id, w!.id]));
    // Sinalizador aparece para quem está perto.
    w!.pos = { x: 31 * 16, y: 19 * 16 };
    expect(snap(w!).beacons).toHaveLength(1);
    expect(snap(w!).beacons[0]!.color).toBe(v!.color);
  });

  it('a tripulação só recebe jogadores dentro do raio e sem parede no caminho', () => {
    const { crew, inf, snap } = started(4);
    const [a, b] = crew;
    far(a!, 0);
    far(b!, 3 * 16);
    expect(snap(a!).visible.map((p) => p.id)).toContain(b!.id);
    // Na sala de Energia: atrás de parede.
    b!.pos = { x: 10 * 16, y: 8 * 16 };
    expect(snap(a!).visible.map((p) => p.id)).not.toContain(b!.id);
    // Infiltrado enxerga mais longe que a tripulação.
    inf[0]!.pos = { x: 27 * 16 + 8 + 115, y: 19 * 16 };
    expect(snap(a!).visible.map((p) => p.id)).not.toContain(inf[0]!.id);
    expect(snap(inf[0]!).visible.map((p) => p.id)).toContain(a!.id);
  });
});

describe('sabotagens', () => {
  it('iluminação reduz a visão da tripulação até o reparo', () => {
    const { room, env, inf, crew, snap } = started(4);
    expect(room.sabotage(crew[0]!.id, 'lights')).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
    expect(room.sabotage(inf[0]!.id, 'lights')).toMatchObject({ ok: false, code: 'COOLDOWN' });
    env.advance(MATCH_CONFIG.initialCooldownMs);
    expect(room.sabotage(inf[0]!.id, 'lights').ok).toBe(true);
    expect(room.sabotage(inf[0]!.id, 'comms')).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
    expect(snap(crew[0]!).self.vision).toBe(MATCH_CONFIG.visionDimmed);
    expect(snap(inf[0]!).self.vision).toBe(MATCH_CONFIG.visionInfiltrator);
    expect(snap(crew[1]!).sabotage?.kind).toBe('lights');
    standAt(crew[0]!, 'console-lights');
    expect(room.interact(crew[0]!.id, 'console-lights').ok).toBe(true);
    expect(snap(crew[0]!).self.vision).toBe(MATCH_CONFIG.visionCrew);
    expect(snap(crew[0]!).sabotage).toBeNull();
  });

  it('comunicação suspensa esconde lista e progresso', () => {
    const { room, env, inf, crew, snap } = started(4);
    env.advance(MATCH_CONFIG.initialCooldownMs);
    room.sabotage(inf[0]!.id, 'comms');
    expect(snap(crew[0]!).self.tasks).toBeNull();
    expect(snap(crew[0]!).crewTaskProgress).toBeNull();
    standAt(crew[0]!, 'console-comms');
    room.interact(crew[0]!.id, 'console-comms');
    expect(snap(crew[0]!).self.tasks).toHaveLength(MATCH_CONFIG.tasksPerCrew);
  });

  it('restauração: dois consoles segurados ao mesmo tempo resolvem; prazo esgotado dá vitória aos infiltrados', () => {
    const ok = started(4);
    ok.env.advance(MATCH_CONFIG.initialCooldownMs);
    ok.room.sabotage(ok.inf[0]!.id, 'restore');
    const [a, b] = ok.crew;
    standAt(a!, 'console-restore-lab');
    expect(ok.room.interact(a!.id, 'console-restore-lab').ok).toBe(true);
    expect(ok.snap(a!).sabotage?.held).toEqual(['console-restore-lab']);
    // Reunião bloqueada durante a restauração.
    standAt(b!, 'console-meeting');
    expect(ok.room.interact(b!.id, 'console-meeting')).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
    standAt(b!, 'console-restore-maintenance');
    expect(ok.room.interact(b!.id, 'console-restore-maintenance').ok).toBe(true);
    expect(ok.snap(a!).sabotage).toBeNull();

    const lost = started(4);
    lost.env.advance(MATCH_CONFIG.initialCooldownMs);
    lost.room.sabotage(lost.inf[0]!.id, 'restore');
    lost.env.advance(MATCH_CONFIG.restoreDurationMs);
    lost.room.step();
    expect(lost.room.phase).toBe('FINISHED');
    expect(lost.env.last(lost.crew[0]!.id, 'match:result')).toMatchObject({ winner: 'infiltrator', reason: 'sabotage' });
  });

  it('segurar um console e se afastar solta o console', () => {
    const { room, env, inf, crew, snap } = started(4);
    env.advance(MATCH_CONFIG.initialCooldownMs);
    room.sabotage(inf[0]!.id, 'restore');
    standAt(crew[0]!, 'console-restore-lab');
    room.interact(crew[0]!.id, 'console-restore-lab');
    far(crew[0]!, 0);
    room.step();
    expect(snap(crew[1]!).sabotage?.held).toEqual([]);
  });
});

describe('reuniões', () => {
  it('relatar abre reunião, reposiciona, apaga sinalizadores e volta ao jogo depois do resultado', () => {
    const { room, env, inf, crew, snap } = started(5);
    const i = inf[0]!;
    const [v, w] = crew;
    env.advance(MATCH_CONFIG.initialCooldownMs);
    i.pos = { x: 30 * 16, y: 19 * 16 };
    v!.pos = { x: 30 * 16 + 10, y: 19 * 16 };
    room.deactivate(i.id, v!.id);
    w!.pos = { x: 31 * 16, y: 19 * 16 };
    const beacon = snap(w!).beacons[0]!;
    expect(room.interact(w!.id, beacon.id).ok).toBe(true);
    expect(room.phase).toBe('MEETING');
    expect(w!.pos).toEqual(MAP.spawns[w!.spawnIndex]);
    const meeting = env.last(i.id, 'meeting:state')!;
    expect(meeting).toMatchObject({ callerId: w!.id, reason: 'report', reportedColor: v!.color });
    expect(meeting.speakers).not.toContain(v!.id);

    expect(room.phrase(w!.id, 'suspicious', i.id).ok).toBe(true);
    expect(room.phrase(v!.id, 'where')).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
    expect(env.last(crew[2]!.id, 'meeting:state')!.lines).toEqual([{ from: w!.id, phraseId: 'suspicious', about: i.id }]);
    // Ações de jogo ficam bloqueadas durante a reunião.
    expect(room.deactivate(i.id, w!.id)).toMatchObject({ ok: false, code: 'WRONG_PHASE' });

    env.advance(5_000);
    room.step();
    expect(room.phase).toBe('RESOLUTION');
    env.advance(MATCH_CONFIG.resolutionDurationMs);
    room.step();
    expect(room.phase).toBe('PLAYING');
    expect(snap(w!).beacons).toEqual([]);
    // Recarga do infiltrado reinicia ao voltar.
    expect(snap(i).self.deactivateReadyAt).toBe(env.now() + MATCH_CONFIG.initialCooldownMs);
  });

  it('reunião de emergência: uma por jogador', () => {
    const { room, env, crew } = started(4);
    const c = crew[0]!;
    standAt(c, 'console-meeting');
    expect(room.interact(c.id, 'console-meeting').ok).toBe(true);
    env.advance(5_000);
    room.step();
    env.advance(MATCH_CONFIG.resolutionDurationMs);
    room.step();
    standAt(c, 'console-meeting');
    expect(room.interact(c.id, 'console-meeting')).toMatchObject({ ok: false, code: 'NOT_ALLOWED' });
  });

  it('frase fora da reunião é recusada', () => {
    const { room, crew } = started(4);
    expect(room.phrase(crew[0]!.id, 'agree')).toMatchObject({ ok: false, code: 'WRONG_PHASE' });
  });
});

describe('vitória', () => {
  it('paridade: infiltrados vencem quando igualam a tripulação ativa; papéis revelados', () => {
    const { room, env, inf, crew } = started(4);
    const i = inf[0]!;
    env.advance(MATCH_CONFIG.initialCooldownMs);
    for (const v of crew.slice(0, 2)) {
      i.pos = { x: 30 * 16, y: 19 * 16 };
      v.pos = { x: 30 * 16 + 10, y: 19 * 16 };
      expect(room.deactivate(i.id, v.id).ok).toBe(true);
      env.advance(MATCH_CONFIG.deactivateCooldownMs);
      room.step();
    }
    expect(room.phase).toBe('FINISHED');
    const result = env.last(crew[2]!.id, 'match:result')!;
    expect(result).toMatchObject({ winner: 'infiltrator', reason: 'parity' });
    expect(result.roles).toHaveLength(4);
    expect(result.roles.find((r) => r.id === i.id)?.team).toBe('infiltrator');
  });

  it('tarefas: tripulação vence ao concluir todas', () => {
    const { room, env, crew, m, snap } = started(4);
    for (const c of crew) {
      for (const t of snap(c).self.tasks!) {
        standAt(c, t.id);
        room.interact(c.id, t.id);
        solve(room, c, m.taskViewOf(c.id)!);
        env.advance(3_000);
        room.step();
      }
    }
    expect(room.phase).toBe('FINISHED');
    expect(env.last(crew[0]!.id, 'match:result')).toMatchObject({ winner: 'crew', reason: 'tasks' });
  });

  it('infiltrado que sai da sala dá vitória à tripulação; voltar ao lobby limpa a partida', () => {
    const { room, inf, crew, players } = started(4);
    room.removePlayer(inf[0]!.id);
    room.step();
    expect(room.phase).toBe('FINISHED');
    expect(room.result).toMatchObject({ winner: 'crew', reason: 'no-infiltrators' });
    // Quem saiu continua no resultado, com o papel revelado.
    expect(room.result!.roles.find((r) => r.id === inf[0]!.id)).toMatchObject({ team: 'infiltrator', left: true, name: inf[0]!.name });
    const host = players.find((p) => p.id === room.hostId)!;
    expect(room.returnToLobby(host.id).ok).toBe(true);
    expect(room.match).toBeNull();
    expect(room.snapshotFor(crew[0]!.id)!.self.team).toBeNull();
  });

  it('quem reconecta recebe de novo a reunião e o resultado', () => {
    const { room, env, crew } = started(4);
    const c = crew[0]!;
    standAt(c, 'console-meeting');
    room.interact(c.id, 'console-meeting');
    const before = env.sent.length;
    room.welcome(crew[1]!.id);
    expect(env.sent.slice(before).map((s) => s.event)).toEqual(['meeting:state']);
  });
});
