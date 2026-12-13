import { z } from 'zod';
import { PLAYER_COLOR_IDS } from '../types/index.js';

/** Alfabeto sem caracteres ambíguos (sem 0/O, 1/I/L). */
export const ROOM_CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
export const ROOM_CODE_LENGTH = 6;

export const RoomCodeSchema = z
  .string()
  .trim()
  .toUpperCase()
  .length(ROOM_CODE_LENGTH)
  .regex(new RegExp(`^[${ROOM_CODE_ALPHABET}]+$`), 'código de sala inválido');

/** Nome visível: letras, números, espaço, _ e -. O cliente ainda escapa ao renderizar. */
export const PlayerNameSchema = z
  .string()
  .trim()
  .min(1, 'nome obrigatório')
  .max(16, 'nome com no máximo 16 caracteres')
  .regex(/^[\p{L}\p{N} _-]+$/u, 'use letras, números, espaço, _ ou -');

export const PlayerIdSchema = z.string().regex(/^p_[A-Za-z0-9]{8,32}$/);
export const ColorIdSchema = z.enum(PLAYER_COLOR_IDS);
export const SeqSchema = z.number().int().nonnegative().max(2 ** 31 - 1);
export const AxisSchema = z.union([z.literal(-1), z.literal(0), z.literal(1)]);
export const InputDirSchema = z.object({ x: AxisSchema, y: AxisSchema }).strict();
/** Coordenadas de mundo limitadas, para rejeitar valores absurdos. */
export const WorldCoordSchema = z.number().finite().min(0).max(65536);
export const PosSchema = z.object({ x: WorldCoordSchema, y: WorldCoordSchema });

export const PHASES = ['LOBBY', 'COUNTDOWN', 'PLAYING', 'MEETING', 'VOTING', 'RESOLUTION', 'FINISHED'] as const;
export const PhaseSchema = z.enum(PHASES);
export type Phase = z.infer<typeof PhaseSchema>;

/** Frases predefinidas das reuniões (sem chat livre no MVP). */
export const MEETING_PHRASES = [
  { id: 'where', text: 'Onde?' },
  { id: 'saw-nothing', text: 'Não vi nada.' },
  { id: 'was-with', text: 'Eu estava acompanhado.' },
  { id: 'doing-task', text: 'Estava fazendo tarefa.' },
  { id: 'suspicious', text: 'Achei suspeito.' },
  { id: 'skip', text: 'Vamos pular.' },
  { id: 'agree', text: 'Concordo.' },
  { id: 'disagree', text: 'Discordo.' },
] as const;
export const PhraseIdSchema = z.enum(MEETING_PHRASES.map((p) => p.id) as [string, ...string[]]);
