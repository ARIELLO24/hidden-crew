import { io, type Socket } from 'socket.io-client';
import {
  ServerMessages,
  type ClientEvent,
  type ClientPayload,
  type InputDir,
  type PlayerColorId,
  type ServerErrorCode,
  type ServerEvent,
  type ServerPayload,
} from '@hidden-crew/shared';
import { clearSession, saveSession } from './sessionStore';

export const SERVER_URL = import.meta.env.VITE_SERVER_URL ?? 'http://127.0.0.1:3001';

export type JoinIntent =
  | { kind: 'create'; name: string }
  | { kind: 'join'; code: string; name: string }
  | { kind: 'resume'; code: string; token: string };

export type OnlineStatus = 'connecting' | 'in-room' | 'reconnecting' | 'failed' | 'left';

export interface OnlineState {
  status: OnlineStatus;
  code: string | null;
  playerId: string | null;
  lobby: ServerPayload<'room:state'> | null;
  /** Erro que encerrou a sessão (status failed). */
  fatal: string | null;
  /** Último erro não fatal, para aviso temporário. */
  notice: { code: ServerErrorCode; message: string; at: number } | null;
  /** Latência medida por ida e volta do Socket.IO (ms). */
  rttMs: number | null;
}

type Snapshot = ServerPayload<'game:snapshot'>;

/** Erros que, antes de entrar na sala, encerram a tentativa. */
const JOIN_FATAL: ReadonlySet<ServerErrorCode> = new Set([
  'ROOM_NOT_FOUND',
  'ROOM_FULL',
  'ROOM_IN_PROGRESS',
  'NAME_TAKEN',
  'SERVER_FULL',
  'RECONNECT_FAILED',
  'INVALID_MESSAGE',
]);

/**
 * Sessão online de uma aba: conexão, entrada na sala, reconexão e estado para a UI.
 * Mensagens do servidor também são validadas pelos schemas (defesa em profundidade).
 */
export class OnlineSession {
  private socket: Socket;
  private state: OnlineState = {
    status: 'connecting',
    code: null,
    playerId: null,
    lobby: null,
    fatal: null,
    notice: null,
    rttMs: null,
  };
  private listeners = new Set<() => void>();
  private snapshotListeners = new Set<(s: Snapshot) => void>();
  private token: string | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private disposed = false;
  /** Estimativa de (relógio do servidor − relógio local), pelo snapshot de menor atraso. */
  private serverOffset: number | null = null;

  constructor(
    private intent: JoinIntent,
    url = SERVER_URL,
  ) {
    this.socket = io(url, {
      autoConnect: false,
      reconnection: true,
      reconnectionAttempts: 12,
      reconnectionDelay: 500,
      reconnectionDelayMax: 3000,
      timeout: 8000,
    });
    if (intent.kind === 'resume') this.token = intent.token;
    this.wire();
  }

  // ---------- Estado observável (useSyncExternalStore) ----------

