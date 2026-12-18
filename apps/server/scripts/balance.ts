/**
 * Teste de balanceamento com bots (sem rede, sem navegador).
 *
 * Roda partidas completas na `Room` real com relógio simulado (20 Hz). Cada bot só usa o que
 * o próprio jogador receberia: o snapshot filtrado por visão, a tarefa aberta e a reunião.
 * As estratégias são simples e determinísticas por semente; mostram tendências, não o
 * equilíbrio entre pessoas de verdade.
 *
 *   pnpm --filter @hidden-crew/server balance -- --games 200 --players 4-10 --variant base,cd30
 */
import station from '@hidden-crew/content/maps/station.json' with { type: 'json' };
import {
  GAME_CONFIG,
  MATCH_CONFIG,
  compileMap,
  createRng,
  isSolidTile,
  tileCenter,
  type CompiledMap,
  type InputDir,
  type MatchRules,
  type SabotageKind,
  type ServerEvent,
  type ServerPayload,
  type TaskAction,
  type TaskView,
  type Vec2,
} from '@hidden-crew/shared';
import { Room } from '../src/rooms/Room.js';

type Snap = ServerPayload<'game:snapshot'>;
type MeetingView = ServerPayload<'meeting:state'>;

const MAP = compileMap(station);
const TICK_MS = 1000 / GAME_CONFIG.tickRate;
const TS = MAP.tileSize;
/** Partida que passar disso é encerrada como "tempo esgotado" (não deveria acontecer). */
const MAX_MATCH_MS = 20 * 60_000;
/** Chance, por tick, de o infiltrado agir com uma testemunha à vista (~10% a cada 1 s junto). */
const RISKY_KILL_PER_TICK = 0.005;

// ---------------------------------------------------------------------------
// Variações de regra comparadas
// ---------------------------------------------------------------------------

const VARIANTS: Record<string, Partial<MatchRules>> = {
  base: {},
  cd30: { deactivateCooldownMs: 30_000 },
  cd20: { deactivateCooldownMs: 20_000 },
  tasks3: { tasksPerCrew: 3 },
  tasks5: { tasksPerCrew: 5 },
  restore60: { restoreDurationMs: 60_000 },
  restore35: { restoreDurationMs: 35_000 },
  visao96: { visionCrew: 96 },
  visao120: { visionCrew: 120 },
  inf8: { secondInfiltratorFrom: 8 },
  inf8tasks3: { secondInfiltratorFrom: 8, tasksPerCrew: 3 },
};

// ---------------------------------------------------------------------------
// Caminhos (BFS no grid de tiles)
// ---------------------------------------------------------------------------

const walkable = (x: number, y: number) => !isSolidTile(MAP, x, y);
const tileOf = (p: Vec2): Vec2 => ({ x: Math.floor(p.x / TS), y: Math.floor(p.y / TS) });
const key = (t: Vec2) => t.y * MAP.width + t.x;
const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);

/** Caminho de tiles (centros em pixels) do tile `from` até o primeiro tile que satisfaz `goal`. */
function bfs(map: CompiledMap, from: Vec2, goal: (t: Vec2) => boolean): Vec2[] | null {
  const prev = new Int32Array(map.width * map.height).fill(-2);
  const q: number[] = [key(from)];
  prev[key(from)] = -1;
  for (let head = 0; head < q.length; head++) {
    const k = q[head]!;
    const t = { x: k % map.width, y: Math.floor(k / map.width) };
    if (goal(t)) {
      const out: Vec2[] = [];
      for (let c = k; c !== -1; c = prev[c]!) out.push(tileCenter({ x: c % map.width, y: Math.floor(c / map.width) }));
      return out.reverse();
    }
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      const n = { x: t.x + dx, y: t.y + dy };
      if (n.x < 0 || n.y < 0 || n.x >= map.width || n.y >= map.height || !walkable(n.x, n.y)) continue;
      if (prev[key(n)] !== -2) continue;
      prev[key(n)] = k;
      q.push(key(n));
    }
  }
  return null;
}

/** Tiles de onde dá para usar um ponto de interação (centro a até 18 px). */
function nearPoint(point: Vec2, range = 18) {
  return (t: Vec2) => dist(tileCenter(t), point) <= range;
}

// ---------------------------------------------------------------------------
// Bots
// ---------------------------------------------------------------------------


