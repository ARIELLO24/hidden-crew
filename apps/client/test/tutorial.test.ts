import { describe, expect, it } from 'vitest';
import { TUTORIAL_STEPS, advanceTutorial, type TutorialSignals } from '../src/ui/tutorial';

const none: TutorialSignals = { moved: false, nearTerminal: false, taskOpen: false, tasksDone: 0 };

describe('tutorial do treinamento', () => {
  it('avança passo a passo conforme os sinais', () => {
    expect(advanceTutorial(0, none)).toBe(0);
    expect(advanceTutorial(0, { ...none, moved: true })).toBe(1);
    expect(advanceTutorial(1, { ...none, moved: true, nearTerminal: true })).toBe(2);
    expect(advanceTutorial(2, { ...none, moved: true, taskOpen: true })).toBe(3);
    expect(advanceTutorial(3, { ...none, moved: true, tasksDone: 1 })).toBe(4);
  });

  it('pula passos já cumpridos e para no último, que só fecha pelo botão', () => {
    const all = { moved: true, nearTerminal: true, taskOpen: false, tasksDone: 2 };
    expect(advanceTutorial(0, all)).toBe(TUTORIAL_STEPS.length - 1);
    expect(advanceTutorial(TUTORIAL_STEPS.length - 1, all)).toBe(TUTORIAL_STEPS.length - 1);
    expect(TUTORIAL_STEPS.at(-1)!.done).toBeNull();
  });

  it('não volta atrás quando o sinal some', () => {
    expect(advanceTutorial(2, none)).toBe(2);
  });
});
