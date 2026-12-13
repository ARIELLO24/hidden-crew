import type { EmblemId } from '@hidden-crew/shared';
import { createPixelCanvas, outlineRegion, shade, type PixelCanvas } from './canvas';
import { PAL } from './palette';

/**
 * Tripulante original de Hidden Crew: capacete quadrado com antena lateral,
 * placa facial escura com dois sensores, macacão na cor do jogador e emblema no peito.
 */
export const CHAR_W = 16;
export const CHAR_H = 24;
/** Linha (px) dos pés dentro do quadro: base da bota. */
export const CHAR_FEET_Y = 22;
export const CHAR_DIRS = ['down', 'up', 'side'] as const;
export type CharDir = (typeof CHAR_DIRS)[number];
export const WALK_FRAMES = 4;

/** Emblemas 5x3 desenhados no peito (forma além da cor). */
const EMBLEMS: Record<EmblemId, string[]> = {
  circle: ['.###.', '#####', '.###.'],
  triangle: ['..#..', '.###.', '#####'],
  square: ['#####', '#...#', '#####'],
  diamond: ['..#..', '.#.#.', '..#..'],
  cross: ['..#..', '#####', '..#..'],
  star: ['#.#.#', '.###.', '#.#.#'],
  ring: ['.###.', '#...#', '.###.'],
  bar: ['.....', '#####', '.....'],
  chevron: ['#...#', '.#.#.', '..#..'],
  'dot-pair': ['##.##', '##.##', '.....'],
};

function luminance(hex: string): number {
  const v = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(v.slice(i, i + 2), 16) / 255) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

interface Look {
  helmet: string;
  helmetHi: string;
  helmetDark: string;
  suit: string;
  suitDark: string;
  emblem: string;
}

function look(color: string): Look {
  return {
    helmet: color,
    helmetHi: shade(color, 1.25),
    helmetDark: shade(color, 0.62),
    suit: shade(color, 0.8),
    suitDark: shade(color, 0.55),
    emblem: luminance(color) > 0.55 ? '#1b1d21' : '#ece6d6',
  };
}

const LEG = '#3a3f46';
const BOOT = '#1d2024';
const COLLAR = '#7d858f';

function drawLegs(pc: PixelCanvas, ox: number, oy: number, frame: number, side: boolean) {
  // frame 1 e 3 alternam a perna levantada.
  const lift = (leg: 0 | 1) => (frame === 1 && leg === 0) || (frame === 3 && leg === 1);
  const xs = side ? [6, 8] : [5, 9];
  ([0, 1] as const).forEach((leg) => {
    const x = (xs[leg] as number) + ox;
    const up = lift(leg) ? 1 : 0;
    const fwd = side && lift(leg) ? 1 : 0;
    pc.rect(x + fwd, oy + 17, 2, 3 - up, LEG);
    pc.rect(x + fwd - (side ? 0 : leg === 0 ? 1 : 0), oy + 20 - up, side ? 3 : 3, 1, BOOT);
  });
}

function drawEmblem(pc: PixelCanvas, x: number, y: number, emblem: EmblemId, color: string) {
  const rows = EMBLEMS[emblem];
  rows.forEach((row, ry) => [...row].forEach((ch, rx) => ch === '#' && pc.px(x + rx, y + ry, color)));
}

function drawFront(pc: PixelCanvas, ox: number, oy: number, l: Look, emblem: EmblemId, frame: number) {
  const bob = frame === 1 || frame === 3 ? -1 : 0;
  drawLegs(pc, ox, oy, frame, false);
  const y = oy + bob;
  // Tronco
  pc.rect(ox + 4, y + 10, 8, 7, l.suit);
  pc.rect(ox + 4, y + 15, 8, 1, l.suitDark);
  pc.rect(ox + 5, y + 10, 6, 1, COLLAR);
  drawEmblem(pc, ox + 6 - 1, y + 12, emblem, l.emblem);
  // Braços balançando
  const swing = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  pc.rect(ox + 3, y + 11 + swing, 1, 4, l.suitDark);
  pc.rect(ox + 12, y + 11 - swing, 1, 4, l.suitDark);
  pc.px(ox + 3, y + 15 + swing, LEG);
  pc.px(ox + 12, y + 15 - swing, LEG);
  // Capacete
  pc.rect(ox + 5, y + 2, 6, 1, l.helmet);
  pc.rect(ox + 4, y + 3, 8, 6, l.helmet);
  pc.rect(ox + 5, y + 9, 6, 1, l.helmetDark);
  pc.rect(ox + 5, y + 3, 5, 1, l.helmetHi);
  // Placa facial e sensores
  pc.rect(ox + 5, y + 5, 6, 3, PAL.skinShadow);
  pc.px(ox + 6, y + 6, PAL.visorGlow);
  pc.px(ox + 9, y + 6, PAL.visorGlow);
  // Antena
  pc.rect(ox + 11, y + 0, 1, 3, '#8b949e');
  pc.px(ox + 11, y + 0, PAL.emberHi);
}

