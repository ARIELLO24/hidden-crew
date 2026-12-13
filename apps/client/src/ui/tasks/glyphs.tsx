import type { GlyphId } from '@hidden-crew/shared';

/** Glifos originais do painel de símbolos: traço reto, cantos vivos, legíveis a 24px. */
const PATHS: Record<GlyphId, string> = {
  ring: 'M12 4a8 8 0 1 0 0.01 0Z M12 9v6',
  fork: 'M12 21V11 M12 11 5 3 M12 11 19 3',
  wave: 'M2 12c3-7 6-7 10 0s7 7 10 0',
  gate: 'M4 21V5h16v16 M9 21v-9h6v9',
  spark: 'M14 2 6 13h6l-2 9 8-12h-6z',
  knot: 'M3 3h10v10H3z M11 11h10v10H11z',
  arc: 'M3 19a9 9 0 0 1 18 0 M12 19v-7',
  grid: 'M3 3h18v18H3z M3 12h18 M12 3v18',
};

export const GLYPH_LABELS: Record<GlyphId, string> = {
  ring: 'Anel',
  fork: 'Forquilha',
  wave: 'Onda',
  gate: 'Portal',
  spark: 'Faísca',
  knot: 'Elos',
  arc: 'Arco',
  grid: 'Grade',
};

export function Glyph({ id, size = 28 }: { id: GlyphId; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.25}
      strokeLinecap="square"
      strokeLinejoin="miter"
      aria-hidden="true"
      focusable="false"
    >
      <path d={PATHS[id]} />
    </svg>
  );
}
