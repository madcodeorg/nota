import {
  collectTransferables,
  selectRpcMethods,
} from '@nota/mobile-shared/nbstore/rpc';
import {
  bindNativeDBApis,
  type NativeDBApis,
  SqliteDocStorage,
} from '@nota/nbstore/sqlite';
import { AsyncCall, type EventBasedChannel } from 'async-call-rpc';
import { afterEach, expect, test, vi } from 'vitest';

import { AndroidSqliteDocStorage } from './doc';
import { NbStore, NbStoreNativeDBApis } from './index';

vi.mock('@capacitor/core', () => ({
  registerPlugin: () => ({
    ftsGetDocument: vi.fn(),
    getDocUpdates: vi.fn(),
    getDocSnapshot: vi.fn(),
    setDocSnapshot: vi.fn(),
    markUpdatesMerged: vi.fn(),
  }),
}));
vi.mock(
  '@nota/core/modules/workspace-engine',
  () => import('@nota/core/modules/workspace-engine/utils/base64')
);

afterEach(() => vi.clearAllMocks());

const readDoc = () =>
  NbStoreNativeDBApis.getDocSnapshotAndUpdates!('db', 'page');
const snapshot = { docId: 'page', timestamp: 10, bin: 'AQI=' };
const update = { docId: 'page', timestamp: 20, bin: 'AAA=' };

test('one Android read decodes both the snapshot and pending updates', async () => {
  vi.mocked(NbStore.getDocUpdates).mockResolvedValueOnce({
    snapshot,
    updates: [update],
  });
  await expect(readDoc()).resolves.toEqual({
    snapshot: {
      docId: 'page',
      timestamp: new Date(10),
      bin: new Uint8Array([1, 2]),
    },
    updates: [
      { docId: 'page', timestamp: new Date(20), bin: new Uint8Array([0, 0]) },
    ],
  });
  expect(NbStore.getDocUpdates).toHaveBeenCalledExactlyOnceWith({
    id: 'db',
    docId: 'page',
    includeSnapshot: true,
  });
  expect(NbStore.getDocSnapshot).not.toHaveBeenCalled();
});

test('older APKs read the snapshot only after the updates arrive', async () => {
  const pending = Promise.withResolvers<{ updates: [] }>();
  vi.mocked(NbStore.getDocUpdates).mockReturnValueOnce(pending.promise);
  vi.mocked(NbStore.getDocSnapshot).mockResolvedValueOnce(snapshot);
  const result = readDoc();
  expect(NbStore.getDocSnapshot).not.toHaveBeenCalled();
  pending.resolve({ updates: [] });
  await expect(result).resolves.toMatchObject({
    snapshot: { timestamp: new Date(10) },
    updates: [],
  });
  expect(NbStore.getDocSnapshot).toHaveBeenCalledExactlyOnceWith({
    id: 'db',
    docId: 'page',
  });
});

test('native read failures propagate without a second request', async () => {
  vi.mocked(NbStore.getDocUpdates).mockRejectedValueOnce(
    new Error('read failed')
  );
  await expect(readDoc()).rejects.toThrow('read failed');
  expect(NbStore.getDocSnapshot).not.toHaveBeenCalled();
});

function channel(
  port: MessagePort,
  transfers?: typeof collectTransferables
): EventBasedChannel {
  return {
    on(listener) {
      port.onmessage = event => listener(event.data);
    },
    send(data) {
      port.postMessage(data, transfers?.(data) ?? []);
    },
  };
}

test('Android worker reads a missing snapshot once and compacts with the legacy writes', async () => {
  const { port1, port2 } = new MessageChannel();
  try {
    AsyncCall(NbStoreNativeDBApis, {
      channel: channel(port1, collectTransferables),
      log: false,
    });
    const rpc = AsyncCall<NativeDBApis>(
      {},
      { channel: channel(port2), log: false }
    );
    const methods = Object.keys(NbStoreNativeDBApis) as (keyof NativeDBApis)[];
    bindNativeDBApis(selectRpcMethods<NativeDBApis>(rpc, methods));
    expect(AndroidSqliteDocStorage.identifier).toBe(
      SqliteDocStorage.identifier
    );
    const docs = new AndroidSqliteDocStorage({
      flavour: 'local',
      type: 'workspace',
      id: crypto.randomUUID(),
    });
    vi.mocked(NbStore.getDocUpdates).mockResolvedValueOnce({
      snapshot: null,
      updates: [update],
    });
    vi.mocked(NbStore.setDocSnapshot).mockResolvedValueOnce({ success: true });
    vi.mocked(NbStore.markUpdatesMerged).mockResolvedValueOnce({ count: 1 });

    await expect(docs.getDoc('page')).resolves.toMatchObject({
      timestamp: new Date(20),
      bin: new Uint8Array([0, 0]),
    });
    expect(NbStore.getDocUpdates).toHaveBeenCalledExactlyOnceWith({
      id: expect.any(String),
      docId: 'page',
      includeSnapshot: true,
    });
    expect(NbStore.getDocSnapshot).not.toHaveBeenCalled();
    expect(NbStore.setDocSnapshot).toHaveBeenCalledExactlyOnceWith({
      id: expect.any(String),
      ...update,
    });
    expect(NbStore.markUpdatesMerged).toHaveBeenCalledExactlyOnceWith({
      id: expect.any(String),
      docId: 'page',
      timestamps: [20],
    });
  } finally {
    port1.close();
    port2.close();
  }
});

test('missing Android FTS fields reach the SQLite decoder as null', async () => {
  const read = () =>
    NbStoreNativeDBApis.ftsGetDocument('db', 'block:docId', 'id');
  const getDocument = vi.mocked(NbStore.ftsGetDocument);
  getDocument.mockResolvedValueOnce({});
  await expect(read()).resolves.toBeNull();

  getDocument.mockResolvedValueOnce({ text: '' });
  await expect(read()).resolves.toBe('');

  getDocument.mockResolvedValueOnce({ text: 'doc-1' });
  await expect(read()).resolves.toBe('doc-1');
});
