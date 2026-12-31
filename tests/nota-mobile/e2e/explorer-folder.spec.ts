import { test } from '@nota-test/kit/playwright';
import { expect, type Locator, type Page } from '@playwright/test';

import {
  getAttrOfActiveElement,
  openHomeSection,
  openNavigationPanelNodeMenu,
} from './utils';

const locateFolder = async (scope: Page | Locator, name: string) => {
  return scope.locator(
    `[data-role="navigation-panel-folder"][aria-label="${name}"]`
  );
};

/**
 * Check rename input is focused
 */
const isRenameInputFocused = async (page: Page) => {
  const focusElTestid = await getAttrOfActiveElement(page);
  expect(focusElTestid).toEqual('rename-input');
};

const createRootFolder = async (page: Page, name: string) => {
  await page.goto('/');
  const section = await openHomeSection(page, 'folders');
  await section.getByRole('button', { name: 'New folder' }).tap();
  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await isRenameInputFocused(page);
  await page.keyboard.type(name);
  await dialog.getByTestId('rename-confirm').tap();
  await expect(dialog).not.toBeVisible();
  const node = await locateFolder(section, name);
  return node;
};

const createSubFolder = async (page: Page, parent: Locator, name: string) => {
  const menu = await openNavigationPanelNodeMenu(page, parent);
  await menu.getByTestId('create-subfolder').tap();

  const dialog = page.getByRole('dialog');
  await expect(dialog).toBeVisible();
  await isRenameInputFocused(page);
  await page.keyboard.type(name);
  await dialog.getByTestId('rename-confirm').tap();
  await expect(dialog).not.toBeVisible();
  const node = await locateFolder(parent, name);
  return node;
};

test('create a folder', async ({ page }) => {
  const node = await createRootFolder(page, 'Test Folder');
  await expect(node).toBeVisible();
});

test('create a sub folder', async ({ page }) => {
  const parent = await createRootFolder(page, 'Parent Folder');
  await expect(parent).toBeVisible();
  await parent.tap();
  const child = await createSubFolder(page, parent, 'Child Folder');
  await expect(child).toBeVisible();
});

test('create a folder and rename it', async ({ page }) => {
  const originalName = 'Test Folder';
  const appendedName = ' Renamed';

  const folder = await createRootFolder(page, originalName);
  const menu = await openNavigationPanelNodeMenu(page, folder);
  await menu.getByTestId('rename-folder').tap();
  await isRenameInputFocused(page);
  await page.keyboard.type(appendedName);
  await menu.getByTestId('rename-confirm').tap();

  const renamedFolder = await locateFolder(page, originalName + appendedName);
  await expect(folder).not.toBeVisible();
  await expect(renamedFolder).toBeVisible();
});
