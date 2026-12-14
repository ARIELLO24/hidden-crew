import { z } from 'zod';
import {
  ColorIdSchema,
  PhaseSchema,
  PlayerIdSchema,
  PlayerNameSchema,
  PosSchema,
  RoomCodeSchema,
  SeqSchema,
} from './common.js';

export const SERVER_ERROR_CODES = [
  'INVALID_MESSAGE',
  'RATE_LIMITED',
  'SERVER_FULL',
  'ROOM_NOT_FOUND',
  'ROOM_FULL',
  'ROOM_IN_PROGRESS',
  'NAME_TAKEN',
  'COLOR_TAKEN',
  'NOT_IN_ROOM',
  'ALREADY_IN_ROOM',
  'NOT_HOST',
  'CANNOT_START',
  'WRONG_PHASE',
  'RECONNECT_FAILED',
] as const;
export type ServerErrorCode = (typeof SERVER_ERROR_CODES)[number];

export const LobbyPlayerSchema = z.object({
  id: PlayerIdSchema,
  name: PlayerNameSchema,
  color: ColorIdSchema,
  ready: z.boolean(),
  connected: z.boolean(),
});

/** Estado visível a outro jogador. Nunca inclui papel nem tarefas. */
export const PublicPlayerSchema = z.object({
  id: PlayerIdSchema,
  color: ColorIdSchema,
  name: PlayerNameSchema,
  pos: PosSchema,
  facing: z.enum(['up', 'down', 'left', 'right']),
  moving: z.boolean(),
});

/** Estado privado do destinatário do snapshot. */
export const SelfStateSchema = z.object({
  id: PlayerIdSchema,
  team: z.enum(['crew', 'infiltrator']).nullable(),
  pos: PosSchema,
  /** Última entrada processada, para reconciliação no cliente. */
  ackSeq: SeqSchema,
  active: z.boolean(),
  tasks: z.array(z.object({ id: z.string(), done: z.boolean() })),
});

export const ServerMessages = {
  'room:joined': z.object({
    code: RoomCodeSchema,
    playerId: PlayerIdSchema,
    reconnectToken: z.string(),
    isHost: z.boolean(),
  }),
  'room:state': z.object({
    code: RoomCodeSchema,
    hostId: PlayerIdSchema,
    phase: PhaseSchema,
    /** Fim da contagem regressiva (relógio do servidor), quando em COUNTDOWN. */
    phaseEndsAt: z.number().nullable(),
    minPlayers: z.number().int().positive(),
    maxPlayers: z.number().int().positive(),
    players: z.array(LobbyPlayerSchema),
  }),
  /** Snapshot específico por destinatário: só contém o que ele pode ver. */
  'game:snapshot': z.object({
    tick: z.number().int().nonnegative(),
    serverTime: z.number(),
    phase: PhaseSchema,
    phaseEndsAt: z.number().nullable(),
    self: SelfStateSchema,
    visible: z.array(PublicPlayerSchema),
    /** Progresso global de tarefas da tripulação, 0..1. */
    crewTaskProgress: z.number().min(0).max(1),
  }),
  'game:error': z.object({ code: z.enum(SERVER_ERROR_CODES), message: z.string() }),
  /** Confirma saída voluntária; o cliente descarta o token de reconexão. */
  'room:left': z.object({}),
  'net:pong': z.object({ t: z.number() }),
} as const;

export type ServerEvent = keyof typeof ServerMessages;
export type ServerPayload<E extends ServerEvent> = z.infer<(typeof ServerMessages)[E]>;
