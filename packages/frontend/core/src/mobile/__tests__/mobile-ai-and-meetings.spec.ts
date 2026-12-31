/**
 * @vitest-environment happy-dom
 */

import { afterEach, describe, expect, test, vi } from 'vitest';

import { runMobileAIChat } from '../modules/mobile-ai/client';
import {
  DEFAULT_MOBILE_AI_SETTINGS,
  getMobileAIApiKey,
  hasMobileAIApiKey,
  MOBILE_AI_SETTINGS_CHANGED_EVENT,
  readMobileAISettings,
  removeMobileAIApiKey,
  setMobileAIApiKey,
  writeMobileAISettings,
} from '../modules/mobile-ai/settings';
import { buildMobileWorkspaceContext } from '../modules/mobile-ai/workspace-context';
import {
  formatMeetingDuration,
  formatMeetingNoteMarkdown,
} from '../pages/workspace/meetings/markdown';

afterEach(() => {
  vi.restoreAllMocks();
  window.localStorage.clear();
  delete (globalThis as { __apis?: unknown }).__apis;
});

describe('mobile AI settings and secure key storage', () => {
  test('persists provider/model settings and reads/writes keys via secure storage bridge', async () => {
    const store = new Map<string, string>();
    (globalThis as { __apis?: Record<string, unknown> }).__apis = {
      secureStorage: {
        getSecret: vi.fn(async (key: string) => store.get(key) ?? null),
        setSecret: vi.fn(async (key: string, value: string) => {
          store.set(key, value);
        }),
        removeSecret: vi.fn(async (key: string) => {
          store.delete(key);
        }),
      },
    };

    const onSettingsChanged = vi.fn();
    window.addEventListener(
      MOBILE_AI_SETTINGS_CHANGED_EVENT,
      onSettingsChanged
    );

    expect(readMobileAISettings()).toEqual(DEFAULT_MOBILE_AI_SETTINGS);

    const updated = writeMobileAISettings({
      provider: 'anthropic',
      useWorkspaceSearch: false,
    });
    expect(updated).toEqual({
      baseUrl: '',
      model: 'claude-3-5-sonnet-latest',
      provider: 'anthropic',
      useWorkspaceSearch: false,
    });
    expect(readMobileAISettings()).toEqual(updated);

    await setMobileAIApiKey('anthropic', '  sk-ant-test  ');
    await expect(hasMobileAIApiKey('anthropic')).resolves.toBe(true);
    await expect(getMobileAIApiKey('anthropic')).resolves.toBe('sk-ant-test');
    expect(
      window.localStorage.getItem('nota:mobile-ai-key:anthropic')
    ).toBeNull();

    await removeMobileAIApiKey('anthropic');
    await expect(hasMobileAIApiKey('anthropic')).resolves.toBe(false);
    expect(onSettingsChanged).toHaveBeenCalledTimes(3);
    window.removeEventListener(
      MOBILE_AI_SETTINGS_CHANGED_EVENT,
      onSettingsChanged
    );
  });
});

