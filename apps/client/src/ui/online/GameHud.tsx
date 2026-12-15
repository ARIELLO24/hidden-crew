import { SABOTAGE_KINDS, type SabotageKind } from '@hidden-crew/shared';
import { STATION, taskInfo } from '../../game/content';
import type { GameEvents } from '../../state/bus';
import { keyLabel } from '../../state/settings';
import type { GameHud as Hud, OnlineSession, OnlineState } from '../../network/OnlineSession';
import { SABOTAGE_INFO } from '../labels';
import { secondsLeft, useServerClock } from './useServerClock';

interface Props {
  session: OnlineSession;
  state: OnlineState;
  game: Hud;
  room: string | null;
  hint: GameEvents['world:hint'];
  target: GameEvents['world:target'];
  interactKey: string;
  hidden: boolean;
  /** Controles de toque ativos: sem dicas de teclado. */
  touch?: boolean;
}

const roomName = (id: string) => STATION.rooms.find((r) => r.id === id)?.name ?? id;

/** HUD da partida online: papel, tarefas, alerta de sabotagem, dica de interação e ações de infiltrado. */
export function GameHud({ session, state, game, room, hint, target, interactKey, hidden, touch = false }: Props) {
  const infiltrator = game.team === 'infiltrator';
  const ticking = infiltrator || game.sabotage?.endsAt != null;
  const now = useServerClock(session, ticking);
  const names = new Map(state.lobby?.players.map((p) => [p.id, p.name]) ?? []);
  const allies = game.allies.map((id) => names.get(id) ?? '?');
  const sab = game.sabotage;
  const deactivateIn = secondsLeft(game.deactivateReadyAt, now);
  const sabotageIn = secondsLeft(game.sabotageReadyAt, now);
  const progress = game.progress === null ? null : Math.round(game.progress * 100);

  return (
    <div className="hud" aria-hidden={hidden}>
      <div className="hud__room" data-testid="hud-room">
        <span className="hud__label">Local</span>
        <strong>{room ?? 'Corredor'}</strong>
      </div>

      <section className="hud__tasks" aria-label="Sua função e tarefas">
        <p className={`role-chip role-chip--${game.team ?? 'none'}`} data-testid="hud-role">
          <span aria-hidden="true">{infiltrator ? '◆' : '■'}</span> {infiltrator ? 'Infiltrado' : 'Tripulação'}
          {!game.active && <span className="role-chip__state"> · desativado</span>}
        </p>
        {infiltrator && allies.length > 0 && <p className="hud__note">Aliados: {allies.join(', ')}</p>}

        <div className="progress" aria-label="Progresso da tripulação">
          <span className="hud__label">Progresso da tripulação</span>
          {progress === null ? (
            <span className="hud__note">indisponível</span>
          ) : (
            <div className="progress__bar" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} data-testid="crew-progress">
              <span style={{ width: `${progress}%` }} />
            </div>
          )}
        </div>

        {infiltrator ? (
          <p className="hud__note">Objetivo: desativar a tripulação e sabotar a estação sem ser descoberto. Suas tarefas não existem.</p>
        ) : game.tasks === null ? (
          <p className="hud__note is-warn">Comunicação suspensa: lista de tarefas indisponível.</p>
        ) : (
          <>
            <h2 className="hud__label">
              Tarefas {game.tasks.filter((t) => t.done).length}/{game.tasks.length}
            </h2>
            <ul>
              {game.tasks.map((t) => (
                <li key={t.id} className={t.done ? 'is-done' : ''} data-testid={`hud-task-${t.id}`}>
                  <span className="check" aria-hidden="true">
                    {t.done ? '■' : '□'}
                  </span>
                  {roomName(t.room)}: {taskInfo(t.kind).title}
                  <span className="sr-only">{t.done ? ' (concluída)' : ' (pendente)'}</span>
                </li>
              ))}
            </ul>
          </>
        )}
      </section>

      {sab && (
        <div className="alert-banner" role="alert" data-testid="sabotage-alert">
          <strong>{SABOTAGE_INFO[sab.kind].alert}</strong>
          <span>{SABOTAGE_INFO[sab.kind].fix}</span>
          {sab.kind === 'restore' && (
            <span className="alert-banner__timer">
              {secondsLeft(sab.endsAt, now)} s · consoles seguros {sab.held.length}/2
            </span>
          )}
        </div>
      )}

      {!game.active && (
        <p className="spectator-banner" role="status" data-testid="spectator-banner">
          Você foi desativado. Modo espectador: acompanhe sem interferir.
        </p>
      )}

      {hint && (
        <div className={`hud__hint${hint.available ? '' : ' is-offline'}`} role="status" data-testid="hud-hint">
          {hint.available ? (
            <>
              {!touch && <kbd>{keyLabel(interactKey)}</kbd>} {hint.title}
            </>
          ) : (
            <>
              {hint.title} · {hint.note ?? 'indisponível'}
            </>
          )}
        </div>
      )}

      {infiltrator && game.active && (
        <section className="infil-bar" aria-label="Ações de infiltrado" data-testid="infiltrator-actions">
          <button
            type="button"
            className="btn btn--danger"
            disabled={!target || deactivateIn > 0}
            onClick={() => target && session.deactivate(target.id)}
            aria-keyshortcuts="Q"
          >
            {!touch && <kbd>Q</kbd>} Desativar{target ? ` ${target.name}` : ''}
            {deactivateIn > 0 ? ` · ${deactivateIn} s` : ''}
          </button>
          <div className="infil-bar__sabotage" role="group" aria-label="Sabotagens">
            {SABOTAGE_KINDS.map((k: SabotageKind) => (
              <button key={k} type="button" className="btn btn--small" disabled={!!sab || sabotageIn > 0} onClick={() => session.sabotage(k)}>
                {SABOTAGE_INFO[k].title}
              </button>
            ))}
            <span className="hud__note">{sab ? 'Falha em andamento' : sabotageIn > 0 ? `Sabotagem em ${sabotageIn} s` : 'Sabotagem pronta'}</span>
          </div>
        </section>
      )}

      {!touch && (
        <p className="hud__controls">
          WASD/setas mover · {keyLabel(interactKey)} usar{infiltrator ? ' · Q desativar' : ''} · Esc menu
        </p>
      )}
    </div>
  );
}
