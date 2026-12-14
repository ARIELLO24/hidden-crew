import { describe, expect, it } from 'vitest';
import {
  CALIBRATION_CARDS,
  FREQ_MAX,
  FREQ_MIN,
  TaskViewSchema,
  applyTaskAction,
  generateCalibration,
  generateFrequency,
  pickCard,
  startCalibration,
  startFrequency,
  startTask,
  taskView,
  TASK_KINDS,
  type CalibrationSession,
} from '../src/index.js';

const sortedOrder = (s: CalibrationSession) =>
  s.puzzle.cards.map((v, i) => [v, i] as const).sort((a, b) => a[0] - b[0]).map(([, i]) => i);

describe('ordenar cartões de calibração', () => {
  it('gera cartões distintos e determinísticos por semente', () => {
    for (let seed = 0; seed < 200; seed++) {
      const p = generateCalibration(seed);
      expect(p.cards).toHaveLength(CALIBRATION_CARDS);
      expect(new Set(p.cards).size).toBe(CALIBRATION_CARDS);
      expect(generateCalibration(seed)).toEqual(p);
    }
  });

  it('conclui escolhendo em ordem crescente', () => {
    let s = startCalibration('t', 7, 0);
    for (const i of sortedOrder(s)) s = pickCard(s, i, 3000);
    expect(s.status).toBe('completed');
    expect(s.completedAt).toBe(3000);
    expect(s.mistakes).toBe(0);
  });

  it('fora de ordem zera e conta erro; índices inválidos ou repetidos são ignorados', () => {
    let s = startCalibration('t', 7, 0);
    const order = sortedOrder(s);
    s = pickCard(s, order[0]!, 1);
    expect(pickCard(s, order[0]!, 1)).toBe(s);
    expect(pickCard(s, 99, 1)).toBe(s);
    expect(pickCard(s, -1, 1)).toBe(s);
    s = pickCard(s, order[2]!, 1);
    expect(s.progress.picked).toEqual([]);
    expect(s.progress.feedback).toBe('wrong');
    expect(s.mistakes).toBe(1);
  });
});

describe('alinhar frequências', () => {
  it('ponto de partida nunca coincide com o alvo em nenhum eixo', () => {
    for (let seed = 0; seed < 500; seed++) {
      const { target, start } = generateFrequency(seed);
      for (const v of [target.amp, target.freq, start.amp, start.freq]) {
        expect(v).toBeGreaterThanOrEqual(FREQ_MIN);
        expect(v).toBeLessThanOrEqual(FREQ_MAX);
      }
      expect(start.amp).not.toBe(target.amp);
      expect(start.freq).not.toBe(target.freq);
    }
  });

  it('ajusta, limita a 1..5, trava errado conta erro e certo conclui', () => {
    let s = startFrequency('t', 3, 0);
    s = applyTaskAction(s, { type: 'lock' }, 10) as typeof s;
    expect(s.status).toBe('active');
    expect(s.mistakes).toBe(1);
    for (let i = 0; i < 10; i++) s = applyTaskAction(s, { type: 'tune', param: 'amp', delta: 1 }, 10) as typeof s;
    expect(s.progress.current.amp).toBe(FREQ_MAX);
    const { target } = s.puzzle;
    for (const param of ['amp', 'freq'] as const) {
      while (s.progress.current[param] !== target[param]) {
        const delta = s.progress.current[param] < target[param] ? 1 : -1;
        s = applyTaskAction(s, { type: 'tune', param, delta }, 10) as typeof s;
      }
    }
    s = applyTaskAction(s, { type: 'lock' }, 4000) as typeof s;
    expect(s.status).toBe('completed');
  });
});

describe('motor de tarefas', () => {
  it('ignora ações de outro tipo de tarefa e cancela qualquer uma', () => {
    for (const kind of TASK_KINDS) {
      const s = startTask(kind, 'x', 1, 0);
      const other = kind === 'symbol-match' ? ({ type: 'lock' } as const) : ({ type: 'press-glyph', glyph: 'ring' } as const);
      expect(applyTaskAction(s, other, 1)).toBe(s);
      expect(applyTaskAction(s, { type: 'cancel' }, 1).status).toBe('cancelled');
    }
  });

  it('a visão de cada tarefa segue o schema do protocolo', () => {
    for (const kind of TASK_KINDS) {
      const v = taskView(startTask(kind, 'x', 42, 0));
      expect(TaskViewSchema.safeParse(v).success).toBe(true);
      expect(v.kind).toBe(kind);
    }
  });
});
