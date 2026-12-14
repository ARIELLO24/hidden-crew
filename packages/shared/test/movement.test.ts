import { describe, expect, it } from 'vitest';
import { GAME_CONFIG, applyInputTick, nearestInteractable, overlapsSolid, stepMovement } from '../src/index.js';
import { tinyMap } from './helpers.js';

const map = tinyMap();
// Sala ocupa x 16..112, y 16..80 em pixels. Pilar em x 64..80, y 32..48.

describe('stepMovement', () => {
  it('move livremente na velocidade configurada', () => {
    const p = stepMovement(map, { x: 30, y: 70 }, { x: 1, y: 0 }, 0.1);
    expect(p.x).toBeCloseTo(30 + GAME_CONFIG.playerSpeed * 0.1);
    expect(p.y).toBe(70);
  });

  it('normaliza a diagonal', () => {
    const p = stepMovement(map, { x: 40, y: 70 }, { x: 1, y: -1 }, 0.05);
    const d = Math.hypot(p.x - 40, p.y - 70);
    expect(d).toBeCloseTo(GAME_CONFIG.playerSpeed * 0.05);
  });

  it('para encostado na parede sem atravessar', () => {
    let p = { x: 30, y: 70 };
    for (let i = 0; i < 200; i++) p = stepMovement(map, p, { x: -1, y: 0 }, 1 / 60);
    expect(p.x).toBeCloseTo(16 + GAME_CONFIG.playerHitbox.width / 2, 3);
    expect(overlapsSolid(map, p)).toBe(false);
  });

  it('desliza ao longo da parede na diagonal', () => {
    let p = { x: 30, y: 25 };
    for (let i = 0; i < 30; i++) p = stepMovement(map, p, { x: 1, y: -1 }, 1 / 60);
    expect(p.y).toBeCloseTo(16 + GAME_CONFIG.playerHitbox.height / 2, 3);
    expect(p.x).toBeGreaterThan(30);
  });

  it('colide com obstáculos (props)', () => {
    let p = { x: 50, y: 40 };
    for (let i = 0; i < 120; i++) p = stepMovement(map, p, { x: 1, y: 0 }, 1 / 60);
    expect(p.x).toBeCloseTo(64 - GAME_CONFIG.playerHitbox.width / 2, 3);
  });

  it('limita dt para não atravessar paredes após travamentos', () => {
    const p = stepMovement(map, { x: 30, y: 70 }, { x: -1, y: 0 }, 10);
    expect(overlapsSolid(map, p)).toBe(false);
    expect(p.x).toBeGreaterThanOrEqual(16 + GAME_CONFIG.playerHitbox.width / 2 - 1e-6);
  });

  it('ignora dt negativo e entrada nula', () => {
    const start = { x: 30, y: 70 };
    expect(stepMovement(map, start, { x: 1, y: 0 }, -1)).toEqual(start);
    expect(stepMovement(map, start, { x: 0, y: 0 }, 0.1)).toEqual(start);
  });
});

describe('nearestInteractable', () => {
  it('encontra o terminal dentro do alcance e ignora fora dele', () => {
    expect(nearestInteractable(map, { x: 72, y: 54 })?.id).toBe('t1');
    expect(nearestInteractable(map, { x: 20, y: 70 })).toBeNull();
  });
});

describe('applyInputTick', () => {
  it('equivale a 3 subpassos fixos e cobre 1/20 s de movimento', () => {
    const start = { x: 30, y: 70 };
    let manual = start;
    for (let i = 0; i < GAME_CONFIG.substepsPerTick; i++) manual = stepMovement(map, manual, { x: 1, y: 0 }, GAME_CONFIG.fixedStep);
    const tick = applyInputTick(map, start, { x: 1, y: 0 });
    expect(tick).toEqual(manual);
    expect(tick.x - start.x).toBeCloseTo(GAME_CONFIG.playerSpeed / GAME_CONFIG.tickRate);
  });

  it('diagonal usa a mesma constante em qualquer motor (sem Math.hypot)', () => {
    const p = stepMovement(map, { x: 40, y: 70 }, { x: 1, y: -1 }, 0.05);
    expect(p.x).toBe(40 + Math.SQRT1_2 * (GAME_CONFIG.playerSpeed * 0.05));
    expect(p.y).toBe(70 - Math.SQRT1_2 * (GAME_CONFIG.playerSpeed * 0.05));
  });
});
