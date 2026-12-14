/** Logs em JSON por linha. Nunca registrar tokens, nomes completos de sala + token, nem payloads crus. */
export type LogLevel = 'silent' | 'info' | 'debug';

export interface Logger {
  info(event: string, data?: Record<string, unknown>): void;
  debug(event: string, data?: Record<string, unknown>): void;
  warn(event: string, data?: Record<string, unknown>): void;
}

export function createLogger(level: LogLevel): Logger {
  const write = (lvl: string, event: string, data?: Record<string, unknown>) =>
    console.log(JSON.stringify({ t: new Date().toISOString(), lvl, event, ...data }));
  return {
    info: (e, d) => level !== 'silent' && write('info', e, d),
    warn: (e, d) => level !== 'silent' && write('warn', e, d),
    debug: (e, d) => level === 'debug' && write('debug', e, d),
  };
}

export const silentLogger: Logger = { info() {}, debug() {}, warn() {} };
