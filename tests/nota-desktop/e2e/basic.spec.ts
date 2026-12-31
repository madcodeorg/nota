import { test } from '@nota-test/kit/electron';
import { importFile } from '@nota-test/kit/utils/attachment';
import {
  clickNewPageButton,
  getBlockSuiteEditorTitle,
} from '@nota-test/kit/utils/page-logic';
import { clickSideBarSettingButton } from '@nota-test/kit/utils/sidebar';
import { createLocalWorkspace } from '@nota-test/kit/utils/workspace';
import type { Page } from '@playwright/test';
import { expect } from '@playwright/test';

const historyShortcut = async (page: Page, command: 'goBack' | 'goForward') => {
  await page.keyboard.press(
    command === 'goBack' ? 'ControlOrMeta+[' : 'ControlOrMeta+]'
  );
};

test('new page', async ({ page, workspace }) => {
  await clickNewPageButton(page);
  const flavour = (await workspace.current()).meta.flavour;
  expect(flavour).toBe('local');
});

test('Home keeps recent notes accessible through the compact sidebar', async ({
  page,
}) => {
  await page.addLocatorHandler(
    page.getByTestId('sync-apps-announcement-dismiss'),
    dismiss => dismiss.click()
  );
  const home = page.getByTestId('desktop-home');
  const openHome = page.getByTestId('sidebar-rail-home');
  await openHome.click();
  await expect(home.getByRole('heading', { name: 'Home' })).toBeVisible();
  const recent = home.getByTestId('doc-card').first();
  await expect(recent).toBeVisible();
  const favorite = home.getByRole('button', { name: /^Favorite / }).first();
  await favorite.click();
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Collapse sidebar' }).click();
  await recent.click();
  await expect(home).toBeHidden();
  await openHome.click();
  await expect(favorite).toHaveAttribute('aria-pressed', 'true');
  await page.getByRole('button', { name: 'Expand sidebar' }).click();
  await expect(page.getByTestId('sidebar-recents')).toBeVisible();
});

async function openSettings(page: Page) {
  await page.addLocatorHandler(
    page.getByTestId('sync-apps-announcement-dismiss'),
    dismiss => dismiss.click()
  );
  await page.getByRole('button', { name: 'Settings', exact: true }).click();
  return page.getByTestId('setting-modal');
}

test('AI settings keeps model menus open and the model library usable', async ({
  page,
}) => {
  const modal = await openSettings(page);
  await modal.getByTestId('ai-panel-trigger').click();
  const provider = modal.getByRole('button', { name: 'Provider', exact: true });
  await provider.click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Local' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await expect(provider).toBeFocused();

  const model = modal.getByRole('button', { name: 'Chat model' });
  await model.click();
  await menu.getByRole('menuitem', { name: 'Local endpoint' }).click();
  await expect(model).toHaveText('Local endpoint');
  await model.press('ArrowDown');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(model).toBeFocused();

  const library = modal.getByText('Manage local models');
  await library.click();
  const details = modal.getByText('Technical details').first();
  await details.click();
  await expect(
    modal.getByText('Runtime', { exact: true }).first()
  ).toBeVisible();
  await library.click();
  await expect(details).toBeHidden();
});

test('Settings shows the Nota wordmark and opens the account panel from sign-in', async ({
  page,
}) => {
  const modal = await openSettings(page);
  const sidebar = modal.getByTestId('settings-sidebar');
  const wordmark = sidebar.getByRole('img', { name: 'Nota' });
  await wordmark.evaluate((img: HTMLImageElement) => img.decode());
  await sidebar
    .getByTestId('about-panel-trigger')
    .evaluate(item => item.scrollIntoView());
  await expect(wordmark).toBeInViewport({ ratio: 1 });

  await sidebar.getByRole('button', { name: 'Sign in to Nota' }).click();
  await expect(modal.getByTestId('account-title')).toBeVisible();
});

test('Settings opens setup from About Nota and keeps Editor in the sidebar', async ({
  page,
}) => {
  const modal = await openSettings(page);
  const sidebar = modal.getByTestId('settings-sidebar');
  await expect(sidebar.getByTestId('editor-panel-trigger')).toBeVisible();
  await expect(sidebar.getByText('Set up Nota')).toHaveCount(0);
  await sidebar.getByTestId('about-panel-trigger').click();
  await modal.getByRole('button', { name: 'Set up Nota' }).click();
  await expect(
    modal.getByRole('navigation', { name: 'Setup progress' })
  ).toBeVisible();
});

test('Backup & Sync keeps the export selection when the note picker closes', async ({
  page,
}) => {
  const modal = await openSettings(page);
  await modal.getByTestId('workspace-setting:storage').click();
  const include = modal.getByRole('combobox', { name: 'Include' });
  await expect(include).toHaveValue('workspace');
  await include.selectOption('pages');
  const format = modal.getByRole('combobox', { name: 'Format' });
  await format.selectOption('csv');
  await modal.getByRole('button', { name: 'Choose notes (0)' }).click();
  await page.getByTestId('doc-selector-cancel-button').click();
  await expect(format).toHaveValue('csv');
  await modal.getByRole('button', { name: 'Import options' }).click();
  await expect(modal.getByRole('combobox', { name: 'Source' })).toHaveValue(
    'markdown'
  );
  await modal.getByRole('button', { name: 'Export options' }).click();
  await expect(format).toHaveValue('csv');
});

