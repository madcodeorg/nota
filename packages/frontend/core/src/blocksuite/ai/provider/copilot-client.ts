import type {
  AIReasoningLevel,
  AIToolsConfig,
} from '@nota/core/modules/ai-button';
import { type ErrorName, UserFriendlyError } from '@nota/error';

import {
  GeneralNetworkError,
  PaymentRequiredError,
  UnauthorizedError,
} from './error';
import type {
  AddContextCategoryInput,
  AddContextDocInput,
  AddContextFileInput,
  ContextMatchedDocChunk,
  ContextMatchedFileChunk,
  CopilotChatHistoryFragment,
  CopilotContextCategory,
  CopilotContextDoc,
  CopilotContextFile,
  CreateChatMessageInput,
  CreateChatSessionInput,
  ForkChatSessionInput,
  PaginationInput,
  QueryChatHistoriesInput,
  QueryChatSessionsInput,
  RemoveContextCategoryInput,
  RemoveContextDocInput,
  RemoveContextFileInput,
  UpdateChatSessionInput,
} from './types';

export enum Endpoint {
  StreamObject = 'stream-object',
  Workflow = 'workflow',
  Images = 'images',
}

interface RequestJsonOptions {
  body?: unknown;
  formData?: FormData;
  method?: 'DELETE' | 'GET' | 'PATCH' | 'POST';
  signal?: AbortSignal;
  timeout?: number;
}

interface ContextObjectPayload {
  collections: CopilotContextCategory[];
  docs: CopilotContextDoc[];
  files: CopilotContextFile[];
  id: string;
  tags: CopilotContextCategory[];
}

function toUserFriendlyError(err: any): UserFriendlyError {
  return err instanceof UserFriendlyError
    ? err
    : UserFriendlyError.fromAny(err);
}

function isAbortError(error: UserFriendlyError) {
  return (
    error.name === 'REQUEST_ABORTED' ||
    error.code === 'REQUEST_ABORTED' ||
    error.message?.toLowerCase().includes('aborted') === true
  );
}

function isValidSessionId(sessionId: unknown): sessionId is string {
  return (
    typeof sessionId === 'string' &&
    sessionId.trim() !== '' &&
    sessionId !== 'undefined' &&
    sessionId !== 'null'
  );
}

function requireSessionId(sessionId: unknown): string {
  if (isValidSessionId(sessionId)) {
    return sessionId;
  }
  throw new GeneralNetworkError(
    'Missing AI chat session. Start a new chat and try again.'
  );
}

function codeToError(error: UserFriendlyError) {
  switch (error.status) {
    case 401:
      return new UnauthorizedError();
    case 402:
      return new PaymentRequiredError();
    default:
      return new GeneralNetworkError(
        error.code
          ? `${error.code}: ${error.message}\nIdentify: ${error.name}`
          : error.message
      );
  }
}

export function resolveError(err: any) {
  return codeToError(toUserFriendlyError(err));
}

export function handleError(src: any) {
  // Preserve the backend's plain SSE error message.
  if (src && typeof src.message === 'string' && src.message && !src.code) {
    return new GeneralNetworkError(src.message);
  }
  return resolveError(src);
}

export class CopilotClient {
  constructor(
    readonly fetcher: typeof fetch = (input, init) =>
      globalThis.fetch(input, init),
    readonly eventSource: (
      url: string,
      eventSourceInitDict?: EventSourceInit
    ) => EventSource = (url, init) => new EventSource(url, init)
  ) {}

  private async requestJson<T>(
    url: string,
    options: RequestJsonOptions = {}
  ): Promise<T> {
    const externalSignal = options.signal;
    if (externalSignal?.aborted) {
      throw new UserFriendlyError({
        code: 'REQUEST_ABORTED',
        message: 'Request aborted',
        name: 'REQUEST_ABORTED',
        status: 499,
        type: 'REQUEST_ABORTED',
      });
    }

    const abortController = new AbortController();
    const onAbort = () => {
      abortController.abort(externalSignal?.reason);
    };
    externalSignal?.addEventListener('abort', onAbort, { once: true });

    const timeout = options.timeout ?? 15000;
    const timeoutId =
      timeout > 0
        ? setTimeout(() => {
            abortController.abort(new Error(`timeout after ${timeout}ms`));
          }, timeout)
        : undefined;

    const headers: Record<string, string> = {};
    let body: BodyInit | undefined;
    if (options.formData) {
      body = options.formData;
    } else if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
      body = JSON.stringify(options.body);
    }

