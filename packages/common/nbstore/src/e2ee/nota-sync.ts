import { AutoReconnectConnection } from '../connection';
import {
  type DocClock,
  type DocClocks,
  type DocRecord,
  DocStorageBase,
  type DocStorageOptions,
  type DocUpdate,
  OverCapacityError,
} from '../storage';
import {
  base64ToBytes,
  bytesToBase64,
  decryptDocPayload,
  deriveDocUpdateId,
  encryptDocPayload,
} from './crypto';

export class NotaSyncHttpError extends Error {
  constructor(
    public readonly status: number,
    public readonly path: string,
    public readonly code?: string,
    message?: string
  ) {
    super(message || `Nota Sync request failed (${status} ${path})`);
    this.name = 'NotaSyncHttpError';
  }
}

export interface NotaSyncCredentials {
  serverBaseUrl?: string;
  maxBlobBytes?: number;
  accessToken: string | null;
  workspaceKey: Uint8Array | null;
}

export interface NotaSyncWebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  addEventListener(
    type: 'open' | 'message' | 'close' | 'error',
    listener: (event: any) => void
  ): void;
  removeEventListener(
    type: 'open' | 'message' | 'close' | 'error',
    listener: (event: any) => void
  ): void;
}

export type NotaSyncWebSocketConstructor = new (
  url: string
) => NotaSyncWebSocketLike;

export const NOTA_SYNC_SCHEMA_VERSION = 1;

export interface NotaSyncDocStorageOptions extends DocStorageOptions {
  serverBaseUrl: string;
  accessToken?: string | null | (() => Promise<string> | string);
  workspaceKey?: Uint8Array | null;
  appVersion?: string;
  deviceName?: string;
  compactThreshold?: number;
  catchUpPageLimit?: number;
  enableWebSocket?: boolean;
  fetchImpl?: typeof fetch;
  webSocketConstructor?: NotaSyncWebSocketConstructor;
}

interface RemoteDocClockEntry {
  seq: number;
  updatedAt: string;
}

interface RemoteDocUpdatesResponse {
  snapshot: {
    compactedUpToSeq: number;
    ciphertextBase64: string;
    updatedAt: string;
  } | null;
  updates: Array<{
    seq: number;
    ciphertextBase64: string;
    createdAt: string;
  }>;
  hasMore?: boolean;
  syncedToSeq?: number;
}

interface RemotePushResponse {
  seq: number;
  updatedAt: string;
}

export type NotaSyncWsMessage =
  | {
      type: 'doc-update';
      workspaceId: string;
      docId: string;
      seq: number;
      ciphertextBase64: string;
      updatedAt: string;
    }
  | {
      type: 'doc-sync-needed';
      workspaceId: string;
      docId: string;
      seq: number;
      updatedAt: string;
    };

interface CachedDoc {
  bin: Uint8Array;
  /** Highest contiguous sequence verified complete by paginated HTTP catch-up. */
  verifiedSeq: number;
  /** Highest sequence observed via WS or local push (never used as catch-up/compaction watermark). */
  observedSeq: number;
  updatesSinceSnapshot: number;
}

const DEFAULT_COMPACT_THRESHOLD = 50;
const DEFAULT_CATCHUP_PAGE_LIMIT = 200;
const WS_AUTH_TIMEOUT_MS = 10_000;

function trimTrailingSlash(url: string): string {
  return url.replace(/\/+$/, '');
}

function toWebSocketUrl(baseUrl: string, workspaceId: string): string {
  const normalized = trimTrailingSlash(baseUrl);
  const wsBase = normalized.startsWith('https://')
    ? `wss://${normalized.slice('https://'.length)}`
    : normalized.startsWith('http://')
      ? `ws://${normalized.slice('http://'.length)}`
      : normalized;
  return `${wsBase}/v1/workspaces/${encodeURIComponent(workspaceId)}/ws`;
}

function seqToClock(seq: number): Date {
  return new Date(seq);
}

