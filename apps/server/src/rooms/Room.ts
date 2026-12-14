import {
  allowsMovement,
  applyInputTick,
  canTransition,
  type CompiledMap,
  type InputDir,
  type Phase,
  type PlayerColorId,
  type ServerErrorCode,
  type ServerEvent,
  type ServerPayload,
  type Vec2,
} from '@hidden-crew/shared';
import type { ServerConfig } from '../config.js';
import { silentLogger, type Logger } from '../logger.js';
import { canStart, isNameTaken, pickColor } from '../rules/lobby.js';
import { InputQueue } from '../simulation/inputQueue.js';
import { generatePlayerId, generateToken, hashToken, tokenMatches } from './ids.js';

type Facing = 'up' | 'down' | 'left' | 'right';

export interface PlayerState {
  id: string;
  name: string;
  color: PlayerColorId;
  ready: boolean;
  connected: boolean;
  disconnectedAt: number | null;
  tokenHash: Buffer;
  joinOrder: number;
  spawnIndex: number;
  pos: Vec2;
  facing: Facing;
  moving: boolean;
  inputs: InputQueue;
}

/** Saída da sala: o servidor de rede só entrega mensagens a um jogador. */
export interface RoomTransport {
  send<E extends ServerEvent>(playerId: string, event: E, payload: ServerPayload<E>): void;
}

export type Result<T = object> = ({ ok: true } & T) | { ok: false; code: ServerErrorCode; message: string };

const fail = (code: ServerErrorCode, message: string) => ({ ok: false as const, code, message });

export type RoomConfig = Pick<ServerConfig, 'maxPlayersPerRoom' | 'minPlayersToStart' | 'reconnectGraceMs' | 'countdownMs'>;

/**
 * Uma sala: lobby, fases e simulação autoritativa de movimento.
 * Sem sockets: recebe intenções já validadas e responde por `RoomTransport`. Relógio injetado.
 */
export class Room {
  readonly players = new Map<string, PlayerState>();
  hostId = '';
  phase: Phase = 'LOBBY';
  phaseEndsAt: number | null = null;
  tick = 0;
  lastActivity: number;
  private joinCounter = 0;

  constructor(
    readonly code: string,
    private readonly cfg: RoomConfig,
    private readonly map: CompiledMap,
    private readonly transport: RoomTransport,
    private readonly now: () => number,
    private readonly log: Logger = silentLogger,
  ) {
    this.lastActivity = now();
  }

  // ---------- Entrada e saída ----------

  addPlayer(name: string, wantedColor?: PlayerColorId): Result<{ player: PlayerState; token: string }> {
    if (this.phase !== 'LOBBY') return fail('ROOM_IN_PROGRESS', 'A partida já começou nesta sala.');
    if (this.players.size >= this.cfg.maxPlayersPerRoom) return fail('ROOM_FULL', 'A sala está cheia.');
    if (isNameTaken(this.players.values(), name)) return fail('NAME_TAKEN', 'Já existe alguém com esse nome na sala.');
    const color = pickColor(this.players.values(), wantedColor);
    if (!color) return fail('ROOM_FULL', 'Não há cores livres.');

    const spawnIndex = this.freeSpawnIndex();
    const token = generateToken();
    const player: PlayerState = {
      id: generatePlayerId(),
      name,
      color,
      ready: false,
      connected: true,
      disconnectedAt: null,
      tokenHash: hashToken(token),
      joinOrder: this.joinCounter++,
      spawnIndex,
      pos: { ...this.spawnPos(spawnIndex) },
      facing: 'down',
      moving: false,
      inputs: new InputQueue(),
    };
    this.players.set(player.id, player);
    if (!this.hostId) this.hostId = player.id;
    this.touch();
    this.log.info('player.join', { room: this.code, players: this.players.size });
    return { ok: true, player, token };
  }

  /** Reconexão por token temporário. Gira o token a cada uso. */
  reconnect(token: string): Result<{ player: PlayerState; token: string }> {
    for (const p of this.players.values()) {
      if (!tokenMatches(token, p.tokenHash)) continue;
      const fresh = generateToken();
      p.tokenHash = hashToken(fresh);
      p.connected = true;
      p.disconnectedAt = null;
      // O cliente novo recomeça a numeração a partir do ackSeq do primeiro snapshot.
      p.inputs.resetPending();
      this.touch();
      this.log.info('player.reconnect', { room: this.code });
      this.broadcastState();
      return { ok: true, player: p, token: fresh };
    }
    return fail('RECONNECT_FAILED', 'Sessão expirada ou inválida.');
  }

