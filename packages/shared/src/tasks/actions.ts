import { z } from 'zod';
import { CALIBRATION_CARDS } from './calibrationOrder.js';
import { FREQ_PARAMS } from './frequencyAlign.js';
import { GLYPHS } from './symbolMatch.js';

/** Ações de tarefa: intenções, nunca resultados. O servidor aplica e valida. */
export const TaskActionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('press-glyph'), glyph: z.enum(GLYPHS) }).strict(),
  z.object({ type: z.literal('pick-card'), index: z.number().int().min(0).max(CALIBRATION_CARDS - 1) }).strict(),
  z.object({ type: z.literal('tune'), param: z.enum(FREQ_PARAMS), delta: z.union([z.literal(-1), z.literal(1)]) }).strict(),
  z.object({ type: z.literal('lock') }).strict(),
  z.object({ type: z.literal('cancel') }).strict(),
]);
export type TaskAction = z.infer<typeof TaskActionSchema>;
