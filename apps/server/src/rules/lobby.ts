import { PLAYER_COLOR_IDS, type PlayerColorId } from '@hidden-crew/shared';

export interface LobbyMember {
  name: string;
  color: PlayerColorId;
  ready: boolean;
  connected: boolean;
}

/** Comparação de nomes sem diferenciar maiúsculas nem formas Unicode equivalentes. */
export const normalizeName = (name: string) => name.normalize('NFC').toLocaleLowerCase('pt-BR');

export function isNameTaken(members: Iterable<LobbyMember>, name: string): boolean {
  const n = normalizeName(name);
  for (const m of members) if (normalizeName(m.name) === n) return true;
  return false;
}

/** Cor pedida se livre; senão a primeira livre; null se todas ocupadas. */
export function pickColor(members: Iterable<LobbyMember>, wanted?: PlayerColorId): PlayerColorId | null {
  const taken = new Set([...members].map((m) => m.color));
  if (wanted && !taken.has(wanted)) return wanted;
  return PLAYER_COLOR_IDS.find((c) => !taken.has(c)) ?? null;
}

/** Pode iniciar: jogadores conectados suficientes e todos prontos. Desconectados não bloqueiam nem contam. */
export function canStart(members: Iterable<LobbyMember>, minPlayers: number): { ok: boolean; reason?: string } {
  const connected = [...members].filter((m) => m.connected);
  if (connected.length < minPlayers) return { ok: false, reason: `São necessários pelo menos ${minPlayers} jogadores.` };
  if (!connected.every((m) => m.ready)) return { ok: false, reason: 'Todos precisam estar prontos.' };
  return { ok: true };
}
