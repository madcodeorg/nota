// @vitest-environment happy-dom
import type { BlobSyncState } from '@nota/nbstore';
import { cleanup, render } from '@testing-library/react';
import { BehaviorSubject, Subject } from 'rxjs';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';

import { OverCapacityNotification } from '.';

const mocks = vi.hoisted(() => ({
  warning: vi.fn(),
  storage: 'nota-s3',
}));
const state$ = new Subject<BlobSyncState>();
const quota$ = new BehaviorSubject({ maxBlobBytes: 25 * 1024 ** 2 });
const idle: BlobSyncState = {
  pendingUpload: 0,
  uploading: 0,
  downloading: 0,
  overCapacity: false,
  error: 0,
  overSize: 0,
};
vi.mock('@nota/component', () => ({ notify: { warning: mocks.warning } }));
vi.mock('@nota/core/modules/nota-sync', () => ({ NotaSyncService: 'sync' }));
vi.mock('@nota/core/modules/permissions', () => ({
  WorkspacePermissionService: 'permissions',
}));
vi.mock('@nota/core/modules/workspace', () => ({
  WorkspaceService: 'workspace',
}));
vi.mock('@nota/core/modules/workspace-engine/impls/nota-sync', () => ({
  getNotaSyncWorkspaceBlobMode: () => mocks.storage,
}));
vi.mock('@nota/infra', () => ({
  useLiveData: () => true,
  useService: (service: string) => {
    if (service === 'sync') return { quota$ };
    if (service === 'permissions')
      return { permission: { revalidate: vi.fn() } };
    return {
      workspace: {
        id: 'test',
        flavour: 'nota-sync',
        engine: { blob: { state$ } },
      },
    };
  },
}));

beforeEach(() => {
  mocks.warning.mockClear();
  mocks.storage = 'nota-s3';
});
afterEach(cleanup);

test('identifies the account limit and local copy once when a file is too large', () => {
  render(<OverCapacityNotification />);
  state$.next(idle);
  state$.next({ ...idle, overSize: 1 });
  state$.next({ ...idle, overSize: 1, uploading: 1 });
  expect(mocks.warning).toHaveBeenCalledExactlyOnceWith({
    title: 'File too large to sync',
    message: expect.stringMatching(/Saved on this device.*25 MB/),
  });
});

test('avoids applying the Nota Cloud limit to Google Drive', () => {
  mocks.storage = 'google-drive';
  render(<OverCapacityNotification />);
  state$.next({ ...idle, overSize: 1 });
  expect(mocks.warning).not.toHaveBeenCalled();
});

test('a full account warns once per outage, including after a successful retry', () => {
  render(<OverCapacityNotification />);
  state$.next({ ...idle, overCapacity: true });
  state$.next({ ...idle, overCapacity: true, uploading: 1 });
  expect(mocks.warning).toHaveBeenCalledTimes(1);
  expect(mocks.warning).toHaveBeenCalledWith({
    title: 'Nota Cloud storage is full',
    message: expect.stringContaining('hello@madcode.ai'),
  });
  state$.next(idle);
  state$.next({ ...idle, overCapacity: true });
  expect(mocks.warning).toHaveBeenCalledTimes(2);
});
