// @vitest-environment happy-dom

import { UserFriendlyError } from '@nota/error';
import { describe, expect, test, vi } from 'vitest';

import { CopilotClient, handleError, resolveError } from './copilot-client';
import { PaymentRequiredError, UnauthorizedError } from './error';

function backendError(status: 401 | 402) {
  return new UserFriendlyError({
    code: status === 401 ? 'UNAUTHORIZED' : 'PAYMENT_REQUIRED',
    message: 'Legacy cloud response',
    name: 'INTERNAL_SERVER_ERROR',
    status,
    type: status === 401 ? 'UNAUTHORIZED' : 'PAYMENT_REQUIRED',
  });
}

describe('CopilotClient chat retry', () => {
  test('retains provider guidance from plain stream errors', () => {
    const message = 'ChatGPT is rate limiting this account. Retry later.';
    expect(handleError({ status: 500, message }).message).toBe(message);
  });

  test('maps 401 to local backend auth guidance without opening sign-in', () => {
    const error = handleError(backendError(401));

    expect(error).toBeInstanceOf(UnauthorizedError);
    expect(error.message).toContain('local AI backend');
    expect(error.message).toContain('Restart Nota');
    expect(error.message).not.toContain('Cloud');
  });

  test('maps 402 to selected-provider billing and model guidance', () => {
    const error = resolveError(backendError(402));

    expect(error).toBeInstanceOf(PaymentRequiredError);
    expect(error.message).toContain('selected AI provider');
    expect(error.message).toContain('billing or credits');
    expect(error.message).toContain('another model in AI settings');
    expect(error.message).not.toContain('Upgrade');
  });

  test('marks regenerate requests in the stream URL', () => {
    const urls: string[] = [];
    const client = new CopilotClient(
      vi.fn() as unknown as ConstructorParameters<typeof CopilotClient>[0],
      ((url: string) => {
        urls.push(url);
        return {} as EventSource;
      }) as ConstructorParameters<typeof CopilotClient>[1]
    );

    client.chatTextStream({ retry: true, sessionId: 'session-1' });

    expect(urls).toEqual(['/api/ai/chat/session-1/stream-object?retry=true']);
  });

  test('forwards the per-chat workspace privacy setting in the stream URL', () => {
    const urls: string[] = [];
    const client = new CopilotClient(
      vi.fn() as unknown as ConstructorParameters<typeof CopilotClient>[0],
      ((url: string) => {
        urls.push(url);
        return {} as EventSource;
      }) as ConstructorParameters<typeof CopilotClient>[1]
    );

    client.chatTextStream({
      sessionId: 'session-1',
      toolsConfig: { readingDocs: false, searchWorkspace: false },
    });

    const url = new URL(urls[0], 'https://nota.local');
    expect(JSON.parse(url.searchParams.get('toolsConfig') ?? '')).toEqual({
      readingDocs: false,
      searchWorkspace: false,
    });
  });

  test('calls typed JSON endpoints for sessions and messages without GraphQL', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetcher = vi.fn(
      async (input: RequestInfo | URL, init?: RequestInit) => {
        const url = String(input);
        calls.push({ init, url });
        if (url === '/api/ai/sessions') {
          return new Response(JSON.stringify({ sessionId: 'session-42' }), {
            headers: { 'Content-Type': 'application/json' },
            status: 200,
          });
        }
        if (url === '/api/ai/sessions/session-42/messages') {
          return new Response(JSON.stringify({ messageId: 'msg-9' }), {
            headers: { 'Content-Type': 'application/json' },
            status: 200,
          });
        }
        throw new Error(`Unexpected URL: ${url}`);
      }
    ) as unknown as typeof fetch;

    const client = new CopilotClient(fetcher);
    const sessionId = await client.createSession({
      promptName: 'Chat With Nota AI',
      workspaceId: 'ws-1',
    });
    expect(sessionId).toBe('session-42');

    const messageId = await client.createMessage({
      content: 'Hello Nota',
      sessionId,
    });
    expect(messageId).toBe('msg-9');
    expect(calls[0]?.url).toBe('/api/ai/sessions');
    expect(JSON.parse(String(calls[0]?.init?.body))).toEqual({
      promptName: 'Chat With Nota AI',
      workspaceId: 'ws-1',
    });
    expect(calls[1]?.url).toBe('/api/ai/sessions/session-42/messages');
    expect(JSON.parse(String(calls[1]?.init?.body))).toEqual({
      content: 'Hello Nota',
    });
  });
});
