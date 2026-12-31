import {
  docLinkBaseURLMiddleware,
  MarkdownAdapter,
  titleMiddleware,
} from '@blocksuite/affine/shared/adapters';
import type { Store, Workspace } from '@blocksuite/affine/store';
import { applyUpdate } from 'yjs';

type WorkspaceContentSource = 'attachment' | 'doc' | 'transcript' | 'web';
type WorkspaceContentVisibility = 'private' | 'workspace';

export type WorkspaceContentDocument = {
  accessVerified: true;
  allowedUserIds?: string[];
  docId: string;
  markdown: string;
  source?: WorkspaceContentSource;
  title: string;
  updatedAt?: string;
  visibility?: WorkspaceContentVisibility;
};

type WorkspaceContentAccess = {
  allowedUserIds?: string[];
  readable: boolean;
  visibility?: WorkspaceContentVisibility;
};

export type WorkspaceContentSyncOptions = {
  accessForDocument: (input: {
    docId: string;
    meta: Record<string, unknown>;
    title: string;
  }) => Promise<WorkspaceContentAccess | boolean | null | undefined>;
  documentIds?: string[];
  readDocUpdate?: (docId: string) => Promise<Uint8Array | null>;
  signal?: AbortSignal;
  waitForDocLoaded?: (docId: string, signal?: AbortSignal) => Promise<void>;
  workspace: Workspace;
  workspaceId: string;
};

export type WorkspaceContentAccessForDocument =
  WorkspaceContentSyncOptions['accessForDocument'];

type WorkspaceContentReplacement = {
  complete: boolean;
  page: number;
  syncId: string;
};

type WorkspaceDocumentExportResult =
  | { document: WorkspaceContentDocument; kind: 'indexed' }
  | { kind: 'remove' }
  | { kind: 'retry' };

type ManifestFetchResult =
  | { kind: 'ok'; manifest: Map<string, string> }
  | { kind: 'unavailable' }
  | { kind: 'unsupported' };

const WORKSPACE_CONTENT_SYNC_PAGE_SIZE = 20;
const WORKSPACE_CONTENT_DELETE_BATCH_SIZE = 500;
const WORKSPACE_CONTENT_SLICE_BUDGET_MS = 8;
const WORKSPACE_CONTENT_SAFETY_NET_INTERVAL_MS = 10 * 60_000;
const workspaceContentSyncQueues = new Map<string, Promise<void>>();
// docId -> updated-date key last known to be in the AI index, per workspace.
const workspaceContentSyncStates = new Map<string, Map<string, string>>();

function nowMs() {
  return typeof performance !== 'undefined' &&
    typeof performance.now === 'function'
    ? performance.now()
    : Date.now();
}

