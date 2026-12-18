import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { io as ioc, type Socket } from 'socket.io-client';
import { GAME_CONFIG, ServerMessages, type ServerEvent, type ServerPayload } from '@hidden-crew/shared';
import { createApp, type App } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { silentLogger } from '../src/logger.js';

const ORIGIN = 'http://127.0.0.1:5173';
let app: App;
let url: string;
const clients: Socket[] = [];

beforeEach(async () => {
  const cfg = loadConfig({ PORT: '1', MIN_PLAYERS_TO_START: '2', COUNTDOWN_MS: '200', RECONNECT_GRACE_MS: '3000' });
  app = createApp({ ...cfg, port: 0 }, silentLogger);
  const port = await app.listen();
  url = `http://127.0.0.1:${port}`;
});

afterEach(async () => {
  clients.splice(0).forEach((c) => c.disconnect());
  await app.close();
});

function connect(origin = ORIGIN): Socket {
  const s = ioc(url, { transports: ['websocket'], extraHeaders: { origin }, reconnection: false, forceNew: true });
  clients.push(s);
  return s;
}

function next<E extends ServerEvent>(s: Socket, event: E, pred: (p: ServerPayload<E>) => boolean = () => true, ms = 3000) {
  return new Promise<ServerPayload<E>>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`timeout esperando ${event}`)), ms);
    const handler = (p: ServerPayload<E>) => {
      if (!pred(p)) return;
      clearTimeout(timer);
      s.off(event, handler as never);
      resolve(p);
    };
    s.on(event, handler as never);
  });
}

async function createRoom(name = 'Ana') {
  const s = connect();
  const joined = next(s, 'room:joined');
  s.emit('room:create', { name });
  return { s, joined: await joined };
}

