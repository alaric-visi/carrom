import { createReporter, type ReportKind } from '../online/errorReport';
import { apiOrigin, onlineUrl } from '../online/url';
import { preferencesStore } from '../state/preferences';

/**
 * Where error reports go: the game server this build plays online with
 * (docs/online.md, "Error tracking"). Without one, errors stay in the
 * browser's console.
 */
export const ERROR_ENDPOINT: string | null = (() => {
  const url = onlineUrl(import.meta.env.VITE_ONLINE_URL);
  return url ? `${apiOrigin(url)}/api/errors` : null;
})();

/**
 * Sends a report, without cookies, so it isn't tied to an account. As plain
 * text, so the browser needn't ask the server first, and with `keepalive`,
 * so it still goes if the page is closing.
 */
function send(body: string): void {
  if (!ERROR_ENDPOINT) return;
  fetch(ERROR_ENDPOINT, {
    method: 'POST',
    body,
    headers: { 'Content-Type': 'text/plain' },
    credentials: 'omit',
    keepalive: true,
  }).catch(() => {
    // Nowhere to report a failed report.
  });
}

/** Reports an error, if this build has a server and the player hasn't turned reports off. */
export const reportError: (kind: ReportKind, error: unknown) => void = createReporter({
  send,
  enabled: () => ERROR_ENDPOINT !== null && preferencesStore.getState().errorReports,
  context: () => ({
    origin: location.origin,
    path: location.pathname,
    release: import.meta.env.VITE_RELEASE,
    ua: navigator.userAgent,
  }),
});

/** Reports errors nothing else caught: thrown, and promises that failed with no one waiting. */
export function installErrorReports(): void {
  window.addEventListener('error', (event) => {
    reportError('error', event.error ?? event.message);
  });
  window.addEventListener('unhandledrejection', (event) => {
    reportError('rejection', event.reason);
  });
}
