import { toArrayBuffer } from '@nota/core/utils/array-buffer';
import { DebugLogger } from '@nota/debug';
import type { FrameworkProvider } from '@nota/infra';
import { LiveData, Service } from '@nota/infra';
import {
  type BlobStorage,
  type DocStorage,
  type ListedBlobRecord,
} from '@nota/nbstore';
import type { NotaSyncCredentials } from '@nota/nbstore/e2ee';
import {
  IndexedDBBlobStorage,
  IndexedDBBlobSyncStorage,
  IndexedDBDocStorage,
  IndexedDBDocSyncStorage,
  IndexedDBIndexerStorage,
  IndexedDBIndexerSyncStorage,
} from '@nota/nbstore/idb';
import {
  SqliteBlobStorage,
  SqliteBlobSyncStorage,
  SqliteDocStorage,
  SqliteDocSyncStorage,
  SqliteIndexerStorage,
  SqliteIndexerSyncStorage,
} from '@nota/nbstore/sqlite';
import type { WorkerInitOptions } from '@nota/nbstore/worker/client';
import { nanoid } from 'nanoid';
import {
  distinctUntilChanged,
  map,
  Observable,
  skip,
  type Subscription,
} from 'rxjs';
import { Doc as YDoc, encodeStateAsUpdate } from 'yjs';

import { GoogleAuthService } from '../../google-auth';
import {
  currentDeviceLabel,
  currentSyncRelease,
  type NotaSyncBlobStorageMode,
  type NotaSyncRemoteWorkspace,
  NotaSyncService,
} from '../../nota-sync';
import type {
  WorkspaceFlavourProvider,
  WorkspaceFlavoursProvider,
  WorkspaceMetadata,
  WorkspaceProfileInfo,
} from '../../workspace';
import { WorkspaceImpl } from '../../workspace/impls/workspace';
import type { WorkspaceCreateOptions } from '../../workspace/providers/flavour';
import { getWorkspaceProfileWorker } from './out-worker';
import {
  dedupeWorkspaceIds,
  normalizeWorkspaceIds,
} from './workspace-id-utils';

const NOTA_SYNC_WORKSPACES_KEY = 'nota-sync-workspaces:v1';
const NOTA_SYNC_WORKSPACE_META_KEY = 'nota-sync-workspace-metadata:v1';
const NOTA_SYNC_DEFAULT_BLOB_MODE_KEY = 'nota-sync-default-blob-mode:v1';
export const NOTA_SYNC_WORKSPACE_CHANGED_CHANNEL =
  'nota-sync-workspace-changed';

const logger = new DebugLogger('nota-sync-workspace');

export interface NotaSyncWorkspaceMeta {
  id: string;
  ownerUserId?: string;
  blobStorageMode: NotaSyncBlobStorageMode;
  syncPaused?: boolean;
  hidden?: boolean;
  name?: string;
  avatar?: string;
  createdAt: string;
  updatedAt: string;
}

// Retain other accounts' caches for when their owners sign back in.
function getCachedWorkspaceIds(): string[] {
  try {
    return normalizeWorkspaceIds(
      JSON.parse(localStorage.getItem(NOTA_SYNC_WORKSPACES_KEY) ?? '[]')
    );
  } catch (error) {
    logger.error('Failed to read Nota Sync workspace ids', error);
    return [];
  }
}

function setNotaSyncWorkspaceIds(
  idsOrUpdater: string[] | ((ids: string[]) => string[])
): void {
  const next = normalizeWorkspaceIds(
    typeof idsOrUpdater === 'function'
      ? idsOrUpdater(getCachedWorkspaceIds())
      : idsOrUpdater
  );
  try {
    localStorage.setItem(
      NOTA_SYNC_WORKSPACES_KEY,
      JSON.stringify(dedupeWorkspaceIds(next))
    );
  } catch (error) {
    logger.error('Failed to save Nota Sync workspace ids', error);
  }
}

function getAllNotaSyncWorkspaceMeta(): Record<string, NotaSyncWorkspaceMeta> {
  try {
    const raw = localStorage.getItem(NOTA_SYNC_WORKSPACE_META_KEY);
    if (!raw) return {};
    return JSON.parse(raw) ?? {};
  } catch (error) {
    logger.error('Failed to read Nota Sync workspace metadata', error);
    return {};
  }
}

