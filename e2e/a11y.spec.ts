import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { menuItem, openGame, startAiming, titleScreen } from './game';

// WCAG 2.2 AA checks on every screen, in daylight and evening colours. The 3D
// board itself is a picture to axe; its text alternative and keys are checked
// in keyboard.spec.ts.
const WCAG = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(WCAG).analyze();
  const summary = violations.map(
    (rule) => `${rule.id}: ${rule.nodes.map((node) => node.target.join(' ')).join(', ')}`,
  );
  expect(summary).toEqual([]);
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme === 'dark' ? 'evening' : 'daylight'} colours`, () => {
    test.beforeEach(async ({ page }, testInfo) => {
      test.skip(testInfo.project.name !== 'desktop-chrome', 'The same page everywhere');
      await page.emulateMedia({ colorScheme: scheme });
    });

    test('the title screen', async ({ page }) => {
      await page.goto('/');
      await expect(titleScreen(page)).toBeVisible();
      await expectAccessible(page);
    });

    test('the game, while aiming', async ({ page }) => {
      await openGame(page);
      await startAiming(page);
      await expect(page.getByRole('meter', { name: 'Shot power' })).toBeVisible();
      await expectAccessible(page);
    });

    for (const [opened, button] of [
      ['Paused', null],
      ['Settings', 'Settings'],
      ['How to Play', 'How to Play'],
      ['Stats', 'Stats'],
      ['New Game', 'New Game'],
    ] as const) {
      test(`the ${opened} dialog`, async ({ page }) => {
        await openGame(page);
        const item = await menuItem(page, button ?? 'Resume');
        if (button) await item.click();
        await expect(page.getByRole('dialog', { name: opened })).toBeVisible();
        await expectAccessible(page);
      });
    }
  });
}
