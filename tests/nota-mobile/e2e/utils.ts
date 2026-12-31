import { expect, type Locator, type Page } from '@playwright/test';

export async function openHomeSection(
  page: Page,
  name: 'folders' | 'favorites' | 'tags'
) {
  const hub = page.getByTestId('home-workspace-hub');
  const tab = hub.getByTestId(`home-tab-${name}`);
  await tab.tap();
  await expect(tab).toHaveAttribute('aria-selected', 'true');
  return hub;
}

export async function getAttrOfActiveElement(
  page: Page,
  attrName = 'data-testid'
) {
  return await page.evaluate(name => {
    const el = document.activeElement;
    return el ? el.getAttribute(name) : '';
  }, attrName);
}

/**
 * Open the context menu of an navigation panel node
 * @returns Menu Locator
 */
export async function openNavigationPanelNodeMenu(page: Page, node: Locator) {
  await node.getByTestId('menu-trigger').tap();
  const menu = page.getByRole('dialog');
  await expect(menu).toBeVisible();
  return menu;
}

export async function openTab(
  page: Page,
  name: 'Home' | 'Library' | 'Journal' | 'New note' | 'Nota AI'
) {
  const tab = page.locator('#app-tabs').getByRole('tab', { name });
  await expect(tab).toBeVisible();
  await tab.click();

  if (name === 'New note') {
    await expect(page.locator('.affine-page-viewport')).toBeVisible();
  } else {
    await expect(tab).toHaveAttribute('aria-selected', 'true');
  }
}
