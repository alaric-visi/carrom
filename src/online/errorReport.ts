/**
 * Error reports: what the page sends the game server when something goes
 * wrong, so it can be fixed. The page and the server both build and check
 * them from here.
 *
 * A report says what failed and where in the code, never who it happened to:
 * no account, no cookies, no address beyond the page's path, and anything in
 * the text that could identify a player or open a game (email addresses,
 * room codes, tokens, sign-in codes) is taken out before it's sent, and again
 * when it arrives.
 */

export const REPORT_KINDS = ['error', 'rejection', 'react'] as const;
/** A thrown error, a promise nobody caught, or a React component that failed. */
export type ReportKind = (typeof REPORT_KINDS)[number];

/** Longest of each part of a report, and most stack frames. */
export const REPORT_LIMITS = {
  name: 100,
  message: 500,
  frames: 30,
  frame: 300,
  path: 200,
  release: 100,
  ua: 300,
} as const;

export interface ErrorReport {
  readonly kind: ReportKind;
  readonly name: string;
  readonly message: string;
  /** Stack frames, innermost first, with the site's own address taken off. */
  readonly stack: readonly string[];
  /** The page's path: no query, and no #join= invite code. */
  readonly path: string;
  /** Which build of the site. */
  readonly release: string;
  /** The browser, as it describes itself. */
  readonly ua: string;
}

export interface ReportContext {
  readonly origin: string;
  readonly path: string;
  readonly release: string;
  readonly ua: string;
}

/** No `/` either side, so Firefox and Safari's frames (`f@/assets/a.js:1:2`) aren't taken for one. */
const EMAIL = /[^\s@"'<>(),;:/]+@[^\s@"'<>(),;:/]+\.[A-Za-z]{2,}/g;
/** Room codes (22 characters) and tokens (43): long runs of URL-safe characters. */
const LONG_ID = /[A-Za-z0-9_-]{22,}/g;
const LONG_NUMBER = /\d{6,}/g;

/** A long run that looks random rather than like a long name, such as `commitPassiveMountOnFiber`. */
const scrubId = (run: string) => (/[\d_-]/.test(run) ? '[id]' : run);

/** Message text, without addresses, codes, tokens or long numbers such as sign-in codes. */
export const scrubText = (text: string, max: number): string =>
  text
    .replace(EMAIL, '[email]')
    .replace(LONG_ID, scrubId)
    .replace(LONG_NUMBER, '[number]')
    .slice(0, max);

/** A stack frame, scrubbed the same way, but keeping its line and column, which can be long. */
export const scrubFrame = (frame: string, max: number): string =>
  frame.replace(EMAIL, '[email]').replace(LONG_ID, scrubId).slice(0, max);

/** A stack line that points at code: V8's `at f (file:1:2)`, or Firefox and Safari's `f@file:1:2`. */
const FRAME = /^\s*at\s.*:\d+:\d+\)?\s*$|@.*:\d+:\d+\s*$/;
/** Not the game's problem: errors from other sites' scripts, which browsers hide, and a harmless resize warning. */
const NOISE = [/^Script error\.?$/, /ResizeObserver loop/];

function describe(value: unknown): string {
  if (typeof value === 'string') return value;
  try {
    // Undefined, for undefined itself, functions and symbols.
    const json = JSON.stringify(value) as string | undefined;
    return json ?? String(value);
  } catch {
    return String(value);
  }
}

/**
 * The report for `error`, or null if it isn't worth sending: noise, or an
 * error that only passed through browser extensions' code.
 */
export function errorReport(
  kind: ReportKind,
  error: unknown,
  context: ReportContext,
): ErrorReport | null {
  const isError = error instanceof Error;
  const message = isError ? error.message : describe(error);
  if (NOISE.some((pattern) => pattern.test(message))) return null;
  const frames = (isError ? (error.stack ?? '') : '')
    .split('\n')
    .filter((line) => FRAME.test(line))
    .map((line) => line.trim().replaceAll(context.origin, ''));
  if (frames.length > 0 && frames.every((frame) => frame.includes('-extension://'))) return null;
  return {
    kind,
    name: scrubText(isError ? error.name : 'Error', REPORT_LIMITS.name),
    message: scrubText(message, REPORT_LIMITS.message),
    stack: frames
      .slice(0, REPORT_LIMITS.frames)
      .map((frame) => scrubFrame(frame, REPORT_LIMITS.frame)),
    path: scrubText(context.path, REPORT_LIMITS.path),
    release: context.release.slice(0, REPORT_LIMITS.release),
    ua: context.ua.slice(0, REPORT_LIMITS.ua),
  };
}

export interface ReporterOptions {
  /** Sends a report's JSON. Must never throw. */
  readonly send: (body: string) => void;
  /** Whether the player allows reports (Settings). */
  readonly enabled: () => boolean;
  readonly context: () => ReportContext;
  /** Most reports from one page load. */
  readonly max?: number;
}

/**
 * Reports errors, each different one once, and only a few from one page
 * load, so a fault that repeats every frame sends one report, not thousands.
 */
export function createReporter(
  options: ReporterOptions,
): (kind: ReportKind, error: unknown) => void {
  const max = options.max ?? 5;
  const sent = new Set<string>();
  return (kind, error) => {
    if (sent.size >= max || !options.enabled()) return;
    const report = errorReport(kind, error, options.context());
    if (!report) return;
    const key = `${report.name}\n${report.message}\n${report.stack[0] ?? ''}`;
    if (sent.has(key)) return;
    sent.add(key);
    options.send(JSON.stringify(report));
  };
}
