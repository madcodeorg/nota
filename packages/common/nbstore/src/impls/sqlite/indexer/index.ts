import type { Observable } from 'rxjs';
import { merge, of, Subject } from 'rxjs';
import { filter, throttleTime } from 'rxjs/operators';

import { share } from '../../../connection';
import type {
  AggregateOptions,
  AggregateResult,
  IndexerDocument,
  IndexerStorage,
  Query,
  SearchOptions,
  SearchResult,
} from '../../../storage';
import { IndexerStorageBase } from '../../../storage';
import { IndexerSchema } from '../../../storage/indexer/schema';
import { fromPromise } from '../../../utils/from-promise';
import { backoffRetry, exhaustMapWithTrailing } from '../../idb/indexer/utils';
import {
  NativeDBConnection,
  type NativeFtsDocument,
  type SqliteNativeDBOptions,
} from '../db';
import { createNode } from './node-builder';
import { queryRaw } from './query';
import { getText, tryParseArrayField } from './utils';

export class SqliteIndexerStorage extends IndexerStorageBase {
  static readonly identifier = 'SqliteIndexerStorage';
  override readonly recommendRefreshInterval = 30 * 1000;
  readonly connection: NativeDBConnection;
  readonly isReadonly = false;
  private readonly tableUpdate$ = new Subject<string>();
  readonly replaceDocBlocks?: IndexerStorage['replaceDocBlocks'];

  constructor(options: SqliteNativeDBOptions) {
    super();
    this.connection = share(new NativeDBConnection(options));
    const replace = this.connection.apis.ftsReplaceDocBlocks;
    if (replace) {
      const fields = Object.keys(IndexerSchema.block).map(
        field => 'block:' + field
      );
      this.replaceDocBlocks = async (doc, blocks) => {
        const payloads: NativeFtsDocument[] = [];
        for (const block of blocks) {
          this.collectInsertPayloads('block', block, payloads);
        }
        this.collectInsertPayloads('doc', doc, payloads);
        await replace(doc.id, fields, payloads);
        this.tableUpdate$.next('block');
        this.tableUpdate$.next('doc');
      };
    }
  }

  private watchTableUpdated(table: string) {
    return this.tableUpdate$.asObservable().pipe(filter(t => t === table));
  }

  async search<T extends keyof IndexerSchema, const O extends SearchOptions<T>>(
    table: T,
    query: Query<T>,
    options?: O
  ): Promise<SearchResult<T, O>> {
    const match = await queryRaw(this.connection, table, query);

    // Pagination
    const limit = options?.pagination?.limit ?? 10;
    const skip = options?.pagination?.skip ?? 0;
    const ids = match.toArray();
    const pagedIds = ids.slice(skip, skip + limit);

    const nodes = [];
    for (const id of pagedIds) {
      const node = await createNode(
        this.connection,
        table,
        id,
        match.getScore(id),
        options ?? {},
        query
      );
      nodes.push(node);
    }

    return {
      pagination: {
        count: ids.length,
        limit,
        skip,
        hasMore: ids.length > skip + limit,
      },
      nodes,
    };
  }

  async aggregate<
    T extends keyof IndexerSchema,
    const O extends AggregateOptions<T>,
  >(
    table: T,
    query: Query<T>,
    field: keyof IndexerSchema[T],
    options?: O
  ): Promise<AggregateResult<T, O>> {
    const match = await queryRaw(this.connection, table, query);
    const ids = match.toArray();

    const buckets: any[] = [];

    for (const id of ids) {
      const text = await this.connection.apis.ftsGetDocument(
        `${table}:${field as string}`,
        id
      );
      if (text) {
        let values: string[] = [text];
        const parsed = tryParseArrayField(text);
        if (parsed) {
          values = parsed;
        }

        for (const val of values) {
          let bucket = buckets.find(b => b.key === val);
          if (!bucket) {
            bucket = { key: val, count: 0, score: 0 };
            if (options?.hits) {
              bucket.hits = {
                pagination: { count: 0, limit: 0, skip: 0, hasMore: false },
                nodes: [],
              };
            }
            buckets.push(bucket);
          }
          bucket.count++;

          if (options?.hits) {
            const hitLimit = options.hits.pagination?.limit ?? 3;
            if (bucket.hits.nodes.length < hitLimit) {
              const node = await createNode(
                this.connection,
                table,
                id,
                match.getScore(id),
                options.hits,
                query
              );
              bucket.hits.nodes.push(node);
              bucket.hits.pagination.count++;
            }
          }
        }
      }
    }

    return {
      pagination: {
        count: buckets.length,
        limit: 0,
        skip: 0,
        hasMore: false,
      },
      buckets,
    };
  }

  search$<T extends keyof IndexerSchema, const O extends SearchOptions<T>>(
    table: T,
    query: Query<T>,
    options?: O
  ): Observable<SearchResult<T, O>> {
    return merge(of(1), this.watchTableUpdated(table)).pipe(
      throttleTime(3000, undefined, { leading: true, trailing: true }),
      exhaustMapWithTrailing(() => {
        return fromPromise(async () => {
          return await this.search(table, query, options);
        }).pipe(backoffRetry());
      })
    );
  }

  aggregate$<
    T extends keyof IndexerSchema,
    const O extends AggregateOptions<T>,
  >(
    table: T,
    query: Query<T>,
    field: keyof IndexerSchema[T],
    options?: O
  ): Observable<AggregateResult<T, O>> {
    return merge(of(1), this.watchTableUpdated(table)).pipe(
      throttleTime(3000, undefined, { leading: true, trailing: true }),
      exhaustMapWithTrailing(() => {
        return fromPromise(async () => {
          return await this.aggregate(table, query, field, options);
        }).pipe(backoffRetry());
      })
    );
  }

