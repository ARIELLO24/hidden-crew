import type { TaskView } from '@hidden-crew/shared';
import type { OnlineState } from '../network/OnlineSession';
import type { SoundId } from './sfx';

/**
 * Regras puras de "qual som tocar" a partir da mudança de estado. Sem Web Audio, para testar.
 */
export function taskCue(prev: TaskView | null, next: TaskView | null): SoundId | null {
  if (!prev || !next || prev.taskId !== next.taskId) return null;
  if (next.mistakes > prev.mistakes) return 'task-error';
  if (next.status === 'completed' && prev.status !== 'completed') return 'task-complete';
  if (progressKey(next) !== progressKey(prev)) return 'task-progress';
  return null;
}

function progressKey(v: TaskView): string {
  switch (v.kind) {
    case 'symbol-match':
      return String(v.entered);
    case 'calibration-order':
      return JSON.stringify(v.picked);
    case 'frequency-align':
      return `${v.current.amp},${v.current.freq}`;
  }
}

type CueState = Pick<OnlineState, 'game' | 'meeting' | 'result' | 'playerId'>;

/** Sons da partida online, em ordem de importância (no máximo um por mudança). */
export function matchCue(prev: CueState, next: CueState): SoundId | null {
  if (next.result && !prev.result) {
    const mine = next.result.roles.find((r) => r.id === next.playerId)?.team;
    return mine === next.result.winner ? 'win' : 'lose';
  }
  if (next.meeting && !prev.meeting) return 'meeting';
  if (next.meeting && prev.meeting) {
    if (next.meeting.stage === 'resolution' && prev.meeting.stage !== 'resolution') return 'resolve';
    if (next.meeting.myVote !== null && prev.meeting.myVote === null) return 'vote';
  }
  const g = next.game;
  const pg = prev.game;
  if (g && pg) {
    if (pg.active && !g.active) return 'deactivated';
    if (g.sabotage && !pg.sabotage) return 'sabotage';
    if (!g.sabotage && pg.sabotage && g.phase === 'PLAYING') return 'restored';
  }
  if (g?.team && !pg?.team) return 'reveal';
  return null;
}
