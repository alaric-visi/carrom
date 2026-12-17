import { expect, test } from '@playwright/test';
import { onlineOrigin, securityPolicy } from '../config/securityHeaders';
import { changeSettings, openGame, startAiming, waitForTurnToResolve } from './game';
import { ONLINE_URL } from './servers';

/** The policy the test build has: its own site, plus the online game server. */
const POLICY = securityPolicy(onlineOrigin(ONLINE_URL));

test('serves the page with the security headers', async ({ page }) => {
  const response = await page.goto('/');
  if (!response) throw new Error('No response for the page');
  const headers = await response.allHeaders();

  for (const [name, value] of Object.entries(POLICY.headers)) {
    expect(headers[name.toLowerCase()], name).toBe(value);
  }
  expect(headers['content-security-policy']).toContain(
    `connect-src 'self' ${String(onlineOrigin(ONLINE_URL))}`,
  );
});

test('carries the Content Security Policy in the page itself, for hosts without headers', async ({
  page,
}) => {
  await page.goto('/');
  const policy = await page
    .locator('meta[http-equiv="Content-Security-Policy"]')
    .getAttribute('content');
  expect(policy).toContain("script-src 'self'");
});

test('loads nothing from other sites and breaks no policy during play', async ({
  page,
  baseURL,
}) => {
  const foreign: string[] = [];
  page.on('request', (request) => {
    const url = request.url();
    if (!url.startsWith(baseURL ?? '') && !url.startsWith('data:')) foreign.push(url);
  });
  await page.addInitScript(() => {
    const store = window as unknown as { cspViolations: string[] };
    store.cspViolations = [];
    document.addEventListener('securitypolicyviolation', (event) => {
      store.cspViolations.push(`${event.violatedDirective}: ${event.blockedURI}`);
    });
  });

  await openGame(page);
  await startAiming(page);
  await page.mouse.up();
  await waitForTurnToResolve(page);
  await changeSettings(page, { Board: 'Teak & Copper', Colours: 'Evening' });

  expect(foreign).toEqual([]);
  expect(
    await page.evaluate(() => (window as unknown as { cspViolations: string[] }).cspViolations),
  ).toEqual([]);
});