  disconnect(playerId: string): void {
    const p = this.players.get(playerId);
    if (!p || !p.connected) return;
    p.connected = false;
    p.disconnectedAt = this.now();
    p.moving = false;
    this.log.info('player.disconnect', { room: this.code });
    this.ensureHost();
    this.broadcastState();
  }

  removePlayer(playerId: string): void {
    if (!this.players.delete(playerId)) return;
    this.log.info('player.leave', { room: this.code, players: this.players.size });
    this.ensureHost();
    this.broadcastState();
  }

  isEmpty(): boolean {
    return this.players.size === 0;
  }

  // ---------- Lobby ----------

  setReady(playerId: string, ready: boolean): Result {
    const p = this.players.get(playerId);
    if (!p) return fail('NOT_IN_ROOM', 'Jogador fora da sala.');
    if (this.phase !== 'LOBBY' && this.phase !== 'COUNTDOWN') return fail('WRONG_PHASE', 'Só é possível no lobby.');
    p.ready = ready;
    this.touch();
    this.broadcastState();
    return { ok: true };
  }

  setColor(playerId: string, color: PlayerColorId): Result {
    const p = this.players.get(playerId);
    if (!p) return fail('NOT_IN_ROOM', 'Jogador fora da sala.');
    if (this.phase !== 'LOBBY') return fail('WRONG_PHASE', 'Só é possível no lobby.');
    if (p.color === color) return { ok: true };
    const taken = [...this.players.values()].some((o) => o.id !== playerId && o.color === color);
    if (taken) return fail('COLOR_TAKEN', 'Essa cor já está em uso.');
    p.color = color;
    this.touch();
    this.broadcastState();
    return { ok: true };
  }

  start(playerId: string): Result {
    if (playerId !== this.hostId) return fail('NOT_HOST', 'Só o anfitrião pode iniciar.');
    if (this.phase !== 'LOBBY') return fail('WRONG_PHASE', 'A partida não está no lobby.');
    const check = canStart(this.players.values(), this.cfg.minPlayersToStart);
    if (!check.ok) return fail('CANNOT_START', check.reason ?? 'Não é possível iniciar.');
    this.setPhase('COUNTDOWN');
    this.phaseEndsAt = this.now() + this.cfg.countdownMs;
    this.broadcastState();
    return { ok: true };
  }

  /** Anfitrião encerra a partida: PLAYING → FINISHED → LOBBY. */
  returnToLobby(playerId: string): Result {
    if (playerId !== this.hostId) return fail('NOT_HOST', 'Só o anfitrião pode encerrar.');
    if (this.phase !== 'PLAYING' && this.phase !== 'FINISHED') return fail('WRONG_PHASE', 'Não há partida em andamento.');
    if (this.phase === 'PLAYING') this.setPhase('FINISHED');
    this.setPhase('LOBBY');
    for (const p of this.players.values()) p.ready = false;
    this.broadcastState();
    return { ok: true };
  }

  // ---------- Movimento ----------

  pushInput(playerId: string, seq: number, dir: InputDir): 'accepted' | 'duplicate' | 'overflow' | 'unknown' {
    const p = this.players.get(playerId);
    if (!p) return 'unknown';
    this.touch();
    return p.inputs.push({ seq, dir });
  }

  // ---------- Relógio ----------

  /** Um tick do servidor (20 Hz): fases, expirações, movimento e snapshots. */
  step(): void {
    const now = this.now();
    this.tick++;
    this.expireDisconnected(now);
    if (this.isEmpty()) return;

    if (this.phase === 'COUNTDOWN') {
      if (!canStart(this.players.values(), this.cfg.minPlayersToStart).ok) {
        this.setPhase('LOBBY');
        this.phaseEndsAt = null;
        this.broadcastState();
      } else if (now >= (this.phaseEndsAt ?? now)) {
        this.setPhase('PLAYING');
        this.phaseEndsAt = null;
        for (const p of this.players.values()) p.pos = { ...this.spawnPos(p.spawnIndex) };
        this.broadcastState();
      }
    }

    const canMove = allowsMovement(this.phase);
    for (const p of this.players.values()) {
      const batch = p.inputs.drain();
      if (batch.length === 0) {
        p.moving = false;
        continue;
      }
      for (const input of batch) {
        // Fora das fases de movimento a entrada é consumida (ack), mas não move.
        if (canMove && p.connected) p.pos = applyInputTick(this.map, p.pos, input.dir);
        p.inputs.lastProcessedSeq = input.seq;
        this.updateFacing(p, canMove ? input.dir : { x: 0, y: 0 });
      }
    }
    this.sendSnapshots(now);
  }

