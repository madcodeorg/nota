// @vitest-environment happy-dom
import './index';

import { AIChatContent } from '@nota/core/blocksuite/ai/components/ai-chat-content';
import { AIChatToolbar } from '@nota/core/blocksuite/ai/components/ai-chat-toolbar';
import { expect, test } from 'vitest';

test('opening the full chat page first registers its custom elements', () => {
  expect(customElements.define).toHaveBeenCalledWith(
    'ai-chat-content',
    AIChatContent
  );
  expect(customElements.define).toHaveBeenCalledWith(
    'ai-chat-toolbar',
    AIChatToolbar
  );
});
