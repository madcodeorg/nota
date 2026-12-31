import 'fake-indexeddb/auto';

import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { IndexerDocument } from '../../../../storage';
import { IndexedDBIndexerStorage } from '..';
import { DataStruct } from '../data-struct';

let storage: IndexedDBIndexerStorage;

beforeEach(async () => {
  storage = new IndexedDBIndexerStorage({
    flavour: 'local',
    id: crypto.randomUUID(),
    type: 'workspace',
  });
  storage.connection.connect();
  await storage.connection.waitForConnected();
});

afterEach(() => {
  vi.restoreAllMocks();
  storage.connection.disconnect();
});

test('aborted refresh retries the whole page before later edits', async () => {
  const changed = vi.spyOn(storage, 'emitTableUpdated');
  const write = DataStruct.prototype.batchWrite;
  vi.spyOn(DataStruct.prototype, 'batchWrite').mockImplementation(
    async function (this: DataStruct, ...args) {
      await write.apply(this, args);
      const [transaction, table] = args;
      if (table === 'block') {
        void transaction.done.catch(() => {});
        transaction.abort();
      }
    }
  );
  await storage.insert('doc', IndexerDocument.from('page', { docId: 'page' }));
  await storage.insert(
    'block',
    IndexerDocument.from('page:old', { docId: 'page' })
  );
  await expect(storage.refreshIfNeed()).rejects.toThrow();
  expect(changed).not.toHaveBeenCalled();
  expect(await storage.database.count('indexerRecords')).toBe(0);

  vi.mocked(DataStruct.prototype.batchWrite).mockRestore();
  await storage.deleteByQuery('block', {
    type: 'match',
    field: 'docId',
    match: 'page',
  });
  await storage.insert(
    'block',
    IndexerDocument.from('page:new', { docId: 'page' })
  );
  await storage.refreshIfNeed();
  const rows = await storage.database.getAll('indexerRecords');
  expect(rows.map(row => row.id).sort()).toEqual(['page', 'page:new']);
  expect(changed).toHaveBeenCalledTimes(2);
});

test('a concurrent refresh commits edits queued during the first write once', async () => {
  const write = DataStruct.prototype.batchWrite;
  const batches = vi
    .spyOn(DataStruct.prototype, 'batchWrite')
    .mockImplementationOnce(async function (this: DataStruct, ...args) {
      await write.apply(this, args);
      await storage.insert(
        'block',
        IndexerDocument.from('page:later', { docId: 'page' })
      );
    });
  await storage.insert(
    'block',
    IndexerDocument.from('page:first', { docId: 'page' })
  );
  await Promise.all([storage.refreshIfNeed(), storage.refreshIfNeed()]);
  await storage.refreshIfNeed();
  expect(batches).toHaveBeenCalledTimes(2);
  const rows = await storage.database.getAll('indexerRecords');
  expect(rows.map(row => row.id)).toEqual(['page:first', 'page:later']);
});
