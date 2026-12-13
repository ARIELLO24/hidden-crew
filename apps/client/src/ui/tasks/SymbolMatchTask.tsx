import { useCallback, useEffect, useRef, useState } from 'react';
import { pressGlyph, startSymbolMatch, type GlyphId, type SymbolMatchSession } from '@hidden-crew/shared';
import { Glyph, GLYPH_LABELS } from './glyphs';

interface Props {
  taskId: string;
  seed: number;
  reducedMotion: boolean;
  onComplete: () => void;
}

/** Minigame "Combinar símbolos": reproduzir a sequência do painel no teclado de glifos. */
export function SymbolMatchTask({ taskId, seed, reducedMotion, onComplete }: Props) {
  const [session, setSession] = useState<SymbolMatchSession>(() => startSymbolMatch(taskId, seed, performance.now()));
  const firstKey = useRef<HTMLButtonElement>(null);
  const { target, keypad } = session.puzzle;
  const entered = session.progress.entered.length;
  const done = session.status === 'completed';

  useEffect(() => firstKey.current?.focus(), []);

  useEffect(() => {
    if (!done) return;
    const t = window.setTimeout(onComplete, reducedMotion ? 400 : 900);
    return () => window.clearTimeout(t);
  }, [done, onComplete, reducedMotion]);

  const press = useCallback((g: GlyphId) => setSession((s) => pressGlyph(s, g, performance.now())), []);

  // Atalhos numéricos 1–8 para o teclado de glifos.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const n = Number(e.key);
      if (Number.isInteger(n) && n >= 1 && n <= keypad.length) {
        e.preventDefault();
        press(keypad[n - 1] as GlyphId);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [keypad, press]);

  const status = done
    ? 'Sequência confirmada. Tarefa concluída.'
    : session.progress.feedback === 'wrong'
      ? 'Sequência incorreta. Recomece do primeiro símbolo.'
      : `Símbolo ${entered + 1} de ${target.length}.`;

  return (
    <div className="symbol-task" data-testid="symbol-task" data-target={target.join(',')}>
      <ol
        key={session.mistakes}
        className={`symbol-target${session.progress.feedback === 'wrong' && !reducedMotion ? ' is-shaking' : ''}`}
        aria-label="Sequência alvo"
      >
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

      <p className={`task-status${session.progress.feedback === 'wrong' ? ' is-error' : ''}${done ? ' is-done' : ''}`} role="status" aria-live="polite">
        {status}
      </p>

      <div className="symbol-keypad" role="group" aria-label="Teclado de glifos">
        {keypad.map((g, i) => (
          <button
            key={g}
            ref={i === 0 ? firstKey : undefined}
            type="button"
            className="glyph-key"
            onClick={() => press(g)}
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
