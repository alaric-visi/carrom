import { expect, test } from '@playwright/test';
import { THEME_ORDER, type BoardThemeName } from '../src/render/themes';
import { openGame, withPreferences } from './game';

// Pictures of the board, to catch unintended changes to its look: every theme,
// every quality tier, and daylight as well as evening.
//
// WebGL draws slightly differently on each OS and GPU, so the reference
// pictures are kept per platform (e2e/visual.spec.ts-snapshots/) and CI, which
// has none for its platform, skips these. Run them with `npm run test:visual`.
// After a deliberate change to the look, check the new pictures in the report,
// then save them with `npm run test:visual -- --update-snapshots`.

interface Look {
  readonly theme: BoardThemeName;
  readonly quality: 'high' | 'medium' | 'low';
  readonly scheme: 'light' | 'dark';
}

const LOOKS: readonly Look[] = [
  ...THEME_ORDER.map((theme): Look => ({ theme, quality: 'high', scheme: 'dark' })),
  { theme: 'classic', quality: 'high', scheme: 'light' },
  { theme: 'classic', quality: 'medium', scheme: 'dark' },
  { theme: 'classic', quality: 'low', scheme: 'dark' },
];

test.use({ viewport: { width: 640, height: 560 } });

for (const { theme, quality, scheme } of LOOKS) {
  test(`the ${theme} board, ${quality} quality, ${scheme === 'dark' ? 'evening' : 'daylight'}`, async ({
    page,
  }, testInfo) => {
    test.skip(testInfo.project.name !== 'desktop-chrome', 'One screen size is enough');
    test.skip(Boolean(process.env.CI), 'No reference pictures for the CI platform');
    await page.emulateMedia({ colorScheme: scheme });
    await withPreferences(page, { boardTheme: theme });
    await openGame(page, `/?quality=${quality}`);
    // The handover banner shows for a moment at the start: wait for it to go.
    await expect(page.getByText('Player 1 breaks', { exact: true })).toBeHidden();
    await expect(page).toHaveScreenshot(`${theme}-${quality}-${scheme}.png`, {
      maxDiffPixelRatio: 0.01,
    });
  });
}
