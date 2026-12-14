import { z } from 'zod';
import { TaskViewSchema } from '../tasks/engine.js';
import { TASK_KINDS } from '../tasks/kinds.js';
import { SABOTAGE_KINDS } from './client.js';
import {
  ColorIdSchema,
  PhaseSchema,
  PhraseIdSchema,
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
  'NOT_ALLOWED',
  'OUT_OF_RANGE',
  'COOLDOWN',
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
  /** Só aparece para espectadores: outros espectadores são vistos como fantasmas. */
  ghost: z.boolean().optional(),
});

export const TeamSchema = z.enum(['crew', 'infiltrator']);

/** Sinalizador deixado por uma desativação (não gráfico). Só é enviado a quem o vê. */
export const BeaconSchema = z.object({ id: z.string().max(64), color: ColorIdSchema, pos: PosSchema });

/** Sabotagem em curso: pública para todos os jogadores. */
export const SabotageStateSchema = z.object({
  kind: z.enum(SABOTAGE_KINDS),
  /** Prazo (relógio do servidor) do desafio de restauração; null nas outras. */
  endsAt: z.number().nullable(),
  /** Consoles de restauração sendo segurados agora. */
  held: z.array(z.string().max(64)),
});

export const AssignedTaskSchema = z.object({
  id: z.string().max(64),
  kind: z.enum(TASK_KINDS),
  room: z.string().max(64),
  done: z.boolean(),
});

export const MATCH_END_REASONS = ['tasks', 'no-infiltrators', 'parity', 'sabotage', 'abandoned'] as const;

/** Estado privado do destinatário do snapshot. */
export const SelfStateSchema = z.object({
  id: PlayerIdSchema,
  /** null fora da partida (lobby). */
  team: TeamSchema.nullable(),
  /** Outros infiltrados; vazio para a tripulação. */
  allies: z.array(PlayerIdSchema),
  pos: PosSchema,
  /** Última entrada processada, para reconciliação no cliente. */
  ackSeq: SeqSchema,
  /** false = desativado (modo espectador). */
  active: z.boolean(),
  /** null enquanto a comunicação estiver suspensa por sabotagem. */
  tasks: z.array(AssignedTaskSchema).nullable(),
  /** Tarefa aberta agora, se houver. */
  openTask: z.string().max(64).nullable(),
  /** Raio de visão atual em px. */
  vision: z.number().nonnegative(),
  /** Relógio do servidor em que cada ação fica disponível (só infiltrados; null para a tripulação). */
  deactivateReadyAt: z.number().nullable(),
  sabotageReadyAt: z.number().nullable(),
  emergencyLeft: z.number().int().nonnegative(),
});

export const VoteTargetSchema = z.union([PlayerIdSchema, z.literal('skip')]);
/** ejected: maioria simples num jogador; tie: empate no topo; skip: pular igualou ou venceu; no-votes: ninguém votou. */
export const VOTE_OUTCOMES = ['ejected', 'tie', 'skip', 'no-votes'] as const;
export type VoteOutcomeKind = (typeof VOTE_OUTCOMES)[number];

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
    beacons: z.array(BeaconSchema),
    sabotage: SabotageStateSchema.nullable(),
    /** Progresso global de tarefas da tripulação, 0..1; null com a comunicação suspensa. */
    crewTaskProgress: z.number().min(0).max(1).nullable(),
  }),
  /** Estado da tarefa aberta, só para quem a abriu. */
  'task:state': TaskViewSchema,
  /** Reunião: quem chamou, por quê, e as frases ditas até agora. */
  'meeting:state': z.object({
    callerId: PlayerIdSchema,
    reason: z.enum(['emergency', 'report']),
    /** Cor do sinalizador relatado (não revela o nome de quem foi desativado). */
    reportedColor: ColorIdSchema.nullable(),
    endsAt: z.number(),
    /** Jogadores ativos (podem falar). Espectadores não aparecem. */
    speakers: z.array(PlayerIdSchema),
    lines: z.array(z.object({ from: PlayerIdSchema, phraseId: PhraseIdSchema, about: PlayerIdSchema.nullable() })),
    /** Etapa da reunião (acompanha a fase MEETING / VOTING / RESOLUTION). */
    stage: z.enum(['discussion', 'voting', 'resolution']),
    /** Quem já votou (não em quem). */
    voted: z.array(PlayerIdSchema),
    /** O voto do próprio destinatário, para reconexão. */
    myVote: VoteTargetSchema.nullable(),
    /** Só na resolução: votos abertos e o desfecho. O papel do removido não é revelado. */
    outcome: z
      .object({
        kind: z.enum(VOTE_OUTCOMES),
        ejectedId: PlayerIdSchema.nullable(),
        votes: z.array(z.object({ from: PlayerIdSchema, target: VoteTargetSchema })),
      })
      .nullable(),
  }),
  /** Fim da partida: vencedor, motivo e papéis revelados. */
  'match:result': z.object({
    winner: TeamSchema,
    reason: z.enum(MATCH_END_REASONS),
    roles: z.array(
      z.object({
        id: PlayerIdSchema,
        name: PlayerNameSchema,
        color: ColorIdSchema,
        team: TeamSchema,
        active: z.boolean(),
        left: z.boolean(),
        ejected: z.boolean(),
      }),
    ),
  }),
  'game:error': z.object({ code: z.enum(SERVER_ERROR_CODES), message: z.string() }),
  /** Confirma saída voluntária; o cliente descarta o token de reconexão. */
  'room:left': z.object({}),
  'net:pong': z.object({ t: z.number() }),
} as const;

export type ServerEvent = keyof typeof ServerMessages;
export type ServerPayload<E extends ServerEvent> = z.infer<(typeof ServerMessages)[E]>;