interface Bot {
  id: string;
  color: string;
  infiltrator: boolean;
  allies: Set<string>;
  seq: number;
  path: Vec2[];
  goal: string | null;
  lastPos: Vec2;
  stuck: number;
  /** Próximo instante em que pode agir numa tarefa (ritmo humano). */
  nextActAt: number;
  idleUntil: number;
  lastTasks: { id: string; kind: string; done: boolean }[];
  /** Memória de quem viu, onde e quando (só o que esteve no campo de visão). */
  seen: Map<string, { t: number; pos: Vec2 }>;
  visibleBefore: Set<string>;
  suspicion: Map<string, number>;
  beaconsSeen: Set<string>;
  /** Quem foi visto desativando alguém (testemunha). */
  witnessed: Set<string>;
  /** Decisões por sabotagem: vai consertar? (rolado uma vez por falha). */
  fixRoll: { kind: string | null; at: number; go: boolean };
  /** Infiltrado: alvo em perseguição e desde quando. */
  chase: { id: string; since: number } | null;
  /** Console de restauração que este bot está segurando. */
  holding: string | null;
  beaconTarget: { id: string; pos: Vec2 } | null;
  sabotageAt: number | null;
  meetingKey: string | null;
  spoke: boolean;
  voteAt: number | null;
  voted: boolean;
}

interface Stats {
  winner: 'crew' | 'infiltrator' | 'timeout';
  reason: string;
  durationMs: number;
  meetings: number;
  reports: number;
  emergencies: number;
  ejections: number;
  correctEjections: number;
  deactivations: number;
  sabotages: Record<string, number>;
  restoreFixed: number;
  taskProgressAtEnd: number;
}

