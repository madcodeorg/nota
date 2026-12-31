import { Button, notify } from '@nota/component';
import { useNavigateHelper } from '@nota/core/components/hooks/use-navigate-helper';
import { GoogleAuthService } from '@nota/core/modules/google-auth';
import {
  WorkspaceService,
  WorkspacesService,
} from '@nota/core/modules/workspace';
import { WorkspaceTransformService } from '@nota/core/modules/workspace/services/transform';
import {
  getGoogleDriveWorkspaceOwner,
  isGoogleDriveWorkspaceSyncPaused,
  setGoogleDriveWorkspaceSyncPaused,
} from '@nota/core/modules/workspace-engine/impls/google-drive';
import { useLiveData, useService, useServiceOptional } from '@nota/infra';
import { useEffect, useState } from 'react';

import { SettingGroup } from '../group';
import { RowLayout } from '../row.layout';
import * as styles from '../style.css';

export const GoogleDriveSettingGroup = ({
  accountOnly = false,
}: {
  accountOnly?: boolean;
}) => {
  const googleAuth = useService(GoogleAuthService);
  const workspacesService = useService(WorkspacesService);
  const workspace = useServiceOptional(WorkspaceService)?.workspace;
  const transform = useService(WorkspaceTransformService);
  const { jumpToPage } = useNavigateHelper();

  const status = useLiveData(googleAuth.session.status$);
  const user = useLiveData(googleAuth.session.userInfo$);
  const [busy, setBusy] = useState(false);
  const [paused, setPaused] = useState(() =>
    workspace ? isGoogleDriveWorkspaceSyncPaused(workspace.id) : false
  );

  useEffect(() => {
    if (!workspace) return;
    setPaused(isGoogleDriveWorkspaceSyncPaused(workspace.id));
    const channel = new BroadcastChannel('nota-google-drive-workspace-changed');
    const onMessage = () => {
      setPaused(isGoogleDriveWorkspaceSyncPaused(workspace.id));
    };
    channel.addEventListener('message', onMessage);
    return () => {
      channel.removeEventListener('message', onMessage);
      channel.close();
    };
  }, [workspace]);

  const owner = workspace ? getGoogleDriveWorkspaceOwner(workspace.id) : null;
  const isDrive = workspace?.flavour === 'google-drive';
  const matchingAccount = Boolean(user?.sub && owner && user.sub === owner);

  const handleConnect = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await googleAuth.connect();
      workspacesService.list.revalidate();
    } catch (error) {
      notify.error({
        title: 'Google Drive sign-in failed',
        message:
          error instanceof Error ? error.message : 'Your local data is safe.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await googleAuth.disconnect();
    } catch (error) {
      notify.error({
        title: 'Failed to disconnect Google Drive',
        message:
          error instanceof Error ? error.message : 'Please try again later.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleSyncWorkspace = async () => {
    if (!workspace || busy) return;
    setBusy(true);
    try {
      if (status !== 'connected') {
        await googleAuth.connect();
      }
      if (isDrive) {
        if (!owner || googleAuth.session.userInfo$.value?.sub !== owner) {
          throw new Error(
            'Reconnect the Google account that owns this workspace. Local content remains available.'
          );
        }
        setGoogleDriveWorkspaceSyncPaused(workspace.id, false);
        setPaused(false);
        workspacesService.list.revalidate();
      } else {
        const metadata = await transform.transformLocalToCloud(
          workspace,
          null,
          'google-drive'
        );
        workspacesService.list.revalidate();
        notify.success({
          title: 'Google Drive sync enabled',
          message: 'A synced copy is now ready across your devices.',
        });
        jumpToPage(metadata.id, 'home');
      }
    } catch (error) {
      notify.error({
        title: 'Could not enable Google Drive sync',
        message:
          error instanceof Error
            ? error.message
            : 'Your local workspace was kept unchanged.',
      });
    } finally {
      setBusy(false);
    }
  };

  const handleTogglePause = () => {
    if (!workspace) return;
    const nextPaused = !paused;
    setGoogleDriveWorkspaceSyncPaused(workspace.id, nextPaused);
    setPaused(nextPaused);
  };

  const workspaceSyncLabel = !workspace
    ? 'No workspace'
    : !isDrive
      ? 'Local only'
      : !matchingAccount
        ? 'Account mismatch (saved locally)'
        : paused
          ? 'Paused · Saved locally'
          : 'Synced to Google Drive';

  return (
    <SettingGroup title={accountOnly ? 'Google Drive' : 'Google Drive Sync'}>
      <RowLayout
        label={
          <>
            <span>Account</span>
            <span className={styles.baseSettingItemSubtitle}>
              {status === 'connected' && user
                ? user.email
                : googleAuth.configured
                  ? 'Not connected'
                  : 'Unavailable in this build'}
            </span>
          </>
        }
      >
        {status === 'connected' ? (
          <Button
            size="default"
            disabled={busy}
            onClick={() => {
              handleDisconnect().catch(() => undefined);
            }}
            aria-label="Disconnect Google Drive"
            data-testid="mobile-google-disconnect"
          >
            Disconnect
          </Button>
        ) : (
          <Button
            size="default"
            variant="primary"
            loading={busy || status === 'connecting'}
            disabled={!googleAuth.configured || status === 'connecting'}
            aria-label="Connect Google Drive"
            onClick={() => {
              handleConnect().catch(() => undefined);
            }}
            data-testid="mobile-google-connect"
          >
            {status === 'connecting' ? 'Connecting...' : 'Connect'}
          </Button>
        )}
      </RowLayout>

      {!accountOnly && workspace ? (
        <RowLayout
          label={
            <>
              <span>Workspace sync</span>
              <span className={styles.baseSettingItemSubtitle}>
                {workspaceSyncLabel}
              </span>
            </>
          }
        >
          {!isDrive || paused || !matchingAccount ? (
            <Button
              size="default"
              loading={busy}
              onClick={() => {
                handleSyncWorkspace().catch(() => undefined);
              }}
              data-testid="mobile-workspace-sync-drive"
            >
              {isDrive ? 'Resume sync' : 'Sync to Drive'}
            </Button>
          ) : (
            <Button
              size="default"
              onClick={handleTogglePause}
              data-testid="mobile-workspace-pause-drive"
            >
              Pause sync
            </Button>
          )}
        </RowLayout>
      ) : null}

      <RowLayout label="Drive workspaces">
        <Button
          size="default"
          onClick={() => workspacesService.list.revalidate()}
          data-testid="mobile-refresh-drive-workspaces"
        >
          Refresh
        </Button>
      </RowLayout>
    </SettingGroup>
  );
};
