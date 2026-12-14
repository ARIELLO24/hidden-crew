import { z } from 'zod';
import { TaskActionSchema } from '../tasks/actions.js';
import {
  ColorIdSchema,
  InputDirSchema,
  PhraseIdSchema,
  PlayerIdSchema,
  PlayerNameSchema,
  RoomCodeSchema,
  SeqSchema,
} from './common.js';

export { TaskActionSchema };

export const SABOTAGE_KINDS = ['lights', 'comms', 'restore'] as const;
export type SabotageKind = (typeof SABOTAGE_KINDS)[number];

/**
 * Mensagens cliente → servidor. Chave = nome do evento Socket.IO.
 * Todas são `.strict()` para rejeitar campos extras (ex.: "role", "done").
 */
export const ClientMessages = {
  'room:create': z.object({ name: PlayerNameSchema, color: ColorIdSchema.optional() }).strict(),
  'room:join': z.object({ code: RoomCodeSchema, name: PlayerNameSchema, color: ColorIdSchema.optional() }).strict(),
  'room:leave': z.object({}).strict(),
  'lobby:ready': z.object({ ready: z.boolean() }).strict(),
  'lobby:color': z.object({ color: ColorIdSchema }).strict(),
  'lobby:start': z.object({}).strict(),
  /** Anfitrião encerra a partida e devolve todos ao lobby. */
  'lobby:return': z.object({}).strict(),
  /** Anfitrião, no resultado: nova partida com os mesmos jogadores conectados (contagem começa na hora). */
  'match:rematch': z.object({}).strict(),
  'player:input': z.object({ seq: SeqSchema, dir: InputDirSchema }).strict(),
  /** Usar terminal/console do mapa ou relatar um sinalizador (id do interativo ou do sinalizador). */
  'player:interact': z.object({ seq: SeqSchema, targetId: z.string().min(1).max(64) }).strict(),
  'task:action': z.object({ seq: SeqSchema, taskId: z.string().min(1).max(64), action: TaskActionSchema }).strict(),
  /** Infiltrado desativa um jogador próximo. O servidor confere papel, alcance, visão e recarga. */
  'player:deactivate': z.object({ seq: SeqSchema, targetId: PlayerIdSchema }).strict(),
  'sabotage:start': z.object({ seq: SeqSchema, kind: z.enum(SABOTAGE_KINDS) }).strict(),
  /** Frase predefinida na reunião, opcionalmente sobre um jogador. */
  'meeting:phrase': z.object({ seq: SeqSchema, phraseId: PhraseIdSchema, about: PlayerIdSchema.optional() }).strict(),
  /** Voto na fase VOTING: um jogador ativo ou 'skip' (pular). Um voto por jogador, sem troca. */
  'vote:cast': z.object({ seq: SeqSchema, target: z.union([PlayerIdSchema, z.literal('skip')]) }).strict(),
  /** Medição de latência: o servidor devolve o mesmo valor em net:pong. */
  'net:ping': z.object({ t: z.number().finite().nonnegative() }).strict(),
  'session:reconnect': z.object({ code: RoomCodeSchema, token: z.string().regex(/^[A-Za-z0-9_-]{32,128}$/) }).strict(),
} as const;

export type ClientEvent = keyof typeof ClientMessages;
export type ClientPayload<E extends ClientEvent> = z.infer<(typeof ClientMessages)[E]>;

export type ParseResult<E extends ClientEvent> =
  | { ok: true; event: E; data: ClientPayload<E> }
  | { ok: false; error: string };

export function isClientEvent(event: string): event is ClientEvent {
  return Object.hasOwn(ClientMessages, event);
}

/** Ponto único de validação de entrada no servidor. */
export function parseClientMessage<E extends ClientEvent>(event: E, payload: unknown): ParseResult<E> {
  const schema = ClientMessages[event];
  const r = schema.safeParse(payload);
  if (!r.success) return { ok: false, error: r.error.issues.map((i) => `${i.path.join('.') || '(raiz)'}: ${i.message}`).join('; ') };
  return { ok: true, event, data: r.data as ClientPayload<E> };
}
