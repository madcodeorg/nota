import { signal } from '@preact/signals-core';
import { html } from 'lit';
import { beforeEach, expect, test } from 'vitest';

import { AffineKeyboardToolbar } from '../../../../affine/widgets/keyboard-toolbar/src/keyboard-toolbar.js';
import { getDocRootBlock } from '../utils/edgeless.js';
import { setupEditor } from '../utils/setup.js';

beforeEach(() => setupEditor());

test.each([
  { mode: 'resized WebView', overlap: 0 },
  { mode: 'overlay keyboard', overlap: 300 },
])(
  'keeps the toolbar above the $mode and sizes its insert panel',
  async ({ overlap }) => {
    const visible = signal(false);
    const toolbar = new AffineKeyboardToolbar();
    toolbar.rootComponent = getDocRootBlock(doc, editor, 'page');
    toolbar.config = { items: [{ icon: html`Insert`, groups: [] }] };
    toolbar.keyboard = {
      visible$: visible,
      height$: signal(overlap),
      staticHeight$: signal(300),
      appTabSafeArea$: signal('62px'),
      show: () => (visible.value = true),
      hide: () => (visible.value = false),
    };
    editor.std.event.active = true;
    editor.after(toolbar);
    await toolbar.updateComplete;

    const panel = toolbar.querySelector('affine-keyboard-tool-panel')!;
    expect(panel.getBoundingClientRect().height).toBe(62);

    visible.value = true;
    await toolbar.updateComplete;
    expect(panel.getBoundingClientRect().height).toBe(overlap);
    expect(getComputedStyle(panel).paddingBottom).toBe('0px');
    const controls = toolbar.querySelector('.keyboard-toolbar')!;
    expect(controls.getBoundingClientRect().bottom).toBe(
      window.innerHeight - overlap
    );

    toolbar.querySelector<HTMLElement>('.item-container icon-button')!.click();
    await toolbar.updateComplete;
    expect(visible.value).toBe(false);
    expect(panel.getBoundingClientRect().height).toBe(300);
  }
);
