import { expect, test, type Page } from '@playwright/test';
import { titleScreen } from './game';

const coach = (page: Page) => page.getByRole('complementary', { name: 'Lesson' });

async function startLesson(page: Page) {
  await page.goto('/');
  await titleScreen(page).getByRole('button', { name: 'Learn to Play' }).click();
  await expect(coach(page)).toContainText('Step 1 of 5');
}

test('the lesson walks through a first pot, step by step', async ({ page }) => {
  await startLesson(page);
  await expect(coach(page)).toContainText('Slide the striker to the left end');

  // To the end of the baseline, then about 6° left: the cut that pots the lesson's coin.
  for (let i = 0; i < 24; i++) await page.keyboard.press('ArrowLeft');
  await expect(coach(page)).toContainText('Step 2 of 5');
  for (let i = 0; i < 3; i++) await page.keyboard.press('KeyA');
  await expect(coach(page)).toContainText('Step 4 of 5');
  await page.keyboard.press('Enter');

  await expect(coach(page)).toContainText('You potted it!', { timeout: 20_000 });
  await coach(page).getByRole('button', { name: 'Keep Practising' }).click();
  await expect(coach(page)).toBeHidden();
  await expect(page.getByText(/Pocketed: 1 · Shots: 1/)).toBeVisible();

  // Done once: the title screen no longer leads with it.
  await page.reload();
  await expect(titleScreen(page).getByRole('button', { name: 'Two Players' })).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem('carrom-preferences'))).toContain(
    '"lessonSeen":true',
  );
});

test('the lesson can be skipped, back to the title screen', async ({ page }) => {
  await startLesson(page);
  await coach(page).getByRole('button', { name: 'Skip Lesson' }).click();
  await expect(titleScreen(page)).toBeVisible();
});