describe('servidor real', () => {
  it('health check responde com contagem de salas', async () => {
    const res = await fetch(`${url}/health`);
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ status: 'ok', rooms: 0, players: 0 });
  });

  it('recusa conexão de origem não permitida, inclusive via WebSocket', async () => {
    const s = connect('https://evil.example');
    const err = await new Promise<Error>((resolve) => s.on('connect_error', resolve));
    expect(err).toBeTruthy();
    expect(s.connected).toBe(false);
  });

  it('dois clientes: criar, entrar por código, ver lobby e sincronizar movimento', async () => {
    const { s: a, joined: ja } = await createRoom('Ana');
    expect(ja.isHost).toBe(true);
    expect(ServerMessages['room:joined'].safeParse(ja).success).toBe(true);

    const b = connect();
    const lobbyB = next(b, 'room:state', (st) => st.players.length === 2);
    const lobbyA = next(a, 'room:state', (st) => st.players.length === 2);
    b.emit('room:join', { code: ja.code.toLowerCase(), name: 'Bia' });
    const jb = await next(b, 'room:joined');
    expect(jb.isHost).toBe(false);
    const [stA, stB] = await Promise.all([lobbyA, lobbyB]);
    expect(stA.players.map((p) => p.name)).toEqual(['Ana', 'Bia']);
    expect(stB.hostId).toBe(ja.playerId);

    // A anda para a direita por 10 ticks; B precisa ver A deslocado.
    const before = await next(b, 'game:snapshot', (sn) => sn.visible.length === 1);
    const x0 = before.visible[0]!.pos.x;
    for (let seq = 1; seq <= 10; seq++) a.emit('player:input', { seq, dir: { x: 1, y: 0 } });
    const ackA = await next(a, 'game:snapshot', (sn) => sn.self.ackSeq === 10);
    const seenByB = await next(b, 'game:snapshot', (sn) => sn.visible[0]!.pos.x >= ackA.self.pos.x);
    expect(seenByB.visible[0]!.pos.x - x0).toBeCloseTo((GAME_CONFIG.playerSpeed / GAME_CONFIG.tickRate) * 10, 3);
    expect(seenByB.visible[0]).not.toHaveProperty('team');
  });

  it('rejeita mensagens inválidas, eventos desconhecidos e ações fora da sala', async () => {
    const s = connect();
    await new Promise<void>((r) => s.on('connect', () => r()));
    const e1 = next(s, 'game:error');
    s.emit('room:create', { name: '<script>' });
    expect((await e1).code).toBe('INVALID_MESSAGE');
    const e2 = next(s, 'game:error');
    s.emit('admin:win', {});
    expect((await e2).code).toBe('INVALID_MESSAGE');
    const e3 = next(s, 'game:error');
    s.emit('lobby:ready', { ready: true });
    expect((await e3).code).toBe('NOT_IN_ROOM');
  });

  it('não aceita papel, posição ou conclusão vindos do cliente', async () => {
    const { s } = await createRoom();
    const err = next(s, 'game:error');
    s.emit('player:input', { seq: 1, dir: { x: 1, y: 0 }, pos: { x: 500, y: 500 } });
    expect((await err).code).toBe('INVALID_MESSAGE');
    const snap = await next(s, 'game:snapshot');
    expect(snap.self.pos.x).toBeLessThan(500);
    expect(snap.self.team).toBeNull();
  });

  it('limita a taxa e desconecta abusos persistentes', async () => {
    const { s } = await createRoom();
    const limited = next(s, 'game:error', (e) => e.code === 'RATE_LIMITED');
    const gone = new Promise((r) => s.on('disconnect', r));
    for (let i = 0; i < 200; i++) s.emit('lobby:ready', { ready: i % 2 === 0 });
    await limited;
    await gone;
  });

  it('só o anfitrião inicia; contagem leva a PLAYING com dois prontos', async () => {
    const { s: a, joined: ja } = await createRoom();
    const b = connect();
    b.emit('room:join', { code: ja.code, name: 'Bia' });
    await next(b, 'room:joined');
    const notHost = next(b, 'game:error');
    b.emit('lobby:start', {});
    expect((await notHost).code).toBe('NOT_HOST');
    a.emit('lobby:ready', { ready: true });
    b.emit('lobby:ready', { ready: true });
    await next(a, 'room:state', (st) => st.players.every((p) => p.ready));
    a.emit('lobby:start', {});
    await next(a, 'room:state', (st) => st.phase === 'COUNTDOWN' && st.phaseEndsAt !== null);
    await next(b, 'room:state', (st) => st.phase === 'PLAYING');
  });

  it('partida com 3: papel privado por destinatário; ações novas passam pela validação e pelas regras', async () => {
    const { s: a, joined: ja } = await createRoom();
    const others = ['Bia', 'Caio'].map((name) => {
      const c = connect();
      c.emit('room:join', { code: ja.code, name });
      return c;
    });
    await Promise.all(others.map((c) => next(c, 'room:joined')));
    const all = [a, ...others];
    all.forEach((c) => c.emit('lobby:ready', { ready: true }));
    await next(a, 'room:state', (st) => st.players.length === 3 && st.players.every((p) => p.ready));
    a.emit('lobby:start', {});
    const snaps = await Promise.all(all.map((c) => next(c, 'game:snapshot', (x) => x.phase === 'PLAYING' && x.self.team !== null)));
    const teams = snaps.map((x) => x.self.team);
    expect(teams.filter((t) => t === 'infiltrator')).toHaveLength(1);
    for (const x of snaps) {
      // Nenhum snapshot traz o papel de outro jogador.
      expect(JSON.stringify(x.visible)).not.toMatch(/crew|infiltrator/);
      expect(ServerMessages['game:snapshot'].safeParse(x).success).toBe(true);
    }
    const crewIdx = teams.indexOf('crew');
    const crew = all[crewIdx]!;
    const expectError = async (send: () => void, code: string) => {
      const err = next(crew, 'game:error');
      send();
      expect((await err).code).toBe(code);
    };
    await expectError(() => crew.emit('sabotage:start', { seq: 1, kind: 'lights' }), 'NOT_ALLOWED');
    await expectError(() => crew.emit('player:interact', { seq: 2, targetId: 'task-lab-calibration' }), 'OUT_OF_RANGE');
    await expectError(() => crew.emit('task:action', { seq: 3, taskId: 'task-lab-calibration', action: { type: 'lock' } }), 'NOT_ALLOWED');
    await expectError(() => crew.emit('meeting:phrase', { seq: 4, phraseId: 'agree' }), 'WRONG_PHASE');
    await expectError(() => crew.emit('player:deactivate', { seq: 5, targetId: snaps[(crewIdx + 1) % 3]!.self.id }), 'NOT_ALLOWED');
    await expectError(() => crew.emit('vote:cast', { seq: 7, target: 'skip' }), 'WRONG_PHASE');
    await expectError(() => crew.emit('match:rematch', {}), crewIdx === 0 ? 'WRONG_PHASE' : 'NOT_HOST');
    await expectError(() => crew.emit('vote:cast', { seq: 8, target: 'skip', weight: 3 }), 'INVALID_MESSAGE');
    // Campos forjados continuam recusados pelo schema.
    await expectError(() => crew.emit('task:action', { seq: 6, taskId: 'x', action: { type: 'lock', done: true } }), 'INVALID_MESSAGE');
  });

  it('reconecta com token após queda e mantém id e posição', async () => {
    const { s: a, joined } = await createRoom();
    for (let seq = 1; seq <= 4; seq++) a.emit('player:input', { seq, dir: { x: 1, y: 0 } });
    const moved = await next(a, 'game:snapshot', (sn) => sn.self.ackSeq === 4);
    a.disconnect();

    const a2 = connect();
    await new Promise<void>((r) => a2.on('connect', () => r()));
    const rejoined = next(a2, 'room:joined');
    a2.emit('session:reconnect', { code: joined.code, token: joined.reconnectToken });
    const r = await rejoined;
    expect(r.playerId).toBe(joined.playerId);
    expect(r.reconnectToken).not.toBe(joined.reconnectToken);
    const snap = await next(a2, 'game:snapshot');
    expect(snap.self.pos).toEqual(moved.self.pos);

    // Token antigo não serve mais.
    const a3 = connect();
    await new Promise<void>((res) => a3.on('connect', () => res()));
    const fail = next(a3, 'game:error');
    a3.emit('session:reconnect', { code: joined.code, token: joined.reconnectToken });
    expect((await fail).code).toBe('RECONNECT_FAILED');
  });

  it('mesma sessão aberta em outra conexão derruba a anterior e o jogador segue conectado', async () => {
    const { s: a, joined } = await createRoom();
    const b = connect();
    await new Promise<void>((r) => b.on('connect', () => r()));

    const kicked = next(a, 'game:error');
    const closed = new Promise<string>((r) => a.on('disconnect', (reason) => r(reason)));
    const rejoined = next(b, 'room:joined');
    b.emit('session:reconnect', { code: joined.code, token: joined.reconnectToken });

    const r = await rejoined;
    expect(r.playerId).toBe(joined.playerId);
    expect((await kicked).code).toBe('RECONNECT_FAILED');
    expect(await closed).toBe('io server disconnect');

    // A queda da conexão antiga não pode marcar o jogador como desconectado.
    await new Promise((res) => setTimeout(res, 120));
    const mine = (p: ServerPayload<'room:state'>) => p.players.find((pl) => pl.id === joined.playerId);
    const state = next(b, 'room:state', (p) => mine(p)?.ready === true);
    b.emit('lobby:ready', { ready: true });
    expect(mine(await state)?.connected).toBe(true);

    // A conexão nova controla o jogador: o movimento é confirmado para ela.
    b.emit('player:input', { seq: 1, dir: { x: 1, y: 0 } });
    expect((await next(b, 'game:snapshot', (sn) => sn.self.ackSeq === 1)).self.id).toBe(joined.playerId);
  });

  it('sair da sala confirma e libera o lugar', async () => {
    const { s: a, joined } = await createRoom();
    const left = next(a, 'room:left');
    a.emit('room:leave', {});
    await left;
    await new Promise((r) => setTimeout(r, 120));
    expect(app.manager.get(joined.code)).toBeUndefined();
  });
});
