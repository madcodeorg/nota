import { readAllDocsFromRootDoc } from '@nota/reader';
import { omit } from 'lodash-es';
import {
  filter,
  first,
  lastValueFrom,
  Observable,
  ReplaySubject,
  share,
  Subject,
  switchMap,
  throttleTime,
} from 'rxjs';
import { applyUpdate, Doc as YDoc } from 'yjs';

import {
  type AggregateOptions,
  type AggregateResult,
  type DocStorage,
  IndexerDocument,
  type IndexerSchema,
  type IndexerStorage,
  type Query,
  type SearchOptions,
  type SearchResult,
} from '../../storage';
import { DummyIndexerStorage } from '../../storage/dummy/indexer';
import type { IndexerSyncStorage } from '../../storage/indexer-sync';
import { AsyncPriorityQueue } from '../../utils/async-priority-queue';
import { fromPromise } from '../../utils/from-promise';
import { takeUntilAbort } from '../../utils/take-until-abort';
import { MANUALLY_STOP, throwIfAborted } from '../../utils/throw-if-aborted';
import type { PeerStorageOptions } from '../types';
import { crawlingDocData } from './crawler';

const ROOT_DOC_INDEX_BATCH_SIZE = 200;

function yieldWorkerTurn(signal?: AbortSignal) {
  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason);
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal?.reason);
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, 0);
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

export type IndexerPreferOptions = 'local' | 'remote';

export interface IndexerSyncState {
  paused: boolean;
  batterySaveMode: boolean;
  /**
   * Number of documents currently in the indexing queue
   */
  indexing: number;
  /**
   * Indicates whether all documents have been successfully indexed
   *
   * This is only for UI display purposes. For logical operations, please use `waitForCompleted()`
   */
  completed: boolean;
  /**
   * Total number of documents in the workspace
   */
  total: number;
  errorMessage: string | null;
}

export interface IndexerDocSyncState {
  /**
   * Indicates whether this document is currently in the indexing queue
   */
  indexing: boolean;
  /**
   * Indicates whether this document has been successfully indexed
   *
   * This is only for UI display purposes. For logical operations, please use `waitForDocCompleted()`
   */
  completed: boolean;
}

export interface IndexerSync {
  state$: Observable<IndexerSyncState>;
  docState$(docId: string): Observable<IndexerDocSyncState>;
  addPriority(docId: string, priority: number): () => void;
  waitForCompleted(signal?: AbortSignal): Promise<void>;
  waitForDocCompleted(docId: string, signal?: AbortSignal): Promise<void>;

  search<T extends keyof IndexerSchema, const O extends SearchOptions<T>>(
    table: T,
    query: Query<T>,
    options?: O & { prefer?: IndexerPreferOptions }
  ): Promise<SearchResult<T, O>>;

  aggregate<T extends keyof IndexerSchema, const O extends AggregateOptions<T>>(
    table: T,
    query: Query<T>,
    field: keyof IndexerSchema[T],
    options?: O & { prefer?: IndexerPreferOptions }
  ): Promise<AggregateResult<T, O>>;

  search$<T extends keyof IndexerSchema, const O extends SearchOptions<T>>(
    table: T,
    query: Query<T>,
    options?: O & { prefer?: IndexerPreferOptions }
  ): Observable<SearchResult<T, O>>;

  aggregate$<
    T extends keyof IndexerSchema,
    const O extends AggregateOptions<T>,
  >(
    table: T,
    query: Query<T>,
    field: keyof IndexerSchema[T],
    options?: O & { prefer?: IndexerPreferOptions }
  ): Observable<AggregateResult<T, O>>;
}

export class IndexerSyncImpl implements IndexerSync {
  private abort: AbortController | null = null;
  private readonly rootDocId = this.doc.spaceId;
  private readonly status = new IndexerSyncStatus(this.rootDocId);

  private readonly indexer: IndexerStorage;
  private readonly remote?: IndexerStorage;
  private readonly pendingIndexedClocks = new Map<
    string,
    { docId: string; timestamp: Date; indexerVersion: number }
  >();

  private lastRefreshed = Date.now();

  state$ = this.status.state$.pipe(
    // throttle the state to 1 second to avoid spamming the UI
    throttleTime(1000, undefined, {
      leading: true,
      trailing: true,
    })
  );
  docState$(docId: string) {
    return this.status.docState$(docId).pipe(
      // throttle the state to 1 second to avoid spamming the UI
      throttleTime(1000, undefined, { leading: true, trailing: true })
    );
  }

