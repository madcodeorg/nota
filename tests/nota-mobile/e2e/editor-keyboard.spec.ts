import { test } from '@nota-test/kit/playwright';
import { expect } from '@playwright/test';

import { resizeKeyboard } from './utils/keyboard';

test('keeps the keyboard toolbar when Return moves from title to body', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('home-quick-new-page').tap();
  const title = page.locator('doc-title [contenteditable=true]').first();
  await title.tap();
  await page.keyboard.insertText('Keyboard toolbar');
  await expect(title).toHaveText('Keyboard toolbar');
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('Body after Return');

  await expect(page.locator('affine-paragraph').first()).toContainText(
    'Body after Return'
  );
  await expect(
    page.locator('affine-keyboard-toolbar .item-container icon-button').first()
  ).toBeVisible();
});

test('formatting controls keep the typed selection across compatibility mouse events', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('home-quick-new-page').tap();
  const paragraph = page
    .locator('affine-paragraph [contenteditable=true]')
    .first();
  await paragraph.tap();
  await page.keyboard.insertText('Before ');
  await resizeKeyboard(page, 300);
  const items = page.locator(
    'affine-keyboard-toolbar .item-container icon-button'
  );
  const format = items.nth(1);
  const emptySpacer = page.locator(
    'affine-keyboard-tool-panel[data-keyboard-visible]:not([data-panel-open])'
  );
  // WebKit can hit the empty spacer during keyboard panning, then a button
  // after it settles. Neither compatibility mousedown should steal the caret.
  for (const target of [emptySpacer, format.locator('svg')]) {
    const canceled = await target.evaluate(
      el =>
        !el.dispatchEvent(
          new MouseEvent('mousedown', { bubbles: true, cancelable: true })
        )
    );
    expect(canceled).toBe(true);
  }
  await format.tap();
  // In the formatting row, Bold follows Back and the block type selector.
  await items.nth(2).tap();
  await page.keyboard.insertText('bold');
  await expect(paragraph).toHaveText('Before bold');
  const formatted = paragraph.getByText('bold', { exact: true }).last();
  await expect(formatted).toHaveCSS('font-weight', '700');
});

test('the keyboard dismissal button ends title and body editing', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('home-quick-new-page').tap();
  const title = page.locator('doc-title [contenteditable=true]').first();
  const paragraph = page
    .locator('affine-paragraph [contenteditable=true]')
    .first();
  for (const [field, owner] of [
    [title, 'doc-title'],
    [paragraph, 'affine-page-root'],
  ] as const) {
    await field.tap();
    await resizeKeyboard(page, 300);
    const editing = () =>
      page.evaluate(
        selector => Boolean(document.activeElement?.closest(selector)),
        owner
      );
    await expect.poll(editing).toBe(true);
    await page.getByRole('button', { name: 'Hide keyboard' }).tap();
    await expect.poll(editing).toBe(false);
    await resizeKeyboard(page, 0);
  }
});
