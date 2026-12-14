import { createRng, shuffle } from '../sim/rng.js';
import type { TaskSession } from './session.js';

export const CALIBRATION_CARDS = 5;

export interface CalibrationPuzzle {
  /** Valores dos cartões na ordem em que aparecem no painel. */
  cards: number[];
}

export interface CalibrationProgress {
  /** Índices (no painel) já escolhidos, em ordem. */
  picked: number[];
  feedback: 'none' | 'correct' | 'wrong';
}

export type CalibrationSession = TaskSession<CalibrationPuzzle, CalibrationProgress, 'calibration-order'>;

export function generateCalibration(seed: number): CalibrationPuzzle {
  const rng = createRng(seed);
  const pool = Array.from({ length: 90 }, (_, i) => i + 10);
  return { cards: shuffle(pool, rng).slice(0, CALIBRATION_CARDS) };
}

export function startCalibration(taskId: string, seed: number, now: number): CalibrationSession {
  return {
    taskId,
    kind: 'calibration-order',
    puzzle: generateCalibration(seed),
    progress: { picked: [], feedback: 'none' },
    status: 'active',
    startedAt: now,
    completedAt: null,
    mistakes: 0,
  };
}

/** Escolhe o próximo cartão. Fora de ordem zera; o último cartão correto conclui. */
export function pickCard(session: CalibrationSession, index: number, now: number): CalibrationSession {
  if (session.status !== 'active') return session;
  const { cards } = session.puzzle;
  if (!Number.isInteger(index) || index < 0 || index >= cards.length || session.progress.picked.includes(index)) return session;
  const expected = [...cards].sort((a, b) => a - b)[session.progress.picked.length];
  if (cards[index] !== expected) {
    return { ...session, mistakes: session.mistakes + 1, progress: { picked: [], feedback: 'wrong' } };
  }
  const picked = [...session.progress.picked, index];
  if (picked.length === cards.length) {
    return { ...session, status: 'completed', completedAt: now, progress: { picked, feedback: 'correct' } };
  }
  return { ...session, progress: { picked, feedback: 'correct' } };
}
