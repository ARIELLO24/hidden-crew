import { z } from 'zod';
import { GAME_CONFIG } from '../config/index.js';
import type { Vec2 } from '../types/index.js';
import { TASK_KINDS } from '../tasks/kinds.js';

const TileRectSchema = z.object({
  x: z.number().int().nonnegative(),
  y: z.number().int().nonnegative(),
  w: z.number().int().positive(),
  h: z.number().int().positive(),
});
const TilePointSchema = z.object({ x: z.number().int().nonnegative(), y: z.number().int().nonnegative() });

export const FLOOR_KINDS = ['plate', 'grate', 'garden', 'lab', 'hazard'] as const;
export type FloorKind = (typeof FLOOR_KINDS)[number];
/** Consoles de ação (não são tarefas): reunião e reparos de sabotagem. */
export const CONSOLE_ACTIONS = ['meeting', 'fix-lights', 'fix-comms', 'restore'] as const;
export type ConsoleAction = (typeof CONSOLE_ACTIONS)[number];
export const PROP_KINDS = ['console', 'crate', 'planter', 'pipe', 'tank', 'bench', 'antenna', 'generator'] as const;
export type PropKind = (typeof PROP_KINDS)[number];

/** Conteúdo de mapa, em coordenadas de tile. Autoria por retângulos. */
export const MapDefinitionSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  width: z.number().int().min(8).max(256),
  height: z.number().int().min(8).max(256),
  rooms: z
    .array(
      z.object({
        id: z.string().min(1),
        name: z.string().min(1),
        rect: TileRectSchema,
        floor: z.enum(FLOOR_KINDS),
      }),
    )
    .min(1),
  corridors: z.array(z.object({ rect: TileRectSchema, floor: z.enum(FLOOR_KINDS) })),
  obstacles: z.array(z.object({ rect: TileRectSchema, kind: z.enum(PROP_KINDS) })),
  doors: z.array(
    z.object({
      id: z.string().min(1),
      rect: TileRectSchema,
      between: z.tuple([z.string(), z.string()]),
    }),
  ),
  spawns: z.array(TilePointSchema).min(1),
  interactables: z.array(
    z.discriminatedUnion('kind', [
      z.object({
        id: z.string().min(1),
        kind: z.literal('task'),
        task: z.enum(TASK_KINDS),
        tile: TilePointSchema,
        room: z.string().min(1),
      }),
      z.object({
        id: z.string().min(1),
        kind: z.literal('console'),
        action: z.enum(CONSOLE_ACTIONS),
        tile: TilePointSchema,
        room: z.string().min(1),
      }),
    ]),
  ),
});

export type MapDefinition = z.infer<typeof MapDefinitionSchema>;

export const Cell = { Void: 0, Floor: 1, Wall: 2, Prop: 3 } as const;
export type Cell = (typeof Cell)[keyof typeof Cell];

interface InteractableBase {
  id: string;
  room: string;
  tile: Vec2;
  /** Ponto de interação em pixels de mundo (centro do tile). */
  point: Vec2;
}
export type TaskInteractable = InteractableBase & { kind: 'task'; task: (typeof TASK_KINDS)[number] };
export type ConsoleInteractable = InteractableBase & { kind: 'console'; action: ConsoleAction };
export type Interactable = TaskInteractable | ConsoleInteractable;

export interface CompiledMap {
  id: string;
  name: string;
  width: number;
  height: number;
  tileSize: number;
  cells: Uint8Array;
  floor: (FloorKind | null)[];
  props: { rect: { x: number; y: number; w: number; h: number }; kind: PropKind }[];
  rooms: MapDefinition['rooms'];
  doors: MapDefinition['doors'];
  /** Pontos de nascimento em pixels de mundo. */
  spawns: Vec2[];
  interactables: Interactable[];
}

export class MapValidationError extends Error {
  constructor(public readonly problems: string[]) {
    super(`Mapa inválido:\n- ${problems.join('\n- ')}`);
    this.name = 'MapValidationError';
  }
}

const idx = (m: { width: number }, x: number, y: number) => y * m.width + x;

export function cellAt(map: CompiledMap, tx: number, ty: number): Cell {
  if (tx < 0 || ty < 0 || tx >= map.width || ty >= map.height) return Cell.Void;
  return map.cells[idx(map, tx, ty)] as Cell;
}

export function isSolidTile(map: CompiledMap, tx: number, ty: number): boolean {
  return cellAt(map, tx, ty) !== Cell.Floor;
}

export function tileCenter(tile: Vec2, tileSize = GAME_CONFIG.tileSize): Vec2 {
  return { x: (tile.x + 0.5) * tileSize, y: (tile.y + 0.5) * tileSize };
}

