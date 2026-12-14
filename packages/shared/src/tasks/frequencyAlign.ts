import { createRng } from '../sim/rng.js';
import type { TaskSession } from './session.js';

export const FREQ_MIN = 1;
export const FREQ_MAX = 5;
export const FREQ_PARAMS = ['amp', 'freq'] as const;
export type FreqParam = (typeof FREQ_PARAMS)[number];

export interface WaveSetting {
  amp: number;
  freq: number;
}

export interface FrequencyPuzzle {
  target: WaveSetting;
  start: WaveSetting;
}

export interface FrequencyProgress {
  current: WaveSetting;
  feedback: 'none' | 'correct' | 'wrong';
}

export type FrequencySession = TaskSession<FrequencyPuzzle, FrequencyProgress, 'frequency-align'>;

const roll = (rng: () => number) => FREQ_MIN + Math.floor(rng() * (FREQ_MAX - FREQ_MIN + 1));
/** Valor diferente de `not` (o ponto de partida nunca coincide com o alvo em nenhum eixo). */
const rollExcept = (rng: () => number, not: number) => {
  const v = FREQ_MIN + Math.floor(rng() * (FREQ_MAX - FREQ_MIN));
  return v >= not ? v + 1 : v;
};

export function generateFrequency(seed: number): FrequencyPuzzle {
  const rng = createRng(seed);
  const target = { amp: roll(rng), freq: roll(rng) };
  return { target, start: { amp: rollExcept(rng, target.amp), freq: rollExcept(rng, target.freq) } };
}

export function startFrequency(taskId: string, seed: number, now: number): FrequencySession {
  const puzzle = generateFrequency(seed);
  return {
    taskId,
    kind: 'frequency-align',
    puzzle,
    progress: { current: { ...puzzle.start }, feedback: 'none' },
    status: 'active',
    startedAt: now,
    completedAt: null,
    mistakes: 0,
  };
}

/** Ajusta um parâmetro em ±1, limitado a 1..5. */
export function tune(session: FrequencySession, param: FreqParam, delta: -1 | 1): FrequencySession {
  if (session.status !== 'active') return session;
  const cur = session.progress.current;
  const next = Math.min(FREQ_MAX, Math.max(FREQ_MIN, cur[param] + delta));
  return { ...session, progress: { current: { ...cur, [param]: next }, feedback: 'none' } };
}

/** Trava a onda: conclui se coincidir com a referência; senão conta um erro. */
export function lockWave(session: FrequencySession, now: number): FrequencySession {
  if (session.status !== 'active') return session;
  const { current } = session.progress;
  const { target } = session.puzzle;
  if (current.amp === target.amp && current.freq === target.freq) {
    return { ...session, status: 'completed', completedAt: now, progress: { current, feedback: 'correct' } };
  }
  return { ...session, mistakes: session.mistakes + 1, progress: { current, feedback: 'wrong' } };
}
