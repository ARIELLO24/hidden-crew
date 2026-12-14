import { useEffect, useState } from 'react';
import { PLAYER_COLORS } from '@hidden-crew/shared';
import type { OnlineSession, OnlineState } from '../network/OnlineSession';
import { Emblem } from './Emblem';

interface Props {
  session: OnlineSession;
  state: OnlineState;
  onLeave: () => void;
}

function useCountdown(session: OnlineSession, endsAt: number | null): number | null {
  const [, force] = useState(0);
  useEffect(() => {
    if (endsAt === null) return;
    const t = window.setInterval(() => force((n) => n + 1), 200);
    return () => window.clearInterval(t);
  }, [endsAt]);
  return endsAt === null ? null : Math.max(0, Math.ceil((endsAt - session.serverNow()) / 1000));
}

/** Painel lateral da sala: código, jogadores, cor, pronto, iniciar e sair. */
export function LobbyPanel({ session, state, onLeave }: Props) {
  const lobby = state.lobby;
  const [copied, setCopied] = useState(false);
  const seconds = useCountdown(session, lobby?.phase === 'COUNTDOWN' ? lobby.phaseEndsAt : null);
  if (!lobby) return null;

  const me = lobby.players.find((p) => p.id === state.playerId);
  const isHost = lobby.hostId === state.playerId;
  const connected = lobby.players.filter((p) => p.connected);
  const enough = connected.length >= lobby.minPlayers;
  const allReady = connected.every((p) => p.ready);
  const inLobby = lobby.phase === 'LOBBY' || lobby.phase === 'COUNTDOWN';
  const takenBy = new Map(lobby.players.map((p) => [p.color, p.id]));

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(lobby.code);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const startHint = !enough
    ? `Faltam ${lobby.minPlayers - connected.length} jogador(es) para iniciar (mínimo ${lobby.minPlayers}).`
    : !allReady
      ? 'Aguardando todos marcarem “pronto”.'
      : isHost
        ? 'Todos prontos.'
        : 'Todos prontos. O anfitrião pode iniciar.';

  return (
    <aside className="lobby" aria-label="Sala">
      <section className="lobby__code">
        <span className="hud__label">Código da sala</span>
        <div className="lobby__code-row">
          <strong data-testid="room-code" aria-label={`Código ${lobby.code.split('').join(' ')}`}>
            {lobby.code}
          </strong>
          <button type="button" className="btn btn--ghost btn--small" onClick={copy}>
            {copied ? 'Copiado' : 'Copiar'}
          </button>
        </div>
      </section>

      <section aria-labelledby="players-h">
        <h2 id="players-h" className="hud__label">
          Tripulação {lobby.players.length}/{lobby.maxPlayers}
        </h2>
        <ul className="lobby__players" data-testid="lobby-players">
          {lobby.players.map((p) => (
            <li key={p.id} className={p.connected ? '' : 'is-offline'} data-player={p.name}>
              <Emblem color={p.color} />
              <span className="lobby__name">
                {p.name}
                {p.id === state.playerId && <span className="lobby__you"> (você)</span>}
              </span>
              <span className="lobby__tags">
                {p.id === lobby.hostId && <span className="tag">anfitrião</span>}
                {!p.connected ? (
                  <span className="tag tag--warn">reconectando</span>
                ) : inLobby ? (
                  <span className={`tag${p.ready ? ' tag--ok' : ''}`}>{p.ready ? 'pronto' : 'aguardando'}</span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      </section>

      {inLobby && me && (
        <>
          <section aria-labelledby="color-h">
            <h2 id="color-h" className="hud__label">
              Sua cor
            </h2>
            <div className="lobby__colors" role="group" aria-labelledby="color-h">
              {PLAYER_COLORS.map((c) => {
                const owner = takenBy.get(c.id);
                const mine = owner === me.id;
                return (
                  <button
                    key={c.id}
                    type="button"
                    className={`swatch${mine ? ' is-selected' : ''}`}
                    aria-pressed={mine}
                    aria-label={`${c.label}${owner && !mine ? ' (em uso)' : ''}`}
                    title={c.label}
                    disabled={(!!owner && !mine) || lobby.phase !== 'LOBBY'}
                    onClick={() => session.setColor(c.id)}
                  >
                    <Emblem color={c.id} size={26} />
                  </button>
                );
              })}
            </div>
          </section>

          <section className="lobby__actions">
            <button
              type="button"
              className={`btn${me.ready ? '' : ' btn--primary'}`}
              aria-pressed={me.ready}
              onClick={() => session.setReady(!me.ready)}
            >
              {me.ready ? 'Cancelar pronto' : 'Estou pronto'}
            </button>
            {isHost && lobby.phase === 'LOBBY' && (
              <button type="button" className="btn btn--primary" disabled={!enough || !allReady} onClick={() => session.startMatch()}>
                Iniciar partida
              </button>
            )}
            <p className="lobby__hint" role="status" aria-live="polite">
              {lobby.phase === 'COUNTDOWN' ? `A partida começa em ${seconds ?? '…'}…` : startHint}
            </p>
          </section>
        </>
      )}

      {lobby.phase === 'PLAYING' && (
        <section className="lobby__actions">
          <p className="lobby__hint" role="status">
            Partida em andamento. Papéis, tarefas e reuniões online chegam nas próximas etapas.
          </p>
          {isHost && (
            <button type="button" className="btn" onClick={() => session.returnToLobby()}>
              Encerrar partida
            </button>
          )}
        </section>
      )}

      <footer className="lobby__footer">
        <span className="lobby__net">{state.rttMs !== null ? `latência ${state.rttMs} ms` : 'medindo latência…'}</span>
        <button type="button" className="btn btn--ghost btn--small" onClick={onLeave}>
          Sair da sala
        </button>
      </footer>
    </aside>
  );
}
