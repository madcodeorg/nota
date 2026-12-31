import './smoke-early';

import path from 'node:path';

import { app, nativeImage, protocol } from 'electron';

import { resourcesPath } from '../shared/utils';
import { startAiBackendSafely } from './ai-backend';
import { createApplicationMenu } from './application-menu/create';
import { startLoopbackServer } from './auth/loopback-server';
import { buildType, isDev, overrideSession, startHidden } from './config';
import { persistentConfig } from './config-storage/persist';
import { setupDeepLink } from './deep-link';
import { registerEvents } from './events';
import { registerHandlers } from './handlers';
import { ensureHelperProcess } from './helper-process';
import { logger } from './logger';
import { registerProtocol } from './protocol';
import { setupQuickCapture } from './quick-capture';
import { setupAppleSpeechBridge } from './recording/apple-speech-bridge';
import { setupRecordingFeature } from './recording/feature';
import { registerSecurityRestrictions } from './security-restrictions';
import { setupSmokeTest } from './smoke-test';
import { setupTrayState } from './tray';
import { registerUpdater } from './updater';
import { launch, setupActivation } from './windows-manager/launcher';
import { setupMeetingPopup } from './windows-manager/popup';
import { launchStage } from './windows-manager/stage';
import { WorkerManager } from './worker/pool';

app.enableSandbox();
setupSmokeTest();

if (isDev) {
  // In electron the dev server will be resolved to 0.0.0.0, but it
  // might be blocked by electron.
  // See https://github.com/webpack/webpack-dev-server/pull/384
  app.commandLine.appendSwitch('host-resolver-rules', 'MAP 0.0.0.0 127.0.0.1');
}
// https://github.com/electron/electron/issues/43556
// // `CalculateNativeWinOcclusion` - Disable native window occlusion tracker (https://groups.google.com/a/chromium.org/g/embedder-dev/c/ZF3uHHyWLKw/m/VDN2hDXMAAAJ)
const disabledFeatures = [
  'PlzDedicatedWorker',
  'CalculateNativeWinOcclusion',
  // Disable Chrome autofill and password save prompts
  'AutofillServerCommunication',
  'AutofillProfileCleanup',
  'AutofillAddressProfileSavePrompt',
  'AutofillPaymentCards',
  'AutofillEnableAccountWalletStorage',
  'SavePasswordBubble',
].join(',');
app.commandLine.appendSwitch('disable-features', disabledFeatures);
app.commandLine.appendSwitch('disable-blink-features', 'Autofill');

// Following features are enabled from the runtime:
// `DocumentPolicyIncludeJSCallStacksInCrashReports` - https://www.electronjs.org/docs/latest/api/web-frame-main#framecollectjavascriptcallstack-experimental
// `EarlyEstablishGpuChannel` - Refs https://issues.chromium.org/issues/40208065
// `EstablishGpuChannelAsync` - Refs https://issues.chromium.org/issues/40208065
const enabledFeatures = [
  'DocumentPolicyIncludeJSCallStacksInCrashReports',
  'EarlyEstablishGpuChannel',
  'EstablishGpuChannelAsync',
].join(',');
app.commandLine.appendSwitch('enable-features', enabledFeatures);
const enabledBlinkFeatures = ['CSSTextAutoSpace', 'WebCodecs'].join(',');
app.commandLine.appendSwitch('enable-blink-features', enabledBlinkFeatures);
app.commandLine.appendSwitch('force-color-profile', 'srgb');

// use the same data for internal & beta for testing
if (overrideSession) {
  const appName = buildType === 'stable' ? 'Nota' : `Nota-${buildType}`;
  const userDataPath = path.join(app.getPath('appData'), appName);
  app.setPath('userData', userDataPath);
  app.setPath('sessionData', userDataPath);
}

// oxlint-disable-next-line @typescript-eslint/no-var-requires
if (require('electron-squirrel-startup')) app.quit();

if (process.env.SKIP_ONBOARDING) {
  launchStage.value = 'main';
  persistentConfig.set({
    onBoarding: false,
  });
}

/**
 * Prevent multiple instances
 */
const isSingleInstance = app.requestSingleInstanceLock();
if (!isSingleInstance) {
  logger.info(
    'Another instance is running or responding deep link, exiting...'
  );
  app.quit();
  process.exit(0);
}

/**
 * Shut down background process if all windows were closed on non-macOS platforms.
 * On macOS apps stay alive in the dock without needing a hidden BrowserWindow.
 */
app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});

let applicationInitialization: Promise<unknown>;

/**
 * @see https://www.electronjs.org/docs/latest/api/app#event-activate-macos Event: 'activate'
 */
function activate() {
  if (app.isReady()) {
    applicationInitialization
      .then(() => launch())
      .catch(e => console.error('Failed launch:', e));
  }
}

setupActivation(activate);

function setMacDockIcon() {
  if (process.platform !== 'darwin') {
    return;
  }

  const candidates = [
    path.join(resourcesPath, 'icons', `icon_${buildType}_512x512.png`),
    path.join(resourcesPath, 'icons', 'icon.png'),
  ];

  for (const iconPath of candidates) {
    const icon = nativeImage.createFromPath(iconPath);
    if (!icon.isEmpty()) {
      app.dock?.setIcon(icon);
      return;
    }
  }
}

registerSecurityRestrictions();

/**
 * Create app window when background process will be ready
 */
applicationInitialization = app
  .whenReady()
  .then(() => {
    // Start helper, AI backend, and loopback server in parallel as early as
    // possible so helper.js (native SQLite pool) is already warm before window
    // creation and views never wait on cold utility-process boot.
    ensureHelperProcess().catch(error => {
      logger.error('Failed to pre-warm helper process:', error);
    });
    startAiBackendSafely().catch(() => {});
    startLoopbackServer().catch(error => {
      // Nota can still launch when another process owns the loopback port.
      // Google connect will retry binding before opening the browser and fail
      // closed if the trusted callback server is still unavailable.
      logger.error('Google OAuth loopback server is unavailable:', error);
    });
    setMacDockIcon();
  })
  .then(registerProtocol)
  .then(registerHandlers)
  .then(registerEvents)
  .then(() => launch({ hidden: startHidden }))
  .then(() => {
    // Pre-warm the shared nbstore worker in parallel with renderer boot so
    // SQLite reads don't wait for a lazy hidden BrowserWindow spawn.
    WorkerManager.instance.prewarm('nota-shared-worker');
  })
  .then(createApplicationMenu)
  .then(registerUpdater)
  .then(setupTrayState)
  .then(setupQuickCapture)
  .then(setupMeetingPopup)
  .then(() => {
    // Defer native recording dylib dlopen / OS app enumeration and Apple
    // Speech bridge registration off the critical first-paint window so main
    // stays free to serve renderer assets immediately.
    const deferredTimer = setTimeout(() => {
      try {
        setupRecordingFeature();
      } catch (error) {
        logger.error('Deferred recording feature setup failed:', error);
      }
      void setupAppleSpeechBridge().catch(error => {
        logger.error('Deferred Apple Speech bridge setup failed:', error);
      });
    }, 1200);
    deferredTimer.unref?.();
  });

// Disposable smoke-test builds must never take over the installed URL handler.
if (!process.env.NOTA_SMOKE_TEST) {
  setupDeepLink(app, () => applicationInitialization);
}
applicationInitialization.catch(e => console.error('Failed create window:', e));

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'assets',
    privileges: {
      secure: true,
      corsEnabled: true,
      supportFetchAPI: true,
      standard: true,
      stream: true,
      codeCache: true,
    },
  },
]);
