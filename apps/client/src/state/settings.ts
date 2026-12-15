import { useSyncExternalStore } from 'react';

export interface Settings {
  /** Código de tecla (KeyboardEvent.code) usado para interagir. */
  interactKey: string;
  /** Reduz animações decorativas e suaviza menos a câmera. */
  reducedMotion: boolean;
  /** Volume dos efeitos, 0..1. */
  volume: number;
  /** Silencia todos os efeitos. */
  muted: boolean;
  /** Tutorial do treinamento já concluído ou pulado. */
  tutorialDone: boolean;
  /** Joystick e botões na tela: automático (telas de toque), sempre ou nunca. */
  touchControls: TouchMode;
}

export type TouchMode = 'auto' | 'on' | 'off';
const TOUCH_MODES: readonly TouchMode[] = ['auto', 'on', 'off'];

const STORAGE_KEY = 'hidden-crew:settings:v1';

/** Teclas reservadas ao movimento ou ao sistema, que não podem virar tecla de interação. */
export const RESERVED_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  // Q: desativar (infiltrados, modo online).
  'KeyQ',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
  'Escape',
  'Tab',
]);

export function isAllowedInteractKey(code: string): boolean {
  return !RESERVED_KEYS.has(code) && /^(Key[A-Z]|Digit[0-9]|Space|Enter|ShiftLeft|ShiftRight)$/.test(code);
}

export function keyLabel(code: string): string {
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code === 'Space') return 'Espaço';
  if (code.startsWith('Shift')) return 'Shift';
  return code;
}

function systemReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;
}

function load(): Settings {
  const defaults: Settings = { interactKey: 'KeyE', reducedMotion: systemReducedMotion(), volume: 0.6, muted: false, tutorialDone: false, touchControls: 'auto' };
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return {
      interactKey:
        typeof parsed.interactKey === 'string' && isAllowedInteractKey(parsed.interactKey)
          ? parsed.interactKey
          : defaults.interactKey,
      reducedMotion: typeof parsed.reducedMotion === 'boolean' ? parsed.reducedMotion : defaults.reducedMotion,
      volume:
        typeof parsed.volume === 'number' && parsed.volume >= 0 && parsed.volume <= 1 ? parsed.volume : defaults.volume,
      muted: typeof parsed.muted === 'boolean' ? parsed.muted : defaults.muted,
      tutorialDone: typeof parsed.tutorialDone === 'boolean' ? parsed.tutorialDone : defaults.tutorialDone,
      touchControls: TOUCH_MODES.includes(parsed.touchControls as TouchMode) ? (parsed.touchControls as TouchMode) : defaults.touchControls,
    };
  } catch {
    return defaults;
  }
}

let current: Settings = load();
const listeners = new Set<() => void>();

export function getSettings(): Settings {
  return current;
}

export function updateSettings(patch: Partial<Settings>): void {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Armazenamento indisponível (modo privado): mantém só em memória.
  }
  listeners.forEach((l) => l());
}

export function subscribeSettings(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useSettings(): Settings {
  return useSyncExternalStore(subscribeSettings, getSettings, getSettings);
}
