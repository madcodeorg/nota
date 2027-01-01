import { test } from '@nota-test/kit/electron';
import { expect } from '@playwright/test';

test('opens AI from the sidebar before using document chat', async ({
  page,
}) => {
  const dismiss = page.getByTestId('sync-apps-announcement-dismiss');
  await page.addLocatorHandler(dismiss, () => dismiss.click());
  await page
    .getByTestId('sidebar-nav-bar')
    .getByRole('button', { name: 'Nota AI', exact: true })
    .click();
  const input = page.getByTestId('chat-panel-input').filter({ visible: true });
  await expect(input).toBeVisible();
  await input.fill('Hello Nota');
  const send = page.getByTestId('chat-panel-send').filter({ visible: true });
  await expect(send).toBeEnabled();
});
