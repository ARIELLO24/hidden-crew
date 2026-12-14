import { GAME_CONFIG } from '../config/index.js';
import type { InputDir, Vec2 } from '../types/index.js';
import { isSolidTile, type CompiledMap } from './map.js';

export interface MoveOptions {
  speed?: number;
  hitbox?: { width: number; height: number };
}

const EPS = 1e-4;

/** Verdadeiro se a caixa centrada em `p` sobrepõe algum tile sólido. */
export function overlapsSolid(
  map: CompiledMap,
  p: Vec2,
  hitbox: { width: number; height: number } = GAME_CONFIG.playerHitbox,
): boolean {
  const ts = map.tileSize;
  const left = p.x - hitbox.width / 2;
  const right = p.x + hitbox.width / 2;
  const top = p.y - hitbox.height / 2;
  const bottom = p.y + hitbox.height / 2;
  const x0 = Math.floor(left / ts);
  const x1 = Math.floor((right - EPS) / ts);
  const y0 = Math.floor(top / ts);
  const y1 = Math.floor((bottom - EPS) / ts);
  for (let ty = y0; ty <= y1; ty++) for (let tx = x0; tx <= x1; tx++) if (isSolidTile(map, tx, ty)) return true;
  return false;
}

function moveAxis(map: CompiledMap, p: Vec2, axis: 'x' | 'y', delta: number, hitbox: { width: number; height: number }): Vec2 {
  if (delta === 0) return p;
  const next = { ...p, [axis]: p[axis] + delta };
  if (!overlapsSolid(map, next, hitbox)) return next;
  // Encosta na borda do tile que bloqueou.
  const ts = map.tileSize;
  const half = axis === 'x' ? hitbox.width / 2 : hitbox.height / 2;
  if (delta > 0) {
    const edge = Math.floor((next[axis] + half - EPS) / ts) * ts;
    const clamped = { ...p, [axis]: Math.max(p[axis], edge - half) };
    return overlapsSolid(map, clamped, hitbox) ? p : clamped;
  }
  const edge = (Math.floor((next[axis] - half) / ts) + 1) * ts;
  const clamped = { ...p, [axis]: Math.min(p[axis], edge + half) };
  return overlapsSolid(map, clamped, hitbox) ? p : clamped;
}

/**
 * Avança a posição de um personagem por `dt` segundos.
 * Função pura e determinística: a mesma no cliente (previsão) e no servidor (autoridade).
 */
export function stepMovement(map: CompiledMap, pos: Vec2, dir: InputDir, dt: number, opts: MoveOptions = {}): Vec2 {
  const speed = opts.speed ?? GAME_CONFIG.playerSpeed;
  const hitbox = opts.hitbox ?? GAME_CONFIG.playerHitbox;
  const step = Math.min(Math.max(dt, 0), GAME_CONFIG.maxStep);
  if ((dir.x === 0 && dir.y === 0) || step === 0) return pos;
  // Normalização sem Math.hypot: o resultado é idêntico em qualquer motor JS (previsão = servidor).
  const k = dir.x !== 0 && dir.y !== 0 ? Math.SQRT1_2 : 1;
  const dist = speed * step;
  let p = moveAxis(map, pos, 'x', dir.x * k * dist, hitbox);
  p = moveAxis(map, p, 'y', dir.y * k * dist, hitbox);
  return p;
}

/** Aplica uma entrada de rede: um tick do servidor dividido nos mesmos subpassos fixos do cliente. */
export function applyInputTick(map: CompiledMap, pos: Vec2, dir: InputDir, substeps = GAME_CONFIG.substepsPerTick): Vec2 {
  let p = pos;
  for (let i = 0; i < substeps; i++) p = stepMovement(map, p, dir, GAME_CONFIG.fixedStep);
  return p;
}

/** Interativo mais próximo dentro do alcance, ou null. */
export function nearestInteractable(
  map: CompiledMap,
  pos: Vec2,
  range = GAME_CONFIG.interactRange,
  filter: (it: CompiledMap['interactables'][number]) => boolean = () => true,
) {
  let best: CompiledMap['interactables'][number] | null = null;
  let bestD = Infinity;
  for (const it of map.interactables) {
    if (!filter(it)) continue;
    const d = Math.hypot(it.point.x - pos.x, it.point.y - pos.y);
    if (d <= range && d < bestD) {
      best = it;
      bestD = d;
    }
  }
  return best;
}
