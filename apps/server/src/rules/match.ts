import { randomInt } from 'node:crypto';
import {
  GAME_CONFIG,
  MATCH_CONFIG,
  type MatchRules,
  applyTaskAction,
  canSee,
  infiltratorCount,
  startTask,
  taskView,
  type AnyTaskSession,
  type CompiledMap,
  type ConsoleInteractable,
  type PlayerColorId,
  type SabotageKind,
  type ServerErrorCode,
  type TaskAction,
  type TaskKind,
  type TaskView,
  type Vec2,
} from '@hidden-crew/shared';

export type Team = 'crew' | 'infiltrator';
export type EndReason = 'tasks' | 'no-infiltrators' | 'parity' | 'sabotage';

/** O que a partida precisa saber de um jogador da sala (posição é da sala/simulação). */
export interface MatchSeat {
  id: string;
  name: string;
  color: PlayerColorId;
  pos: Vec2;
  connected: boolean;
}

export interface AssignedTask {
  id: string;
  kind: TaskKind;
  room: string;
  done: boolean;
}

interface OpenTask {
  session: AnyTaskSession;
  /** Quando a conclusão conta (respeita a duração mínima plausível). */
  creditAt: number | null;
}

export interface MatchPlayer {
  id: string;
  name: string;
  color: PlayerColorId;
  team: Team;
  active: boolean;
  /** Saiu da sala durante a partida: conta como fora de ação, mas o papel aparece no resultado. */
  left: boolean;
  /** Retirado por votação. */
  ejected: boolean;
  tasks: AssignedTask[];
  open: OpenTask | null;
  deactivateReadyAt: number;
  emergencyLeft: number;
}

export interface Beacon {
  id: string;
  victimId: string;
  color: PlayerColorId;
  pos: Vec2;
}

export interface Sabotage {
  kind: SabotageKind;
  endsAt: number | null;
  /** consoleId → jogador segurando (só restauração). */
  held: Map<string, string>;
}

export type MeetingRequest = { callerId: string; reason: 'emergency' } | { callerId: string; reason: 'report'; beacon: Beacon };

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; code: ServerErrorCode; message: string };
const fail = (code: ServerErrorCode, message: string) => ({ ok: false as const, code, message });

/** Mensagem única para "sem tarefa sua aqui": não revela se quem tentou é infiltrado. */
const NO_TASK_HERE = 'Nenhuma tarefa sua neste terminal.';

export interface MatchOptions {
  minDurationMs: (kind: TaskKind) => number;
  /** Fonte de aleatoriedade [0, max). Padrão: crypto. Injetável nos testes. */
  random?: (max: number) => number;
  rules?: Partial<MatchRules>;
}

/**
 * Estado secreto de uma partida: papéis, tarefas, desativações, sabotagens e vitória.
 * Fica só no servidor. Não conhece fases nem sockets: a Room decide quando chamar o quê.
 */
export class Match {
  readonly players = new Map<string, MatchPlayer>();
  readonly beacons = new Map<string, Beacon>();
  sabotage: Sabotage | null = null;
  sabotageReadyAt: number;
  readonly rules: MatchRules;
  private readonly random: (max: number) => number;
  private beaconCounter = 0;

  constructor(
    private readonly map: CompiledMap,
    seats: readonly MatchSeat[],
    now: number,
    private readonly opts: MatchOptions,
  ) {
    this.rules = { ...MATCH_CONFIG, ...opts.rules };
    this.random = opts.random ?? ((max) => randomInt(max));
    const ids = this.shuffle(seats.map((s) => s.id));
    const infiltrators = new Set(ids.slice(0, Math.min(infiltratorCount(seats.length, this.rules.secondInfiltratorFrom), Math.max(0, seats.length - 1))));
    const taskTerminals = map.interactables.filter((i) => i.kind === 'task');
    for (const s of seats) {
      const team: Team = infiltrators.has(s.id) ? 'infiltrator' : 'crew';
      const tasks =
        team === 'crew'
          ? this.shuffle(taskTerminals)
              .slice(0, this.rules.tasksPerCrew)
              .map((t) => ({ id: t.id, kind: t.task, room: t.room, done: false }))
          : [];
      this.players.set(s.id, {
        id: s.id,
        name: s.name,
        color: s.color,
        team,
        active: true,
        left: false,
        ejected: false,
        tasks,
        open: null,
        deactivateReadyAt: now + this.rules.initialCooldownMs,
        emergencyLeft: this.rules.emergencyCallsPerPlayer,
      });
    }
    this.sabotageReadyAt = now + this.rules.initialCooldownMs;
  }

