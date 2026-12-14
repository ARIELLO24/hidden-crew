import { useEffect, useRef } from 'react';
import type { TaskAction, TaskView } from '@hidden-crew/shared';
import { taskCue } from '../../audio/cues';
import { play } from '../../audio/sfx';
import { CalibrationTask } from './CalibrationTask';
import { FrequencyTask } from './FrequencyTask';
import { SymbolMatchTask } from './SymbolMatchTask';

interface Props {
  view: TaskView;
  reducedMotion: boolean;
  onAction: (a: TaskAction) => void;
}

/** Desenha o minigame certo a partir da visão da tarefa (local no treinamento, do servidor online). */
export function TaskPanel({ view, reducedMotion, onAction }: Props) {
  const prev = useRef<TaskView | null>(null);
  useEffect(() => {
    const cue = taskCue(prev.current, view);
    if (cue) play(cue);
    prev.current = view;
  }, [view]);

  switch (view.kind) {
    case 'symbol-match':
      return <SymbolMatchTask view={view} reducedMotion={reducedMotion} onAction={onAction} />;
    case 'calibration-order':
      return <CalibrationTask view={view} reducedMotion={reducedMotion} onAction={onAction} />;
    case 'frequency-align':
      return <FrequencyTask view={view} reducedMotion={reducedMotion} onAction={onAction} />;
  }
}
