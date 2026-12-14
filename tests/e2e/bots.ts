import { createRequire } from 'node:module';
import path from 'node:path';
import type { ServerPayload } from '@hidden-crew/shared';
import type * as SocketIoClient from 'socket.io-client';
import type { Socket } from 'socket.io-client';

// socket.io-client é dependência do servidor (pnpm não a expõe na raiz).
const require = createRequire(path.resolve('apps/server/package.json'));
const { io } = require('socket.io-client') as typeof SocketIoClient;

const SERVER = 'http://127.0.0.1:3001';
const ORIGIN = 'http://127.0.0.1:5173';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Jogador sem interface, falando o protocolo real. Completa a mesa nos testes E2E
 * (uma partida precisa de 3+ pessoas) sem abrir mais navegadores.
 */
export class Bot {
  readonly socket: Socket;
  id: string | null = null;
  snap: ServerPayload<'game:snapshot'> | null = null;
  errors: string[] = [];
  private seq = 0;

  constructor(readonly name: string) {
    this.socket = io(SERVER, { transports: ['websocket'], extraHeaders: { origin: ORIGIN }, reconnection: false, forceNew: true });
    this.socket.on('room:joined', (j: ServerPayload<'room:joined'>) => (this.id = j.playerId));
    this.socket.on('game:snapshot', (s: ServerPayload<'game:snapshot'>) => (this.snap = s));
    this.socket.on('game:error', (e: ServerPayload<'game:error'>) => this.errors.push(e.code));
  }

  async join(code: string): Promise<void> {
    this.socket.emit('room:join', { code, name: this.name });
    for (let i = 0; i < 100 && !this.id; i++) await sleep(50);
    if (!this.id) throw new Error(`${this.name} não entrou na sala`);
  }

  ready(): void {
    this.socket.emit('lobby:ready', { ready: true });
  }

  /** Anda `ticks` entradas (50 ms cada) numa direção. */
  async walk(dir: { x: -1 | 0 | 1; y: -1 | 0 | 1 }, ticks: number): Promise<void> {
    if (this.seq === 0) this.seq = this.snap?.self.ackSeq ?? 0;
    for (let i = 0; i < ticks; i++) {
      this.socket.emit('player:input', { seq: ++this.seq, dir });
      await sleep(50);
    }
  }

  interact(targetId: string): void {
    this.socket.emit('player:interact', { seq: ++this.seq, targetId });
  }

  phrase(phraseId: string): void {
    this.socket.emit('meeting:phrase', { seq: ++this.seq, phraseId });
  }

  vote(target: string): void {
    this.socket.emit('vote:cast', { seq: ++this.seq, target });
  }

  leave(): void {
    this.socket.emit('room:leave', {});
  }

  close(): void {
    this.socket.close();
  }
}
