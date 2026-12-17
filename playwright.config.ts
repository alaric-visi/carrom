import { defineConfig, devices } from '@playwright/test';
import {
  FAKE_GOOGLE_ORIGIN,
  FAKE_GOOGLE_PORT,
  MAIL_DIR,
  ONLINE_PORT,
  ONLINE_URL,
  SITE_ORIGIN,
  SITE_PORT,
} from './e2e/servers';

const isCI = Boolean(process.env.CI);

// Locally, the Chromium-based projects run in the installed Google Chrome, so no
// browser download is needed. CI installs and uses Playwright's own browsers.
const chromeChannel = isCI ? {} : { channel: 'chrome' as const };

// The iPhone project needs Playwright's WebKit build. It always runs in CI; run it
// locally with PW_WEBKIT=1 after `npx playwright install webkit`.
const includeWebKit = isCI || Boolean(process.env.PW_WEBKIT);

export default defineConfig({
  testDir: './e2e',
  fullyParallel: true,
  forbidOnly: isCI,
  retries: isCI ? 2 : 0,
  workers: isCI ? 1 : undefined,
  reporter: isCI
    ? [['github'], ['html', { open: 'never' }]]
    : [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: SITE_ORIGIN,
    trace: 'on-first-retry',
  },
  projects: [
    { name: 'desktop-chrome', use: { ...devices['Desktop Chrome'], ...chromeChannel } },
    { name: 'android-portrait', use: { ...devices['Pixel 7'], ...chromeChannel } },
    { name: 'android-landscape', use: { ...devices['Pixel 7 landscape'], ...chromeChannel } },
    ...(includeWebKit ? [{ name: 'iphone', use: { ...devices['iPhone 15'] } }] : []),
  ],
  webServer: [
    // Tests run against the production build, as players will see it, built
    // to play online against the server below.
    {
      command: `npm run build && npm run preview -- --port ${String(SITE_PORT)} --strictPort`,
      url: SITE_ORIGIN,
      env: { VITE_ONLINE_URL: ONLINE_URL },
      reuseExistingServer: false,
      timeout: 120_000,
    },
    // The online game server, bundled and run as it's deployed, accepting the site above only.
    // Accounts are kept in memory, sign-in emails are left as files to read, and
    // Google sign-in goes to the stand-in below.
    {
      command: 'npm run build:server && npm run start:server',
      url: `http://localhost:${String(ONLINE_PORT)}/healthz`,
      env: {
        PORT: String(ONLINE_PORT),
        HOST: '127.0.0.1',
        ALLOWED_ORIGINS: SITE_ORIGIN,
        LOG_LEVEL: 'warn',
        DATABASE_URL: 'memory:',
        MAIL_DIR,
        GOOGLE_CLIENT_ID: 'test-client',
        GOOGLE_CLIENT_SECRET: 'test-secret',
        PUBLIC_URL: `http://localhost:${String(ONLINE_PORT)}`,
        GOOGLE_AUTH_URL: `${FAKE_GOOGLE_ORIGIN}/auth`,
        GOOGLE_TOKEN_URL: `${FAKE_GOOGLE_ORIGIN}/token`,
      },
      reuseExistingServer: false,
      timeout: 60_000,
    },
    // A stand-in for Google's sign-in.
    {
      command: 'npx tsx e2e/fakeGoogle.ts',
      url: `${FAKE_GOOGLE_ORIGIN}/healthz`,
      env: { PORT: String(FAKE_GOOGLE_PORT) },
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
