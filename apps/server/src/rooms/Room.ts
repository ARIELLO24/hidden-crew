import tasksJson from '@hidden-crew/content/tasks/tasks.json' with { type: 'json' };
import {
  type MatchRules,
  allowsMovement,
  applyInputTick,
  canSee,
  canTransition,
  parseTaskCatalog,
  type CompiledMap,
  type InputDir,
  type Phase,
  type PlayerColorId,
  type SabotageKind,
  type ServerErrorCode,
  type ServerEvent,
  type ServerPayload,
  type TaskAction,
  type TaskKind,
  type Vec2,
} from '@hidden-crew/shared';
import type { ServerConfig } from '../config.js';
import { silentLogger, type Logger } from '../logger.js';
import { canStart, isNameTaken, pickColor } from '../rules/lobby.js';
import { Match, type EndReason, type MeetingRequest, type Team } from '../rules/match.js';
import { tallyVotes, type VoteOutcome, type VoteTarget } from '../rules/voting.js';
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

export type RoomConfig = Pick<
  ServerConfig,
  'maxPlayersPerRoom' | 'minPlayersToStart' | 'reconnectGraceMs' | 'countdownMs' | 'meetingMs' | 'votingMs'
> & {
  /** Ajustes de balanceamento (testes usam recargas curtas). */
  matchRules?: Partial<MatchRules>;
  /** Aleatoriedade injetável para testes; padrão crypto. */
  random?: (max: number) => number;
};

const TASK_CATALOG = parseTaskCatalog(tasksJson);
const minDurationMs = (kind: TaskKind) => TASK_CATALOG.find((t) => t.kind === kind)?.minDurationMs ?? 0;

/** Limites de frases por reunião (por jogador e no total). */
const MAX_LINES_PER_PLAYER = 12;
const MAX_LINES = 80;

interface MeetingState {
  callerId: string;
  reason: 'emergency' | 'report';
  reportedColor: PlayerColorId | null;
  endsAt: number;
  lines: { from: string; phraseId: string; about: string | null }[];
  /** Ordem de chegada preservada (Map). Votos não mudam depois de enviados. */
  votes: Map<string, VoteTarget>;
  outcome: VoteOutcome | null;
}

const STAGE = { MEETING: 'discussion', VOTING: 'voting', RESOLUTION: 'resolution' } as const;

