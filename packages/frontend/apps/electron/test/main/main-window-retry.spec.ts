import { EventEmitter } from 'node:events';

import { of } from 'rxjs';
import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  ensureHelper: vi.fn(),
  connectMain: vi.fn(),
  prewarm: vi.fn(),
  manage: vi.fn(),
  config: { buildType: 'stable', startHidden: false },
  windows: [] as Array<{ destroy: ReturnType<typeof vi.fn> }>,
}));
vi.mock('electron', () => ({
  app: { isReady: () => false },
  nativeTheme: {},
  BrowserWindow: class extends EventEmitter {
    destroyed = false;
    destroy = vi.fn(() => (this.destroyed = true));
    constructor() {
      super();
      mocks.windows.push(this);
    }
    show() {
      this.emit('show');
    }
    isDestroyed() {
      return this.destroyed;
    }
  },
}));
vi.mock('electron-window-state', () => ({
  default: () => ({ width: 1000, height: 800, manage: mocks.manage }),
}));
vi.mock('../../src/shared/utils', () => ({
  isMacOS: () => false,
  isWindows: () => false,
  isLinux: () => false,
  resourcesPath: '/tmp/nota-test',
}));
vi.mock('../../src/main/cleanup', () => ({ beforeAppQuit: vi.fn() }));
vi.mock('../../src/main/config', () => mocks.config);
vi.mock('../../src/main/constants', () => ({
  mainWindowOrigin: 'assets://.',
}));
vi.mock('../../src/main/helper-process', () => ({
  ensureHelperProcess: mocks.ensureHelper,
}));
vi.mock('../../src/main/worker/pool', () => ({
  WorkerManager: { instance: { prewarm: mocks.prewarm } },
}));
vi.mock('../../src/main/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));
vi.mock('../../src/main/shared-state-schema', () => ({
  MenubarStateKey: 'menubar',
  MenubarStateSchema: { parse: () => ({ enabled: false }) },
}));
vi.mock('../../src/main/shared-storage/storage', () => ({
  globalStateStorage: { watch: () => of({}), get: () => ({}) },
}));
vi.mock('../../src/main/ui/subject', () => ({ uiSubjects: {} }));

beforeEach(() => {
  vi.resetModules();
  vi.resetAllMocks();
  mocks.config.startHidden = false;
  mocks.windows.length = 0;
  mocks.ensureHelper.mockResolvedValue({ connectMain: mocks.connectMain });
});

test('a hidden launch restores saved fullscreen only on the first reveal', async () => {
  mocks.config.startHidden = true;
  const { getMainWindow } =
    await import('../../src/main/windows-manager/main-window');
  const window = await getMainWindow();
  expect(mocks.manage).not.toHaveBeenCalled();
  window.show();
  window.show();
  expect(mocks.manage).toHaveBeenCalledExactlyOnceWith(window);
});

test('a failed helper startup closes its empty main window and can retry', async () => {
  const { MainWindowManager } =
    await import('../../src/main/windows-manager/main-window');
  const manager = new MainWindowManager();
  mocks.ensureHelper.mockRejectedValueOnce(new Error('Helper unavailable'));
  await expect(manager.ensureMainWindow()).rejects.toThrow(
    'Helper unavailable'
  );
  expect(mocks.windows[0].destroy).toHaveBeenCalledOnce();
  expect(manager.mainWindowReady).toBeUndefined();
  expect(manager.mainWindow).toBeUndefined();
  const recovered = await manager.ensureMainWindow();
  expect(mocks.manage).toHaveBeenCalledExactlyOnceWith(recovered);
  expect(recovered).toBe(mocks.windows[1]);
  expect(manager.mainWindow).toBe(recovered);
  expect(await manager.ensureMainWindow()).toBe(recovered);
  expect(mocks.windows).toHaveLength(2);
});

test('a failed helper binding also leaves no cached failed window', async () => {
  const { MainWindowManager } =
    await import('../../src/main/windows-manager/main-window');
  const manager = new MainWindowManager();
  mocks.connectMain.mockImplementationOnce(() => {
    throw new Error('Bridge unavailable');
  });
  await expect(manager.ensureMainWindow()).rejects.toThrow(
    'Bridge unavailable'
  );
  expect(mocks.prewarm).not.toHaveBeenCalled();
  expect(mocks.windows[0].destroy).toHaveBeenCalledOnce();
  expect(manager.mainWindowReady).toBeUndefined();
  await expect(manager.ensureMainWindow()).resolves.toBe(mocks.windows[1]);
  expect(mocks.prewarm).toHaveBeenCalledExactlyOnceWith('nota-shared-worker');
  expect(mocks.connectMain).toHaveBeenCalledBefore(mocks.prewarm);
});
