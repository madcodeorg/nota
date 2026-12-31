/**
 * @vitest-environment happy-dom
 */
import { beforeEach, describe, expect, test, vi } from 'vitest';

import type { MobileUpdateFeed } from './update-feed';
import { createMobileUpdates } from './updates';

const bridge = vi.hoisted(() => ({
  getPlatform: vi.fn(),
  getInfo: vi.fn(),
  current: vi.fn(),
  getNextBundle: vi.fn(),
  getFailedUpdate: vi.fn(),
  notifyAppReady: vi.fn(),
  download: vi.fn(),
  next: vi.fn(),
  openAppStore: vi.fn(),
}));
const verify = vi.hoisted(() => vi.fn());

vi.mock('@capacitor/core', () => ({
  Capacitor: { getPlatform: bridge.getPlatform },
}));
vi.mock('@capacitor/app', () => ({ App: { getInfo: bridge.getInfo } }));
vi.mock('@capgo/capacitor-updater', () => ({ CapacitorUpdater: bridge }));
vi.mock('./update-feed', () => ({ verifyMobileUpdateFeed: verify }));

const config = {
  feedUrl: 'https://releases.example/feed.json',
  publicKey: 'release-public-key',
  channel: 'stable',
  appId: 'app.nota.pro',
  nativeBuild: 101,
  sequence: 0,
};
const feed: MobileUpdateFeed = {
  schema: 1,
  platform: 'android',
  channel: 'stable',
  appId: config.appId,
  native: {
    build: 102,
    version: '1.0.2',
    url: 'https://play.google.com/store/apps/details?id=app.nota.pro',
  },
  live: {
    nativeBuild: 101,
    sequence: 5,
    url: 'https://releases.example/5.zip',
    checksum: 'signature',
    sessionKey: 'session',
  },
};
const fetchFeed = vi.fn<typeof fetch>();
const openApk = vi.fn<(url: string) => Promise<void>>();
const create = (override: Partial<typeof config> = {}) =>
  createMobileUpdates(fetchFeed, openApk, { ...config, ...override });
const appInfo = {
  name: 'Nota',
  id: config.appId,
  build: '101',
  version: '1.0.1',
};

beforeEach(() => {
  localStorage.clear();
  vi.resetAllMocks();
  bridge.getPlatform.mockReturnValue('android');
  bridge.getInfo.mockResolvedValue(appInfo);
  bridge.current.mockResolvedValue({
    bundle: { id: 'builtin', version: 'builtin' },
  });
  bridge.getNextBundle.mockResolvedValue(null);
  bridge.getFailedUpdate.mockResolvedValue({});
  bridge.notifyAppReady.mockResolvedValue({});
  bridge.download.mockImplementation(async ({ version }) => ({
    id: 'new-id',
    status: 'pending',
    version,
  }));
  bridge.next.mockResolvedValue(undefined);
  bridge.openAppStore.mockResolvedValue(undefined);
  openApk.mockResolvedValue(undefined);
  fetchFeed.mockImplementation(async () =>
    Response.json({ payload: 'envelope' })
  );
  verify.mockResolvedValue(feed);
});

