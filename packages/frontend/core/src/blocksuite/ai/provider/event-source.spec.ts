import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('./copilot-client', () => ({
  handleError: (error: { status: number }) =>
    new Error(`Backend error ${error.status}`),
}));

import { toTextStream } from './event-source';

class TestEventSource extends EventTarget {
  static readonly CLOSED = 2;
  readyState = 1;

  close() {
    this.readyState = TestEventSource.CLOSED;
  }

  message(data: string, type = 'message') {
    this.dispatchEvent(new MessageEvent(type, { data }));
  }

  finish(data?: string) {
    this.dispatchEvent(new MessageEvent('error', { data }));
  }
}

beforeEach(() => {
  vi.stubGlobal('EventSource', TestEventSource);
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('toTextStream completion', () => {
  test('drains the queued proposal, attachment and final answer after the connection closes', async () => {
    const source = new TestEventSource();
    const iterator = toTextStream(source as unknown as EventSource)[
      Symbol.asyncIterator
    ]();
    const first = iterator.next();
    const proposal = JSON.stringify({
      type: 'tool-result',
      toolName: 'propose_nota_action',
      result: { proposal: { status: 'pending_approval' } },
    });
    source.message(proposal);
    source.message('attachment-1', 'attachment');
    source.message('Please approve the note proposal.');
    source.message('complete', 'done');

    expect(await first).toEqual({
      done: false,
      value: { type: 'message', data: proposal },
    });
    expect(await iterator.next()).toEqual({
      done: false,
      value: { type: 'attachment', data: 'attachment-1' },
    });
    expect(await iterator.next()).toEqual({
      done: false,
      value: { type: 'message', data: 'Please approve the note proposal.' },
    });
    expect(await iterator.next()).toEqual({ done: true, value: undefined });
  });

  test('stops without delivering queued messages when the user aborts', async () => {
    const source = new TestEventSource();
    const controller = new AbortController();
    const iterator = toTextStream(source as unknown as EventSource, {
      signal: controller.signal,
    })[Symbol.asyncIterator]();
    const first = iterator.next();
    source.message('Thinking');
    expect((await first).value).toEqual({ type: 'message', data: 'Thinking' });
    source.message('Queued answer');
    controller.abort();
    source.close();

    expect(await iterator.next()).toEqual({ done: true, value: undefined });
  });

  test('surfaces a dropped connection instead of completing an empty answer', async () => {
    const source = new TestEventSource();
    const next = toTextStream(source as unknown as EventSource)
      [Symbol.asyncIterator]()
      .next();
    source.finish();
    await expect(next).rejects.toThrow('closed before');
  });

  test('delivers pending chunks before reporting a late provider failure', async () => {
    const source = new TestEventSource();
    const iterator = toTextStream(source as unknown as EventSource)[
      Symbol.asyncIterator
    ]();
    const first = iterator.next();
    source.message('Partial');
    source.finish(JSON.stringify({ status: 500 }));
    expect((await first).value?.data).toBe('Partial');
    await expect(iterator.next()).rejects.toThrow('Backend error 500');
  });

  test('aborting while waiting immediately settles and clears the timeout', async () => {
    vi.useFakeTimers();
    try {
      const source = new TestEventSource();
      const controller = new AbortController();
      const next = toTextStream(source as unknown as EventSource, {
        signal: controller.signal,
        timeout: 5000,
      })
        [Symbol.asyncIterator]()
        .next();
      controller.abort();
      expect((await next).done).toBe(true);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test('measures inactivity since the latest chunk and closes on timeout', async () => {
    vi.useFakeTimers();
    try {
      const source = new TestEventSource();
      const iterator = toTextStream(source as unknown as EventSource, {
        timeout: 5000,
      })[Symbol.asyncIterator]();
      const first = iterator.next();
      vi.advanceTimersByTime(4500);
      source.message('Partial');
      await first;
      const next = iterator.next();
      vi.advanceTimersByTime(4500);
      expect(source.readyState).not.toBe(TestEventSource.CLOSED);
      vi.advanceTimersByTime(500);
      await expect(next).rejects.toThrow('too long');
      expect(source.readyState).toBe(TestEventSource.CLOSED);
      expect(vi.getTimerCount()).toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  test('propagates backend errors while waiting for a message', async () => {
    const source = new TestEventSource();
    const iterator = toTextStream(source as unknown as EventSource)[
      Symbol.asyncIterator
    ]();
    const next = iterator.next();
    source.finish(JSON.stringify({ status: 500 }));

    await expect(next).rejects.toThrow('Backend error 500');
    expect(source.readyState).toBe(TestEventSource.CLOSED);
  });
});
