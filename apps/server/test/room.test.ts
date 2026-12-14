import { describe, expect, it } from 'vitest';
import { GAME_CONFIG, PLAYER_COLOR_IDS, SelfStateSchema, ServerMessages } from '@hidden-crew/shared';
import { MAX_INPUT_BUDGET } from '../src/simulation/inputQueue.js';
import { addN, makeManager, makeRoom, MAP } from './helpers.js';

const TICK_DIST = GAME_CONFIG.playerSpeed / GAME_CONFIG.tickRate;

describe('entrada na sala', () => {
  it('primeiro jogador vira anfitrião, recebe spawn e cor livres', () => {
    const { room } = makeRoom();
    const [a, b] = addN(room, 2);
    expect(room.hostId).toBe(a!.player.id);
    expect(a!.player.color).not.toBe(b!.player.color);
    expect(a!.player.pos).not.toEqual(b!.player.pos);
    expect(a!.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
  });

  it('respeita cor pedida quando livre e escolhe outra quando ocupada', () => {
    const { room } = makeRoom();
    const a = room.addPlayer('Ana', 'teal');
    const b = room.addPlayer('Bia', 'teal');
    expect(a.ok && a.player.color).toBe('teal');
    expect(b.ok && b.player.color).not.toBe('teal');
  });

  it('recusa nome repetido (sem diferenciar maiúsculas)', () => {
    const { room } = makeRoom();
    room.addPlayer('Ana');
    expect(room.addPlayer('ANA')).toMatchObject({ ok: false, code: 'NAME_TAKEN' });
  });

  it('recusa sala cheia', () => {
    const { room } = makeRoom({ maxPlayersPerRoom: 4 });
    addN(room, 4);
    expect(room.addPlayer('Extra')).toMatchObject({ ok: false, code: 'ROOM_FULL' });
  });

  it('recusa entrar com partida em andamento', () => {
    // Com 2 jogadores seria 1 contra 1 (vitória imediata por paridade): usa 3.
    const { room, env } = makeRoom({ minPlayersToStart: 3, countdownMs: 0 });
    const players = addN(room, 3);
    for (const p of players) room.setReady(p.player.id, true);
    expect(room.start(players[0]!.player.id).ok).toBe(true);
    env.advance(50);
    room.step();
    expect(room.phase).toBe('PLAYING');
    expect(room.addPlayer('Tarde')).toMatchObject({ ok: false, code: 'ROOM_IN_PROGRESS' });
  });
});

describe('lobby', () => {
  it('troca de cor recusa cor de outro jogador', () => {
    const { room } = makeRoom();
    const [a, b] = addN(room, 2);
    expect(room.setColor(a!.player.id, b!.player.color)).toMatchObject({ ok: false, code: 'COLOR_TAKEN' });
    const free = PLAYER_COLOR_IDS.find((c) => c !== a!.player.color && c !== b!.player.color)!;
    expect(room.setColor(a!.player.id, free).ok).toBe(true);
  });

  it('só o anfitrião inicia, e só com mínimo de jogadores prontos', () => {
    const { room } = makeRoom();
    const players = addN(room, 4);
    const [host, guest] = players;
    expect(room.start(guest!.player.id)).toMatchObject({ ok: false, code: 'NOT_HOST' });
    expect(room.start(host!.player.id)).toMatchObject({ ok: false, code: 'CANNOT_START' });
    players.forEach((p) => room.setReady(p.player.id, true));
    expect(room.start(host!.player.id).ok).toBe(true);
    expect(room.phase).toBe('COUNTDOWN');
  });

  it('contagem é cancelada se alguém desmarca pronto; conclui para PLAYING e reposiciona', () => {
    const { room, env } = makeRoom();
    const players = addN(room, 4);
    players.forEach((p) => room.setReady(p.player.id, true));
    room.start(players[0]!.player.id);
    room.setReady(players[1]!.player.id, false);
    room.step();
    expect(room.phase).toBe('LOBBY');

    room.setReady(players[1]!.player.id, true);
    room.start(players[0]!.player.id);
    players[0]!.player.pos = { x: 999, y: 999 };
    env.advance(4_999);
    room.step();
    expect(room.phase).toBe('COUNTDOWN');
    env.advance(1);
    room.step();
    expect(room.phase).toBe('PLAYING');
    expect(players[0]!.player.pos).toEqual(MAP.spawns[players[0]!.player.spawnIndex]);
  });

  it('anfitrião encerra partida e todos voltam ao lobby sem pronto', () => {
    const { room, env } = makeRoom({ minPlayersToStart: 1, countdownMs: 0 });
    const [a] = addN(room, 1);
    room.setReady(a!.player.id, true);
    room.start(a!.player.id);
    env.advance(1);
    room.step();
    expect(room.returnToLobby(a!.player.id).ok).toBe(true);
    expect(room.phase).toBe('LOBBY');
    expect(a!.player.ready).toBe(false);
  });

  it('anfitrião passa ao próximo conectado quando sai', () => {
    const { room } = makeRoom();
    const [a, b, c] = addN(room, 3);
    room.disconnect(b!.player.id);
    room.removePlayer(a!.player.id);
    expect(room.hostId).toBe(c!.player.id);
  });
});

describe('movimento autoritativo', () => {
  it('cada entrada vale um tick de movimento e é confirmada por ackSeq', () => {
    const { room, env } = makeRoom();
    const [a] = addN(room, 1);
    const start = { ...a!.player.pos };
    room.pushInput(a!.player.id, 1, { x: 1, y: 0 });
    room.step();
    expect(a!.player.pos.x).toBeCloseTo(start.x + TICK_DIST, 6);
    const snap = env.last(a!.player.id, 'game:snapshot')!;
    expect(snap.self.ackSeq).toBe(1);
    expect(snap.self.pos).toEqual(a!.player.pos);
  });

  it('ignora seq repetido ou antigo', () => {
    const { room } = makeRoom();
    const [a] = addN(room, 1);
    expect(room.pushInput(a!.player.id, 5, { x: 1, y: 0 })).toBe('accepted');
    expect(room.pushInput(a!.player.id, 5, { x: 1, y: 0 })).toBe('duplicate');
    expect(room.pushInput(a!.player.id, 3, { x: 1, y: 0 })).toBe('duplicate');
  });

  it('não deixa andar mais rápido que 1 entrada por tick no longo prazo (anti speedhack)', () => {
    const { room } = makeRoom();
    const [a] = addN(room, 1);
    const start = { ...a!.player.pos };
    for (let s = 1; s <= 30; s++) room.pushInput(a!.player.id, s, { x: 0, y: 1 });
    for (let t = 0; t < 5; t++) room.step();
    // Orçamento inicial + 1 por tick, limitado: nunca 30 entradas em 5 ticks.
    const moved = a!.player.pos.y - start.y;
    expect(moved).toBeLessThanOrEqual(TICK_DIST * (MAX_INPUT_BUDGET + 5) + 1e-9);
    expect(a!.player.inputs.size).toBeGreaterThan(0);
  });

  it('não atravessa paredes mesmo com muitas entradas', () => {
    const { room } = makeRoom();
    const [a] = addN(room, 1);
    for (let s = 1; s <= 200; s++) {
      room.pushInput(a!.player.id, s, { x: 0, y: -1 });
      room.step();
    }
    expect(a!.player.pos.y).toBeGreaterThanOrEqual(17 * 16 + GAME_CONFIG.playerHitbox.height / 2 - 1e-9);
  });
});

describe('snapshots e privacidade', () => {
  it('snapshot é específico por destinatário e passa no schema do protocolo', () => {
    const { room, env } = makeRoom();
    const [a, b] = addN(room, 2);
    room.step();
    const snapA = env.last(a!.player.id, 'game:snapshot')!;
    expect(ServerMessages['game:snapshot'].safeParse(snapA).success).toBe(true);
    expect(snapA.self.id).toBe(a!.player.id);
    expect(snapA.visible.map((v) => v.id)).toEqual([b!.player.id]);
    // Outros jogadores nunca carregam campos privados.
    const keys = Object.keys(snapA.visible[0]!);
    expect(keys).not.toContain('team');
    expect(keys).not.toContain('tasks');
    expect(keys).not.toContain('tokenHash');
    expect(SelfStateSchema.safeParse(snapA.self).success).toBe(true);
  });

  it('estado do lobby não inclui tokens', () => {
    const { room } = makeRoom();
    addN(room, 2);
    const state = room.lobbyState();
    expect(ServerMessages['room:state'].safeParse(state).success).toBe(true);
    expect(JSON.stringify(state)).not.toMatch(/token/i);
  });
});

describe('reconexão', () => {
  it('reconecta com o token dentro do prazo e gira o token', () => {
    const { room, env } = makeRoom();
    const [a] = addN(room, 2);
    room.disconnect(a!.player.id);
    env.advance(10_000);
    room.step();
    const r = room.reconnect(a!.token);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.player.id).toBe(a!.player.id);
    expect(r.token).not.toBe(a!.token);
    expect(room.reconnect(a!.token)).toMatchObject({ ok: false, code: 'RECONNECT_FAILED' });
  });

  it('remove o jogador após o prazo de reconexão', () => {
    const { room, env } = makeRoom();
    const [a] = addN(room, 2);
    room.disconnect(a!.player.id);
    env.advance(30_000);
    room.step();
    expect(room.players.has(a!.player.id)).toBe(false);
    expect(room.reconnect(a!.token).ok).toBe(false);
  });

  it('descarta entradas pendentes e aceita a numeração a partir do último ack', () => {
    const { room } = makeRoom();
    const [a] = addN(room, 1);
    for (let s = 1; s <= 8; s++) room.pushInput(a!.player.id, s, { x: 1, y: 0 });
    room.step(); // processa 2 (orçamento inicial 1 + 1)
    const ack = a!.player.inputs.lastProcessedSeq;
    room.disconnect(a!.player.id);
    room.reconnect(a!.token);
    expect(a!.player.inputs.size).toBe(0);
    expect(room.pushInput(a!.player.id, ack + 1, { x: 1, y: 0 })).toBe('accepted');
  });

  it('token inválido é recusado', () => {
    const { room } = makeRoom();
    addN(room, 1);
    expect(room.reconnect('x'.repeat(43)).ok).toBe(false);
  });
});

describe('RoomManager', () => {
  it('gera códigos únicos mesmo com colisão e respeita limite de salas', () => {
    const { manager } = makeManager();
    const r1 = manager.create('Ana');
    const r2 = manager.create('Bia');
    expect(r1.ok && r2.ok).toBe(true);
    if (r1.ok && r2.ok) expect(r1.room.code).not.toBe(r2.room.code);
    manager.create('Caio');
    expect(manager.create('Duda')).toMatchObject({ ok: false, code: 'SERVER_FULL' });
  });

  it('sala inexistente retorna ROOM_NOT_FOUND', () => {
    const { manager } = makeManager();
    expect(manager.join('ZZZZZZ', 'Ana')).toMatchObject({ ok: false, code: 'ROOM_NOT_FOUND' });
  });

  it('remove salas vazias e abandonadas', () => {
    const { manager, env } = makeManager({ roomIdleTimeoutMs: 60_000 });
    const r = manager.create('Ana');
    if (!r.ok) throw new Error();
    r.room.removePlayer(r.player.id);
    manager.tickAll();
    expect(manager.rooms.size).toBe(0);

    manager.create('Bia');
    env.advance(60_001);
    manager.tickAll();
    expect(manager.rooms.size).toBe(0);
  });
});
