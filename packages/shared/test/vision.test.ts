import { describe, expect, it } from 'vitest';
import stationJson from '@hidden-crew/content/maps/station.json' with { type: 'json' };
import { canSee, compileMap, lineOfSight, tileCenter } from '../src/index.js';
import { tinyMap } from './helpers.js';

const station = compileMap(stationJson);

describe('visão', () => {
  it('props não bloqueiam; paredes bloqueiam', () => {
    const m = tinyMap();
    // Pilar (prop) em (4,2): a visão atravessa.
    expect(lineOfSight(m, tileCenter({ x: 2, y: 2 }), tileCenter({ x: 6, y: 2 }))).toBe(true);
    // Do piso para fora da sala, atravessando a parede.
    expect(lineOfSight(m, tileCenter({ x: 2, y: 2 }), tileCenter({ x: 2, y: 7 }))).toBe(false);
  });

  it('respeita o raio', () => {
    const m = tinyMap();
    const a = tileCenter({ x: 1, y: 1 });
    const b = tileCenter({ x: 6, y: 1 });
    expect(canSee(m, a, b, 100)).toBe(true);
    expect(canSee(m, a, b, 79)).toBe(false);
  });

  it('na estação, salas vizinhas separadas por parede não se veem', () => {
    // Energia (3..16) e Átrio (25..38) não têm linha direta pela parede.
    const energy = tileCenter({ x: 15, y: 10 });
    const atrium = tileCenter({ x: 26, y: 18 });
    expect(canSee(station, energy, atrium, 10_000)).toBe(false);
    // Dentro do Átrio, pontos opostos se veem.
    expect(canSee(station, tileCenter({ x: 26, y: 18 }), tileCenter({ x: 37, y: 25 }), 10_000)).toBe(true);
  });
});
