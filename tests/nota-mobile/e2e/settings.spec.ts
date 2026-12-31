import { test } from '@nota-test/kit/playwright';
import { expect, type Page } from '@playwright/test';

const openSettings = async (page: Page) => {
  await page.goto('/');
  await page.getByTestId('mobile-setup-skip').tap();
  await page.getByTestId('settings-button').tap();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByText('Settings', { exact: true })).toBeVisible();
  return dialog;
};

test('Settings shows the Nota wordmark and opens the account panel', async ({
  page,
}) => {
  const dialog = await openSettings(page);
  const wordmark = dialog.getByRole('img', { name: 'Nota', exact: true });
  await wordmark.evaluate((img: HTMLImageElement) => img.decode());
  await expect(wordmark).toBeInViewport({ ratio: 1 });
  await dialog.getByRole('button', { name: 'Sign in to Nota' }).tap();
  await expect(page.getByText('Nota account', { exact: true })).toBeVisible();
});

test('can reopen the mobile setup guide from About', async ({ page }) => {
  const dialog = await openSettings(page);
  await dialog
    .getByTestId('mobile-about')
    .getByRole('button', { name: 'Mobile setup guide' })
    .tap();
  await expect(page.getByTestId('mobile-setup-dialog')).toBeVisible();
});

test('can change theme', async ({ page }) => {
  await openSettings(page);
  const select = page
    .getByTestId('setting-row')
    .filter({
      hasText: 'Color mode',
    })
    .getByTestId('native-dropdown-select-trigger');

  await select.selectOption('light');
  await select.selectOption('dark');

  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});
