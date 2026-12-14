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
