/**
 * Laço de passo fixo. `setInterval(50)` no Windows dispara a cada ~62 ms (resolução de 15,6 ms do timer),
 * o que dava 16 ticks/s e fazia a fila de entradas crescer. Aqui a cadência média é exata:
 * cada chamada executa quantos ticks já venceram (com limite) e agenda a próxima.
 */
export interface TickLoopOptions {
  hz: number;
  tick: () => void;
  now?: () => number;
  /** Máximo de ticks de recuperação por chamada; atraso maior é descartado (ex.: processo suspenso). */
  maxCatchUp?: number;
  schedule?: (fn: () => void, ms: number) => unknown;
  cancel?: (handle: unknown) => void;
}

export function startTickLoop(o: TickLoopOptions): () => void {
  const now = o.now ?? (() => performance.now());
  const schedule = o.schedule ?? ((fn, ms) => setTimeout(fn, ms));
  const cancel = o.cancel ?? ((h) => clearTimeout(h as NodeJS.Timeout));
  const step = 1000 / o.hz;
  const maxCatchUp = o.maxCatchUp ?? 5;
  let next = now() + step;
  let handle: unknown = null;
  let stopped = false;

  const run = () => {
    if (stopped) return;
    const t = now();
    let n = 0;
    while (t >= next && n < maxCatchUp) {
      o.tick();
      next += step;
      n++;
    }
    if (t - next > step * maxCatchUp) next = t + step; // atraso grande: recomeça sem rajada
    handle = schedule(run, Math.max(0, next - now()));
  };
  handle = schedule(run, step);
  return () => {
    stopped = true;
    cancel(handle);
  };
}
