import { OpConsumer, transfer } from '@nota/infra/op';
import { Observable } from 'rxjs';

import {
  NotaSyncBlobStorage,
  type NotaSyncConnection,
  NotaSyncDocStorage,
} from '../e2ee';
import { type StorageConstructor } from '../impls';
import {
  GoogleDriveBlobStorage,
  GoogleDriveConnection,
  GoogleDriveDocStorage,
} from '../impls/google-drive';
import { type DocRecord, SpaceStorage } from '../storage';
import type { AwarenessRecord } from '../storage/awareness';
import { Sync } from '../sync';
import type { PeerStorageOptions } from '../sync/types';
import { TelemetryManager } from '../telemetry/manager';
import { MANUALLY_STOP } from '../utils/throw-if-aborted';
import type { StoreInitOptions, WorkerManagerOps, WorkerOps } from './ops';

export type { WorkerManagerOps };

class StoreConsumer {
  private readonly storages: PeerStorageOptions<SpaceStorage>;
  private readonly sync: Sync;
  private readonly docInflight = new Map<string, Promise<DocRecord | null>>();
  private unsubscribeDocUpdate: (() => void) | null = null;
  private destroyed = false;

  get ensureLocal() {
    if (!this.storages) {
      throw new Error('Not initialized');
    }
    return this.storages.local;
  }

  get ensureSync() {
    if (!this.sync) {
      throw new Error('Sync not initialized');
    }
    return this.sync;
  }

  get docStorage() {
    return this.ensureLocal.get('doc');
  }

  get docSync() {
    return this.ensureSync.doc;
  }

  get blobStorage() {
    return this.ensureLocal.get('blob');
  }

  get blobSync() {
    return this.ensureSync.blob;
  }

  get docSyncStorage() {
    return this.ensureLocal.get('docSync');
  }

  get awarenessStorage() {
    return this.ensureLocal.get('awareness');
  }

  get awarenessSync() {
    return this.ensureSync.awareness;
  }

  get indexerStorage() {
    return this.ensureLocal.get('indexer');
  }

  get indexerSync() {
    return this.ensureSync.indexer;
  }

  constructor(
    private readonly availableStorageImplementations: StorageConstructor[],
    init: StoreInitOptions
  ) {
    this.storages = {
      local: new SpaceStorage(
        Object.fromEntries(
          Object.entries(init.local).map(([type, opt]) => {
            if (opt === undefined) {
              return [type, undefined];
            }
            const Storage = this.availableStorageImplementations.find(
              impl => impl.identifier === opt.name
            );
            if (!Storage) {
              throw new Error(`Storage implementation ${opt.name} not found`);
            }
            return [type, new Storage(opt.opts as any)];
          })
        )
      ),
      remotes: Object.fromEntries(
        Object.entries(init.remotes).map(([peer, opts]) => {
          return [
            peer,
            new SpaceStorage(
              Object.fromEntries(
                Object.entries(opts).map(([type, opt]) => {
                  if (opt === undefined) {
                    return [type, undefined];
                  }
                  const Storage = this.availableStorageImplementations.find(
                    impl => impl.identifier === opt.name
                  );
                  if (!Storage) {
                    throw new Error(
                      `Storage implementation ${opt.name} not found`
                    );
                  }
                  return [type, new Storage(opt.opts as any)];
                })
              )
            ),
          ];
        })
      ),
    };
    this.sync = new Sync(this.storages);
    this.storages.local.connect();
    for (const remote of Object.values(this.storages.remotes)) {
      remote.connect();
    }
    void this.docStorage.connection
      .waitForConnected()
      .then(() => {
        if (this.destroyed) return;
        this.unsubscribeDocUpdate = this.docStorage.subscribeDocUpdate(
          update => {
            this.docInflight.delete(update.docId);
          }
        );
      })
      .catch(() => {
        // Storage disconnected before cache subscription attached; stay uncached.
      });
    this.sync.start();
  }

