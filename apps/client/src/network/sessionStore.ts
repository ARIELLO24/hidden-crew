/**
 * Sessão de reconexão por aba (sessionStorage): recarregar a página volta à mesma sala,
 * mas outra aba é outro jogador. O token é temporário e girado pelo servidor a cada uso.
 */
const SESSION_KEY = 'hidden-crew:session:v1';
const NAME_KEY = 'hidden-crew:name';

export interface StoredSession {
  code: string;
  token: string;
}

export function loadSession(): StoredSession | null {
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const s = JSON.parse(raw) as Partial<StoredSession>;
    return typeof s.code === 'string' && typeof s.token === 'string' ? { code: s.code, token: s.token } : null;
  } catch {
    return null;
  }
}

export function saveSession(s: StoredSession): void {
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(s));
  } catch {
    // sem armazenamento: só não haverá retomada após recarregar
  }
}

export function clearSession(): void {
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignorado
  }
}

export function loadName(): string {
  try {
    return localStorage.getItem(NAME_KEY) ?? '';
  } catch {
    return '';
  }
}

export function saveName(name: string): void {
  try {
    localStorage.setItem(NAME_KEY, name);
  } catch {
    // ignorado
  }
}
