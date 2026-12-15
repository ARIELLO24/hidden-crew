import type { InputDir, TaskKind } from '@hidden-crew/shared';

/** Eventos entre o mundo (Phaser) e a interface (React). Só dados serializáveis. */
export interface GameEvents {
  /** Mundo → UI */
  'world:ready': { mapName: string };
  'world:room': { roomName: string | null };
  /** Alvo de interação mais próximo. `note` explica por que está indisponível. */
  'world:hint': { interactableId: string; title: string; available: boolean; note?: string } | null;
  /** Treinamento: abre o minigame localmente. */
  'world:task-open': { interactableId: string; kind: TaskKind };
  /** Online: pedido de interação (terminal, console ou sinalizador), enviado ao servidor. */
  'world:interact': { targetId: string };
  /** Online (infiltrado): jogador ao alcance para desativar, e o pedido em si. */
  'world:target': { id: string; name: string } | null;
  'world:deactivate': { targetId: string };
  /** UI → mundo */
  'ui:task-closed': { interactableId: string; completed: boolean };
  'ui:input-lock': { locked: boolean };
  /** Largura (px CSS) coberta por painéis à direita; a câmera centraliza o jogador no resto. */
  'ui:inset': { right: number };
  /** Controles de toque: direção do joystick virtual (soma-se ao teclado) e o botão Usar. */
  'ui:touch-dir': InputDir;
  'ui:interact': Record<string, never>;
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