export class NotaSyncConnection extends AutoReconnectConnection<{
  ws: NotaSyncWebSocketLike | null;
  markClosing: () => void;
}> {
  private serverBaseUrl: string;
  private accessTokenSource: string | null | (() => Promise<string> | string);
  private unlocked: boolean;
  private activeReferences = 0;
  private versionError?: NotaSyncHttpError;
  private readonly authListeners = new Set<() => void>();

  constructor(
    private readonly options: {
      workspaceId: string;
      serverBaseUrl: string;
      accessToken?: string | null | (() => Promise<string> | string);
      unlocked?: boolean;
      appVersion?: string;
      deviceName?: string;
      enableWebSocket?: boolean;
      fetchImpl?: typeof fetch;
      webSocketConstructor?: NotaSyncWebSocketConstructor;
      onDocMessage?: (msg: NotaSyncWsMessage) => void;
    }
  ) {
    super();
    this.serverBaseUrl = options.serverBaseUrl;
    this.accessTokenSource = options.accessToken ?? null;
    this.unlocked = options.unlocked ?? true;
  }

  onAuthRequired(listener: () => void): () => void {
    this.authListeners.add(listener);
    return () => this.authListeners.delete(listener);
  }

  private pauseForUpdate(error: NotaSyncHttpError): void {
    // A retry cannot upgrade the running app. Keep credentials intact, but
    // stop reconnecting until the user switches servers or reloads Nota.
    this.versionError = error;
    super.disconnect(true);
  }

  private hasCredentials(): boolean {
    if (this.versionError) return false;
    if (!this.serverBaseUrl || !this.unlocked) return false;
    if (typeof this.accessTokenSource === 'function') return true;
    return Boolean(this.accessTokenSource);
  }

  setCredentialsState(input: {
    serverBaseUrl?: string;
    accessToken: string | null;
    unlocked: boolean;
  }): void {
    const nextUrl = input.serverBaseUrl ?? this.serverBaseUrl;
    const sameToken =
      typeof this.accessTokenSource !== 'function' &&
      this.accessTokenSource === input.accessToken;
    if (
      nextUrl === this.serverBaseUrl &&
      sameToken &&
      this.unlocked === input.unlocked
    ) {
      return;
    }
    if (nextUrl !== this.serverBaseUrl) this.versionError = undefined;
    this.serverBaseUrl = nextUrl;
    this.accessTokenSource = input.accessToken;
    this.unlocked = input.unlocked;
    super.disconnect(true);
    if (this.activeReferences > 0 && this.hasCredentials()) {
      super.connect();
    }
  }

  override connect(): void {
    this.activeReferences++;
    if (this.activeReferences === 1) {
      if (this.hasCredentials()) super.connect();
      else super.disconnect(true);
    }
  }

  override disconnect(force = false): void {
    this.activeReferences = force ? 0 : Math.max(0, this.activeReferences - 1);
    if (!this.activeReferences) super.disconnect(true);
  }

  async resolveToken(): Promise<string> {
    const token =
      typeof this.accessTokenSource === 'function'
        ? await this.accessTokenSource()
        : this.accessTokenSource;
    if (!token) {
      throw new Error('Nota Sync access token is missing.');
    }
    return token;
  }

  async requestJson<T>(path: string, init: RequestInit = {}): Promise<T> {
    if (this.versionError) throw this.versionError;
    const fetchFn = this.options.fetchImpl ?? fetch;
    const token = await this.resolveToken();
    const url = `${trimTrailingSlash(this.serverBaseUrl)}${path}`;
    const headers = new Headers(init.headers);
    headers.set('Authorization', `Bearer ${token}`);
    headers.set('X-Nota-Sync-Schema', String(NOTA_SYNC_SCHEMA_VERSION));
    if (this.options.appVersion) {
      headers.set('X-Nota-App-Version', this.options.appVersion);
    }
    if (this.options.deviceName) {
      headers.set('X-Nota-Device-Name', this.options.deviceName);
    }
    if (init.body !== undefined && !headers.has('Content-Type')) {
      headers.set('Content-Type', 'application/json');
    }
    const response = await fetchFn(url, { ...init, headers });
    if (!response.ok) {
      if (response.status === 401) {
        for (const listener of this.authListeners) listener();
      }
      const rawBody = await response.text().catch(() => '');
      let errorMessage = rawBody || response.statusText;
      let errorCode: string | undefined;
      try {
        const parsed = JSON.parse(rawBody) as {
          error?: unknown;
          code?: unknown;
        };
        if (typeof parsed.error === 'string') errorMessage = parsed.error;
        if (typeof parsed.code === 'string') errorCode = parsed.code;
      } catch {
        // non-JSON response body
      }
      const error = new NotaSyncHttpError(
        response.status,
        path,
        errorCode,
        errorMessage
      );
      if (
        response.status === 426 &&
        errorCode === 'SYNC_VERSION_MISMATCH' &&
        url === trimTrailingSlash(this.serverBaseUrl) + path
      ) {
        this.pauseForUpdate(error);
      }
      throw error;
    }
    if (response.status === 204) {
      return undefined as T;
    }
    return (await response.json()) as T;
  }

  protected override async doConnect(
    signal?: AbortSignal
  ): Promise<{ ws: NotaSyncWebSocketLike | null; markClosing: () => void }> {
    const token = await this.resolveToken();
    const WsCtor =
      this.options.webSocketConstructor ??
      (typeof WebSocket !== 'undefined'
        ? (WebSocket as unknown as NotaSyncWebSocketConstructor)
        : undefined);

    if (this.options.enableWebSocket === false || !WsCtor) {
      return { ws: null, markClosing: () => {} };
    }

    const wsUrl = toWebSocketUrl(this.serverBaseUrl, this.options.workspaceId);

    return new Promise((resolve, reject) => {
      const ws = new WsCtor(wsUrl);
      let settled = false;
      let authenticated = false;
      let closingIntentionally = false;
      const markClosing = () => {
        closingIntentionally = true;
      };

      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          closingIntentionally = true;
          ws.close(4001, 'Auth timeout');
          reject(new Error('Nota Sync WebSocket auth timed out.'));
        }
      }, WS_AUTH_TIMEOUT_MS);

      const onAbort = () => {
        if (!settled) {
          settled = true;
          closingIntentionally = true;
          clearTimeout(timer);
          ws.close(1000, 'Aborted');
          reject(new Error('Nota Sync WebSocket connection aborted.'));
        }
      };
      signal?.addEventListener('abort', onAbort, { once: true });

      const onOpen = () => {
        ws.send(
          JSON.stringify({
            type: 'auth',
            token,
            syncSchemaVersion: NOTA_SYNC_SCHEMA_VERSION,
            appVersion: this.options.appVersion,
          })
        );
      };

      const onMessage = (event: { data: unknown }) => {
        let parsed: Record<string, unknown>;
        try {
          const raw =
            typeof event.data === 'string'
              ? event.data
              : String(event.data ?? '');
          parsed = JSON.parse(raw) as Record<string, unknown>;
        } catch {
          return;
        }
        if (closingIntentionally) return;
        if (
          parsed['type'] === 'error' &&
          parsed['code'] === 'SYNC_VERSION_MISMATCH'
        ) {
          const error = new NotaSyncHttpError(
            426,
            '/ws',
            parsed['code'],
            typeof parsed['message'] === 'string'
              ? parsed['message']
              : 'Update Nota on both devices to resume sync.'
          );
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            signal?.removeEventListener('abort', onAbort);
            closingIntentionally = true;
            ws.close(4426, 'Update Nota');
            reject(error);
          }
          this.pauseForUpdate(error);
          return;
        }
        if (parsed['type'] === 'authenticated' && !authenticated) {
          authenticated = true;
          if (!settled) {
            settled = true;
            clearTimeout(timer);
            signal?.removeEventListener('abort', onAbort);
            resolve({ ws, markClosing });
          }
          return;
        }
        if (parsed['type'] === 'error' && !authenticated) {
          if (!settled) {
            settled = true;
            closingIntentionally = true;
            clearTimeout(timer);
            signal?.removeEventListener('abort', onAbort);
            ws.close(4003, 'Auth failed');
            reject(
              new Error(
                typeof parsed['message'] === 'string'
                  ? parsed['message']
                  : 'Nota Sync WebSocket auth failed.'
              )
            );
          }
          return;
        }
        if (
          authenticated &&
          (parsed['type'] === 'doc-update' ||
            parsed['type'] === 'doc-sync-needed')
        ) {
          this.options.onDocMessage?.(parsed as unknown as NotaSyncWsMessage);
        }
      };

      const onClose = () => {
        if (closingIntentionally) return;
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          reject(
            new Error('Nota Sync WebSocket closed before auth completed.')
          );
        } else if (this.status === 'connected') {
          this.error = new Error('Nota Sync WebSocket disconnected.');
        }
      };

      const onError = () => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          signal?.removeEventListener('abort', onAbort);
          reject(new Error('Nota Sync WebSocket connection error.'));
        }
      };

      ws.addEventListener('open', onOpen);
      ws.addEventListener('message', onMessage);
      ws.addEventListener('close', onClose);
      ws.addEventListener('error', onError);
    });
  }

  protected override doDisconnect(conn: {
    ws: NotaSyncWebSocketLike | null;
    markClosing: () => void;
  }): void {
    conn.markClosing();
    conn.ws?.close(1000, 'Client disconnect');
  }
}

