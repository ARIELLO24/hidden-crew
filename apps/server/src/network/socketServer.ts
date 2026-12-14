import type { Server as HttpServer } from 'node:http';
import { Server, type Socket } from 'socket.io';
import {
  ClientMessages,
  isClientEvent,
  parseClientMessage,
  type ClientEvent,
  type ClientPayload,
  type ServerErrorCode,
  type ServerEvent,
  type ServerPayload,
} from '@hidden-crew/shared';
import type { ServerConfig } from '../config.js';
import type { Logger } from '../logger.js';
import type { RoomManager } from '../rooms/RoomManager.js';
import type { Room, RoomTransport } from '../rooms/Room.js';
import { RateLimiter, type BucketSpec } from './rateLimiter.js';

type Kind = 'input' | 'session' | 'lobby' | 'action' | 'ping';

const LIMITS: Record<Kind, BucketSpec> = {
  /** 20/s esperado; folga para jitter. */
  input: { rate: 30, burst: 45 },
  session: { rate: 0.5, burst: 5 },
  lobby: { rate: 4, burst: 10 },
  action: { rate: 6, burst: 12 },
  ping: { rate: 1, burst: 3 },
};

const KIND: Record<ClientEvent, Kind> = {
  'room:create': 'session',
  'room:join': 'session',
  'session:reconnect': 'session',
  'net:ping': 'ping',
  'room:leave': 'lobby',
  'lobby:ready': 'lobby',
  'lobby:color': 'lobby',
  'lobby:start': 'lobby',
  'lobby:return': 'lobby',
  'match:rematch': 'lobby',
  'player:input': 'input',
  'player:interact': 'action',
  'task:action': 'action',
  'player:deactivate': 'action',
  'sabotage:start': 'action',
  'meeting:phrase': 'action',
  'vote:cast': 'action',
};

/** Violações (inválidas ou acima do limite) toleradas por janela antes de desconectar. */
const MAX_VIOLATIONS = 40;
const VIOLATION_WINDOW_MS = 10_000;

interface Binding {
  code: string;
  playerId: string;
}

/** Endereço de entrega: jogador → socket atual. Criado antes do RoomManager e do Socket.IO. */
export class SocketDirectory {
  private readonly sockets = new Map<string, Socket>();
  private static key = (code: string, pid: string) => `${code}:${pid}`;

  get(code: string, playerId: string): Socket | undefined {
    return this.sockets.get(SocketDirectory.key(code, playerId));
  }
  set(code: string, playerId: string, socket: Socket): void {
    this.sockets.set(SocketDirectory.key(code, playerId), socket);
  }
  deleteIf(code: string, playerId: string, socketId: string): void {
    const k = SocketDirectory.key(code, playerId);
    if (this.sockets.get(k)?.id === socketId) this.sockets.delete(k);
  }
  transportFor = (code: string): RoomTransport => ({
    send: <E extends ServerEvent>(playerId: string, event: E, payload: ServerPayload<E>) => {
      this.get(code, playerId)?.emit(event, payload);
    },
  });
}

export function isAllowedOrigin(origin: string | undefined, allowed: readonly string[]): boolean {
  return !!origin && allowed.includes(origin);
}

/**
 * Liga Socket.IO às salas. Toda entrada passa por: origem → limite de taxa → schema Zod → vínculo/fase na sala.
 */
