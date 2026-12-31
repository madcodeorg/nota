import { Modal } from '@nota/component/ui/modal';
import { WorkspaceDialogService } from '@nota/core/modules/dialogs';
import { useService } from '@nota/infra';
import { AndroidLogoIcon, AppleLogoIcon } from '@phosphor-icons/react';
import { useEffect, useState } from 'react';

import { getWelcomeState } from '../../pages/onboarding/setup-state';
import { SyncIllustration } from './illustration';
import * as styles from './index.css';

const ANNOUNCEMENT_SEEN_KEY = 'nota-announcement:sync-mobile:v1';

function hasSeenAnnouncement(): boolean {
  try {
    return localStorage.getItem(ANNOUNCEMENT_SEEN_KEY) === '1';
  } catch {
    return true;
  }
}

export function markSyncAppsAnnouncementSeen(): void {
  try {
    localStorage.setItem(ANNOUNCEMENT_SEEN_KEY, '1');
  } catch {
    // Ignore restricted storage environments.
  }
}

export function shouldShowSyncAppsAnnouncement(): boolean {
  if (typeof window === 'undefined') return false;
  if (BUILD_CONFIG.isMobileEdition) return false;
  if (getWelcomeState().showSetup === true) return false;
  if (hasSeenAnnouncement()) return false;
  markSyncAppsAnnouncementSeen();
  return true;
}

export function SyncAppsAnnouncementDialog({
  open,
  onClose,
  inSettings = false,
}: {
  inSettings?: boolean;
  open: boolean;
  onClose: () => void;
}) {
  const dialogs = useService(WorkspaceDialogService);

  const openBackupAndSync = () => {
    onClose();
    if (!inSettings)
      dialogs.open('setting', { activeTab: 'workspace:storage' });
  };

  return (
    <Modal
      open={open}
      onOpenChange={next => {
        if (!next) onClose();
      }}
      width={580}
      closeButtonOptions={{
        style: {
          outlineColor: '#21614e',
          top: 14,
          right: 14,
          background: 'rgba(255,255,255,.9)',
          color: '#243831',
          borderRadius: '50%',
          width: 32,
          height: 32,
        },
      }}
      contentOptions={{
        ['data-testid' as string]: 'sync-apps-announcement-modal',
        'aria-label': 'Nota for iOS and Android',
        style: { padding: 0, overflowY: 'auto', borderRadius: 22 },
      }}
    >
      <SyncIllustration />
      <div className={styles.body}>
        <div className={styles.platforms}>
          <AppleLogoIcon size={20} weight="fill" aria-hidden="true" /> iOS
          <span className={styles.divider} />
          <AndroidLogoIcon size={22} weight="fill" aria-hidden="true" /> Android
        </div>
        <h2 className={styles.title}>Nota goes mobile</h2>
        <p className={styles.subtitle}>
          Sync your notes with Nota Cloud (1 GB free) or Google Drive.
        </p>
        <div className={styles.actions}>
          <button
            type="button"
            className={styles.action}
            onClick={onClose}
            data-testid="sync-apps-announcement-dismiss"
          >
            Maybe later
          </button>
          <button
            type="button"
            className={styles.primary}
            onClick={openBackupAndSync}
            data-testid="sync-apps-announcement-setup"
          >
            Set up sync
          </button>
        </div>
      </div>
    </Modal>
  );
}

export function SyncAppsAnnouncementModal() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (shouldShowSyncAppsAnnouncement()) setOpen(true);
  }, []);

  return (
    <SyncAppsAnnouncementDialog open={open} onClose={() => setOpen(false)} />
  );
}
