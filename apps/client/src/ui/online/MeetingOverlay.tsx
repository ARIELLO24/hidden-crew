import { useState } from 'react';
import { MEETING_PHRASES, type PlayerColorId } from '@hidden-crew/shared';
import type { OnlineSession, OnlineState } from '../../network/OnlineSession';
import { Emblem, colorInfo } from '../Emblem';
import { phraseText } from '../labels';
import { secondsLeft, useServerClock } from './useServerClock';

interface Props {
  session: OnlineSession;
  state: OnlineState;
}

/** Reunião: quem convocou, frases predefinidas (opcionalmente sobre alguém) e o resultado provisório. */
export function MeetingOverlay({ session, state }: Props) {
  const m = state.meeting;
  const phase = state.lobby?.phase;
  const now = useServerClock(session, true);
  const [about, setAbout] = useState<string>('');
  if (!m || !state.lobby) return null;

  const players = state.lobby.players;
  const byId = new Map(players.map((p) => [p.id, p]));
  const speakers = new Set(m.speakers);
  const canSpeak = !!state.playerId && speakers.has(state.playerId) && phase === 'MEETING';
  const caller = byId.get(m.callerId)?.name ?? 'Alguém';
  const subtitle =
    m.reason === 'report'
      ? `${caller} encontrou um sinalizador ${colorInfo(m.reportedColor as PlayerColorId).label.toLowerCase()}.`
      : `${caller} convocou uma reunião de emergência.`;

  return (
    <div className="dialog-backdrop">
      <section className="dialog meeting" role="dialog" aria-modal="true" aria-labelledby="meeting-h" data-testid="meeting">
        <header className="meeting__head">
          <h2 id="meeting-h">{m.reason === 'report' ? 'Sinalizador relatado' : 'Reunião de emergência'}</h2>
          <p className="dialog__desc">{subtitle}</p>
          <p className="meeting__timer" role="timer">
            {phase === 'MEETING'
              ? `Discussão termina em ${secondsLeft(m.endsAt, now)} s`
              : 'A votação chega na próxima etapa: ninguém foi removido. Voltando à estação…'}
          </p>
        </header>

        <div className="meeting__body">
          <ul className="meeting__players" aria-label="Tripulação">
            {players.map((p) => (
              <li key={p.id} className={speakers.has(p.id) ? '' : 'is-out'}>
                <Emblem color={p.color} />
                <span>
                  {p.name}
                  {p.id === state.playerId && <span className="lobby__you"> (você)</span>}
                </span>
                {!speakers.has(p.id) && <span className="tag">fora de ação</span>}
              </li>
            ))}
          </ul>

          <div className="meeting__talk">
            <ol className="meeting__log" aria-label="Falas" aria-live="polite" data-testid="meeting-log">
              {m.lines.length === 0 && <li className="hud__note">Ninguém falou ainda.</li>}
              {m.lines.map((l, i) => (
                <li key={i}>
                  <strong>{byId.get(l.from)?.name ?? '?'}:</strong> {phraseText(l.phraseId)}
                  {l.about && <em> (sobre {byId.get(l.about)?.name ?? '?'})</em>}
                </li>
              ))}
            </ol>

            {canSpeak ? (
              <div className="meeting__compose">
                <label className="hud__label" htmlFor="about">
                  Sobre quem?
                </label>
                <select id="about" value={about} onChange={(e) => setAbout(e.target.value)}>
                  <option value="">Ninguém em específico</option>
                  {players
                    .filter((p) => speakers.has(p.id) && p.id !== state.playerId)
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.name}
                      </option>
                    ))}
                </select>
                <div className="meeting__phrases" role="group" aria-label="Frases">
                  {MEETING_PHRASES.map((ph) => (
                    <button key={ph.id} type="button" className="btn btn--small" onClick={() => session.phrase(ph.id, about || undefined)}>
                      {ph.text}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              phase === 'MEETING' && <p className="hud__note">Espectadores acompanham a reunião sem falar.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
