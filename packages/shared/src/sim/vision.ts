import type { Vec2 } from '../types/index.js';
import { Cell, cellAt, type CompiledMap } from './map.js';

/** Passo de amostragem do raio (px). Menor que meio tile para não pular quinas de parede. */
const RAY_STEP = 4;

/** Paredes e vazio bloqueiam a visão; props (mesas, caixas) não. */
export function lineOfSight(map: CompiledMap, a: Vec2, b: Vec2): boolean {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const steps = Math.ceil(Math.hypot(dx, dy) / RAY_STEP);
  for (let i = 1; i < steps; i++) {
    const t = i / steps;
    const c = cellAt(map, Math.floor((a.x + dx * t) / map.tileSize), Math.floor((a.y + dy * t) / map.tileSize));
    if (c === Cell.Wall || c === Cell.Void) return false;
  }
  return true;
}

/** `to` está dentro do raio de visão de `from` e sem parede no caminho. */
export function canSee(map: CompiledMap, from: Vec2, to: Vec2, radius: number): boolean {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  if (dx * dx + dy * dy > radius * radius) return false;
  return lineOfSight(map, from, to);
}