  private async getDocForTransfer(docId: string): Promise<DocRecord | null> {
    // Other windows can write or delete without notifying this worker. Only
    // share outstanding reads, and stop sharing as soon as a local write starts.
    let pending = this.docInflight.get(docId);
    if (!pending) {
      pending = this.docStorage.getDoc(docId).finally(() => {
        if (this.docInflight.get(docId) === pending) {
          this.docInflight.delete(docId);
        }
      });
      this.docInflight.set(docId, pending);
    }

    const record = await pending;
    if (!record) return null;
    // Buffer.slice() can alias the original. Each transferable needs its own
    // ArrayBuffer, even if the native result is a view into a pooled buffer.
    const bin = new Uint8Array(record.bin);
    return transfer({ ...record, bin }, [bin.buffer]);
  }

  bindConsumer(consumer: OpConsumer<WorkerOps>) {
    this.registerHandlers(consumer);
  }

  async destroy() {
    this.destroyed = true;
    this.unsubscribeDocUpdate?.();
    this.unsubscribeDocUpdate = null;
    this.docInflight.clear();
    this.sync?.stop();
    this.storages?.local.disconnect();
    await this.storages?.local.destroy();
    for (const remote of Object.values(this.storages?.remotes ?? {})) {
      remote.disconnect();
      await remote.destroy();
    }
  }

  private readonly ENABLE_BATTERY_SAVE_MODE_DELAY = 1000;
  private syncPauseTimeout: NodeJS.Timeout | null = null;
  private syncPaused = false;

  private pauseSync() {
    if (this.syncPauseTimeout || this.syncPaused) {
      return;
    }
    this.syncPauseTimeout = setTimeout(() => {
      if (!this.syncPaused) {
        this.indexerSync.pauseSync();
        this.syncPaused = true;
        console.log('[IndexerSync] paused');
      }
    }, this.ENABLE_BATTERY_SAVE_MODE_DELAY);
  }

  private resumeSync() {
    if (this.syncPauseTimeout) {
      clearTimeout(this.syncPauseTimeout);
      this.syncPauseTimeout = null;
    }
    if (this.syncPaused) {
      this.indexerSync.resumeSync();
      this.syncPaused = false;
      console.log('[IndexerSync] resumed');
    }
  }

  private enableBatterySaveMode() {
    console.log('[IndexerSync] enable battery save mode');
    this.indexerSync.enableBatterySaveMode();
  }

  private disableBatterySaveMode() {
    console.log('[IndexerSync] disable battery save mode');
    this.indexerSync.disableBatterySaveMode();
  }

  private driveConnections(): GoogleDriveConnection[] {
    return [
      ...new Set(
        Object.values(this.storages.remotes).flatMap(remote => {
          return [
            remote.get('doc')?.connection,
            remote.get('blob')?.connection,
          ].filter(
            (connection): connection is GoogleDriveConnection =>
              connection instanceof GoogleDriveConnection
          );
        })
      ),
    ];
  }

  private notaSyncStorages(): Array<NotaSyncDocStorage | NotaSyncBlobStorage> {
    return Object.values(this.storages.remotes).flatMap(remote => {
      return [remote.get('doc'), remote.get('blob')].filter(
        (storage): storage is NotaSyncDocStorage | NotaSyncBlobStorage =>
          storage instanceof NotaSyncDocStorage ||
          storage instanceof NotaSyncBlobStorage
      );
    });
  }

  private notaSyncConnections(): NotaSyncConnection[] {
    return [
      ...new Set(this.notaSyncStorages().map(storage => storage.connection)),
    ];
  }

  private driveKeyedStorages(): Array<
    GoogleDriveDocStorage | GoogleDriveBlobStorage
  > {
    return Object.values(this.storages.remotes).flatMap(remote => {
      return [remote.get('doc'), remote.get('blob')].filter(
        (storage): storage is GoogleDriveDocStorage | GoogleDriveBlobStorage =>
          storage instanceof GoogleDriveDocStorage ||
          storage instanceof GoogleDriveBlobStorage
      );
    });
  }

