import { expect, test, type Browser, type Page } from '@playwright/test';
import { boardDrawn, titleScreen } from './game';

/**
 * Two players on two "devices" (separate browser contexts), against the real
 * game server that playwright.config.ts starts.
 */

test.beforeEach(({ isMobile }, testInfo) => {
  test.skip(isMobile || testInfo.project.name !== 'desktop-chrome', 'Two desktops are enough');
  test.setTimeout(120_000);
});

async function newPlayer(browser: Browser): Promise<Page> {
  const context = await browser.newContext();
  return context.newPage();
}

const onlineDialog = (page: Page) => page.getByRole('dialog', { name: 'Play Online' });
/** The status line under the board, which says whose turn it is. */
const prompt = (page: Page) => page.getByRole('contentinfo');

/**
 * The scores and colours, by seat. The two devices name the same seats
 * differently ("You" here is "Opponent" there), so the names are left out.
 */
async function scores(page: Page): Promise<string> {
  const text = await page.getByRole('list', { name: 'Players' }).innerText();
  return text
    .replace(/\b(you|opponent)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Waits until neither device is playing out a shot. */
async function settled(...pages: Page[]) {
  for (const page of pages) {
    await expect(page.getByText(/Waiting for pieces|Checking the shot/)).toBeHidden({
      timeout: 20_000,
    });
    await expect(prompt(page)).toContainText(/Your turn|Opponent's turn/, { timeout: 20_000 });
  }
}

/** The host invites a friend, who opens the link. */
async function inviteAndJoin(browser: Browser) {
  const host = await newPlayer(browser);
  const friend = await newPlayer(browser);
  await host.goto('/');
  await titleScreen(host).getByRole('button', { name: 'Play Online' }).click();
  await onlineDialog(host).getByRole('button', { name: 'Invite a Friend' }).click();
  const link = await onlineDialog(host).getByRole('textbox', { name: 'Invite link' }).inputValue();
  expect(link).toMatch(/#join=[A-Za-z0-9_-]{22}$/);

  await friend.goto(link);
  await boardDrawn(friend);
  await boardDrawn(host);
  // The invite code is taken off the friend's address once used.
  expect(new URL(friend.url()).hash).toBe('');
  await expect(onlineDialog(host)).toBeHidden();
  return { host, friend };
}

test('invite a friend, play a shot, and see the same result on both devices', async ({
  browser,
}) => {
  const { host, friend } = await inviteAndJoin(browser);
  await expect(prompt(host)).toContainText('Your turn');
  await expect(prompt(friend)).toContainText("Opponent's turn");

  // The host breaks, by keyboard.
  const board = host.getByRole('application', { name: 'Carrom board' });
  await expect(board).toBeFocused();
  await host.keyboard.down('Space');
  await host.waitForTimeout(600);
  await host.keyboard.up('Space');
  await host.keyboard.press('Enter');

  await settled(host, friend);
  expect(await scores(friend)).toBe(await scores(host));
  // Whoever's turn it is now, the two devices agree.
  const hostToPlay = (await prompt(host).textContent())?.includes('Your turn') ?? false;
  await expect(prompt(friend)).toContainText(hostToPlay ? "Opponent's turn" : 'Your turn');
});

test('a player who reloads takes their seat back', async ({ browser }) => {
  const { host, friend } = await inviteAndJoin(browser);
  const before = await scores(friend);
  await friend.reload();
  await boardDrawn(friend);
  await expect(prompt(friend)).toContainText("Opponent's turn");
  expect(await scores(friend)).toBe(before);
  // Once the friend is back, the host no longer sees them as away.
  await expect(host.locator('[data-online-notice]')).toBeHidden({ timeout: 10_000 });
});

test('leaving mid-match hands the other player the win', async ({ browser }) => {
  const { host, friend } = await inviteAndJoin(browser);
  await host.getByRole('button', { name: 'Pause' }).click();
  const menu = host.getByRole('dialog', { name: 'Menu' });
  await menu.getByRole('button', { name: 'Leave Game' }).click();
  await host
    .getByRole('dialog', { name: 'Leave this online game?' })
    .getByRole('button', { name: 'Leave Game' })
    .click();
  await expect(titleScreen(host)).toBeVisible();

  const won = friend.getByRole('dialog', { name: 'You win the match' });
  await expect(won).toBeVisible();
  await expect(won).toContainText('Your opponent left the game.');
  await won.getByRole('button', { name: 'Main Menu' }).click();
  await expect(titleScreen(friend)).toBeVisible();
});

test('quick match pairs two players who want the same game', async ({ browser }) => {
  const first = await newPlayer(browser);
  const second = await newPlayer(browser);
  for (const page of [first, second]) {
    await page.goto('/');
    await titleScreen(page).getByRole('button', { name: 'Play Online' }).click();
    // An unusual choice, so the test doesn't meet players from other tests.
    await onlineDialog(page).getByText('15 s', { exact: true }).click();
    await onlineDialog(page).getByText('Standard', { exact: true }).click();
    await onlineDialog(page).getByText('First to 29', { exact: true }).click();
    await onlineDialog(page).getByRole('button', { name: 'Find an Opponent' }).click();
  }
  await boardDrawn(first);
  await boardDrawn(second);
  await expect(prompt(first)).toContainText(/Your turn|Opponent's turn/);
  await expect(prompt(second)).toContainText(/Your turn|Opponent's turn/);
});

test('cancelling an invite returns to the title screen', async ({ page }) => {
  await page.goto('/');
  await titleScreen(page).getByRole('button', { name: 'Play Online' }).click();
  await onlineDialog(page).getByRole('button', { name: 'Invite a Friend' }).click();
  await expect(onlineDialog(page).getByText('Waiting for your friend to join...')).toBeVisible();
  await onlineDialog(page).getByRole('button', { name: 'Cancel' }).click();
  await expect(titleScreen(page)).toBeVisible();
});

test('an invite link to a game that has gone says so', async ({ page }) => {
  await page.goto(`/#join=${'A'.repeat(22)}`);
  await expect(onlineDialog(page).getByRole('alert')).toContainText(
    "That game has ended, or the link isn't right.",
  );
  await onlineDialog(page).getByRole('button', { name: 'Main Menu' }).click();
  await expect(titleScreen(page)).toBeVisible();
});
