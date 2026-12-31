import { selectRpcMethods } from '@nota/mobile-shared/nbstore/rpc';
import type { NativeDBApis } from '@nota/nbstore/sqlite';
import { AsyncCall } from 'async-call-rpc';
import { expect, test } from 'vitest';

test('the mobile worker exposes only SQLite methods advertised by the bridge', () => {
  const rpc = AsyncCall<NativeDBApis>(
    {},
    { channel: { on: () => () => {}, send: () => {} }, log: false }
  );
  const api: NativeDBApis = selectRpcMethods(rpc, [
    'getDocSnapshot',
    'getDocUpdates',
  ]);

  expect(api.getDocSnapshot).toBe(rpc.getDocSnapshot);
  expect(api.getDocUpdates).toBe(rpc.getDocUpdates);
  expect(Object.hasOwn(api, 'getDocSnapshotAndUpdates')).toBe(false);
  expect(api.compactDoc).toBeUndefined();
  expect(api.ftsAddDocuments).toBeUndefined();
  expect(api.ftsDeleteDocuments).toBeUndefined();
});
