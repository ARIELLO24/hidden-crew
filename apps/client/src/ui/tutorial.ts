/** Sinais do treinamento usados para avançar o tutorial. */
export interface TutorialSignals {
  moved: boolean;
  nearTerminal: boolean;
  taskOpen: boolean;
  tasksDone: number;
}

export interface TutorialStep {
  id: string;
  title: string;
  /** Texto com {key} no lugar da tecla de interação. */
  body: string;
  /** Versão para controles de toque, quando o texto fala de teclas. */
  touchBody?: string;
  /** Concluído quando… (o último passo só fecha pelo botão). */
  done: ((s: TutorialSignals) => boolean) | null;
}

export const TUTORIAL_STEPS: readonly TutorialStep[] = [
  {
    id: 'move',
    title: 'Ande pela estação',
    body: 'Use WASD ou as setas. A câmera acompanha você pelas salas.',
    touchBody: 'Arraste o controle no canto esquerdo da tela. A câmera acompanha você pelas salas.',
    done: (s) => s.moved,
  },
  {
    id: 'reach',
    title: 'Encontre um terminal',
    body: 'Os marcadores âmbar piscando são terminais de tarefa. Chegue perto de um até aparecer o aviso embaixo.',
    done: (s) => s.nearTerminal || s.taskOpen,
  },
  {
    id: 'open',
    title: 'Abra a tarefa',
    body: 'Pressione {key} perto do terminal. Enquanto o painel está aberto, você não anda.',
    touchBody: 'Toque em Usar perto do terminal. Enquanto o painel está aberto, você não anda.',
    done: (s) => s.taskOpen || s.tasksDone > 0,
  },
  {
    id: 'solve',
    title: 'Conclua a tarefa',
    body: 'Siga as instruções do painel. Errar zera a tarefa; Esc fecha sem concluir.',
    touchBody: 'Siga as instruções do painel. Errar zera a tarefa; Fechar sai sem concluir.',
    done: (s) => s.tasksDone > 0,
  },
  {
    id: 'online',
    title: 'Pronto para jogar online',
    body:
      'Online, um ou dois jogadores são infiltrados: desativam tripulantes (tecla Q ou botão Desativar) e provocam falhas fictícias. Os consoles de alerta e a reunião do Átrio só funcionam lá. Faça as outras tarefas ou volte ao menu.',
    done: null,
  },
];

/** Avança enquanto o passo atual já estiver cumprido (vários sinais podem chegar juntos). */
export function advanceTutorial(step: number, s: TutorialSignals): number {
  let i = step;
  while (i < TUTORIAL_STEPS.length) {
    const check = TUTORIAL_STEPS[i]?.done;
    if (!check || !check(s)) break;
    i++;
  }
  return Math.min(i, TUTORIAL_STEPS.length - 1);
}