  private collectInsertPayloads<T extends keyof IndexerSchema>(
    table: T,
    document: IndexerDocument<T>,
    out: NativeFtsDocument[]
  ) {
    const schema = IndexerSchema[table];
    for (const [field, values] of document.fields) {
      const fieldSchema = schema[field];
      // @ts-expect-error -- IndexerSchema uses runtime-keyed fields from each table schema.
      const shouldIndex = fieldSchema.index !== false;
      // @ts-expect-error -- IndexerSchema uses runtime-keyed fields from each table schema.
      const shouldStore = fieldSchema.store !== false;

      if (!shouldStore && !shouldIndex) continue;

      const text = getText(values);

      if (typeof text === 'string') {
        out.push({
          indexName: `${table}:${field as string}`,
          docId: document.id,
          text,
          index: shouldIndex,
        });
      }
    }
  }

  async deleteByQuery<T extends keyof IndexerSchema>(
    table: T,
    query: Query<T>
  ): Promise<void> {
    const ids =
      table === 'block' && query.type === 'match' && query.field === 'docId'
        ? await this.findOwnedBlocks(query.match)
        : (await queryRaw(this.connection, table, query)).toArray();
    await this.deleteRecords(table, ids);
  }

  private async findOwnedBlocks(owner: string) {
    // JSON escaping can change tokens. Restrict the fast path to ordinary IDs.
    const simpleId =
      /^[a-zA-Z0-9_-]+$/.test(owner) && /[a-zA-Z0-9]/.test(owner);
    const hits = await this.connection.apis.ftsSearch(
      'block:docId',
      simpleId ? owner : '*'
    );
    // A legacy scalar like ["page"] can also be the encoded owner for page.
    // Both crawlers prefix block keys with the literal owner and a colon.
    const candidates = hits.filter(hit => hit.id.startsWith(`${owner}:`));
    const encoded = JSON.stringify([owner]);
    const ids: string[] = [];
    for (let i = 0; i < candidates.length; i += 32) {
      const batch = candidates.slice(i, i + 32);
      const owners = await Promise.all(
        batch.map(hit =>
          this.connection.apis.ftsGetDocument('block:docId', hit.id)
        )
      );
      batch.forEach((hit, index) => {
        if (owners[index] === owner || owners[index] === encoded)
          ids.push(hit.id);
      });
    }
    return ids;
  }

  private async deleteRecords(table: keyof IndexerSchema, ids: string[]) {
    if (ids.length === 0) return;
    const schemaFields = Object.keys(IndexerSchema[table]);
    if (this.connection.apis.ftsDeleteDocuments) {
      const targets: Array<{ indexName: string; docId: string }> = [];
      for (const id of ids) {
        for (const field of schemaFields) {
          targets.push({ indexName: `${table}:${field}`, docId: id });
        }
      }
      await this.connection.apis.ftsDeleteDocuments(targets);
    } else {
      // A retry must still be able to find each record after a partial failure.
      const fields = schemaFields.filter(field => field !== 'docId');
      const BATCH_SIZE = 16;
      for (let i = 0; i < ids.length; i += BATCH_SIZE) {
        const batch = ids.slice(i, i + BATCH_SIZE);
        const results = await Promise.allSettled(
          batch.flatMap(id =>
            fields.map(field =>
              this.connection.apis.ftsDeleteDocument(`${table}:${field}`, id)
            )
          )
        );
        const failed = results.find(result => result.status === 'rejected');
        if (failed) throw failed.reason;
        await Promise.all(
          batch.map(id =>
            this.connection.apis.ftsDeleteDocument(`${table}:docId`, id)
          )
        );
      }
    }
    this.tableUpdate$.next(table);
  }

  async insert<T extends keyof IndexerSchema>(
    table: T,
    document: IndexerDocument<T>
  ): Promise<void> {
    await this.insertBatch(table, [document]);
  }

  async insertBatch<T extends keyof IndexerSchema>(
    table: T,
    documents: IndexerDocument<T>[]
  ): Promise<void> {
    if (documents.length === 0) {
      return;
    }
    const payloads: NativeFtsDocument[] = [];
    for (const document of documents) {
      this.collectInsertPayloads(table, document, payloads);
    }
    if (payloads.length > 0) {
      if (this.connection.apis.ftsAddDocuments) {
        await this.connection.apis.ftsAddDocuments(payloads);
      } else {
        // Older bridges only support single writes. Preserve last-write order
        // when a batch contains multiple versions of the same block.
        for (const item of payloads) {
          await this.connection.apis.ftsAddDocument(
            item.indexName,
            item.docId,
            item.text,
            item.index
          );
        }
      }
    }
    this.tableUpdate$.next(table);
  }

  async delete<T extends keyof IndexerSchema>(
    table: T,
    id: string
  ): Promise<void> {
    await this.deleteRecords(table, [id]);
  }

  async update<T extends keyof IndexerSchema>(
    table: T,
    document: IndexerDocument<T>
  ): Promise<void> {
    // Update is essentially insert (overwrite)
    return this.insert(table, document);
  }

  async refresh<T extends keyof IndexerSchema>(_table: T): Promise<void> {
    // No-op for memory index
  }

  async refreshIfNeed(): Promise<void> {
    await this.connection.apis.ftsFlushIndex();
  }

  async indexVersion(): Promise<number> {
    return this.connection.apis.ftsIndexVersion();
  }
}
