import { useEffect, useRef } from 'react';
import type { GlyphId, TaskAction, TaskView } from '@hidden-crew/shared';
import { Glyph, GLYPH_LABELS } from './glyphs';
import { useShortcut } from './useShortcut';

type View = Extract<TaskView, { kind: 'symbol-match' }>;

interface Props {
  view: View;
  reducedMotion: boolean;
  onAction: (a: TaskAction) => void;
}

/** Minigame "Combinar símbolos": reproduzir a sequência do painel no teclado de glifos. */
export function SymbolMatchTask({ view, reducedMotion, onAction }: Props) {
  const firstKey = useRef<HTMLButtonElement>(null);
  const { target, keypad, entered, feedback } = view;
  const done = view.status === 'completed';

  useEffect(() => firstKey.current?.focus(), []);

  // Atalhos numéricos 1–8 para o teclado de glifos.
  useShortcut((e) => {
    const n = Number(e.key);
    if (done || !Number.isInteger(n) || n < 1 || n > keypad.length) return false;
    onAction({ type: 'press-glyph', glyph: keypad[n - 1] as GlyphId });
    return true;
  });

  const status = done
    ? 'Sequência confirmada. Tarefa concluída.'
    : feedback === 'wrong'
      ? 'Sequência incorreta. Recomece do primeiro símbolo.'
      : `Símbolo ${entered + 1} de ${target.length}.`;

  return (
    <div className="symbol-task" data-testid="symbol-task" data-target={target.join(',')}>
      <ol key={view.mistakes} className={`symbol-target${feedback === 'wrong' && !reducedMotion ? ' is-shaking' : ''}`} aria-label="Sequência alvo">
        {target.map((g, i) => (
          <li key={g} className={i < entered ? 'is-filled' : i === entered && !done ? 'is-current' : ''}>
            <Glyph id={g} size={32} />
            <span className="sr-only">
              {i + 1}. {GLYPH_LABELS[g]}
              {i < entered ? ' (inserido)' : ''}
            </span>
          </li>
        ))}
      </ol>

      <p className={`task-status${feedback === 'wrong' ? ' is-error' : ''}${done ? ' is-done' : ''}`} role="status" aria-live="polite">
        {status}
      </p>

      <div className="symbol-keypad" role="group" aria-label="Teclado de glifos">
        {keypad.map((g, i) => (
          <button
            key={g}
            ref={i === 0 ? firstKey : undefined}
            type="button"
            className="glyph-key"
            onClick={() => onAction({ type: 'press-glyph', glyph: g })}
            disabled={done}
            data-glyph={g}
            aria-label={`${GLYPH_LABELS[g]} (tecla ${i + 1})`}
          >
            <Glyph id={g} />
            <span className="glyph-key__num" aria-hidden="true">
              {i + 1}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}
