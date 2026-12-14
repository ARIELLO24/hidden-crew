import { describe, expect, it } from 'vitest';
import { startTask, applyTaskAction, taskView, type TaskView } from '@hidden-crew/shared';
import { matchCue, taskCue } from '../src/audio/cues';
import { SOUNDS, effectiveVolume } from '../src/audio/sfx';
import type { GameHud, OnlineState } from '../src/network/OnlineSession';

describe('efeitos sintetizados', () => {
  it('todas as notas têm parâmetros audíveis e curtos', () => {
    for (const [id, notes] of Object.entries(SOUNDS)) {
      expect(notes.length, id).toBeGreaterThan(0);
      for (const n of notes) {
        expect(n.dur, id).toBeGreaterThan(0);
        expect(n.at + n.dur, id).toBeLessThanOrEqual(1.5);
        expect(n.freq, id).toBeGreaterThanOrEqual(20);
        expect(n.freq, id).toBeLessThanOrEqual(20_000);
        expect(n.gain, id).toBeGreaterThan(0);
        expect(n.gain, id).toBeLessThanOrEqual(0.3);
      }
    }
  });

  it('volume efetivo: silenciar zera, fora da faixa é limitado', () => {
    expect(effectiveVolume(0.6, true)).toBe(0);
    expect(effectiveVolume(2, false)).toBe(1);
    expect(effectiveVolume(-1, false)).toBe(0);
    expect(effectiveVolume(Number.NaN, false)).toBe(0);
  });
});

describe('sons das tarefas', () => {
  it('progresso, erro e conclusão; troca de tarefa não toca nada', () => {
    let s = startTask('symbol-match', 't1', 42, 0);
    const v0 = taskView(s);
    if (v0.kind !== 'symbol-match') throw new Error('tipo');
    const [first, second] = v0.target;
    s = applyTaskAction(s, { type: 'press-glyph', glyph: first! }, 10);
    const v1 = taskView(s);
    expect(taskCue(v0, v1)).toBe('task-progress');
    const wrong = v0.keypad.find((g) => g !== second)!;
    s = applyTaskAction(s, { type: 'press-glyph', glyph: wrong }, 20);
    expect(taskCue(v1, taskView(s))).toBe('task-error');
    let v: TaskView = taskView(s);
    let prev = v;
    for (const g of v0.target) {
      prev = v;
      s = applyTaskAction(s, { type: 'press-glyph', glyph: g }, 30);
      v = taskView(s);
    }
    expect(taskCue(prev, v)).toBe('task-complete');
    expect(taskCue(null, v)).toBeNull();
    expect(taskCue(v, { ...v, taskId: 'outra' })).toBeNull();
  });
});

describe('sons da partida', () => {
  const game: GameHud = { phase: 'PLAYING', phaseEndsAt: null, team: 'crew', allies: [], active: true, tasks: [], progress: 0, sabotage: null, deactivateReadyAt: null, sabotageReadyAt: null, emergencyLeft: 1 };
  type S = Pick<OnlineState, 'game' | 'meeting' | 'result' | 'playerId'>;
  const base: S = { playerId: 'me', game, meeting: null, result: null };
  const meeting: NonNullable<OnlineState['meeting']> = { callerId: 'x', reason: 'emergency', reportedColor: null, endsAt: 0, speakers: [], lines: [], stage: 'discussion', voted: [], myVote: null, outcome: null };

  it('papel, reunião, voto, resolução e resultado', () => {
    expect(matchCue({ ...base, game: null }, base)).toBe('reveal');
    expect(matchCue(base, { ...base, meeting })).toBe('meeting');
    expect(matchCue({ ...base, meeting }, { ...base, meeting: { ...meeting, stage: 'voting', myVote: 'skip' } })).toBe('vote');
    expect(matchCue({ ...base, meeting: { ...meeting, stage: 'voting' } }, { ...base, meeting: { ...meeting, stage: 'resolution' } })).toBe('resolve');
    const result: NonNullable<OnlineState['result']> = { winner: 'crew', reason: 'tasks', roles: [{ id: 'me', name: 'Ana', color: 'rust', team: 'crew', active: true, left: false, ejected: false }] };
    expect(matchCue(base, { ...base, result })).toBe('win');
    expect(matchCue(base, { ...base, result: { ...result, winner: 'infiltrator' } })).toBe('lose');
  });

  it('sabotagem, restauração e desativação', () => {
    const sab: GameHud['sabotage'] = { kind: 'lights', endsAt: null, held: [] };
    expect(matchCue(base, { ...base, game: { ...game, sabotage: sab } })).toBe('sabotage');
    expect(matchCue({ ...base, game: { ...game, sabotage: sab } }, base)).toBe('restored');
    expect(matchCue(base, { ...base, game: { ...game, active: false } })).toBe('deactivated');
    expect(matchCue(base, base)).toBeNull();
  });
});