  getState = (): OnlineState => this.state;

  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };

  onSnapshot(l: (s: Snapshot) => void): () => void {
    this.snapshotListeners.add(l);
    return () => this.snapshotListeners.delete(l);
  }

  private set(patch: Partial<OnlineState>): void {
    this.state = { ...this.state, ...patch };
    this.listeners.forEach((l) => l());
  }

  // ---------- Ciclo de vida ----------

  start(): void {
    this.socket.connect();
    this.pingTimer = setInterval(() => {
      if (this.socket.connected) this.socket.emit('net:ping', { t: performance.now() });
    }, 2000);
  }

  /** Sai da sala de propósito: avisa o servidor e descarta o token. */
  async leave(): Promise<void> {
    clearSession();
    if (this.socket.connected && this.state.status === 'in-room') {
      await new Promise<void>((resolve) => {
        const done = () => resolve();
        this.socket.once('room:left', done);
        this.socket.emit('room:leave', {});
        setTimeout(done, 800);
      });
    }
    this.set({ status: 'left' });
    this.dispose();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.pingTimer) clearInterval(this.pingTimer);
    this.socket.removeAllListeners();
    this.socket.io.removeAllListeners();
    this.socket.disconnect();
    this.snapshotListeners.clear();
  }

  // ---------- Intenções ----------

  private emit<E extends ClientEvent>(event: E, payload: ClientPayload<E>): void {
    if (this.socket.connected) this.socket.emit(event, payload);
  }

  sendInput(seq: number, dir: InputDir): void {
    this.emit('player:input', { seq, dir });
  }
  setReady(ready: boolean): void {
    this.emit('lobby:ready', { ready });
  }
  setColor(color: PlayerColorId): void {
    this.emit('lobby:color', { color });
  }
  startMatch(): void {
    this.emit('lobby:start', {});
  }
  returnToLobby(): void {
    this.emit('lobby:return', {});
  }

  /** Hora atual estimada no relógio do servidor (para contagens regressivas). */
  serverNow(): number {
    return Date.now() + (this.serverOffset ?? 0);
  }

  get connected(): boolean {
    return this.socket.connected && this.state.status === 'in-room';
  }

  // ---------- Recepção ----------

  private on<E extends ServerEvent>(event: E, handler: (p: ServerPayload<E>) => void): void {
    this.socket.on(event as string, (raw: unknown) => {
      const r = ServerMessages[event].safeParse(raw);
      if (!r.success) {
        console.warn(`[rede] mensagem inválida do servidor: ${event}`);
        return;
      }
      handler(r.data as ServerPayload<E>);
    });
  }

  private wire(): void {
    this.socket.on('connect', () => {
      if (this.token && this.state.code) {
        this.socket.emit('session:reconnect', { code: this.state.code, token: this.token });
      } else if (this.intent.kind === 'resume') {
        this.socket.emit('session:reconnect', { code: this.intent.code, token: this.intent.token });
      } else if (this.intent.kind === 'create') {
        this.socket.emit('room:create', { name: this.intent.name });
      } else {
        this.socket.emit('room:join', { code: this.intent.code, name: this.intent.name });
      }
    });

    this.socket.on('disconnect', (reason) => {
      if (this.disposed || this.state.status === 'left' || this.state.status === 'failed') return;
      // Desconexão pedida pelo servidor (ex.: sessão aberta em outra aba) não reconecta sozinha.
      if (reason === 'io server disconnect') {
        this.set({ status: 'failed', fatal: this.state.fatal ?? 'O servidor encerrou a conexão.' });
        return;
      }
      if (this.state.status === 'in-room') this.set({ status: 'reconnecting' });
    });

    this.socket.on('connect_error', () => {
      if (this.state.status === 'connecting' && !this.socket.active) {
        this.set({ status: 'failed', fatal: 'Não foi possível conectar ao servidor.' });
      }
    });

    this.socket.io.on('reconnect_failed', () => {
      this.set({ status: 'failed', fatal: 'Conexão perdida. Não foi possível reconectar.' });
    });

    this.on('room:joined', (p) => {
      this.token = p.reconnectToken;
      saveSession({ code: p.code, token: p.reconnectToken });
      this.set({ status: 'in-room', code: p.code, playerId: p.playerId, fatal: null });
    });

    this.on('room:state', (s) => this.set({ lobby: s }));

    this.on('game:snapshot', (s) => {
      const o = s.serverTime - Date.now();
      this.serverOffset = this.serverOffset === null ? o : Math.max(o, this.serverOffset - 0.5);
      this.snapshotListeners.forEach((l) => l(s));
    });

    this.on('room:left', () => undefined);

    this.on('net:pong', ({ t }) => this.set({ rttMs: Math.round(performance.now() - t) }));

    this.on('game:error', (e) => {
      const joining = this.state.status !== 'in-room';
      if (joining && JOIN_FATAL.has(e.code)) {
        if (e.code === 'RECONNECT_FAILED') clearSession();
        this.set({ status: 'failed', fatal: e.message });
        this.dispose();
        return;
      }
      if (e.code === 'RECONNECT_FAILED') {
        clearSession();
        this.set({ status: 'failed', fatal: e.message });
        this.dispose();
        return;
      }
      this.set({ notice: { code: e.code, message: e.message, at: Date.now() } });
    });
  }
}