function setAllNotaSyncWorkspaceMeta(
  updater: (
    current: Record<string, NotaSyncWorkspaceMeta>
  ) => Record<string, NotaSyncWorkspaceMeta>
): void {
  const next = updater(getAllNotaSyncWorkspaceMeta());
  try {
    localStorage.setItem(NOTA_SYNC_WORKSPACE_META_KEY, JSON.stringify(next));
  } catch (error) {
    logger.error('Failed to save Nota Sync workspace metadata', error);
  }
}

function broadcastNotaSyncWorkspaceChange(id: string | null) {
  if (typeof BroadcastChannel === 'undefined') return;
  const channel = new BroadcastChannel(NOTA_SYNC_WORKSPACE_CHANGED_CHANNEL);
  channel.postMessage(id);
  channel.close();
}

export function getNotaSyncWorkspaceOwner(id: string): string | undefined {
  return getAllNotaSyncWorkspaceMeta()[id]?.ownerUserId;
}

function belongsToUser(
  meta: NotaSyncWorkspaceMeta | undefined,
  userId: string | undefined
) {
  return !!userId && meta?.ownerUserId === userId && !meta.hidden;
}

export function getNotaSyncWorkspaceAccess(
  id: string,
  userId: string | undefined
) {
  const meta = getAllNotaSyncWorkspaceMeta()[id];
  const cached = getCachedWorkspaceIds().includes(id);
  if (!cached && !meta) return undefined;
  return cached && belongsToUser(meta, userId) ? 'owned' : 'blocked';
}

// Register the authenticated list before routing, including on a fresh device.
export function registerNotaSyncWorkspaces(
  userId: string,
  remote: NotaSyncRemoteWorkspace[]
) {
  const existing = getAllNotaSyncWorkspaceMeta();
  const visible = remote.filter(({ id }) => {
    const meta = existing[id];
    return !meta?.hidden && (!meta?.ownerUserId || meta.ownerUserId === userId);
  });
  if (!visible.length) return visible;

  setAllNotaSyncWorkspaceMeta(current => {
    const next = { ...current };
    for (const ws of visible) {
      next[ws.id] = {
        ...current[ws.id],
        id: ws.id,
        ownerUserId: userId,
        blobStorageMode: ws.blobStorageMode,
        createdAt: current[ws.id]?.createdAt ?? ws.createdAt,
        updatedAt: ws.updatedAt,
      };
    }
    return next;
  });
  setNotaSyncWorkspaceIds(ids => [...ids, ...visible.map(ws => ws.id)]);
  broadcastNotaSyncWorkspaceChange(null);
  return visible;
}

export function getNotaSyncWorkspaceBlobMode(
  id: string
): NotaSyncBlobStorageMode {
  return getAllNotaSyncWorkspaceMeta()[id]?.blobStorageMode ?? 'nota-s3';
}

export function getDefaultNotaSyncBlobMode(): NotaSyncBlobStorageMode {
  try {
    const val = localStorage.getItem(NOTA_SYNC_DEFAULT_BLOB_MODE_KEY);
    if (val === 'google-drive' || val === 'nota-s3' || val === 'none') {
      return val;
    }
  } catch {
    // ignore
  }
  return 'nota-s3';
}

export function setDefaultNotaSyncBlobMode(
  mode: NotaSyncBlobStorageMode
): void {
  try {
    localStorage.setItem(NOTA_SYNC_DEFAULT_BLOB_MODE_KEY, mode);
  } catch {
    // ignore
  }
}

export function isNotaSyncWorkspacePaused(id: string): boolean {
  const meta = getAllNotaSyncWorkspaceMeta()[id];
  return !!(meta?.syncPaused || meta?.hidden);
}

export function setNotaSyncWorkspacePaused(id: string, paused: boolean): void {
  const now = new Date().toISOString();
  setAllNotaSyncWorkspaceMeta(current => {
    const existing = current[id];
    return {
      ...current,
      [id]: {
        ...existing,
        id,
        blobStorageMode: existing?.blobStorageMode ?? 'nota-s3',
        createdAt: existing?.createdAt ?? now,
        syncPaused: paused,
        updatedAt: now,
      },
    };
  });
  broadcastNotaSyncWorkspaceChange(id);
}

