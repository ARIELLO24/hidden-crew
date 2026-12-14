import { describe, expect, it } from 'vitest';
import station from '@hidden-crew/content/maps/station.json' with { type: 'json' };
import { GAME_CONFIG, applyInputTick, compileMap, type InputDir, type Vec2 } from '@hidden-crew/shared';
import { Predictor } from '../src/network/prediction';
import { INTERP_DELAY_MS, RemoteInterpolator, type RemotePlayer } from '../src/network/interpolation';

const map = compileMap(station);
const spawn = map.spawns[0] as Vec2;
const S = GAME_CONFIG.substepsPerTick;

/** Simula o servidor processando as entradas recebidas. */
function serverRun(start: Vec2, inputs: { seq: number; dir: InputDir }[]) {
  let p = start;
  for (const i of inputs) p = applyInputTick(map, p, i.dir);
  return p;
}

describe('Predictor', () => {
  it('não envia nada antes do primeiro snapshot', () => {
    const pr = new Predictor(map, spawn);
    expect(pr.substep(() => ({ x: 1, y: 0 }))).toBeNull();
    expect(pr.pos).toEqual(spawn);
  });

  it('envia uma entrada a cada 3 subpassos e prevê exatamente o que o servidor calcula', () => {
    const pr = new Predictor(map, spawn);
    pr.reconcile(spawn, 0);
    const sent: { seq: number; dir: InputDir }[] = [];
    const dirs: InputDir[] = [{ x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: -1 }, { x: -1, y: 0 }];
    for (let tick = 0; tick < 12; tick++)
      for (let s = 0; s < S; s++) {
        const out = pr.substep(() => dirs[tick % dirs.length]!);
        if (out) sent.push(out);
      }
    expect(sent.map((s) => s.seq)).toEqual(Array.from({ length: 12 }, (_, i) => i + 1));
    const server = serverRun(spawn, sent);
    expect(pr.pos).toEqual(server);
    pr.reconcile(server, 12);
    expect(pr.lastCorrection).toBe(0);
    expect(pr.pendingCount).toBe(0);
  });

  it('reconcilia com ack parcial reaplicando só o pendente, incluindo tick em andamento', () => {
    const pr = new Predictor(map, spawn);
    pr.reconcile(spawn, 0);
    const sent: { seq: number; dir: InputDir }[] = [];
    // 5 ticks completos + 1 subpasso do sexto.
    for (let i = 0; i < 5 * S + 1; i++) {
      const out = pr.substep(() => ({ x: 1, y: 0 }));
      if (out) sent.push(out);
    }
    const predicted = { ...pr.pos };
    const server = serverRun(spawn, sent.slice(0, 3));
    pr.reconcile(server, 3);
    expect(pr.pos.x).toBeCloseTo(predicted.x, 9);
    expect(pr.lastCorrection).toBeLessThan(1e-9);
  });

  it('corrige quando o servidor diverge (ex.: teleporte no início da partida)', () => {
    const pr = new Predictor(map, spawn);
    pr.reconcile(spawn, 0);
    for (let i = 0; i < S; i++) pr.substep(() => ({ x: 1, y: 0 }));
    const other = map.spawns[3] as Vec2;
    pr.reconcile(other, 1);
    expect(pr.pos).toEqual(other);
    expect(pr.lastCorrection).toBeGreaterThan(10);
  });

  it('após reconexão continua a numeração a partir do ack do servidor', () => {
    const pr = new Predictor(map, spawn);
    pr.reconcile(spawn, 41);
    expect(pr.substep(() => ({ x: 0, y: 0 }))?.seq).toBe(42);
  });
});

describe('RemoteInterpolator', () => {
  const remote = (x: number): RemotePlayer => ({
    id: 'p_aaaaaaaa',
    name: 'Bia',
    color: 'teal',
    pos: { x, y: 100 },
    facing: 'right',
    moving: true,
  });

  it('interpola entre snapshots com atraso fixo', () => {
    const it = new RemoteInterpolator();
    // servidor em 1000/1050/1100; chegam com 20 ms de latência
    it.push(1000, [remote(0)], 5020);
    it.push(1050, [remote(10)], 5070);
    it.push(1100, [remote(20)], 5120);
    // offset = 4020; local 5145 → rt = 5145 - 4020 - 100 = 1025 → metade entre 0 e 10
    const [p] = it.sample(5145);
    expect(p!.pos.x).toBeCloseTo(5);
    expect(INTERP_DELAY_MS).toBe(100);
  });

  it('segura o último quadro sem extrapolar', () => {
    const it = new RemoteInterpolator();
    it.push(1000, [remote(0)], 5000);
    it.push(1050, [remote(10)], 5050);
    expect(it.sample(9999)[0]!.pos.x).toBe(10);
  });

  it('ignora snapshots fora de ordem e lida com jogador que acabou de entrar ou saiu', () => {
    const it = new RemoteInterpolator();
    it.push(1000, [remote(0)], 5000);
    it.push(1100, [remote(20)], 5100);
    it.push(1050, [remote(999)], 5101);
    const newcomer = { ...remote(50), id: 'p_bbbbbbbb' };
    it.push(1150, [newcomer], 5150);
    const out = it.sample(5150);
    expect(out.map((p) => p.id)).toEqual(['p_bbbbbbbb']);
    expect(out[0]!.pos.x).toBe(50);
  });
});
