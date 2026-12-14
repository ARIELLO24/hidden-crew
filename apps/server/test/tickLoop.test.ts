import { describe, expect, it } from 'vitest';
import { startTickLoop } from '../src/simulation/tickLoop.js';

describe('startTickLoop', () => {
  it('mantém 20 ticks/s mesmo com timer que atrasa como no Windows', () => {
    let t = 0;
    const box: { fn: (() => void) | null } = { fn: null };
    let ticks = 0;
    const stop = startTickLoop({
      hz: 20,
      tick: () => ticks++,
      now: () => t,
      schedule: (fn) => {
        box.fn = fn;
        return 1;
      },
      cancel: () => (box.fn = null),
    });
    // Simula timer que só dispara em múltiplos de 15,625 ms e sempre atrasado.
    while (t < 10_000) {
      t += 15.625 * 4;
      box.fn?.();
    }
    stop();
    expect(ticks).toBeGreaterThanOrEqual(199);
    expect(ticks).toBeLessThanOrEqual(200);
  });

  it('descarta atraso enorme em vez de disparar uma rajada', () => {
    let t = 0;
    const box: { fn: (() => void) | null } = { fn: null };
    let ticks = 0;
    startTickLoop({ hz: 20, tick: () => ticks++, now: () => t, schedule: (fn) => ((box.fn = fn), 1), cancel: () => undefined });
    t = 60_000;
    box.fn!();
    expect(ticks).toBe(5);
  });

  it('timer real: cadência média de 20 Hz', async () => {
    let ticks = 0;
    const stop = startTickLoop({ hz: 20, tick: () => ticks++ });
    await new Promise((r) => setTimeout(r, 1000));
    stop();
    expect(ticks).toBeGreaterThanOrEqual(18);
    expect(ticks).toBeLessThanOrEqual(21);
  });
});
