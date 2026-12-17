import { expect, test, type Page } from '@playwright/test';
import { pauseMenu, titleScreen } from './game';

/** Presses Tab until the focused element's text is `name`. */
async function tabTo(page: Page, name: string) {
  for (let i = 0; i < 40; i++) {
    const focused = await page.evaluate(() => document.activeElement?.textContent.trim());
    if (focused === name) return;
    await page.keyboard.press('Tab');
  }
  throw new Error(`Couldn't reach "${name}" with Tab`);
}

const board = (page: Page) => page.getByRole('application', { name: 'Carrom board' });

test.describe('playing by keyboard alone', () => {
  test.beforeEach(({ isMobile }) => {
    test.skip(isMobile, 'Phones have no keyboard');
  });

  test('from the title screen to a shot, with every step announced', async ({ page }) => {
    await page.goto('/');
    await expect(titleScreen(page)).toBeVisible();
    await tabTo(page, 'Two Players');
    await page.keyboard.press('Enter');
    await tabTo(page, 'Start');
    await page.keyboard.press('Enter');

    // The board takes the keyboard, and says how to play.
    await expect(board(page)).toBeFocused();
    await expect(board(page)).toHaveAccessibleDescription(/left and right arrows/);
    await expect(page.getByText('← → place · A D aim · Space power · Enter shoot')).toBeVisible();

    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('ArrowLeft');
    await page.keyboard.press('KeyD');
    await page.keyboard.down('Space');
    await page.waitForTimeout(500);
    await page.keyboard.up('Space');
    await expect(page.getByText('Release to shoot!')).toBeVisible();
    const power = Number(
      await page.getByRole('meter', { name: 'Shot power' }).getAttribute('aria-valuenow'),
    );
    expect(power).toBeGreaterThan(20);

    await page.keyboard.press('Enter');
    await expect(page.getByText('Waiting for pieces to stop...')).toBeVisible();
    await expect(page.getByText(/turn - Drag sideways to place/)).toBeVisible({ timeout: 20_000 });
    await expect(
      page.getByRole('status').filter({ hasText: /Turn passes|Another turn|Foul/ }),
    ).toBeAttached();
  });

  test('Escape pauses, closes each dialog in turn, and gives the keyboard back to the board', async ({
    page,
  }) => {
    await page.goto('/');
    await tabTo(page, 'Two Players');
    await page.keyboard.press('Enter');
    await tabTo(page, 'Start');
    await page.keyboard.press('Enter');
    await expect(board(page)).toBeFocused();

    await page.keyboard.press('Escape');
    await expect(pauseMenu(page)).toBeVisible();
    await tabTo(page, 'Settings');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog', { name: 'Settings' })).toBeHidden();
    await expect(pauseMenu(page).getByRole('button', { name: 'Settings' })).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(pauseMenu(page)).toBeHidden();
    await expect(board(page)).toBeFocused();
  });

  test('a shot too gentle to play is announced, not taken', async ({ page }) => {
    await page.goto('/');
    await tabTo(page, 'Two Players');
    await page.keyboard.press('Enter');
    await tabTo(page, 'Start');
    await page.keyboard.press('Enter');

    await page.keyboard.press('KeyA');
    for (let i = 0; i < 12; i++) await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('status').filter({ hasText: 'Too gentle' })).toBeAttached();
    await expect(page.getByText('Waiting for pieces to stop...')).toBeHidden();
  });
});
