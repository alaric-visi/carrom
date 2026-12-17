import { expect, test } from '@playwright/test';
import { menuItem, openGame, startAiming, startFromTitle, titleScreen, toast } from './game';

test('loads without console errors', async ({ page }) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(`${message.text()} (${message.location().url})`);
  });
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('response', (response) => {
    if (response.status() >= 400) errors.push(`HTTP ${response.status()} ${response.url()}`);
  });

  await openGame(page);

  expect(errors).toEqual([]);
});

test('opens on the title screen, then shows the player cards, prompt and pause menu', async ({
  page,
}) => {
  await page.goto('/');
  const title = titleScreen(page);
  for (const name of ['Learn to Play', 'Play the Computer', 'Two Players', 'Practice']) {
    await expect(title.getByRole('button', { name })).toBeVisible();
  }
  await startFromTitle(page);

  await expect(page.getByRole('heading', { name: 'Carrom' })).toBeAttached();
  const cards = page.getByRole('list', { name: 'Players' }).getByRole('listitem');
  await expect(cards).toHaveCount(2);
  await expect(cards.first()).toContainText('Player 1');
  await expect(cards.first()).toContainText('to play');
  await expect(cards.first()).toHaveAttribute('aria-current', 'true');
  await expect(cards.last()).toContainText('0 pts');
  await expect(page.getByText(/Player 1's turn/)).toBeVisible();
  for (const name of ['Resume', 'How to Play', 'Settings', 'Stats', /Fullscreen/, 'Main Menu']) {
    await expect(await menuItem(page, name)).toBeVisible();
  }
});

test('pulling back the striker fires a shot and the turn resolves', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  await openGame(page);

  await startAiming(page);
  await expect(page.getByText('Release to shoot!')).toBeVisible();
  await page.mouse.up();

  await expect(page.getByText('Waiting for pieces to stop...')).toBeVisible();
  await expect(page.getByText(/turn - Drag sideways to place/)).toBeVisible({ timeout: 20_000 });
  // The result of the shot is shown without errors (a re-render loop, say).
  await expect(toast(page)).toContainText(/Turn passes|Another turn|Foul/);
  expect(errors).toEqual([]);
});
