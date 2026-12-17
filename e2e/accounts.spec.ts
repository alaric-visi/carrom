import { readdir, readFile, rm } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { expect, test, type Browser, type Page } from '@playwright/test';
import { boardDrawn, titleScreen } from './game';
import { API_ORIGIN, FAKE_GOOGLE_ORIGIN, MAIL_DIR, SITE_ORIGIN } from './servers';

/**
 * Signing in with an emailed code or Google, rated quick matches, the
 * leaderboard and error reports, against the real game server, which keeps its
 * emails as files for these tests and sends Google sign-ins to a stand-in.
 */

test.beforeEach(({ isMobile }, testInfo) => {
  test.skip(isMobile || testInfo.project.name !== 'desktop-chrome', 'Once is enough');
  test.setTimeout(120_000);
});

/** An address no other test, or earlier run, uses. */
const newEmail = (who: string) =>
  `${who}-${String(Date.now())}-${String(Math.floor(Math.random() * 1e6))}@example.test`;

/** The code in the latest email sent to `to`. Reads, and tidies away, that email. */
async function emailedCode(to: string): Promise<string> {
  const dir = resolve(MAIL_DIR);
  const deadline = Date.now() + 10_000;
  while (Date.now() < deadline) {
    const files = await readdir(dir).catch(() => [] as string[]);
    for (const file of files.sort().reverse()) {
      const path = join(dir, file);
      const email = JSON.parse(await readFile(path, 'utf8')) as { to: string; text: string };
      if (email.to !== to) continue;
      await rm(path);
      const code = /\b(\d{6})\b/.exec(email.text)?.[1];
      if (code) return code;
    }
    await new Promise((done) => setTimeout(done, 100));
  }
  throw new Error(`No email to ${to}`);
}

const accountDialog = (page: Page) => page.getByRole('dialog', { name: 'Account' });
const onlineDialog = (page: Page) => page.getByRole('dialog', { name: 'Play Online' });

/** Signs in through the API, as the page would, so the browser keeps the cookie. */
async function signedIn(browser: Browser, who: string) {
  const context = await browser.newContext();
  const email = newEmail(who);
  const headers = { Origin: SITE_ORIGIN };
  const sent = await context.request.post(`${API_ORIGIN}/api/sign-in`, {
    headers,
    data: { email },
  });
  expect(sent.status()).toBe(202);
  const verified = await context.request.post(`${API_ORIGIN}/api/verify`, {
    headers,
    data: { email, code: await emailedCode(email) },
  });
  expect(verified.ok()).toBe(true);
  const { account } = (await verified.json()) as { account: { name: string } };
  const page = await context.newPage();
  await page.goto('/');
  return { page, email, name: account.name };
}

test('sign in with an emailed code, take a new name, save the data and sign out', async ({
  page,
}) => {
  const email = newEmail('anna');
  await page.goto('/');
  await titleScreen(page).getByRole('button', { name: 'Account' }).click();
  const dialog = accountDialog(page);
  await dialog.getByRole('textbox', { name: 'Email address' }).fill(email);
  await dialog.getByRole('button', { name: 'Email Me a Code' }).click();
  await expect(dialog.getByRole('status')).toContainText(`We sent a 6-digit code to ${email}`);

  // A wrong code is refused, and the right one signs in.
  const code = await emailedCode(email);
  const wrong = String((Number(code) + 1) % 1_000_000).padStart(6, '0');
  const codeBox = dialog.getByRole('textbox', { name: 'Code from the email' });
  await codeBox.fill(wrong);
  await dialog.getByRole('button', { name: 'Sign In' }).click();
  await expect(dialog.getByRole('alert')).toContainText("That code isn't right");
  await codeBox.fill(code);
  await dialog.getByRole('button', { name: 'Sign In' }).click();

  await expect(dialog).toContainText(`Signed in as ${email}`);
  await expect(dialog.getByRole('row', { name: /Rating/ })).toContainText('1200');
  const name = dialog.locator('[data-account-name]');
  const first = await name.innerText();
  expect(first).toMatch(/^[A-Z][a-z]+ [A-Z][a-z]+ \d+$/);
  await dialog.getByRole('button', { name: 'New Name' }).click();
  await expect(name).not.toHaveText(first);

  const download = page.waitForEvent('download');
  await dialog.getByRole('button', { name: 'Download My Data' }).click();
  const saved = await download;
  expect(saved.suggestedFilename()).toBe('carrom-account.json');
  const data = JSON.parse(await readFile(await saved.path(), 'utf8')) as Record<string, unknown>;
  expect(data).toMatchObject({ email, rating: 1200, ratedGames: 0 });

  // Still signed in after a reload: the cookie is kept.
  await page.reload();
  await titleScreen(page).getByRole('button', { name: 'Account' }).click();
  await expect(accountDialog(page)).toContainText(`Signed in as ${email}`);
  await accountDialog(page).getByRole('button', { name: 'Sign Out' }).click();
  await expect(accountDialog(page).getByRole('textbox', { name: 'Email address' })).toBeVisible();
});

