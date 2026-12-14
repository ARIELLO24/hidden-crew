import { MEETING_PHRASES, type ConsoleAction, type SabotageKind, type VoteOutcomeKind } from '@hidden-crew/shared';

/** Textos da interface para os conceitos da partida (um só lugar para revisar o português). */

export function consoleTitle(action: ConsoleAction): string {
  switch (action) {
    case 'meeting':
      return 'Convocar reunião de emergência';
    case 'fix-lights':
      return 'Restaurar iluminação';
    case 'fix-comms':
      return 'Restaurar comunicação';
    case 'restore':
      return 'Segurar console de restauração';
  }
}

/** O console repara a sabotagem em curso? */
export function consoleFixes(action: ConsoleAction, kind: SabotageKind): boolean {
  return (action === 'fix-lights' && kind === 'lights') || (action === 'fix-comms' && kind === 'comms') || (action === 'restore' && kind === 'restore');
}

export const SABOTAGE_INFO: Record<SabotageKind, { title: string; alert: string; fix: string }> = {
  lights: {
    title: 'Reduzir iluminação',
    alert: 'Iluminação reduzida',
    fix: 'Restaure no painel da Energia.',
  },
  comms: {
    title: 'Suspender comunicação',
    alert: 'Comunicação suspensa',
    fix: 'Lista de tarefas indisponível. Restaure na Comunicação.',
  },
  restore: {
    title: 'Desafio de restauração',
    alert: 'Restauração necessária',
    fix: 'Segurem ao mesmo tempo os consoles do Laboratório e da Manutenção.',
  },
};

export const END_REASON_TEXT = {
  tasks: 'A tripulação concluiu todas as tarefas.',
  'no-infiltrators': 'Não restou nenhum infiltrado ativo.',
  parity: 'Os infiltrados igualaram a tripulação ativa.',
  sabotage: 'O prazo da restauração acabou.',
  abandoned: 'A partida foi abandonada.',
} as const;

/** Desfecho da votação. O papel de quem saiu não é revelado. */
export function outcomeText(kind: VoteOutcomeKind, ejectedName: string): string {
  switch (kind) {
    case 'ejected':
      return `A votação retirou ${ejectedName} da estação. O papel continua em segredo.`;
    case 'tie':
      return 'Empate na votação: ninguém sai da estação.';
    case 'skip':
      return 'A maioria pulou o voto: ninguém sai da estação.';
    case 'no-votes':
      return 'Ninguém votou: ninguém sai da estação.';
  }
}

export const TEAM_TEXT = { crew: 'Tripulação', infiltrator: 'Infiltrados' } as const;

export function phraseText(id: string): string {
  return MEETING_PHRASES.find((p) => p.id === id)?.text ?? id;
}