export class NotaSyncWorkspaceFlavourProvider implements WorkspaceFlavourProvider {
  readonly flavour = 'nota-sync';

  private readonly notaSyncService: NotaSyncService;
  private readonly googleAuthService: GoogleAuthService;
  private readonly accountSubscription: Subscription;
  private accountVersion = 0;
  private disposed = false;
  private readonly revalidationTimer = setInterval(() => {
    if (this.notaSyncService.getAccessToken()) {
      this.revalidate();
    }
  }, 60_000);

  constructor(framework: FrameworkProvider) {
    this.notaSyncService = framework.get(NotaSyncService);
    this.googleAuthService = framework.get(GoogleAuthService);
    const { user$, ready } = this.notaSyncService;
    // A previous account's refresh must never delay the new account or
    // replace its list, even if the user switches back before it completes.
    this.accountSubscription = user$
      .pipe(
        map(user => user?.id),
        distinctUntilChanged(),
        skip(1)
      )
      .subscribe(() => {
        this.accountVersion++;
        this.isRevalidating$.next(false);
      });
    // The saved owner is published before the network check. When there is
    // no saved owner, ready resolves as soon as the vault has been read.
    if (!user$.value && getCachedWorkspaceIds().length) {
      this.isRevalidating$.next(true);
      const finishRestore = () => {
        if (!this.disposed && this.accountVersion === 0) {
          this.isRevalidating$.next(false);
        }
      };
      ready.then(finishRestore, finishRestore);
    }
    if (this.notaSyncService.getAccessToken()) {
      this.revalidate();
    }
  }

  DocStorageType =
    BUILD_CONFIG.isElectron || BUILD_CONFIG.isIOS || BUILD_CONFIG.isAndroid
      ? SqliteDocStorage
      : IndexedDBDocStorage;
  BlobStorageType =
    BUILD_CONFIG.isElectron || BUILD_CONFIG.isIOS || BUILD_CONFIG.isAndroid
      ? SqliteBlobStorage
      : IndexedDBBlobStorage;
  DocSyncStorageType =
    BUILD_CONFIG.isElectron || BUILD_CONFIG.isIOS || BUILD_CONFIG.isAndroid
      ? SqliteDocSyncStorage
      : IndexedDBDocSyncStorage;
  BlobSyncStorageType =
    BUILD_CONFIG.isElectron || BUILD_CONFIG.isIOS || BUILD_CONFIG.isAndroid
      ? SqliteBlobSyncStorage
      : IndexedDBBlobSyncStorage;
  IndexerStorageType =
    BUILD_CONFIG.isElectron || BUILD_CONFIG.isIOS || BUILD_CONFIG.isAndroid
      ? SqliteIndexerStorage
      : IndexedDBIndexerStorage;
  IndexerSyncStorageType = BUILD_CONFIG.isElectron
    ? SqliteIndexerSyncStorage
    : IndexedDBIndexerSyncStorage;

  workspaces$ = LiveData.from(
    new Observable<WorkspaceMetadata[]>(subscriber => {
      let last: WorkspaceMetadata[] | null = null;
      const emit = () => {
        const userId = this.notaSyncService.user$.value?.id;
        const metadata = getAllNotaSyncWorkspaceMeta();
        const value = getCachedWorkspaceIds()
          .filter(id => belongsToUser(metadata[id], userId))
          .map(id => ({ id, flavour: this.flavour }));
        const changed =
          last === null ||
          last.length !== value.length ||
          last.some((m, i) => m.id !== value[i].id);
        if (!changed) return;
        subscriber.next(value);
        last = value;
      };

      const subscription = this.notaSyncService.user$.subscribe(emit);
      const channel =
        typeof BroadcastChannel === 'undefined'
          ? null
          : new BroadcastChannel(NOTA_SYNC_WORKSPACE_CHANGED_CHANNEL);
      channel?.addEventListener('message', emit);
      return () => {
        subscription.unsubscribe();
        channel?.close();
      };
    }),
    []
  );

