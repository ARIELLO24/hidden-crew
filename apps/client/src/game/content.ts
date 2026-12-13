import station from '@hidden-crew/content/maps/station.json';
import tasks from '@hidden-crew/content/tasks/tasks.json';
import { compileMap, parseTaskCatalog, type TaskKind } from '@hidden-crew/shared';

/** Conteúdo validado uma vez na carga; um erro aqui falha cedo e com mensagem clara. */
export const STATION = compileMap(station);
export const TASK_CATALOG = parseTaskCatalog(tasks);

export function taskInfo(kind: TaskKind) {
  const info = TASK_CATALOG.find((t) => t.kind === kind);
  if (!info) throw new Error(`Tarefa sem metadados: ${kind}`);
  return info;
}