  // ---------- Consultas ----------

  teamOf(id: string): Team | null {
    return this.players.get(id)?.team ?? null;
  }

  isActive(id: string): boolean {
    return this.players.get(id)?.active ?? false;
  }

  alliesOf(id: string): string[] {
    const me = this.players.get(id);
    if (me?.team !== 'infiltrator') return [];
    return [...this.players.values()].filter((p) => p.team === 'infiltrator' && p.id !== id).map((p) => p.id);
  }

  visionOf(id: string): number {
    const p = this.players.get(id);
    if (!p || !p.active) return Number.MAX_SAFE_INTEGER;
    if (p.team === 'infiltrator') return this.rules.visionInfiltrator;
    return this.sabotage?.kind === 'lights' ? this.rules.visionDimmed : this.rules.visionCrew;
  }

  /** Progresso global: tarefas concluídas / tarefas que ainda podem ser feitas ou já foram. */
  crewProgress(): number {
    let done = 0;
    let total = 0;
    for (const p of this.players.values()) {
      if (p.team !== 'crew') continue;
      for (const t of p.tasks) {
        if (t.done) done++;
        // Tarefas pendentes de quem foi desativado saem do total (espectador não joga).
        if (t.done || p.active) total++;
      }
    }
    return total === 0 ? 0 : done / total;
  }

  taskViewOf(id: string): TaskView | null {
    const open = this.players.get(id)?.open;
    return open ? taskView(open.session) : null;
  }

  // ---------- Ações (fase PLAYING; a Room confere a fase) ----------

  /** Usar terminal, console ou relatar sinalizador. */
  interact(
    actor: MatchSeat,
    targetId: string,
    now: number,
  ): ActionResult<{ task?: TaskView; meeting?: MeetingRequest; sabotageChanged?: boolean }> {
    const me = this.players.get(actor.id);
    if (!me?.active) return fail('NOT_ALLOWED', 'Espectadores não interagem.');
    if (me.open) return fail('NOT_ALLOWED', 'Feche a tarefa aberta primeiro.');

    const beacon = this.beacons.get(targetId);
    if (beacon) {
      if (!canSee(this.map, actor.pos, beacon.pos, this.rules.reportRange)) return fail('OUT_OF_RANGE', 'Chegue mais perto do sinalizador.');
      return { ok: true, meeting: { callerId: actor.id, reason: 'report', beacon } };
    }

    const it = this.map.interactables.find((i) => i.id === targetId);
    if (!it) return fail('NOT_ALLOWED', 'Nada para usar aqui.');
    if (Math.hypot(it.point.x - actor.pos.x, it.point.y - actor.pos.y) > GAME_CONFIG.interactRange + 2)
      return fail('OUT_OF_RANGE', 'Chegue mais perto do terminal.');

    if (it.kind === 'console') return this.useConsole(me, it, now);

    const task = me.tasks.find((t) => t.id === it.id);
    if (!task || task.done) return fail('NOT_ALLOWED', NO_TASK_HERE);
    me.open = { session: startTask(task.kind, task.id, this.random(2 ** 31), now), creditAt: null };
    return { ok: true, task: taskView(me.open.session) };
  }

  taskAction(actorId: string, taskId: string, action: TaskAction, now: number): ActionResult<{ task: TaskView }> {
    const me = this.players.get(actorId);
    const open = me?.open;
    if (!me || !open || open.session.taskId !== taskId) return fail('NOT_ALLOWED', 'Nenhuma tarefa aberta.');
    if (open.creditAt !== null) return { ok: true, task: taskView(open.session) };
    const next = applyTaskAction(open.session, action, now);
    open.session = next;
    if (next.status === 'cancelled') me.open = null;
    else if (next.status === 'completed') open.creditAt = Math.max(now, next.startedAt + this.opts.minDurationMs(next.kind));
    return { ok: true, task: taskView(next) };
  }