/**
 * E2EE nbstore DocStorage client for Nota's private zero-knowledge sync server.
 *
 * Correctness invariants:
 * - All per-doc reads, pushes, WS merges, and compactions serialize via `lockDocForUpdate`.
 * - `verifiedSeq` advances ONLY after consistent paginated HTTP catch-up (`getDoc`).
 * - Live WS notifications and local pushes merge into memory for low latency without
 *   advancing `verifiedSeq`, so compaction can never prune un-fetched history.
 */
export class NotaSyncDocStorage extends DocStorageBase<NotaSyncDocStorageOptions> {
  static readonly identifier = 'nota-e2ee:doc';

  readonly requiresVerifiedPull = true;
  readonly connection: NotaSyncConnection;
  private workspaceKey: Uint8Array | null;
  private readonly cache = new Map<string, CachedDoc>();
  private readonly compacting = new Set<string>();

  constructor(options: NotaSyncDocStorageOptions) {
    super(options);
    this.workspaceKey = options.workspaceKey ?? null;
    this.connection = new NotaSyncConnection({
      workspaceId: options.id,
      serverBaseUrl: options.serverBaseUrl,
      accessToken: options.accessToken,
      unlocked: Boolean(this.workspaceKey),
      appVersion: options.appVersion,
      deviceName: options.deviceName,
      enableWebSocket: options.enableWebSocket,
      fetchImpl: options.fetchImpl,
      webSocketConstructor: options.webSocketConstructor,
      onDocMessage: msg => {
        this.handleWsMessage(msg).catch(() => undefined);
      },
    });
  }

