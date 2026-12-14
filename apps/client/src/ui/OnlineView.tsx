import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { PlayerColorId } from '@hidden-crew/shared';
import { createGame } from '../game/createGame';
import type { WorldNet } from '../game/scenes/StationScene';
import { OnlineSession, type JoinIntent, type OnlineState } from '../network/OnlineSession';
import { EventBus, type GameEvents } from '../state/bus';
import { LobbyPanel } from './LobbyPanel';

const IDLE_STATE: OnlineState = {
  status: 'connecting',
  code: null,
  playerId: null,
  lobby: null,
  fatal: null,
  notice: null,
  rttMs: null,
};
const noopSubscribe = () => () => undefined;

interface Props {
  intent: JoinIntent;
  /** Sai da tela; com erro quando a sessão falhou. */
  onExit: (error?: string) => void;
}

export function OnlineView({ intent, onExit }: Props) {
  const [session, setSession] = useState<OnlineSession | null>(null);
  const state = useSyncExternalStore(session?.subscribe ?? noopSubscribe, session?.getState ?? (() => IDLE_STATE));
  const hostRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<string | null>(null);
  const [hint, setHint] = useState<GameEvents['world:hint']>(null);
  const [dismissedAt, setDismissedAt] = useState(0);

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

  // O jogo nasce quando a sala está pronta e vive enquanto durar a sessão (inclusive reconectando).
  useEffect(() => {
    if (!canCreateGame || !session || !hostRef.current) return;
    const bus = new EventBus<GameEvents>();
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
    // Painel lateral (desktop, > 860 px) cobre ~356 px à direita do mundo.
    const emitInset = () => bus.emit('ui:inset', { right: window.innerWidth > 860 ? 356 : 0 });
    const offs = [
      bus.on('world:room', ({ roomName }) => setRoom(roomName)),
      bus.on('world:hint', setHint),
      bus.on('world:ready', emitInset),
    ];
    window.addEventListener('resize', emitInset);
    return () => {
      window.removeEventListener('resize', emitInset);
      offs.forEach((o) => o());
      bus.clear();
      game.destroy(true);
    };
    // A cor inicial só importa na criação; trocas de cor chegam pelo WorldNet.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canCreateGame, session]);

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

  return (
    <div className="training online">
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

      {inRoom && (
        <>
          <div className="hud" aria-hidden="false">
            <div className="hud__room" data-testid="hud-room">
              <span className="hud__label">Local</span>
              <strong>{room ?? 'Corredor'}</strong>
            </div>
            {hint && (
              <div className="hud__hint is-offline" role="status">
                Terminal offline · {hint.title} (tarefas online na etapa 4)
              </div>
            )}
            <p className="hud__controls">WASD/setas mover · painel à direita para a sala</p>
          </div>
          {session && <LobbyPanel session={session} state={state} onLeave={leave} />}
        </>
      )}

      {state.status === 'reconnecting' && (
        <p className="banner banner--warn" role="status" data-testid="reconnecting">
          Conexão perdida. Reconectando…
        </p>
      )}
      {notice && (
        <p className="banner" role="status">
          {notice.message}
        </p>
      )}
    </div>
  );
}
