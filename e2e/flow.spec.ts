import { expect, test, type Page } from '@playwright/test';
import {
  changeSettings,
  menuItem,
  openGame,
  pauseMenu,
  startAiming,
  startFromTitle,
  titleScreen,
  waitForTurnToResolve,
} from './game';

const clock = (page: Page) => page.getByRole('timer', { name: 'Shot clock' });

/** Takes one shot, so a game is in progress. */
async function takeAShot(page: Page) {
  await startAiming(page);
  await page.mouse.up();
  await waitForTurnToResolve(page);
}

test('the title screen leads to a game with the chosen mode', async ({ page }) => {
  await page.goto('/');
  await titleScreen(page).getByRole('button', { name: 'Play the Computer' }).click();
  const dialog = page.getByRole('dialog', { name: 'New Game' });
  await expect(dialog.getByRole('radio', { name: 'Vs computer' })).toBeChecked();
  await dialog.getByRole('button', { name: 'Start' }).click();
  await expect(page.getByText('Your turn - Drag sideways to place, back to aim')).toBeVisible();
});

test('pausing stops the shot clock', async ({ page }) => {
  await page.goto('/');
  await startFromTitle(page, 'Two Players', ['15 s']);
  await expect(clock(page)).toHaveText('15s');
  await expect(clock(page)).not.toHaveText('15s', { timeout: 3_000 });

  await page.getByRole('button', { name: 'Pause' }).click();
  const shown = await clock(page).textContent();
  await page.waitForTimeout(2_500);
  expect(await clock(page).textContent()).toBe(shown);

  await pauseMenu(page).getByRole('button', { name: 'Resume' }).click();
  await expect(clock(page)).not.toHaveText(shown ?? '', { timeout: 3_000 });
});

test('leaving a game in progress asks first', async ({ page }) => {
  await openGame(page);
  await takeAShot(page);

  await (await menuItem(page, 'Main Menu')).click();
  const confirm = page.getByRole('dialog', { name: 'Leave this game?' });
  await confirm.getByRole('button', { name: 'Keep Playing' }).click();
  await expect(confirm).toBeHidden();
  await expect(pauseMenu(page)).toBeVisible();

  await pauseMenu(page).getByRole('button', { name: 'Main Menu' }).click();
  await confirm.getByRole('button', { name: 'Leave Game' }).click();
  await expect(titleScreen(page)).toBeVisible();
});

test("leaving before the first shot doesn't ask", async ({ page }) => {
  await openGame(page);
  await (await menuItem(page, 'Main Menu')).click();
  await expect(titleScreen(page)).toBeVisible();
});

test('a hidden tab pauses the game', async ({ page }) => {
  await openGame(page);
  await page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(pauseMenu(page)).toBeVisible();
});

test('settings apply at once and are kept for next time', async ({ page }) => {
  await openGame(page);
  await changeSettings(page, { 'Controls on the': 'Left', Colours: 'Evening' });
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-hand', 'left');
  await expect(html).toHaveClass(/\bdark\b/);

  await page.reload();
  await expect(html).toHaveAttribute('data-hand', 'left');
  await expect(html).toHaveClass(/\bdark\b/);
});

test('Reduced motion is honoured from the settings', async ({ page }) => {
  await openGame(page);
  await changeSettings(page, { Motion: 'Reduced' });
  await expect(page.locator('html')).toHaveClass(/\breduce-motion\b/);
});

test('a browser without WebGL is told so, and the menus still work', async ({ page }) => {
  await page.addInitScript(() => {
    // Called below with the canvas as `this`.
    // eslint-disable-next-line @typescript-eslint/unbound-method
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      type: string,
      ...rest: unknown[]
    ) {
      if (type.startsWith('webgl')) return null;
      return (original as (...args: unknown[]) => unknown).call(this, type, ...rest);
    } as typeof original;
  });
  await page.goto('/');
  await startFromTitle(page);
  await expect(page.getByRole('alert')).toContainText("3D graphics aren't available");
  await expect(page.locator('canvas')).toHaveCount(0);
  await expect(await menuItem(page, 'How to Play')).toBeVisible();
});
