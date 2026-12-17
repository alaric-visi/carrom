import { mkdir } from 'node:fs/promises';
import { expect, test } from '@playwright/test';
import { THEME_ORDER } from '../src/render/themes';
import { openGame, withPreferences } from './game';

// Screenshots of every board theme, for comparing looks between phases.
// Run with: CAPTURE_GALLERY=docs/baseline/phase-5 npx playwright test gallery
// Add QUALITY=low (or medium, high) to pick a quality tier, and SCHEME=dark for
// the lamp-lit evening look rather than daylight.
test('capture each board theme', async ({ page }, testInfo) => {
  const dir = process.env.CAPTURE_GALLERY;
  test.skip(!dir || !/^[\w/-]+$/.test(dir), 'Set CAPTURE_GALLERY to a folder to capture');
  if (!dir) return;
  await mkdir(dir, { recursive: true });
  const quality = process.env.QUALITY ?? '';
  const scheme = process.env.SCHEME === 'dark' ? 'dark' : 'light';
  await page.emulateMedia({ colorScheme: scheme });

  for (const theme of THEME_ORDER) {
    await withPreferences(page, { boardTheme: theme });
    await openGame(page, quality ? `/?quality=${quality}` : '/');
    await page.waitForTimeout(800); // let textures and the camera settle
    const suffix = `-${scheme}${quality ? `-${quality}` : ''}`;
    // JPEG keeps a full gallery to a few megabytes.
    await page.screenshot({
      path: `${dir}/${testInfo.project.name}-${theme}${suffix}.jpg`,
      type: 'jpeg',
      quality: 80,
    });
  }
  expect(THEME_ORDER.length).toBeGreaterThan(1);
});
