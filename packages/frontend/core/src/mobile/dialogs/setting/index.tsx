import { NotaWordmark } from '@nota/core/components/nota-wordmark';
import { DataToolsPanel } from '@nota/core/desktop/dialogs/data-tools';
import * as storage from '@nota/core/desktop/dialogs/setting/workspace-setting/storage/storage.css';
import { SyncProviders } from '@nota/core/desktop/dialogs/setting/workspace-setting/storage/sync-providers';
import {
  SyncSafetyPanel,
  SyncStorageGuideDialog,
} from '@nota/core/desktop/dialogs/setting/workspace-setting/storage/sync-safety-panel';
import type {
  DialogComponentProps,
  WORKSPACE_DIALOG_SCHEMA,
} from '@nota/core/modules/dialogs';
import {
  isUserOwnedWorkspaceFlavour,
  WorkspaceService,
} from '@nota/core/modules/workspace';
import { useI18n } from '@nota/i18n';
import { useService } from '@nota/infra';
import { useEffect, useState } from 'react';

import { MobileSetupDialog } from '../../components/mobile-setup-sheet';
import { AboutGroup } from './about';
import { MobileAISettingGroup } from './ai';
import { AppearanceGroup } from './appearance';
import { DataBackupSettingGroup } from './data-backup';
import { ExperimentalFeatureSetting } from './experimental';
import { GoogleDriveSettingGroup } from './google-drive';
import { OthersGroup } from './others';
import * as styles from './style.css';
import { SwipeDialog } from './swipe-dialog';
import { UpdatesSettingGroup } from './updates';
import { UserProfile } from './user-profile';

const MobileSetting = ({ activeTab }: { activeTab?: string }) => {
  const workspace = useService(WorkspaceService).workspace;
  const [showGuide, setShowGuide] = useState(false);
  const [showSetupSteps, setShowSetupSteps] = useState(false);

  useEffect(() => {
    if (activeTab !== 'ai') return;
    const frame = requestAnimationFrame(() => {
      document.getElementById('mobile-setting-ai')?.scrollIntoView({
        behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches
          ? 'instant'
          : 'smooth',
        block: 'start',
      });
    });
    return () => cancelAnimationFrame(frame);
  }, [activeTab]);

  return (
    <div className={styles.root}>
      <UserProfile initiallyOpen={activeTab === 'account'} />
      <section className={styles.syncSection}>
        <h2 className={styles.syncTitle}>Sync across devices</h2>
        <SyncProviders />
      </section>
      <GoogleDriveSettingGroup accountOnly />
      <section className={styles.syncSection}>
        <h2 className={styles.syncTitle}>Import &amp; export</h2>
        <DataToolsPanel key={workspace.id} />
        {isUserOwnedWorkspaceFlavour(workspace.flavour) ? null : (
          <DataBackupSettingGroup />
        )}
      </section>
      <section className={styles.syncSection}>
        <div className={storage.providers}>
          <SyncSafetyPanel onOpenGuideDialog={() => setShowGuide(true)} />
        </div>
      </section>
      <MobileAISettingGroup />
      <AppearanceGroup />
      <AboutGroup onOpenSetup={() => setShowSetupSteps(true)} />
      {BUILD_CONFIG.mobileUpdateChannel === 'preview' && (
        <UpdatesSettingGroup />
      )}
      <ExperimentalFeatureSetting />
      <OthersGroup />

      <SyncStorageGuideDialog
        open={showGuide}
        onClose={() => setShowGuide(false)}
      />
      <MobileSetupDialog
        open={showSetupSteps}
        onClose={() => setShowSetupSteps(false)}
      />
    </div>
  );
};

export const SettingDialog = ({
  activeTab,
  close,
}: DialogComponentProps<WORKSPACE_DIALOG_SCHEMA['setting']>) => {
  const t = useI18n();

  return (
    <SwipeDialog
      title={
        <span className={styles.brandTitle}>
          <NotaWordmark width={60} />
          <span>{t['com.affine.mobile.setting.header-title']()}</span>
        </span>
      }
      open
      onOpenChange={() => close()}
    >
      <MobileSetting activeTab={activeTab} />
    </SwipeDialog>
  );
};
