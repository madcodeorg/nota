import { App } from '@capacitor/app';
import { Capacitor } from '@capacitor/core';
import { CapacitorUpdater } from '@capgo/capacitor-updater';
import type {
  MobileUpdates,
  MobileUpdateState,
} from '@nota/core/mobile/modules/native-app';

import { type MobileUpdateFeed, verifyMobileUpdateFeed } from './update-feed';

type Config = {
  feedUrl: string;
  privateReleasesUrl?: string;
  publicKey: string;
  channel: string;
  appId: string;
  nativeBuild: number;
  sequence: number;
};
const foregroundInterval = 30 * 60_000;

function sequenceOf(version: string | undefined, build: number) {
  const match = /^0\.(\d+)\.(\d+)$/.exec(version ?? '');
  const sequence = Number(match?.[2]);
  return Number(match?.[1]) === build && Number.isSafeInteger(sequence)
    ? sequence
    : 0;
}

// High-water marks are shared across live bundle swaps. A native build gets
// its own editor sequence space, while native versions span the whole channel.
function highWater(key: string, candidate = 0) {
  const previous = Number(localStorage.getItem(key) ?? '0');
  if (!Number.isSafeInteger(previous) || previous < 0)
    throw new Error('The saved update history is unreadable.');
  if (candidate > previous) {
    localStorage.setItem(key, String(candidate));
    return candidate;
  }
  return previous;
}