    let res: Response;
    try {
      res = await this.fetcher(url, {
        body,
        headers,
        method: options.method ?? 'POST',
        signal: abortController.signal,
      });
    } catch (err: any) {
      const isAbort =
        err?.name === 'AbortError' ||
        err?.code === 'ABORT_ERR' ||
        err?.type === 'aborted' ||
        abortController.signal.aborted;
      const message =
        err?.message || (isAbort ? 'Request aborted' : 'Unknown network error');
      throw new UserFriendlyError({
        code: isAbort ? 'REQUEST_ABORTED' : 'NETWORK_ERROR',
        message: `Network error: ${message}`,
        name: isAbort ? 'REQUEST_ABORTED' : 'NETWORK_ERROR',
        stacktrace: err?.stack,
        status: isAbort ? 499 : 504,
        type: isAbort ? 'REQUEST_ABORTED' : 'NETWORK_ERROR',
      });
    } finally {
      clearTimeout(timeoutId);
      externalSignal?.removeEventListener('abort', onAbort);
    }

    if (!res.ok) {
      const contentType = res.headers.get('Content-Type') ?? '';
      if (contentType.startsWith('application/json')) {
        const payload = (await res.json().catch(() => null)) as Record<
          string,
          any
        > | null;
        if (payload && typeof payload === 'object') {
          const code =
            typeof payload.code === 'string'
              ? payload.code
              : 'INTERNAL_SERVER_ERROR';
          const name = (
            typeof payload.name === 'string' ? payload.name : code
          ) as ErrorName;
          const message =
            typeof payload.message === 'string'
              ? payload.message
              : typeof payload.error === 'string'
                ? payload.error
                : res.statusText || 'Request failed';
          throw new UserFriendlyError({
            code,
            data: payload.data,
            message,
            name,
            status: res.status,
            type: typeof payload.type === 'string' ? payload.type : code,
          });
        }
      }
      const text = await res.text().catch(() => res.statusText);
      throw new UserFriendlyError({
        code: 'INTERNAL_SERVER_ERROR',
        message: text || res.statusText || 'Request failed',
        name: 'INTERNAL_SERVER_ERROR',
        status: res.status,
        type: 'INTERNAL_SERVER_ERROR',
      });
    }