  private registerHandlers(consumer: OpConsumer<WorkerOps>) {
    const collectJobs = new Map<
      string,
      (awareness: AwarenessRecord | null) => void
    >();
    let collectId = 0;
    consumer.registerAll({
      'docStorage.getDoc': (docId: string) => this.getDocForTransfer(docId),
      'docStorage.getDocDiff': ({ docId, state }) =>
        this.docStorage.getDocDiff(docId, state),
      'docStorage.pushDocUpdate': ({ update, origin }) => {
        this.docInflight.delete(update.docId);
        return this.docStorage
          .pushDocUpdate(update, origin)
          .finally(() => this.docInflight.delete(update.docId));
      },
      'docStorage.getDocTimestamps': after =>
        this.docStorage.getDocTimestamps(after ?? undefined),
      'docStorage.getDocTimestamp': docId =>
        this.docStorage.getDocTimestamp(docId),
      'docStorage.deleteDoc': (docId: string) => {
        this.docInflight.delete(docId);
        return this.docStorage
          .deleteDoc(docId)
          .finally(() => this.docInflight.delete(docId));
      },
      'docStorage.isHistorySupported': () =>
        this.docStorage.isHistorySupported?.() ?? false,
      'docStorage.getHistoryStorageUsage': () => {
        if (!this.docStorage.getHistoryStorageUsage)
          throw new Error('Local history cleanup is unavailable.');
        return this.docStorage.getHistoryStorageUsage();
      },
      'docStorage.clearHistories': () => {
        if (!this.docStorage.clearHistories)
          throw new Error('Local history cleanup is unavailable.');
        return this.docStorage.clearHistories();
      },
      'docStorage.listHistories': ({ docId, filter }) => {
        if (!this.docStorage.listHistories)
          throw new Error('Local history is unavailable.');
        return this.docStorage.listHistories(docId, filter);
      },
      'docStorage.getHistory': ({ docId, timestamp }) => {
        if (!this.docStorage.getHistory)
          throw new Error('Local history is unavailable.');
        return this.docStorage.getHistory(docId, timestamp);
      },
      'docStorage.deleteHistory': ({ docId, timestamp }) => {
        if (!this.docStorage.deleteHistory)
          throw new Error('Local history is unavailable.');
        return this.docStorage.deleteHistory(docId, timestamp);
      },
      'docStorage.createCheckpoint': docId => {
        if (!this.docStorage.createCheckpoint)
          throw new Error('Local history is unavailable.');
        return this.docStorage.createCheckpoint(docId);
      },
      'docStorage.rollbackDoc': ({
        docId,
        timestamp,
        editor,
        expectedCurrent,
      }) => {
        if (!this.docStorage.rollbackDoc)
          throw new Error('Local history is unavailable.');
        this.docInflight.delete(docId);
        return this.docStorage
          .rollbackDoc(docId, timestamp, editor, expectedCurrent)
          .finally(() => this.docInflight.delete(docId));
      },
      'docStorage.subscribeDocUpdate': () =>
        new Observable(subscriber => {
          return this.docStorage.subscribeDocUpdate((update, origin) => {
            subscriber.next({ update, origin });
          });
        }),
      'docStorage.waitForConnected': (_, ctx) =>
        this.docStorage.connection.waitForConnected(ctx.signal),
      'blobStorage.getBlob': key => this.blobStorage.get(key),
      'blobStorage.setBlob': blob => this.blobStorage.set(blob),
      'blobStorage.deleteBlob': ({ key, permanently }) =>
        this.blobStorage.delete(key, permanently),
      'blobStorage.releaseBlobs': () => this.blobStorage.release(),
      'blobStorage.listBlobs': () => this.blobStorage.list(),
      'blobStorage.waitForConnected': (_, ctx) =>
        this.blobStorage.connection.waitForConnected(ctx.signal),
      'awarenessStorage.update': ({ awareness, origin }) =>
        this.awarenessStorage.update(awareness, origin),
      'awarenessStorage.subscribeUpdate': docId =>
        new Observable(subscriber => {
          return this.awarenessStorage.subscribeUpdate(
            docId,
            (update, origin) => {
              subscriber.next({
                type: 'awareness-update',
                awareness: update,
                origin,
              });
            },
            () => {
              const currentCollectId = collectId++;
              const promise = new Promise<AwarenessRecord | null>(resolve => {
                collectJobs.set(currentCollectId.toString(), awareness => {
                  resolve(awareness);
                  collectJobs.delete(currentCollectId.toString());
                });
              });
              return promise;
            }
          );
        }),
      'awarenessStorage.collect': ({ collectId, awareness }) =>
        collectJobs.get(collectId)?.(awareness),
      'awarenessStorage.waitForConnected': (_, ctx) =>
        this.awarenessStorage.connection.waitForConnected(ctx.signal),
      'docSync.state': () => this.docSync.state$,
      'docSync.docState': docId =>
        new Observable(subscriber => {
          const subscription = this.docSync
            .docState$(docId)
            .subscribe(state => {
              subscriber.next(state);
            });
          return () => subscription.unsubscribe();
        }),
      'docSync.addPriority': ({ docId, priority }) =>
        new Observable(() => {
          const undo = this.docSync.addPriority(docId, priority);
          return () => undo();
        }),
      'docSync.waitForSynced': (docId, ctx) =>
        this.docSync.waitForSynced(docId ?? undefined, ctx.signal),
      'docSync.resetSync': () => this.docSync.resetSync(),
      'blobSync.state': () => this.blobSync.state$,
      'blobSync.blobState': blobId => this.blobSync.blobState$(blobId),
      'blobSync.downloadBlob': key => this.blobSync.downloadBlob(key),
      'blobSync.uploadBlob': ({ blob, force }) =>
        this.blobSync.uploadBlob(blob, force),
      'blobSync.fullDownload': peerId =>
        new Observable(subscriber => {
          const abortController = new AbortController();
          this.blobSync
            .fullDownload(peerId ?? undefined, abortController.signal)
            .then(() => {
              subscriber.next();
              subscriber.complete();
            })
            .catch(error => {
              subscriber.error(error);
            });
          return () => abortController.abort(MANUALLY_STOP);
        }),
      'awarenessSync.update': ({ awareness, origin }) =>
        this.awarenessSync.update(awareness, origin),
      'awarenessSync.subscribeUpdate': docId =>
        new Observable(subscriber => {
          return this.awarenessSync.subscribeUpdate(
            docId,
            (update, origin) => {
              subscriber.next({
                type: 'awareness-update',
                awareness: update,
                origin,
              });
            },
            () => {
              const currentCollectId = collectId++;
              const promise = new Promise<AwarenessRecord | null>(resolve => {
                collectJobs.set(currentCollectId.toString(), awareness => {
                  resolve(awareness);
                  collectJobs.delete(currentCollectId.toString());
                });
              });
              subscriber.next({
                type: 'awareness-collect',
                collectId: currentCollectId.toString(),
              });
              return promise;
            }
          );
        }),
      'awarenessSync.collect': ({ collectId, awareness }) =>
        collectJobs.get(collectId)?.(awareness),
      'indexerSync.state': () => this.indexerSync.state$,
      'indexerSync.docState': (docId: string) =>
        this.indexerSync.docState$(docId),
      'indexerSync.addPriority': ({ docId, priority }) =>
        new Observable(() => {
          const undo = this.indexerSync.addPriority(docId, priority);
          return () => undo();
        }),
      'indexerSync.waitForCompleted': (_, ctx) =>
        this.indexerSync.waitForCompleted(ctx.signal),
      'indexerSync.waitForDocCompleted': (docId: string, ctx) =>
        this.indexerSync.waitForDocCompleted(docId, ctx.signal),
      'indexerSync.aggregate': ({ table, query, field, options }) =>
        this.indexerSync.aggregate(table, query, field, options),
      'indexerSync.search': ({ table, query, options }) =>
        this.indexerSync.search(table, query, options),
      'indexerSync.subscribeSearch': ({ table, query, options }) =>
        this.indexerSync.search$(table, query, options),
      'indexerSync.subscribeAggregate': ({ table, query, field, options }) =>
        this.indexerSync.aggregate$(table, query, field, options),
      'sync.enableBatterySaveMode': () => this.enableBatterySaveMode(),
      'sync.disableBatterySaveMode': () => this.disableBatterySaveMode(),
      'sync.pauseSync': () => this.pauseSync(),
      'sync.resumeSync': () => this.resumeSync(),
      'sync.setGoogleDriveTokens': ({ tokens, workspaceOwner }) => {
        if (tokens && workspaceOwner && tokens.accountId !== workspaceOwner)
          throw new Error(
            'Google credentials do not match the verified workspace owner.'
          );
        for (const connection of this.driveConnections()) {
          if (workspaceOwner) connection.bindWorkspaceOwner(workspaceOwner);
          connection.setTokenSnapshot(tokens);
        }
      },
      'sync.googleDriveAuthRequired': () =>
        new Observable<void>(subscriber => {
          const off = this.driveConnections().map(connection =>
            connection.onAuthRequired(() => subscriber.next())
          );
          return () => off.forEach(dispose => dispose());
        }),
      'sync.setNotaSyncCredentials': creds => {
        for (const storage of this.notaSyncStorages()) {
          storage.setCredentials(creds);
        }
        for (const driveStorage of this.driveKeyedStorages()) {
          driveStorage.setWorkspaceKey(creds.workspaceKey);
        }
      },
      'sync.notaSyncAuthRequired': () =>
        new Observable<void>(subscriber => {
          const off = this.notaSyncConnections().map(connection =>
            connection.onAuthRequired(() => subscriber.next())
          );
          return () => off.forEach(dispose => dispose());
        }),
    });
  }
}

