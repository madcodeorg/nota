import { handleError } from './copilot-client';
import { GeneralNetworkError, RequestTimeoutError } from './error';

export type AffineTextEvent = {
  type: 'attachment' | 'message';
  data: string;
};

type AffineTextStream = AsyncIterable<AffineTextEvent>;

type toTextStreamOptions = {
  timeout?: number;
  signal?: AbortSignal;
};

function streamError(event: Event) {
  const data = (event as MessageEvent).data;
  if (typeof data === 'string' && data) {
    try {
      const error = JSON.parse(data);
      if (error && typeof error === 'object') return handleError(error);
    } catch {
      // A malformed server response is an interrupted stream.
    }
  }
  return new GeneralNetworkError(
    'The connection to Nota AI closed before the reply finished. Retry the message. If this continues, restart Nota.'
  );
}

export function toTextStream(
  eventSource: EventSource,
  { timeout, signal }: toTextStreamOptions = {}
): AffineTextStream {
  return {
    [Symbol.asyncIterator]: async function* () {
      const queue: AffineTextEvent[] = [];
      let wake: (() => void) | undefined;
      let failure: Error | undefined;
      let finished = false;
      let timer: ReturnType<typeof setTimeout> | undefined;

      function stop(error?: Error) {
        if (finished) return;
        finished = true;
        failure = error;
        clearTimeout(timer);
        eventSource.close();
        wake?.();
      }
      function resetTimeout() {
        clearTimeout(timer);
        if (timeout)
          timer = setTimeout(() => stop(new RequestTimeoutError()), timeout);
      }
      function message(event: MessageEvent) {
        if (finished) return;
        queue.push({
          type: event.type as AffineTextEvent['type'],
          data: event.data,
        });
        resetTimeout();
        wake?.();
      }
      const done = () => stop();
      const fail = (event: Event) => stop(streamError(event));

      eventSource.addEventListener('message', message);
      eventSource.addEventListener('attachment', message);
      eventSource.addEventListener('done', done);
      eventSource.addEventListener('error', fail);
      signal?.addEventListener('abort', done);
      resetTimeout();
      try {
        // Completion is explicit. A transport error must not become a blank
        // success, even if the consumer is still processing a previous chunk.
        while (!signal?.aborted) {
          const next = queue.shift();
          if (next) {
            yield next;
          } else if (failure) {
            throw failure;
          } else if (finished) {
            return;
          } else {
            await new Promise<void>(resolve => {
              wake = resolve;
            });
          }
        }
      } finally {
        eventSource.removeEventListener('message', message);
        eventSource.removeEventListener('attachment', message);
        eventSource.removeEventListener('done', done);
        eventSource.removeEventListener('error', fail);
        signal?.removeEventListener('abort', done);
        stop();
      }
    },
  };
}
