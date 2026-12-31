import { SettingRow } from '@nota/component/setting-components';
import { Button } from '@nota/component/ui/button';
import { useAttachmentSyncStatus } from '@nota/core/components/hooks/use-attachment-sync-status';
import { useNavigateHelper } from '@nota/core/components/hooks/use-navigate-helper';
import {
  type NotaAccountActions,
  NotaAccountPanel,
} from '@nota/core/components/sign-in/nota-account';
import { GoogleAuthService } from '@nota/core/modules/google-auth';
import {
  type NotaSyncBlobStorageMode,
  NotaSyncService,
} from '@nota/core/modules/nota-sync';
import {
  type Workspace,
  type WorkspaceMetadata,
  WorkspaceService,
} from '@nota/core/modules/workspace';
import { WorkspaceTransformService } from '@nota/core/modules/workspace/services/transform';
import {
  getDefaultNotaSyncBlobMode,
  getNotaSyncWorkspaceBlobMode,
  getNotaSyncWorkspaceOwner,
  isNotaSyncWorkspacePaused,
  NOTA_SYNC_WORKSPACE_CHANGED_CHANNEL,
  setDefaultNotaSyncBlobMode,
  setNotaSyncWorkspacePaused,
} from '@nota/core/modules/workspace-engine/impls/nota-sync';
import { useLiveData, useService, useServiceOptional } from '@nota/infra';
import { useEffect, useState } from 'react';

import * as styles from './storage.css';

type StoragePanelProps = {
  embedded?: boolean;
  onConnected?: (metadata: WorkspaceMetadata) => void | Promise<void>;
};

export const NotaSyncStoragePanel = ({
  onConnected,
  embedded = false,
}: StoragePanelProps) => {
  const workspace =
    useServiceOptional(WorkspaceService)?.workspace ?? window.currentWorkspace;
  const user = useLiveData(useService(NotaSyncService).user$);

  return (
    <>
      {!embedded && user ? (
        <SettingRow name="Nota Cloud" desc={user.email} />
      ) : null}
      <NotaAccountPanel key={workspace?.id} onConnected={onConnected}>
        {actions =>
          workspace && (
            <WorkspaceSyncControls
              {...actions}
              workspace={workspace}
              onConnected={onConnected}
            />
          )
        }
      </NotaAccountPanel>
    </>
  );
};

