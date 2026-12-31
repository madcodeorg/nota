import { test } from '@nota-test/kit/playwright';
import { expect } from '@playwright/test';

import { resizeKeyboard } from './utils/keyboard';

test('compact notes start at the safe inset and keep note actions in the bottom navigation', async ({
  page,
  viewport,
}) => {
  test.skip(!viewport || viewport.width >= 768, 'Compact workspace layout');
  await page.goto('/');
  const home = page.getByTestId('home-top-bar');
  const safeInset = await home.evaluate(el =>
    parseFloat(getComputedStyle(el).paddingTop)
  );
  const card = page.getByTestId('doc-card').filter({
    hasText: 'How to use folder and Tags',
  });
  await card.tap();

  const editor = page.locator('.affine-page-viewport[data-mode="page"]');
  const distanceFromInset = () =>
    editor.evaluate(
      (el, inset) => Math.abs(el.getBoundingClientRect().top + scrollY - inset),
      safeInset
    );
  // WebKit and Chromium round the thin editor border differently.
  await expect.poll(distanceFromInset).toBeLessThanOrEqual(1);
  await page.getByRole('button', { name: 'Hide cover' }).tap({ trial: true });
  const footer = page.locator('#app-tabs');
  const back = footer.getByRole('button', { name: 'Back', exact: true });
  const options = footer.getByRole('button', { name: 'Page options' });
  for (const control of [back, options]) {
    await expect(control).toBeInViewport({ ratio: 1 });
    const rect = await control.boundingBox();
    expect(rect!.width).toBeGreaterThanOrEqual(44);
    expect(rect!.height).toBeGreaterThanOrEqual(44);
  }
  await expect(footer.getByRole('tab')).toHaveCount(5);
  for (const name of ['Home', 'Library', 'New note', 'Journal', 'Nota AI']) {
    await footer.getByRole('tab', { name, exact: true }).tap({ trial: true });
  }

  const paragraph = editor
    .locator('affine-paragraph [contenteditable=true]')
    .last();
  await page.evaluate(() =>
    window.scrollTo(0, document.documentElement.scrollHeight)
  );
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(0);
  await back.tap({ trial: true });
  await options.tap({ trial: true });
  await paragraph.tap();
  await resizeKeyboard(
    page,
    Math.min(300, Math.round(viewport!.height * 0.45))
  );
  const dismiss = page.getByRole('button', { name: 'Hide keyboard' });
  await expect(dismiss).toBeVisible();
  await expect(footer).toBeHidden();
  await expect.poll(distanceFromInset).toBeLessThanOrEqual(1);

  await dismiss.tap();
  await resizeKeyboard(page, 0);
  await expect.poll(distanceFromInset).toBeLessThanOrEqual(1);
  for (const control of [back, options]) {
    await expect
      .poll(() =>
        control.evaluate(el => {
          const { x, y, width, height } = el.getBoundingClientRect();
          return el.contains(
            document.elementFromPoint(x + width / 2, y + height / 2)
          );
        })
      )
      .toBe(true);
  }
  await options.tap();
  const menu = page.getByRole('dialog');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toBeHidden();
  await back.tap();
  await expect(home).toBeVisible();
  await expect(card).toBeVisible();
});

test.describe('wide iPhone landscape', () => {
  test.skip(
    ({ browserName, userAgent }) =>
      browserName !== 'webkit' || !userAgent?.includes('iPhone'),
    'iPhone WebKit'
  );

  test('hides the header while typing and restores Page options after dismissal', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 874, height: 402 });
    await page.goto('/');
    await page.getByTestId('home-quick-new-page').tap();
    const header = page.getByTestId('mobile-page-header');
    const options = header.getByRole('button', { name: 'Page options' });
    await expect(options).toBeInViewport({ ratio: 1 });

    await page.locator('affine-paragraph [contenteditable=true]').first().tap();
    await resizeKeyboard(page, 180);
    await expect(header.locator('header')).toBeHidden();
    await page.getByRole('button', { name: 'Hide keyboard' }).tap();
    await resizeKeyboard(page, 0);
    await options.tap();
    await expect(page.getByRole('dialog')).toBeVisible();
  });
});