  setCredentials(creds: NotaSyncCredentials): void {
    this.workspaceKey = creds.workspaceKey ? creds.workspaceKey.slice() : null;
    if (!this.workspaceKey || !creds.accessToken) {
      this.cache.clear();
    }
    this.connection.setCredentialsState({
      serverBaseUrl: creds.serverBaseUrl,
      accessToken: creds.accessToken,
      unlocked: Boolean(this.workspaceKey),
    });
  }

  private requireWorkspaceKey(): Uint8Array {
    if (!this.workspaceKey) {
      throw new Error(
        'Nota Sync workspace is locked. Unlock your sync passphrase first.'
      );
    }
    return this.workspaceKey;
  }

  private async handleWsMessage(msg: NotaSyncWsMessage): Promise<void> {
    if (msg.workspaceId !== this.spaceId) return;

    if (msg.type === 'doc-sync-needed') {
      const record = await this.getDoc(msg.docId);
      if (record) {
        this.emit('update', { ...record, isFullSnapshot: true });
      }
      return;
    }

    await using _lock = await this.lockDocForUpdate(msg.docId);
    const cached = this.cache.get(msg.docId);
    if (cached && msg.seq <= cached.verifiedSeq) return;

    try {
      const workspaceKey = this.requireWorkspaceKey();
      const decrypted = await decryptDocPayload(
        workspaceKey,
        this.spaceId,
        msg.docId,
        base64ToBytes(msg.ciphertextBase64)
      );
      const merged = cached
        ? await this.mergeUpdates([cached.bin, decrypted])
        : decrypted;
      this.cache.set(msg.docId, {
        bin: merged,
        // Never advance verifiedSeq from a WS push; earlier seqs may not be loaded yet.
        verifiedSeq: cached?.verifiedSeq ?? 0,
        observedSeq: Math.max(cached?.observedSeq ?? 0, msg.seq),
        updatesSinceSnapshot: (cached?.updatesSinceSnapshot ?? 0) + 1,
      });
      this.emit('update', {
        docId: msg.docId,
        bin: decrypted,
        timestamp: seqToClock(msg.seq),
      });
    } catch (error) {
      console.error('Failed to decrypt incoming Nota Sync update', error);
    }
  }

