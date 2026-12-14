import { useEffect, useState } from 'react';
import type { OnlineSession } from '../../network/OnlineSession';

/** Hora do servidor, atualizada a cada 250 ms enquanto `active` (para contagens regressivas). */
export function useServerClock(session: OnlineSession, active: boolean): number {
  const [now, setNow] = useState(() => session.serverNow());
  useEffect(() => {
    if (!active) return;
    const t = window.setInterval(() => setNow(session.serverNow()), 250);
    return () => window.clearInterval(t);
  }, [session, active]);
  return now;
}

export const secondsLeft = (until: number | null, now: number) => (until === null ? 0 : Math.max(0, Math.ceil((until - now) / 1000)));
