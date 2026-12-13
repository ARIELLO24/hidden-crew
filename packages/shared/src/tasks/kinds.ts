/** Tipos de tarefa conhecidos. Novos minigames entram aqui e em content/tasks. */
export const TASK_KINDS = ['symbol-match', 'calibration-order', 'frequency-align'] as const;
export type TaskKind = (typeof TASK_KINDS)[number];
