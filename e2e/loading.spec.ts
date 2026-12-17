import { expect, test } from '@playwright/test';
import { canvasOf, startFromTitle, titleScreen } from './game';

// The 3D scene's code is a separate download from the page around it.
const SCENE_CHUNK = '**/assets/Scene-*.js';

test.describe('loading the board', () => {
  test('the page is usable while the board downloads', async ({ page }) => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(SCENE_CHUNK, async (route) => {
      await held;
      await route.continue();
    });

    await page.goto('/');
    await expect(page.getByText('Setting up the board...')).toBeVisible();
    await expect(titleScreen(page).getByRole('button', { name: 'Two Players' })).toBeEnabled();

    release();
    await expect(canvasOf(page)).toBeVisible();
    await expect(page.getByText('Setting up the board...')).toBeHidden();
  });

  test('a board that fails to download can be retried', async ({ page }) => {
    await page.route(SCENE_CHUNK, (route) => route.abort());
    await page.goto('/');
    await expect(page.getByRole('alert')).toContainText("The board couldn't be shown");
    await startFromTitle(page);
    await expect(page.getByRole('button', { name: 'Reload' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeEnabled();
  });
});
