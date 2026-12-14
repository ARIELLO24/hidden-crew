import { z } from 'zod';
import type { TaskAction } from './actions.js';
import { pickCard, startCalibration, type CalibrationSession } from './calibrationOrder.js';
import { FREQ_MAX, FREQ_MIN, lockWave, startFrequency, tune, type FrequencySession } from './frequencyAlign.js';
import type { TaskKind } from './kinds.js';
import { GLYPHS, cancelTask, pressGlyph, startSymbolMatch, type SymbolMatchSession } from './symbolMatch.js';

/** Qualquer sessão de tarefa. O mesmo motor roda no treinamento (cliente) e no servidor. */
export type AnyTaskSession = SymbolMatchSession | CalibrationSession | FrequencySession;

export function startTask(kind: TaskKind, taskId: string, seed: number, now: number): AnyTaskSession {
  switch (kind) {
    case 'symbol-match':
      return startSymbolMatch(taskId, seed, now);
    case 'calibration-order':
      return startCalibration(taskId, seed, now);
    case 'frequency-align':
      return startFrequency(taskId, seed, now);
  }
}

/** Aplica uma ação. Ações de outro tipo de tarefa são ignoradas (sessão inalterada). */
export function applyTaskAction(s: AnyTaskSession, action: TaskAction, now: number): AnyTaskSession {
  if (action.type === 'cancel') return cancelTask(s);
  switch (s.kind) {
    case 'symbol-match':
      return action.type === 'press-glyph' ? pressGlyph(s, action.glyph, now) : s;
    case 'calibration-order':
      return action.type === 'pick-card' ? pickCard(s, action.index, now) : s;
    case 'frequency-align':
      if (action.type === 'tune') return tune(s, action.param, action.delta);
      return action.type === 'lock' ? lockWave(s, now) : s;
  }
}

const Feedback = z.enum(['none', 'correct', 'wrong']);
const Status = z.enum(['active', 'completed', 'cancelled']);
const Level = z.number().int().min(FREQ_MIN).max(FREQ_MAX);
const Wave = z.object({ amp: Level, freq: Level });
const common = { taskId: z.string().max(64), status: Status, mistakes: z.number().int().nonnegative(), feedback: Feedback };

/** O que o jogador vê de uma tarefa aberta (enviado só a ele). */
export const TaskViewSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('symbol-match'),
    ...common,
    target: z.array(z.enum(GLYPHS)),
    keypad: z.array(z.enum(GLYPHS)),
    entered: z.number().int().nonnegative(),
  }),
  z.object({
    kind: z.literal('calibration-order'),
    ...common,
    cards: z.array(z.number().int()),
    picked: z.array(z.number().int().nonnegative()),
  }),
  z.object({ kind: z.literal('frequency-align'), ...common, target: Wave, current: Wave }),
]);
export type TaskView = z.infer<typeof TaskViewSchema>;

export function taskView(s: AnyTaskSession): TaskView {
  const base = { taskId: s.taskId, status: s.status, mistakes: s.mistakes, feedback: s.progress.feedback };
  switch (s.kind) {
    case 'symbol-match':
      return { kind: s.kind, ...base, target: [...s.puzzle.target], keypad: [...s.puzzle.keypad], entered: s.progress.entered.length };
    case 'calibration-order':
      return { kind: s.kind, ...base, cards: [...s.puzzle.cards], picked: [...s.progress.picked] };
    case 'frequency-align':
      return { kind: s.kind, ...base, target: { ...s.puzzle.target }, current: { ...s.progress.current } };
  }
}