  isRevalidating$ = new LiveData(false);

  dispose(): void {
    this.disposed = true;
    this.accountSubscription.unsubscribe();
    clearInterval(this.revalidationTimer);
  }

  revalidate(): void {
    void this.syncRemoteWorkspaceList().catch(() => undefined);
  }

  private async syncRemoteWorkspaceList(): Promise<void> {
    if (this.disposed || this.isRevalidating$.value) return;
    const userId = this.notaSyncService.user$.value?.id;
    if (!userId || !this.notaSyncService.getAccessToken()) return;
    const version = this.accountVersion;
    this.isRevalidating$.next(true);
    try {
      const remote = await this.notaSyncService.refreshRemoteWorkspaces({
        openFirst: true,
      });
      if (!this.disposed && version === this.accountVersion) {
        registerNotaSyncWorkspaces(userId, remote);
      }
    } catch (error) {
      logger.error('Failed to refresh Nota Sync workspaces', error);
    } finally {
      if (version === this.accountVersion) this.isRevalidating$.next(false);
    }
  }

  async createWorkspace(
    initial: (
      docCollection: WorkspaceImpl,
      blobStorage: BlobStorage,
      docStorage: DocStorage
    ) => Promise<void>,
    options?: WorkspaceCreateOptions
  ): Promise<WorkspaceMetadata> {
    if (this.notaSyncService.status$.value !== 'unlocked') {
      throw new Error('Sign in and unlock your notes before starting sync.');
    }
    const ownerUserId = this.notaSyncService.user$.value?.id;
    if (!ownerUserId) {
      throw new Error('Nota Sync account is not signed in.');
    }
    if (
      options?.firstForAccount !== undefined &&
      options.firstForAccount !== ownerUserId
    ) {
      throw new Error('The signed-in account changed. Try syncing again.');
    }

    const id = nanoid();
    const blobStorageMode = getDefaultNotaSyncBlobMode();

    const docStorage = new this.DocStorageType({
      id,
      flavour: this.flavour,
      type: 'workspace',
    });
    docStorage.connection.connect();
    await docStorage.connection.waitForConnected();

    const blobStorage = new this.BlobStorageType({
      id,
      flavour: this.flavour,
      type: 'workspace',
    });
    blobStorage.connection.connect();
    await blobStorage.connection.waitForConnected();

    const docList = new Set<YDoc>();
    const docCollection = new WorkspaceImpl({
      id,
      rootDoc: new YDoc({ guid: id }),
      blobSource: {
        get: async key => {
          const record = await blobStorage.get(key);
          return record
            ? new Blob([toArrayBuffer(record.data)], { type: record.mime })
            : null;
        },
        delete: async () => undefined,
        list: async () => [],
        set: async (blobId, blob) => {
          await blobStorage.set({
            key: blobId,
            data: new Uint8Array(await blob.arrayBuffer()),
            mime: blob.type,
          });
          return blobId;
        },
        name: 'blob',
        readonly: false,
      },
      onLoadDoc(doc) {
        docList.add(doc);
      },
    });

    try {
      await initial(docCollection, blobStorage, docStorage);
      docList.add(docCollection.doc);
      for (const subdoc of docList) {
        await docStorage.pushDocUpdate({
          docId: subdoc.guid,
          bin: encodeStateAsUpdate(subdoc),
        });
      }

      // A failed local copy must never appear as an empty workspace on login.
      if (this.notaSyncService.user$.value?.id !== ownerUserId) {
        throw new Error('The signed-in account changed. Try syncing again.');
      }
      await this.notaSyncService.ensureRemoteWorkspace(
        id,
        blobStorageMode,
        !!options?.firstForAccount
      );
      if (this.notaSyncService.user$.value?.id !== ownerUserId) {
        throw new Error('The signed-in account changed. Try syncing again.');
      }
      const rawName = docCollection.doc.getMap('meta').get('name');
      const now = new Date().toISOString();
      setNotaSyncWorkspaceIds(ids => [...ids, id]);
      setAllNotaSyncWorkspaceMeta(current => ({
        ...current,
        [id]: {
          id,
          ownerUserId,
          blobStorageMode,
          name:
            typeof rawName === 'string' && rawName.trim().length > 0
              ? rawName
              : undefined,
          createdAt: now,
          updatedAt: now,
        },
      }));
      broadcastNotaSyncWorkspaceChange(id);
    } finally {
      docStorage.connection.disconnect();
      blobStorage.connection.disconnect();
      docCollection.dispose();
    }

    return { id, flavour: 'nota-sync' };
  }

