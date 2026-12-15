import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { PlayerColorId } from '@hidden-crew/shared';
import { matchCue } from '../audio/cues';
import { play } from '../audio/sfx';
import { createGame } from '../game/createGame';
import { taskInfo } from '../game/content';
import type { WorldNet } from '../game/scenes/StationScene';
import { OnlineSession, type JoinIntent, type OnlineState } from '../network/OnlineSession';
import { EventBus, type GameBus, type GameEvents } from '../state/bus';
import { useSettings } from '../state/settings';
import { Dialog } from './Dialog';
import { LobbyPanel } from './LobbyPanel';
import { GameHud } from './online/GameHud';
import { MeetingOverlay } from './online/MeetingOverlay';
import { ResultOverlay } from './online/ResultOverlay';
import { TaskPanel } from './tasks/TaskPanel';
import { TouchControls } from './touch/TouchControls';
import { useTouchControls } from './touch/useTouchControls';

const IDLE_STATE: OnlineState = {
  status: 'connecting',
  code: null,
  playerId: null,
  lobby: null,
  fatal: null,
  notice: null,
  rttMs: null,
  game: null,
  task: null,
  meeting: null,
  result: null,
};
const noopSubscribe = () => () => undefined;
/** Painel lateral do lobby (desktop, > 860 px) cobre ~356 px à direita do mundo. */
const LOBBY_INSET = 356;

interface Props {
  intent: JoinIntent;
  /** Sai da tela; com erro quando a sessão falhou. */
  onExit: (error?: string) => void;
}

