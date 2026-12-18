/** Configuração de jogo compartilhada entre cliente e servidor. */
export const GAME_CONFIG = {
  /** Lado de um tile em pixels de mundo. */
  tileSize: 16,
  /** Frequência inicial da simulação do servidor (ajustar por medição). */
  tickRate: 20,
  /** Passo fixo da simulação de movimento (segundos). */
  fixedStep: 1 / 60,
  /** Subpassos fixos por tick de rede: 3 × 1/60 s = 1/20 s. Uma mensagem de entrada = um tick. */
  substepsPerTick: 3,
  /** Maior delta aceito num passo, para evitar atravessar paredes após travamentos. */
  maxStep: 0.1,
  /** Velocidade do personagem em pixels de mundo por segundo. */
  playerSpeed: 72,
  /** Caixa de colisão do personagem (pés), centrada na posição. */
  playerHitbox: { width: 10, height: 6 },
  /** Distância máxima (px) entre os pés do jogador e o ponto de interação. */
  interactRange: 22,
  minPlayers: 4,
  maxPlayers: 10,
} as const;

export type GameConfig = typeof GAME_CONFIG;

/**
 * Regras da partida (etapa 4). Valores iniciais de balanceamento, a ajustar com partidas reais.
 * Tempos em ms; distâncias em pixels de mundo (16 px = 1 tile).
 */
export const MATCH_CONFIG = {
  /** Tarefas sorteadas para cada tripulante. */
  tasksPerCrew: 4,
  /** A partir de quantos jogadores entra o segundo infiltrado. */
  secondInfiltratorFrom: 7,
  /** Duração da votação (depois da discussão). */
  votingDurationMs: 30_000,
  /** Alcance para desativar alguém. */
  deactivateRange: 24,
  /** Recarga após desativar, e recarga inicial no começo e após cada reunião. */
  deactivateCooldownMs: 25_000,
  initialCooldownMs: 12_000,
  /** Raio de visão: tripulação, infiltrados e tripulação com iluminação reduzida. */
  visionCrew: 104,
  visionInfiltrator: 128,
  visionDimmed: 48,
  /** Alcance para relatar um sinalizador de desativação. */
  reportRange: 32,
  /** Uma sabotagem por vez; recarga compartilhada entre infiltrados. */
  sabotageCooldownMs: 30_000,
  /** Prazo do desafio coletivo de restauração. */
  restoreDurationMs: 45_000,
  /** Reuniões de emergência por jogador. */
  emergencyCallsPerPlayer: 1,
  /** Discussão da reunião e o aviso de resultado antes de voltar ao jogo. */
  meetingDurationMs: 30_000,
  resolutionDurationMs: 4_000,
} as const;

export type MatchRules = { [K in keyof typeof MATCH_CONFIG]: number };

/** 4–6 jogadores: 1 infiltrado; 7–10: 2 (limiar em `secondInfiltratorFrom`). */
export function infiltratorCount(
  players: number,
  secondFrom: number = MATCH_CONFIG.secondInfiltratorFrom,
): number {
  return players >= secondFrom ? 2 : 1;
}