  assertWorkspaceAccess(id: string) {
    if (
      getNotaSyncWorkspaceAccess(id, this.notaSyncService.user$.value?.id) !==
      'owned'
    ) {
      throw new Error('This workspace is unavailable for the current account.');
    }
  }

  async deleteWorkspace(id: string): Promise<void> {
    this.assertWorkspaceAccess(id);
    const now = new Date().toISOString();
    setNotaSyncWorkspaceIds(ids => ids.filter(item => item !== id));
    setAllNotaSyncWorkspaceMeta(current => {
      const existing = current[id];
      return {
        ...current,
        [id]: {
          ...existing,
          id,
          blobStorageMode: existing?.blobStorageMode ?? 'nota-s3',
          createdAt: existing?.createdAt ?? now,
          hidden: true,
          updatedAt: now,
        },
      };
    });
    broadcastNotaSyncWorkspaceChange(id);
  }

  async getWorkspaceProfile(
    id: string
  ): Promise<WorkspaceProfileInfo | undefined> {
    this.assertWorkspaceAccess(id);
    const docStorage = new this.DocStorageType({
      id,
      flavour: this.flavour,
      type: 'workspace',
      readonlyMode: true,
    });
    docStorage.connection.connect();
    await docStorage.connection.waitForConnected();
    const localData = await docStorage.getDoc(id);
    docStorage.connection.disconnect();
    this.assertWorkspaceAccess(id);

    if (!localData) {
      const cached = getAllNotaSyncWorkspaceMeta()[id];
      return {
        name: cached?.name,
        avatar: cached?.avatar,
        isOwner: true,
      };
    }

    const client = getWorkspaceProfileWorker();
    const result = await client.call(
      'renderWorkspaceProfile',
      [localData.bin].filter(Boolean) as Uint8Array[]
    );
    this.assertWorkspaceAccess(id);
    return {
      name: result.name,
      avatar: result.avatar,
      isOwner: true,
    };
  }

  async getWorkspaceBlob(id: string, blobKey: string): Promise<Blob | null> {
    this.assertWorkspaceAccess(id);
    const storage = new this.BlobStorageType({
      id,
      flavour: this.flavour,
      type: 'workspace',
    });
    storage.connection.connect();
    await storage.connection.waitForConnected();
    const blob = await storage.get(blobKey);
    storage.connection.disconnect();
    this.assertWorkspaceAccess(id);
    return blob
      ? new Blob([toArrayBuffer(blob.data)], { type: blob.mime })
      : null;
  }

  async listBlobs(id: string): Promise<ListedBlobRecord[]> {
    this.assertWorkspaceAccess(id);
    const storage = new this.BlobStorageType({
      id,
      flavour: this.flavour,
      type: 'workspace',
    });
    storage.connection.connect();
    await storage.connection.waitForConnected();
    const list = await storage.list();
    storage.connection.disconnect();
    this.assertWorkspaceAccess(id);
    return list;
  }

  async deleteBlob(
    id: string,
    blob: string,
    permanent: boolean
  ): Promise<void> {
    this.assertWorkspaceAccess(id);
    const storage = new this.BlobStorageType({
      id,
      flavour: this.flavour,
      type: 'workspace',
    });
    storage.connection.connect();
    await storage.connection.waitForConnected();
    try {
      this.assertWorkspaceAccess(id);
      await storage.delete(blob, permanent);
    } finally {
      storage.connection.disconnect();
    }
  }

