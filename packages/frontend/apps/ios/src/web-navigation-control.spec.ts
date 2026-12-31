/**
 * @vitest-environment happy-dom
 */

import { expect, test, vi } from 'vitest';

import { NavigationGesture } from './plugins/navigation-gesture';
import { enableNavigationGesture$ } from './web-navigation-control';

vi.mock('./plugins/navigation-gesture', () => ({
  NavigationGesture: {
    enable: vi.fn().mockResolvedValue(undefined),
    disable: vi.fn().mockResolvedValue(undefined),
  },
}));

test('keeps the sidebar button tappable while switching the native back gesture', () => {
  const button = document.createElement('button');
  document.body.append(button);
  const touch = new Touch({ identifier: 1, target: button, clientX: 22 });
  const start = new TouchEvent('touchstart', {
    bubbles: true,
    cancelable: true,
    changedTouches: [touch],
  });
  button.dispatchEvent(start);
  button.remove();

  expect(start.defaultPrevented).toBe(false);
  expect(NavigationGesture.disable).toHaveBeenCalledTimes(1);
  expect(NavigationGesture.enable).not.toHaveBeenCalled();
  enableNavigationGesture$.next(true);
  expect(NavigationGesture.enable).toHaveBeenCalledTimes(1);
  enableNavigationGesture$.next(false);
  expect(NavigationGesture.disable).toHaveBeenCalledTimes(2);
});
