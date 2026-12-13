import { describe, expect, it } from 'vitest';
import station from '@hidden-crew/content/maps/station.json' with { type: 'json' };
import {
  GAME_CONFIG,
  MapValidationError,
  compileMap,
  isSolidTile,
  nearestInteractable,
  overlapsSolid,
  reachableTiles,
  stepMovement,
  tileIndex,
  type CompiledMap,
  type InputDir,
  type Vec2,
} from '../src/index.js';
import { tinyMap } from './helpers.js';

const map = compileMap(station);
const ts = map.tileSize;
const toTile = (p: Vec2) => ({ x: Math.floor(p.x / ts), y: Math.floor(p.y / ts) });

/** Caminho BFS em tiles (4-vizinhança) até qualquer tile que satisfaça `goal`. */
function bfsPath(m: CompiledMap, from: Vec2, goal: (t: Vec2) => boolean): Vec2[] | null {
  const prev = new Map<number, number>();
  const startK = tileIndex(m, from.x, from.y);
  prev.set(startK, -1);
  const queue: Vec2[] = [from];
  while (queue.length) {
    const cur = queue.shift() as Vec2;
    if (goal(cur)) {
      const path: Vec2[] = [];
      let k = tileIndex(m, cur.x, cur.y);
      while (k !== -1) {
        path.unshift({ x: k % m.width, y: Math.floor(k / m.width) });
        k = prev.get(k) as number;
      }
      return path;
    }
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const n = { x: cur.x + dx, y: cur.y + dy };
      if (isSolidTile(m, n.x, n.y)) continue;
      const k = tileIndex(m, n.x, n.y);
      if (prev.has(k)) continue;
      prev.set(k, tileIndex(m, cur.x, cur.y));
      queue.push(n);
    }
  }
  return null;
}

/** Segue um caminho de tiles usando a física real do jogo, com entradas discretas como o teclado. */
function walk(m: CompiledMap, start: Vec2, path: Vec2[]): Vec2 {
  let p = start;
  for (const tile of path) {
    const target = { x: (tile.x + 0.5) * ts, y: (tile.y + 0.5) * ts };
    for (let i = 0; i < 600; i++) {
      const dx = target.x - p.x;
      const dy = target.y - p.y;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1) break;
      const dir: InputDir = { x: Math.abs(dx) < 1 ? 0 : dx > 0 ? 1 : -1, y: Math.abs(dy) < 1 ? 0 : dy > 0 ? 1 : -1 };
      const step = Math.min(GAME_CONFIG.fixedStep, Math.max(Math.abs(dx), Math.abs(dy)) / GAME_CONFIG.playerSpeed);
      p = stepMovement(m, p, dir, step);
    }
  }
  return p;
}

describe('mapa Ferrugem-7', () => {
  it('compila sem problemas e contém as áreas exigidas', () => {
    expect(map.rooms.map((r) => r.id)).toEqual(
      expect.arrayContaining(['energy', 'comms', 'lab', 'garden', 'maintenance', 'atrium']),
    );
    expect(map.spawns.length).toBeGreaterThanOrEqual(GAME_CONFIG.maxPlayers);
  });

  it('spawns não sobrepõem sólidos e são distintos', () => {
    for (const s of map.spawns) expect(overlapsSolid(map, s)).toBe(false);
    expect(new Set(map.spawns.map((s) => `${s.x},${s.y}`)).size).toBe(map.spawns.length);
  });

  it('todas as salas e spawns são alcançáveis a partir do primeiro spawn', () => {
    const reach = reachableTiles(map, toTile(map.spawns[0] as Vec2));
    for (const room of map.rooms) {
      let any = false;
      for (let y = room.rect.y; y < room.rect.y + room.rect.h; y++)
        for (let x = room.rect.x; x < room.rect.x + room.rect.w; x++) if (reach.has(tileIndex(map, x, y))) any = true;
      expect(any, `sala ${room.id}`).toBe(true);
    }
    for (const s of map.spawns) expect(reach.has(tileIndex(map, toTile(s).x, toTile(s).y))).toBe(true);
  });

  it('não há bolsões de piso isolados', () => {
    const reach = reachableTiles(map, toTile(map.spawns[0] as Vec2));
    let floorCount = 0;
    for (let y = 0; y < map.height; y++) for (let x = 0; x < map.width; x++) if (!isSolidTile(map, x, y)) floorCount++;
    expect(reach.size).toBe(floorCount);
  });

  it.each(map.interactables.map((i) => [i.id, i] as const))(
    'o personagem consegue andar do spawn até %s e interagir',
    (_id, it) => {
      const start = map.spawns[0] as Vec2;
      const path = bfsPath(map, toTile(start), (t) =>
        nearestInteractable(map, { x: (t.x + 0.5) * ts, y: (t.y + 0.5) * ts })?.id === it.id,
      );
      expect(path, 'caminho em tiles').not.toBeNull();
      const end = walk(map, start, path as Vec2[]);
      expect(nearestInteractable(map, end)?.id).toBe(it.id);
    },
  );
});

describe('validação de mapa', () => {
  it('rejeita spawn em parede', () => {
    expect(() => tinyMap({ spawns: [{ x: 0, y: 0 }] })).toThrow(MapValidationError);
  });
  it('rejeita interativo fora de obstáculo', () => {
    expect(() =>
      tinyMap({ interactables: [{ id: 'x', kind: 'task', task: 'symbol-match', tile: { x: 2, y: 2 }, room: 'a' }] }),
    ).toThrow(/terminal/);
  });
  it('rejeita ids duplicados e salas inexistentes', () => {
    expect(() =>
      tinyMap({
        interactables: [
          { id: 't1', kind: 'task', task: 'symbol-match', tile: { x: 4, y: 2 }, room: 'a' },
          { id: 't1', kind: 'task', task: 'symbol-match', tile: { x: 4, y: 2 }, room: 'zzz' },
        ],
      }),
    ).toThrow(/duplicado[\s\S]*inexistente|inexistente[\s\S]*duplicado/);
  });
  it('rejeita retângulos fora dos limites', () => {
    expect(() =>
      tinyMap({ rooms: [{ id: 'a', name: 'A', rect: { x: 5, y: 1, w: 9, h: 2 }, floor: 'plate' }] }),
    ).toThrow(MapValidationError);
  });
  it('rejeita esquema inválido', () => {
    expect(() => compileMap({ id: 'x' })).toThrow(MapValidationError);
  });
});
