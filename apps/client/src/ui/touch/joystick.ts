import type { InputDir } from '@hidden-crew/shared';

export interface JoystickState {
  /** Direção em 8 setores, igual à do teclado (o servidor só aceita -1, 0 e 1 por eixo). */
  dir: InputDir;
  /** Deslocamento do botão central, limitado ao raio (px). */
  knob: { x: number; y: number };
}

/** Fração do raio sem efeito, para um toque parado não andar sozinho. */
export const DEAD_ZONE = 0.28;

/**
 * Converte o deslocamento do dedo (dx, dy em px, a partir do centro) em direção.
 * Setores de 45°: diagonais valem entre 22,5° e 67,5° de cada eixo.
 */
export function joystickDir(dx: number, dy: number, radius: number): JoystickState {
  const dist = Math.hypot(dx, dy);
  const scale = dist > radius && dist > 0 ? radius / dist : 1;
  const knob = { x: dx * scale, y: dy * scale };
  if (!Number.isFinite(dist) || radius <= 0 || dist < radius * DEAD_ZONE) return { dir: { x: 0, y: 0 }, knob };
  const sector = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)); // -4..4, 0 = direita, 2 = baixo
  const DIRS: Record<number, InputDir> = {
    0: { x: 1, y: 0 },
    1: { x: 1, y: 1 },
    2: { x: 0, y: 1 },
    3: { x: -1, y: 1 },
    4: { x: -1, y: 0 },
    [-4]: { x: -1, y: 0 },
    [-3]: { x: -1, y: -1 },
    [-2]: { x: 0, y: -1 },
    [-1]: { x: 1, y: -1 },
  };
  return { dir: DIRS[sector] ?? { x: 0, y: 0 }, knob };
}

export const sameDir = (a: InputDir, b: InputDir) => a.x === b.x && a.y === b.y;