/** Valida o JSON de conteúdo e rasteriza num grid de colisão. Lança MapValidationError. */
export function compileMap(input: unknown): CompiledMap {
  const parsed = MapDefinitionSchema.safeParse(input);
  if (!parsed.success) {
    throw new MapValidationError(parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`));
  }
  const def = parsed.data;
  const problems: string[] = [];
  const { width, height } = def;
  const cells = new Uint8Array(width * height);
  const floor: (FloorKind | null)[] = new Array<FloorKind | null>(width * height).fill(null);

  const inBounds = (r: { x: number; y: number; w: number; h: number }) =>
    r.x + r.w <= width && r.y + r.h <= height;

  const paint = (r: { x: number; y: number; w: number; h: number }, kind: FloorKind, label: string) => {
    if (!inBounds(r)) {
      problems.push(`${label} fora dos limites`);
      return;
    }
    for (let y = r.y; y < r.y + r.h; y++)
      for (let x = r.x; x < r.x + r.w; x++) {
        cells[idx(def, x, y)] = Cell.Floor;
        floor[idx(def, x, y)] = kind;
      }
  };

  const seen = new Set<string>();
  const unique = (id: string, label: string) => {
    if (seen.has(id)) problems.push(`id duplicado: ${label} ${id}`);
    seen.add(id);
  };

  for (const room of def.rooms) {
    unique(room.id, 'sala');
    paint(room.rect, room.floor, `sala ${room.id}`);
  }
  def.corridors.forEach((c, i) => paint(c.rect, c.floor, `corredor #${i}`));

  for (const [i, o] of def.obstacles.entries()) {
    if (!inBounds(o.rect)) {
      problems.push(`obstáculo #${i} fora dos limites`);
      continue;
    }
    for (let y = o.rect.y; y < o.rect.y + o.rect.h; y++)
      for (let x = o.rect.x; x < o.rect.x + o.rect.w; x++) {
        if (cells[idx(def, x, y)] !== Cell.Floor) problems.push(`obstáculo #${i} fora do piso em (${x},${y})`);
        cells[idx(def, x, y)] = Cell.Prop;
      }
  }

  // Paredes: todo tile vazio vizinho (8 direções) de piso ou prop.
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      if (cells[idx(def, x, y)] !== Cell.Void) continue;
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++)
        for (let dx = -1; dx <= 1 && !near; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const c = cells[idx(def, nx, ny)];
          if (c === Cell.Floor || c === Cell.Prop) near = true;
        }
      if (near) cells[idx(def, x, y)] = Cell.Wall;
    }

  const roomIds = new Set(def.rooms.map((r) => r.id));
  for (const door of def.doors) {
    unique(door.id, 'porta');
    for (const r of door.between) if (!roomIds.has(r)) problems.push(`porta ${door.id} referencia sala inexistente ${r}`);
    for (let y = door.rect.y; y < door.rect.y + door.rect.h; y++)
      for (let x = door.rect.x; x < door.rect.x + door.rect.w; x++)
        if (cells[idx(def, x, y)] !== Cell.Floor) problems.push(`porta ${door.id} fora do piso em (${x},${y})`);
  }

  for (const [i, s] of def.spawns.entries())
    if (s.x >= width || s.y >= height || cells[idx(def, s.x, s.y)] !== Cell.Floor)
      problems.push(`spawn #${i} não está em piso livre`);

  const interactables: Interactable[] = [];
  for (const it of def.interactables) {
    unique(it.id, 'interativo');
    if (!roomIds.has(it.room)) problems.push(`interativo ${it.id} em sala inexistente ${it.room}`);
    if (it.tile.x >= width || it.tile.y >= height || cells[idx(def, it.tile.x, it.tile.y)] !== Cell.Prop)
      problems.push(`interativo ${it.id} precisa estar sobre um obstáculo (terminal)`);
    const base = { id: it.id, room: it.room, tile: { ...it.tile }, point: tileCenter(it.tile) };
    interactables.push(it.kind === 'task' ? { ...base, kind: 'task', task: it.task } : { ...base, kind: 'console', action: it.action });
  }

  if (problems.length) throw new MapValidationError(problems);

  return {
    id: def.id,
    name: def.name,
    width,
    height,
    tileSize: GAME_CONFIG.tileSize,
    cells,
    floor,
    props: def.obstacles.map((o) => ({ rect: { ...o.rect }, kind: o.kind })),
    rooms: def.rooms,
    doors: def.doors,
    spawns: def.spawns.map((s) => tileCenter(s)),
    interactables,
  };
}

/** Tiles de piso alcançáveis (4-vizinhança) a partir de um tile inicial. */
export function reachableTiles(map: CompiledMap, start: Vec2): Set<number> {
  const seen = new Set<number>();
  if (isSolidTile(map, start.x, start.y)) return seen;
  const queue: Vec2[] = [start];
  seen.add(idx(map, start.x, start.y));
  while (queue.length) {
    const { x, y } = queue.shift() as Vec2;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const nx = x + dx;
      const ny = y + dy;
      if (isSolidTile(map, nx, ny)) continue;
      const k = idx(map, nx, ny);
      if (seen.has(k)) continue;
      seen.add(k);
      queue.push({ x: nx, y: ny });
    }
  }
  return seen;
}

export function tileIndex(map: CompiledMap, tx: number, ty: number): number {
  return idx(map, tx, ty);
}

/** Sala que contém um ponto de mundo, se houver. */
export function roomAt(map: CompiledMap, p: Vec2): MapDefinition['rooms'][number] | undefined {
  const tx = Math.floor(p.x / map.tileSize);
  const ty = Math.floor(p.y / map.tileSize);
  return map.rooms.find((r) => tx >= r.rect.x && ty >= r.rect.y && tx < r.rect.x + r.rect.w && ty < r.rect.y + r.rect.h);
}
