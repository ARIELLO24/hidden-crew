import type { InputDir } from '@hidden-crew/shared';

export interface QueuedInput {
  seq: number;
  dir: InputDir;
}

/** Máximo de entradas guardadas por jogador. Acima disso o cliente está fora de ritmo ou abusando. */
export const MAX_QUEUED_INPUTS = 30;
/** Orçamento máximo: permite recuperar até 4 ticks atrasados por jitter, nunca andar mais rápido no longo prazo. */
export const MAX_INPUT_BUDGET = 4;

/**
 * Fila de entradas de um jogador. Cada entrada vale exatamente um tick de movimento.
 * O orçamento cresce 1 por tick do servidor, então ninguém processa mais que ~20 entradas/s (anti speedhack).
 */
export class InputQueue {
  private queue: QueuedInput[] = [];
  private budget = 1;
  /** Maior seq já aceito (enfileirado). Repetidos e antigos são descartados. */
  private lastAcceptedSeq = 0;
  /** Último seq efetivamente aplicado — enviado ao cliente como ackSeq. */
  lastProcessedSeq = 0;
  dropped = 0;

  push(input: QueuedInput): 'accepted' | 'duplicate' | 'overflow' {
    if (input.seq <= this.lastAcceptedSeq) return 'duplicate';
    if (this.queue.length >= MAX_QUEUED_INPUTS) {
      this.dropped++;
      return 'overflow';
    }
    this.lastAcceptedSeq = input.seq;
    this.queue.push(input);
    return 'accepted';
  }

  /** Reconexão: descarta o que não foi processado e alinha a numeração ao último ack. */
  resetPending(): void {
    this.queue = [];
    this.lastAcceptedSeq = this.lastProcessedSeq;
    this.budget = 1;
  }

  /** Chamado uma vez por tick: devolve as entradas que cabem no orçamento. */
  drain(): QueuedInput[] {
    this.budget = Math.min(MAX_INPUT_BUDGET, this.budget + 1);
    const out: QueuedInput[] = [];
    while (this.queue.length && this.budget >= 1) {
      out.push(this.queue.shift() as QueuedInput);
      this.budget -= 1;
    }
    return out;
  }

  get size(): number {
    return this.queue.length;
  }
}