function drawBack(pc: PixelCanvas, ox: number, oy: number, l: Look, frame: number) {
  const bob = frame === 1 || frame === 3 ? -1 : 0;
  drawLegs(pc, ox, oy, frame, false);
  const y = oy + bob;
  pc.rect(ox + 4, y + 10, 8, 7, l.suit);
  pc.rect(ox + 4, y + 15, 8, 1, l.suitDark);
  // Mochila de suporte
  pc.rect(ox + 5, y + 10, 6, 5, PAL.steelDark);
  pc.rect(ox + 5, y + 10, 6, 1, PAL.steel);
  pc.px(ox + 9, y + 12, PAL.screenReady);
  const swing = frame === 1 ? -1 : frame === 3 ? 1 : 0;
  pc.rect(ox + 3, y + 11 + swing, 1, 4, l.suitDark);
  pc.rect(ox + 12, y + 11 - swing, 1, 4, l.suitDark);
  pc.rect(ox + 5, y + 2, 6, 1, l.helmet);
  pc.rect(ox + 4, y + 3, 8, 6, l.helmet);
  pc.rect(ox + 5, y + 9, 6, 1, l.helmetDark);
  pc.rect(ox + 5, y + 3, 5, 1, l.helmetHi);
  pc.rect(ox + 6, y + 5, 4, 2, l.helmetDark);
  pc.rect(ox + 4, y + 0, 1, 3, '#8b949e');
  pc.px(ox + 4, y + 0, PAL.emberHi);
}

/** Perfil voltado para a direita (esquerda = espelhado no motor). */
function drawSide(pc: PixelCanvas, ox: number, oy: number, l: Look, frame: number) {
  const bob = frame === 1 || frame === 3 ? -1 : 0;
  drawLegs(pc, ox, oy, frame, true);
  const y = oy + bob;
  pc.rect(ox + 5, y + 10, 6, 7, l.suit);
  pc.rect(ox + 5, y + 15, 6, 1, l.suitDark);
  pc.rect(ox + 7, y + 10, 4, 1, COLLAR);
  // Mochila atrás
  pc.rect(ox + 3, y + 10, 2, 5, PAL.steelDark);
  pc.px(ox + 3, y + 10, PAL.steel);
  // Braço da frente
  const swing = frame === 1 ? 1 : frame === 3 ? -1 : 0;
  pc.rect(ox + 7 + swing, y + 11, 2, 4, l.suitDark);
  pc.px(ox + 7 + swing, y + 15, LEG);
  // Capacete
  pc.rect(ox + 5, y + 2, 6, 1, l.helmet);
  pc.rect(ox + 4, y + 3, 8, 6, l.helmet);
  pc.rect(ox + 5, y + 9, 6, 1, l.helmetDark);
  pc.rect(ox + 5, y + 3, 4, 1, l.helmetHi);
  pc.rect(ox + 9, y + 5, 3, 3, PAL.skinShadow);
  pc.px(ox + 10, y + 6, PAL.visorGlow);
  pc.rect(ox + 5, y + 0, 1, 3, '#8b949e');
  pc.px(ox + 5, y + 0, PAL.emberHi);
}

/**
 * Folha de sprites: linhas = down, up, side; colunas = 4 quadros de caminhada
 * (0 parado/neutro, 1 passo esquerdo, 2 neutro, 3 passo direito).
 */
export function renderCharacterSheet(color: string, emblem: EmblemId): HTMLCanvasElement {
  const pc = createPixelCanvas(CHAR_W * WALK_FRAMES, CHAR_H * CHAR_DIRS.length);
  const l = look(color);
  CHAR_DIRS.forEach((dir, row) => {
    for (let f = 0; f < WALK_FRAMES; f++) {
      const ox = f * CHAR_W;
      const oy = row * CHAR_H + 1;
      if (dir === 'down') drawFront(pc, ox, oy, l, emblem, f);
      else if (dir === 'up') drawBack(pc, ox, oy, l, f);
      else drawSide(pc, ox, oy, l, f);
      outlineRegion(pc, ox, row * CHAR_H, CHAR_W, CHAR_H, PAL.outline);
    }
  });
  return pc.canvas;
}
