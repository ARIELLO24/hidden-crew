import { useState } from 'react';
import { MEETING_PHRASES, type PlayerColorId } from '@hidden-crew/shared';
import type { OnlineSession, OnlineState } from '../../network/OnlineSession';
import { Emblem, colorInfo } from '../Emblem';
import { outcomeText, phraseText } from '../labels';
import { secondsLeft, useServerClock } from './useServerClock';

interface Props {
  session: OnlineSession;
  state: OnlineState;
}

const TIMER_TEXT = {
  discussion: 'Discussão termina em',
  voting: 'Votação termina em',
  resolution: 'Voltando à estação em',
} as const;

/**
 * Reunião em três etapas: discussão (frases predefinidas), votação (um voto, sem troca, ou pular)
 * e resolução (votos abertos e quem saiu, sem revelar o papel).
 */
export function MeetingOverlay({ session, state }: Props) {
  const m = state.meeting;
  const now = useServerClock(session, true);
  const [about, setAbout] = useState<string>('');
  if (!m || !state.lobby) return null;

  const me = state.playerId;
  const players = state.lobby.players;
  const byId = new Map(players.map((p) => [p.id, p]));
  const name = (id: string) => byId.get(id)?.name ?? '?';
  const speakers = new Set(m.speakers);
  const voted = new Set(m.voted);
  const iAmActive = !!me && speakers.has(me);
  const canSpeak = iAmActive && m.stage !== 'resolution';
  const canVote = iAmActive && m.stage === 'voting' && m.myVote === null;
  const caller = byId.get(m.callerId)?.name ?? 'Alguém';
  const subtitle =
    m.reason === 'report'
      ? `${caller} encontrou um sinalizador ${colorInfo(m.reportedColor as PlayerColorId).label.toLowerCase()}.`
      : `${caller} convocou uma reunião de emergência.`;

  const tally = new Map<string, number>();
  for (const v of m.outcome?.votes ?? []) tally.set(v.target, (tally.get(v.target) ?? 0) + 1);
  const votesLabel = (n: number) => (n === 1 ? '1 voto' : `${n} votos`);

  return (
    <div className="dialog-backdrop">
      <section className="dialog meeting" role="dialog" aria-modal="true" aria-labelledby="meeting-h" data-testid="meeting" data-stage={m.stage}>
        <header className="meeting__head">
          <h2 id="meeting-h">{m.reason === 'report' ? 'Sinalizador relatado' : 'Reunião de emergência'}</h2>
          <p className="dialog__desc">{subtitle}</p>
          <p className="meeting__timer" role="timer">
            {TIMER_TEXT[m.stage]} {secondsLeft(m.endsAt, now)} s
          </p>
        </header>

        {m.outcome && (
          <p className="meeting__outcome" role="status" data-testid="vote-outcome" data-kind={m.outcome.kind}>
            {outcomeText(m.outcome.kind, m.outcome.ejectedId ? name(m.outcome.ejectedId) : '')}
          </p>
        )}

        <div className="meeting__body">
          <div>
            <ul className="meeting__players" aria-label="Tripulação">
              {players.map((p) => {
                const out = !speakers.has(p.id) && m.outcome?.ejectedId !== p.id;
                const count = tally.get(p.id) ?? 0;
                return (
                  <li key={p.id} className={out ? 'is-out' : ''}>
                    <Emblem color={p.color} />
                    <span className="meeting__name">
                      {p.name}
                      {p.id === me && <span className="lobby__you"> (você)</span>}
                    </span>
                    {out && <span className="tag">fora de ação</span>}
                    {!p.connected && !out && <span className="tag">desconectado</span>}
                    {m.stage === 'voting' && voted.has(p.id) && <span className="tag tag--ok">✓ votou</span>}
                    {m.outcome && count > 0 && <span className="tag tag--warn">{votesLabel(count)}</span>}
                    {canVote && speakers.has(p.id) && p.id !== me && (
                      <button type="button" className="btn btn--small" data-vote={p.id} onClick={() => session.vote(p.id)}>
                        Votar<span className="sr-only"> em {p.name}</span>
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
            {m.stage === 'voting' && iAmActive && (
              <div className="meeting__vote">
                {canVote ? (
                  <button type="button" className="btn" data-testid="vote-skip" onClick={() => session.vote('skip')}>
                    Pular voto
                  </button>
                ) : (
                  <p className="hud__note" role="status" data-testid="my-vote">
                    Seu voto: {m.myVote === 'skip' ? 'pular' : name(m.myVote ?? '')}. Aguardando os outros…
                  </p>
                )}
              </div>
            )}
            {m.outcome && (tally.get('skip') ?? 0) > 0 && <p className="hud__note">Pularam: {tally.get('skip')}</p>}
          </div>

          <div className="meeting__talk">
            <ol className="meeting__log" aria-label="Falas" aria-live="polite" data-testid="meeting-log">
              {m.lines.length === 0 && <li className="hud__note">Ninguém falou ainda.</li>}
              {m.lines.map((l, i) => (
                <li key={i}>
                  <strong>{name(l.from)}:</strong> {phraseText(l.phraseId)}
                  {l.about && <em> (sobre {name(l.about)})</em>}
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
                    .filter((p) => speakers.has(p.id) && p.id !== me)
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
              !iAmActive && <p className="hud__note">Espectadores acompanham a reunião sem falar nem votar.</p>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