describe('runMobileAIChat provider routing and no-silent-fallback enforcement', () => {
  test('fails explicitly when required API key or custom URL is missing without invoking fetch or falling back', async () => {
    const fetcher = vi.fn();

    await expect(
      runMobileAIChat({
        apiKey: '   ',
        fetcher,
        messages: [{ role: 'user', content: 'Hello' }],
        settings: {
          baseUrl: '',
          model: 'gpt-4o-mini',
          provider: 'openai',
          useWorkspaceSearch: true,
        },
      })
    ).rejects.toThrow('API key is required for OpenAI');

    await expect(
      runMobileAIChat({
        apiKey: '',
        fetcher,
        messages: [{ role: 'user', content: 'Hello' }],
        settings: {
          baseUrl: '',
          model: 'qwen3.5:2b',
          provider: 'custom',
          useWorkspaceSearch: false,
        },
      })
    ).rejects.toThrow('Base URL is required for Custom / Local Endpoint');

    await expect(
      runMobileAIChat({
        apiKey: '',
        fetcher,
        messages: [{ role: 'user', content: 'Hello' }],
        settings: {
          baseUrl: 'ftp://invalid-host',
          model: 'qwen3.5:2b',
          provider: 'custom',
          useWorkspaceSearch: false,
        },
      })
    ).rejects.toThrow('Custom endpoint URL must use http:// or https://');

    expect(fetcher).not.toHaveBeenCalled();
  });

  test('routes OpenAI, OpenRouter, and Custom requests cleanly and propagates errors without fallback', async () => {
    const fetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'OpenAI reply' } }],
        }),
        { status: 200 }
      )
    );

    const reply = await runMobileAIChat({
      apiKey: 'sk-openai',
      fetcher,
      messages: [{ role: 'user', content: 'Summarize notes' }],
      settings: {
        baseUrl: '',
        model: 'gpt-4o-mini',
        provider: 'openai',
        useWorkspaceSearch: true,
      },
      workspaceContext: '[1] Architecture\nLocal-first sqlite + Drive',
    });

    expect(reply).toBe('OpenAI reply');
    expect(fetcher).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledWith(
      'https://api.openai.com/v1/chat/completions',
      expect.objectContaining({
        headers: {
          Authorization: 'Bearer sk-openai',
          'Content-Type': 'application/json',
        },
        method: 'POST',
      })
    );

    // Custom local endpoint works without API key
    const localFetcher = vi
      .fn()
      .mockResolvedValue(
        new Response(
          JSON.stringify({ choices: [{ message: { content: 'Local LLM' } }] }),
          { status: 200 }
        )
      );
    await expect(
      runMobileAIChat({
        apiKey: null,
        fetcher: localFetcher,
        messages: [{ role: 'user', content: 'Ping' }],
        settings: {
          baseUrl: 'http://127.0.0.1:11434/v1/',
          model: 'qwen3.5:2b',
          provider: 'custom',
          useWorkspaceSearch: false,
        },
      })
    ).resolves.toBe('Local LLM');
    expect(localFetcher).toHaveBeenCalledWith(
      'http://127.0.0.1:11434/v1/chat/completions',
      expect.anything()
    );

    // HTTP error from selected provider must fail without fallback calls
    const failingFetcher = vi
      .fn()
      .mockResolvedValue(new Response('rate limited', { status: 429 }));
    await expect(
      runMobileAIChat({
        apiKey: 'sk-or',
        fetcher: failingFetcher,
        messages: [{ role: 'user', content: 'Hi' }],
        settings: {
          baseUrl: '',
          model: 'openai/gpt-4o-mini',
          provider: 'openrouter',
          useWorkspaceSearch: false,
        },
      })
    ).rejects.toThrow('AI request failed (429): rate limited');
    expect(failingFetcher).toHaveBeenCalledOnce();
  });

  test('sends Anthropic headers and passes Gemini API key only in x-goog-api-key header', async () => {
    const anthropicFetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          content: [{ text: 'Claude response', type: 'text' }],
        }),
        { status: 200 }
      )
    );

    await expect(
      runMobileAIChat({
        apiKey: 'sk-ant',
        fetcher: anthropicFetcher,
        messages: [{ role: 'user', content: 'Hello' }],
        settings: {
          baseUrl: '',
          model: 'claude-3-5-sonnet-latest',
          provider: 'anthropic',
          useWorkspaceSearch: false,
        },
      })
    ).resolves.toBe('Claude response');

    expect(anthropicFetcher).toHaveBeenCalledWith(
      'https://api.anthropic.com/v1/messages',
      expect.objectContaining({
        headers: expect.objectContaining({
          'anthropic-dangerous-direct-browser-access': 'true',
          'anthropic-version': '2023-06-01',
          'x-api-key': 'sk-ant',
        }),
      })
    );

    const geminiFetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Gemini answer' }] } }],
        }),
        { status: 200 }
      )
    );

    await expect(
      runMobileAIChat({
        apiKey: 'AIza-secret-header-key',
        fetcher: geminiFetcher,
        messages: [{ role: 'user', content: 'Hello Gemini' }],
        settings: {
          baseUrl: '',
          model: 'gemini-2.5-flash',
          provider: 'google',
          useWorkspaceSearch: false,
        },
      })
    ).resolves.toBe('Gemini answer');

    const [geminiUrl, geminiInit] = geminiFetcher.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(geminiUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent'
    );
    expect(geminiUrl).not.toContain('AIza-secret-header-key');
    expect(geminiInit.headers).toEqual(
      expect.objectContaining({
        'x-goog-api-key': 'AIza-secret-header-key',
      })
    );
  });

  test('streams SSE deltas for OpenAI, Anthropic, and Gemini, and falls back cleanly on JSON responses', async () => {
    const encoder = new TextEncoder();
    const createSseResponse = (chunks: string[]) =>
      new Response(
        new ReadableStream({
          start(controller) {
            for (const chunk of chunks) {
              controller.enqueue(encoder.encode(chunk));
            }
            controller.close();
          },
        }),
        {
          headers: { 'Content-Type': 'text/event-stream; charset=utf-8' },
          status: 200,
        }
      );

    // OpenAI SSE streaming
    const openAIDeltas: string[] = [];
    const openAIFetcher = vi
      .fn()
      .mockResolvedValue(
        createSseResponse([
          'data: {"choices":[{"delta":{"content":"Hello "}}]}\n\n',
          'data: {"choices":[{"delta":{"content":"tablet!"}}]}\n\n',
          'data: [DONE]\n\n',
        ])
      );
    await expect(
      runMobileAIChat({
        apiKey: 'sk-openai',
        fetcher: openAIFetcher,
        messages: [{ role: 'user', content: 'Hi' }],
        onDelta: d => openAIDeltas.push(d),
        settings: {
          baseUrl: '',
          model: 'gpt-4o-mini',
          provider: 'openai',
          useWorkspaceSearch: false,
        },
      })
    ).resolves.toBe('Hello tablet!');
    expect(openAIDeltas).toEqual(['Hello ', 'tablet!']);
    expect(
      JSON.parse(String((openAIFetcher.mock.calls[0][1] as RequestInit).body))
    ).toMatchObject({ stream: true });

    // Anthropic SSE streaming
    const anthropicDeltas: string[] = [];
    const anthropicFetcher = vi
      .fn()
      .mockResolvedValue(
        createSseResponse([
          'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Hi "}}\n\n',
          'event: content_block_delta\ndata: {"type":"content_block_delta","delta":{"type":"text_delta","text":"Claude"}}\n\n',
        ])
      );
    await expect(
      runMobileAIChat({
        apiKey: 'sk-ant',
        fetcher: anthropicFetcher,
        messages: [{ role: 'user', content: 'Hi' }],
        onDelta: d => anthropicDeltas.push(d),
        settings: {
          baseUrl: '',
          model: 'claude-3-5-sonnet-latest',
          provider: 'anthropic',
          useWorkspaceSearch: false,
        },
      })
    ).resolves.toBe('Hi Claude');
    expect(anthropicDeltas).toEqual(['Hi ', 'Claude']);

    // Gemini SSE streaming (header-only API key, streamGenerateContent?alt=sse)
    const geminiDeltas: string[] = [];
    const geminiFetcher = vi
      .fn()
      .mockResolvedValue(
        createSseResponse([
          'data: {"candidates":[{"content":{"parts":[{"text":"Streamed "}]}}]}\n\n',
          'data: {"candidates":[{"content":{"parts":[{"text":"Gemini"}]}}]}\n\n',
        ])
      );
    await expect(
      runMobileAIChat({
        apiKey: 'AIza-stream-secret',
        fetcher: geminiFetcher,
        messages: [{ role: 'user', content: 'Hi' }],
        onDelta: d => geminiDeltas.push(d),
        settings: {
          baseUrl: '',
          model: 'gemini-2.5-flash',
          provider: 'google',
          useWorkspaceSearch: false,
        },
      })
    ).resolves.toBe('Streamed Gemini');
    expect(geminiDeltas).toEqual(['Streamed ', 'Gemini']);
    const [geminiStreamUrl, geminiStreamInit] = geminiFetcher.mock.calls[0] as [
      string,
      RequestInit,
    ];
    expect(geminiStreamUrl).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:streamGenerateContent?alt=sse'
    );
    expect(geminiStreamUrl).not.toContain('AIza-stream-secret');
    expect(geminiStreamInit.headers).toEqual(
      expect.objectContaining({ 'x-goog-api-key': 'AIza-stream-secret' })
    );

    // Non-streaming custom endpoint JSON fallback even when onDelta is supplied
    const fallbackDeltas: string[] = [];
    const customJsonFetcher = vi.fn().mockResolvedValue(
      new Response(
        JSON.stringify({
          choices: [{ message: { content: 'JSON fallback' } }],
        }),
        { headers: { 'Content-Type': 'application/json' }, status: 200 }
      )
    );
    await expect(
      runMobileAIChat({
        apiKey: null,
        fetcher: customJsonFetcher,
        messages: [{ role: 'user', content: 'Ping' }],
        onDelta: d => fallbackDeltas.push(d),
        settings: {
          baseUrl: 'http://127.0.0.1:11434/v1',
          model: 'qwen3.5:2b',
          provider: 'custom',
          useWorkspaceSearch: false,
        },
      })
    ).resolves.toBe('JSON fallback');
    expect(fallbackDeltas).toEqual(['JSON fallback']);
  });
});

