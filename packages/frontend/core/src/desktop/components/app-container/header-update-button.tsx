import { DownloadIcon, ResetIcon } from '@blocksuite/icons/rc';
import { useAppUpdater } from '@nota/core/components/hooks/use-app-updater';
import { Suspense } from 'react';

import * as styles from './header-update-button.css';

const UpdateButton = () => {
  const {
    updateAvailable,
    updateReady,
    downloadProgress,
    isDownloading,
    downloadUpdate,
    quitAndInstall,
    appQuitting,
  } = useAppUpdater();

  if (updateReady) {
    return (
      <button
        type="button"
        className={styles.button}
        data-ready
        data-testid="header-update-button"
        title={`Nota ${updateReady.version} is ready to install`}
        disabled={appQuitting}
        onClick={quitAndInstall}
      >
        <ResetIcon className={styles.icon} />
        {appQuitting ? 'Restarting...' : 'Restart to update'}
      </button>
    );
  }

  if (!updateAvailable) return null;

  const downloading =
    Boolean(isDownloading) ||
    (downloadProgress !== null && downloadProgress > 0);
  if (downloading) {
    const pct = Math.max(0, Math.round(downloadProgress ?? 0));
    return (
      <button
        type="button"
        className={styles.button}
        data-testid="header-update-button"
        disabled
      >
        <span className={styles.progress} aria-hidden>
          <span className={styles.progressFill} style={{ width: `${pct}%` }} />
        </span>
        {pct > 0 ? `Downloading ${pct}%` : 'Downloading...'}
      </button>
    );
  }

  return (
    <button
      type="button"
      className={styles.button}
      data-testid="header-update-button"
      title={
        updateAvailable.allowAutoUpdate
          ? `Download Nota ${updateAvailable.version}`
          : `Open downloads for Nota ${updateAvailable.version} to install manually`
      }
      onClick={downloadUpdate}
    >
      <DownloadIcon className={styles.icon} />
      Update to {updateAvailable.version}
    </button>
  );
};

/** Shows in the top header once the updater finds a new version. */
export const HeaderUpdateButton = () => {
  if (!BUILD_CONFIG.isElectron) return null;
  // The updater reads the current version asynchronously; never let that
  // suspend the whole header.
  return (
    <Suspense fallback={null}>
      <UpdateButton />
    </Suspense>
  );
};
