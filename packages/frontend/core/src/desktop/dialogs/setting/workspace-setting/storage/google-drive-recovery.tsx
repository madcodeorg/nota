import { Button } from '@nota/component/ui/button';
import { Modal } from '@nota/component/ui/modal';
import { GoogleAuthService } from '@nota/core/modules/google-auth';
import { WorkspaceService } from '@nota/core/modules/workspace';
import {
  getGoogleDriveWorkspaceOwner,
  unlockGoogleDriveWorkspace,
} from '@nota/core/modules/workspace-engine/impls/google-drive';
import {
  confirmDriveRecovery,
  driveRecoveryCode,
  encryptedDriveId,
} from '@nota/core/modules/workspace-engine/impls/google-drive-keys';
import { useLiveData, useService } from '@nota/infra';
import { useEffect, useState } from 'react';

export function DriveUnlock({
  workspaceId,
  accountId,
  onUnlocked,
}: {
  workspaceId: string;
  accountId: string;
  onUnlocked: () => void | Promise<void>;
}) {
  const auth = useService(GoogleAuthService);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  async function unlock() {
    if (busy || auth.session.userInfo$.value?.sub !== accountId) return;
    setBusy(true);
    setError(false);
    try {
      await unlockGoogleDriveWorkspace(workspaceId, accountId, code);
      setCode('');
      if (auth.session.userInfo$.value?.sub === accountId) await onUnlocked();
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div style={{ display: 'grid', gap: 10 }}>
      <label>
        Recovery code for workspace …{workspaceId.slice(-6)}
        <input
          type="password"
          autoComplete="off"
          placeholder="NOTA-XXXX-…"
          spellCheck={false}
          style={{
            width: '100%',
            border: '1px solid var(--affine-border-color)',
            padding: '10px',
            borderRadius: 8,
            marginTop: 6,
          }}
          value={code}
          onChange={event => setCode(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.key === 'Enter' && code.trim()) {
              event.preventDefault();
              unlock().catch(() => setError(true));
            }
          }}
        />
      </label>
      <Button
        disabled={busy || !code.trim()}
        onClick={() => void unlock().catch(() => setError(true))}
      >
        Unlock workspace
      </Button>
      {error ? (
        <p role="alert">
          Couldn’t unlock this workspace. Check the code and make sure this
          device can save keys.
        </p>
      ) : null}
    </div>
  );
}

function RecoveryDialog({
  workspaceId,
  accountId,
  automatic,
}: {
  workspaceId: string;
  accountId: string;
  automatic: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState<string | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    if (automatic) {
      void driveRecoveryCode({ accountId, workspaceId })
        .then(device => {
          if (active && !device?.saved) setOpen(true);
        })
        .catch(() => {
          if (active) setOpen(true);
        });
    }
    return () => {
      active = false;
    };
  }, [automatic, accountId, workspaceId]);

  useEffect(() => {
    if (!open) return;
    let active = true;
    void driveRecoveryCode({ accountId, workspaceId })
      .then(device => {
        if (active) setCode(device?.code ?? '');
      })
      .catch(() => {
        if (active) setCode('');
      });
    return () => {
      active = false;
    };
  }, [open, accountId, workspaceId]);

  function close() {
    setCode(null);
    setError('');
    setOpen(false);
  }

  return (
    <>
      {!automatic ? (
        <Button onClick={() => setOpen(true)}>Manage recovery code</Button>
      ) : null}
      {open ? (
        <Modal
          open
          onOpenChange={value => {
            if (!value) close();
          }}
          width={450}
          contentOptions={{ 'aria-label': 'Google Drive recovery code' }}
        >
          <div
            style={{
              display: 'grid',
              gap: 16,
              lineHeight: 1.5,
              paddingTop: 12,
            }}
          >
            {code === null ? (
              <p role="status">Checking this device…</p>
            ) : code ? (
              <>
                <h2>Save your recovery code</h2>
                <p>
                  Keep this code in a password manager. You’ll need it to open
                  workspace …{workspaceId.slice(-6)} on another device. Google
                  and Nota can’t recover it for you.
                </p>
                <code
                  style={{
                    userSelect: 'all',
                    overflowWrap: 'anywhere',
                    padding: 16,
                    borderRadius: 12,
                    background: 'var(--affine-background-secondary-color)',
                  }}
                >
                  {code}
                </code>
                <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                  <Button
                    onClick={() =>
                      void navigator.clipboard
                        .writeText(code)
                        .then(() => setError('Copied.'))
                        .catch(() =>
                          setError('Select and copy the code above.')
                        )
                    }
                  >
                    Copy code
                  </Button>
                  <Button
                    variant="primary"
                    onClick={() =>
                      void confirmDriveRecovery({ workspaceId, accountId })
                        .then(close)
                        .catch(() =>
                          setError(
                            'Unable to save your confirmation. Try again.'
                          )
                        )
                    }
                  >
                    I saved it
                  </Button>
                </div>
                {error ? <p role="status">{error}</p> : null}
              </>
            ) : (
              <>
                <h2>Unlock Google Drive sync</h2>
                <p>
                  Sync is locked. Find your code under Backup &amp; sync on a
                  device that already has this workspace.
                </p>
                <DriveUnlock
                  workspaceId={workspaceId}
                  accountId={accountId}
                  onUnlocked={close}
                />
              </>
            )}
          </div>
        </Modal>
      ) : null}
    </>
  );
}

export function GoogleDriveRecoveryNotice({
  automatic = true,
}: {
  automatic?: boolean;
}) {
  const workspace = useService(WorkspaceService).workspace;
  const user = useLiveData(useService(GoogleAuthService).session.userInfo$);
  if (
    workspace.flavour !== 'google-drive' ||
    !encryptedDriveId.test(workspace.id) ||
    !user?.sub ||
    user.sub !== getGoogleDriveWorkspaceOwner(workspace.id)
  )
    return null;
  return (
    <RecoveryDialog
      key={workspace.id + ':' + user.sub}
      workspaceId={workspace.id}
      accountId={user.sub}
      automatic={automatic}
    />
  );
}