  deactivate(actor: MatchSeat, target: MatchSeat, now: number): ActionResult<{ beacon: Beacon }> {
    const me = this.players.get(actor.id);
    const victim = this.players.get(target.id);
    if (!me?.active || me.team !== 'infiltrator' || !victim) return fail('NOT_ALLOWED', 'Ação não permitida.');
    if (!victim.active || victim.team === 'infiltrator') return fail('NOT_ALLOWED', 'Ação não permitida.');
    if (now < me.deactivateReadyAt) return fail('COOLDOWN', 'Ainda em recarga.');
    if (!canSee(this.map, actor.pos, target.pos, this.rules.deactivateRange)) return fail('OUT_OF_RANGE', 'Alvo fora de alcance.');
    victim.active = false;
    victim.open = null;
    this.releaseHolds(victim.id);
    me.deactivateReadyAt = now + this.rules.deactivateCooldownMs;
    const beacon: Beacon = { id: `beacon-${++this.beaconCounter}`, victimId: victim.id, color: target.color, pos: { ...target.pos } };
    this.beacons.set(beacon.id, beacon);
    return { ok: true, beacon };
  }

  startSabotage(actorId: string, kind: SabotageKind, now: number): ActionResult {
    const me = this.players.get(actorId);
    if (!me?.active || me.team !== 'infiltrator') return fail('NOT_ALLOWED', 'Ação não permitida.');
    if (this.sabotage) return fail('NOT_ALLOWED', 'Já há uma falha em andamento.');
    if (now < this.sabotageReadyAt) return fail('COOLDOWN', 'Sabotagem em recarga.');
    this.sabotage = { kind, endsAt: kind === 'restore' ? now + this.rules.restoreDurationMs : null, held: new Map() };
    this.sabotageReadyAt = now + this.rules.sabotageCooldownMs;
    return { ok: true };
  }

  // ---------- Relógio ----------

  /**
   * Um tick em PLAYING: cancela tarefas e consoles abandonados (fora de alcance),
   * credita tarefas concluídas. Devolve o estado final das tarefas que fecharam (para avisar o dono).
   */
  update(seats: ReadonlyMap<string, MatchSeat>, now: number): { closed: { id: string; view: TaskView }[]; sabotageChanged: boolean } {
    const closed: { id: string; view: TaskView }[] = [];
    let sabotageChanged = false;
    for (const p of this.players.values()) {
      const seat = seats.get(p.id);
      if (!p.open || !seat) continue;
      const it = this.map.interactables.find((i) => i.id === p.open?.session.taskId);
      if (p.open.creditAt !== null && now >= p.open.creditAt) {
        const t = p.tasks.find((x) => x.id === p.open?.session.taskId);
        if (t) t.done = true;
        closed.push({ id: p.id, view: taskView(p.open.session) });
        p.open = null;
      } else if (p.open.creditAt === null && (!it || Math.hypot(it.point.x - seat.pos.x, it.point.y - seat.pos.y) > GAME_CONFIG.interactRange + 8)) {
        closed.push({ id: p.id, view: taskView(applyTaskAction(p.open.session, { type: 'cancel' }, now)) });
        p.open = null;
      }
    }
    const sab = this.sabotage;
    if (sab?.kind === 'restore') {
      for (const [consoleId, holder] of sab.held) {
        const it = this.map.interactables.find((i) => i.id === consoleId);
        const seat = seats.get(holder);
        if (!it || !seat || !this.isActive(holder) || Math.hypot(it.point.x - seat.pos.x, it.point.y - seat.pos.y) > GAME_CONFIG.interactRange + 8) {
          sab.held.delete(consoleId);
          sabotageChanged = true;
        }
      }
    }
    return { closed, sabotageChanged };
  }

  /**
   * Condição de vitória, em ordem fixa (resolve casos simultâneos de forma determinística):
   * 1. nenhum infiltrado ativo → tripulação; 2. prazo de restauração esgotado → infiltrados;
   * 3. infiltrados ativos ≥ tripulantes ativos → infiltrados; 4. todas as tarefas → tripulação.
   */
  checkWin(now: number): { winner: Team; reason: EndReason } | null {
    let inf = 0;
    let crew = 0;
    for (const p of this.players.values()) {
      if (!p.active) continue;
      if (p.team === 'infiltrator') inf++;
      else crew++;
    }
    if (inf === 0) return { winner: 'crew', reason: 'no-infiltrators' };
    if (this.sabotage?.endsAt != null && now >= this.sabotage.endsAt) return { winner: 'infiltrator', reason: 'sabotage' };
    if (inf >= crew) return { winner: 'infiltrator', reason: 'parity' };
    if (this.hasCrewTasks() && this.crewProgress() >= 1) return { winner: 'crew', reason: 'tasks' };
    return null;
  }