export function createMobileUpdates(
  fetchFeed: typeof fetch,
  openPreviewUrl?: (url: string) => Promise<void>,
  config: Config = {
    feedUrl: BUILD_CONFIG.mobileUpdateFeedUrl,
    privateReleasesUrl: BUILD_CONFIG.mobilePrivateReleasesUrl,
    publicKey: BUILD_CONFIG.mobileUpdatePublicKey,
    channel: BUILD_CONFIG.mobileUpdateChannel,
    appId: BUILD_CONFIG.mobileUpdateAppId,
    nativeBuild: BUILD_CONFIG.mobileUpdateNativeBuild,
    sequence: BUILD_CONFIG.mobileUpdateSequence,
  }
): MobileUpdates {
  const privateReleasesUrl =
    config.channel === 'preview' ? config.privateReleasesUrl : undefined;
  const enabled = Boolean(
    config.publicKey &&
    config.feedUrl &&
    config.nativeBuild > 0 &&
    ['preview', 'stable'].includes(config.channel)
  );
  let state: MobileUpdateState = { phase: enabled ? 'idle' : 'disabled' };
  const listeners = new Set<() => void>();
  let active: Promise<void> | undefined;
  let ready = false;
  let lastChecked = 0;
  let offered: MobileUpdateFeed | undefined;
  let runtimeKey = '';
  let cachedInstallation:
    | {
        platform: string;
        info: Awaited<ReturnType<typeof App.getInfo>>;
        build: number;
      }
    | undefined;

  function publish(next: MobileUpdateState) {
    state = next;
    listeners.forEach(listener => listener());
  }

  function run(operation: () => Promise<void>, error: string) {
    if (state.phase === 'disabled') return Promise.resolve();
    if (!active) {
      active = Promise.resolve()
        .then(operation)
        .catch(() => publish({ ...state, phase: 'error', error }))
        .finally(() => {
          active = undefined;
        });
    }
    return active;
  }

  async function readFeed() {
    const url = new URL(config.feedUrl);
    if (url.protocol !== 'https:' || url.username || url.password)
      throw new Error('Invalid update feed URL.');
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), 15_000);
    try {
      const response = await fetchFeed(url, {
        signal: abort.signal,
        cache: 'no-store',
        credentials: 'omit',
        redirect: 'error',
        referrerPolicy: 'no-referrer',
      });
      if (!response.ok) throw new Error('Update feed unavailable.');
      return await verifyMobileUpdateFeed(
        await response.json(),
        config.publicKey
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async function readInstallation() {
    if (cachedInstallation) {
      return cachedInstallation;
    }
    const platform = Capacitor.getPlatform();
    const [info, { bundle }] = await Promise.all([
      App.getInfo(),
      CapacitorUpdater.current(),
    ]);
    const build = Number(info.build);
    const compatibleInstall =
      config.channel === 'stable'
        ? info.id === 'app.nota.pro' &&
          (platform === 'android' || platform === 'ios')
        : platform === 'android' && info.id === 'app.nota.pro.beta';
    if (
      !compatibleInstall ||
      info.id !== config.appId ||
      build !== config.nativeBuild
    ) {
      publish({ phase: 'disabled' });
      return;
    }
    // A live archive must identify the same native build and sequence as its
    // compiled assets. Withhold readiness on mismatch so the SDK rolls back.
    const expectedVersion = `0.${build}.${config.sequence}`;
    if (
      config.sequence === 0
        ? bundle.id !== 'builtin'
        : bundle.version !== expectedVersion || bundle.id === 'builtin'
    ) {
      publish({
        phase: 'error',
        error: 'This editor is incompatible with the installed app.',
      });
      return;
    }
    cachedInstallation = { platform, info, build };
    return cachedInstallation;
  }

  const check = () =>
    run(async () => {
      if (privateReleasesUrl) return;
      lastChecked = Date.now();
      offered = undefined;
      publish({
        ...state,
        phase: 'checking',
        error: undefined,
        availableEditor: undefined,
        nativeVersion: undefined,
      });
      const installation = await readInstallation();
      if (!installation) return;
      const { platform, info, build } = installation;
      const channelKey = `nota:updates:v1:${platform}:${info.id}:${config.channel}`;
      runtimeKey = `${channelKey}:${build}`;
      const next = await CapacitorUpdater.getNextBundle();
      const editorSequence = config.sequence;
      const pending = sequenceOf(next?.version, build);
      // The SDK clears this record on read. Persist it before any further I/O.
      const failed = await CapacitorUpdater.getFailedUpdate();
      const failedEditor = highWater(
        `${runtimeKey}:failed`,
        sequenceOf(failed?.bundle?.version, build)
      );
      const scheduled = highWater(
        `${runtimeKey}:scheduled`,
        Math.max(pending, editorSequence, failedEditor)
      );
      const seenNative = highWater(`${channelKey}:native`, build);
      publish({
        ...state,
        appVersion: info.version,
        build,
        editorSequence,
        stagedEditor:
          pending > Math.max(editorSequence, failedEditor)
            ? pending
            : undefined,
        failedEditor: failedEditor > editorSequence ? failedEditor : undefined,
      });
      const feed = await readFeed();
      if (
        feed.appId !== info.id ||
        feed.platform !== platform ||
        feed.channel !== config.channel
      )
        throw new Error('Update belongs to another installation.');
      if (feed.native.build < seenNative)
        throw new Error('Stale native release.');
      highWater(`${channelKey}:native`, feed.native.build);
      const live = feed.live?.nativeBuild === build ? feed.live : undefined;
      const seenEditor = highWater(`${runtimeKey}:seen`, live?.sequence);
      offered = feed;
      publish({
        ...state,
        phase: 'checked',
        availableEditor:
          live && live.sequence === seenEditor && live.sequence > scheduled
            ? live.sequence
            : undefined,
        nativeVersion:
          feed.native.build > build ? feed.native.version : undefined,
        nativeTarget:
          feed.channel === 'preview'
            ? 'apk'
            : feed.platform === 'ios'
              ? 'apple'
              : 'play',
      });
    }, 'Couldn’t check for updates. Please try again.');

  async function checkInBackground() {
    await check();
    if (
      config.channel === 'stable' &&
      state.phase === 'checked' &&
      state.availableEditor
    ) {
      await updates.download();
    }
  }

  const updates: MobileUpdates = {
    snapshot: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    workspaceReady() {
      if (!enabled || ready) return;
      ready = true;
      void (async () => {
        const installation = await readInstallation();
        if (!installation) return;
        await CapacitorUpdater.notifyAppReady();
        // Private APKs use the tester's browser session, never a background fetch.
        if (privateReleasesUrl) {
          publish({
            phase: 'idle',
            nativeTarget: 'github',
            appVersion: installation.info.version,
            build: installation.build,
          });
          return;
        }
        checkInBackground().catch(console.error);
        document.addEventListener('visibilitychange', () => {
          if (
            document.visibilityState === 'visible' &&
            Date.now() - lastChecked >= foregroundInterval
          )
            checkInBackground().catch(console.error);
        });
      })().catch(() => {
        ready = false;
        publish({
          ...state,
          phase: 'error',
          error: 'Couldn’t confirm that this editor is ready.',
        });
      });
    },
    check,
    download: () =>
      run(async () => {
        const live = offered?.live;
        if (
          !live ||
          !state.availableEditor ||
          live.sequence !== state.availableEditor
        )
          return;
        if (
          live.sequence < highWater(`${runtimeKey}:seen`) ||
          live.sequence <= highWater(`${runtimeKey}:scheduled`)
        ) {
          offered = undefined;
          publish({
            ...state,
            availableEditor: undefined,
            nativeVersion: undefined,
            phase: 'idle',
          });
          return;
        }
        publish({ ...state, phase: 'downloading', error: undefined });
        const version = `0.${live.nativeBuild}.${live.sequence}`;
        const bundle = await CapacitorUpdater.download({
          url: live.url,
          checksum: live.checksum,
          sessionKey: live.sessionKey,
          version,
        });
        if (
          !bundle.id ||
          bundle.id === 'builtin' ||
          bundle.version !== version ||
          (bundle.status !== 'pending' && bundle.status !== 'success')
        )
          throw new Error('Editor update download failed.');
        await CapacitorUpdater.next({ id: bundle.id });
        highWater(`${runtimeKey}:scheduled`, live.sequence);
        publish({
          ...state,
          phase: 'checked',
          availableEditor: undefined,
          stagedEditor: live.sequence,
        });
      }, 'Couldn’t prepare this editor update. Your current editor is still available.'),
    openNativeUpdate: () =>
      run(async () => {
        if (privateReleasesUrl && state.nativeTarget === 'github') {
          if (!openPreviewUrl) throw new Error('Browser unavailable.');
          await openPreviewUrl(privateReleasesUrl);
          publish({ ...state, phase: 'idle', error: undefined });
          return;
        }
        if (!state.nativeVersion || !offered) return;
        if (config.channel === 'preview') {
          const url = new URL(offered.native.url);
          if (
            !openPreviewUrl ||
            url.protocol !== 'https:' ||
            url.username ||
            url.password ||
            !url.pathname.endsWith('.apk')
          )
            throw new Error('Invalid APK download.');
          await openPreviewUrl(url.href);
        } else if (offered.platform === 'ios') {
          const appId = /\/id(\d+)\/?$/.exec(
            new URL(offered.native.url).pathname
          )?.[1];
          if (!appId) throw new Error('Invalid App Store listing.');
          await CapacitorUpdater.openAppStore({ appId });
        } else {
          await CapacitorUpdater.openAppStore();
        }
      }, 'Couldn’t open the app update. Please try again.'),
  };
  return updates;
}
