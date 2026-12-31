import { EventEmitter } from 'node:events';

import { expect, test, vi } from 'vitest';

import { WorkerManager } from '../../src/main/worker/pool';

const mocks = vi.hoisted(() => ({
  helper: {} as { rpc?: { getMeta: () => Promise<unknown> } },
  createWindow: vi.fn(),
  warn: vi.fn(),
}));

vi.mock('electron', () => ({
  BrowserWindow: class extends EventEmitter {
    webContents = new EventEmitter();
    loadURL = vi.fn().mockResolvedValue(undefined);
    constructor(options: unknown) {
      super();
      mocks.createWindow(options);
    }
  },
}));
vi.mock('../../src/main/helper-process', () => ({
  ensureHelperProcess: async () => mocks.helper,
}));
vi.mock('../../src/main/exposed', () => ({ getExposedMeta: () => ({}) }));
vi.mock('../../src/main/logger', () => ({ logger: { warn: mocks.warn } }));

test('a prewarm before helper RPC is ready leaves the worker retryable', async () => {
  const manager = new WorkerManager();
  const key = 'nota-shared-worker';
  manager.prewarm(key);
  await vi.waitFor(() => expect(mocks.warn).toHaveBeenCalledOnce());
  expect(mocks.createWindow).not.toHaveBeenCalled();

  const meta = { handlers: [], events: [] };
  mocks.helper.rpc = { getMeta: async () => meta };
  manager.prewarm(key);
  await vi.waitFor(() => expect(manager.workers.has(key)).toBe(true));
  expect(mocks.createWindow).toHaveBeenCalledOnce();
  expect(
    mocks.createWindow.mock.calls[0][0].webPreferences.additionalArguments
  ).toContain('--helper-exposed-meta=' + JSON.stringify(meta));
});