function runMatch(players: number, rules: Partial<MatchRules>, seed: number): Stats {
  const rng = createRng(seed);
  let t = 1_000_000;
  const now = () => t;
  const tasks = new Map<string, TaskView>();
  const meetings = new Map<string, MeetingView>();
  const transport = {
    send<E extends ServerEvent>(to: string, event: E, payload: ServerPayload<E>) {
      if (event === 'task:state') tasks.set(to, payload as TaskView);
      else if (event === 'meeting:state') meetings.set(to, payload as MeetingView);
    },
  };
  const cfg = {
    maxPlayersPerRoom: 10,
    minPlayersToStart: 4,
    reconnectGraceMs: 30_000,
    countdownMs: 0,
    meetingMs: rules.meetingDurationMs ?? MATCH_CONFIG.meetingDurationMs,
    votingMs: rules.votingDurationMs ?? MATCH_CONFIG.votingDurationMs,
    matchRules: rules,
    random: (max: number) => Math.floor(rng() * max),
  };
  const room = new Room('BOTSIM', cfg, MAP, transport, now);
  const ids: string[] = [];
  for (let i = 0; i < players; i++) {
    const r = room.addPlayer(`Bot ${i + 1}`);
    if (!r.ok) throw new Error(r.message);
    ids.push(r.player.id);
    room.setReady(r.player.id, true);
  }
  room.start(ids[0]!);
  t += 1;
  room.step();
  const match = room.match;
  if (!match || room.phase !== 'PLAYING') throw new Error('partida não começou');
  const startedAt = t;

  const bots: Bot[] = ids.map((id) => {
    const s = room.snapshotFor(id)!;
    return {
      id,
      color: room.players.get(id)!.color,
      infiltrator: s.self.team === 'infiltrator',
      allies: new Set(s.self.allies),
      seq: 0,
      path: [],
      goal: null,
      lastPos: s.self.pos,
      stuck: 0,
      nextActAt: 0,
      idleUntil: 0,
      lastTasks: s.self.tasks ?? [],
      seen: new Map(),
      visibleBefore: new Set(),
      suspicion: new Map(),
      beaconsSeen: new Set(),
      witnessed: new Set(),
      fixRoll: { kind: null, at: 0, go: false },
      chase: null,
      holding: null,
      beaconTarget: null,
      sabotageAt: null,
      meetingKey: null,
      spoke: false,
      voteAt: null,
      voted: false,
    };
  });

  const stats: Stats = {
    winner: 'timeout',
    reason: 'timeout',
    durationMs: 0,
    meetings: 0,
    reports: 0,
    emergencies: 0,
    ejections: 0,
    correctEjections: 0,
    deactivations: 0,
    sabotages: {},
    restoreFixed: 0,
    taskProgressAtEnd: 0,
  };

  const teamOf = (id: string) => match.teamOf(id);
  const between = (a: number, b: number) => a + rng() * (b - a);

  // ---------- movimento ----------
  const send = (b: Bot, dir: InputDir) => {
    room.pushInput(b.id, ++b.seq, dir);
  };
  /** Anda pelo caminho atual; devolve true quando chegou. */
  const follow = (b: Bot, pos: Vec2): boolean => {
    while (b.path.length > 0 && Math.abs(b.path[0]!.x - pos.x) <= 2 && Math.abs(b.path[0]!.y - pos.y) <= 2) b.path.shift();
    const wp = b.path[0];
    if (!wp) return true;
    const dx = wp.x - pos.x;
    const dy = wp.y - pos.y;
    // Um eixo de cada vez. Se os dois estão desalinhados, corrige primeiro o menor desvio
    // (alinha no centro do tile antes de passar por uma porta estreita).
    const useX = Math.abs(dx) > 2 && (Math.abs(dy) <= 2 || Math.abs(dx) < Math.abs(dy));
    const dir: InputDir = useX ? { x: dx > 0 ? 1 : -1, y: 0 } : { x: 0, y: dy > 0 ? 1 : -1 };
    send(b, dir);
    if (dist(pos, b.lastPos) < 0.5) b.stuck++;
    else b.stuck = 0;
    b.lastPos = pos;
    if (b.stuck > 30) {
      // Preso numa quina: recalcula a partir do tile atual.
      b.path = [];
      b.goal = null;
      b.stuck = 0;
    }
    return false;
  };
  /** Define destino (recalcula só quando o objetivo muda). Devolve true quando chegou. */
  const goTo = (b: Bot, pos: Vec2, goalKey: string, goal: (t: Vec2) => boolean): boolean => {
    if (b.goal !== goalKey) {
      const p = bfs(MAP, tileOf(pos), goal);
      b.goal = goalKey;
      // O primeiro nó é o tile atual: voltar ao centro dele causaria vaivém ao trocar de objetivo.
      b.path = (p ?? []).slice(p && p.length > 1 ? 1 : 0);
    }
    return follow(b, pos);
  };
  const randomTaskPoint = () => {
    const its = MAP.interactables.filter((i) => i.kind === 'task');
    return its[Math.floor(rng() * its.length)]!;
  };

  // ---------- percepção ----------
  const perceive = (b: Bot, s: Snap) => {
    const visibleNow = new Set<string>();
    for (const v of s.visible) {
      if (v.ghost) continue;
      visibleNow.add(v.id);
      b.seen.set(v.id, { t, pos: v.pos });
    }
    if (b.infiltrator) {
      b.visibleBefore = visibleNow;
      return;
    }
    for (const beacon of s.beacons) {
      if (b.beaconsSeen.has(beacon.id)) continue;
      b.beaconsSeen.add(beacon.id);
      const victim = ids.find((id) => room.players.get(id)?.color === beacon.color);
      // Testemunha: a vítima estava à vista no tick anterior; quem está colado no sinalizador agiu.
      if (victim && b.visibleBefore.has(victim)) {
        for (const v of s.visible) {
          if (v.id !== victim && !v.ghost && dist(v.pos, beacon.pos) <= 40) {
            b.witnessed.add(v.id);
            b.suspicion.set(v.id, (b.suspicion.get(v.id) ?? 0) + 10);
          }
        }
      }
      // Evidência fraca: quem esteve perto daquele lugar nos últimos segundos.
      for (const [id, last] of b.seen) {
        if (id === victim || t - last.t > 10_000 || dist(last.pos, beacon.pos) > 96) continue;
        b.suspicion.set(id, (b.suspicion.get(id) ?? 0) + 2);
      }
    }
    b.visibleBefore = visibleNow;
  };

  // ---------- tarefas ----------
  const solveStep = (b: Bot, view: TaskView): TaskAction | null => {
    if (view.status !== 'active') return null;
    if (view.kind === 'symbol-match') return { type: 'press-glyph', glyph: view.target[view.entered]! };
    if (view.kind === 'calibration-order') {
      const order = view.cards.map((c, i) => [c, i] as const).sort((a, b2) => a[0] - b2[0]);
      const next = order[view.picked.length];
      return next ? { type: 'pick-card', index: next[1] } : null;
    }
    for (const param of ['amp', 'freq'] as const) {
      if (view.current[param] !== view.target[param]) return { type: 'tune', param, delta: view.current[param] < view.target[param] ? 1 : -1 };
    }
    return { type: 'lock' };
  };

  // ---------- comportamento por fase ----------
  const crewPlay = (b: Bot, s: Snap) => {
    const pos = s.self.pos;
    if (s.self.tasks) b.lastTasks = s.self.tasks;
    const sab = s.sabotage;
    if (sab?.kind !== 'restore') b.holding = null;

    // Tarefa aberta: resolve no ritmo de uma ação a cada 300–550 ms.
    if (s.self.openTask) {
      const view = tasks.get(b.id);
      if (view && view.taskId === s.self.openTask && t >= b.nextActAt) {
        const a = solveStep(b, view);
        if (a) room.taskAction(b.id, view.taskId, a);
        b.nextActAt = t + between(300, 550);
      }
      // Durante a restauração larga a tarefa (sai de perto e ela é cancelada).
      if (!(sab?.kind === 'restore')) return;
    }

    // 1. Restauração: todos vão a um console livre.
    if (sab?.kind === 'restore') {
      const consoles = MAP.interactables.filter((i) => i.kind === 'console' && i.action === 'restore');
      if (b.holding && sab.held.includes(b.holding)) return; // segurando: fica parado
      b.holding = null;
      const free = consoles.filter((c) => !sab.held.includes(c.id));
      const target = free.sort((a, c) => dist(a.point, pos) - dist(c.point, pos))[0];
      if (!target) return;
      if (goTo(b, pos, `restore:${target.id}`, nearPoint(target.point))) {
        if (room.interact(b.id, target.id).ok) b.holding = target.id;
        else b.goal = null;
      }
      return;
    }

    // 2. Sinalizador à vista: relatar.
    // Um sinalizador visto continua sendo o objetivo mesmo se sair da visão por um instante.
    const seenBeacon = s.beacons[0];
    if (seenBeacon) b.beaconTarget = seenBeacon;
    const beacon = b.beaconTarget && match.beacons.has(b.beaconTarget.id) ? b.beaconTarget : null;
    if (!beacon) b.beaconTarget = null;
    if (beacon) {
      // Perto em linha reta pode ainda estar atrás de uma parede: se falhar, continua andando.
      if (dist(beacon.pos, pos) <= MATCH_CONFIG.reportRange - 6 && room.interact(b.id, beacon.id).ok) {
        stats.reports++;
        return;
      }
      goTo(b, pos, `beacon:${beacon.id}`, (tt) => dist(tileCenter(tt), beacon.pos) <= 20);
      return;
    }

    // 3. Testemunhou e não há corpo à vista: reunião de emergência.
    if (b.witnessed.size > 0 && s.self.emergencyLeft > 0 && [...b.witnessed].some((id) => match.isActive(id))) {
      const btn = MAP.interactables.find((i) => i.id === 'console-meeting')!;
      if (goTo(b, pos, 'emergency', nearPoint(btn.point))) {
        if (room.interact(b.id, btn.id).ok) stats.emergencies++;
        else b.goal = null;
      }
      return;
    }

    // 4. Luzes/comunicação: parte da tripulação vai consertar (rolagem a cada 10 s).
    if (sab) {
      if (b.fixRoll.kind !== sab.kind || t - b.fixRoll.at > 10_000) b.fixRoll = { kind: sab.kind, at: t, go: rng() < 0.35 };
      if (b.fixRoll.go) {
        const fix = MAP.interactables.find((i) => i.kind === 'console' && i.action === (sab.kind === 'lights' ? 'fix-lights' : 'fix-comms'))!;
        if (goTo(b, pos, `fix:${fix.id}`, nearPoint(fix.point))) room.interact(b.id, fix.id);
        return;
      }
    } else b.fixRoll = { kind: null, at: 0, go: false };

    // 5. Tarefas pendentes (a mais próxima em linha reta).
    const pending = b.lastTasks.filter((x) => !x.done);
    if (pending.length > 0) {
      const its = pending
        .map((x) => MAP.interactables.find((i) => i.id === x.id)!)
        .sort((a, c) => dist(a.point, pos) - dist(c.point, pos));
      const it = its[0]!;
      if (goTo(b, pos, `task:${it.id}`, nearPoint(it.point))) {
        if (t < b.idleUntil) return;
        const r = room.interact(b.id, it.id);
        if (!r.ok) {
          b.goal = null;
          b.idleUntil = t + 500;
        } else b.nextActAt = t + between(400, 800);
      }
      return;
    }

    // 6. Sem tarefas: circula pela estação.
    wander(b, pos);
  };

  const wander = (b: Bot, pos: Vec2) => {
    if (t < b.idleUntil) return;
    if (!b.goal?.startsWith('wander:')) {
      const it = randomTaskPoint();
      b.goal = null;
      goTo(b, pos, `wander:${it.id}:${t}`, nearPoint(it.point, 30));
      return;
    }
    if (follow(b, pos)) {
      b.goal = null;
      b.idleUntil = t + between(1_500, 4_000); // "finge" uma tarefa ou olha em volta
    }
  };

  const infiltratorPlay = (b: Bot, s: Snap) => {
    const pos = s.self.pos;
    const others = s.visible.filter((v) => !v.ghost && !b.allies.has(v.id));
    const ready = (s.self.deactivateReadyAt ?? Infinity) <= t;

    // Sabotagem: espera um intervalo aleatório depois de liberada e só um infiltrado dispara.
    if (!s.sabotage && (s.self.sabotageReadyAt ?? Infinity) <= t) {
      if (b.sabotageAt === null) b.sabotageAt = t + between(0, 20_000);
      else if (t >= b.sabotageAt) {
        const r = rng();
        const kind: SabotageKind = r < 0.35 ? 'restore' : r < 0.75 ? 'lights' : 'comms';
        if (room.sabotage(b.id, kind).ok) stats.sabotages[kind] = (stats.sabotages[kind] ?? 0) + 1;
        b.sabotageAt = null;
      }
    }

    // Desativa sem testemunhas à vista; com testemunha, às vezes arrisca (erro humano).
    const inRange = others.find((v) => dist(v.pos, pos) <= MATCH_CONFIG.deactivateRange - 2);
    if (ready && inRange && (others.length === 1 || (others.length === 2 && rng() < RISKY_KILL_PER_TICK))) {
      const victim = inRange;
      {
        if (room.deactivate(b.id, victim.id).ok) {
          stats.deactivations++;
          b.chase = null;
          b.goal = null;
          b.idleUntil = 0;
          return;
        }
      }
    }
    // Persegue um tripulante isolado (desiste depois de 8 s ou se aparecer mais gente).
    if (ready && others.length === 1) {
      const target = others[0]!;
      if (!b.chase || b.chase.id !== target.id) b.chase = { id: target.id, since: t };
      if (t - b.chase.since < 8_000) {
        const tt = tileOf(target.pos);
        goTo(b, pos, `chase:${target.id}:${tt.x},${tt.y}`, (x) => x.x === tt.x && x.y === tt.y);
        return;
      }
    } else b.chase = null;

    wander(b, pos);
  };

  // ---------- reunião ----------
  const meetingTurn = (b: Bot) => {
    const m = meetings.get(b.id);
    if (!m || !match.isActive(b.id)) return;
    const mk = `${m.callerId}:${stats.meetings}`;
    if (b.meetingKey !== mk) {
      b.meetingKey = mk;
      b.spoke = false;
      b.voted = false;
      b.voteAt = null;
    }
    // Discussão: testemunhas e suspeitas fortes acusam; infiltrado acusado devolve a acusação.
    if (!b.spoke && room.phase === 'MEETING') {
      b.spoke = true;
      if (!b.infiltrator) {
        const top = topSuspect(b);
        if (top && top[1] >= 2) room.phrase(b.id, 'suspicious', top[0]);
        else room.phrase(b.id, 'doing-task');
      }
    }
    if (room.phase === 'MEETING' && b.infiltrator) {
      const accusers = m.lines.filter((l) => l.phraseId === 'suspicious' && l.about === b.id).map((l) => l.from);
      const answered = m.lines.some((l) => l.from === b.id && l.phraseId === 'suspicious');
      if (!answered) {
        if (accusers.length > 0) room.phrase(b.id, 'suspicious', accusers[0]);
        else if (rng() < 0.01) {
          // Acusação falsa ocasional contra um tripulante ativo.
          const crew = ids.filter((id) => match.isActive(id) && !b.allies.has(id) && id !== b.id);
          const pick = crew[Math.floor(rng() * crew.length)];
          if (pick) room.phrase(b.id, 'suspicious', pick);
        }
      }
    }
    // Tripulante acusado injustamente responde.
    if (room.phase === 'MEETING' && !b.infiltrator) {
      for (const l of m.lines) {
        if (l.phraseId === 'suspicious' && l.about === b.id && !m.lines.some((x) => x.from === b.id && x.about === l.from)) {
          b.suspicion.set(l.from, (b.suspicion.get(l.from) ?? 0) + 6);
          room.phrase(b.id, 'suspicious', l.from);
        }
      }
    }
    if (room.phase !== 'VOTING' || b.voted) return;
    if (b.voteAt === null) b.voteAt = t + between(1_000, 12_000);
    if (t < b.voteAt) return;
    b.voted = true;
    room.vote(b.id, decideVote(b, m));
  };

  const topSuspect = (b: Bot): [string, number] | null => {
    let best: [string, number] | null = null;
    for (const [id, v] of b.suspicion) if (match.isActive(id) && id !== b.id && (!best || v > best[1])) best = [id, v];
    return best;
  };

  /** Peso das acusações: forte se ninguém contestou, fraco se o acusado devolveu. */
  const accusationScores = (m: MeetingView, self: string) => {
    const score = new Map<string, number>();
    const acc = m.lines.filter((l) => l.phraseId === 'suspicious' && l.about);
    for (const l of acc) {
      if (l.from === self) continue;
      const contested = acc.some((x) => x.from === l.about && x.about === l.from);
      score.set(l.about!, (score.get(l.about!) ?? 0) + (contested ? 1 : 3));
    }
    return score;
  };

  const decideVote = (b: Bot, m: MeetingView): string | 'skip' => {
    const active = (id: string) => match.isActive(id) && id !== b.id;
    if (b.infiltrator) {
      // Vota em quem a tripulação mais acusa (desde que não seja aliado); senão pula.
      const sc = accusationScores(m, b.id);
      const best = [...sc].filter(([id]) => active(id) && !b.allies.has(id)).sort((a, c) => c[1] - a[1])[0];
      return best && best[1] >= 3 ? best[0] : 'skip';
    }
    const sc = accusationScores(m, b.id);
    for (const [id, v] of b.suspicion) sc.set(id, (sc.get(id) ?? 0) + v);
    const best = [...sc].filter(([id]) => active(id)).sort((a, c) => c[1] - a[1])[0];
    return best && best[1] >= 3 ? best[0] : 'skip';
  };

  // ---------- laço principal ----------
  let lastPhase: string = room.phase;
  let lastSabotage: string | null = null;
  while (t - startedAt < MAX_MATCH_MS) {
    const phase = room.phase as string;
    if (phase === 'FINISHED') break;
    if (phase === 'MEETING' && lastPhase === 'PLAYING') {
      stats.meetings++;
      for (const b of bots) {
        b.path = [];
        b.goal = null;
        b.chase = null;
        b.beaconTarget = null;
        b.idleUntil = 0;
        b.sabotageAt = null;
      }
    }
    if (phase === 'PLAYING' && lastPhase === 'RESOLUTION') {
      // Suspeitas antigas perdem força depois de cada reunião.
      for (const b of bots) for (const [id, v] of b.suspicion) b.suspicion.set(id, v * 0.5);
    }
    const sabNow = match.sabotage?.kind ?? null;
    if (lastSabotage === 'restore' && sabNow === null && phase === 'PLAYING') stats.restoreFixed++;
    lastSabotage = sabNow;
    lastPhase = room.phase;

    for (const b of bots) {
      if (!match.isActive(b.id)) continue;
      if (phase === 'PLAYING') {
        const s = room.snapshotFor(b.id)!;
        perceive(b, s);
        if (b.infiltrator) infiltratorPlay(b, s);
        else crewPlay(b, s);
      } else if (phase === 'MEETING' || phase === 'VOTING') meetingTurn(b);
    }
    const before = room.meeting?.outcome ?? null;
    t += TICK_MS;
    room.step();
    const after = room.meeting?.outcome ?? null;
    if (!before && after && process.env.BOT_DEBUG) console.error("vote", after.kind, after.votes.map((v) => (v.target === "skip" ? "skip" : teamOf(v.target))).join(","), "reason", room.meeting?.reason);
    if (!before && after?.ejectedId) {
      stats.ejections++;
      if (teamOf(after.ejectedId) === 'infiltrator') stats.correctEjections++;
    }
  }

  if (!room.result && process.env.BOT_DEBUG) {
    for (const b of bots) {
      const s = room.snapshotFor(b.id)!;
      console.error("timeout", room.phase, JSON.stringify(room.meeting?.outcome ?? null), match.crewProgress(), b.infiltrator ? "inf" : "crew", match.isActive(b.id), JSON.stringify(s.self.pos), b.goal, b.path.length, s.self.openTask, JSON.stringify(s.self.tasks?.filter((x) => !x.done).map((x) => x.id)), JSON.stringify(s.sabotage), JSON.stringify(tasks.get(b.id)));
    }
  }
  stats.durationMs = t - startedAt;
  stats.taskProgressAtEnd = match.crewProgress();
  if (room.result) {
    stats.winner = room.result.winner;
    stats.reason = room.result.reason;
  }
  return stats;
}

