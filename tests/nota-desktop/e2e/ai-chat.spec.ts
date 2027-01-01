import { test } from '@nota-test/kit/electron';
import { expect } from '@playwright/test';

test('opens AI from the sidebar before using document chat', async ({
  page,
}) => {
  const dismiss = page.getByTestId('sync-apps-announcement-dismiss');
  await page.addLocatorHandler(dismiss, () => dismiss.click());
  await page.getByTestId('sidebar-rail-ai').click();
  const input = page.getByTestId('chat-panel-input');
  await expect(input).toBeVisible();
  await input.fill('Hello Nota');
  await expect(page.getByTestId('chat-panel-send')).toBeEnabled();
});
