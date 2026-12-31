import { SettingRow } from '@nota/component/setting-components';
import { Button } from '@nota/component/ui/button';
import { useNavigateHelper } from '@nota/core/components/hooks/use-navigate-helper';
import { GoogleAuthService } from '@nota/core/modules/google-auth';
import {
  type WorkspaceMetadata,
  WorkspaceService,
} from '@nota/core/modules/workspace';
import { WorkspaceTransformService } from '@nota/core/modules/workspace/services/transform';
import {
  getGoogleDriveWorkspaceOwner,
  isGoogleDriveWorkspaceSyncPaused,
  lockedDriveWorkspaces,
  setGoogleDriveWorkspaceSyncPaused,
} from '@nota/core/modules/workspace-engine/impls/google-drive';
import { encryptedDriveId } from '@nota/core/modules/workspace-engine/impls/google-drive-keys';
import { useLiveData, useService } from '@nota/infra';
import { useEffect, useRef, useState } from 'react';

import {
  DriveUnlock,
  GoogleDriveRecoveryNotice,
} from './google-drive-recovery';

export const GoogleDriveStoragePanel = ({
  onConnected,
}: {
  onConnected?: (metadata: WorkspaceMetadata) => void | Promise<void>;
}) => {
  const workspace = useService(WorkspaceService).workspace;
  const auth = useService(GoogleAuthService);
  const transform = useService(WorkspaceTransformService);
  const { jumpToPage } = useNavigateHelper();
  const user = useLiveData(auth.session.userInfo$);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(() =>
    isGoogleDriveWorkspaceSyncPaused(workspace.id)
  );
  const owner = getGoogleDriveWorkspaceOwner(workspace.id);
  const isDrive = workspace.flavour === 'google-drive';
  const matchingAccount = !!owner && user?.sub === owner;
  const [locked, setLocked] = useState<
    ReturnType<typeof lockedDriveWorkspaces>
  >([]);
  const encrypted = encryptedDriveId.test(workspace.id);
  const lifecycle = useRef(0);

  useEffect(() => {
    const lifecycleRef = lifecycle;
    lifecycleRef.current++;
    return () => {
      lifecycleRef.current++;
    };
  }, [workspace.id]);

  useEffect(() => {
    const channel = new BroadcastChannel('nota-google-drive-workspace-changed');
    const update = () => {
      setPaused(isGoogleDriveWorkspaceSyncPaused(workspace.id));
      setLocked(user?.sub ? lockedDriveWorkspaces(user.sub) : []);
    };
    update();
    channel.addEventListener('message', update);
    return () => channel.close();
  }, [workspace.id, user?.sub]);

  const run = async (action: (isCurrent: () => boolean) => Promise<void>) => {
    if (busy) return;
    const current = lifecycle.current;
    const isCurrent = () => current === lifecycle.current;
    setBusy(true);
    setError(null);
    try {
      await action(isCurrent);
    } catch (error) {
      if (!isCurrent()) return;
      setError(
        error instanceof Error
          ? error.message
          : 'Google Drive setup failed. Your local content is available.'
      );
    } finally {
      if (isCurrent()) setBusy(false);
    }
  };

  const needsSignIn = !user || (isDrive && !matchingAccount);
  const unavailable = needsSignIn && !auth.configured;

  const connect = () =>
    run(async isCurrent => {
      if (needsSignIn) await auth.connect();
      if (!isCurrent()) return;
      if (isDrive) {
        if (!owner || auth.session.userInfo$.value?.sub !== owner)
          throw new Error(
            'Reconnect the Google account that owns this workspace. Your local content stays available.'
          );
        setGoogleDriveWorkspaceSyncPaused(workspace.id, false);
        setPaused(false);
        await onConnected?.(workspace.meta);
      } else {
        const metadata = await transform.transformLocalToCloud(
          workspace,
          null,
          'google-drive'
        );
        // A user can skip or close setup while copying. The verified copy and
        // original remain available; stale completion must not reopen setup.
        if (!isCurrent()) return;
        await onConnected?.(metadata);
        if (!isCurrent()) return;
        jumpToPage(metadata.id, 'all');
      }
    });

  return (
    <>
      <SettingRow
        name="Google Drive sync"
        desc={
          unavailable
            ? 'Drive sign-in is unavailable in this build.'
            : isDrive
              ? paused
                ? 'Disconnected. Your saved notes are available offline.'
                : !matchingAccount
                  ? 'Saved locally. Reconnect the Google account that owns this workspace.'
                  : encrypted
                    ? 'Notes and files are end-to-end encrypted. Offline edits sync on reconnect.'
                    : 'Uses standard Drive protection. For end-to-end encryption, save a local copy and sync it as a new workspace.'
              : 'Sync an end-to-end encrypted copy to Drive. The original stays on this device.'
        }
      >
        {!isDrive || paused || !matchingAccount ? (
          <Button
            disabled={busy || unavailable}
            onClick={() =>
              void connect().catch(() =>
                setError('Could not connect Google Drive.')
              )
            }
          >
            {isDrive ? 'Reconnect sync' : 'Connect Google Drive'}
          </Button>
        ) : (
          <Button
            disabled={busy}
            onClick={() =>
              void run(async isCurrent => {
                setGoogleDriveWorkspaceSyncPaused(workspace.id, true);
                await workspace.engine.client?.setGoogleDriveTokens(null);
                if (isCurrent()) setPaused(true);
              }).catch(() => setError('Could not update Google Drive sync.'))
            }
          >
            Disconnect sync
          </Button>
        )}
      </SettingRow>
      {isDrive && encrypted && matchingAccount ? (
        <GoogleDriveRecoveryNotice automatic={false} />
      ) : null}
      {user && locked.length > 0 ? (
        <div style={{ display: 'grid', gap: 12 }}>
          <h4>Open an encrypted workspace</h4>
          <p>
            Find the recovery code in Backup &amp; sync on your other device.
          </p>
          {locked
            .filter(item => item.accountId === user.sub)
            .map(item => (
              <DriveUnlock
                key={item.id}
                workspaceId={item.id}
                accountId={user.sub}
                onUnlocked={async () => {
                  const current = lifecycle.current;
                  await onConnected?.({ id: item.id, flavour: 'google-drive' });
                  if (lifecycle.current === current) jumpToPage(item.id, 'all');
                }}
              />
            ))}
        </div>
      ) : null}
      {isDrive ? (
        <SettingRow
          name="Offline backup"
          desc="Copies pages and files available on this device. Originals stay in Drive."
        >
          <Button
            disabled={busy}
            onClick={() =>
              void run(async isCurrent => {
                const metadata =
                  await transform.transformDriveToLocal(workspace);
                if (!isCurrent()) return;
                jumpToPage(metadata.id, 'all');
              }).catch(() => setError('Could not update Google Drive sync.'))
            }
          >
            Keep a local copy
          </Button>
        </SettingRow>
      ) : null}
      {busy ? <p role="status">Preparing workspace…</p> : null}
      {error ? <p role="alert">{error}</p> : null}
    </>
  );
};