  async waitForCompleted(signal?: AbortSignal) {
    await lastValueFrom(
      this.status.state$.pipe(
        filter(state => state.completed),
        takeUntilAbort(signal),
        first()
      )
    );
  }

  async waitForDocCompleted(docId: string, signal?: AbortSignal) {
    await lastValueFrom(
      this.status.docState$(docId).pipe(
        filter(state => state.completed),
        takeUntilAbort(signal),
        first()
      )
    );
  }

  constructor(
    readonly doc: DocStorage,
    readonly peers: PeerStorageOptions<IndexerStorage>,
    readonly indexerSync: IndexerSyncStorage
  ) {
    // sync feature only works on local indexer
    this.indexer = this.peers.local;
    this.remote = Object.values(this.peers.remotes).find(remote => !!remote);
  }

  enableBatterySaveMode() {
    this.status.enableBatterySaveMode();
  }

  disableBatterySaveMode() {
    this.status.disableBatterySaveMode();
  }

  pauseSync() {
    this.status.pauseSync();
  }

  resumeSync() {
    this.status.resumeSync();
  }

  start() {
    if (this.abort) {
      this.abort.abort(MANUALLY_STOP);
    }

    const abort = new AbortController();
    this.abort = abort;

    this.mainLoop(abort.signal).catch(error => {
      if (error === MANUALLY_STOP) {
        return;
      }
      console.error('index error', error);
    });
  }

  stop() {
    this.abort?.abort(MANUALLY_STOP);
    this.abort = null;
  }

  addPriority(id: string, priority: number) {
    return this.status.addPriority(id, priority);
  }

  private async mainLoop(signal?: AbortSignal) {
    if (this.indexer.isReadonly) {
      this.status.isReadonly = true;
      this.status.statusUpdatedSubject$.next(true);
      return;
    }

    while (true) {
      try {
        await this.retryLoop(signal);
      } catch (error) {
        if (signal?.aborted) {
          return;
        }
        console.error('index error, retry in 5s', error);
        this.status.errorMessage =
          error instanceof Error ? error.message : `${error}`;
        this.status.statusUpdatedSubject$.next(true);
      } finally {
        // reset all status
        this.status.reset();
        // wait for 5s before next retry
        await Promise.race([
          new Promise<void>(resolve => {
            setTimeout(resolve, 5000);
          }),
          new Promise((_, reject) => {
            // exit if manually stopped
            if (signal?.aborted) {
              reject(signal.reason);
            }
            signal?.addEventListener('abort', () => {
              reject(signal.reason);
            });
          }),
        ]);
      }
    }
  }

