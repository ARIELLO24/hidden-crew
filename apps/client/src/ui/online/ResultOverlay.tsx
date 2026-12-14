import type { OnlineSession, OnlineState } from '../../network/OnlineSession';
import { Emblem } from '../Emblem';
import { END_REASON_TEXT, TEAM_TEXT } from '../labels';

interface Props {
  session: OnlineSession;
  state: OnlineState;
  onLeave: () => void;
}

/** Fim da partida: vencedor, motivo e papéis revelados. O anfitrião pede revanche ou volta ao lobby. */
export function ResultOverlay({ session, state, onLeave }: Props) {
  const r = state.result;
  if (!r || !state.lobby) return null;
  const isHost = state.lobby.hostId === state.playerId;
  const myTeam = r.roles.find((x) => x.id === state.playerId)?.team;
  const won = myTeam === r.winner;

  return (
    <div className="dialog-backdrop">
      <section className={`dialog result result--${r.winner}`} role="dialog" aria-modal="true" aria-labelledby="result-h" data-testid="match-result">
        <p className="hud__label">{myTeam ? (won ? 'Vitória' : 'Derrota') : 'Fim de partida'}</p>
        <h2 id="result-h">Vitória {r.winner === 'crew' ? 'da tripulação' : 'dos infiltrados'}</h2>
        <p className="dialog__desc">{END_REASON_TEXT[r.reason]}</p>
        <ul className="result__roles" aria-label="Papéis">
          {r.roles.map((x) => (
            <li key={x.id}>
              <Emblem color={x.color} />
              <span>
                {x.name}
                {x.id === state.playerId && <span className="lobby__you"> (você)</span>}
              </span>
              <span className={`tag${x.team === 'infiltrator' ? ' tag--warn' : ''}`}>{TEAM_TEXT[x.team]}</span>
              {x.left ? (
                <span className="tag">saiu</span>
              ) : x.ejected ? (
                <span className="tag">retirado na votação</span>
              ) : (
                !x.active && <span className="tag">desativado</span>
              )}
            </li>
          ))}
        </ul>
        <div className="dialog__actions">
          {isHost ? (
            <>
              <button type="button" className="btn btn--primary" autoFocus onClick={() => session.rematch()}>
                Revanche
              </button>
              <button type="button" className="btn" onClick={() => session.returnToLobby()}>
                Voltar ao lobby
              </button>
            </>
          ) : (
            <p className="hud__note" role="status">
              Aguardando o anfitrião escolher revanche ou voltar ao lobby…
            </p>
          )}
          <button type="button" className="btn" onClick={onLeave}>
            Sair da sala
          </button>
        </div>
      </section>
    </div>
  );
}
