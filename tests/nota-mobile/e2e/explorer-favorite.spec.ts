import { test } from '@nota-test/kit/playwright';
import { expect } from '@playwright/test';

import { openHomeSection } from './utils';

test('starring and unstarring a recent note updates Favorites in place', async ({
  page,
}) => {
  await page.goto('/');
  const recent = page.getByTestId('recent-docs-list');
  const firstNote = recent.getByTestId('doc-card').first();
  await expect(firstNote).toBeVisible();
  const docId = await firstNote.evaluate(el => el.dataset.docId);
  const star = recent.locator('button[aria-pressed]').first();
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await star.tap();
  await expect(star).toHaveAttribute('aria-pressed', 'true');
  await expect(page).toHaveURL(/\/home/);

  const favorites = await openHomeSection(page, 'favorites');
  await expect(favorites.getByTestId('home-segment-add')).toHaveCount(0);
  const node = favorites.getByTestId(`navigation-panel-doc-${docId}`);
  await expect(node).toBeVisible();
  await star.tap();
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await expect(node).toHaveCount(0);
});