  private async retryLoop(signal?: AbortSignal) {
    await Promise.race([
      Promise.all([
        this.doc.connection.waitForConnected(signal),
        this.indexer.connection.waitForConnected(signal),
        this.indexerSync.connection.waitForConnected(signal),
      ]),
      new Promise<void>((_, reject) => {
        setTimeout(() => {
          reject(new Error('Connect to remote timeout'));
        }, 1000 * 30);
      }),
      new Promise((_, reject) => {
        signal?.addEventListener('abort', reason => {
          reject(reason);
        });
      }),
    ]);

    this.status.errorMessage = null;
    this.status.statusUpdatedSubject$.next(true);

    const indexVersion = await this.indexer.indexVersion();
    console.log('indexer sync start, version: ', indexVersion);

    const cachedDocTimestamps = new Map<string, Date>();
    let changedDuringLoad: Set<string> | null = new Set();
    const unsubscribe = this.doc.subscribeDocUpdate(update => {
      if (update.docId === this.rootDocId) {
        // Yjs can integrate updates received before the initial read resolves.
        applyUpdate(this.status.rootDoc, update.bin);
        if (!this.status.rootDocReady) return;

        const allDocs = this.getAllDocsFromRootDoc();

        for (const [docId, { title }] of allDocs) {
          const existingDoc = this.status.docsInRootDoc.get(docId);
          if (!existingDoc) {
            this.status.scheduleJob(docId);
            this.status.docsInRootDoc.set(docId, { title });
            this.status.statusUpdatedSubject$.next(docId);
          } else {
            if (existingDoc.title !== title) {
              this.status.docsInRootDoc.set(docId, { title });
              this.status.statusUpdatedSubject$.next(docId);
            }
          }
        }

        for (const docId of this.status.docsInRootDoc.keys()) {
          if (!allDocs.has(docId)) {
            this.status.docsInRootDoc.delete(docId);
            this.status.statusUpdatedSubject$.next(docId);
          }
        }
        this.status.scheduleJob(this.rootDocId);
      } else {
        const docId = update.docId;
        changedDuringLoad?.add(docId);
        cachedDocTimestamps.delete(docId);
        const existingDoc = this.status.docsInRootDoc.get(docId);
        if (existingDoc) {
          this.status.scheduleJob(docId);
        }
      }
    });

    try {
      const rootDocBin = (await this.doc.getDoc(this.rootDocId))?.bin;
      if (rootDocBin) {
        applyUpdate(this.status.rootDoc, rootDocBin);
      }

      this.status.scheduleJob(this.rootDocId);

      const allDocs = this.getAllDocsFromRootDoc();
      this.status.docsInRootDoc = allDocs;
      this.status.statusUpdatedSubject$.next(true);

      for (const docId of allDocs.keys()) {
        this.status.scheduleJob(docId, false);
      }

      this.status.rootDocReady = true;
      this.status.statusUpdatedSubject$.next(true);

      const [allIndexedDocs, initialDocTimestamps] = await Promise.all([
        this.getAllDocsFromIndexer(),
        this.doc.getDocTimestamps().catch(() => null),
      ]);
      for (const [docId, timestamp] of Object.entries(
        initialDocTimestamps ?? {}
      )) {
        if (!changedDuringLoad.has(docId))
          cachedDocTimestamps.set(docId, timestamp);
      }
      changedDuringLoad = null;
      this.status.docsInIndexer = allIndexedDocs;
      this.status.statusUpdatedSubject$.next(true);

      while (true) {
        throwIfAborted(signal);

        const docId = await this.status.acceptJob(signal);

        if (docId === this.rootDocId) {
          console.log('[indexer] start indexing root doc', docId);
          // #region crawl root doc
          let pendingMutations = 0;
          const flushRootDocBatchIfNeeded = async () => {
            if (pendingMutations < ROOT_DOC_INDEX_BATCH_SIZE) {
              return;
            }
            pendingMutations = 0;
            this.status.statusUpdatedSubject$.next(true);
            // Commit small IndexedDB batches and yield to the worker event loop
            // so foreground doc reads aren't stalled behind large workspace crawls.
            await this.refreshIfNeed(false);
            throwIfAborted(signal);
            await yieldWorkerTurn(signal);
            throwIfAborted(signal);
          };

          for (const [docId, { title }] of this.status.docsInRootDoc) {
            throwIfAborted(signal);
            const existingDoc = this.status.docsInIndexer.get(docId);
            if (existingDoc) {
              if (existingDoc.title !== title) {
                // need update
                await this.indexer.update(
                  'doc',
                  IndexerDocument.from(docId, {
                    docId,
                    title,
                  })
                );
                this.status.docsInIndexer.set(docId, { title });
                pendingMutations++;
                await flushRootDocBatchIfNeeded();
              }
            } else {
              // need add
              await this.indexer.insert(
                'doc',
                IndexerDocument.from(docId, {
                  docId,
                  title,
                })
              );
              this.status.docsInIndexer.set(docId, { title });
              pendingMutations++;
              await flushRootDocBatchIfNeeded();
            }
          }

          for (const docId of this.status.docsInIndexer.keys()) {
            throwIfAborted(signal);
            if (!this.status.docsInRootDoc.has(docId)) {
              // Keep the page discoverable until all its blocks are removed.
              this.pendingIndexedClocks.delete(docId);
              await this.indexerSync.clearDocIndexedClock(docId);
              await this.indexer.deleteByQuery('block', {
                type: 'match',
                field: 'docId',
                match: docId,
              });
              await this.indexer.delete('doc', docId);
              this.status.docsInIndexer.delete(docId);
              pendingMutations++;
              await flushRootDocBatchIfNeeded();
            }
          }
          if (pendingMutations > 0) {
            this.status.statusUpdatedSubject$.next(true);
          }
          // #endregion
        } else {
          const initialClock = cachedDocTimestamps.get(docId);
          cachedDocTimestamps.delete(docId);
          await this.indexDoc(docId, indexVersion, initialClock);
        }

        // Skipped jobs also drain the queue. Keep delayed stores' refresh
        // interval so a single edit doesn't serialize the entire index.
        await this.refreshIfNeed(docId === this.rootDocId);
        this.status.completeJob();
      }
    } finally {
      unsubscribe();
      await this.refreshIfNeed(true);
    }
  }