  private async fetchCompleteDocLocked(
    docId: string
  ): Promise<DocRecord | null> {
    const workspaceKey = this.requireWorkspaceKey();
    const cached = this.cache.get(docId);
    const pageLimit =
      this.options.catchUpPageLimit ?? DEFAULT_CATCHUP_PAGE_LIMIT;
    let cursor = cached?.verifiedSeq ?? 0;
    const decryptedParts: Uint8Array[] = cached ? [cached.bin] : [];
    let updatesSinceSnapshot = cached?.updatesSinceSnapshot ?? 0;
    let sawServerData = cursor > 0;

    while (true) {
      const path = `/v1/workspaces/${encodeURIComponent(this.spaceId)}/docs/${encodeURIComponent(docId)}/updates?afterSeq=${cursor}&limit=${pageLimit}`;
      const response =
        await this.connection.requestJson<RemoteDocUpdatesResponse>(path);

      if (response.snapshot && response.snapshot.compactedUpToSeq > cursor) {
        const snapBin = await decryptDocPayload(
          workspaceKey,
          this.spaceId,
          docId,
          base64ToBytes(response.snapshot.ciphertextBase64)
        );
        decryptedParts.push(snapBin);
        cursor = response.snapshot.compactedUpToSeq;
        updatesSinceSnapshot = 0;
        sawServerData = true;
      }

      let lastUpdateSeq = cursor;
      for (const item of response.updates) {
        if (item.seq <= lastUpdateSeq) continue;
        const updateBin = await decryptDocPayload(
          workspaceKey,
          this.spaceId,
          docId,
          base64ToBytes(item.ciphertextBase64)
        );
        decryptedParts.push(updateBin);
        lastUpdateSeq = item.seq;
        updatesSinceSnapshot++;
        sawServerData = true;
      }

      if (response.hasMore) {
        if (lastUpdateSeq <= cursor) {
          throw new Error(
            'Nota Sync pagination did not advance sequence cursor.'
          );
        }
        cursor = lastUpdateSeq;
        continue;
      }

      cursor = lastUpdateSeq;
      break;
    }

    if (!sawServerData || decryptedParts.length === 0 || cursor === 0) {
      return null;
    }

    const bin =
      decryptedParts.length === 1
        ? decryptedParts[0]
        : await this.mergeUpdates(decryptedParts);
    const observedSeq = Math.max(cached?.observedSeq ?? 0, cursor);
    this.cache.set(docId, {
      bin,
      verifiedSeq: cursor,
      observedSeq,
      updatesSinceSnapshot,
    });

    return {
      docId,
      bin,
      timestamp: seqToClock(cursor),
    };
  }

  override async getDoc(docId: string): Promise<DocRecord | null> {
    let record: DocRecord | null;
    let shouldCompact = false;
    {
      await using _lock = await this.lockDocForUpdate(docId);
      record = await this.fetchCompleteDocLocked(docId);
      const latest = this.cache.get(docId);
      if (
        !this.isReadonly &&
        latest &&
        latest.verifiedSeq > 0 &&
        latest.updatesSinceSnapshot >=
          (this.options.compactThreshold ?? DEFAULT_COMPACT_THRESHOLD)
      ) {
        shouldCompact = true;
      }
    }
    if (shouldCompact) {
      this.compactDoc(docId).catch(() => undefined);
    }
    return record;
  }

