import { signal } from '@preact/signals-core';
import { expect, test } from 'vitest';

import { ProgressCell } from '../property-presets/progress/cell-renderer.js';

test('only an active, visible Progress cell consumes window arrow keys', async () => {
  customElements.define('test-progress-cell', ProgressCell);
  const host = document.createElement('editor-host');
  const dispatcher = { active: true };
  Object.defineProperty(host, 'event', { value: dispatcher });
  const cell = new ProgressCell();
  cell.cell = {
    property: { type$: signal('progress') },
    value$: signal(40),
  } as unknown as ProgressCell['cell'];
  cell.isEditing$ = signal(true);
  host.append(cell);
  document.body.append(host);
  const increment = () =>
    window.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true })
    );
  try {
    await cell.updateComplete;
    host.setAttribute('inert', '');
    expect(increment()).toBe(true);
    host.removeAttribute('inert');
    dispatcher.active = false;
    expect(increment()).toBe(true);
    expect(cell._value).toBe(40);
    dispatcher.active = true;
    expect(increment()).toBe(false);
    expect(cell._value).toBe(41);
  } finally {
    host.remove();
  }
  expect(increment()).toBe(true);
  expect(cell._value).toBe(41);
});
