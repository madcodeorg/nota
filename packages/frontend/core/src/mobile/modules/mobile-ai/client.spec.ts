// @vitest-environment happy-dom
import { afterEach, expect, test, vi } from 'vitest';

import { runMobileAIChat, transcribeAudioWithProvider } from './client';
import { DEFAULT_MOBILE_AI_SETTINGS } from './settings';

afterEach(() => {
  vi.unstubAllGlobals();
});

test('preserves SSE event boundaries when either CRLF splits across chunks', async () => {
  const bytes = new TextEncoder().encode(
    'data: {"choices":[{"delta":{"content":"Hello "}}]}\r\n\r\n' +
      'data: {"choices":[{"delta":{"content":"🌍"}}]}\r\n\r\n' +
      'data: [DONE]\r\n\r\n'
  );
  const response = new Response(
    new ReadableStream({
      start(controller) {
        for (const byte of bytes) controller.enqueue(Uint8Array.of(byte));
        controller.close();
      },
    }),
    { headers: { 'Content-Type': 'text/event-stream' } }
  );
  const deltas: string[] = [];
  const result = await runMobileAIChat({
    settings: DEFAULT_MOBILE_AI_SETTINGS,
    messages: [],
    apiKey: 'test',
    fetcher: vi.fn().mockResolvedValue(response),
    onDelta: delta => deltas.push(delta),
  });
  expect(result).toBe('Hello 🌍');
  expect(deltas).toEqual(['Hello ', '🌍']);
});

test.each(['ios', 'android'])(
  'requires HTTPS before sending chat or audio on %s',
  async platform => {
    vi.stubGlobal('BUILD_CONFIG', {
      ...BUILD_CONFIG,
      debug: false,
      isNative: true,
      isIOS: platform === 'ios',
      isAndroid: platform === 'android',
    });
    const settings = {
      ...DEFAULT_MOBILE_AI_SETTINGS,
      provider: 'custom' as const,
      baseUrl: 'http://192.168.1.10:11434/v1',
    };
    const fetcher = vi.fn();
    await expect(
      runMobileAIChat({ settings, messages: [], fetcher })
    ).rejects.toThrow(/https/i);
    await expect(
      transcribeAudioWithProvider({ settings, audioBlob: new Blob(), fetcher })
    ).rejects.toThrow(/https/i);
    expect(fetcher).not.toHaveBeenCalled();

    settings.baseUrl = 'https://models.example.com/v1/';
    fetcher.mockResolvedValue(
      new Response(
        JSON.stringify({ choices: [{ message: { content: 'OK' } }] })
      )
    );
    await expect(
      runMobileAIChat({ settings, messages: [], fetcher })
    ).resolves.toBe('OK');
    expect(fetcher).toHaveBeenCalledWith(
      'https://models.example.com/v1/chat/completions',
      expect.anything()
    );
  }
);