function WorkspaceSyncControls({
  workspace,
  onConnected,
  busy,
  run,
  activateSync,
  advanced,
  addAndSync,
}: NotaAccountActions &
  Pick<StoragePanelProps, 'onConnected'> & { workspace: Workspace }) {
  const notaSync = useService(NotaSyncService);
  const transform = useService(WorkspaceTransformService);
  const google = useService(GoogleAuthService);
  const driveAccount = useLiveData(google.session.userInfo$);
  const driveAvailable = !!driveAccount || google.configured;
  const { jumpToPage } = useNavigateHelper();

  const user = useLiveData(notaSync.user$);
  const [blobMode, setBlobMode] = useState<NotaSyncBlobStorageMode>(() =>
    getDefaultNotaSyncBlobMode()
  );
  const [paused, setPaused] = useState(() =>
    isNotaSyncWorkspacePaused(workspace.id)
  );
  const isNotaSyncWorkspace = workspace.flavour === 'nota-sync';
  const remote = useLiveData(notaSync.remoteWorkspaces$);
  const owner = getNotaSyncWorkspaceOwner(workspace.id);
  const ownerMatches = !owner || user?.id === owner;
  const workspaceBlobMode = getNotaSyncWorkspaceBlobMode(workspace.id);
  const files = useAttachmentSyncStatus(workspace);

  useEffect(() => {
    if (typeof BroadcastChannel === 'undefined') return;
    const channel = new BroadcastChannel(NOTA_SYNC_WORKSPACE_CHANGED_CHANNEL);
    const update = () => setPaused(isNotaSyncWorkspacePaused(workspace.id));
    channel.addEventListener('message', update);
    return () => channel.close();
  }, [workspace.id]);

  const handleEnableSync = () =>
    run(async isCurrent => {
      if (blobMode === 'google-drive' && !driveAccount) {
        await google.connect();
        if (!isCurrent()) return;
        if (!google.session.userInfo$.value) {
          throw new Error('Connect Google Drive before syncing attachments.');
        }
      }
      setDefaultNotaSyncBlobMode(blobMode);
      if (blobMode !== 'google-drive' && !remote.length) {
        return activateSync(isCurrent);
      }
      const metadata = await transform.transformLocalToCloud(
        workspace,
        null,
        'nota-sync',
        !remote.length && user ? { firstForAccount: user.id } : undefined
      );
      if (!isCurrent()) return;
      await onConnected?.(metadata);
      if (!isCurrent()) return;
      jumpToPage(metadata.id, 'home');
    });

  const handleKeepLocalCopy = () =>
    run(async isCurrent => {
      const metadata = await transform.transformNotaSyncToLocal(workspace);
      if (!isCurrent()) return;
      jumpToPage(metadata.id, 'home');
    });

  return (
    <>
      {workspace.flavour === 'local' &&
      (advanced || (!remote.length && !addAndSync)) ? (
        <SettingRow
          name="Cloud copy"
          desc={
            blobMode === 'google-drive' && driveAccount
              ? `Encrypted files go to Google Drive for ${driveAccount.email}.`
              : 'Sync a copy across devices. The original stays here.'
          }
        >
          <div className={styles.row}>
            {advanced || blobMode === 'google-drive' ? (
              <select
                aria-label="Attachment storage"
                value={blobMode}
                onChange={e => {
                  const next = e.target.value as NotaSyncBlobStorageMode;
                  setBlobMode(next);
                  setDefaultNotaSyncBlobMode(next);
                }}
                className={styles.select}
              >
                <option value="nota-s3">Nota Cloud (1 GB)</option>
                <option value="google-drive" disabled={!driveAvailable}>
                  {driveAvailable
                    ? 'Google Drive (encrypted)'
                    : 'Google Drive (unavailable in this build)'}
                </option>
              </select>
            ) : null}
            <Button
              variant="primary"
              disabled={
                busy || (blobMode === 'google-drive' && !driveAvailable)
              }
              onClick={handleEnableSync}
            >
              Sync this workspace
            </Button>
          </div>
        </SettingRow>
      ) : null}

      {isNotaSyncWorkspace ? (
        <>
          <SettingRow
            name="Workspace sync"
            desc={
              paused
                ? 'Paused on this device. You can still edit offline.'
                : !ownerMatches
                  ? 'This workspace belongs to a different Nota Cloud account.'
                  : (files?.message ??
                    (workspaceBlobMode === 'google-drive'
                      ? 'Notes sync across devices. Files are in Google Drive.'
                      : workspaceBlobMode === 'none'
                        ? 'Notes sync across devices. Files stay on this device.'
                        : 'Notes and files sync automatically across devices on this account.'))
            }
          >
            <div className={styles.row}>
              {paused ? (
                <Button
                  variant="primary"
                  disabled={busy || !ownerMatches}
                  onClick={() =>
                    run(async isCurrent => {
                      setNotaSyncWorkspacePaused(workspace.id, false);
                      if (isCurrent()) setPaused(false);
                    })
                  }
                >
                  Resume sync
                </Button>
              ) : advanced ? (
                <Button
                  disabled={busy}
                  onClick={() =>
                    run(async isCurrent => {
                      setNotaSyncWorkspacePaused(workspace.id, true);
                      await workspace.engine.client?.setNotaSyncCredentials({
                        accessToken: null,
                        workspaceKey: null,
                      });
                      if (isCurrent()) setPaused(true);
                    })
                  }
                >
                  Pause sync
                </Button>
              ) : null}
            </div>
          </SettingRow>

          {advanced ? (
            <SettingRow
              name="Offline backup"
              desc="Creates a separate workspace that stays on this device."
            >
              <Button disabled={busy} onClick={handleKeepLocalCopy}>
                Keep a local copy
              </Button>
            </SettingRow>
          ) : null}
        </>
      ) : null}
    </>
  );
}