export function attachSocketServer(
  http: HttpServer,
  cfg: ServerConfig,
  manager: RoomManager,
  directory: SocketDirectory,
  log: Logger,
  now: () => number = Date.now,
): Server {
  const io = new Server(http, {
    serveClient: false,
    maxHttpBufferSize: 4 * 1024,
    pingInterval: 10_000,
    pingTimeout: 10_000,
    cors: { origin: cfg.allowedOrigins, methods: ['GET', 'POST'] },
    // CORS não protege o upgrade de WebSocket: a origem é conferida aqui em todo handshake.
    allowRequest: (req, cb) => cb(null, isAllowedOrigin(req.headers.origin, cfg.allowedOrigins)),
  });

  const bindings = new Map<string, Binding>(); // socket.id → jogador

  const bind = (socket: Socket, room: Room, playerId: string) => {
    const previous = directory.get(room.code, playerId);
    if (previous && previous.id !== socket.id) {
      // Mesma sessão aberta em outra aba/conexão: a antiga perde o vínculo.
      bindings.delete(previous.id);
      previous.emit('game:error', { code: 'RECONNECT_FAILED', message: 'Sua sessão foi aberta em outra conexão.' });
      previous.disconnect(true);
    }
    bindings.set(socket.id, { code: room.code, playerId });
    directory.set(room.code, playerId, socket);
  };

  const unbind = (socket: Socket): Binding | undefined => {
    const b = bindings.get(socket.id);
    if (!b) return undefined;
    bindings.delete(socket.id);
    directory.deleteIf(b.code, b.playerId, socket.id);
    return b;
  };

  io.on('connection', (socket) => {
    const limiter = new RateLimiter<Kind>(LIMITS, now);
    let violations: number[] = [];
    log.debug('socket.connect', { transport: socket.conn.transport.name });

    const error = (code: ServerErrorCode, message: string) => socket.emit('game:error', { code, message });
    const violation = (code: ServerErrorCode, message: string) => {
      const t = now();
      violations = violations.filter((v) => t - v < VIOLATION_WINDOW_MS);
      violations.push(t);
      error(code, message);
      if (violations.length > MAX_VIOLATIONS) {
        log.warn('socket.kick', { reason: 'violations' });
        socket.disconnect(true);
      }
    };

    const joined = (room: Room, playerId: string, token: string) => {
      bind(socket, room, playerId);
      socket.emit('room:joined', { code: room.code, playerId, reconnectToken: token, isHost: room.hostId === playerId });
      room.broadcastState();
      room.welcome(playerId);
    };

    const handlers: { [E in ClientEvent]?: (data: ClientPayload<E>, b: (Binding & { room: Room }) | null) => void } = {
      'room:create': (d, b) => {
        if (b) return error('ALREADY_IN_ROOM', 'Você já está numa sala.');
        const r = manager.create(d.name, d.color);
        if (!r.ok) return error(r.code, r.message);
        joined(r.room, r.player.id, r.token);
      },
      'room:join': (d, b) => {
        if (b) return error('ALREADY_IN_ROOM', 'Você já está numa sala.');
        const r = manager.join(d.code, d.name, d.color);
        if (!r.ok) return error(r.code, r.message);
        joined(r.room, r.player.id, r.token);
      },
      'session:reconnect': (d, b) => {
        if (b) return error('ALREADY_IN_ROOM', 'Você já está numa sala.');
        const room = manager.get(d.code);
        if (!room) return error('RECONNECT_FAILED', 'A sala não existe mais.');
        const r = room.reconnect(d.token);
        if (!r.ok) return error(r.code, r.message);
        joined(room, r.player.id, r.token);
      },
      'room:leave': (_d, b) => {
        if (!b) return error('NOT_IN_ROOM', 'Você não está numa sala.');
        unbind(socket);
        b.room.removePlayer(b.playerId);
        socket.emit('room:left', {});
      },
      'lobby:ready': (d, b) => b && report(b.room.setReady(b.playerId, d.ready)),
      'lobby:color': (d, b) => b && report(b.room.setColor(b.playerId, d.color)),
      'lobby:start': (_d, b) => b && report(b.room.start(b.playerId)),
      'lobby:return': (_d, b) => b && report(b.room.returnToLobby(b.playerId)),
      'match:rematch': (_d, b) => b && report(b.room.rematch(b.playerId)),
      'net:ping': (d) => {
        socket.emit('net:pong', { t: d.t });
      },
      'player:interact': (d, b) => b && report(b.room.interact(b.playerId, d.targetId)),
      'task:action': (d, b) => b && report(b.room.taskAction(b.playerId, d.taskId, d.action)),
      'player:deactivate': (d, b) => b && report(b.room.deactivate(b.playerId, d.targetId)),
      'sabotage:start': (d, b) => b && report(b.room.sabotage(b.playerId, d.kind)),
      'meeting:phrase': (d, b) => b && report(b.room.phrase(b.playerId, d.phraseId, d.about)),
      'vote:cast': (d, b) => b && report(b.room.vote(b.playerId, d.target)),
      'player:input': (d, b) => {
        if (!b) return;
        const r = b.room.pushInput(b.playerId, d.seq, d.dir);
        if (r === 'overflow') violation('RATE_LIMITED', 'Entradas demais na fila.');
      },
    };

    const report = (r: { ok: boolean; code?: ServerErrorCode; message?: string }) => {
      if (!r.ok && r.code) error(r.code, r.message ?? '');
    };

    const needsRoom = (e: ClientEvent) =>
      e !== 'room:create' && e !== 'room:join' && e !== 'session:reconnect' && e !== 'net:ping';

    for (const event of Object.keys(ClientMessages) as ClientEvent[]) {
      socket.on(event, (payload: unknown) => {
        if (!limiter.take(KIND[event])) return violation('RATE_LIMITED', 'Muitas mensagens. Aguarde um pouco.');
        const parsed = parseClientMessage(event, payload);
        if (!parsed.ok) return violation('INVALID_MESSAGE', `Mensagem inválida (${event}).`);
        const b = bindings.get(socket.id);
        const room = b ? manager.get(b.code) : undefined;
        if (b && !room) unbind(socket);
        const ctx = b && room ? { ...b, room } : null;
        if (needsRoom(event) && !ctx) return error('NOT_IN_ROOM', 'Você não está numa sala.');
        const handler = handlers[event] as ((d: unknown, c: typeof ctx) => void) | undefined;
        if (!handler) return error('WRONG_PHASE', 'Ação disponível em uma etapa futura.');
        handler(parsed.data, ctx);
      });
    }

    socket.onAny((event: string) => {
      if (!isClientEvent(event)) violation('INVALID_MESSAGE', 'Evento desconhecido.');
    });

    socket.on('disconnect', (reason) => {
      const b = unbind(socket);
      log.debug('socket.disconnect', { reason });
      if (b) manager.get(b.code)?.disconnect(b.playerId);
    });
  });

  return io;
}
