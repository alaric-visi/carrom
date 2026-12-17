import { expect, test } from '@playwright/test';
import {
  aimFrom,
  canvasOf,
  menuItem,
  openGame,
  pixelDifference,
  startAiming,
  toast,
  waitForTurnToResolve,
} from './game';

test('shows the power while aiming', async ({ page }) => {
  await openGame(page);

  await startAiming(page);

  await expect(page.getByText(/Power: \d+%/)).toBeVisible({ timeout: 2_000 });
  await expect(page.getByRole('meter', { name: 'Shot power' })).toHaveAttribute(
    'aria-valuenow',
    /\d+/,
  );
});

test('Restart puts every piece back where it started', async ({ page }) => {
  await openGame(page);
  const freshBoard = await canvasOf(page).screenshot();

  await startAiming(page);
  await page.mouse.up();
  await waitForTurnToResolve(page);
  await (await menuItem(page, 'Restart')).click();
  await page
    .getByRole('dialog', { name: 'Restart this game?' })
    .getByRole('button', { name: 'Restart' })
    .click();
  // The last shot's result has gone with it.
  await expect(toast(page).filter({ hasText: /Turn passes|Another turn|Foul/ })).toHaveCount(0);

  // Polling also gives the camera time to swing back to player 1.
  await expect
    .poll(async () => pixelDifference(freshBoard, await canvasOf(page).screenshot()), {
      timeout: 5_000,
    })
    .toBeLessThan(0.005);
});

test('a striker sent into a corner pocket is a foul', async ({ page }) => {
  await openGame(page);

  // Pull back up and to the left, sending the striker towards the
  // bottom-right pocket along a path clear of the coins.
  await aimFrom(page, [-1.18, 1.59]);
  await page.mouse.up();

  await expect(toast(page)).toContainText(/Foul! Striker pocketed/, { timeout: 20_000 });
});

test('releasing the pointer outside the board still takes the shot', async ({ page }) => {
  await openGame(page);

  await startAiming(page);
  const footer = await page.locator('footer').boundingBox();
  if (!footer) throw new Error('No footer');
  await page.mouse.move(footer.x + footer.width / 2, footer.y + footer.height / 2, { steps: 4 });
  await page.mouse.up();

  await expect(page.getByText('Waiting for pieces to stop...')).toBeVisible();
});
