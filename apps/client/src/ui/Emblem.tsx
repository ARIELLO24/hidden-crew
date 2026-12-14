import { PLAYER_COLORS, type EmblemId, type PlayerColorId } from '@hidden-crew/shared';

/** Formas dos emblemas em SVG (mesmas do peito do tripulante, em tamanho legível). */
const SHAPES: Record<EmblemId, string> = {
  circle: 'M12 5a7 7 0 1 0 0.01 0Z',
  triangle: 'M12 4 20 19H4Z',
  square: 'M5 5h14v14H5Z',
  diamond: 'M12 3 21 12 12 21 3 12Z',
  cross: 'M9 3h6v6h6v6h-6v6H9v-6H3V9h6Z',
  star: 'M12 3l2.6 5.9 6.4.6-4.8 4.3 1.4 6.3L12 16.8 6.4 20.1l1.4-6.3L3 9.5l6.4-.6Z',
  ring: 'M12 4a8 8 0 1 0 0.01 0Zm0 4a4 4 0 1 1-0.01 0Z',
  bar: 'M3 9h18v6H3Z',
  chevron: 'M3 6h5l4 6 4-6h5l-9 13Z',
  'dot-pair': 'M3 7h7v10H3Zm11 0h7v10h-7Z',
};

export function colorInfo(id: PlayerColorId) {
  return PLAYER_COLORS.find((c) => c.id === id) ?? PLAYER_COLORS[0];
}

/** Amostra de cor com emblema: identidade do jogador por cor e por forma. */
export function Emblem({ color, size = 22 }: { color: PlayerColorId; size?: number }) {
  const info = colorInfo(color);
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" className="emblem">
      <rect x="0.5" y="0.5" width="23" height="23" fill={info.hex} stroke="#0b0c0f" />
      <path d={SHAPES[info.emblem]} fill="#0b0c0f" fillRule="evenodd" transform="translate(4.8 4.8) scale(0.6)" />
    </svg>
  );
}
