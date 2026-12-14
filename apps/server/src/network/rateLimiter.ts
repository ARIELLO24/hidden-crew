/** Balde de fichas por categoria de evento. Puro: o relógio é injetado. */
export interface BucketSpec {
  /** Fichas repostas por segundo. */
  rate: number;
  /** Capacidade (rajada máxima). */
  burst: number;
}

export class RateLimiter<K extends string> {
  private buckets = new Map<K, { tokens: number; at: number }>();

  constructor(
    private readonly specs: Record<K, BucketSpec>,
    private readonly now: () => number,
  ) {}

  take(kind: K): boolean {
    const spec = this.specs[kind];
    const t = this.now();
    const b = this.buckets.get(kind) ?? { tokens: spec.burst, at: t };
    b.tokens = Math.min(spec.burst, b.tokens + ((t - b.at) / 1000) * spec.rate);
    b.at = t;
    const ok = b.tokens >= 1;
    if (ok) b.tokens -= 1;
    this.buckets.set(kind, b);
    return ok;
  }
}
