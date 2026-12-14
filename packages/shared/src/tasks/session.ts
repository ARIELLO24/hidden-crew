import type { TaskKind } from './kinds.js';

export type TaskStatus = 'active' | 'completed' | 'cancelled';

/** Ciclo de vida genérico de uma tarefa aberta por um jogador. */
export interface TaskSession<TPuzzle, TProgress, K extends TaskKind = TaskKind> {
  taskId: string;
  kind: K;
  puzzle: TPuzzle;
  progress: TProgress;
  status: TaskStatus;
  startedAt: number;
  completedAt: number | null;
  mistakes: number;
}

/** Conclusão só é plausível depois da duração mínima da tarefa. */
export function isPlausibleCompletion(startedAt: number, completedAt: number, minDurationMs: number): boolean {
  return completedAt - startedAt >= minDurationMs;
}
