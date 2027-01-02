// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest';

import { AIProvider } from '../../provider';
import { PlaygroundChat } from './chat';

vi.unstubAllGlobals();
class TestPlaygroundChat extends PlaygroundChat {}
customElements.define('nota-test-playground-chat', TestPlaygroundChat);

afterEach(() => {
  vi.restoreAllMocks();
});

function localPanel() {
  const panel = new TestPlaygroundChat();
  Object.assign(panel, {
    doc: { id: 'note', workspace: { id: 'workspace' } },
    session: { sessionId: 'session' },
  });
  vi.spyOn(AIProvider, 'userInfo', 'get').mockReturnValue(null);
  const chats = vi.fn();
  vi.spyOn(AIProvider, 'histories', 'get').mockReturnValue({
    chats,
  } as unknown as typeof AIProvider.histories);
  return { panel, chats };
}

test('loads saved Playground messages for a local user without an account', async () => {
  const { panel, chats } = localPanel();
  const message = { role: 'user', content: 'Saved question' };
  chats.mockResolvedValue([{ messages: [message] }]);
  await panel['_initPanel']();
  expect(chats).toHaveBeenCalledWith('workspace', 'session', 'note');
  expect(panel.chatContextValue.messages).toEqual([message]);
  expect(panel.isLoading).toBe(false);
});

test('stops showing the loading indicator when Playground history fails', async () => {
  const { panel, chats } = localPanel();
  chats.mockRejectedValue(new Error('Could not read history'));
  await expect(panel['_initPanel']()).rejects.toThrow('Could not read history');
  expect(panel.isLoading).toBe(false);
});
