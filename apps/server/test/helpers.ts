import station from '@hidden-crew/content/maps/station.json' with { type: 'json' };
import { expect } from 'vitest';
import { MATCH_CONFIG, compileMap, type ServerEvent, type ServerPayload } from '@hidden-crew/shared';
import { Room, type PlayerState, type RoomConfig } from '../src/rooms/Room.js';
import { RoomManager, type ManagerConfig } from '../src/rooms/RoomManager.js';

export const MAP = compileMap(station);

export const ROOM_CFG: RoomConfig & ManagerConfig = {
  maxRooms: 3,
  maxPlayersPerRoom: 10,
  minPlayersToStart: 4,
  reconnectGraceMs: 30_000,
  countdownMs: 5_000,
  meetingMs: 30_000,
  votingMs: 30_000,
  roomIdleTimeoutMs: 30 * 60_000,
};

export interface Sent {
  to: string;
  event: ServerEvent;
  payload: unknown;
}

/** Relógio manual + transporte que só registra mensagens. */
export function fakeEnv() {
  let t = 1_000_000;
  const sent: Sent[] = [];
  return {
    sent,
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
    transport: {
      send<E extends ServerEvent>(to: string, event: E, payload: ServerPayload<E>) {
        sent.push({ to, event, payload });
      },
    },
    last<E extends ServerEvent>(to: string, event: E): ServerPayload<E> | undefined {
      for (let i = sent.length - 1; i >= 0; i--) {
        const s = sent[i]!;
        if (s.to === to && s.event === event) return s.payload as ServerPayload<E>;
      }
      return undefined;
    },
  };
}

export function makeRoom(cfg: Partial<RoomConfig> = {}) {
  const env = fakeEnv();
  const room = new Room('ABC234', { ...ROOM_CFG, ...cfg }, MAP, env.transport, env.now);
  return { room, env };
}

export function makeManager(cfg: Partial<ManagerConfig> = {}) {
  const env = fakeEnv();
  let n = 0;
  const codes = ['AAAAAA', 'AAAAAA', 'BBBBBB', 'CCCCCC', 'DDDDDD'];
  const manager = new RoomManager({ ...ROOM_CFG, ...cfg }, MAP, () => env.transport, env.now, undefined, () => codes[n++ % codes.length]!);
  return { manager, env };
}

export function addN(room: Room, n: number) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const r = room.addPlayer(`Jogador ${i + 1}`);
    if (!r.ok) throw new Error(r.message);
    out.push(r);
  }
  return out;
}

type Snap = ServerPayload<'game:snapshot'>;

/** Sala já em PLAYING, com tripulação e infiltrados identificados. */
export function started(n = 4, cfg: Parameters<typeof makeRoom>[0] = {}) {
  const { room, env } = makeRoom({ minPlayersToStart: 1, countdownMs: 0, meetingMs: 5_000, votingMs: 5_000, ...cfg });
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

/** Discussão e votação esgotam o tempo sem votos, depois a resolução. */
export function endMeeting(room: Room, env: ReturnType<typeof fakeEnv>) {
  env.advance(5_000);
  room.step();
  env.advance(5_000);
  room.step();
  env.advance(MATCH_CONFIG.resolutionDurationMs);
  room.step();
}
