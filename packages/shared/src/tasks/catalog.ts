import { z } from 'zod';
import { TASK_KINDS } from './kinds.js';

/** Metadados de tarefa vindos de content/tasks. */
export const TaskCatalogSchema = z.array(
  z.object({
    kind: z.enum(TASK_KINDS),
    title: z.string().min(1),
    description: z.string().min(1),
    /** Duração mínima plausível; o servidor rejeita conclusões mais rápidas. */
    minDurationMs: z.number().int().nonnegative(),
    implemented: z.boolean(),
  }),
);
export type TaskCatalog = z.infer<typeof TaskCatalogSchema>;
export type TaskInfo = TaskCatalog[number];

export function parseTaskCatalog(input: unknown): TaskCatalog {
  return TaskCatalogSchema.parse(input);
}
