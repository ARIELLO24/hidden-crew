import { createRng, shuffle } from '../sim/rng.js';
import type { TaskKind } from './kinds.js';
import type { TaskSession } from './session.js';

/** Glifos originais do painel de símbolos. Desenho em apps/client/src/ui/tasks/glyphs.tsx. */
export const GLYPHS = ['ring', 'fork', 'wave', 'gate', 'spark', 'knot', 'arc', 'grid'] as const;
export type GlyphId = (typeof GLYPHS)[number];

export const SYMBOL_MATCH_LENGTH = 4;

export interface SymbolMatchPuzzle {
  /** Sequência que o jogador precisa reproduzir. */
  target: GlyphId[];
  /** Ordem dos botões no teclado. */
  keypad: GlyphId[];
}

export interface SymbolMatchProgress {
  entered: GlyphId[];
  /** Último resultado, para feedback visual. */
  feedback: 'none' | 'correct' | 'wrong';
}

export type SymbolMatchSession = TaskSession<SymbolMatchPuzzle, SymbolMatchProgress, 'symbol-match'>;

export function generateSymbolMatch(seed: number): SymbolMatchPuzzle {
  const rng = createRng(seed);
  const target = shuffle(GLYPHS, rng).slice(0, SYMBOL_MATCH_LENGTH);
  const keypad = shuffle(GLYPHS, rng);
  return { target, keypad };
}

export function startSymbolMatch(taskId: string, seed: number, now: number): SymbolMatchSession {
  return {
    taskId,
    kind: 'symbol-match',
    puzzle: generateSymbolMatch(seed),
    progress: { entered: [], feedback: 'none' },
    status: 'active',
    startedAt: now,
    completedAt: null,
    mistakes: 0,
  };
}

/** Pressiona um glifo. Erro zera a sequência; acerto completo conclui a tarefa. */
export function pressGlyph(session: SymbolMatchSession, glyph: GlyphId, now: number): SymbolMatchSession {
  if (session.status !== 'active') return session;
  const expected = session.puzzle.target[session.progress.entered.length];
  if (glyph !== expected) {
    return { ...session, mistakes: session.mistakes + 1, progress: { entered: [], feedback: 'wrong' } };
  }
  const entered = [...session.progress.entered, glyph];
  if (entered.length === session.puzzle.target.length) {
    return { ...session, status: 'completed', completedAt: now, progress: { entered, feedback: 'correct' } };
  }
  return { ...session, progress: { entered, feedback: 'correct' } };
}

export function cancelTask<T extends TaskSession<unknown, unknown, TaskKind>>(session: T): T {
  return session.status === 'active' ? { ...session, status: 'cancelled' } : session;
}

/** Validação de uma resposta completa (uso pelo servidor na etapa 3). */
export function validateSymbolMatch(puzzle: SymbolMatchPuzzle, answer: readonly string[]): boolean {
  return answer.length === puzzle.target.length && puzzle.target.every((g, i) => answer[i] === g);
}
