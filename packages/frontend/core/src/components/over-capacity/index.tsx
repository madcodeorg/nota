import { notify } from '@nota/component';
import { NotaSyncService } from '@nota/core/modules/nota-sync';
import { WorkspacePermissionService } from '@nota/core/modules/permissions';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { getNotaSyncWorkspaceBlobMode } from '@nota/core/modules/workspace-engine/impls/nota-sync';
import { useLiveData, useService } from '@nota/infra';
import type { BlobSyncState } from '@nota/nbstore';
import { useEffect, useEffectEvent } from 'react';

export const OverCapacityNotification = () => {
  const currentWorkspace = useService(WorkspaceService).workspace;
  const sync = useService(NotaSyncService);
  const permissionService = useService(WorkspacePermissionService);
  const isOwner = useLiveData(permissionService.permission.isOwner$);
  useEffect(() => {
    // revalidate permission
    permissionService.permission.revalidate();
  }, [permissionService]);

  const warnFull = useEffectEvent(() => {
    if (
      currentWorkspace.flavour === 'nota-sync' &&
      getNotaSyncWorkspaceBlobMode(currentWorkspace.id) === 'nota-s3'
    ) {
      notify.warning({
        title: 'Nota Cloud storage is full',
        message:
          'Files stay on this device. Contact hello@madcode.ai for help.',
      });
      return;
    }
    notify.warning({
      title: 'Workspace storage is full',
      message: isOwner
        ? 'Free up space to resume file uploads. Nota will retry automatically.'
        : 'Ask the workspace owner to free up space. Nota will retry automatically.',
    });
  });

  useEffect(() => {
    let previous: BlobSyncState | undefined;
    const subscription = currentWorkspace.engine.blob.state$.subscribe(
      (state: BlobSyncState) => {
        if (state.overCapacity && !previous?.overCapacity) warnFull();
        if (
          state.overSize > (previous?.overSize ?? 0) &&
          currentWorkspace.flavour === 'nota-sync' &&
          getNotaSyncWorkspaceBlobMode(currentWorkspace.id) === 'nota-s3'
        ) {
          const limit = sync.quota$.value?.maxBlobBytes;
          notify.warning({
            title: 'File too large to sync',
            message: limit
              ? `Saved on this device. Nota Cloud allows ${limit / 1024 ** 2} MB per file after encryption.`
              : 'Saved on this device. This file exceeds your Nota Cloud limit.',
          });
        }
        previous = state;
      }
    );
    return () => subscription.unsubscribe();
  }, [currentWorkspace, sync]);

  return null;
};
