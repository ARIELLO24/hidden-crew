export interface Vec2 {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Direção de entrada discreta: cada eixo em -1, 0 ou 1. */
export interface InputDir {
  x: -1 | 0 | 1;
  y: -1 | 0 | 1;
}

export type Team = 'crew' | 'infiltrator';

/**
 * Cores de jogador. Cada cor tem um emblema de forma própria, para que
 * jogadores não dependam só da cor para se distinguir.
 */
export const PLAYER_COLORS = [
  { id: 'rust', label: 'Ferrugem', hex: '#c2562f', emblem: 'circle' },
  { id: 'ochre', label: 'Ocre', hex: '#d39b2a', emblem: 'triangle' },
  { id: 'moss', label: 'Musgo', hex: '#6f8f3a', emblem: 'square' },
  { id: 'teal', label: 'Petróleo', hex: '#2f8a82', emblem: 'diamond' },
  { id: 'cobalt', label: 'Cobalto', hex: '#3c63b5', emblem: 'cross' },
  { id: 'plum', label: 'Ameixa', hex: '#7d4a8c', emblem: 'star' },
  { id: 'coral', label: 'Coral', hex: '#e07a6a', emblem: 'ring' },
  { id: 'bone', label: 'Osso', hex: '#d8d0bc', emblem: 'bar' },
  { id: 'graphite', label: 'Grafite', hex: '#55595e', emblem: 'chevron' },
  { id: 'lime', label: 'Lima', hex: '#a8c43a', emblem: 'dot-pair' },
] as const;

export type PlayerColorId = (typeof PLAYER_COLORS)[number]['id'];
export type EmblemId = (typeof PLAYER_COLORS)[number]['emblem'];
export const PLAYER_COLOR_IDS = PLAYER_COLORS.map((c) => c.id) as [PlayerColorId, ...PlayerColorId[]];
