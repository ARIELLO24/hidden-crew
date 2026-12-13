import { useEffect, useRef } from 'react';
import { PLAYER_COLORS } from '@hidden-crew/shared';
import { CHAR_H, CHAR_W, renderCharacterSheet } from '../game/art/characterArt';

/** Fileira de tripulantes desenhada com a mesma arte do jogo, ampliada sem suavização. */
export function CrewLineup({ count = 5, scale = 6 }: { count?: number; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const colors = PLAYER_COLORS.slice(0, count);
  const gap = 4;

  useEffect(() => {
    const c = ref.current;
    const ctx = c?.getContext('2d');
    if (!c || !ctx) return;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, c.width, c.height);
    PLAYER_COLORS.slice(0, count).forEach((color, i) => {
      const sheet = renderCharacterSheet(color.hex, color.emblem);
      // Alterna frente e perfil para mostrar as duas silhuetas.
      const row = i % 2 === 1 ? 2 : 0;
      const frame = 0;
      ctx.drawImage(sheet, frame * CHAR_W, row * CHAR_H, CHAR_W, CHAR_H, i * (CHAR_W + gap) * scale, (i % 2) * 2 * scale, CHAR_W * scale, CHAR_H * scale);
    });
  }, [count, scale]);

  return (
    <canvas
      ref={ref}
      className="crew-lineup"
      width={(count * (CHAR_W + gap) - gap) * scale}
      height={(CHAR_H + 2) * scale}
      role="img"
      aria-label={`Tripulantes nas cores ${colors.map((c) => c.label).join(', ')}`}
    />
  );
}