  getEngineWorkerInitOptions(workspaceId: string): WorkerInitOptions {
    this.assertWorkspaceAccess(workspaceId);
    const paused = isNotaSyncWorkspacePaused(workspaceId);
    const creds: NotaSyncCredentials = !paused
      ? this.notaSyncService.getCredentialsForWorkspace(workspaceId)
      : {
          serverBaseUrl: this.notaSyncService.serverUrl$.value,
          accessToken: null,
          workspaceKey: null,
        };

    const blobMode = getNotaSyncWorkspaceBlobMode(workspaceId);
    const googleSession = this.googleAuthService.session;
    const googleTokens = googleSession.getTokensSnapshot();
    const googleAccountId = googleSession.userInfo$.value?.sub;

    const remoteBlob: WorkerInitOptions['remotes'][string]['blob'] =
      blobMode === 'nota-s3'
        ? {
            name: 'nota-e2ee:blob',
            opts: {
              id: workspaceId,
              maxBlobBytes: creds.maxBlobBytes,
              serverBaseUrl:
                creds.serverBaseUrl ?? this.notaSyncService.serverUrl$.value,
              accessToken: creds.accessToken,
              workspaceKey: creds.workspaceKey,
              appVersion: currentSyncRelease(),
              deviceName: currentDeviceLabel(),
            },
          }
        : blobMode === 'google-drive'
          ? {
              name: 'google-drive:blob',
              opts: {
                id: workspaceId,
                accountId: googleAccountId,
                tokens:
                  !paused && googleTokens && googleAccountId
                    ? {
                        accessToken: googleTokens.accessToken,
                        expiresAt: googleTokens.expiresAt,
                        accountId: googleAccountId,
                      }
                    : null,
                encryptionMode: 'e2ee',
                workspaceKey: creds.workspaceKey ?? undefined,
              },
            }
          : undefined;

    return {
      local: {
        doc: {
          name: this.DocStorageType.identifier,
          opts: {
            flavour: this.flavour,
            type: 'workspace',
            id: workspaceId,
          },
        },
        blob: {
          name: this.BlobStorageType.identifier,
          opts: {
            flavour: this.flavour,
            type: 'workspace',
            id: workspaceId,
          },
        },
        docSync: {
          name: this.DocSyncStorageType.identifier,
          opts: {
            flavour: this.flavour,
            type: 'workspace',
            id: workspaceId,
          },
        },
        blobSync: {
          name: this.BlobSyncStorageType.identifier,
          opts: {
            flavour: this.flavour,
            type: 'workspace',
            id: workspaceId,
          },
        },
        awareness: {
          name: 'BroadcastChannelAwarenessStorage',
          opts: {
            id: `${this.flavour}:${workspaceId}`,
          },
        },
        indexer: {
          name: this.IndexerStorageType.identifier,
          opts: {
            flavour: this.flavour,
            type: 'workspace',
            id: workspaceId,
          },
        },
        indexerSync: {
          name: this.IndexerSyncStorageType.identifier,
          opts: {
            flavour: this.flavour,
            type: 'workspace',
            id: workspaceId,
          },
        },
      },
      remotes: {
        'nota-sync': {
          doc: {
            name: 'nota-e2ee:doc',
            opts: {
              id: workspaceId,
              flavour: this.flavour,
              type: 'workspace',
              serverBaseUrl:
                creds.serverBaseUrl ?? this.notaSyncService.serverUrl$.value,
              accessToken: creds.accessToken,
              workspaceKey: creds.workspaceKey,
              appVersion: currentSyncRelease(),
              deviceName: currentDeviceLabel(),
            },
          },
          ...(remoteBlob ? { blob: remoteBlob } : {}),
        },
      },
    };
  }
}

export class NotaSyncWorkspaceFlavoursProvider
  extends Service
  implements WorkspaceFlavoursProvider
{
  private readonly provider = new NotaSyncWorkspaceFlavourProvider(
    this.framework
  );
  workspaceFlavours$ = new LiveData<WorkspaceFlavourProvider[]>([
    this.provider,
  ]);
  private readonly statusSubscription = this.framework
    .get(NotaSyncService)
    .status$.subscribe(status => {
      if (status === 'unlocked' || status === 'signed-in-locked') {
        this.provider.revalidate();
      }
    });

  override dispose(): void {
    this.statusSubscription.unsubscribe();
    this.provider.dispose();
    super.dispose();
  }
}
