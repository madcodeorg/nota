import { test } from '@nota-test/kit/playwright';
import { expect } from '@playwright/test';

import { openTab } from './utils';

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL(/\/home/);
});

test('Home shows one set of actions with the new note button in the middle', async ({
  page,
}) => {
  const dock = page.getByRole('tablist', { name: 'Navigation' });
  const actions = dock.getByRole('tab');
  const names = ['Home', 'Library', 'New note', 'Journal', 'Nota AI'];
  await expect(actions).toHaveCount(names.length);
  for (const [index, name] of names.entries()) {
    await expect(actions.nth(index)).toHaveAccessibleName(name);
    await expect(actions.nth(index)).toBeInViewport();
  }
  await expect(page.getByTestId('home-quick-new-page')).toHaveCount(1);
  await expect(page.getByTestId('home-quick-journal')).toHaveCount(0);
  await expect(page.getByTestId('home-quick-ai')).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Settings' })).toBeVisible();
  await page.getByRole('button', { name: 'Search notes' }).tap();
  await expect(page).toHaveURL(/\/search/);
});

test('Recent uses compact rows with separate stars and opens All notes', async ({
  page,
}) => {
  const recent = page.getByTestId('recent-docs');
  const docs = recent.getByTestId('recent-docs-list').getByTestId('doc-card');
  await expect(docs.first()).toBeVisible();
  await expect(docs.first()).toHaveAttribute('data-doc-id', /.+/);
  expect(await docs.count()).toBeLessThanOrEqual(4);
  await expect(docs.getByRole('button')).toHaveCount(0);
  await expect(recent.locator('button[aria-pressed]')).toHaveCount(
    await docs.count()
  );
  await recent.getByRole('button', { name: 'All notes' }).tap();
  await expect(page).toHaveURL(/\/all/);
  await expect(page.getByRole('tab', { name: 'Library' })).toHaveAttribute(
    'aria-selected',
    'true'
  );
});

test('Library keeps all notes, collections, tags and trash accessible', async ({
  page,
}) => {
  await openTab(page, 'Library');
  const library = page.getByRole('navigation', { name: 'Library' });
  await expect(
    library.getByRole('link', { name: 'All notes' })
  ).toHaveAttribute('aria-current', 'page');
  await library.getByRole('link', { name: 'Collections' }).tap();
  await expect(page).toHaveURL(/\/collection/);
  await library.getByRole('link', { name: 'Tags' }).tap();
  await expect(page).toHaveURL(/\/tag/);
  await page.getByRole('link', { name: 'Trash' }).tap();
  await expect(page).toHaveURL(/\/trash/);
});
