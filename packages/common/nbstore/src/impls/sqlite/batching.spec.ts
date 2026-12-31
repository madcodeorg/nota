import { expect, test, vi } from 'vitest';

import { IndexerDocument, IndexerSchema } from '../../storage';
import { bindNativeDBApis, type NativeDBApis } from './db';
import { SqliteDocStorage } from './doc';
import { SqliteIndexerStorage } from './indexer';

function options() {
  return {
    flavour: 'local',
    type: 'workspace' as const,
    id: crypto.randomUUID(),
  };
}

const update = {
  docId: 'page',
  bin: new Uint8Array([0, 0]),
  timestamp: new Date(42),
};
const blocks = ['first', 'last'].map(content =>
  IndexerDocument.from<'block'>('page:b', { content })
);

test('a singular-only RPC proxy never synthesizes batch calls or removes rejected inputs', async () => {
  const invented = vi.fn().mockRejectedValue(new Error('method not found'));
  const api = {
    getDocUpdates: vi.fn().mockResolvedValue([update]),
    getDocSnapshot: vi.fn().mockResolvedValue(null),
    setDocSnapshot: vi.fn().mockResolvedValue(false),
    markUpdatesMerged: vi.fn(),
    ftsAddDocument: vi.fn().mockResolvedValue(undefined),
    ftsDeleteDocument: vi.fn().mockResolvedValue(undefined),
    ftsSearch: vi.fn().mockResolvedValue([{ id: 'page:b' }, { id: 'other:b' }]),
    ftsGetDocument: vi.fn(async (_id, _name, id) =>
      id === 'page:b' ? 'page' : 'other'
    ),
  };
  bindNativeDBApis(
    new Proxy(api, {
      get(target, key) {
        return Reflect.get(target, key) ?? invented;
      },
    }) as unknown as NativeDBApis
  );
  const opts = options();
  const docs = new SqliteDocStorage(opts);
  const index = new SqliteIndexerStorage(opts);
  expect(index.replaceDocBlocks).toBeUndefined();
  expect(await docs.getDoc('page')).toMatchObject(update);
  expect(api.setDocSnapshot).toHaveBeenCalledOnce();
  expect(api.markUpdatesMerged).not.toHaveBeenCalled();
  await index.insertBatch('block', blocks);
  expect(api.ftsAddDocument.mock.calls.map(call => call[3])).toEqual([
    '["first"]',
    '["last"]',
  ]);
  await index.deleteByQuery('block', {
    type: 'match',
    field: 'docId',
    match: 'page',
  });
  expect(api.ftsDeleteDocument).toHaveBeenCalledTimes(
    Object.keys(IndexerSchema.block).length
  );
  expect(
    api.ftsDeleteDocument.mock.calls.every(call => call[2] === 'page:b')
  ).toBe(true);
  expect(invented).not.toHaveBeenCalled();
});

test('one native call replaces all block fields and the preview, including empty notes', async () => {
  const ftsReplaceDocBlocks = vi.fn();
  bindNativeDBApis({ ftsReplaceDocBlocks } as unknown as NativeDBApis);
  const index = new SqliteIndexerStorage(options());
  const preview = IndexerDocument.from<'doc'>('page', { summary: 'intro' });
  const fields = Object.keys(IndexerSchema.block).map(name => 'block:' + name);
  const summary = {
    indexName: 'doc:summary',
    docId: 'page',
    text: '["intro"]',
    index: false,
  };
  await index.replaceDocBlocks!(preview, [blocks[0]]);
  expect(ftsReplaceDocBlocks).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    'page',
    fields,
    [
      {
        indexName: 'block:content',
        docId: 'page:b',
        text: '["first"]',
        index: true,
      },
      summary,
    ]
  );
  await index.replaceDocBlocks!(preview, []);
  expect(ftsReplaceDocBlocks).toHaveBeenLastCalledWith(
    expect.any(String),
    'page',
    fields,
    [summary]
  );
});

test('a legacy read keeps the newer clock when another compactor wins', async () => {
  const snapshot = { ...update, timestamp: new Date(100) };
  const api = {
    getDocUpdates: vi.fn().mockResolvedValue(
      Array.from({ length: 16 }, (_, i) => ({
        ...update,
        timestamp: new Date(i + 1),
      }))
    ),
    getDocSnapshot: vi.fn().mockResolvedValue(snapshot),
    setDocSnapshot: vi.fn(),
    markUpdatesMerged: vi.fn(),
  };
  bindNativeDBApis(api as unknown as NativeDBApis);
  const docs = new SqliteDocStorage(options());
  expect((await docs.getDoc('page'))?.timestamp).toEqual(snapshot.timestamp);
  expect(api.setDocSnapshot).not.toHaveBeenCalled();
  expect(api.markUpdatesMerged).not.toHaveBeenCalled();
});

