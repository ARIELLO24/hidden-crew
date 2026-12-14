import type { TaskKind } from '@hidden-crew/shared';

/** Eventos entre o mundo (Phaser) e a interface (React). Só dados serializáveis. */
export interface GameEvents {
  /** Mundo → UI */
  'world:ready': { mapName: string };
  'world:room': { roomName: string | null };
  'world:hint': { interactableId: string; title: string; available: boolean } | null;
  'world:task-open': { interactableId: string; kind: TaskKind };
  /** UI → mundo */
  'ui:task-closed': { interactableId: string; completed: boolean };
  'ui:input-lock': { locked: boolean };
  /** Largura (px CSS) coberta por painéis à direita; a câmera centraliza o jogador no resto. */
  'ui:inset': { right: number };
}

type Handler<T> = (payload: T) => void;

export class EventBus<E extends object> {
  private handlers = new Map<keyof E, Set<Handler<never>>>();

  on<K extends keyof E>(event: K, handler: Handler<E[K]>): () => void {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler as Handler<never>);
    return () => set.delete(handler as Handler<never>);
  }

  emit<K extends keyof E>(event: K, payload: E[K]): void {
    this.handlers.get(event)?.forEach((h) => (h as Handler<E[K]>)(payload));
  }

  clear(): void {
    this.handlers.clear();
  }
}

export type GameBus = EventBus<GameEvents>;
