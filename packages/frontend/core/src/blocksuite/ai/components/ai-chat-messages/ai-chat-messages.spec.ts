/**
 * @vitest-environment happy-dom
 */
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { AIProvider } from '../../provider';
import { AIChatMessages } from './ai-chat-messages';

describe('AIChatMessages retry', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });
  test.each(['failure', 'cancel', 'success'] as const)(
    'handles a retry ending in %s',
    async outcome => {
      const element = {} as AIChatMessages;
      const original = {
        id: 'answer',
        role: 'assistant',
        content: 'Original',
        createdAt: 'now',
        streamObjects: [{ type: 'text-delta', textDelta: 'Original' }],
      };
      const chat = vi.fn(async function* () {
        yield 'New reply';
        if (outcome === 'failure') throw new Error('Provider failed');
        if (outcome === 'cancel')
          element.chatContextValue.abortController?.abort();
      });
      vi.spyOn(AIProvider, 'actions', 'get').mockReturnValue({
        chat,
      } as unknown as typeof AIProvider.actions);
      Object.assign(element, {
        chatContextValue: { messages: [original] },
        createSession: async () => ({ sessionId: 'session' }),
        aiModelService: { modelId: { value: 'local:test' } },
        aiToolsConfigService: { config: { value: {} } },
      });
      element.updateContext = patch => {
        element.chatContextValue = { ...element.chatContextValue, ...patch };
      };
      await AIChatMessages.prototype.retry.call(element);
      expect(chat).toHaveBeenCalledWith(
        expect.objectContaining({ retry: true, modelId: 'local:test' })
      );
      expect(original.content).toBe('Original');
      expect(element.chatContextValue.messages[0]).toMatchObject(
        outcome === 'success' ? { content: 'New reply' } : original
      );
      expect(element.chatContextValue.abortController).toBeNull();
      if (outcome === 'failure')
        expect(element.chatContextValue.error?.message).toBe('Provider failed');
    }
  );
});

describe('AIChatMessages scrolling', () => {
  beforeEach(() => {
    vi.stubGlobal('requestAnimationFrame', (cb: FrameRequestCallback) => {
      cb(0);
      return 1;
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  test('scrollToEnd scrolls the host element', () => {
    const scrollTo = vi.fn();
    const element = {
      scrollTo,
    } as unknown as AIChatMessages;

    Object.defineProperty(element, 'scrollHeight', {
      configurable: true,
      value: 480,
    });

    AIChatMessages.prototype.scrollToEnd.call(element);

    expect(scrollTo).toHaveBeenCalledWith({
      top: 480,
      behavior: 'smooth',
    });
  });

  test('scrollToPos scrolls the host element', () => {
    const scrollTo = vi.fn();
    const element = {
      scrollTo,
    } as unknown as AIChatMessages;

    AIChatMessages.prototype.scrollToPos.call(element, 128);

    expect(scrollTo).toHaveBeenCalledWith({ top: 128 });
  });

  test('pauses auto scroll when user scrolls away from the bottom', () => {
    const element = {
      canScrollDown: false,
      scrollTop: 120,
      _autoScrollEnabled: true,
      _lastObservedScrollTop: 300,
      _getDistanceFromBottom: vi.fn(() => 260),
    } as unknown as AIChatMessages;

    (AIChatMessages.prototype as any)._onScroll.call(element);

    expect(element.canScrollDown).toBe(true);
    expect((element as any)._autoScrollEnabled).toBe(false);
    expect((element as any)._lastObservedScrollTop).toBe(120);
  });

  test('resumes auto scroll when user returns to the bottom', () => {
    const element = {
      canScrollDown: true,
      scrollTop: 420,
      _autoScrollEnabled: false,
      _lastObservedScrollTop: 120,
      _getDistanceFromBottom: vi.fn(() => 8),
    } as unknown as AIChatMessages;

    (AIChatMessages.prototype as any)._onScroll.call(element);

    expect(element.canScrollDown).toBe(false);
    expect((element as any)._autoScrollEnabled).toBe(true);
  });

  test('restores auto scroll when clicking the down indicator', () => {
    const scrollToEnd = vi.fn();
    const element = {
      canScrollDown: true,
      _autoScrollEnabled: false,
      scrollToEnd,
    } as unknown as AIChatMessages;

    (AIChatMessages.prototype as any)._onDownIndicatorClick.call(element);

    expect((element as any)._autoScrollEnabled).toBe(true);
    expect(element.canScrollDown).toBe(false);
    expect(scrollToEnd).toHaveBeenCalled();
  });
});
