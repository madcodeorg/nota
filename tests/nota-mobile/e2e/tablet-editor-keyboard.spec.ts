import { test } from '@nota-test/kit/playwright';
import { expect } from '@playwright/test';

import { resizeKeyboard } from './utils/keyboard';

test('scrolls the long note while the iPad sidebar and page options stay in place', async ({
  page,
}) => {
  await page.goto('/');
  await page.getByTestId('tablet-new-page').tap();
  const sidebar = page.getByTestId('tablet-sidebar');
  const options = page.getByRole('button', { name: 'Page options' });
  const positions = () =>
    Promise.all(
      [sidebar, options].map(control =>
        control.evaluate(el => el.getBoundingClientRect().top)
      )
    );
  await expect(options).toBeInViewport({ ratio: 1 });
  const atRest = await positions();

  const viewport = page.locator('.affine-page-viewport[data-mode="page"]');
  const paragraphs = viewport.locator(
    'affine-paragraph [contenteditable=true]'
  );
  await paragraphs.first().tap();
  await page.keyboard.insertText(
    'A line from the field notebook. '.repeat(150)
  );
  await resizeKeyboard(page, 300);
  await page.keyboard.press('Enter');
  await page.keyboard.insertText('Landscape line.');
  await expect(paragraphs.last()).toHaveText('Landscape line.');

  const dismiss = page.getByRole('button', { name: 'Hide keyboard' });
  await expect(dismiss).toBeInViewport({ ratio: 1 });
  await expect.poll(positions).toEqual(atRest);
  await expect
    .poll(() => viewport.evaluate(el => el.scrollTop))
    .toBeGreaterThan(0);
  const visibleCaret = () =>
    paragraphs.last().evaluate(el => {
      const selection = document.getSelection();
      if (!selection?.rangeCount || !el.contains(selection.focusNode))
        return false;
      const caret = selection.getRangeAt(0).getBoundingClientRect();
      const header = document.querySelector(
        '[data-testid="mobile-page-header"]'
      )!;
      const toolbar = document.querySelector(
        'affine-keyboard-toolbar .item-container'
      )!;
      return (
        caret.height > 0 &&
        caret.top >= header.getBoundingClientRect().bottom &&
        caret.bottom <= toolbar.getBoundingClientRect().top
      );
    });
  await expect.poll(visibleCaret).toBe(true);

  await dismiss.tap();
  await resizeKeyboard(page, 0);
  await expect.poll(positions).toEqual(atRest);
  await options.tap();
  await expect(page.getByRole('dialog')).toBeVisible();
});
