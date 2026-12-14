import { GAME_CONFIG, stepMovement, type CompiledMap, type InputDir, type Vec2 } from '@hidden-crew/shared';

interface Pending {
  seq: number;
  dir: InputDir;
  /** Subpassos já aplicados localmente (0..substepsPerTick). */
  applied: number;
}

/** Limite de entradas sem confirmação (3 s). Acima disso o servidor não está respondendo. */
const MAX_PENDING = GAME_CONFIG.tickRate * 3;

/**
 * Previsão do jogador local com reconciliação.
 * Cada entrada enviada cobre um tick (3 subpassos fixos). O cliente aplica os subpassos à medida
 * que o tempo passa; ao receber um snapshot, parte da posição do servidor e reaplica o que ainda
 * não foi confirmado. Como a física é determinística, a correção normal é zero.
 */
export class Predictor {
  pos: Vec2;
  private pending: Pending[] = [];
  private seq = 0;
  private synced = false;
  /** Maior correção observada (px), para diagnóstico. */
  maxCorrection = 0;
  lastCorrection = 0;

  constructor(
    private readonly map: CompiledMap,
    start: Vec2,
  ) {
    this.pos = { ...start };
  }

  get isSynced(): boolean {
    return this.synced;
  }

  get pendingCount(): number {
    return this.pending.length;
  }

  /**
   * Avança um subpasso fixo. Retorna a entrada a enviar quando um novo tick começa.
   * `sample` só é chamado no início de cada tick.
   */
  substep(sample: () => InputDir): { seq: number; dir: InputDir } | null {
    if (!this.synced) return null;
    let cur = this.pending[this.pending.length - 1];
    let toSend: { seq: number; dir: InputDir } | null = null;
    if (!cur || cur.applied >= GAME_CONFIG.substepsPerTick) {
      if (this.pending.length >= MAX_PENDING) return null;
      cur = { seq: ++this.seq, dir: sample(), applied: 0 };
      this.pending.push(cur);
      toSend = { seq: cur.seq, dir: cur.dir };
    }
    this.pos = stepMovement(this.map, this.pos, cur.dir, GAME_CONFIG.fixedStep);
    cur.applied++;
    return toSend;
  }

  /** Aplica um snapshot autoritativo. No primeiro, sincroniza posição e numeração. */
  reconcile(serverPos: Vec2, ackSeq: number): void {
    if (!this.synced) {
      this.reset(serverPos, ackSeq);
      return;
    }
    this.pending = this.pending.filter((p) => p.seq > ackSeq);
    let p = { ...serverPos };
    for (const input of this.pending)
      for (let i = 0; i < input.applied; i++) p = stepMovement(this.map, p, input.dir, GAME_CONFIG.fixedStep);
    this.lastCorrection = Math.hypot(p.x - this.pos.x, p.y - this.pos.y);
    this.maxCorrection = Math.max(this.maxCorrection, this.lastCorrection);
    this.pos = p;
  }

  /** Recomeça a partir do estado do servidor (entrada na sala ou reconexão). */
  reset(pos: Vec2, ackSeq: number): void {
    this.pos = { ...pos };
    this.pending = [];
    this.seq = ackSeq;
    this.synced = true;
  }

  /** Conexão caiu: para de prever até o próximo snapshot. */
  desync(): void {
    this.synced = false;
    this.pending = [];
  }
}
