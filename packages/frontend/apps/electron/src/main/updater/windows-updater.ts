import path from 'node:path';

import { NsisUpdater } from 'electron-updater';
import { DownloadedUpdateHelper } from 'electron-updater/out/DownloadedUpdateHelper';

import { buildType } from '../config';

export class WindowsUpdater extends NsisUpdater {
  // NSIS caches installer.exe under LOCALAPPDATA using the lowercase
  // extraMetadata.name from make-nsis, separately for each channel.
  protected override downloadedUpdateHelper: DownloadedUpdateHelper =
    new DownloadedUpdateHelper(
      path.join(
        this.app.baseCachePath,
        buildType === 'stable' ? 'nota-updater' : `nota-${buildType}-updater`
      )
    );
}