  private async indexDoc(
    docId: string,
    indexVersion: number,
    initialClock?: Date
  ) {
    if (!this.status.docsInIndexer.has(docId)) return;
    const timestamp =
      initialClock ?? (await this.doc.getDocTimestamp(docId))?.timestamp;
    if (!timestamp) return;
    const indexed =
      this.pendingIndexedClocks.get(docId) ??
      (await this.indexerSync.getDocIndexedClock(docId));
    if (
      indexed?.timestamp.getTime() === timestamp.getTime() &&
      indexed.indexerVersion === indexVersion
    )
      return;

    let result = await this.tryNativeCrawlDocData(docId);
    if (!result) {
      const record = await this.doc.getDoc(docId);
      if (!record) return;
      const ydoc = new YDoc({ guid: docId });
      try {
        applyUpdate(ydoc, record.bin);
        result =
          (await crawlingDocData({
            ydoc,
            rootYDoc: this.status.rootDoc,
            spaceId: this.status.rootDocId,
            docId,
          })) ?? null;
      } finally {
        ydoc.destroy();
      }
    }

    // An empty page clears old blocks and previews. A crawl error propagates
    // before changing the index or advancing the page clock.
    this.pendingIndexedClocks.delete(docId);
    const blocks = result?.blocks ?? [];
    const preview = IndexerDocument.from<'doc'>(docId, {
      summary: result?.preview ?? '',
    });
    if (this.indexer.replaceDocBlocks) {
      await this.indexer.replaceDocBlocks(preview, blocks);
    } else {
      await this.indexer.deleteByQuery('block', {
        type: 'match',
        field: 'docId',
        match: docId,
      });
      if (blocks.length && this.indexer.insertBatch) {
        await this.indexer.insertBatch('block', blocks);
      } else {
        for (const block of blocks) {
          await this.indexer.insert('block', block);
        }
      }
      await this.indexer.update('doc', preview);
    }
    this.pendingIndexedClocks.set(docId, {
      docId,
      timestamp,
      indexerVersion: indexVersion,
    });
  }

  // ensure the indexer is refreshed according to recommendRefreshInterval
  // recommendRefreshInterval <= 0 means force refresh on each operation
  // recommendRefreshInterval > 0 means refresh if the last refresh is older than recommendRefreshInterval
  private async refreshIfNeed(force = false): Promise<void> {
    const recommendRefreshInterval = this.indexer.recommendRefreshInterval ?? 0;
    const needRefresh =
      recommendRefreshInterval > 0 &&
      this.lastRefreshed + recommendRefreshInterval < Date.now();
    const forceRefresh = recommendRefreshInterval <= 0;
    if (force || needRefresh || forceRefresh) {
      await this.indexer.refreshIfNeed();
      await this.flushPendingIndexedClocks();
      this.lastRefreshed = Date.now();
    }
  }

  private async flushPendingIndexedClocks() {
    if (this.pendingIndexedClocks.size === 0) return;
    for (const [docId, clock] of this.pendingIndexedClocks) {
      await this.indexerSync.setDocIndexedClock(clock);
      this.pendingIndexedClocks.delete(docId);
    }
  }

  /**
   * Get all docs from the root doc, without deleted docs
   */
  private getAllDocsFromRootDoc() {
    return readAllDocsFromRootDoc(this.status.rootDoc, {
      includeTrash: false,
    });
  }

  private async tryNativeCrawlDocData(
    docId: string
  ): Promise<{ blocks: IndexerDocument<'block'>[]; preview?: string } | null> {
    try {
      const result = await this.doc.crawlDocData?.(docId);
      if (result) {
        return {
          blocks: result.blocks.map(block =>
            IndexerDocument.from<'block'>(`${docId}:${block.blockId}`, {
              docId,
              blockId: block.blockId,
              content: block.content,
              flavour: block.flavour,
              blob: block.blob,
              refDocId: block.refDocId,
              ref: block.refInfo,
              parentFlavour: block.parentFlavour,
              parentBlockId: block.parentBlockId,
              additional: block.additional,
            })
          ),
          preview: result.summary,
        };
      }
      return null;
    } catch (error) {
      console.warn('[indexer] native crawlDocData failed', docId, error);
      return null;
    }
  }

