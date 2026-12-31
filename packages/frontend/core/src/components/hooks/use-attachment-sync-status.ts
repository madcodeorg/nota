import type { Workspace } from '@nota/core/modules/workspace';
import { LiveData, useLiveData } from '@nota/infra';
import type { BlobSyncState } from '@nota/nbstore';
import { useMemo } from 'react';

function attachmentSyncStatus(state?: BlobSyncState | null) {
  if (!state) return null;
  if (state.overCapacity) {
    return {
      label: 'Storage full',
      message:
        'Files stay on this device and retry automatically when space is available.',
      warning: true,
    };
  }
  if (state.overSize) {
    return {
      label: 'File size limit',
      message:
        state.overSize === 1
          ? 'One file is too large to sync and stays on this device.'
          : `${state.overSize} files are too large to sync and stay on this device.`,
      warning: true,
    };
  }
  // On-demand download failures belong to the affected file. They may
  // outlive the note that requested it, with no outstanding upload to retry.
  if (state.error && state.pendingUpload) {
    return {
      label: 'File sync failed',
      message: 'Some files couldn’t sync. Check your connection and retry.',
      warning: true,
    };
  }
  if (BUILD_CONFIG.isMobileEdition) return null;
  if (state.uploading || state.downloading) {
    return {
      label: 'Syncing files…',
      message: 'Syncing files…',
      warning: false,
    };
  }
  if (state.pendingUpload) {
    return {
      label: 'Files pending',
      message: 'Files are waiting to upload.',
      warning: false,
    };
  }
  return null;
}

export function useAttachmentSyncStatus(workspace?: Workspace | null) {
  const files =
    workspace?.flavour === 'local'
      ? null
      : workspace?.engine?.client?.blobFrontend;
  const state = useLiveData(
    useMemo(() => (files ? LiveData.from(files.state$, null) : null), [files])
  );
  return attachmentSyncStatus(state);
}
