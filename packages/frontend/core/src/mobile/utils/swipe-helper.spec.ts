// @vitest-environment happy-dom
import { expect, test, vi } from 'vitest';

import { SwipeHelper } from './swipe-helper';

test('cancelled touches reset the drag without tapping or completing a swipe', () => {
  const trigger = document.createElement('div');
  const onSwipeEnd = vi.fn();
  const onSwipeCancel = vi.fn();
  const onTap = vi.fn();
  const dispose = new SwipeHelper().init(trigger, {
    scope: 'inside',
    onTap,
    onSwipeCancel,
    onSwipeEnd,
  });
  function touch(type: string, clientX: number) {
    trigger.dispatchEvent(
      Object.assign(new Event(type), {
        touches: [{ clientX, clientY: 0 }],
      })
    );
  }
  touch('touchstart', 350);
  touch('touchmove', 10);
  touch('touchcancel', 10);
  touch('touchend', 10);
  expect(onSwipeCancel).toHaveBeenCalledOnce();
  expect(onSwipeEnd).not.toHaveBeenCalled();
  expect(onTap).not.toHaveBeenCalled();
  touch('touchstart', 100);
  touch('touchmove', 50);
  touch('touchend', 50);
  expect(onSwipeEnd).toHaveBeenCalledExactlyOnceWith(
    expect.objectContaining({ isFirst: true, deltaX: -50 })
  );
  dispose();
});
