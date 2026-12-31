import { describe, expect, test } from 'vitest';

import { collectTransferables } from './rpc';

describe('collectTransferables', () => {
  test('collects full-buffer Uint8Arrays nested in RPC responses without duplicates', () => {
    const snapshot = new Uint8Array([1, 2, 3, 4]);
    const updateA = new Uint8Array([5, 6]);
    const updateB = new Uint8Array([7, 8, 9]);
    const empty = new Uint8Array(0);
    const backing = new ArrayBuffer(16);
    const sliceView = new Uint8Array(backing, 4, 4);

    const transfers = collectTransferables({
      jsonrpc: '2.0',
      id: 1,
      result: {
        snapshot: { bin: snapshot },
        duplicateRef: snapshot,
        updates: [{ bin: updateA }, { bin: updateB }, { bin: empty }],
        partialView: sliceView,
      },
    });

    expect(transfers).toHaveLength(3);
    expect(transfers).toContain(snapshot.buffer);
    expect(transfers).toContain(updateA.buffer);
    expect(transfers).toContain(updateB.buffer);
    expect(transfers).not.toContain(backing);
    expect(transfers).not.toContain(empty.buffer);
  });

  test('returns empty list for primitives and plain JSON objects', () => {
    expect(collectTransferables(null)).toEqual([]);
    expect(collectTransferables({ ok: true, count: 3 })).toEqual([]);
  });
});