    return (await res.json()) as T;
  }

  async createSession(options: CreateChatSessionInput) {
    try {
      const res = await this.requestJson<{ sessionId: string }>(
        '/api/ai/sessions',
        { body: options }
      );
      return res.sessionId;
    } catch (err) {
      throw resolveError(err);
    }
  }

  async createSessionWithHistory(options: CreateChatSessionInput) {
    try {
      const res = await this.requestJson<{
        session: CopilotChatHistoryFragment;
      }>('/api/ai/sessions/with-history', { body: options });
      return res.session;
    } catch (err) {
      throw resolveError(err);
    }
  }

  async updateSession(options: UpdateChatSessionInput) {
    try {
      const sessionId = requireSessionId(options.sessionId);
      const res = await this.requestJson<{ sessionId: string }>(
        `/api/ai/sessions/${encodeURIComponent(sessionId)}`,
        {
          body: {
            docId: options.docId,
            pinned: options.pinned,
            promptName: options.promptName,
            title: options.title,
          },
          method: 'PATCH',
        }
      );
      return res.sessionId;
    } catch (err) {
      throw resolveError(err);
    }
  }

  async forkSession(options: ForkChatSessionInput) {
    try {
      const sessionId = requireSessionId(options.sessionId);
      const res = await this.requestJson<{ sessionId: string }>(
        `/api/ai/sessions/${encodeURIComponent(sessionId)}/fork`,
        {
          body: {
            docId: options.docId,
            latestMessageId: options.latestMessageId,
            workspaceId: options.workspaceId,
          },
        }
      );
      return res.sessionId;
    } catch (err) {
      throw resolveError(err);
    }
  }

  async createMessage(
    options: CreateChatMessageInput,
    requestOptions?: { timeout?: number; signal?: AbortSignal }
  ) {
    try {
      const sessionId = requireSessionId(options.sessionId);
      const url = `/api/ai/sessions/${encodeURIComponent(sessionId)}/messages`;
      const payload = {
        attachments: options.attachments,
        content: options.content,
        params: options.params,
      };
      const files: File[] = [];
      if (options.blob) {
        files.push(options.blob);
      }
      if (options.blobs?.length) {
        files.push(...options.blobs);
      }

      const res =
        files.length > 0
          ? await (() => {
              const formData = new FormData();
              formData.append('payload', JSON.stringify(payload));
              for (const file of files) {
                formData.append('blobs', file);
              }
              return this.requestJson<{ messageId: string }>(url, {
                formData,
                signal: requestOptions?.signal,
                timeout: requestOptions?.timeout,
              });
            })()
          : await this.requestJson<{ messageId: string }>(url, {
              body: payload,
              signal: requestOptions?.signal,
              timeout: requestOptions?.timeout,
            });
      return res.messageId;
    } catch (err) {
      throw resolveError(err);
    }
  }

  async getSession(workspaceId: string, sessionId: string) {
    if (!isValidSessionId(sessionId)) {
      return undefined;
    }
    try {
      const res = await this.requestJson<{
        sessions: CopilotChatHistoryFragment[];
      }>('/api/ai/sessions/query', {
        body: { sessionId, workspaceId },
      });
      return res.sessions[0];
    } catch (err) {
      throw resolveError(err);
    }
  }

  async getSessions(
    workspaceId: string,
    pagination: PaginationInput,
    docId?: string,
    options?: QueryChatSessionsInput | QueryChatHistoriesInput,
    signal?: AbortSignal
  ) {
    try {
      const res = await this.requestJson<{
        sessions: CopilotChatHistoryFragment[];
      }>('/api/ai/sessions/query', {
        body: {
          docId,
          limit: pagination.first ?? undefined,
          offset: pagination.offset ?? undefined,
          options,
          workspaceId,
        },
        signal,
      });
      return res.sessions;
    } catch (err) {
      const parsed = toUserFriendlyError(err);
      if (isAbortError(parsed)) {
        return [];
      }
      throw resolveError(parsed);
    }
  }

  async getRecentSessions(
    workspaceId: string,
    limit?: number,
    offset?: number
  ) {
    try {
      const res = await this.requestJson<{
        sessions: CopilotChatHistoryFragment[];
      }>('/api/ai/sessions/query', {
        body: { limit, offset, workspaceId },
      });
      return res.sessions;
    } catch (err) {
      const parsed = toUserFriendlyError(err);
      if (isAbortError(parsed)) {
        return [];
      }
      throw resolveError(parsed);
    }
  }

  async getHistories(
    workspaceId: string,
    pagination: PaginationInput,
    docId?: string,
    options?: QueryChatHistoriesInput
  ) {
    try {
      const res = await this.requestJson<{
        sessions: CopilotChatHistoryFragment[];
      }>('/api/ai/sessions/query', {
        body: {
          docId,
          limit: pagination.first ?? undefined,
          offset: pagination.offset ?? undefined,
          options,
          workspaceId,
        },
      });
      return res.sessions;
    } catch (err) {
      const parsed = toUserFriendlyError(err);
      if (isAbortError(parsed)) {
        return [];
      }
      throw resolveError(parsed);
    }
  }

  async getHistoryIds(
    workspaceId: string,
    pagination: PaginationInput,
    docId?: string,
    options?: QueryChatHistoriesInput
  ) {
    return this.getHistories(workspaceId, pagination, docId, options);
  }

  async cleanupSessions(input: {
    workspaceId: string;
    docId: string | undefined;
    sessionIds: string[];
  }) {
    try {
      const res = await this.requestJson<{ sessionIds: string[] }>(
        '/api/ai/sessions/cleanup',
        { body: input }
      );
      return res.sessionIds;
    } catch (err) {
      throw resolveError(err);
    }
  }

  async createContext(workspaceId: string, sessionId: string) {
    const validSessionId = requireSessionId(sessionId);
    const res = await this.requestJson<{ contextId: string }>(
      '/api/ai/contexts',
      {
        body: { sessionId: validSessionId, workspaceId },
      }
    );
    return res.contextId;
  }

  async addContextDoc(options: AddContextDocInput) {
    return this.requestJson<CopilotContextDoc>('/api/ai/contexts/docs', {
      body: options,
    });
  }

  async removeContextDoc(options: RemoveContextDocInput) {
    const res = await this.requestJson<{ removed: boolean }>(
      '/api/ai/contexts/docs',
      {
        body: options,
        method: 'DELETE',
      }
    );
    return Boolean(res.removed);
  }

  async addContextFile(content: File, options: AddContextFileInput) {
    const formData = new FormData();
    formData.append('payload', JSON.stringify(options));
    formData.append('file', content);
    return this.requestJson<CopilotContextFile>('/api/ai/contexts/files', {
      formData,
      timeout: 60000,
    });
  }

  async removeContextFile(options: RemoveContextFileInput) {
    const res = await this.requestJson<{ removed: boolean }>(
      '/api/ai/contexts/files',
      {
        body: options,
        method: 'DELETE',
      }
    );
    return Boolean(res.removed);
  }

  async addContextCategory(options: AddContextCategoryInput) {
    return this.requestJson<CopilotContextCategory>(
      '/api/ai/contexts/categories',
      { body: options }
    );
  }

  async removeContextCategory(options: RemoveContextCategoryInput) {
    const res = await this.requestJson<{ removed: boolean }>(
      '/api/ai/contexts/categories',
      {
        body: options,
        method: 'DELETE',
      }
    );
    return Boolean(res.removed);
  }

  async getContextDocsAndFiles(
    workspaceId: string,
    sessionId: string,
    contextId?: string
  ) {
    if (!isValidSessionId(sessionId)) {
      return undefined;
    }
    const res = await this.requestJson<{ contexts: ContextObjectPayload[] }>(
      '/api/ai/contexts/list',
      {
        body: { contextId, sessionId, workspaceId },
      }
    );
    return res.contexts[0];
  }

  async matchContext(
    content: string,
    workspaceId: string,
    sessionId: string,
    fileIds: string[]
  ) {
    return this.requestJson<{
      docs: ContextMatchedDocChunk[];
      files: ContextMatchedFileChunk[];
    }>('/api/ai/contexts/match', {
      body: { content, workspaceId, sessionId, fileIds },
    });
  }

  // Text or image to text
  chatTextStream(
    {
      sessionId,
      messageId,
      retry,
      reasoning,
      modelId,
      toolsConfig,
    }: {
      sessionId: string;
      messageId?: string;
      retry?: boolean;
      reasoning?: AIReasoningLevel | boolean;
      modelId?: string;
      toolsConfig?: AIToolsConfig;
    },
    endpoint = Endpoint.StreamObject
  ) {
    const validSessionId = requireSessionId(sessionId);
    let url = `/api/ai/chat/${validSessionId}/${endpoint}`;
    const queryString = this.paramsToQueryString({
      messageId,
      retry,
      reasoning,
      modelId,
      toolsConfig,
    });
    if (queryString) {
      url += `?${queryString}`;
    }
    return this.eventSource(url);
  }

  // Text or image to images
  imagesStream(
    sessionId: string,
    messageId?: string,
    seed?: string,
    endpoint = Endpoint.Images
  ) {
    const validSessionId = requireSessionId(sessionId);
    let url = `/api/ai/chat/${validSessionId}/${endpoint}`;
    const queryString = this.paramsToQueryString({
      messageId,
      seed,
    });
    if (queryString) {
      url += `?${queryString}`;
    }
    return this.eventSource(url);
  }

  paramsToQueryString(
    params: Record<string, string | boolean | undefined | Record<string, any>>
  ) {
    const queryString = new URLSearchParams();
    Object.entries(params).forEach(([key, value]) => {
      if (typeof value === 'boolean') {
        if (value) {
          queryString.append(key, 'true');
        }
      } else if (typeof value === 'string') {
        queryString.append(key, value);
      } else if (typeof value === 'object' && value !== null) {
        queryString.append(key, JSON.stringify(value));
      }
    });
    return queryString.toString();
  }

  async applyDocUpdates(
    workspaceId: string,
    docId: string,
    op: string,
    updates: string
  ) {
    const res = await this.requestJson<{ applied: boolean; markdown?: string }>(
      '/api/ai/docs/apply-updates',
      {
        body: { docId, op, updates, workspaceId },
      }
    );
    return res.markdown ?? '';
  }
}
