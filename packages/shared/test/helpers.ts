import { compileMap, type MapDefinition } from '../src/index.js';

/** Mapa mínimo para testes de colisão: sala 6x4 com um pilar. */
export function tinyMap(overrides: Partial<MapDefinition> = {}) {
  const def: MapDefinition = {
    id: 'tiny',
    name: 'Tiny',
    width: 10,
    height: 8,
    rooms: [{ id: 'a', name: 'A', rect: { x: 1, y: 1, w: 6, h: 4 }, floor: 'plate' }],
    corridors: [],
    obstacles: [{ rect: { x: 4, y: 2, w: 1, h: 1 }, kind: 'console' }],
    doors: [],
    spawns: [{ x: 1, y: 1 }],
    interactables: [{ id: 't1', kind: 'task', task: 'symbol-match', tile: { x: 4, y: 2 }, room: 'a' }],
    ...overrides,
  };
  return compileMap(def);
}
