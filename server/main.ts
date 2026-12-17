/**
 * The online game server. Run it anywhere that runs Node 22 or a container:
 * see docs/online.md. Settings come from environment variables (config.ts).
 */
import { configFromEnv } from './config';
import { createLogger, errorFields } from './log';
import { startGameServer } from './server';
import { sentryTracker, trackedLogger } from './tracker';

const config = configFromEnv(process.env);
const plainLog = createLogger(config.logLevel);
// With a tracker, every error logged also goes there.
const tracker = config.errorTracking && sentryTracker({ ...config.errorTracking, log: plainLog });
const log = tracker ? trackedLogger(plainLog, tracker) : plainLog;

process.on('uncaughtException', (error) => {
  log.error('process.crashed', errorFields(error));
  // State may be broken: let the host restart the server, once the tracker has had a moment.
  setTimeout(() => process.exit(1), tracker ? 2000 : 0);
});
process.on('unhandledRejection', (reason) => {
  log.error('process.unhandled', errorFields(reason));
});

const server = await startGameServer(config, { log, tracker: tracker ?? undefined });
log.info('server.started', {
  port: server.port,
  origins: config.allowedOrigins.join(' '),
  trustProxy: config.trustProxy,
  accounts: config.accounts ? (config.accounts.smtp ? 'on' : 'on, codes in the log') : 'off',
  google: config.accounts?.google ? 'on' : 'off',
  retentionDays: config.accounts?.retentionDays ?? null,
  errorTracking: config.errorTracking ? config.errorTracking.environment : 'log only',
});

let stopping = false;
const stop = (signal: string) => {
  if (stopping) return;
  stopping = true;
  log.info('server.stopping', { signal, ...server.stats() });
  void server.close().then(() => {
    log.info('server.stopped');
    process.exit(0);
  });
  // Don't hang a deploy if a connection won't close.
  setTimeout(() => process.exit(0), 10_000).unref();
};
process.on('SIGTERM', () => {
  stop('SIGTERM');
});
process.on('SIGINT', () => {
  stop('SIGINT');
});