  private async getAllDocsFromIndexer() {
    const docs = await this.indexer.search(
      'doc',
      {
        type: 'all',
      },
      {
        pagination: {
          limit: Infinity,
        },
        fields: ['docId', 'title'],
      }
    );

    return new Map(
      docs.nodes.map(node => {
        const title = node.fields.title;
        return [
          node.id,
          {
            title: typeof title === 'string' ? title : title.at(0),
          },
        ];
      })
    );
  }

  async search<T extends keyof IndexerSchema, const O extends SearchOptions<T>>(
    table: T,
    query: Query<T>,
    options?: O & { prefer?: IndexerPreferOptions }
  ): Promise<SearchResult<T, O>> {
    if (
      options?.prefer === 'remote' &&
      this.remote &&
      !(this.remote instanceof DummyIndexerStorage)
    ) {
      await this.remote.connection.waitForConnected();
      return await this.remote.search(table, query, omit(options, 'prefer'));
    } else {
      await this.indexer.connection.waitForConnected();
      return await this.indexer.search(table, query, omit(options, 'prefer'));
    }
  }

  async aggregate<
    T extends keyof IndexerSchema,
    const O extends AggregateOptions<T>,
  >(
    table: T,
    query: Query<T>,
    field: keyof IndexerSchema[T],
    options?: O & { prefer?: IndexerPreferOptions }
  ): Promise<AggregateResult<T, O>> {
    if (
      options?.prefer === 'remote' &&
      this.remote &&
      !(this.remote instanceof DummyIndexerStorage)
    ) {
      await this.remote.connection.waitForConnected();
      return await this.remote.aggregate(
        table,
        query,
        field,
        omit(options, 'prefer')
      );
    } else {
      await this.indexer.connection.waitForConnected();
      return await this.indexer.aggregate(
        table,
        query,
        field,
        omit(options, 'prefer')
      );
    }
  }

  search$<T extends keyof IndexerSchema, const O extends SearchOptions<T>>(
    table: T,
    query: Query<T>,
    options?: O & { prefer?: IndexerPreferOptions }
  ): Observable<SearchResult<T, O>> {
    if (
      options?.prefer === 'remote' &&
      this.remote &&
      !(this.remote instanceof DummyIndexerStorage)
    ) {
      const remote = this.remote;
      return fromPromise(signal =>
        remote.connection.waitForConnected(signal)
      ).pipe(
        switchMap(() => remote.search$(table, query, omit(options, 'prefer')))
      );
    } else {
      return fromPromise(signal =>
        this.indexer.connection.waitForConnected(signal)
      ).pipe(
        switchMap(() =>
          this.indexer.search$(table, query, omit(options, 'prefer'))
        )
      );
    }
  }

  aggregate$<
    T extends keyof IndexerSchema,
    const O extends AggregateOptions<T>,
  >(
    table: T,
    query: Query<T>,
    field: keyof IndexerSchema[T],
    options?: O & { prefer?: IndexerPreferOptions }
  ): Observable<AggregateResult<T, O>> {
    if (
      options?.prefer === 'remote' &&
      this.remote &&
      !(this.remote instanceof DummyIndexerStorage)
    ) {
      const remote = this.remote;
      return fromPromise(signal =>
        remote.connection.waitForConnected(signal)
      ).pipe(
        switchMap(() =>
          remote.aggregate$(table, query, field, omit(options, 'prefer'))
        )
      );
    } else {
      return fromPromise(signal =>
        this.indexer.connection.waitForConnected(signal)
      ).pipe(
        switchMap(() =>
          this.indexer.aggregate$(table, query, field, omit(options, 'prefer'))
        )
      );
    }
  }
}

class IndexerSyncStatus {
  isReadonly = false;
  prioritySettings = new Map<string, number>();
  jobs = new AsyncPriorityQueue();
  rootDoc = new YDoc({ guid: this.rootDocId });
  rootDocReady = false;
  docsInIndexer = new Map<string, { title: string | undefined }>();
  docsInRootDoc = new Map<string, { title: string | undefined }>();
  currentJob: string | null = null;
  errorMessage: string | null = null;
  statusUpdatedSubject$ = new Subject<string | true>();
  paused: {
    promise: Promise<void>;
    resolve: () => void;
  } | null = null;
  batterySaveMode: boolean = false;