export class StoreManagerConsumer {
  private readonly storeDisposers = new Map<string, () => void>();
  private readonly storePool = new Map<
    string,
    { store: StoreConsumer; refCount: number }
  >();
  private readonly telemetry = new TelemetryManager();

  constructor(
    private readonly availableStorageImplementations: StorageConstructor[]
  ) {}

  bindConsumer(consumer: OpConsumer<WorkerManagerOps>) {
    this.registerHandlers(consumer);
  }

  private registerHandlers(consumer: OpConsumer<WorkerManagerOps>) {
    consumer.registerAll({
      open: ({ port, key, closeKey, options }) => {
        console.debug('open store', key, closeKey);
        let storeRef = this.storePool.get(key);

        if (!storeRef) {
          const store = new StoreConsumer(
            this.availableStorageImplementations,
            options
          );
          storeRef = { store, refCount: 0 };
        }
        storeRef.refCount++;

        const workerConsumer = new OpConsumer<WorkerOps>(port);
        storeRef.store.bindConsumer(workerConsumer);

        this.storeDisposers.set(closeKey, () => {
          storeRef.refCount--;
          if (storeRef.refCount === 0) {
            storeRef.store.destroy().catch(error => {
              console.error(error);
            });
            this.storePool.delete(key);
          }
        });
        this.storePool.set(key, storeRef);
        return closeKey;
      },
      close: key => {
        console.debug('close store', key);
        const workerDisposer = this.storeDisposers.get(key);
        if (!workerDisposer) {
          throw new Error('Worker not found');
        }
        workerDisposer();
        this.storeDisposers.delete(key);
      },
      'telemetry.setContext': context => this.telemetry.setContext(context),
      'telemetry.track': event => this.telemetry.track(event),
      'telemetry.pageview': event => this.telemetry.pageview(event),
      'telemetry.flush': () => this.telemetry.flush(),
      'telemetry.getQueueState': () => this.telemetry.getQueueState(),
    });
  }
}