describe('mobile updates', () => {
  test('private Android previews use GitHub only on request and retry a failed browser launch', async () => {
    const appId = 'app.nota.pro.beta';
    const privateReleasesUrl = 'https://github.com/example/notes/releases';
    bridge.getInfo.mockResolvedValue({ ...appInfo, id: appId });
    const updates = createMobileUpdates(fetchFeed, openApk, {
      ...config,
      appId,
      channel: 'preview',
      privateReleasesUrl,
    });
    updates.workspaceReady();
    await vi.waitFor(() =>
      expect(updates.snapshot()).toMatchObject({
        phase: 'idle',
        nativeTarget: 'github',
        appVersion: appInfo.version,
        build: 101,
      })
    );
    expect(bridge.notifyAppReady).toHaveBeenCalledOnce();
    document.dispatchEvent(new Event('visibilitychange'));
    await updates.check();
    expect(fetchFeed).not.toHaveBeenCalled();
    expect(openApk).not.toHaveBeenCalled();

    openApk.mockRejectedValueOnce(new Error('No browser'));
    await updates.openNativeUpdate();
    expect(updates.snapshot()).toMatchObject({
      phase: 'error',
      nativeTarget: 'github',
    });
    await updates.openNativeUpdate();
    expect(openApk).toHaveBeenLastCalledWith(privateReleasesUrl);
    expect(updates.snapshot().phase).toBe('idle');
    expect(fetchFeed).not.toHaveBeenCalled();
  });

  test('unconfigured shell makes no SDK or network calls, even on workspace readiness', async () => {
    const updates = create({ publicKey: '' });
    updates.workspaceReady();
    await updates.check();
    await updates.download();
    await updates.openNativeUpdate();
    expect(updates.snapshot().phase).toBe('disabled');
    expect(bridge.getInfo).not.toHaveBeenCalled();
    expect(bridge.notifyAppReady).not.toHaveBeenCalled();
    expect(fetchFeed).not.toHaveBeenCalled();
  });

  test('acknowledges a locally mounted workspace once while the network is unavailable', async () => {
    const updates = create();
    fetchFeed.mockRejectedValue(new Error('offline'));
    expect(bridge.notifyAppReady).not.toHaveBeenCalled();
    updates.workspaceReady();
    updates.workspaceReady();
    await vi.waitFor(() => expect(updates.snapshot().phase).toBe('error'));
    expect(bridge.notifyAppReady).toHaveBeenCalledTimes(1);
    expect(bridge.getInfo).toHaveBeenCalledOnce();
    expect(bridge.current).toHaveBeenCalledOnce();
    expect(bridge.notifyAppReady.mock.invocationCallOrder[0]).toBeLessThan(
      fetchFeed.mock.invocationCallOrder[0]!
    );
    expect(updates.snapshot().appVersion).toBe('1.0.1');
  });

  test.each([
    ['android', feed.native.url],
    ['ios', 'https://apps.apple.com/us/app/nota/id1234'],
  ])(
    'stages a signed %s UI fix silently after workspace readiness',
    async (platform, url) => {
      bridge.getPlatform.mockReturnValue(platform);
      verify.mockResolvedValue({
        ...feed,
        platform,
        native: { ...feed.native, url },
      });
      const updates = create();
      expect(fetchFeed).not.toHaveBeenCalled();
      updates.workspaceReady();
      updates.workspaceReady();
      await vi.waitFor(() => expect(updates.snapshot().stagedEditor).toBe(5));
      expect(bridge.notifyAppReady).toHaveBeenCalledOnce();
      expect(bridge.notifyAppReady.mock.invocationCallOrder[0]).toBeLessThan(
        fetchFeed.mock.invocationCallOrder[0]!
      );
      expect(bridge.download).toHaveBeenCalledOnce();
      expect(bridge.next).toHaveBeenCalledExactlyOnceWith({ id: 'new-id' });
      expect(bridge.openAppStore).not.toHaveBeenCalled();
      expect(openApk).not.toHaveBeenCalled();
    }
  );

  test('leaves signed Android preview downloads to the tester', async () => {
    const appId = 'app.nota.pro.beta';
    bridge.getInfo.mockResolvedValue({ ...appInfo, id: appId });
    verify.mockResolvedValue({
      ...feed,
      appId,
      channel: 'preview',
      native: { ...feed.native, url: 'https://releases.example/beta.apk' },
    });
    const updates = create({ channel: 'preview', appId });
    updates.workspaceReady();
    await vi.waitFor(() => expect(updates.snapshot().availableEditor).toBe(5));
    expect(bridge.download).not.toHaveBeenCalled();
    await updates.download();
    expect(bridge.next).toHaveBeenCalledOnce();
  });

  test('does not restage a failed UI bundle on subsequent launches', async () => {
    bridge.getFailedUpdate.mockResolvedValueOnce({
      bundle: { version: '0.101.5' },
    });
    for (let launch = 0; launch < 2; launch++) {
      const updates = create();
      updates.workspaceReady();
      await vi.waitFor(() => expect(updates.snapshot().phase).toBe('checked'));
      expect(updates.snapshot().failedEditor).toBe(5);
      expect(bridge.download).not.toHaveBeenCalled();
    }
  });

  test('fetches without user credentials and stages a signed download once on user request', async () => {
    const updates = create();
    await Promise.all([updates.check(), updates.check()]);
    expect(fetchFeed).toHaveBeenCalledTimes(1);
    expect(fetchFeed).toHaveBeenCalledWith(
      new URL(config.feedUrl),
      expect.objectContaining({
        credentials: 'omit',
        cache: 'no-store',
        redirect: 'error',
      })
    );
    expect(verify).toHaveBeenCalledWith(
      { payload: 'envelope' },
      config.publicKey
    );
    expect(updates.snapshot()).toMatchObject({
      phase: 'checked',
      availableEditor: 5,
      nativeVersion: '1.0.2',
      nativeTarget: 'play',
    });
    expect(bridge.download).not.toHaveBeenCalled();
    expect(bridge.openAppStore).not.toHaveBeenCalled();
    await Promise.all([updates.download(), updates.download()]);
    expect(bridge.download).toHaveBeenCalledOnce();
    expect(bridge.download).toHaveBeenCalledWith({
      version: '0.101.5',
      checksum: 'signature',
      sessionKey: 'session',
      url: feed.live?.url,
    });
    expect(bridge.next).toHaveBeenCalledExactlyOnceWith({ id: 'new-id' });
    expect(updates.snapshot()).toMatchObject({
      phase: 'checked',
      availableEditor: undefined,
      stagedEditor: 5,
    });
    await updates.openNativeUpdate();
    expect(bridge.openAppStore).toHaveBeenCalledOnce();
    expect(openApk).not.toHaveBeenCalled();
    const restarted = create();
    await restarted.check();
    expect(restarted.snapshot().availableEditor).toBeUndefined();
  });

  test('acknowledges the exact activated live bundle and restores the pending native queue offline', async () => {
    const updates = create({ sequence: 5 });
    bridge.current.mockResolvedValue({
      bundle: { id: 'current-id', version: '0.101.5' },
    });
    bridge.getNextBundle.mockResolvedValue({
      id: 'next-id',
      version: '0.101.6',
    });
    fetchFeed.mockRejectedValue(new Error('offline'));
    updates.workspaceReady();
    await vi.waitFor(() => expect(updates.snapshot().phase).toBe('error'));
    expect(bridge.notifyAppReady).toHaveBeenCalledOnce();
    expect(updates.snapshot()).toMatchObject({
      editorSequence: 5,
      stagedEditor: 6,
    });
    verify.mockResolvedValue({ ...feed, live: { ...feed.live, sequence: 6 } });
    fetchFeed.mockImplementation(async () =>
      Response.json({ payload: 'envelope' })
    );
    await updates.check();
    expect(updates.snapshot().availableEditor).toBeUndefined();
    expect(bridge.download).not.toHaveBeenCalled();
  });

  test('preserves a rollback across a failed pending-bundle lookup and an offline retry', async () => {
    const updates = create();
    bridge.getNextBundle.mockRejectedValueOnce(new Error('bridge busy'));
    bridge.getFailedUpdate.mockResolvedValueOnce({
      bundle: { version: '0.101.5' },
    });
    await updates.check();
    expect(bridge.getFailedUpdate).not.toHaveBeenCalled();
    fetchFeed.mockRejectedValueOnce(new Error('offline'));
    await updates.check();
    const restarted = create();
    await restarted.check();
    expect(restarted.snapshot()).toMatchObject({
      failedEditor: 5,
      availableEditor: undefined,
    });
  });

  test('retains the highest offered release and quarantines a native-reported rollback across launches', async () => {
    const updates = create();
    await updates.check();
    verify.mockResolvedValueOnce({
      ...feed,
      live: { ...feed.live, sequence: 4 },
    });
    await updates.check();
    expect(updates.snapshot().availableEditor).toBeUndefined();
    bridge.getFailedUpdate.mockResolvedValueOnce({
      bundle: { version: '0.101.5' },
    });
    await updates.check();
    expect(updates.snapshot()).toMatchObject({
      failedEditor: 5,
      availableEditor: undefined,
    });
    const restarted = create();
    await restarted.check();
    expect(restarted.snapshot()).toMatchObject({
      failedEditor: 5,
      availableEditor: undefined,
    });
    verify.mockResolvedValueOnce({
      ...feed,
      live: { ...feed.live, sequence: 6 },
    });
    await restarted.check();
    expect(restarted.snapshot().availableEditor).toBe(6);
  });

  test('filters live bundles for a different native build, stale native releases and invalid signatures', async () => {
    const updates = create();
    verify.mockResolvedValueOnce({
      ...feed,
      live: { ...feed.live, nativeBuild: 102 },
    });
    await updates.check();
    expect(updates.snapshot()).toMatchObject({
      availableEditor: undefined,
      nativeVersion: '1.0.2',
    });
    verify.mockResolvedValueOnce({
      ...feed,
      native: { ...feed.native, build: 101 },
    });
    await updates.check();
    expect(updates.snapshot()).toMatchObject({
      phase: 'error',
      nativeVersion: undefined,
      availableEditor: undefined,
    });
    verify.mockRejectedValueOnce(new Error('bad signature'));
    await updates.check();
    await updates.download();
    await updates.openNativeUpdate();
    expect(bridge.next).not.toHaveBeenCalled();
    expect(bridge.openAppStore).not.toHaveBeenCalled();
    expect(updates.snapshot().phase).toBe('error');
  });

  test.each([
    { platform: 'ios' },
    { channel: 'preview' },
    { appId: 'app.nota.pro.beta' },
  ])('rejects feeds for another installation (%j)', async different => {
    verify.mockResolvedValue({ ...feed, ...different });
    const updates = create();
    await updates.check();
    expect(updates.snapshot()).toMatchObject({
      phase: 'error',
      availableEditor: undefined,
      nativeVersion: undefined,
    });
  });

  test('does not acknowledge incompatible archives or an upgraded native build with stale assets', async () => {
    const updates = create({ sequence: 4 });
    updates.workspaceReady();
    await vi.waitFor(() => expect(updates.snapshot().phase).toBe('error'));
    bridge.getInfo.mockResolvedValue({ ...appInfo, build: '102' });
    const upgraded = create();
    upgraded.workspaceReady();
    await vi.waitFor(() => expect(upgraded.snapshot().phase).toBe('disabled'));
    expect(bridge.notifyAppReady).not.toHaveBeenCalled();
    expect(fetchFeed).not.toHaveBeenCalled();
  });

  test('keeps a failed network download retryable and only schedules the requested version', async () => {
    const updates = create();
    await updates.check();
    bridge.download.mockRejectedValueOnce(new Error('offline'));
    await updates.download();
    expect(updates.snapshot()).toMatchObject({
      phase: 'error',
      availableEditor: 5,
    });
    bridge.download.mockResolvedValueOnce({
      id: 'other-id',
      version: '0.101.3',
      status: 'pending',
    });
    await updates.download();
    expect(bridge.next).not.toHaveBeenCalled();
    await updates.download();
    expect(bridge.next).toHaveBeenCalledExactlyOnceWith({ id: 'new-id' });
  });

  test('uses the exact App Store listing for iOS and the signed APK URL for Android previews', async () => {
    bridge.getPlatform.mockReturnValue('ios');
    verify.mockResolvedValueOnce({
      ...feed,
      platform: 'ios',
      native: {
        ...feed.native,
        url: 'https://apps.apple.com/us/app/nota/id1234',
      },
    });
    const ios = create();
    await ios.check();
    await ios.openNativeUpdate();
    expect(bridge.openAppStore).toHaveBeenCalledExactlyOnceWith({
      appId: '1234',
    });
    const apkUrl = 'https://releases.example/nota-102.apk';
    const appId = 'app.nota.pro.beta';
    bridge.getPlatform.mockReturnValue('android');
    bridge.getInfo.mockResolvedValue({ ...appInfo, id: appId });
    verify.mockResolvedValueOnce({
      ...feed,
      channel: 'preview',
      appId,
      native: { ...feed.native, url: apkUrl },
    });
    const android = create({ channel: 'preview', appId });
    await android.check();
    expect(openApk).not.toHaveBeenCalled();
    await android.openNativeUpdate();
    expect(openApk).toHaveBeenCalledExactlyOnceWith(apkUrl);
    verify.mockResolvedValueOnce({
      ...feed,
      channel: 'preview',
      appId,
      native: { ...feed.native, url: 'file:///tmp/nota.apk' },
    });
    await android.check();
    await android.openNativeUpdate();
    expect(openApk).toHaveBeenCalledTimes(1);
  });
});