describe('workspace context ranking and voice/meeting markdown formatting', () => {
  test('ranks matching workspace notes by title and snippet relevance', () => {
    const result = buildMobileWorkspaceContext('sync drive roadmap', [
      { id: 'doc-1', title: 'Random grocery list', snippet: 'milk and eggs' },
      {
        id: 'doc-2',
        title: 'Q3 Roadmap',
        snippet: 'Finish Google Drive sync parity on iOS and iPad.',
      },
      {
        id: 'doc-3',
        title: 'Google Drive Sync Spec',
        snippet: 'Roadmap milestones for mobile offline queue.',
      },
    ]);

    expect(result.citations.map(c => c.docId)).toEqual(['doc-3', 'doc-2']);
    expect(result.contextText).toContain('[1] Google Drive Sync Spec');
    expect(result.contextText).toContain('[2] Q3 Roadmap');
  });

  test('keeps the strongest matching passage across an excerpt boundary', () => {
    const result = buildMobileWorkspaceContext('drive roadmap', [
      {
        id: 'notes',
        title: 'Planning',
        snippet: 'Drive'.padEnd(997, '.') + 'Drive roadmap for launch',
      },
    ]);
    expect(result.citations[0].snippet).toContain('Drive roadmap for launch');
    expect(result.citations[0].snippet.length).toBeLessThanOrEqual(500);
  });

  test('formats meeting durations and structured canonical markdown notes', () => {
    expect(formatMeetingDuration(0)).toBe('00:00');
    expect(formatMeetingDuration(125_000)).toBe('02:05');

    const md = formatMeetingNoteMarkdown({
      durationMs: 92_000,
      notes: '- Confirm TestFlight build',
      startedAt: new Date('2026-12-11T10:30:00Z'),
      summary: 'Aligned on iPad sidebar and Android build checks.',
      title: 'Mobile Release Sync',
      transcript: 'Speaker 1: Let us ship the universal Apple build.',
    });

    expect(md).toContain('# Mobile Release Sync');
    expect(md).toContain('- Duration: 01:32');
    expect(md).toContain('- Source: Device microphone');
    expect(md).toContain('## Summary\n\nAligned on iPad sidebar');
    expect(md).toContain('## Notes\n\n- Confirm TestFlight build');
    expect(md).toContain(
      '## Transcript\n\nSpeaker 1: Let us ship the universal Apple build.'
    );
  });
});
