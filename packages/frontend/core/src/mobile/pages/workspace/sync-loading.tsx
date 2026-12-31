import { Loading, SafeArea } from '@nota/component';
import { Button } from '@nota/component/ui/button';
import {
  RouteLogic,
  useNavigateHelper,
} from '@nota/core/components/hooks/use-navigate-helper';
import { GlobalDialogService } from '@nota/core/modules/dialogs';
import { NotaSyncService } from '@nota/core/modules/nota-sync';
import { WorkspacesService } from '@nota/core/modules/workspace';
import { useLiveData, useService } from '@nota/infra';
import { useEffect, useState } from 'react';

export function SyncLoading({
  state = 'loading',
}: {
  state?: 'loading' | 'retrying' | 'storage-error';
}) {
  const [delayed, setDelayed] = useState(false);
  const sync = useService(NotaSyncService);
  const dialogs = useService(GlobalDialogService);
  const workspaces = useLiveData(
    useService(WorkspacesService).list.workspaces$
  );
  const local = workspaces.find(workspace => workspace.flavour === 'local');
  const { jumpToPage } = useNavigateHelper();

  useEffect(() => {
    const timer = setTimeout(() => setDelayed(true), 15000);
    return () => clearTimeout(timer);
  }, []);

  return (
    <SafeArea
      top
      bottom
      style={{
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 16,
        height: '100dvh',
        background: 'var(--affine-background-primary-color)',
        color: 'var(--affine-text-primary-color)',
      }}
    >
      <Loading size={28} />
      <span role="status">
        {state === 'storage-error'
          ? 'Couldn’t open notes on this device.'
          : state === 'retrying'
            ? 'Sync interrupted. Retrying…'
            : 'Syncing your notes…'}
      </span>
      {(delayed || state !== 'loading') && (
        <>
          <Button onClick={() => document.location.reload()}>Try again</Button>
          <Button
            variant="plain"
            onClick={() => {
              if (local) {
                sync.pendingWorkspaceOpen$.next(false);
                jumpToPage(local.id, 'home', RouteLogic.REPLACE);
              } else {
                dialogs.open('create-workspace', {}, result => {
                  if (result) sync.pendingWorkspaceOpen$.next(false);
                });
              }
            }}
          >
            {local ? 'Open local workspace' : 'Create workspace'}
          </Button>
        </>
      )}
    </SafeArea>
  );
}