test('desktop batches compaction and deletes only exact owners among fuzzy hits', async () => {
  const observed = { updates: [update] };
  const api = {
    getDocSnapshotAndUpdates: vi.fn().mockResolvedValue(observed),
    compactDoc: vi.fn().mockResolvedValue(true),
    ftsAddDocuments: vi.fn(),
    ftsDeleteDocuments: vi.fn(),
    ftsSearch: vi
      .fn()
      .mockResolvedValue([
        { id: 'page-1:a' },
        { id: 'page-10:b' },
        { id: 'page-1:c' },
        { id: 'page-1:sub:d' },
      ]),
    ftsGetDocument: vi.fn(async (_id, _name, id) => {
      if (id === 'page-1:a') return '["page-1"]';
      if (id === 'page-10:b') return '["page-10"]';
      if (id === 'page-1:sub:d') return '["page-1:sub"]';
      return null;
    }),
  };
  bindNativeDBApis(api as unknown as NativeDBApis);
  const opts = options();
  const docs = new SqliteDocStorage(opts);
  const index = new SqliteIndexerStorage(opts);
  const result = await docs.getDoc('page');
  expect(api.compactDoc).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    result,
    observed
  );
  await index.insertBatch('block', blocks);
  expect(api.ftsAddDocuments).toHaveBeenCalledOnce();
  await index.deleteByQuery('block', {
    type: 'match',
    field: 'docId',
    match: 'page-1',
  });
  expect(api.ftsDeleteDocuments).toHaveBeenCalledExactlyOnceWith(
    expect.any(String),
    Object.keys(IndexerSchema.block).map(field => ({
      indexName: 'block:' + field,
      docId: 'page-1:a',
    }))
  );
});

test.each(['page', '["page"]', 'line\nbreak', '---'])(
  'deletes only blocks owned by %j',
  async owner => {
    const owners = new Map([
      ['page:a', '["page"]'],
      ['["page"]:b', '["page"]'], // legacy scalar looks like an encoded owner
      ['line\nbreak:c', '["line\\nbreak"]'],
      ['---:d', '---'],
    ]);
    const api = {
      ftsSearch: vi.fn(async (_id, _name, query) =>
        [...owners.keys()]
          .filter(id => query === '*' || id.includes('page'))
          .map(id => ({ id }))
      ),
      ftsGetDocument: vi.fn(async (_id, _name, id) => owners.get(id)),
      ftsDeleteDocuments: vi.fn(),
    };
    bindNativeDBApis(api as unknown as NativeDBApis);
    const index = new SqliteIndexerStorage(options());
    await index.deleteByQuery('block', {
      type: 'match',
      field: 'docId',
      match: owner,
    });
    const expected = [...owners.keys()].find(id => id.startsWith(owner + ':'));
    expect(api.ftsDeleteDocuments).toHaveBeenCalledExactlyOnceWith(
      expect.any(String),
      Object.keys(IndexerSchema.block).map(field => ({
        indexName: 'block:' + field,
        docId: expected,
      }))
    );
  }
);

test('singular deletion keeps the owner discoverable after a field failure', async () => {
  const fields = new Set(
    Object.keys(IndexerSchema.block).map(field => 'block:' + field)
  );
  let fail = true;
  const api = {
    ftsSearch: vi.fn(async () =>
      fields.has('block:docId') ? [{ id: 'page:b' }] : []
    ),
    ftsGetDocument: vi.fn(async () => 'page'),
    ftsDeleteDocument: vi.fn(async (_id, field) => {
      if (fail && field === 'block:content') throw new Error('interrupted');
      fields.delete(field);
    }),
  };
  bindNativeDBApis(api as unknown as NativeDBApis);
  const index = new SqliteIndexerStorage(options());
  const remove = () =>
    index.deleteByQuery('block', {
      type: 'match',
      field: 'docId',
      match: 'page',
    });
  await expect(remove()).rejects.toThrow('interrupted');
  expect(fields.has('block:docId')).toBe(true);
  fail = false;
  await remove();
  expect(fields.size).toBe(0);
});
