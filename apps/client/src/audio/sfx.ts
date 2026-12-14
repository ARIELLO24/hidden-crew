import { getSettings } from '../state/settings';

/**
 * Efeitos sonoros originais, sintetizados no navegador (Web Audio): nenhum arquivo de áudio,
 * nenhum asset de terceiros. Cada som é uma lista de notas curtas com envelope.
 */
export type SoundId =
  | 'step'
  | 'task-progress'
  | 'task-error'
  | 'task-complete'
  | 'reveal'
  | 'meeting'
  | 'vote'
  | 'resolve'
  | 'sabotage'
  | 'restored'
  | 'deactivated'
  | 'win'
  | 'lose';

export interface Note {
  /** Início, em segundos a partir do disparo. */
  at: number;
  dur: number;
  /** Frequência inicial (Hz); com `to`, desliza até ela. Ruído usa `freq` como corte do filtro. */
  freq: number;
  to?: number;
  wave: OscillatorType | 'noise';
  /** Volume relativo 0..1 antes do volume geral. */
  gain: number;
}

const n = (at: number, dur: number, freq: number, wave: Note['wave'], gain: number, to?: number): Note => ({
  at,
  dur,
  freq,
  wave,
  gain,
  ...(to !== undefined ? { to } : {}),
});

export const SOUNDS: Readonly<Record<SoundId, readonly Note[]>> = {
  // Passo metálico abafado.
  step: [n(0, 0.05, 900, 'noise', 0.12)],
  'task-progress': [n(0, 0.06, 880, 'square', 0.12)],
  'task-error': [n(0, 0.18, 220, 'sawtooth', 0.18, 140), n(0.08, 0.16, 180, 'sawtooth', 0.14, 110)],
  'task-complete': [n(0, 0.1, 523, 'triangle', 0.25), n(0.09, 0.1, 659, 'triangle', 0.25), n(0.18, 0.22, 784, 'triangle', 0.28)],
  reveal: [n(0, 0.6, 196, 'triangle', 0.22, 294), n(0.1, 0.6, 392, 'sine', 0.12, 587)],
  // Sirene de duas notas, repetida.
  meeting: [0, 0.3, 0.6].flatMap((t) => [n(t, 0.14, 740, 'square', 0.16), n(t + 0.15, 0.14, 554, 'square', 0.16)]),
  vote: [n(0, 0.05, 1200, 'square', 0.1), n(0.05, 0.05, 1600, 'square', 0.08)],
  resolve: [n(0, 0.4, 330, 'triangle', 0.2), n(0.12, 0.5, 247, 'triangle', 0.2)],
  // Pulso grave de alerta.
  sabotage: [0, 0.35, 0.7].map((t) => n(t, 0.25, 120, 'sawtooth', 0.2, 90)),
  restored: [n(0, 0.12, 392, 'triangle', 0.2), n(0.1, 0.25, 587, 'triangle', 0.22)],
  // Desligamento: tom que desce e some (sem nada gráfico ou violento).
  deactivated: [n(0, 0.7, 440, 'sine', 0.25, 70), n(0, 0.2, 300, 'noise', 0.08)],
  win: [n(0, 0.15, 523, 'triangle', 0.25), n(0.14, 0.15, 659, 'triangle', 0.25), n(0.28, 0.15, 784, 'triangle', 0.25), n(0.42, 0.45, 1047, 'triangle', 0.28)],
  lose: [n(0, 0.25, 392, 'triangle', 0.22), n(0.22, 0.25, 330, 'triangle', 0.22), n(0.44, 0.6, 262, 'triangle', 0.24)],
};

let ctx: AudioContext | null = null;
let noise: AudioBuffer | null = null;
/** Registro dos sons disparados (só em desenvolvimento, para testes E2E). */
export const playedLog: SoundId[] = [];

function context(): AudioContext | null {
  if (ctx) return ctx;
  const Ctor = typeof window !== 'undefined' ? window.AudioContext : undefined;
  if (!Ctor) return null;
  try {
    ctx = new Ctor();
  } catch {
    return null;
  }
  return ctx;
}

/** Navegadores só liberam áudio depois de um gesto: chamado no primeiro clique/tecla. */
export function unlockAudio(): void {
  const c = context();
  if (c && c.state === 'suspended') void c.resume().catch(() => undefined);
}

function noiseBuffer(c: AudioContext): AudioBuffer {
  if (noise) return noise;
  noise = c.createBuffer(1, Math.floor(c.sampleRate * 0.5), c.sampleRate);
  const data = noise.getChannelData(0);
  // Ruído determinístico (LCG): o som não muda entre execuções.
  let seed = 7;
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 1103515245 + 12345) & 0x7fffffff;
    data[i] = (seed / 0x7fffffff) * 2 - 1;
  }
  return noise;
}

/** Volume efetivo 0..1 a partir das configurações. */
export function effectiveVolume(volume: number, muted: boolean): number {
  if (muted || !Number.isFinite(volume)) return 0;
  return Math.min(1, Math.max(0, volume));
}

export function play(id: SoundId): void {
  if (import.meta.env.DEV) {
    playedLog.push(id);
    if (playedLog.length > 200) playedLog.splice(0, playedLog.length - 200);
  }
  const { volume, muted } = getSettings();
  const vol = effectiveVolume(volume, muted);
  if (vol === 0) return;
  const c = context();
  if (!c || c.state !== 'running') return;
  const t0 = c.currentTime + 0.01;
  for (const note of SOUNDS[id]) {
    const start = t0 + note.at;
    const end = start + note.dur;
    const env = c.createGain();
    const peak = note.gain * vol;
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(peak, start + Math.min(0.01, note.dur / 4));
    env.gain.exponentialRampToValueAtTime(0.0001, end);
    env.connect(c.destination);
    let src: AudioScheduledSourceNode;
    if (note.wave === 'noise') {
      const b = c.createBufferSource();
      b.buffer = noiseBuffer(c);
      const filter = c.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = note.freq;
      b.connect(filter).connect(env);
      src = b;
    } else {
      const o = c.createOscillator();
      o.type = note.wave;
      o.frequency.setValueAtTime(note.freq, start);
      if (note.to !== undefined) o.frequency.exponentialRampToValueAtTime(note.to, end);
      o.connect(env);
      src = o;
    }
    src.start(start);
    src.stop(end + 0.02);
    src.onended = () => env.disconnect();
  }
}