export function OnlineView({ intent, onExit }: Props) {
  const [session, setSession] = useState<OnlineSession | null>(null);
  const state = useSyncExternalStore(session?.subscribe ?? noopSubscribe, session?.getState ?? (() => IDLE_STATE));
  const settings = useSettings();
  const touch = useTouchControls();
  const hostRef = useRef<HTMLDivElement>(null);
  const busRef = useRef<GameBus | null>(null);
  const [room, setRoom] = useState<string | null>(null);
  const [hint, setHint] = useState<GameEvents['world:hint']>(null);
  const [target, setTarget] = useState<GameEvents['world:target']>(null);
  const [dismissedAt, setDismissedAt] = useState(0);
  const [menuOpen, setMenuOpen] = useState(false);
  const [revealFor, setRevealFor] = useState<string | null>(null);

  // Uma sessão por montagem. O início é adiado um tique para o StrictMode não abrir duas conexões.
  useEffect(() => {
    const s = new OnlineSession(intent);
    const t = window.setTimeout(() => {
      s.start();
      setSession(s);
    }, 0);
    return () => {
      window.clearTimeout(t);
      s.dispose();
    };
  }, [intent]);

  const myColor = state.lobby?.players.find((p) => p.id === state.playerId)?.color ?? null;
  const inRoom = state.status === 'in-room' || state.status === 'reconnecting';
  const canCreateGame = !!session && inRoom && !!myColor;
  const phase = state.lobby?.phase ?? 'LOBBY';
  const inLobby = phase === 'LOBBY' || phase === 'COUNTDOWN';

  // O jogo nasce quando a sala está pronta e vive enquanto durar a sessão (inclusive reconectando).
  useEffect(() => {
    if (!canCreateGame || !session || !hostRef.current) return;
    const bus = new EventBus<GameEvents>();
    busRef.current = bus;
    const net: WorldNet = {
      onSnapshot: (cb) => session.onSnapshot(cb),
      sendInput: (seq, dir) => session.sendInput(seq, dir),
      selfColor: () => {
        const st = session.getState();
        return st.lobby?.players.find((p) => p.id === st.playerId)?.color ?? null;
      },
      isLive: () => session.connected,
    };
    const game = createGame(hostRef.current, bus, myColor as PlayerColorId, net);
    const offs = [
      bus.on('world:room', ({ roomName }) => setRoom(roomName)),
      bus.on('world:hint', setHint),
      bus.on('world:target', setTarget),
      bus.on('world:interact', ({ targetId }) => session.interact(targetId)),
      bus.on('world:deactivate', ({ targetId }) => session.deactivate(targetId)),
    ];
    return () => {
      offs.forEach((o) => o());
      bus.clear();
      if (busRef.current === bus) busRef.current = null;
      game.destroy(true);
    };
    // A cor inicial só importa na criação; trocas de cor chegam pelo WorldNet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canCreateGame, session]);

  // No lobby o painel da sala ocupa a direita; em jogo a tela toda é do mundo.
  useEffect(() => {
    const emitInset = () => busRef.current?.emit('ui:inset', { right: inLobby && window.innerWidth > 860 ? LOBBY_INSET : 0 });
    emitInset();
    const offReady = busRef.current?.on('world:ready', emitInset);
    window.addEventListener('resize', emitInset);
    return () => {
      offReady?.();
      window.removeEventListener('resize', emitInset);
    };
  }, [inLobby, canCreateGame]);

  // Sons da partida a partir das mudanças de estado.
  const cueRef = useRef(state);
  useEffect(() => {
    const cue = matchCue(cueRef.current, state);
    if (cue) play(cue);
    cueRef.current = state;
  }, [state]);

  const task = state.task;
  const modal = !!task || menuOpen || !!state.meeting || (phase === 'FINISHED' && !!state.result);
  // Painéis abertos travam o movimento e liberam o teclado para o DOM.
  useEffect(() => {
    busRef.current?.emit('ui:input-lock', { locked: modal });
  }, [modal, canCreateGame]);

  // Papel revelado por alguns segundos no começo de cada partida.
  const team = state.game?.team ?? null;
  const matchKey = team && phase === 'PLAYING' ? `${state.code}:${team}` : null;
  const [seenMatch, setSeenMatch] = useState<string | null>(null);
  if (matchKey && matchKey !== seenMatch) {
    setSeenMatch(matchKey);
    setRevealFor(matchKey);
  }
  if (!team && seenMatch) setSeenMatch(null);
  useEffect(() => {
    if (!revealFor) return;
    const t = window.setTimeout(() => setRevealFor(null), 4000);
    return () => window.clearTimeout(t);
  }, [revealFor]);

  // Tarefa concluída fecha sozinha depois da confirmação.
  const taskDone = task?.status === 'completed';
  useEffect(() => {
    if (!taskDone || !session) return;
    const t = window.setTimeout(() => session.clearTask(), settings.reducedMotion ? 400 : 900);
    return () => window.clearTimeout(t);
  }, [taskDone, session, settings.reducedMotion]);

  const cancelTask = useCallback(() => {
    if (!task || !session) return;
    if (task.status === 'active') session.taskAction(task.taskId, { type: 'cancel' });
    session.clearTask();
  }, [task, session]);

  // Esc: fecha a tarefa; senão abre/fecha o menu da partida.
  useEffect(() => {
    if (inLobby || !inRoom) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (task) cancelTask();
      else if (!state.meeting && !state.result) setMenuOpen((o) => !o);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [inLobby, inRoom, task, cancelTask, state.meeting, state.result]);

  // Avisos não fatais somem sozinhos após 4 s.
  const notice = state.notice && state.notice.at > dismissedAt ? state.notice : null;
  useEffect(() => {
    if (!notice) return;
    const t = window.setTimeout(() => setDismissedAt(notice.at), 4000);
    return () => window.clearTimeout(t);
  }, [notice]);

  useEffect(() => {
    if (state.status === 'left') onExit();
  }, [state.status, onExit]);

  // Recusa ao criar/entrar (código errado, sala cheia, nome em uso…): volta direto ao formulário com o erro.
  const refusedAtEntry = state.status === 'failed' && state.code === null && intent.kind !== 'resume';
  useEffect(() => {
    if (refusedAtEntry) onExit(state.fatal ?? undefined);
  }, [refusedAtEntry, state.fatal, onExit]);

  const leave = useCallback(() => {
    void session?.leave();
  }, [session]);

  const isHost = state.lobby?.hostId === state.playerId;
  const allies = (state.game?.allies ?? []).map((id) => state.lobby?.players.find((p) => p.id === id)?.name ?? '?');

  return (
    <div className={`training online${touch ? ' has-touch' : ''}`}>
      <div ref={hostRef} className="training__canvas" data-testid="game-host" role="application" aria-label="Estação Ferrugem-7 (online)" />

      {state.status === 'connecting' && (
        <p className="training__loading" role="status">
          Conectando à estação…
        </p>
      )}

      {state.status === 'failed' && !refusedAtEntry && (
        <div className="dialog-backdrop">
          <div className="dialog" role="alertdialog" aria-labelledby="fail-h" aria-describedby="fail-d" data-testid="online-failed">
            <h2 id="fail-h">Conexão encerrada</h2>
            <p id="fail-d" className="dialog__desc">
              {state.fatal ?? 'A conexão com o servidor falhou.'}
            </p>
            <div className="dialog__actions">
              <button type="button" className="btn btn--primary" autoFocus onClick={() => onExit(state.fatal ?? undefined)}>
                Voltar ao menu
              </button>
            </div>
          </div>
        </div>
      )}

      {inRoom && inLobby && (
        <>
          <div className="hud">
            <div className="hud__room" data-testid="hud-room">
              <span className="hud__label">Local</span>
              <strong>{room ?? 'Corredor'}</strong>
            </div>
            {!touch && <p className="hud__controls">WASD/setas mover · painel à direita para a sala</p>}
          </div>
          {session && <LobbyPanel session={session} state={state} onLeave={leave} />}
        </>
      )}

      {inRoom && !inLobby && session && state.game?.team && (
        <>
          <GameHud
            session={session}
            state={state}
            game={state.game}
            room={room}
            hint={hint}
            target={target}
            interactKey={settings.interactKey}
            hidden={modal}
            touch={touch}
          />
          <div className="room-tag" aria-label="Sala">
            <span>Sala {state.lobby?.code}</span>
            <span>{state.rttMs !== null ? `${state.rttMs} ms` : '…'}</span>
            <button type="button" className="btn btn--ghost btn--small" onClick={() => setMenuOpen(true)}>
              Menu {!touch && <kbd>Esc</kbd>}
            </button>
          </div>
        </>
      )}

      {touch && inRoom && !modal && (inLobby || (session && state.game?.team)) && (
        <TouchControls
          hint={hint}
          onDir={(dir) => busRef.current?.emit('ui:touch-dir', dir)}
          onUse={() => busRef.current?.emit('ui:interact', {})}
          showUse={!inLobby}
        />
      )}

      {revealFor && team && !state.meeting && (
        <div className={`role-reveal role-reveal--${team}`} role="status" data-testid="role-reveal">
          <p className="hud__label">Seu papel nesta partida</p>
          <strong>{team === 'infiltrator' ? 'Infiltrado' : 'Tripulação'}</strong>
          <span>
            {team === 'infiltrator'
              ? `Desative a tripulação e sabote a estação sem ser descoberto.${allies.length ? ` Aliados: ${allies.join(', ')}.` : ''}`
              : 'Complete suas tarefas e descubra quem não é da tripulação.'}
          </span>
        </div>
      )}

      {task && session && phase === 'PLAYING' && (
        <Dialog title={taskInfo(task.kind).title} description={taskInfo(task.kind).description} onClose={cancelTask} testId="task-dialog">
          <TaskPanel view={task} reducedMotion={settings.reducedMotion} onAction={(a) => session.taskAction(task.taskId, a)} />
        </Dialog>
      )}

      {session && state.meeting && <MeetingOverlay session={session} state={state} />}
      {session && phase === 'FINISHED' && <ResultOverlay session={session} state={state} onLeave={leave} />}

      {menuOpen && !task && (
        <Dialog title="Menu da partida" onClose={() => setMenuOpen(false)} testId="game-menu">
          <div className="dialog__actions">
            <button type="button" className="btn btn--primary" autoFocus onClick={() => setMenuOpen(false)}>
              Continuar
            </button>
            {isHost && (
              <button
                type="button"
                className="btn"
                onClick={() => {
                  setMenuOpen(false);
                  session?.returnToLobby();
                }}
              >
                Encerrar partida para todos
              </button>
            )}
            <button type="button" className="btn" onClick={leave}>
              Sair da sala
            </button>
          </div>
        </Dialog>
      )}

      {state.status === 'reconnecting' && (
        <p className="banner banner--warn" role="status" data-testid="reconnecting">
          Conexão perdida. Reconectando…
        </p>
      )}
      {notice && (
        <p className="banner" role="status" data-testid="notice">
          {notice.message}
        </p>
      )}
    </div>
  );
}