function yieldToMainThread(signal?: AbortSignal) {
  return new Promise<void>(resolve => {
    if (signal?.aborted) {
      resolve();
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      resolve();
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, 0);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function isoDate(value: unknown) {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return new Date(value).toISOString();
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? undefined : parsed.toISOString();
  }
  return undefined;
}

function sourceForDocument(
  title: string,
  markdown: string
): WorkspaceContentSource {
  const value = `${title}\n${markdown}`.toLowerCase();
  return value.includes('meeting') || value.includes('transcript')
    ? 'transcript'
    : 'doc';
}

type DocMetaLike = Workspace['meta']['docMetas'][number];

function docUpdatedKey(meta: DocMetaLike) {
  return isoDate(meta.updatedDate ?? meta.createDate) ?? '';
}

function listIndexableDocMetas(workspace: Workspace, docIds?: string[]) {
  workspace.meta.initialize();
  const allowed = docIds ? new Set(docIds) : null;
  return workspace.meta.docMetas.filter(meta => {
    const record = meta as unknown as Record<string, unknown>;
    return (
      typeof meta.id === 'string' &&
      (!allowed || allowed.has(meta.id)) &&
      record.trash !== true &&
      record.isTemplate !== true
    );
  });
}

function sortDocMetasByUpdatedDesc(metas: DocMetaLike[]) {
  return [...metas].sort((left, right) => {
    const leftUpdated = Number(left.updatedDate ?? left.createDate ?? 0);
    const rightUpdated = Number(right.updatedDate ?? right.createDate ?? 0);
    return rightUpdated - leftUpdated;
  });
}

async function exportDocMarkdown(doc: Store) {
  doc.load();
  if (!doc.root) {
    return '';
  }

  const ownMeta =
    typeof doc.workspace?.meta?.getDocMeta === 'function'
      ? doc.workspace.meta.getDocMeta(doc.id)
      : doc.workspace?.meta?.docMetas.find(meta => meta.id === doc.id);

  const transformer = doc.getTransformer([
    docLinkBaseURLMiddleware(doc.workspace.id),
    // Linked documents are indexed separately under their own access decision.
    // Expanding synced content here would inherit the parent document's access.
    titleMiddleware(ownMeta ? [ownMeta] : []),
  ]);
  const snapshot = transformer.docToSnapshot(doc);
  if (!snapshot) {
    return '';
  }

  const adapter = new MarkdownAdapter(transformer, doc.provider);
  const result = await adapter.fromDocSnapshot({
    assets: transformer.assetsManager,
    snapshot,
  });
  return result.file.trim();
}

export async function resolveWorkspaceContentAccess(
  accessForDocument: WorkspaceContentSyncOptions['accessForDocument'],
  input: {
    docId: string;
    meta: Record<string, unknown>;
    title: string;
  }
) {
  try {
    const access = await accessForDocument(input);
    if (access === true) {
      return { readable: true } satisfies WorkspaceContentAccess;
    }
    if (!access || access.readable !== true) {
      return null;
    }
    return access;
  } catch {
    return null;
  }
}

async function exportUnloadedDocViaStaging(
  options: WorkspaceContentSyncOptions,
  meta: DocMetaLike
): Promise<
  { kind: 'ok'; markdown: string } | { kind: 'remove' } | { kind: 'retry' }
> {
  const { readDocUpdate } = options;
  const createStagingWorkspace = options.workspace.createStagingWorkspace;
  if (!readDocUpdate || !createStagingWorkspace) {
    return { kind: 'retry' };
  }

  let bin: Uint8Array | null;
  try {
    bin = await readDocUpdate(meta.id);
  } catch {
    return { kind: 'retry' };
  }
  if (options.signal?.aborted) {
    return { kind: 'retry' };
  }
  if (!bin || bin.byteLength === 0) {
    return { kind: 'remove' };
  }

  const staging = createStagingWorkspace.call(options.workspace);
  let store: Store | undefined;
  try {
    const stagingDoc = staging.createDoc(meta.id);
    staging.meta.setDocMeta(meta.id, {
      createDate: Number(meta.createDate ?? 0),
      tags: Array.isArray(meta.tags) ? [...meta.tags] : [],
      title: meta.title ?? '',
      ...(meta.updatedDate !== undefined
        ? { updatedDate: Number(meta.updatedDate) }
        : {}),
    });
    applyUpdate(stagingDoc.spaceDoc, bin);
    store = stagingDoc.getStore({ id: meta.id });
    if (!store) {
      return { kind: 'remove' };
    }
    const markdown = await exportDocMarkdown(store);
    return { kind: 'ok', markdown };
  } catch {
    // A document that cannot be safely exported must not retain stale AI access.
    return { kind: 'remove' };
  } finally {
    store?.dispose();
    staging.dispose();
    staging.doc.destroy();
  }
}

async function exportWorkspaceDocument(
  options: WorkspaceContentSyncOptions,
  meta: DocMetaLike
): Promise<WorkspaceDocumentExportResult> {
  if (options.signal?.aborted) {
    return { kind: 'retry' };
  }
  const record = meta as unknown as Record<string, unknown>;
  const title = meta.title?.trim() || 'Untitled';
  const access = await resolveWorkspaceContentAccess(
    options.accessForDocument,
    {
      docId: meta.id,
      meta: record,
      title,
    }
  );
  if (options.signal?.aborted) {
    return { kind: 'retry' };
  }
  if (!access) {
    return { kind: 'remove' };
  }

  const liveDoc = options.workspace.getDoc(meta.id);
  if (!liveDoc) {
    return { kind: 'remove' };
  }

  let markdown = '';
  const hasLiveBlocks = (liveDoc.yBlocks?.size ?? 0) > 0;
  const isLiveLoaded = liveDoc.ready === true || hasLiveBlocks;

  if (
    !isLiveLoaded &&
    options.readDocUpdate &&
    typeof options.workspace.createStagingWorkspace === 'function'
  ) {
    const exported = await exportUnloadedDocViaStaging(options, meta);
    if (exported.kind !== 'ok') {
      return { kind: exported.kind };
    }
    markdown = exported.markdown;
  } else if (
    !isLiveLoaded &&
    typeof options.workspace.acquireDoc === 'function'
  ) {
    let lease: { ready: Promise<void>; release(): void };
    try {
      lease = options.workspace.acquireDoc(meta.id);
    } catch {
      return { kind: 'retry' };
    }
    try {
      await lease.ready;
      if (options.signal?.aborted) {
        return { kind: 'retry' };
      }
      const store = liveDoc.getStore({ id: meta.id });
      if (!store) {
        return { kind: 'remove' };
      }
      try {
        markdown = await exportDocMarkdown(store);
      } catch {
        return { kind: 'remove' };
      }
    } catch {
      return { kind: 'retry' };
    } finally {
      lease.release();
    }
  } else {
    if (liveDoc.ready === true && options.waitForDocLoaded) {
      try {
        await options.waitForDocLoaded(meta.id, options.signal);
      } catch {
        return { kind: 'retry' };
      }
      if (options.signal?.aborted) {
        return { kind: 'retry' };
      }
    }

    // Without an id every call creates and permanently caches a new Store.
    const doc = liveDoc.getStore({ id: meta.id });
    if (!doc) {
      return { kind: 'remove' };
    }

    try {
      markdown = await exportDocMarkdown(doc);
    } catch {
      // A document that cannot be safely exported must not retain stale AI access.
      return { kind: 'remove' };
    }
  }

  if (!markdown) {
    return { kind: 'remove' };
  }

  return {
    document: {
      accessVerified: true,
      allowedUserIds: access.allowedUserIds,
      docId: meta.id,
      markdown,
      source: sourceForDocument(title, markdown),
      title,
      updatedAt: docUpdatedKey(meta) || undefined,
      visibility: access.visibility,
    },
    kind: 'indexed',
  };
}

async function exportWorkspaceDocumentBatch(
  options: WorkspaceContentSyncOptions,
  metas: DocMetaLike[]
) {
  const documents: WorkspaceContentDocument[] = [];
  const removeDocIds: string[] = [];
  const retryDocIds: string[] = [];
  let sliceStart = nowMs();

  for (let index = 0; index < metas.length; index++) {
    if (options.signal?.aborted) {
      for (let rest = index; rest < metas.length; rest++) {
        retryDocIds.push(metas[rest].id);
      }
      break;
    }

    const meta = metas[index];
    const outcome = await exportWorkspaceDocument(options, meta);
    if (outcome.kind === 'indexed') {
      documents.push(outcome.document);
    } else if (outcome.kind === 'remove') {
      removeDocIds.push(meta.id);
    } else {
      retryDocIds.push(meta.id);
    }

    if (
      index + 1 < metas.length &&
      nowMs() - sliceStart >= WORKSPACE_CONTENT_SLICE_BUDGET_MS
    ) {
      await yieldToMainThread(options.signal);
      sliceStart = nowMs();
    }
  }

  return { documents, removeDocIds, retryDocIds };
}

export async function buildWorkspaceDocuments(
  options: WorkspaceContentSyncOptions
) {
  const metas = sortDocMetasByUpdatedDesc(
    listIndexableDocMetas(options.workspace, options.documentIds)
  );
  const { documents } = await exportWorkspaceDocumentBatch(options, metas);
  return documents;
}

export async function upsertWorkspaceContentDocuments(options: {
  documents: WorkspaceContentDocument[];
  replacement?: WorkspaceContentReplacement;
  workspaceId: string;
}) {
  if (!options.documents.length && !options.replacement) {
    return { indexed: 0, total: 0, workspaceId: options.workspaceId };
  }

  const response = await fetch('/v1/workspace/content/upsert', {
    body: JSON.stringify({
      documents: options.documents,
      replacement: options.replacement,
      workspaceId: options.workspaceId,
    }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });
  if (!response.ok) {
    throw new Error(`Failed to index workspace content: ${response.status}`);
  }
  return (await response.json()) as {
    indexed: number;
    removed?: number;
    total: number;
    workspaceId: string;
  };
}

function createWorkspaceContentSyncId() {
  return (
    globalThis.crypto?.randomUUID?.() ??
    `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`
  );
}

export async function syncWorkspaceContentPages(options: {
  documents: WorkspaceContentDocument[];
  pageSize?: number;
  replaceWorkspace: boolean;
  requestedDocIds?: string[];
  syncId?: string;
  workspaceId: string;
}) {
  const requestedPageSize =
    options.pageSize ?? WORKSPACE_CONTENT_SYNC_PAGE_SIZE;
  const pageSize = Number.isFinite(requestedPageSize)
    ? Math.max(1, Math.floor(requestedPageSize))
    : WORKSPACE_CONTENT_SYNC_PAGE_SIZE;
  const pageCount = Math.max(1, Math.ceil(options.documents.length / pageSize));
  const syncId = options.replaceWorkspace
    ? (options.syncId ?? createWorkspaceContentSyncId())
    : undefined;
  let indexed = 0;
  let latest = {
    indexed: 0,
    total: 0,
    workspaceId: options.workspaceId,
  };

  if (!options.replaceWorkspace && options.requestedDocIds?.length) {
    const indexedDocIds = new Set(
      options.documents.map(document => document.docId)
    );
    const unreadableDocIds = options.requestedDocIds.filter(
      docId => !indexedDocIds.has(docId)
    );
    if (unreadableDocIds.length) {
      const deleted = await deleteWorkspaceContentDocuments({
        docIds: unreadableDocIds,
        workspaceId: options.workspaceId,
      });
      latest = {
        indexed: 0,
        total: deleted.total,
        workspaceId: deleted.workspaceId,
      };
    }
  }

  for (let page = 0; page < pageCount; page++) {
    const documents = options.documents.slice(
      page * pageSize,
      (page + 1) * pageSize
    );
    if (!documents.length && !options.replaceWorkspace) {
      continue;
    }
    latest = await upsertWorkspaceContentDocuments({
      documents,
      replacement:
        options.replaceWorkspace && syncId
          ? {
              complete: page === pageCount - 1,
              page,
              syncId,
            }
          : undefined,
      workspaceId: options.workspaceId,
    });
    indexed += latest.indexed;
  }

  return { ...latest, indexed };
}

export async function deleteWorkspaceContentDocuments(options: {
  docIds: string[];
  workspaceId: string;
}) {
  const docIds = options.docIds.map(docId => docId.trim()).filter(Boolean);
  if (!docIds.length) {
    return { removed: 0, total: 0, workspaceId: options.workspaceId };
  }

  const response = await fetch('/v1/workspace/content/delete', {
    body: JSON.stringify({
      docIds,
      workspaceId: options.workspaceId,
    }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });
  if (!response.ok) {
    throw new Error(
      `Failed to remove workspace content from index: ${response.status}`
    );
  }
  return (await response.json()) as {
    removed: number;
    total: number;
    workspaceId: string;
  };
}

async function streamWorkspaceReplacementSync(
  options: WorkspaceContentSyncOptions,
  metas: DocMetaLike[]
) {
  const syncId = createWorkspaceContentSyncId();
  const ordered = sortDocMetasByUpdatedDesc(metas);
  const pageSize = WORKSPACE_CONTENT_SYNC_PAGE_SIZE;
  let page = 0;
  let indexed = 0;
  let latest = {
    indexed: 0,
    total: 0,
    workspaceId: options.workspaceId,
  };
  let buffer: WorkspaceContentDocument[] = [];

  for (let offset = 0; offset < ordered.length; offset += pageSize) {
    if (options.signal?.aborted) {
      throw new Error('Workspace content sync aborted.');
    }
    const chunk = ordered.slice(offset, offset + pageSize);
    const { documents, retryDocIds } = await exportWorkspaceDocumentBatch(
      options,
      chunk
    );
    if (options.signal?.aborted) {
      throw new Error('Workspace content sync aborted.');
    }
    if (retryDocIds.length) {
      throw new Error(
        `Skipped workspace replacement because ${retryDocIds.length} document(s) could not be loaded.`
      );
    }

    buffer.push(...documents);
    const hasMoreMetas = offset + pageSize < ordered.length;
    while (
      buffer.length > pageSize ||
      (hasMoreMetas && buffer.length >= pageSize)
    ) {
      const batch = buffer.slice(0, pageSize);
      buffer = buffer.slice(pageSize);
      latest = await upsertWorkspaceContentDocuments({
        documents: batch,
        replacement: { complete: false, page, syncId },
        workspaceId: options.workspaceId,
      });
      indexed += latest.indexed;
      page++;
    }

    if (hasMoreMetas) {
      await yieldToMainThread(options.signal);
    }
  }

  latest = await upsertWorkspaceContentDocuments({
    documents: buffer,
    replacement: { complete: true, page, syncId },
    workspaceId: options.workspaceId,
  });
  indexed += latest.indexed;

  return { ...latest, indexed };
}

async function performWorkspaceContentSync(
  options: WorkspaceContentSyncOptions
) {
  const metas = listIndexableDocMetas(options.workspace, options.documentIds);
  if (!options.documentIds) {
    return streamWorkspaceReplacementSync(options, metas);
  }

  const ordered = sortDocMetasByUpdatedDesc(metas);
  const { documents, retryDocIds } = await exportWorkspaceDocumentBatch(
    options,
    ordered
  );
  if (retryDocIds.length) {
    throw new Error(
      `Failed to load ${retryDocIds.length} document(s) for AI index sync.`
    );
  }
  return syncWorkspaceContentPages({
    documents,
    replaceWorkspace: false,
    requestedDocIds: options.documentIds,
    workspaceId: options.workspaceId,
  });
}

async function fetchWorkspaceContentManifest(
  workspaceId: string,
  signal?: AbortSignal
): Promise<ManifestFetchResult> {
  try {
    const response = await fetch(
      `/v1/workspace/content/manifest?workspaceId=${encodeURIComponent(workspaceId)}`,
      signal ? { signal } : undefined
    );
    if (response.status === 404) {
      return { kind: 'unsupported' };
    }
    if (!response.ok) {
      return { kind: 'unavailable' };
    }
    const body = (await response.json()) as {
      documents?: Array<{ docId?: unknown; updatedAt?: unknown }>;
    };
    if (!Array.isArray(body?.documents)) {
      return { kind: 'unavailable' };
    }
    const manifest = new Map<string, string>();
    for (const document of body.documents) {
      if (typeof document?.docId === 'string') {
        manifest.set(document.docId, isoDate(document.updatedAt) ?? '');
      }
    }
    return { kind: 'ok', manifest };
  } catch {
    return { kind: 'unavailable' };
  }
}

async function performIncrementalWorkspaceContentSync(
  options: WorkspaceContentSyncOptions
) {
  if (options.signal?.aborted) {
    return { indexed: 0, total: 0, workspaceId: options.workspaceId };
  }

  const { workspaceId } = options;
  const indexableMetas = listIndexableDocMetas(options.workspace);
  const current = new Map(
    indexableMetas.map(meta => [meta.id, docUpdatedKey(meta)] as const)
  );

  let seeded = workspaceContentSyncStates.get(workspaceId);
  if (!seeded) {
    const manifestResult = await fetchWorkspaceContentManifest(
      workspaceId,
      options.signal
    );
    if (options.signal?.aborted) {
      return { indexed: 0, total: 0, workspaceId };
    }
    if (manifestResult.kind === 'unsupported') {
      return { indexed: 0, total: 0, workspaceId };
    }
    if (manifestResult.kind === 'unavailable') {
      const result = await streamWorkspaceReplacementSync(
        options,
        indexableMetas
      );
      workspaceContentSyncStates.set(workspaceId, current);
      return result;
    }
    seeded = manifestResult.manifest;
    workspaceContentSyncStates.set(workspaceId, seeded);
  }
  const synced = seeded;

  const changedMetas = sortDocMetasByUpdatedDesc(
    indexableMetas.filter(meta => synced.get(meta.id) !== current.get(meta.id))
  );
  const removedIds = [...synced.keys()].filter(docId => !current.has(docId));

  let indexed = 0;
  let latest = { indexed: 0, total: 0, workspaceId };
  const pageSize = WORKSPACE_CONTENT_SYNC_PAGE_SIZE;

  for (let offset = 0; offset < changedMetas.length; offset += pageSize) {
    if (options.signal?.aborted) {
      return { ...latest, indexed };
    }

    const chunk = changedMetas.slice(offset, offset + pageSize);
    const { documents, removeDocIds } = await exportWorkspaceDocumentBatch(
      options,
      chunk
    );
    if (options.signal?.aborted) {
      return { ...latest, indexed };
    }

    if (removeDocIds.length) {
      const deleted = await deleteWorkspaceContentDocuments({
        docIds: removeDocIds,
        workspaceId,
      });
      latest = {
        indexed: 0,
        total: deleted.total,
        workspaceId: deleted.workspaceId,
      };
      for (const docId of removeDocIds) {
        synced.set(docId, current.get(docId) ?? '');
      }
    }

    if (documents.length) {
      latest = await upsertWorkspaceContentDocuments({
        documents,
        workspaceId,
      });
      indexed += latest.indexed;
      for (const doc of documents) {
        synced.set(doc.docId, current.get(doc.docId) ?? '');
      }
    }

    if (offset + pageSize < changedMetas.length) {
      await yieldToMainThread(options.signal);
    }
  }

  for (
    let offset = 0;
    offset < removedIds.length;
    offset += WORKSPACE_CONTENT_DELETE_BATCH_SIZE
  ) {
    if (options.signal?.aborted) {
      return { ...latest, indexed };
    }
    const batch = removedIds.slice(
      offset,
      offset + WORKSPACE_CONTENT_DELETE_BATCH_SIZE
    );
    const deleted = await deleteWorkspaceContentDocuments({
      docIds: batch,
      workspaceId,
    });
    latest = {
      indexed: 0,
      total: deleted.total,
      workspaceId: deleted.workspaceId,
    };
    for (const docId of batch) {
      synced.delete(docId);
    }
  }

  return { ...latest, indexed };
}

function enqueueWorkspaceContentSync<T>(
  workspaceId: string,
  task: () => Promise<T>
) {
  const previous =
    workspaceContentSyncQueues.get(workspaceId) ?? Promise.resolve();
  const current = previous.catch(() => {}).then(task);
  const settled = current.then(
    () => {},
    () => {}
  );
  workspaceContentSyncQueues.set(workspaceId, settled);
  settled
    .finally(() => {
      if (workspaceContentSyncQueues.get(workspaceId) === settled) {
        workspaceContentSyncQueues.delete(workspaceId);
      }
    })
    .catch(() => {});
  return current;
}

export function syncWorkspaceContentIndex(
  options: WorkspaceContentSyncOptions
) {
  return enqueueWorkspaceContentSync(options.workspaceId, () =>
    performWorkspaceContentSync(options)
  );
}

function runWorkspaceContentIndexSync(
  options: WorkspaceContentSyncOptions & {
    debounceMs?: number;
    intervalMs?: number;
    onError?: (error: unknown) => void;
  }
) {
  const debounceMs = options.debounceMs ?? 1200;
  const intervalMs =
    options.intervalMs ?? WORKSPACE_CONTENT_SAFETY_NET_INTERVAL_MS;
  const abort = new AbortController();
  let disposed = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let interval: ReturnType<typeof setInterval> | undefined;
  let subscription: { unsubscribe: () => void } | undefined;
  let cancelFirstSync = () => {};

  const sync = async () => {
    if (disposed) {
      return;
    }
    try {
      await enqueueWorkspaceContentSync(options.workspaceId, () =>
        performIncrementalWorkspaceContentSync({
          ...options,
          signal: abort.signal,
        })
      );
    } catch (error) {
      if (!disposed) {
        options.onError?.(error);
      }
    }
  };
  const scheduleSync = () => {
    if (disposed) {
      return;
    }
    if (timer) {
      clearTimeout(timer);
    }
    timer = setTimeout(() => {
      timer = undefined;
      sync().catch(() => {});
    }, debounceMs);
  };
  const start = () => {
    if (disposed) {
      return;
    }
    sync().catch(() => {});
    subscription =
      options.workspace.slots.docListUpdated.subscribe(scheduleSync);
    interval = setInterval(scheduleSync, intervalMs);
  };

  // Keep startup work off the critical path.
  if (typeof requestIdleCallback === 'function') {
    const handle = requestIdleCallback(start, { timeout: 5000 });
    cancelFirstSync = () => cancelIdleCallback(handle);
  } else {
    const handle = setTimeout(start, 2000);
    cancelFirstSync = () => clearTimeout(handle);
  }

  return () => {
    disposed = true;
    abort.abort();
    cancelFirstSync();
    if (timer) {
      clearTimeout(timer);
    }
    if (interval) {
      clearInterval(interval);
    }
    subscription?.unsubscribe();
  };
}

export function startWorkspaceContentIndexSync(
  options: Parameters<typeof runWorkspaceContentIndexSync>[0]
) {
  const locks = typeof navigator === 'undefined' ? undefined : navigator.locks;
  if (!locks) {
    return runWorkspaceContentIndexSync(options);
  }

  // Only one tab per workspace syncs; the others wait and take over when the
  // owner closes.
  const abort = new AbortController();
  let stop: (() => void) | undefined;
  let release: (() => void) | undefined;
  locks
    .request(
      `nota-ai-index:${options.workspaceId}`,
      { signal: abort.signal },
      () => {
        stop = runWorkspaceContentIndexSync(options);
        return new Promise<void>(resolve => {
          release = resolve;
        });
      }
    )
    .catch(() => {});

  return () => {
    abort.abort();
    stop?.();
    release?.();
  };
}
