/**
 * Structured logs: one JSON object per line, for whatever log store the host
 * uses. Never log personal data: no IP addresses, room codes or tokens (a
 * room code lets anyone join, so logs carry a short hash of it instead).
 */
export type Level = 'debug' | 'info' | 'warn' | 'error';

const RANK: Readonly<Record<Level, number>> = { debug: 10, info: 20, warn: 30, error: 40 };

export type Fields = Readonly<Record<string, string | number | boolean | null | undefined>>;

export interface Logger {
  debug(event: string, fields?: Fields): void;
  info(event: string, fields?: Fields): void;
  warn(event: string, fields?: Fields): void;
  error(event: string, fields?: Fields): void;
}

export function createLogger(
  minimum: Level = 'info',
  write: (line: string) => void = (line) => {
    process.stdout.write(`${line}\n`);
  },
  now: () => Date = () => new Date(),
): Logger {
  const log =
    (level: Level) =>
    (event: string, fields: Fields = {}) => {
      if (RANK[level] < RANK[minimum]) return;
      write(JSON.stringify({ time: now().toISOString(), level, event, ...fields }));
    };
  return { debug: log('debug'), info: log('info'), warn: log('warn'), error: log('error') };
}

/** Logs nothing: for tests. */
export const silentLogger: Logger = createLogger('error', () => undefined);

/** An error as log fields: its message and where it came from. */
export const errorFields = (error: unknown): Fields =>
  error instanceof Error
    ? { error: error.message, stack: error.stack?.split('\n').slice(0, 6).join(' | ') }
    : { error: String(error) };
