import { Button } from '@nota/component';
import { SettingRow, SettingWrapper } from '@nota/component/setting-components';
import { useAppUpdater } from '@nota/core/components/hooks/use-app-updater';
import { useState } from 'react';

export const UpdateSettings = () => {
  const {
    checkForUpdates,
    checkingForUpdates,
    updateAvailable,
    updateReady,
    downloadUpdate,
    downloadProgress,
    isDownloading,
    quitAndInstall,
  } = useAppUpdater();
  const [message, setMessage] = useState('');
  const available = updateAvailable;

  const onCheck = () => {
    setMessage('');
    checkForUpdates()
      .then(result => {
        if (result === null || result === undefined) {
          setMessage('Could not check for updates. Try again later.');
        } else if (result === false) {
          setMessage('Nota is up to date.');
        }
      })
      .catch(() => setMessage('Could not check for updates. Try again later.'));
  };

  const downloading =
    !updateReady &&
    (Boolean(isDownloading) ||
      (downloadProgress !== null && downloadProgress > 0));
  const pct = Math.max(0, Math.round(downloadProgress ?? 0));

  return (
    <SettingWrapper title="Updates">
      <SettingRow
        name="Automatic updates"
        desc="Checks at startup and every 30 minutes. Downloaded updates install on restart."
      />
      <SettingRow
        name={
          updateReady
            ? `Version ${updateReady.version} is ready`
            : available
              ? `Version ${available.version} is available`
              : 'Check now'
        }
        desc={
          available && !available.allowAutoUpdate
            ? 'Update using your package manager or the Store, or replace the portable app.'
            : downloading
              ? pct > 0
                ? `Downloading... ${pct}%`
                : 'Downloading...'
              : message
        }
      >
        {updateReady ? (
          <Button variant="primary" onClick={quitAndInstall}>
            Restart to update
          </Button>
        ) : available ? (
          <Button
            variant="primary"
            onClick={downloadUpdate}
            disabled={downloading}
          >
            {available.allowAutoUpdate ? 'Download' : 'Open update downloads'}
          </Button>
        ) : (
          <Button onClick={onCheck} disabled={checkingForUpdates}>
            {checkingForUpdates ? 'Checking...' : 'Check for updates'}
          </Button>
        )}
      </SettingRow>
    </SettingWrapper>
  );
};