test('a guest is offered sign-in from Play Online', async ({ page }) => {
  await page.goto('/');
  await titleScreen(page).getByRole('button', { name: 'Play Online' }).click();
  await expect(onlineDialog(page)).toContainText('Sign in to play rated games');
  await onlineDialog(page).getByRole('button', { name: 'Sign In' }).click();
  await expect(accountDialog(page).getByRole('textbox', { name: 'Email address' })).toBeVisible();
  await accountDialog(page).getByRole('button', { name: 'Close' }).click();
  await expect(onlineDialog(page)).toBeVisible();
});

test('a rated quick match: the player who leaves loses rating to the one who stays', async ({
  browser,
}) => {
  const anna = await signedIn(browser, 'anna');
  const ben = await signedIn(browser, 'ben');
  for (const { page, name } of [anna, ben]) {
    await titleScreen(page).getByRole('button', { name: 'Play Online' }).click();
    await expect(onlineDialog(page)).toContainText(`Playing as ${name} (1200)`);
    // An unusual choice, so the test doesn't meet players from other tests.
    await onlineDialog(page).getByText('15 s', { exact: true }).click();
    await onlineDialog(page).getByText('Standard', { exact: true }).click();
    await onlineDialog(page).getByText('First to 25', { exact: true }).click();
    await onlineDialog(page).getByRole('button', { name: 'Find an Opponent' }).click();
  }
  await boardDrawn(anna.page);
  await boardDrawn(ben.page);
  // Each sees the other by name.
  const players = (page: Page) => page.getByRole('list', { name: 'Players' });
  await expect(players(anna.page)).toContainText(ben.name);
  await expect(players(ben.page)).toContainText(anna.name);

  await ben.page.getByRole('button', { name: 'Pause' }).click();
  await ben.page
    .getByRole('dialog', { name: 'Menu' })
    .getByRole('button', { name: 'Leave Game' })
    .click();
  await ben.page
    .getByRole('dialog', { name: 'Leave this online game?' })
    .getByRole('button', { name: 'Leave Game' })
    .click();

  const won = anna.page.getByRole('dialog', { name: 'You win the match' });
  await expect(won).toContainText('Your rating: 1200 → 1216 (+16).');

  await titleScreen(ben.page).getByRole('button', { name: 'Account' }).click();
  await expect(accountDialog(ben.page).getByRole('row', { name: /Rating/ })).toContainText('1184');
  await expect(accountDialog(ben.page)).toContainText('1 rated game, 0 won');

  // Not on the leaderboard until five rated games are played.
  await accountDialog(ben.page).getByRole('button', { name: 'Close' }).click();
  await titleScreen(ben.page).getByRole('button', { name: 'Leaderboard' }).click();
  await expect(ben.page.getByRole('dialog', { name: 'Leaderboard' })).toContainText(
    /Play 4 more rated games/,
  );
});

