import { afterEach, describe, expect, test, vi } from 'vitest';

import { DummyConnection } from '../../connection';
import {
  type BlobStorage,
  type BlobSyncStorage,
  OverCapacityError,
  OverSizeError,
} from '../../storage';
import { BlobSyncImpl, type BlobSyncState } from '.';

function syncFiles(count: number) {
  vi.useFakeTimers();
  const files = Array.from({ length: count }, (_, index) => ({
    key: String(index),
    data: new Uint8Array([index]),
    mime: 'text/plain',
  }));
  const local: BlobStorage = {
    storageType: 'blob',
    connection: new DummyConnection(),
    isReadonly: false,
    get: async key => files.find(file => file.key === key) ?? null,
    list: async () =>
      files.map(({ key, mime, data }) => ({ key, mime, size: data.length })),
    set: vi.fn(),
    delete: vi.fn(),
    release: vi.fn(),
  };
  const remote = {
    ...local,
    maxBlobBytes: 100,
    list: vi.fn<BlobStorage['list']>().mockResolvedValue([]),
    set: vi.fn<BlobStorage['set']>().mockResolvedValue(undefined),
  };
  const markers = new Map<string, Date | null>();
  const records: BlobSyncStorage = {
    storageType: 'blobSync',
    connection: new DummyConnection(),
    getBlobUploadedAt: async (_, key) => markers.get(key) ?? null,
    setBlobUploadedAt: async (_, key, date) => {
      markers.set(key, date);
    },
  };
  const sync = new BlobSyncImpl({ local, remotes: { cloud: remote } }, records);
  let state: BlobSyncState;
  const subscription = sync.state$.subscribe(next => {
    state = next;
  });
  sync.start();
  return {
    sync,
    remote,
    files,
    state: () => state,
    stop: () => {
      sync.stop();
      subscription.unsubscribe();
    },
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('full attachment downloads', () => {
  test.each(['missing', 'offline'])(
    'rejects an incomplete backup (%s) and allows a retry',
    async failure => {
      const { sync, remote, stop } = syncFiles(0);
      remote.list.mockResolvedValue([
        { key: 'a', mime: 'text/plain', size: 1 },
        { key: 'b', mime: 'text/plain', size: 1 },
      ]);
      let retrying = false;
      remote.get = vi.fn<BlobStorage['get']>(async key => {
        if (key === 'a' && !retrying) {
          if (failure === 'offline') throw new Error('offline');
          return null;
        }
        return { key, data: new Uint8Array([1]), mime: 'text/plain' };
      });
      const failed = expect(sync.fullDownload()).rejects.toThrow('attachments');
      await vi.advanceTimersByTimeAsync(16100);
      await failed;
      expect(remote.get).toHaveBeenCalledWith('b', expect.anything());
      retrying = true;
      await sync.fullDownload();
      expect(remote.list).toHaveBeenCalledWith(expect.anything(), {
        requireComplete: true,
      });
      stop();
    }
  );
});

describe('attachment uploads', () => {
  test('clears a stale download error after a complete lookup finds no file', async () => {
    const { sync, remote, state, stop } = syncFiles(0);
    remote.get = vi
      .fn<BlobStorage['get']>()
      .mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValue(null);
    await expect(sync.downloadBlob('removed')).rejects.toThrow('offline');
    await vi.advanceTimersByTimeAsync(1100);
    expect(state().error).toBe(1);
    const retry = sync.downloadBlob('removed');
    await vi.advanceTimersByTimeAsync(16100);
    expect(await retry).toBe(false);
    expect(state()).toMatchObject({ error: 0, downloading: 0 });
    stop();
  });

  test.each([1, 5])(
    'resumes %i pending files when another device frees storage',
    async count => {
      const { remote, state, stop } = syncFiles(count);
      remote.set.mockRejectedValue(new OverCapacityError());
      await vi.advanceTimersByTimeAsync(16000);
      expect(remote.set).toHaveBeenCalledTimes(2);
      expect(state()).toMatchObject({
        pendingUpload: count,
        error: Math.min(count, 2),
        overCapacity: true,
        uploading: 0,
      });
      remote.set.mockResolvedValue(undefined);
      await vi.advanceTimersByTimeAsync(15000);
      expect(remote.set).toHaveBeenCalledTimes(2 + count);
      expect(state()).toMatchObject({
        pendingUpload: 0,
        error: 0,
        overCapacity: false,
        uploading: 0,
      });
      stop();
    }
  );

  test('a rejected file does not block smaller files in the offline queue', async () => {
    const { remote, state, stop, files } = syncFiles(2);
    files[0].data = new Uint8Array(10);
    remote.set.mockImplementation(async blob => {
      if (blob.data.length > 1) throw new OverCapacityError();
    });
    await vi.advanceTimersByTimeAsync(16000);
    expect(remote.set.mock.calls.map(([file]) => file.key)).toEqual([
      '0',
      '1',
      '0',
    ]);
    expect(state()).toMatchObject({ pendingUpload: 1, overCapacity: true });
    remote.set.mockResolvedValue(undefined);
    await vi.advanceTimersByTimeAsync(15000);
    expect(state()).toMatchObject({ pendingUpload: 0, overCapacity: false });
    stop();
  });

  test('a smaller upload does not dismiss a quota warning for another file', async () => {
    const { sync, remote, state, stop } = syncFiles(1);
    remote.set.mockRejectedValueOnce(new OverCapacityError());
    await vi.advanceTimersByTimeAsync(1100);
    await sync.uploadBlob({
      key: 'small',
      data: new Uint8Array(),
      mime: 'text/plain',
    });
    await vi.advanceTimersByTimeAsync(1100);
    expect(state()).toMatchObject({ pendingUpload: 1, overCapacity: true });
    await vi.advanceTimersByTimeAsync(15000);
    expect(state()).toMatchObject({ pendingUpload: 0, overCapacity: false });
    stop();
  });

  test('skips oversized files until the limit increases and retries ordinary failures', async () => {
    const { remote, state, stop } = syncFiles(3);
    remote.set
      .mockRejectedValueOnce(new OverSizeError(null))
      .mockRejectedValueOnce(new Error('offline'));
    await vi.advanceTimersByTimeAsync(1100);
    expect(state()).toMatchObject({
      pendingUpload: 2,
      error: 2,
      overSize: 1,
      overCapacity: false,
    });
    await vi.advanceTimersByTimeAsync(15000);
    expect(remote.set).toHaveBeenCalledTimes(4);
    expect(state()).toMatchObject({ pendingUpload: 1, error: 1, overSize: 1 });
    remote.maxBlobBytes *= 2;
    await vi.advanceTimersByTimeAsync(15000);
    expect(state()).toMatchObject({ pendingUpload: 0, error: 0, overSize: 0 });
    stop();
  });

  test('clears warnings for deleted files and reconciles uploads already on the server', async () => {
    const { files, remote, state, stop } = syncFiles(5);
    remote.set
      .mockRejectedValueOnce(new OverSizeError(null))
      .mockRejectedValueOnce(new OverCapacityError());
    await vi.advanceTimersByTimeAsync(1100);
    expect(state()).toMatchObject({
      pendingUpload: 5,
      overCapacity: true,
      overSize: 1,
    });
    files.shift();
    remote.list.mockResolvedValue(
      files.map(({ key, mime }) => ({ key, mime, size: 1 }))
    );
    await vi.advanceTimersByTimeAsync(15000);
    expect(remote.set).toHaveBeenCalledTimes(2);
    expect(state()).toMatchObject({
      pendingUpload: 0,
      overCapacity: false,
      error: 0,
      overSize: 0,
    });
    stop();
  });
});