  // ---------- Reunião ----------

  /** Ao abrir a reunião: fecha tarefas (concluídas contam), solta consoles e apaga sinalizadores. */
  onMeetingStart(now: number): { id: string; view: TaskView }[] {
    const closed: { id: string; view: TaskView }[] = [];
    for (const p of this.players.values()) {
      if (!p.open) continue;
      const s = p.open.session;
      if (p.open.creditAt !== null) {
        const t = p.tasks.find((x) => x.id === s.taskId);
        if (t) t.done = true;
        closed.push({ id: p.id, view: taskView(s) });
      } else closed.push({ id: p.id, view: taskView(applyTaskAction(s, { type: 'cancel' }, now)) });
      p.open = null;
    }
    this.sabotage?.held.clear();
    this.beacons.clear();
    return closed;
  }

  /** Ao voltar ao jogo: recargas reiniciam. */
  onMeetingEnd(now: number): void {
    for (const p of this.players.values()) p.deactivateReadyAt = now + this.rules.initialCooldownMs;
    this.sabotageReadyAt = Math.max(this.sabotageReadyAt, now + this.rules.initialCooldownMs);
  }

  /** Jogador saiu de vez da sala: deixa de contar para vitória e progresso (fica no registro). */
  /** Removido por votação: vira espectador, sem sinalizador. Tarefas pendentes saem do total. */
  eject(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    p.active = false;
    p.ejected = true;
    p.open = null;
    this.releaseHolds(id);
  }

  /** Ids dos jogadores ainda ativos (podem falar e votar). */
  activeIds(): Set<string> {
    return new Set([...this.players.values()].filter((p) => p.active).map((p) => p.id));
  }

  removePlayer(id: string): void {
    const p = this.players.get(id);
    if (!p) return;
    p.left = true;
    p.active = false;
    p.open = null;
    this.releaseHolds(id);
  }

  // ---------- Internos ----------

  private useConsole(me: MatchPlayer, it: ConsoleInteractable, now: number): ActionResult<{ meeting?: MeetingRequest; sabotageChanged?: boolean }> {
    const sab = this.sabotage;
    switch (it.action) {
      case 'meeting':
        if (sab?.kind === 'restore') return fail('NOT_ALLOWED', 'Restaure a estação antes de convocar uma reunião.');
        if (me.emergencyLeft <= 0) return fail('NOT_ALLOWED', 'Você já usou sua reunião de emergência.');
        me.emergencyLeft--;
        return { ok: true, meeting: { callerId: me.id, reason: 'emergency' } };
      case 'fix-lights':
      case 'fix-comms': {
        const kind = it.action === 'fix-lights' ? 'lights' : 'comms';
        if (sab?.kind !== kind) return fail('NOT_ALLOWED', 'Este sistema está funcionando.');
        this.sabotage = null;
        return { ok: true, sabotageChanged: true };
      }
      case 'restore': {
        if (sab?.kind !== 'restore') return fail('NOT_ALLOWED', 'Este sistema está funcionando.');
        if (sab.held.get(it.id) === me.id) sab.held.delete(it.id);
        else if (!sab.held.has(it.id)) {
          this.releaseHolds(me.id);
          sab.held.set(it.id, me.id);
        }
        const consoles = this.map.interactables.filter((i) => i.kind === 'console' && i.action === 'restore');
        if (consoles.every((c) => sab.held.has(c.id)) && now < (sab.endsAt ?? Infinity)) this.sabotage = null;
        return { ok: true, sabotageChanged: true };
      }
    }
  }

  private releaseHolds(playerId: string): void {
    const held = this.sabotage?.held;
    if (!held) return;
    for (const [c, h] of held) if (h === playerId) held.delete(c);
  }

  private hasCrewTasks(): boolean {
    for (const p of this.players.values()) if (p.team === 'crew' && p.tasks.length > 0) return true;
    return false;
  }

  private shuffle<T>(items: readonly T[]): T[] {
    const out = items.slice();
    for (let i = out.length - 1; i > 0; i--) {
      const j = this.random(i + 1);
      [out[i], out[j]] = [out[j] as T, out[i] as T];
    }
    return out;
  }
}
