import { useEffect, useRef } from 'react';
import type { TaskAction, TaskView } from '@hidden-crew/shared';
import { useShortcut } from './useShortcut';

type View = Extract<TaskView, { kind: 'calibration-order' }>;

interface Props {
  view: View;
  reducedMotion: boolean;
  onAction: (a: TaskAction) => void;
}

/** Minigame "Ordenar cartões de calibração": escolher os cartões do menor para o maior valor. */
export function CalibrationTask({ view, reducedMotion, onAction }: Props) {
  const first = useRef<HTMLButtonElement>(null);
  const { cards, picked, feedback } = view;
  const done = view.status === 'completed';

  useEffect(() => first.current?.focus(), []);

  // Atalhos 1–5 escolhem o cartão naquela posição.
  useShortcut((e) => {
    const n = Number(e.key);
    if (done || !Number.isInteger(n) || n < 1 || n > cards.length || picked.includes(n - 1)) return false;
    onAction({ type: 'pick-card', index: n - 1 });
    return true;
  });

  const status = done
    ? 'Calibração confirmada. Tarefa concluída.'
    : feedback === 'wrong'
      ? 'Fora de ordem. A calibração recomeçou.'
      : `Escolha o ${picked.length + 1}º menor valor.`;

  return (
    <div className="calib-task" data-testid="calibration-task" data-cards={cards.join(',')}>
      <p className="task-help">Toque nos cartões do menor para o maior valor.</p>
      <div key={view.mistakes} className={`calib-cards${feedback === 'wrong' && !reducedMotion ? ' is-shaking' : ''}`} role="group" aria-label="Cartões de calibração">
        {cards.map((value, i) => {
          const order = picked.indexOf(i);
          return (
            <button
              key={i}
              ref={i === 0 ? first : undefined}
              type="button"
              className={`calib-card${order >= 0 ? ' is-picked' : ''}`}
              disabled={done || order >= 0}
              onClick={() => onAction({ type: 'pick-card', index: i })}
              data-index={i}
              // O nome começa pelo texto visível (valor e marca do canto), como pede a WCAG 2.5.3.
              aria-label={`${value} ${order >= 0 ? `${order + 1}º: escolhido em ${order + 1}º lugar` : `${i + 1}: tecla ${i + 1}`}`}
            >
              <span className="calib-card__value">{value}</span>{' '}
              <span className="calib-card__slot" aria-hidden="true">
                {order >= 0 ? `${order + 1}º` : i + 1}
              </span>
            </button>
          );
        })}
      </div>
      <p className={`task-status${feedback === 'wrong' ? ' is-error' : ''}${done ? ' is-done' : ''}`} role="status" aria-live="polite">
        {status}
      </p>
    </div>
  );
}