// ---------------------------------------------------------------------------
// Execução em lote e relatório
// ---------------------------------------------------------------------------

function parseArgs(argv: string[]) {
  const get = (name: string, def: string) => {
    const i = argv.indexOf(`--${name}`);
    return i >= 0 && argv[i + 1] ? argv[i + 1]! : def;
  };
  const [lo, hi] = get('players', '4-10').split('-').map(Number);
  return {
    games: Number(get('games', '100')),
    minPlayers: lo!,
    maxPlayers: hi ?? lo!,
    seed: Number(get('seed', '1')),
    variants: get('variant', 'base').split(','),
    json: argv.includes('--json'),
  };
}

const pct = (n: number, d: number) => (d === 0 ? '—' : `${Math.round((100 * n) / d)}%`);
const avg = (xs: number[]) => (xs.length === 0 ? 0 : xs.reduce((a, b) => a + b, 0) / xs.length);

function main() {
  const args = parseArgs(process.argv.slice(2));
  const rows: Record<string, unknown>[] = [];
  for (const variant of args.variants) {
    const rules = VARIANTS[variant];
    if (!rules) throw new Error(`variação desconhecida: ${variant} (${Object.keys(VARIANTS).join(', ')})`);
    console.log(`\n## ${variant} ${JSON.stringify(rules)}`);
    console.log('jog | partidas | trip. vence | tarefas | sem inf. | paridade | sabotagem | tempo esg. | duração média | reuniões | desativações | expulsões certas | restaurações consertadas');
    for (let n = args.minPlayers; n <= args.maxPlayers; n++) {
      const results: Stats[] = [];
      for (let g = 0; g < args.games; g++) results.push(runMatch(n, rules, args.seed * 100_000 + n * 1_000 + g));
      const by = (r: string) => results.filter((x) => x.reason === r).length;
      const crew = results.filter((x) => x.winner === 'crew').length;
      const ej = results.reduce((a, x) => a + x.ejections, 0);
      const ok = results.reduce((a, x) => a + x.correctEjections, 0);
      const row = {
        variant,
        players: n,
        games: results.length,
        crewWinRate: crew / results.length,
        reasons: { tasks: by('tasks'), 'no-infiltrators': by('no-infiltrators'), parity: by('parity'), sabotage: by('sabotage'), timeout: by('timeout') },
        avgDurationS: avg(results.map((x) => x.durationMs / 1000)),
        avgMeetings: avg(results.map((x) => x.meetings)),
        avgDeactivations: avg(results.map((x) => x.deactivations)),
        ejections: ej,
        correctEjections: ok,
        restoreStarted: results.reduce((a, x) => a + (x.sabotages.restore ?? 0), 0),
        restoreFixed: results.reduce((a, x) => a + x.restoreFixed, 0),
      };
      rows.push(row);
      const r = row.reasons;
      console.log(
        [
          n,
          results.length,
          pct(crew, results.length),
          pct(r.tasks, results.length),
          pct(r['no-infiltrators'], results.length),
          pct(r.parity, results.length),
          pct(r.sabotage, results.length),
          pct(r.timeout, results.length),
          `${Math.round(row.avgDurationS)} s`,
          row.avgMeetings.toFixed(1),
          row.avgDeactivations.toFixed(1),
          `${ok}/${ej} (${pct(ok, ej)})`,
          `${row.restoreFixed}/${row.restoreStarted}`,
        ].join(' | '),
      );
    }
  }
  if (args.json) console.log(JSON.stringify(rows, null, 2));
}

main();
