import type { Page } from '@playwright/test';

export async function resizeKeyboard(page: Page, height: number) {
  await page.evaluate(height => {
    // Exercise the mobile web keyboard provider through its viewport events.
    const viewport = window.visualViewport!;
    Object.defineProperty(viewport, 'height', {
      configurable: true,
      value: window.innerHeight - height,
    });
    viewport.dispatchEvent(new Event('resize'));
  }, height);
}
