import { useEffect, useRef } from 'react';
import { FREQ_MAX, FREQ_MIN, type TaskAction, type TaskView, type WaveSetting } from '@hidden-crew/shared';
import { useShortcut } from './useShortcut';

type View = Extract<TaskView, { kind: 'frequency-align' }>;

interface Props {
  view: View;
  reducedMotion: boolean;
  onAction: (a: TaskAction) => void;
}

const W = 280;
const H = 96;

/** Caminho SVG de uma onda senoidal (amplitude e frequência em 1..5). */
function wavePath({ amp, freq }: WaveSetting): string {
  const pts: string[] = [];
  for (let x = 0; x <= W; x += 4) {
    const y = H / 2 - Math.sin((x / W) * Math.PI * 2 * freq) * amp * 8.5;
    pts.push(`${x === 0 ? 'M' : 'L'}${x} ${y.toFixed(1)}`);
  }
  return pts.join(' ');
}

/** Minigame "Alinhar frequências": ajustar amplitude e frequência até coincidir com a referência e travar. */
export function FrequencyTask({ view, reducedMotion, onAction }: Props) {
  const lockRef = useRef<HTMLButtonElement>(null);
  const { target, current, feedback } = view;
  const done = view.status === 'completed';
  const matches = target.amp === current.amp && target.freq === current.freq;

  useEffect(() => lockRef.current?.focus(), []);

  // Setas ajustam (←/→ frequência, ↓/↑ amplitude); Enter trava quando o foco não está num botão.
  useShortcut((e) => {
    if (done) return false;
    const map: Record<string, TaskAction> = {
      ArrowLeft: { type: 'tune', param: 'freq', delta: -1 },
      ArrowRight: { type: 'tune', param: 'freq', delta: 1 },
      ArrowDown: { type: 'tune', param: 'amp', delta: -1 },
      ArrowUp: { type: 'tune', param: 'amp', delta: 1 },
    };
    const a = map[e.key];
    if (a) {
      onAction(a);
      return true;
    }
    if (e.key === 'Enter' && !(e.target instanceof HTMLButtonElement)) {
      onAction({ type: 'lock' });
      return true;
    }
    return false;
  });

  const status = done
    ? 'Frequência travada. Tarefa concluída.'
    : feedback === 'wrong'
      ? 'As ondas ainda não coincidem.'
      : `Amplitude ${current.amp} (alvo ${target.amp}) · frequência ${current.freq} (alvo ${target.freq}).`;

  const control = (param: 'amp' | 'freq', label: string) => (
    <div className="freq-control" role="group" aria-label={label}>
      <span className="hud__label">{label}</span>
      <button
        type="button"
        className="btn btn--small"
        disabled={done || current[param] <= FREQ_MIN}
        onClick={() => onAction({ type: 'tune', param, delta: -1 })}
        aria-label={`Diminuir ${label.toLowerCase()}`}
      >
        −
      </button>
      <output className="freq-value" data-testid={`freq-${param}`}>
        {current[param]}
      </output>
      <button
        type="button"
        className="btn btn--small"
        disabled={done || current[param] >= FREQ_MAX}
        onClick={() => onAction({ type: 'tune', param, delta: 1 })}
        aria-label={`Aumentar ${label.toLowerCase()}`}
      >
        +
      </button>
    </div>
  );

  return (
    <div className="freq-task" data-testid="frequency-task" data-target={`${target.amp},${target.freq}`}>
      <svg
        key={view.mistakes}
        className={`freq-scope${feedback === 'wrong' && !reducedMotion ? ' is-shaking' : ''}${matches ? ' is-match' : ''}`}
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Referência: amplitude ${target.amp}, frequência ${target.freq}. Atual: amplitude ${current.amp}, frequência ${current.freq}.`}
      >
        <line x1="0" y1={H / 2} x2={W} y2={H / 2} className="freq-axis" />
        <path d={wavePath(target)} className="freq-target" />
        <path d={wavePath(current)} className="freq-current" />
      </svg>
      <p className="task-help">Linha tracejada: referência. Linha cheia: sua onda.</p>
      <div className="freq-controls">
        {control('amp', 'Amplitude')}
        {control('freq', 'Frequência')}
        <button ref={lockRef} type="button" className="btn btn--primary" disabled={done} onClick={() => onAction({ type: 'lock' })}>
          Travar onda
        </button>
      </div>
      <p className={`task-status${feedback === 'wrong' ? ' is-error' : ''}${done ? ' is-done' : ''}`} role="status" aria-live="polite">
        {status}
      </p>
    </div>
  );
}
