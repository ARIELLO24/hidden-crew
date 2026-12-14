import type { CompiledMap, PlayerColorId } from '@hidden-crew/shared';
import type { ServerConfig } from '../config.js';
import { silentLogger, type Logger } from '../logger.js';
import { generateRoomCode } from './ids.js';
import { Room, type PlayerState, type Result, type RoomTransport } from './Room.js';

export type ManagerConfig = Pick<
  ServerConfig,
  'maxRooms' | 'maxPlayersPerRoom' | 'minPlayersToStart' | 'reconnectGraceMs' | 'countdownMs' | 'roomIdleTimeoutMs'
>;

type Joined = Result<{ room: Room; player: PlayerState; token: string }>;

/** Dono das salas em memória. Partidas se perdem se o processo reiniciar (documentado). */
export class RoomManager {
  readonly rooms = new Map<string, Room>();

  constructor(
    private readonly cfg: ManagerConfig,
    private readonly map: CompiledMap,
    private readonly transportFor: (code: string) => RoomTransport,
    private readonly now: () => number = Date.now,
    private readonly log: Logger = silentLogger,
    private readonly newCode: () => string = generateRoomCode,
  ) {}

  create(name: string, color?: PlayerColorId): Joined {
    if (this.rooms.size >= this.cfg.maxRooms) {
      return { ok: false, code: 'SERVER_FULL', message: 'O servidor atingiu o limite de salas. Tente mais tarde.' };
    }
    let code = this.newCode();
    for (let i = 0; this.rooms.has(code); i++) {
      if (i > 50) return { ok: false, code: 'SERVER_FULL', message: 'Não foi possível gerar um código de sala.' };
      code = this.newCode();
    }
    const room = new Room(code, this.cfg, this.map, this.transportFor(code), this.now, this.log);
    this.rooms.set(code, room);
    this.log.info('room.create', { rooms: this.rooms.size });
    const r = room.addPlayer(name, color);
    if (!r.ok) {
      this.rooms.delete(code);
      return r;
    }
    return { ok: true, room, player: r.player, token: r.token };
  }

  join(code: string, name: string, color?: PlayerColorId): Joined {
    const room = this.rooms.get(code);
    if (!room) return { ok: false, code: 'ROOM_NOT_FOUND', message: 'Sala não encontrada. Confira o código.' };
    const r = room.addPlayer(name, color);
    if (!r.ok) return r;
    return { ok: true, room, player: r.player, token: r.token };
  }

  get(code: string): Room | undefined {
    return this.rooms.get(code);
  }

  /** Avança todas as salas e remove as vazias ou abandonadas. */
  tickAll(): void {
    const now = this.now();
    for (const [code, room] of this.rooms) {
      room.step();
      const idle = now - room.lastActivity > this.cfg.roomIdleTimeoutMs;
      if (room.isEmpty() || idle) {
        this.rooms.delete(code);
        this.log.info('room.close', { reason: idle ? 'idle' : 'empty', rooms: this.rooms.size });
      }
    }
  }

  stats(): { rooms: number; players: number } {
    let players = 0;
    for (const r of this.rooms.values()) players += r.players.size;
    return { rooms: this.rooms.size, players };
  }
}
