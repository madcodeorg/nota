import 'fake-indexeddb/auto';

import { OpClient, OpConsumer, transfer } from '@nota/infra/op';
import { expect, test, vi } from 'vitest';

import { IndexedDBDocStorage } from '../impls/idb';
import type { DocRecord } from '../storage';
import { StoreManagerConsumer } from './consumer';
import type { WorkerManagerOps, WorkerOps } from './ops';

test('worker shares pending reads, isolates transfers and invalidates on writes', async () => {
  const docId = 'page';
  const pending = Promise.withResolvers<DocRecord>();
  const bin = Buffer.from([0, 1, 2, 3]).subarray(1, 3);
  const record = { docId, bin, timestamp: new Date(1) };
  const read = vi
    .fn<IndexedDBDocStorage['getDoc']>()
    .mockReturnValueOnce(pending.promise)
    .mockResolvedValueOnce({ ...record, bin: new Uint8Array([3]) })
    .mockResolvedValue(null);
  class TestStorage extends IndexedDBDocStorage {
    override getDoc = read;
  }
  const managerPorts = new MessageChannel();
  const consumer = new OpConsumer<WorkerManagerOps>(managerPorts.port1);
  new StoreManagerConsumer([TestStorage]).bindConsumer(consumer);
  const manager = new OpClient<WorkerManagerOps>(managerPorts.port2);
  const { port1, port2 } = new MessageChannel();
  const client = new OpClient<WorkerOps>(port1);
  const opts = {
    id: crypto.randomUUID(),
    flavour: 'local',
    type: 'workspace' as const,
  };
  const closeKey = await manager.call(
    'open',
    transfer(
      {
        key: opts.id,
        closeKey: opts.id,
        port: port2,
        options: {
          local: { doc: { name: TestStorage.identifier, opts } },
          remotes: {},
        },
      },
      [port2]
    )
  );
  try {
    await client.call('docStorage.waitForConnected');
    const first = client.call('docStorage.getDoc', docId);
    const second = client.call('docStorage.getDoc', docId);
    await client.call('docStorage.pushDocUpdate', {
      update: { docId, bin: new Uint8Array([0, 0]) },
    });
    expect(read).toHaveBeenCalledOnce();
    const fresh = await client.call('docStorage.getDoc', docId);
    expect(fresh?.bin).toEqual(new Uint8Array([3]));
    pending.resolve(record);
    const [a, b] = await Promise.all([first, second]);
    expect(a?.bin).toEqual(new Uint8Array([1, 2]));
    expect(b?.bin).toEqual(a?.bin);
    expect(a?.bin.buffer).not.toBe(b?.bin.buffer);
    expect(a?.bin.buffer.byteLength).toBe(2);
    expect([...bin]).toEqual([1, 2]);
    expect(await client.call('docStorage.getDoc', docId)).toBeNull();
  } finally {
    pending.resolve(record);
    await manager.call('close', closeKey);
    client.close();
    manager.close();
    consumer.close();
  }
});
