import { expect, test, type Page } from '@playwright/test';
import { menuItem, openGame, pauseMenu, toast } from './game';

/** Opens New Game from the pause menu, picks each option by its label, and starts. */
async function newGame(page: Page, options: readonly string[]) {
  await (await menuItem(page, 'New Game')).click();
  const dialog = page.getByRole('dialog', { name: 'New Game' });
  await expect(dialog).toBeVisible();
  for (const option of options) await dialog.getByText(option, { exact: true }).click();
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(dialog).toBeHidden();
}

test('the computer takes its turn when the shot clock runs out on yours', async ({ page }) => {
  test.slow();
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));
  await openGame(page);

  await newGame(page, ['Vs computer', 'Easy', '15 s']);
  await expect(page.getByText('Your turn - Drag sideways to place, back to aim')).toBeVisible();
  await expect(page.getByRole('timer', { name: 'Shot clock' })).toBeVisible();

  await expect(toast(page)).toContainText("Time's up! Turn passes.", { timeout: 20_000 });
  // The computer's thinking runs in a Web Worker, which the security policy must allow.
  await expect(page.getByText('Computer is thinking...')).toBeVisible();
  await expect(page.getByText(/Computer is aiming|Waiting for pieces to stop/)).toBeVisible({
    timeout: 10_000,
  });
  expect(errors).toEqual([]);
});

test('standard rules start with a toss for the break', async ({ page }) => {
  await openGame(page);

  await newGame(page, ['Standard']);

  await expect(toast(page)).toContainText(/Player [12] won the toss and breaks with white\./);
  const cards = page.getByRole('list', { name: 'Players' }).getByRole('listitem');
  await expect(cards.first()).toContainText('9 left');
});

test('cancelling New Game goes back to the pause menu, and the game carries on', async ({
  page,
}) => {
  await openGame(page);

  await (await menuItem(page, 'New Game')).click();
  await page
    .getByRole('dialog', { name: 'New Game' })
    .getByText('Practice', { exact: true })
    .click();
  await page.keyboard.press('Escape');

  await expect(page.getByRole('dialog', { name: 'New Game' })).toBeHidden();
  await pauseMenu(page).getByRole('button', { name: 'Resume' }).click();
  await expect(page.getByRole('list', { name: 'Players' })).toContainText('Player 2');
  await expect(page.getByText(/Player 1's turn/)).toBeVisible();
});

test('practice counts shots, with no opponent', async ({ page }) => {
  await openGame(page);

  await newGame(page, ['Practice']);

  await expect(page.getByText('Pocketed: 0 · Shots: 0')).toBeVisible();
  await expect(page.getByText('Your turn - Drag sideways to place, back to aim')).toBeVisible();
});

test('stats open in a dialog and close again', async ({ page }) => {
  await openGame(page);

  await (await menuItem(page, 'Stats')).click();
  const dialog = page.getByRole('dialog', { name: 'Stats' });
  await expect(dialog.getByText('Saved on this device only.')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();

  await expect(dialog).toBeHidden();
});