  state$ = new Observable<IndexerSyncState>(subscribe => {
    const next = () => {
      if (this.isReadonly) {
        subscribe.next({
          indexing: 0,
          total: 0,
          errorMessage: this.errorMessage,
          completed: true,
          batterySaveMode: this.batterySaveMode,
          paused: this.paused !== null,
        });
      } else {
        subscribe.next({
          indexing: this.jobs.length() + (this.currentJob ? 1 : 0),
          total: this.docsInRootDoc.size + 1,
          errorMessage: this.errorMessage,
          completed:
            this.rootDocReady &&
            this.jobs.length() === 0 &&
            this.currentJob === null,
          batterySaveMode: this.batterySaveMode,
          paused: this.paused !== null,
        });
      }
    };
    next();
    const dispose = this.statusUpdatedSubject$.subscribe(() => {
      next();
    });
    return () => {
      dispose.unsubscribe();
    };
  }).pipe(
    share({
      connector: () => new ReplaySubject(1),
    })
  );

  docState$(docId: string) {
    return new Observable<IndexerDocSyncState>(subscribe => {
      const next = () => {
        if (this.isReadonly) {
          subscribe.next({
            indexing: false,
            completed: true,
          });
        } else {
          const indexing = this.jobs.has(docId) || this.currentJob === docId;
          subscribe.next({
            indexing,
            completed: this.docsInIndexer.has(docId) && !indexing,
          });
        }
      };
      next();
      const dispose = this.statusUpdatedSubject$.subscribe(updatedDocId => {
        if (updatedDocId === docId || updatedDocId === true) {
          next();
        }
      });
      return () => {
        dispose.unsubscribe();
      };
    }).pipe(
      share({
        connector: () => new ReplaySubject(1),
      })
    );
  }

  constructor(readonly rootDocId: string) {
    this.prioritySettings.set(this.rootDocId, Infinity);
  }

  scheduleJob(docId: string, notify = true) {
    const priority = this.prioritySettings.get(docId) ?? 0;
    this.jobs.push(docId, priority);
    if (notify) {
      this.statusUpdatedSubject$.next(docId);
    }
  }

  async acceptJob(abort?: AbortSignal) {
    if (this.paused) {
      await this.paused.promise;
    }
    return this.jobs.asyncPop(
      // if battery save mode is enabled, only accept jobs with priority > 1; otherwise accept all jobs
      this.batterySaveMode ? 1 : undefined,
      abort,
      job => {
        // Reserve the job synchronously with the pop. A new waiter can
        // subscribe before the promise resolves and see an empty queue.
        this.currentJob = job;
        this.statusUpdatedSubject$.next(job);
      }
    );
  }

  completeJob() {
    const job = this.currentJob;
    this.currentJob = null;
    this.statusUpdatedSubject$.next(job ?? true);
  }

  addPriority(id: string, priority: number) {
    const oldPriority = this.prioritySettings.get(id) ?? 0;
    const newPriority = oldPriority + priority;
    this.prioritySettings.set(id, newPriority);
    this.jobs.setPriority(id, newPriority);

    return () => {
      const currentPriority = this.prioritySettings.get(id) ?? 0;
      const restoredPriority = currentPriority - priority;
      this.prioritySettings.set(id, restoredPriority);
      this.jobs.setPriority(id, restoredPriority);
    };
  }

  enableBatterySaveMode() {
    if (this.batterySaveMode) {
      return;
    }
    this.batterySaveMode = true;
    this.statusUpdatedSubject$.next(true);
  }

  disableBatterySaveMode() {
    if (!this.batterySaveMode) {
      return;
    }
    this.batterySaveMode = false;
    this.statusUpdatedSubject$.next(true);
  }

  pauseSync() {
    if (this.paused) {
      return;
    }
    this.paused = Promise.withResolvers();
    this.statusUpdatedSubject$.next(true);
  }

  resumeSync() {
    if (!this.paused) {
      return;
    }
    this.paused.resolve();
    this.paused = null;
    this.statusUpdatedSubject$.next(true);
  }

  reset() {
    // reset all state, except prioritySettings
    this.isReadonly = false;
    this.jobs.clear();
    this.docsInRootDoc.clear();
    this.docsInIndexer.clear();
    this.rootDoc = new YDoc();
    this.rootDocReady = false;
    this.currentJob = null;
    this.batterySaveMode = false;
    this.paused = null;
    this.statusUpdatedSubject$.next(true);
  }
}