type MatchResult = ServerPayload<'match:result'>;
const IN_GAME: readonly Phase[] = ['PLAYING', 'MEETING', 'VOTING', 'RESOLUTION'];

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
  match: Match | null = null;
  meeting: MeetingState | null = null;
  result: MatchResult | null = null;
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
    this.match?.removePlayer(playerId);
    this.log.info('player.leave', { room: this.code, players: this.players.size });
    this.ensureHost();
    this.broadcastState();
    this.broadcastMeeting();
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

  /** Anfitrião encerra a partida (ou volta do resultado): … → FINISHED → LOBBY. */
  returnToLobby(playerId: string): Result {
    if (playerId !== this.hostId) return fail('NOT_HOST', 'Só o anfitrião pode encerrar.');
    if (!IN_GAME.includes(this.phase) && this.phase !== 'FINISHED') return fail('WRONG_PHASE', 'Não há partida em andamento.');
    if (this.phase !== 'FINISHED') this.setPhase('FINISHED');
    this.resetToLobby();
    this.broadcastState();
    return { ok: true };
  }

  /**
   * Revanche: do resultado direto para a contagem, com todos os conectados prontos.
   * Quem não quiser jogar pode sair durante a contagem (que volta ao lobby se faltar gente).
   */
  rematch(playerId: string): Result {
    if (playerId !== this.hostId) return fail('NOT_HOST', 'Só o anfitrião pode pedir revanche.');
    if (this.phase !== 'FINISHED') return fail('WRONG_PHASE', 'A revanche só existe depois do resultado.');
    const connected = [...this.players.values()].filter((p) => p.connected).length;
    if (connected < this.cfg.minPlayersToStart)
      return fail('CANNOT_START', `São necessários pelo menos ${this.cfg.minPlayersToStart} jogadores conectados.`);
    this.resetToLobby();
    for (const p of this.players.values()) p.ready = p.connected;
    this.log.info('match.rematch', { room: this.code });
    return this.start(playerId);
  }

  private resetToLobby(): void {
    this.setPhase('LOBBY');
    this.phaseEndsAt = null;
    this.match = null;
    this.meeting = null;
    this.result = null;
    for (const p of this.players.values()) {
      p.ready = false;
      p.pos = { ...this.spawnPos(p.spawnIndex) };
    }
  }

  // ---------- Partida ----------

  interact(playerId: string, targetId: string): Result {
    const ctx = this.playing(playerId);
    if (!ctx.ok) return ctx;
    const { match, seat } = ctx;
    const r = match.interact(seat, targetId, this.now());
    if (!r.ok) return r;
    if (r.task) this.transport.send(playerId, 'task:state', r.task);
    if (r.meeting) {
      if (match.sabotage?.kind === 'restore') return fail('NOT_ALLOWED', 'Restaure a estação antes de convocar uma reunião.');
      this.startMeeting(r.meeting);
    }
    this.touch();
    return { ok: true };
  }

  taskAction(playerId: string, taskId: string, action: TaskAction): Result {
    const ctx = this.playing(playerId);
    if (!ctx.ok) return ctx;
    const r = ctx.match.taskAction(playerId, taskId, action, this.now());
    if (!r.ok) return r;
    this.transport.send(playerId, 'task:state', r.task);
    return { ok: true };
  }

  deactivate(playerId: string, targetId: string): Result {
    const ctx = this.playing(playerId);
    if (!ctx.ok) return ctx;
    const target = this.players.get(targetId);
    if (!target) return fail('NOT_ALLOWED', 'Ação não permitida.');
    const r = ctx.match.deactivate(ctx.seat, target, this.now());
    if (!r.ok) return r;
    this.log.info('match.deactivate', { room: this.code });
    return { ok: true };
  }

  sabotage(playerId: string, kind: SabotageKind): Result {
    const ctx = this.playing(playerId);
    if (!ctx.ok) return ctx;
    const r = ctx.match.startSabotage(playerId, kind, this.now());
    if (!r.ok) return r;
    this.log.info('match.sabotage', { room: this.code, kind });
    return { ok: true };
  }

  phrase(playerId: string, phraseId: string, about?: string): Result {
    const m = this.meeting;
    if (!m || (this.phase !== 'MEETING' && this.phase !== 'VOTING') || !this.match)
      return fail('WRONG_PHASE', 'Só durante a discussão e a votação.');
    if (!this.match.isActive(playerId)) return fail('NOT_ALLOWED', 'Espectadores não falam na reunião.');
    if (about !== undefined && !this.players.has(about)) return fail('NOT_ALLOWED', 'Jogador desconhecido.');
    const mine = m.lines.filter((l) => l.from === playerId).length;
    if (mine >= MAX_LINES_PER_PLAYER || m.lines.length >= MAX_LINES) return fail('RATE_LIMITED', 'Limite de frases nesta reunião.');
    m.lines.push({ from: playerId, phraseId, about: about ?? null });
    this.broadcastMeeting();
    return { ok: true };
  }

  /** Um voto por jogador ativo, só na fase VOTING; em outro jogador ativo ou "pular". */
  vote(playerId: string, target: VoteTarget): Result {
    const m = this.meeting;
    if (!m || this.phase !== 'VOTING' || !this.match) return fail('WRONG_PHASE', 'Só durante a votação.');
    if (!this.match.isActive(playerId)) return fail('NOT_ALLOWED', 'Espectadores não votam.');
    if (m.votes.has(playerId)) return fail('NOT_ALLOWED', 'Você já votou.');
    if (target !== 'skip') {
      if (target === playerId) return fail('NOT_ALLOWED', 'Não é possível votar em si mesmo.');
      if (!this.match.isActive(target)) return fail('NOT_ALLOWED', 'Esse jogador não pode receber votos.');
    }
    m.votes.set(playerId, target);
    this.touch();
    this.broadcastMeeting();
    return { ok: true };
  }

  /** Reenvia o estado privado depois de (re)entrar: reunião, tarefa aberta e resultado. */
  welcome(playerId: string): void {
    if (this.meeting) this.transport.send(playerId, 'meeting:state', this.meetingPayload(playerId));
    const view = this.match?.taskViewOf(playerId);
    if (view) this.transport.send(playerId, 'task:state', view);
    if (this.result && this.phase === 'FINISHED') this.transport.send(playerId, 'match:result', this.result);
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
        this.beginMatch(now);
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
    if (this.match) this.stepMatch(this.match, now);
    this.sendSnapshots(now);
  }

  private beginMatch(now: number): void {
    this.setPhase('PLAYING');
    this.phaseEndsAt = null;
    this.result = null;
    this.meeting = null;
    for (const p of this.players.values()) p.pos = { ...this.spawnPos(p.spawnIndex) };
    this.match = new Match(this.map, this.ordered(), now, { minDurationMs, random: this.cfg.random, rules: this.cfg.matchRules });
    this.log.info('match.start', { room: this.code, players: this.players.size });
    this.broadcastState();
  }

  private stepMatch(match: Match, now: number): void {
    if (this.phase === 'PLAYING') {
      const r = match.update(this.players, now);
      for (const c of r.closed) this.transport.send(c.id, 'task:state', c.view);
    } else if (this.phase === 'MEETING' && now >= (this.phaseEndsAt ?? now)) {
      this.setPhase('VOTING');
      this.setMeetingEnd(now + this.cfg.votingMs);
      this.broadcastState();
      this.broadcastMeeting();
    } else if (this.phase === 'VOTING' && (now >= (this.phaseEndsAt ?? now) || this.everyoneVoted(match))) {
      this.resolveVotes(match, now);
    } else if (this.phase === 'RESOLUTION' && now >= (this.phaseEndsAt ?? now)) {
      // A vitória só é avaliada depois que todos viram o resultado da votação.
      const win = match.checkWin(now);
      if (win) return this.finish(match, win.winner, win.reason);
      this.setPhase('PLAYING');
      this.phaseEndsAt = null;
      this.meeting = null;
      match.onMeetingEnd(now);
      this.broadcastState();
    }
    if (this.phase !== 'PLAYING') return;
    const win = match.checkWin(now);
    if (win) this.finish(match, win.winner, win.reason);
  }

  /** Votação acaba antes do prazo quando todos os ativos conectados já votaram. */
  private everyoneVoted(match: Match): boolean {
    const m = this.meeting;
    if (!m) return true;
    const waiting = [...this.players.values()].filter((p) => p.connected && match.isActive(p.id) && !m.votes.has(p.id));
    return waiting.length === 0;
  }

  private resolveVotes(match: Match, now: number): void {
    const m = this.meeting;
    if (!m) return;
    m.outcome = tallyVotes(m.votes, match.activeIds());
    if (m.outcome.ejectedId) match.eject(m.outcome.ejectedId);
    this.setPhase('RESOLUTION');
    this.setMeetingEnd(now + match.rules.resolutionDurationMs);
    this.log.info('match.vote', { room: this.code, outcome: m.outcome.kind });
    this.broadcastState();
    this.broadcastMeeting();
  }

  private setMeetingEnd(at: number): void {
    this.phaseEndsAt = at;
    if (this.meeting) this.meeting.endsAt = at;
  }

  private startMeeting(req: MeetingRequest): void {
    const match = this.match;
    if (!match) return;
    const now = this.now();
    for (const c of match.onMeetingStart(now)) this.transport.send(c.id, 'task:state', c.view);
    this.setPhase('MEETING');
    this.phaseEndsAt = now + this.cfg.meetingMs;
    for (const p of this.players.values()) {
      p.pos = { ...this.spawnPos(p.spawnIndex) };
      p.moving = false;
    }
    this.meeting = {
      callerId: req.callerId,
      reason: req.reason,
      reportedColor: req.reason === 'report' ? req.beacon.color : null,
      endsAt: this.phaseEndsAt,
      lines: [],
      votes: new Map(),
      outcome: null,
    };
    this.log.info('match.meeting', { room: this.code, reason: req.reason });
    this.broadcastState();
    this.broadcastMeeting();
  }

  private finish(match: Match, winner: Team, reason: EndReason): void {
    this.setPhase('FINISHED');
    this.phaseEndsAt = null;
    this.meeting = null;
    this.result = {
      winner,
      reason,
      roles: [...match.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        color: p.color,
        team: p.team,
        active: p.active,
        left: p.left,
        ejected: p.ejected,
      })),
    };
    this.log.info('match.end', { room: this.code, winner, reason });
    for (const p of this.players.values()) if (p.connected) this.transport.send(p.id, 'match:result', this.result);
    this.broadcastState();
  }

  private playing(playerId: string): Result<{ match: Match; seat: PlayerState }> {
    const seat = this.players.get(playerId);
    if (!seat) return fail('NOT_IN_ROOM', 'Jogador fora da sala.');
    if (this.phase !== 'PLAYING' || !this.match) return fail('WRONG_PHASE', 'Só durante a partida.');
    return { ok: true, match: this.match, seat };
  }

  private meetingPayload(forId: string): ServerPayload<'meeting:state'> {
    const m = this.meeting as MeetingState;
    const stage = STAGE[this.phase as keyof typeof STAGE] ?? 'discussion';
    return {
      callerId: m.callerId,
      reason: m.reason,
      reportedColor: m.reportedColor,
      endsAt: m.endsAt,
      speakers: this.ordered()
        .filter((p) => this.match?.isActive(p.id))
        .map((p) => p.id),
      lines: m.lines,
      stage,
      voted: [...m.votes.keys()],
      myVote: m.votes.get(forId) ?? null,
      outcome: stage === 'resolution' && m.outcome ? { ...m.outcome, votes: m.outcome.votes.map((v) => ({ ...v })) } : null,
    };
  }

  private broadcastMeeting(): void {
    if (!this.meeting) return;
    for (const p of this.players.values()) if (p.connected) this.transport.send(p.id, 'meeting:state', this.meetingPayload(p.id));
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

  /**
   * Snapshot por destinatário: estado privado só para o próprio jogador e, em jogo, só os
   * jogadores e sinalizadores que ele enxerga (raio de visão + paredes). Espectadores veem tudo,
   * mas nunca são vistos por jogadores ativos.
   */
  snapshotFor(playerId: string, now = this.now()): ServerPayload<'game:snapshot'> | null {
    const self = this.players.get(playerId);
    if (!self) return null;
    const m = this.phase === 'FINISHED' ? null : this.match;
    const mp = m?.players.get(playerId);
    const iAmActive = mp ? mp.active : true;
    const commsDown = m?.sabotage?.kind === 'comms';
    const vision = m && this.phase === 'PLAYING' ? m.visionOf(playerId) : Number.MAX_SAFE_INTEGER;
    const limited = !!m && this.phase === 'PLAYING' && iAmActive;

    const visible = this.ordered()
      .filter((p) => p.id !== playerId)
      .filter((p) => {
        if (!m) return true;
        const active = m.players.get(p.id)?.active ?? true;
        if (!active) return !iAmActive;
        return !limited || canSee(this.map, self.pos, p.pos, vision);
      })
      .map((p) => {
        const ghost = !!m && !iAmActive && !(m.players.get(p.id)?.active ?? true);
        return { id: p.id, name: p.name, color: p.color, pos: { ...p.pos }, facing: p.facing, moving: p.moving, ...(ghost ? { ghost } : {}) };
      });

    const beacons =
      m && this.phase === 'PLAYING'
        ? [...m.beacons.values()]
            .filter((b) => !limited || canSee(this.map, self.pos, b.pos, vision))
            .map((b) => ({ id: b.id, color: b.color, pos: { ...b.pos } }))
        : [];

    const infiltrator = mp?.team === 'infiltrator';
    return {
      tick: this.tick,
      serverTime: now,
      phase: this.phase,
      phaseEndsAt: this.phaseEndsAt,
      self: {
        id: self.id,
        team: mp?.team ?? null,
        allies: m ? m.alliesOf(playerId) : [],
        pos: { ...self.pos },
        ackSeq: self.inputs.lastProcessedSeq,
        active: iAmActive,
        tasks: !mp ? [] : commsDown ? null : mp.tasks.map((t) => ({ ...t })),
        openTask: mp?.open?.session.taskId ?? null,
        vision,
        deactivateReadyAt: infiltrator && mp ? mp.deactivateReadyAt : null,
        sabotageReadyAt: infiltrator && m ? m.sabotageReadyAt : null,
        emergencyLeft: mp?.emergencyLeft ?? 0,
      },
      visible,
      beacons,
      sabotage: m?.sabotage ? { kind: m.sabotage.kind, endsAt: m.sabotage.endsAt, held: [...m.sabotage.held.keys()] } : null,
      crewTaskProgress: !m ? 0 : commsDown ? null : m.crewProgress(),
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
        this.match?.removePlayer(p.id);
        changed = true;
        this.log.info('player.expired', { room: this.code });
      }
    }
    if (changed) {
      this.ensureHost();
      this.broadcastState();
      this.broadcastMeeting();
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