test('deleting the account signs out for good', async ({ browser }) => {
  const { page, email } = await signedIn(browser, 'cat');
  await titleScreen(page).getByRole('button', { name: 'Account' }).click();
  const dialog = accountDialog(page);
  await dialog.getByRole('button', { name: 'Delete Account' }).click();
  await dialog.getByRole('button', { name: 'Delete for Good' }).click();
  await expect(dialog.getByRole('textbox', { name: 'Email address' })).toBeVisible();

  // Signing in again starts a new account.
  await dialog.getByRole('textbox', { name: 'Email address' }).fill(email);
  await dialog.getByRole('button', { name: 'Email Me a Code' }).click();
  await dialog.getByRole('textbox', { name: 'Code from the email' }).fill(await emailedCode(email));
  await dialog.getByRole('button', { name: 'Sign In' }).click();
  await expect(dialog).toContainText('0 rated games, 0 won');
});

test('sign in with Google, and come back to the game signed in', async ({ page }) => {
  const email = newEmail('dee');
  await page.goto('/');
  await titleScreen(page).getByRole('button', { name: 'Account' }).click();
  await accountDialog(page).getByRole('link', { name: 'Continue with Google' }).click();

  await expect(page).toHaveURL(new RegExp(`^${FAKE_GOOGLE_ORIGIN}/auth`));
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();

  // Back on the game, with the account screen saying how it went, and the address tidied.
  await expect(page).toHaveURL(`${SITE_ORIGIN}/`);
  const dialog = accountDialog(page);
  await expect(dialog.getByRole('status').first()).toContainText('Signed in with Google.');
  await expect(dialog).toContainText(`Signed in as ${email}`);
  await expect(dialog.getByRole('row', { name: /Rating/ })).toContainText('1200');

  // Google again finds the same account.
  await dialog.getByRole('button', { name: 'Sign Out' }).click();
  await dialog.getByRole('link', { name: 'Continue with Google' }).click();
  await page.getByRole('textbox', { name: 'Email' }).fill(email);
  await page.getByRole('button', { name: 'Continue' }).click();
  await expect(accountDialog(page)).toContainText(`Signed in as ${email}`);
});

test('turning Google down comes back to the game, saying so', async ({ page }) => {
  await page.goto('/');
  await titleScreen(page).getByRole('button', { name: 'Account' }).click();
  await accountDialog(page).getByRole('link', { name: 'Continue with Google' }).click();
  await page.getByRole('button', { name: 'Cancel' }).click();
  await expect(page).toHaveURL(`${SITE_ORIGIN}/`);
  await expect(accountDialog(page).getByRole('alert')).toContainText(
    'Signing in with Google was cancelled.',
  );
  await expect(accountDialog(page).getByRole('textbox', { name: 'Email address' })).toBeVisible();
});

test.describe('error reports', () => {
  /** Throws, outside anything that would catch it, as a bug in the game would. */
  const fail = (page: Page, message: string) =>
    page.evaluate((text) => {
      setTimeout(() => {
        throw new Error(text);
      });
    }, message);

  test('tell the game server what went wrong, and nothing about the player', async ({ page }) => {
    await page.goto('/');
    await titleScreen(page).waitFor();
    const sent = page.waitForRequest(`${API_ORIGIN}/api/errors`);
    const answered = page.waitForResponse(`${API_ORIGIN}/api/errors`);
    await fail(page, 'e2e failure for anna@example.com');
    const request = await sent;
    expect((await answered).status()).toBe(202);
    expect(request.headers()['content-type']).toBe('text/plain');
    expect(request.headers().cookie).toBeUndefined();
    expect(JSON.parse(request.postData() ?? '')).toMatchObject({
      kind: 'error',
      name: 'Error',
      message: 'e2e failure for [email]',
      path: '/',
    });
  });

  test('can be turned off in Settings', async ({ page }) => {
    await page.goto('/');
    await titleScreen(page).getByRole('button', { name: 'Settings' }).click();
    const settings = page.getByRole('dialog', { name: 'Settings' });
    await settings
      .getByRole('group', { name: 'Error reports' })
      .getByText('Off', { exact: true })
      .click();
    await settings.getByRole('button', { name: 'Close' }).first().click();

    const reports: string[] = [];
    page.on('request', (request) => {
      if (request.url().endsWith('/api/errors')) reports.push(request.url());
    });
    await fail(page, 'e2e failure nobody hears');
    await page.waitForTimeout(1000);
    expect(reports).toEqual([]);
  });
});