test('Backup & Sync returns to the selected source after importing a snapshot', async ({
  page,
}) => {
  const modal = await openSettings(page);
  await modal.getByTestId('workspace-setting:storage').click();
  await modal.getByRole('button', { name: 'Import options' }).click();
  const source = modal.getByRole('combobox', { name: 'Source' });
  await source.selectOption('snapshot');
  await importFile(page, 'v1-color-palettes-snapshot.zip', async () => {
    await modal.getByRole('button', { name: 'Choose files' }).click();
  });
  const progress = page.getByTestId('import-dialog');
  await expect(progress.getByText(/Imported \d+ pages?\./)).toBeVisible();
  await progress.getByRole('button', { name: 'Complete' }).click();
  await expect(progress).toBeHidden();
  await expect(source).toHaveValue('snapshot');
});

test('Settings keeps the close button out of the sidebar layout', async ({
  page,
}) => {
  const modal = await openSettings(page);
  const close = modal.getByTestId('modal-close-button');
  await expect(close).toBeVisible();

  // Production can emit the base button rule after the modal styles.
  await page.addStyleTag({
    content: '[data-testid="modal-close-button"] { position: relative; }',
  });
  await expect(close).toHaveCSS('position', 'absolute');
  await close.click();
  await expect(modal).toBeHidden();
});

test('app sidebar router forward/back', async ({ page }) => {
  // create pages
  await page.waitForTimeout(500);
  await clickNewPageButton(page);
  const title = getBlockSuiteEditorTitle(page);
  await title.focus();
  await title.pressSequentially('test1', {
    delay: 100,
  });
  await page.waitForTimeout(500);
  await clickNewPageButton(page);

  await title.focus();
  await title.pressSequentially('test2', {
    delay: 100,
  });
  await page.waitForTimeout(500);
  await clickNewPageButton(page);
  await title.focus();
  await title.pressSequentially('test3', {
    delay: 100,
  });
  await expect(getBlockSuiteEditorTitle(page)).toHaveText('test3');

  await page.click('[data-testid="app-navigation-button-back"]');
  await page.click('[data-testid="app-navigation-button-back"]');
  await expect(getBlockSuiteEditorTitle(page)).toHaveText('test1');
  await page.click('[data-testid="app-navigation-button-forward"]');
  await page.click('[data-testid="app-navigation-button-forward"]');
  await expect(getBlockSuiteEditorTitle(page)).toHaveText('test3');
  await historyShortcut(page, 'goBack');
  await historyShortcut(page, 'goBack');
  await expect(getBlockSuiteEditorTitle(page)).toHaveText('test1');
  await historyShortcut(page, 'goForward');
  await historyShortcut(page, 'goForward');
  await expect(getBlockSuiteEditorTitle(page)).toHaveText('test3');
});

test('clientBorder value should disable by default on window', async ({
  page,
}) => {
  await clickSideBarSettingButton(page);
  await page.waitForTimeout(1000);
  const settingItem = page.locator(
    '[data-testid="client-border-style-trigger"]'
  );
  expect(await settingItem.locator('input').inputValue()).toEqual(
    process.platform === 'win32' ? 'off' : 'on'
  );
});

test('app theme', async ({ page, electronApp }) => {
  const root = page.locator('html');
  {
    const themeMode = await root.evaluate(element => element.dataset.theme);
    expect(themeMode).toBe('light');

    const theme = await electronApp.evaluate(({ nativeTheme }) => {
      return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
    });

    expect(theme).toBe('light');
  }

  {
    await page.getByTestId('settings-modal-trigger').click();
    await page.getByTestId('appearance-panel-trigger').click();
    await page.waitForTimeout(50);
    await page.getByTestId('dark-theme-trigger').click();
    const themeMode = await root.evaluate(element => element.dataset.theme);
    expect(themeMode).toBe('dark');
    const theme = await electronApp.evaluate(({ nativeTheme }) => {
      return nativeTheme.shouldUseDarkColors ? 'dark' : 'light';
    });
    expect(theme).toBe('dark');
  }
});

test('windows only check', async ({ page }) => {
  const windowOnlyUI = page.locator('[data-platform-target=win32]');
  if (process.platform === 'win32') {
    await expect(windowOnlyUI.first()).toBeVisible();
  } else {
    await expect(windowOnlyUI.first()).not.toBeVisible();
  }
});

test('delete workspace', async ({ page }) => {
  await clickNewPageButton(page);

  await createLocalWorkspace({ name: 'Delete Me' }, page);
  await page.waitForTimeout(1000);
  await clickSideBarSettingButton(page);
  await page.getByTestId('workspace-setting:preference').click();
  await expect(page.getByTestId('workspace-name-input')).toHaveValue(
    'Delete Me'
  );
  await page.getByTestId('delete-workspace-button').click();
  await page.getByTestId('delete-workspace-input').fill('Delete Me');
  await page.getByTestId('delete-workspace-confirm-button').click();
  await expect(page.getByTestId('workspace-name')).toContainText(
    'Demo Workspace'
  );
});