  override async pushDocUpdate(
    update: DocUpdate,
    origin?: string
  ): Promise<DocClock> {
    await using _lock = await this.lockDocForUpdate(update.docId);
    const workspaceKey = this.requireWorkspaceKey();
    const clientUpdateId = await deriveDocUpdateId(
      workspaceKey,
      this.spaceId,
      update.docId,
      update.bin
    );
    const ciphertext = await encryptDocPayload(
      workspaceKey,
      this.spaceId,
      update.docId,
      update.bin
    );
    const path = `/v1/workspaces/${encodeURIComponent(this.spaceId)}/docs/${encodeURIComponent(update.docId)}/updates`;
    let result: RemotePushResponse;
    try {
      result = await this.connection.requestJson<RemotePushResponse>(path, {
        method: 'POST',
        body: JSON.stringify({
          clientUpdateId,
          ciphertextBase64: bytesToBase64(ciphertext),
        }),
      });
    } catch (error) {
      if (error instanceof NotaSyncHttpError && error.status === 413) {
        throw new OverCapacityError(error);
      }
      throw error;
    }

    const cached = this.cache.get(update.docId);
    const merged = cached
      ? await this.mergeUpdates([cached.bin, update.bin])
      : update.bin;
    this.cache.set(update.docId, {
      bin: merged,
      // Keep verifiedSeq untouched until HTTP catch-up proves all earlier seqs are present.
      verifiedSeq: cached?.verifiedSeq ?? 0,
      observedSeq: Math.max(cached?.observedSeq ?? 0, result.seq),
      updatesSinceSnapshot: (cached?.updatesSinceSnapshot ?? 0) + 1,
    });

    const clock: DocClock = {
      docId: update.docId,
      timestamp: seqToClock(result.seq),
    };
    this.emit(
      'update',
      {
        ...clock,
        bin: update.bin,
        editor: update.editor,
      },
      origin
    );
    return clock;
  }

  async compactDoc(docId: string): Promise<void> {
    if (this.isReadonly || this.compacting.has(docId)) return;
    this.compacting.add(docId);
    try {
      await using _lock = await this.lockDocForUpdate(docId);
      await this.fetchCompleteDocLocked(docId);
      const cached = this.cache.get(docId);
      if (
        !cached ||
        cached.verifiedSeq === 0 ||
        cached.updatesSinceSnapshot < 2
      ) {
        return;
      }
      const workspaceKey = this.requireWorkspaceKey();
      const compactSeq = cached.verifiedSeq;
      const ciphertext = await encryptDocPayload(
        workspaceKey,
        this.spaceId,
        docId,
        cached.bin
      );
      const path = `/v1/workspaces/${encodeURIComponent(this.spaceId)}/docs/${encodeURIComponent(docId)}/snapshot`;
      await this.connection.requestJson<{ compactedUpToSeq: number }>(path, {
        method: 'PUT',
        body: JSON.stringify({
          compactedUpToSeq: compactSeq,
          ciphertextBase64: bytesToBase64(ciphertext),
        }),
      });
      const latest = this.cache.get(docId);
      if (latest && latest.verifiedSeq === compactSeq) {
        latest.updatesSinceSnapshot = 0;
      }
    } finally {
      this.compacting.delete(docId);
    }
  }

  override async getDocTimestamp(docId: string): Promise<DocClock | null> {
    const clocks = await this.getDocTimestamps();
    const ts = clocks[docId];
    return ts ? { docId, timestamp: ts } : null;
  }

  override async getDocTimestamps(after?: Date): Promise<DocClocks> {
    this.requireWorkspaceKey();
    const afterSeq = after ? Math.max(0, Math.floor(after.getTime())) : 0;
    const path = `/v1/workspaces/${encodeURIComponent(this.spaceId)}/docs?afterSeq=${afterSeq}`;
    const response = await this.connection.requestJson<{
      docs: Record<string, RemoteDocClockEntry>;
    }>(path);
    const out: DocClocks = {};
    for (const [docId, entry] of Object.entries(response.docs)) {
      out[docId] = seqToClock(entry.seq);
    }
    return out;
  }

  override async deleteDoc(docId: string): Promise<void> {
    this.requireWorkspaceKey();
    await using _lock = await this.lockDocForUpdate(docId);
    const path = `/v1/workspaces/${encodeURIComponent(this.spaceId)}/docs/${encodeURIComponent(docId)}`;
    await this.connection.requestJson<void>(path, { method: 'DELETE' });
    this.cache.delete(docId);
  }

  protected override async getDocSnapshot(
    _docId: string
  ): Promise<DocRecord | null> {
    return null;
  }
  protected override async setDocSnapshot(
    _snapshot: DocRecord,
    _previous: DocRecord | null
  ): Promise<boolean> {
    return false;
  }
  protected override async getDocUpdates(_docId: string): Promise<DocRecord[]> {
    return [];
  }
  protected override async markUpdatesMerged(
    _docId: string,
    _updates: DocRecord[]
  ): Promise<number> {
    return 0;
  }
}
