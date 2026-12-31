import { Button } from '@nota/component/ui/button';
import { Modal } from '@nota/component/ui/modal';
import {
  checkDeviceVersionCompatibility,
  CLIENT_SYNC_SCHEMA_VERSION,
  currentAppVersion,
  currentDeviceLabel,
  getLocalVersionCheckpoint,
  type LocalVersionCheckpointRecord,
  NotaSyncService,
  saveWorkspaceVersionCheckpoint,
} from '@nota/core/modules/nota-sync';
import { WorkspaceService } from '@nota/core/modules/workspace';
import { useLiveData, useService } from '@nota/infra';
import {
  ArrowsMergeIcon,
  CaretDownIcon,
  CheckSquareIcon,
  ClockCounterClockwiseIcon,
  DevicesIcon,
  HardDrivesIcon,
} from '@phosphor-icons/react';
import { type ReactNode, useState } from 'react';

import * as storage from './storage.css';
import * as styles from './sync-safety-panel.css';

export const SyncConflictRulesList = () => (
  <div className={styles.rules} data-testid="sync-conflict-rules">
    <div className={styles.rule}>
      <DevicesIcon aria-hidden size={22} className={styles.icon} />
      <div>
        <h3 className={styles.label}>App updates</h3>
        <p className={styles.detail}>
          This device runs Nota v{currentAppVersion()}.
        </p>
      </div>
    </div>

    <div className={styles.rule}>
      <ArrowsMergeIcon aria-hidden size={22} className={styles.icon} />
      <div>
        <h3 className={styles.label}>Edits on two devices</h3>
        <p className={styles.detail}>
          Nota merges edits. Check off “Book a train” on your phone and add “to
          Paris” on your computer.
        </p>
        <div
          className={styles.example}
          role="img"
          aria-label="Completed task, Book a train to Paris"
        >
          <CheckSquareIcon aria-hidden size={18} weight="fill" />
          <s className={styles.task}>Book a train to Paris</s>
        </div>
        <p className={styles.detail}>
          If you rewrite the same line on both devices, check the result. See
          page history for earlier versions.
        </p>
      </div>
    </div>

    <div className={styles.rule}>
      <HardDrivesIcon aria-hidden size={22} className={styles.icon} />
      <div>
        <h3 className={styles.label}>Keep a separate backup</h3>
        <p className={styles.detail}>
          Deletions sync too. Local versions stay here. Export a backup before
          resetting or replacing this device.
        </p>
      </div>
    </div>
  </div>
);

export const SyncSafetyPanel = ({
  onOpenGuideDialog,
  children,
}: {
  children?: ReactNode;
  onOpenGuideDialog?: () => void;
}) => {
  const workspace = useService(WorkspaceService).workspace;
  const notaSync = useService(NotaSyncService);
  const remoteWorkspaces = useLiveData(notaSync.remoteWorkspaces$);
  const schema = useLiveData(notaSync.providers$)?.syncSchemaVersion;
  const incompatibleSchema =
    workspace.flavour === 'nota-sync' &&
    schema !== undefined &&
    schema !== CLIENT_SYNC_SCHEMA_VERSION;

  const [checkpoint, setCheckpoint] =
    useState<LocalVersionCheckpointRecord | null>(() =>
      getLocalVersionCheckpoint(workspace.id)
    );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const compat = checkDeviceVersionCompatibility(
    workspace.id,
    remoteWorkspaces ?? []
  );

  const handleSaveCheckpoint = () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    saveWorkspaceVersionCheckpoint(workspace)
      .then(saved => {
        if (saved.checkpointedPages === 0) {
          setError('No pages were saved. Try again after making an edit.');
          return;
        }
        setCheckpoint(saved);
      })
      .catch(err => {
        setError(
          err instanceof Error ? err.message : 'Could not save a local version.'
        );
      })
      .finally(() => {
        setBusy(false);
      });
  };

  return (
    <details open={incompatibleSchema || compat.hasVersionMismatch}>
      <summary className={storage.action}>
        <ClockCounterClockwiseIcon size={20} aria-hidden />
        Local versions
        <CaretDownIcon size={16} aria-hidden />
      </summary>
      <div className={styles.panel}>
        <div className={styles.row}>
          <ClockCounterClockwiseIcon
            aria-hidden
            size={20}
            className={styles.icon}
          />
          <div>
            <h3 className={styles.label}>Version history</h3>
            <p className={styles.detail} role="status">
              {checkpoint?.checkpointedPages
                ? `Saved locally · ${new Date(checkpoint.lastCheckpointAt).toLocaleString()}`
                : 'Versions stay on this device.'}
            </p>
            {error ? (
              <p role="alert" className={styles.error}>
                {error}
              </p>
            ) : null}
          </div>
          <Button
            className={styles.action}
            disabled={busy}
            onClick={handleSaveCheckpoint}
            data-testid="save-local-version-checkpoint"
          >
            {busy ? 'Saving…' : 'Save version now'}
          </Button>
        </div>
        <div className={styles.row}>
          <DevicesIcon aria-hidden size={20} className={styles.icon} />
          <div>
            <h3 className={styles.label}>
              {currentDeviceLabel()} v{compat.currentAppVersion}
            </h3>
            {incompatibleSchema ? (
              <p role="alert" className={styles.error}>
                Sync paused. Update Nota on both devices to resume. You can keep
                editing locally.
              </p>
            ) : compat.hasVersionMismatch ? (
              <p
                role="alert"
                data-testid="version-mismatch-alert"
                className={styles.error}
              >
                {compat.lastRemoteDeviceName ?? 'Another device'} last synced on
                v{compat.lastRemoteAppVersion}.{' '}
                {compat.needsUpdate
                  ? 'Sync paused. Update this device to resume. You can keep editing locally.'
                  : 'Update the other device before syncing it again.'}
              </p>
            ) : compat.lastRemoteAppVersion ? (
              <p className={styles.detail}>
                {compat.lastRemoteDeviceName ?? 'Another device'} last synced on
                v{compat.lastRemoteAppVersion}.
              </p>
            ) : null}
          </div>
          {onOpenGuideDialog ? (
            <Button className={styles.action} onClick={onOpenGuideDialog}>
              Sync &amp; storage guide
            </Button>
          ) : null}
        </div>
        {children}
      </div>
    </details>
  );
};

export const SyncStorageGuideDialog = ({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) => (
  <Modal
    open={open}
    onOpenChange={next => {
      if (!next) onClose();
    }}
    title="How your notes sync"
    headerClassName={styles.title}
    width={500}
    contentOptions={{
      ['data-testid' as string]: 'sync-storage-guide-dialog',
      className: styles.guide,
    }}
  >
    <SyncConflictRulesList />
    <div className={styles.footer}>
      <Button variant="primary" onClick={onClose}>
        Got it
      </Button>
    </div>
  </Modal>
);
