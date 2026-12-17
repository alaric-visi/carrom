/**
 * Where the end-to-end tests serve things. Dedicated ports, never reusing a
 * running server, so the tests can't silently run against some other app.
 */

/** The production build of the site, under `vite preview`. */
export const SITE_PORT = 4317;
export const SITE_ORIGIN = `http://localhost:${String(SITE_PORT)}`;

/** The online game server, built and run as it would be deployed. */
export const ONLINE_PORT = 4318;
export const ONLINE_URL = `ws://localhost:${String(ONLINE_PORT)}/play`;
/** The same server's accounts API. */
export const API_ORIGIN = `http://localhost:${String(ONLINE_PORT)}`;

/** A stand-in for Google's sign-in (fakeGoogle.ts). */
export const FAKE_GOOGLE_PORT = 4319;
export const FAKE_GOOGLE_ORIGIN = `http://localhost:${String(FAKE_GOOGLE_PORT)}`;

/** Where the test server leaves the sign-in emails it would send. */
export const MAIL_DIR = 'e2e/.mail';