  // ---------- Mensagens ----------

  lobbyState(): ServerPayload<'room:state'> {
    return {
      code: this.code,
      hostId: this.hostId,
      phase: this.phase,
      phaseEndsAt: this.phaseEndsAt,
      minPlayers: this.cfg.minPlayersToStart,
      maxPlayers: this.cfg.maxPlayersPerRoom,
      players: this.ordered().map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        ready: p.ready,
        connected: p.connected,
      })),
    };
  }

  broadcastState(): void {
    const state = this.lobbyState();
    for (const p of this.players.values()) if (p.connected) this.transport.send(p.id, 'room:state', state);
  }

  /** Snapshot por destinatário: estado privado só para o próprio jogador. */
  snapshotFor(playerId: string, now = this.now()): ServerPayload<'game:snapshot'> | null {
    const self = this.players.get(playerId);
    if (!self) return null;
    return {
      tick: this.tick,
      serverTime: now,
      phase: this.phase,
      phaseEndsAt: this.phaseEndsAt,
      self: {
        id: self.id,
        team: null,
        pos: { ...self.pos },
        ackSeq: self.inputs.lastProcessedSeq,
        active: true,
        tasks: [],
      },
      visible: this.ordered()
        .filter((p) => p.id !== playerId)
        .map((p) => ({ id: p.id, name: p.name, color: p.color, pos: { ...p.pos }, facing: p.facing, moving: p.moving })),
      crewTaskProgress: 0,
    };
  }

  private sendSnapshots(now: number): void {
    for (const p of this.players.values()) {
      if (!p.connected) continue;
      const snap = this.snapshotFor(p.id, now);
      if (snap) this.transport.send(p.id, 'game:snapshot', snap);
    }
  }

  // ---------- Internos ----------

  private setPhase(to: Phase): void {
    if (!canTransition(this.phase, to)) throw new Error(`Transição inválida ${this.phase} → ${to}`);
    this.log.info('room.phase', { room: this.code, from: this.phase, to });
    this.phase = to;
  }

  private expireDisconnected(now: number): void {
    let changed = false;
    for (const p of [...this.players.values()]) {
      if (!p.connected && p.disconnectedAt !== null && now - p.disconnectedAt >= this.cfg.reconnectGraceMs) {
        this.players.delete(p.id);
        changed = true;
        this.log.info('player.expired', { room: this.code });
      }
    }
    if (changed) {
      this.ensureHost();
      this.broadcastState();
    }
  }

  /** Anfitrião precisa existir e, se possível, estar conectado. */
  private ensureHost(): void {
    const host = this.players.get(this.hostId);
    if (host?.connected) return;
    const next = this.ordered().find((p) => p.connected) ?? (host ? undefined : this.ordered()[0]);
    if (next) this.hostId = next.id;
    else if (!host) this.hostId = '';
  }

  private ordered(): PlayerState[] {
    return [...this.players.values()].sort((a, b) => a.joinOrder - b.joinOrder);
  }

  private freeSpawnIndex(): number {
    const used = new Set([...this.players.values()].map((p) => p.spawnIndex));
    for (let i = 0; i < this.map.spawns.length; i++) if (!used.has(i)) return i;
    return 0;
  }

  private spawnPos(i: number): Vec2 {
    return this.map.spawns[i] ?? (this.map.spawns[0] as Vec2);
  }

  private updateFacing(p: PlayerState, dir: InputDir): void {
    p.moving = dir.x !== 0 || dir.y !== 0;
    if (dir.x !== 0) p.facing = dir.x > 0 ? 'right' : 'left';
    else if (dir.y !== 0) p.facing = dir.y > 0 ? 'down' : 'up';
  }

  private touch(): void {
    this.lastActivity = this.now();
  }
}
