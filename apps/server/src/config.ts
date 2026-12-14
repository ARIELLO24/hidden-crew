import { z } from 'zod';
import { GAME_CONFIG, MATCH_CONFIG } from '@hidden-crew/shared';

const int = (min: number, max: number, def: number) => z.coerce.number().int().min(min).max(max).default(def);

const EnvSchema = z
  .object({
    PORT: int(1, 65535, 3001),
    HOST: z.string().min(1).default('127.0.0.1'),
    /** Origens HTTP(S) permitidas, separadas por vírgula. Também vale para WebSocket (allowRequest). */
    ALLOWED_ORIGINS: z.string().default('http://127.0.0.1:5173,http://localhost:5173'),
    MAX_ROOMS: int(1, 10_000, 50),
    MAX_PLAYERS_PER_ROOM: int(GAME_CONFIG.minPlayers, GAME_CONFIG.maxPlayers, GAME_CONFIG.maxPlayers),
    /** Mínimo para iniciar. Padrão 4 (regra do jogo); testes locais podem baixar para 2. */
    MIN_PLAYERS_TO_START: int(1, GAME_CONFIG.maxPlayers, GAME_CONFIG.minPlayers),
    RECONNECT_GRACE_MS: int(1_000, 600_000, 30_000),
    COUNTDOWN_MS: int(0, 60_000, 5_000),
    /** Duração da discussão nas reuniões. */
    MEETING_MS: int(1_000, 300_000, MATCH_CONFIG.meetingDurationMs),
    /** Duração da votação. */
    VOTING_MS: int(1_000, 300_000, MATCH_CONFIG.votingDurationMs),
    ROOM_IDLE_TIMEOUT_MS: int(60_000, 24 * 3_600_000, 30 * 60_000),
    LOG_LEVEL: z.enum(['silent', 'info', 'debug']).default('info'),
  })
  .refine((e) => e.MIN_PLAYERS_TO_START <= e.MAX_PLAYERS_PER_ROOM, {
    message: 'MIN_PLAYERS_TO_START não pode passar de MAX_PLAYERS_PER_ROOM',
  });

export interface ServerConfig {
  port: number;
  host: string;
  allowedOrigins: string[];
  maxRooms: number;
  maxPlayersPerRoom: number;
  minPlayersToStart: number;
  reconnectGraceMs: number;
  countdownMs: number;
  meetingMs: number;
  votingMs: number;
  roomIdleTimeoutMs: number;
  logLevel: 'silent' | 'info' | 'debug';
}

export function loadConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
  const e = EnvSchema.parse(env);
  const allowedOrigins = e.ALLOWED_ORIGINS.split(',')
    .map((o) => o.trim())
    .filter(Boolean);
  for (const o of allowedOrigins) {
    const url = new URL(o);
    if (url.origin !== o) throw new Error(`Origem inválida em ALLOWED_ORIGINS: ${o} (use só protocolo://host:porta)`);
  }
  return {
    port: e.PORT,
    host: e.HOST,
    allowedOrigins,
    maxRooms: e.MAX_ROOMS,
    maxPlayersPerRoom: e.MAX_PLAYERS_PER_ROOM,
    minPlayersToStart: e.MIN_PLAYERS_TO_START,
    reconnectGraceMs: e.RECONNECT_GRACE_MS,
    countdownMs: e.COUNTDOWN_MS,
    meetingMs: e.MEETING_MS,
    votingMs: e.VOTING_MS,
    roomIdleTimeoutMs: e.ROOM_IDLE_TIMEOUT_MS,
    logLevel: e.LOG_LEVEL,
  };
}
