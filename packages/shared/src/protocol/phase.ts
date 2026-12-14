import type { Phase } from './common.js';

/**
 * Transições válidas da partida (especificação; o servidor aplica na etapa 3+).
 * FINISHED pode vir de qualquer fase de jogo porque uma desconexão pode encerrar a partida.
 */
export const PHASE_TRANSITIONS: Readonly<Record<Phase, readonly Phase[]>> = {
  LOBBY: ['COUNTDOWN'],
  COUNTDOWN: ['LOBBY', 'PLAYING'],
  PLAYING: ['MEETING', 'FINISHED'],
  MEETING: ['VOTING', 'FINISHED'],
  VOTING: ['RESOLUTION', 'FINISHED'],
  RESOLUTION: ['PLAYING', 'FINISHED'],
  FINISHED: ['LOBBY'],
};

export function canTransition(from: Phase, to: Phase): boolean {
  return PHASE_TRANSITIONS[from].includes(to);
}

/** Fases em que o movimento está liberado (no lobby os jogadores andam pelo Átrio). */
export function allowsMovement(phase: Phase): boolean {
  return phase === 'LOBBY' || phase === 'COUNTDOWN' || phase === 'PLAYING';
}

/** Fases em que tarefas podem ser executadas. */
export function allowsTasks(phase: Phase): boolean {
  return phase === 'PLAYING';
}
