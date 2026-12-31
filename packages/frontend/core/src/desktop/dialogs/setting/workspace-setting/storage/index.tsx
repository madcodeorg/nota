import {
  SettingHeader,
  SettingWrapper,
} from '@nota/component/setting-components';
import { SyncAppsAnnouncementDialog } from '@nota/core/desktop/components/sync-apps-announcement';
import { DataToolsPanel } from '@nota/core/desktop/dialogs/data-tools';
import { WorkspacePermissionService } from '@nota/core/modules/permissions';
import {
  isUserOwnedWorkspaceFlavour,
  WorkspaceService,
} from '@nota/core/modules/workspace';
import { useLiveData, useService } from '@nota/infra';
import {
  ArchiveIcon,
  CaretDownIcon,
  CaretRightIcon,
  DeviceMobileIcon,
  HardDriveIcon,
} from '@phosphor-icons/react';
import { useState } from 'react';

import { BlobManagementPanel } from './blob-management';
import { DesktopExportPanel } from './export';
import { LocalHistoryStoragePanel } from './local-history';
import * as styles from './storage.css';
import { SyncProviders } from './sync-providers';
import { SyncSafetyPanel, SyncStorageGuideDialog } from './sync-safety-panel';
import { WorkspaceQuotaPanel } from './workspace-quota';

export const WorkspaceSettingStorage = ({
  onOpenBackupTab,
}: {
  onOpenBackupTab?: () => void;
}) => {
  const workspace = useService(WorkspaceService).workspace;
  const workspacePermissionService = useService(
    WorkspacePermissionService
  ).permission;
  const isTeam = useLiveData(workspacePermissionService.isTeam$);
  const isOwner = useLiveData(workspacePermissionService.isOwner$);
  const [showAppsModal, setShowAppsModal] = useState(false);
  const [showGuideModal, setShowGuideModal] = useState(false);

  const canExport = !isTeam || isOwner;
  const isUserOwnedWorkspace = isUserOwnedWorkspaceFlavour(workspace.flavour);

  return (
    <>
      {isUserOwnedWorkspace ? (
        <div className={styles.settings}>
          <header className={styles.header}>
            <h2 className={styles.title}>Backup &amp; Sync</h2>
            <button
              type="button"
              className={styles.apps}
              onClick={() => setShowAppsModal(true)}
            >
              <DeviceMobileIcon size={18} aria-hidden />
              Nota for iOS &amp; Android
            </button>
          </header>

          <section aria-label="Sync across devices">
            <SyncProviders key={workspace.id} />
          </section>

          <section>
            <h3 className={styles.sectionTitle}>Import &amp; export</h3>
            <DataToolsPanel key={workspace.id} />
          </section>

          <section>
            <h3 className={styles.sectionTitle}>Backups &amp; history</h3>
            <div className={styles.local}>
              {BUILD_CONFIG.isElectron ? (
                <details>
                  <summary className={styles.action}>
                    <ArchiveIcon size={20} aria-hidden />
                    Backup and restore
                    <CaretDownIcon size={16} aria-hidden />
                  </summary>
                  {onOpenBackupTab ? (
                    <button
                      type="button"
                      className={styles.action}
                      onClick={onOpenBackupTab}
                    >
                      <HardDriveIcon size={20} aria-hidden />
                      Automatic backups
                      <CaretRightIcon size={16} aria-hidden />
                    </button>
                  ) : null}
                  <DesktopExportPanel workspace={workspace} />
                </details>
              ) : null}
              <SyncSafetyPanel
                onOpenGuideDialog={() => setShowGuideModal(true)}
              >
                <LocalHistoryStoragePanel />
              </SyncSafetyPanel>
            </div>
          </section>
        </div>
      ) : (
        <>
          <SettingHeader title="Backup & Sync" />
          <DataToolsPanel key={workspace.id} />
          {isTeam ? (
            <SettingWrapper>
              <WorkspaceQuotaPanel />
            </SettingWrapper>
          ) : null}

          {BUILD_CONFIG.isElectron && canExport ? (
            <SettingWrapper>
              <DesktopExportPanel workspace={workspace} />
            </SettingWrapper>
          ) : null}

          <SettingWrapper>
            <BlobManagementPanel />
          </SettingWrapper>
        </>
      )}

      <SyncAppsAnnouncementDialog
        inSettings
        open={showAppsModal}
        onClose={() => setShowAppsModal(false)}
      />
      <SyncStorageGuideDialog
        open={showGuideModal}
        onClose={() => setShowGuideModal(false)}
      />
    </>
  );
};
